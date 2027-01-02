import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody } from '../../../lib/admin-helpers';
import {
  fetchActiveCompatibilityRules,
  fetchActivePricingConfig,
  fetchProductsByIds,
} from '../../../lib/catalog-data';
import { quotationSubmitSchema } from '../../../lib/catalog-validation';
import { evaluateCompatibility } from '../../../lib/compatibility';
import { calculateQuotation } from '../../../lib/quotation-calc';
import { generateQuotationAccessToken } from '../../../lib/quotation-security';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseAdminClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request }) => {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`quote-submit-ip:${ip}`, 8, 15 * 60_000);
  if (!ipRl.allowed) {
    return jsonResponse(
      {
        saved: false,
        code: 'RATE_LIMITED',
        message: 'Too many quotation requests. Please wait a few minutes or call +91 7800559676.',
      },
      429,
      { 'Retry-After': String(ipRl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request, 32 * 1024);
  if (!rawBody) {
    return jsonResponse(
      { saved: false, code: 'INVALID_JSON', message: 'Invalid request payload.' },
      400
    );
  }

  const parsed = quotationSubmitSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      {
        saved: false,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Please check your quotation details.',
        issues: z.flattenError(parsed.error).fieldErrors,
      },
      400
    );
  }

  const data = parsed.data;

  // Honeypot trap — generic error with no oracle code
  if (data.botcheck && data.botcheck.length > 0) {
    return jsonResponse(
      { saved: false, message: 'Unable to submit your quotation request. Please contact us directly.' },
      400
    );
  }

  // Basic automated fast-submit filter
  if (data.form_started_at && Date.now() - data.form_started_at < 1500) {
    return jsonResponse(
      {
        saved: false,
        code: 'TOO_FAST',
        message: 'Submission arrived too quickly. Please review your details and try again.',
      },
      400
    );
  }

  const phoneRl = checkRateLimit(`quote-submit-phone:${data.customer_phone}`, 5, 15 * 60_000);
  if (!phoneRl.allowed) {
    return jsonResponse(
      {
        saved: false,
        code: 'RATE_LIMITED',
        message: 'Too many quotations submitted for this mobile number. Please try again shortly.',
      },
      429,
      { 'Retry-After': String(phoneRl.retryAfterSeconds) }
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonResponse(
      {
        saved: false,
        code: 'DB_NOT_CONFIGURED',
        message: 'Quotation database is not yet configured. Please contact us directly on phone or WhatsApp.',
      },
      503
    );
  }

  try {
    // 1. Fetch authoritative DB product rows, active compatibility rules, and pricing config
    const productIds = [...new Set(data.items.map((i) => i.product_id))];
    const [products, rules, pricingResult] = await Promise.all([
      fetchProductsByIds(supabase, productIds),
      fetchActiveCompatibilityRules(supabase),
      fetchActivePricingConfig(supabase),
    ]);

    const productsById = new Map(products.map((p) => [p.id, p]));

    // 2. Recalculate pricing authoritatively on server (NEVER trust client totals)
    const calc = calculateQuotation(data.items, productsById, pricingResult.config);
    if (!calc.ok) {
      return jsonResponse(
        {
          saved: false,
          code: calc.code,
          message: calc.message,
          productId: calc.productId,
        },
        400
      );
    }

    // 3. Enforce backend compatibility check (reject incompatible AND missing required specs)
    const compatEntries = calc.items.map((item) => ({
      product: productsById.get(item.product_id)!,
      quantity: item.quantity,
    }));
    const compatibility = evaluateCompatibility(compatEntries, rules, data.system_type);
    if (!compatibility.compatible) {
      return jsonResponse(
        {
          saved: false,
          code:
            compatibility.status === 'needs_info'
              ? 'COMPATIBILITY_MISSING_INFO'
              : 'INCOMPATIBLE_SELECTION',
          message:
            compatibility.issues[0]?.message ||
            compatibility.missingInfo[0]?.message ||
            'Selected products failed compatibility verification.',
          compatibility,
        },
        400
      );
    }

    // 4. Duplicate submission guard (same phone + grand total within 60 seconds)
    const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
    const { data: recentDup } = await supabase
      .from('quotations')
      .select('id')
      .eq('customer_phone', data.customer_phone)
      .eq('grand_total', calc.totals.grand_total)
      .eq('subtotal', calc.totals.subtotal)
      .gte('created_at', oneMinuteAgo)
      .limit(1);

    if (recentDup && recentDup.length > 0) {
      return jsonResponse(
        {
          saved: false,
          code: 'DUPLICATE_SUBMISSION',
          message: 'A matching quotation was already submitted moments ago.',
        },
        409
      );
    }

    // 5. Generate high-entropy access token (store ONLY SHA-256 hash)
    const { token: accessToken, hash: tokenHash } = generateQuotationAccessToken();
    const tokenExpiresAt = new Date(
      Date.now() + Math.max(pricingResult.config.validity_days, 30) * 24 * 60 * 60 * 1000
    ).toISOString();

    const pricingSnapshot = {
      version: pricingResult.config.version,
      is_reviewed: pricingResult.config.is_reviewed,
      installation_charges: calc.totals.installation_charges,
      installation_charge_type: pricingResult.config.installation_charge_type,
      transportation_charges: calc.totals.transportation_charges,
      extra_charges: calc.totals.extra_charges,
      discount_type: pricingResult.config.discount_type,
      discount_value: pricingResult.config.discount_value,
      discount_amount: calc.totals.discount_amount,
      tax_enabled: calc.totals.tax_enabled,
      tax_name: calc.totals.tax_name,
      tax_rate_percent: calc.totals.tax_rate_percent,
      tax_amount: calc.totals.tax_amount,
      estimated_panel_kw: calc.totals.estimated_panel_kw,
      terms_and_conditions: pricingResult.config.terms_and_conditions,
    };

    const itemSnapshots = calc.items.map((item) => ({
      product_id: item.product_id,
      category_name_snapshot: item.category_name,
      product_name_snapshot: item.product_name,
      brand_snapshot: item.brand,
      model_snapshot: item.model_number,
      sku_snapshot: item.sku,
      specifications_snapshot: item.specifications,
      image_path_snapshot: item.image_path,
      unit_snapshot: item.unit,
      warranty_snapshot: item.warranty_information,
      quantity: item.quantity,
      unit_price_snapshot: item.unit_price,
      line_total: item.line_total,
    }));

    const { data: rpcResult, error: rpcError } = await supabase.rpc('create_quotation_atomic', {
      p_quotation: {
        pricing_config_id: pricingResult.fromDb ? pricingResult.config.id : null,
        customer_name: data.customer_name,
        customer_phone: data.customer_phone,
        customer_email: data.customer_email,
        customer_address: data.customer_address,
        customer_city: data.customer_city,
        customer_state: data.customer_state,
        customer_pincode: data.customer_pincode,
        system_type: data.system_type,
        subtotal: calc.totals.subtotal,
        installation_charges: calc.totals.installation_charges,
        transportation_charges: calc.totals.transportation_charges,
        extra_charges_total: calc.totals.extra_charges_total,
        discount_amount: calc.totals.discount_amount,
        taxable_amount: calc.totals.taxable_amount,
        tax_amount: calc.totals.tax_amount,
        grand_total: calc.totals.grand_total,
        pricing_snapshot: pricingSnapshot,
        compatibility_snapshot: compatibility,
        valid_until: calc.totals.valid_until,
        status: 'submitted',
        public_access_token_hash: tokenHash,
        token_expires_at: tokenExpiresAt,
        customer_notes: data.customer_notes,
        source_page: data.source_page,
      },
      p_items: itemSnapshots,
      p_audit_details: {
        actor_type: 'customer',
        item_count: itemSnapshots.length,
        pricing_config_version: pricingResult.config.version,
        compatibility_status: compatibility.status,
      },
    });

    if (rpcError || !rpcResult) {
      return jsonResponse(
        {
          saved: false,
          code: 'DB_ERROR',
          message: 'Unable to save your quotation right now. Please try again or contact us directly.',
        },
        500
      );
    }

    const created = rpcResult as { id: string; quotation_number: string; created_at: string };

    return jsonResponse(
      {
        saved: true,
        quotation: {
          id: created.id,
          quotation_number: created.quotation_number,
          created_at: created.created_at,
          valid_until: calc.totals.valid_until,
          status: 'submitted',
          totals: calc.totals,
          items: calc.items,
          compatibility,
        },
        // Returned ONCE to the submitting customer so they can download their PDF securely
        access_token: accessToken,
        pdf_download_url: `/api/quotations/pdf?number=${encodeURIComponent(
          created.quotation_number
        )}&token=${encodeURIComponent(accessToken)}`,
      },
      201
    );
  } catch {
    return jsonResponse(
      {
        saved: false,
        code: 'DB_ERROR',
        message: 'Unable to generate your quotation right now. Please call +91 7800559676.',
      },
      500
    );
  }
};

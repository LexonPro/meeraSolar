import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
} from '../../../../lib/admin-helpers';
import { fetchActivePricingConfig } from '../../../../lib/catalog-data';
import { quotationPricingConfigInputSchema } from '../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../lib/supabase';

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const [active, historyRes] = await Promise.all([
    fetchActivePricingConfig(supabase),
    supabase
      .from('quotation_pricing_configs')
      .select(
        'id, version, is_active, is_reviewed, installation_charges, installation_charge_type, transportation_charges, discount_type, discount_value, max_discount_amount, tax_enabled, tax_name, tax_rate_percent, validity_days, extra_charges, terms_and_conditions, notes, updated_by, created_at, updated_at'
      )
      .order('version', { ascending: false })
      .limit(20),
  ]);

  return jsonResponse({
    active: active.config,
    fromDb: active.fromDb,
    history: historyRes.data ?? [],
  });
};

/**
 * Sensitive global quotation configuration — strictly owner-only.
 * Creates a NEW active version row so historical quotations retain their exact original config FK.
 */
export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 32 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = quotationPricingConfigInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid quotation configuration.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: latestRow } = await supabase
    .from('quotation_pricing_configs')
    .select('version')
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = Number(latestRow?.version ?? 0) + 1;

  const { data: prevActiveRow } = await supabase
    .from('quotation_pricing_configs')
    .select('id')
    .eq('is_active', true)
    .maybeSingle();

  // Deactivate current active version before inserting the new active version
  const { error: deactErr } = await supabase
    .from('quotation_pricing_configs')
    .update({ is_active: false })
    .eq('is_active', true);

  if (deactErr) {
    return jsonResponse({ error: 'Failed to deactivate previous configuration version.' }, 500);
  }

  const d = parsed.data;
  const { data: inserted, error: insErr } = await supabase
    .from('quotation_pricing_configs')
    .insert({
      version: nextVersion,
      is_active: true,
      is_reviewed: d.is_reviewed,
      currency: 'INR',
      installation_charges: d.installation_charges,
      installation_charge_type: d.installation_charge_type,
      transportation_charges: d.transportation_charges,
      discount_type: d.discount_type,
      discount_value: d.discount_value,
      max_discount_amount: d.max_discount_amount,
      tax_enabled: d.tax_enabled,
      tax_name: d.tax_name,
      tax_rate_percent: d.tax_rate_percent,
      validity_days: d.validity_days,
      extra_charges: d.extra_charges,
      terms_and_conditions: d.terms_and_conditions,
      notes: d.notes,
      updated_by: admin.userId,
    })
    .select('*')
    .single();

  if (insErr || !inserted) {
    // Restore previously active version so system never stays without an active config
    if (prevActiveRow?.id) {
      await supabase
        .from('quotation_pricing_configs')
        .update({ is_active: true })
        .eq('id', prevActiveRow.id);
    }
    return jsonResponse({ error: 'Failed to save quotation configuration.' }, 500);
  }

  return jsonResponse({ item: inserted }, 201);
};

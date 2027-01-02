import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody } from '../../../lib/admin-helpers';
import {
  fetchActiveCompatibilityRules,
  fetchActivePricingConfig,
  fetchProductsByIds,
} from '../../../lib/catalog-data';
import { quotationValidateSchema } from '../../../lib/catalog-validation';
import { evaluateCompatibility } from '../../../lib/compatibility';
import { calculateQuotation } from '../../../lib/quotation-calc';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseAdminClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request }) => {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`quote-validate:${ip}`, 45, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many validation requests. Please wait briefly and try again.' },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request, 24 * 1024);
  if (!rawBody) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400);
  }

  const parsed = quotationValidateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      {
        error: parsed.error.issues[0]?.message || 'Invalid quotation selection.',
        issues: z.flattenError(parsed.error).fieldErrors,
      },
      400
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonResponse(
      {
        error: 'Product catalogue database is not configured yet.',
        code: 'DB_NOT_CONFIGURED',
      },
      503
    );
  }

  try {
    const productIds = [...new Set(parsed.data.items.map((i) => i.product_id))];
    const [products, rules, pricingResult] = await Promise.all([
      fetchProductsByIds(supabase, productIds),
      fetchActiveCompatibilityRules(supabase),
      fetchActivePricingConfig(supabase),
    ]);

    const productsById = new Map(products.map((p) => [p.id, p]));
    const calc = calculateQuotation(parsed.data.items, productsById, pricingResult.config);

    if (!calc.ok) {
      return jsonResponse(
        {
          ok: false,
          code: calc.code,
          error: calc.message,
          productId: calc.productId,
        },
        400
      );
    }

    const compatEntries = calc.items.map((item) => ({
      product: productsById.get(item.product_id)!,
      quantity: item.quantity,
    }));
    const compatibility = evaluateCompatibility(compatEntries, rules, parsed.data.system_type);

    return jsonResponse({
      ok: true,
      items: calc.items,
      totals: calc.totals,
      compatibility,
      pricing_config_from_db: pricingResult.fromDb,
      terms_and_conditions: pricingResult.config.terms_and_conditions,
    });
  } catch {
    return jsonResponse({ error: 'Unable to validate quotation selection right now.' }, 500);
  }
};

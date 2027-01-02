import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import {
  ALLOWED_QUOTATION_TRANSITIONS,
  type QuotationStatus,
} from '../../../../lib/catalog-types';
import { adminQuotationUpdateSchema } from '../../../../lib/catalog-validation';
import { buildProductImagePublicUrl } from '../../../../lib/product-storage';
import { createSupabaseServerClient } from '../../../../lib/supabase';

export const GET: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid quotation ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const [quoteRes, itemsRes, auditRes] = await Promise.all([
    supabase
      .from('quotations')
      .select(
        'id, quotation_number, pricing_config_id, customer_name, customer_phone, customer_email, customer_address, customer_city, customer_state, customer_pincode, system_type, subtotal, installation_charges, transportation_charges, extra_charges_total, discount_amount, taxable_amount, tax_amount, grand_total, currency, pricing_snapshot, compatibility_snapshot, valid_until, status, pdf_storage_path, pdf_version, revision_number, customer_notes, admin_notes, source_page, created_at, updated_at'
      )
      .eq('id', idCheck.data)
      .maybeSingle(),
    supabase
      .from('quotation_items')
      .select('*')
      .eq('quotation_id', idCheck.data)
      .order('created_at', { ascending: true }),
    supabase
      .from('quotation_audit_logs')
      .select('id, quotation_id, event_type, old_status, new_status, actor_type, actor_id, details, created_at')
      .eq('quotation_id', idCheck.data)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (quoteRes.error) return jsonResponse({ error: 'Failed to load quotation.' }, 500);
  if (!quoteRes.data) return jsonResponse({ error: 'Quotation not found.' }, 404);

  const q = quoteRes.data;
  return jsonResponse({
    quotation: {
      ...q,
      subtotal: Number(q.subtotal),
      installation_charges: Number(q.installation_charges),
      transportation_charges: Number(q.transportation_charges),
      extra_charges_total: Number(q.extra_charges_total),
      discount_amount: Number(q.discount_amount),
      taxable_amount: Number(q.taxable_amount),
      tax_amount: Number(q.tax_amount),
      grand_total: Number(q.grand_total),
    },
    items: (itemsRes.data ?? []).map((it) => ({
      ...it,
      quantity: Number(it.quantity),
      unit_price_snapshot: Number(it.unit_price_snapshot),
      line_total: Number(it.line_total),
      image_url: buildProductImagePublicUrl(it.image_path_snapshot, supabase),
    })),
    auditLogs: auditRes.data ?? [],
    allowedNextStatuses: ALLOWED_QUOTATION_TRANSITIONS[q.status as QuotationStatus] ?? [],
  });
};

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid quotation ID is required.' }, 400);

  const rawBody = await parseJsonBody(request, 16 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = adminQuotationUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid quotation update.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: current, error: fetchErr } = await supabase
    .from('quotations')
    .select('id, status, admin_notes')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (fetchErr || !current) return jsonResponse({ error: 'Quotation not found.' }, 404);

  const updates: Record<string, unknown> = {};
  const auditEntries: Array<Record<string, unknown>> = [];

  if (parsed.data.status && parsed.data.status !== current.status) {
    const allowed = ALLOWED_QUOTATION_TRANSITIONS[current.status as QuotationStatus] ?? [];
    if (!allowed.includes(parsed.data.status)) {
      return jsonResponse(
        {
          error: `Invalid status transition from "${current.status}" to "${parsed.data.status}".`,
          allowedNextStatuses: allowed,
        },
        400
      );
    }
    updates.status = parsed.data.status;
    auditEntries.push({
      quotation_id: idCheck.data,
      event_type: 'status_changed',
      old_status: current.status,
      new_status: parsed.data.status,
      actor_type: 'admin',
      actor_id: admin.userId,
      details: { actor_email: admin.email },
    });
  }

  if (parsed.data.admin_notes !== undefined && parsed.data.admin_notes !== current.admin_notes) {
    updates.admin_notes = parsed.data.admin_notes;
    auditEntries.push({
      quotation_id: idCheck.data,
      event_type: 'notes_updated',
      actor_type: 'admin',
      actor_id: admin.userId,
      details: { actor_email: admin.email },
    });
  }

  if (Object.keys(updates).length === 0) {
    return jsonResponse({ error: 'No changes to save.' }, 400);
  }

  const { data: updated, error: updErr } = await supabase
    .from('quotations')
    .update(updates)
    .eq('id', idCheck.data)
    .select('id, quotation_number, status, admin_notes, updated_at')
    .single();

  if (updErr || !updated) return jsonResponse({ error: 'Failed to update quotation.' }, 500);

  if (auditEntries.length > 0) {
    await supabase.from('quotation_audit_logs').insert(auditEntries);
  }

  return jsonResponse({
    quotation: updated,
    allowedNextStatuses: ALLOWED_QUOTATION_TRANSITIONS[updated.status as QuotationStatus] ?? [],
  });
};

export const DELETE: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid quotation ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: deleted, error } = await supabase
    .from('quotations')
    .delete()
    .eq('id', idCheck.data)
    .select('id');

  if (error) return jsonResponse({ error: 'Failed to delete quotation.' }, 500);
  if (!deleted || deleted.length === 0) return jsonResponse({ error: 'Quotation not found.' }, 404);
  return jsonResponse({ deleted: true, id: idCheck.data });
};

import type { APIRoute } from 'astro';
import {
  jsonResponse,
  requireActiveAdmin,
  sanitizePostgrestSearch,
} from '../../../../lib/admin-helpers';
import { quotationStatusSchema } from '../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { isValidIsoDate } from '../../../../lib/validation';

export const GET: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    50,
    Math.max(5, Number.parseInt(url.searchParams.get('pageSize') || '15', 10) || 15)
  );
  const statusParam = url.searchParams.get('status') || '';
  const dateFrom = url.searchParams.get('from') || '';
  const dateTo = url.searchParams.get('to') || '';
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('quotations')
    .select(
      'id, quotation_number, customer_name, customer_phone, customer_email, customer_city, customer_state, system_type, subtotal, discount_amount, tax_amount, grand_total, currency, valid_until, status, pdf_version, revision_number, created_at, updated_at',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (statusParam && statusParam !== 'all') {
    const parsedStatus = quotationStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) {
      return jsonResponse({ error: 'Invalid quotation status filter.' }, 400);
    }
    query = query.eq('status', parsedStatus.data);
  }
  if (dateFrom && isValidIsoDate(dateFrom)) {
    query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`);
  }
  if (dateTo && isValidIsoDate(dateTo)) {
    query = query.lte('created_at', `${dateTo}T23:59:59.999Z`);
  }
  if (search) {
    query = query.or(
      `quotation_number.ilike.%${search}%,customer_name.ilike.%${search}%,customer_phone.ilike.%${search}%,customer_city.ilike.%${search}%`
    );
  }

  const { data, count, error } = await query;
  if (error) return jsonResponse({ error: 'Failed to load quotations.' }, 500);

  return jsonResponse({
    items: (data ?? []).map((q) => ({
      ...q,
      subtotal: Number(q.subtotal),
      discount_amount: Number(q.discount_amount),
      tax_amount: Number(q.tax_amount),
      grand_total: Number(q.grand_total),
    })),
    total: count ?? 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)),
  });
};

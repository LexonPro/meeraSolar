import type { APIRoute } from 'astro';
import {
  jsonResponse,
  requireActiveAdmin,
  sanitizePostgrestSearch,
} from '../../../../lib/admin-helpers';
import { quotationStatusSchema } from '../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { escapeCsvCell } from '../../../../lib/validation';

export const GET: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const statusParam = url.searchParams.get('status') || '';
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');

  let query = supabase
    .from('quotations')
    .select(
      'quotation_number, created_at, valid_until, status, customer_name, customer_phone, customer_email, customer_city, customer_state, customer_pincode, system_type, subtotal, installation_charges, transportation_charges, discount_amount, tax_amount, grand_total, admin_notes'
    )
    .order('created_at', { ascending: false })
    .limit(5000);

  if (statusParam && statusParam !== 'all') {
    const parsedStatus = quotationStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) return jsonResponse({ error: 'Invalid status filter.' }, 400);
    query = query.eq('status', parsedStatus.data);
  }
  if (search) {
    query = query.or(
      `quotation_number.ilike.%${search}%,customer_name.ilike.%${search}%,customer_phone.ilike.%${search}%`
    );
  }

  const { data, error } = await query;
  if (error) return jsonResponse({ error: 'Failed to export quotations.' }, 500);

  const header = [
    'Quotation Number',
    'Created At',
    'Valid Until',
    'Status',
    'Customer Name',
    'Phone',
    'Email',
    'City',
    'State',
    'PIN Code',
    'System Type',
    'Subtotal (INR)',
    'Installation (INR)',
    'Transport (INR)',
    'Discount (INR)',
    'Tax (INR)',
    'Grand Total (INR)',
    'Admin Notes',
  ].join(',');

  const rows = (data ?? []).map((r) =>
    [
      r.quotation_number,
      r.created_at,
      r.valid_until,
      r.status,
      r.customer_name,
      r.customer_phone,
      r.customer_email ?? '',
      r.customer_city,
      r.customer_state,
      r.customer_pincode,
      r.system_type,
      r.subtotal,
      r.installation_charges,
      r.transportation_charges,
      r.discount_amount,
      r.tax_amount,
      r.grand_total,
      r.admin_notes,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csv = [header, ...rows].join('\r\n');
  const today = new Date().toISOString().split('T')[0];

  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="meera-solar-quotations-${today}.csv"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
};

import type { APIRoute } from 'astro';
import {
  jsonResponse,
  requireActiveAdmin,
  sanitizePostgrestSearch,
} from '../../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { enquiryStatusSchema, escapeCsvCell } from '../../../../lib/validation';

export const GET: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const statusParam = url.searchParams.get('status') || '';
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');

  let query = supabase
    .from('enquiries')
    .select('id, created_at, status, name, phone, email, service_requested, message, source_page, notes')
    .order('created_at', { ascending: false })
    .limit(5000);

  if (statusParam && statusParam !== 'all') {
    const parsedStatus = enquiryStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) {
      return jsonResponse({ error: 'Invalid status filter.' }, 400);
    }
    query = query.eq('status', parsedStatus.data);
  }

  if (search) {
    query = query.or(
      `name.ilike.%${search}%,phone.ilike.%${search}%,service_requested.ilike.%${search}%,message.ilike.%${search}%`
    );
  }

  const { data, error } = await query;
  if (error) return jsonResponse({ error: 'Failed to export enquiries.' }, 500);

  const header = [
    'ID',
    'Submitted At',
    'Status',
    'Name',
    'Phone',
    'Email',
    'Service Requested',
    'Message',
    'Source Page',
    'Admin Notes',
  ].join(',');

  const rows = (data ?? []).map((row) =>
    [
      row.id,
      row.created_at,
      row.status,
      row.name,
      row.phone,
      row.email ?? '',
      row.service_requested,
      row.message,
      row.source_page,
      row.notes,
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
      'Content-Disposition': `attachment; filename="meera-solar-enquiries-${today}.csv"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
};

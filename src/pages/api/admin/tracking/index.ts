import type { APIRoute } from 'astro';
import {
  jsonResponse,
  requireActiveAdmin,
  sanitizePostgrestSearch,
} from '../../../../lib/admin-helpers';
import {
  isInstallationDelayed,
  trackingStageSchema,
  trackingStatusSchema,
  type TrackingDashboardMetrics,
  type TrackingStatus,
} from '../../../../lib/installation-tracking';
import { createSupabaseServerClient } from '../../../../lib/supabase';

async function computeDashboardMetrics(
  supabase: NonNullable<ReturnType<typeof createSupabaseServerClient>>
): Promise<TrackingDashboardMetrics> {
  const { data } = await supabase
    .from('installation_tracking')
    .select('current_stage, overall_status, expected_completion_date');

  const rows = data ?? [];
  const todayIso = new Date().toISOString().slice(0, 10);

  const metrics: TrackingDashboardMetrics = {
    total: rows.length,
    enquiry_received: 0,
    site_inspection_pending: 0,
    quotation_approval_pending: 0,
    material_procurement: 0,
    installation_in_progress: 0,
    testing_and_commissioning: 0,
    completed: 0,
    delayed: 0,
  };

  for (const r of rows) {
    if (r.current_stage === 'enquiry_received') metrics.enquiry_received += 1;
    if (r.current_stage === 'site_inspection' && r.overall_status !== 'completed') {
      metrics.site_inspection_pending += 1;
    }
    if (r.current_stage === 'quotation_approval' && r.overall_status !== 'completed') {
      metrics.quotation_approval_pending += 1;
    }
    if (r.current_stage === 'material_procurement') metrics.material_procurement += 1;
    if (r.current_stage === 'installation' && r.overall_status !== 'completed') {
      metrics.installation_in_progress += 1;
    }
    if (r.current_stage === 'testing_and_commissioning') {
      metrics.testing_and_commissioning += 1;
    }
    if (r.current_stage === 'project_completed' || r.overall_status === 'completed') {
      metrics.completed += 1;
    }
    if (
      r.overall_status !== 'completed' &&
      (r.overall_status === 'on_hold' ||
        (r.expected_completion_date && r.expected_completion_date < todayIso))
    ) {
      metrics.delayed += 1;
    }
  }

  return metrics;
}

export const GET: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(5, Number.parseInt(url.searchParams.get('pageSize') || '20', 10) || 20));
  const stageParam = url.searchParams.get('stage') || '';
  const statusParam = url.searchParams.get('status') || '';
  const delayedOnly = url.searchParams.get('delayed') === 'true';
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('installation_tracking')
    .select(
      'id, project_id, enquiry_id, quotation_id, tracking_id, customer_name, customer_phone, customer_email, current_stage, overall_status, expected_completion_date, customer_summary, created_at, updated_at, projects(id, title, slug, location, system_type, project_category, capacity_kw, status, project_status)',
      { count: 'exact' }
    );

  if (stageParam && stageParam !== 'all') {
    const sCheck = trackingStageSchema.safeParse(stageParam);
    if (!sCheck.success) return jsonResponse({ error: 'Invalid stage filter.' }, 400);
    query = query.eq('current_stage', sCheck.data);
  }

  if (statusParam && statusParam !== 'all') {
    const stCheck = trackingStatusSchema.safeParse(statusParam);
    if (!stCheck.success) return jsonResponse({ error: 'Invalid status filter.' }, 400);
    query = query.eq('overall_status', stCheck.data);
  }

  if (delayedOnly) {
    const todayIso = new Date().toISOString().slice(0, 10);
    query = query
      .neq('overall_status', 'completed')
      .or(`overall_status.eq.on_hold,expected_completion_date.lt.${todayIso}`);
  }

  if (search) {
    query = query.or(
      `tracking_id.ilike.%${search}%,customer_name.ilike.%${search}%,customer_phone.ilike.%${search}%,customer_email.ilike.%${search}%`
    );
  }

  const { data, count, error } = await query
    .order('updated_at', { ascending: false })
    .range(from, to);

  if (error) {
    return jsonResponse({ error: 'Failed to load installation tracking records.' }, 500);
  }

  const metrics = await computeDashboardMetrics(supabase);
  const items = (data ?? []).map((row) => ({
    ...row,
    is_delayed: isInstallationDelayed(
      row.expected_completion_date,
      row.overall_status as TrackingStatus
    ),
  }));

  return jsonResponse({
    items,
    total: count ?? 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)),
    metrics,
  });
};

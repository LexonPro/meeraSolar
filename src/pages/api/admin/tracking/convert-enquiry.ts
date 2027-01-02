import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
} from '../../../../lib/admin-helpers';
import {
  convertEnquirySchema,
  generateTrackingId,
} from '../../../../lib/installation-tracking';
import { createSupabaseAdminClient } from '../../../../lib/supabase';
import { emitInstallationNotification } from '../../../../lib/tracking-notifications';
import { toSlug } from '../../../../lib/validation';

export const POST: APIRoute = async ({ request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 16 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = convertEnquirySchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid conversion details.' },
      400
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const d = parsed.data;
  const baseSlug = toSlug(d.project_title) || 'solar-installation';

  let created: { id: string; project_id: string; tracking_id: string } | null = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const trackingId = generateTrackingId();
    const slugSuffix = trackingId.slice(-4).toLowerCase();
    const projectSlug = `${baseSlug.slice(0, 100)}-${slugSuffix}`;

    const { data, error } = await supabase.rpc('create_installation_from_enquiry', {
      p_enquiry_id: d.enquiry_id,
      p_tracking_id: trackingId,
      p_project_title: d.project_title,
      p_project_slug: projectSlug,
      p_location: d.location,
      p_project_category: d.project_category,
      p_system_type: d.system_type,
      p_capacity_kw: d.capacity_kw,
      p_expected_completion_date: d.expected_completion_date,
      p_actor_user_id: admin.userId,
      p_quotation_id: d.quotation_id,
    });

    if (!error && data) {
      created = data as { id: string; project_id: string; tracking_id: string };
      break;
    }

    const msg = error?.message || '';
    if (msg.includes('ENQUIRY_NOT_FOUND')) {
      return jsonResponse({ error: 'Enquiry not found.' }, 404);
    }
    if (msg.includes('ENQUIRY_ALREADY_CONVERTED')) {
      return jsonResponse(
        { error: 'This enquiry has already been converted into an installation project.' },
        409
      );
    }
    // Retry on unique collision for tracking_id or slug
    if (error?.code === '23505') {
      continue;
    }
    return jsonResponse({ error: 'Failed to convert enquiry into installation project.' }, 500);
  }

  if (!created) {
    return jsonResponse({ error: 'Could not allocate a unique tracking ID. Please retry.' }, 500);
  }

  // Trigger deduplicated creation notification (safe even if external provider is unset)
  const { data: enq } = await supabase
    .from('enquiries')
    .select('phone, email')
    .eq('id', d.enquiry_id)
    .maybeSingle();

  let notifications: Array<{ channel: string; status: string }> = [];
  if (enq?.phone) {
    const dispatched = await emitInstallationNotification(supabase, {
      trackingRecordId: created.id,
      projectId: created.project_id,
      trackingId: created.tracking_id,
      customerEmail: enq.email ? enq.email.toLowerCase() : null,
      customerPhone: enq.phone,
      type: 'project_created',
      qualifier: 'initial',
      expectedCompletionDate: d.expected_completion_date,
    });
    notifications = dispatched.map((o) => ({ channel: o.channel, status: o.result.status }));
  }

  return jsonResponse({ created, notifications }, 201);
};

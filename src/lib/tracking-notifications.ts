import type { SupabaseClient } from '@supabase/supabase-js';
import type { NotificationType } from './installation-tracking';
import { getCanonicalBaseUrl } from './seo';

function readEnv(name: string): string | undefined {
  const fromMeta = (import.meta.env as Record<string, string | undefined>)[name];
  const fromProc = typeof process !== 'undefined' ? process.env[name] : undefined;
  const val = (fromMeta ?? fromProc)?.trim();
  return val && val.length > 0 ? val : undefined;
}

export type DeliveryStatus =
  | 'pending'
  | 'sent'
  | 'failed'
  | 'queued_awaiting_provider'
  | 'skipped_no_recipient';

export interface NotificationDispatchResult {
  status: DeliveryStatus;
  provider: string;
  error?: string;
}

export interface NotificationMessage {
  subject: string;
  body: string;
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(readEnv('RESEND_API_KEY') && readEnv('NOTIFICATION_FROM_EMAIL'));
}

export function isWhatsAppProviderConfigured(): boolean {
  return Boolean(readEnv('WHATSAPP_API_URL') && readEnv('WHATSAPP_API_TOKEN'));
}

/**
 * Builds customer-safe notification text.
 * Tracking links NEVER embed sensitive project data, PII, or auth tokens.
 */
export function buildNotificationContent(
  type: NotificationType,
  context: {
    trackingId: string;
    expectedCompletionDate?: string | null;
    note?: string;
  }
): NotificationMessage {
  const trackingUrl = `${getCanonicalBaseUrl()}/track-installation`;
  const baseLine = `Tracking ID: ${context.trackingId}\nCheck status securely at: ${trackingUrl}`;
  const noteSuffix = context.note ? `\nNote: ${context.note}` : '';

  switch (type) {
    case 'project_created':
      return {
        subject: `Meera Solar — Installation Tracking Activated (${context.trackingId})`,
        body: `Your solar installation project has been registered with Meera Enterprises (Solar).\n${baseLine}${
          context.expectedCompletionDate ? `\nEstimated completion: ${context.expectedCompletionDate}` : ''
        }\nVerify with your registered mobile number or email on the tracking page to view progress.`,
      };
    case 'site_inspection_completed':
      return {
        subject: `Meera Solar — Site Inspection Completed (${context.trackingId})`,
        body: `Your site inspection has been completed.${noteSuffix}\n${baseLine}`,
      };
    case 'quotation_approved':
      return {
        subject: `Meera Solar — Quotation Approved (${context.trackingId})`,
        body: `Your quotation approval stage is complete.${noteSuffix}\n${baseLine}`,
      };
    case 'material_procurement_started':
      return {
        subject: `Meera Solar — Material Procurement Started (${context.trackingId})`,
        body: `Material procurement for your solar installation is now in progress.${noteSuffix}\n${baseLine}`,
      };
    case 'material_procurement_completed':
      return {
        subject: `Meera Solar — Material Procurement Completed (${context.trackingId})`,
        body: `Required solar materials have been procured.${noteSuffix}\n${baseLine}`,
      };
    case 'installation_started':
      return {
        subject: `Meera Solar — Installation Started (${context.trackingId})`,
        body: `On-site solar installation work has begun.${noteSuffix}\n${baseLine}`,
      };
    case 'installation_completed':
      return {
        subject: `Meera Solar — Installation Completed (${context.trackingId})`,
        body: `Physical installation work is complete and moving toward testing and commissioning.${noteSuffix}\n${baseLine}`,
      };
    case 'testing_commissioning_completed':
      return {
        subject: `Meera Solar — Testing & Commissioning Completed (${context.trackingId})`,
        body: `System testing and commissioning checks are complete.${noteSuffix}\n${baseLine}`,
      };
    case 'project_completed':
      return {
        subject: `Meera Solar — Solar Installation Completed (${context.trackingId})`,
        body: `Your solar installation project is marked completed. Thank you for choosing Meera Enterprises (Solar).${noteSuffix}\n${baseLine}`,
      };
    case 'completion_date_changed':
      return {
        subject: `Meera Solar — Updated Completion Estimate (${context.trackingId})`,
        body: `Your expected completion date has been updated${
          context.expectedCompletionDate ? ` to ${context.expectedCompletionDate}` : ''
        }.${noteSuffix}\n${baseLine}`,
      };
    case 'installation_delayed':
      return {
        subject: `Meera Solar — Installation Schedule Update (${context.trackingId})`,
        body: `Your solar installation is temporarily delayed or on hold.${
          context.expectedCompletionDate ? ` Revised estimate: ${context.expectedCompletionDate}.` : ''
        }${noteSuffix}\n${baseLine}`,
      };
    case 'verification_code':
      return {
        subject: `Meera Solar — Tracking Verification Code`,
        body: `Use the verification code provided separately to access your installation status. It expires in 10 minutes. Do not share this code.`,
      };
  }
}

export function buildNotificationDedupeKey(
  trackingRecordId: string,
  channel: 'email' | 'whatsapp',
  type: NotificationType,
  qualifier: string
): string {
  return `${trackingRecordId}:${channel}:${type}:${qualifier}`.slice(0, 200);
}

/**
 * Provider abstraction: sends email via Resend REST API ONLY if credentials exist.
 * Never invents credentials or logs recipient addresses/OTP content.
 */
async function sendEmailViaProvider(
  to: string,
  subject: string,
  text: string
): Promise<NotificationDispatchResult> {
  const apiKey = readEnv('RESEND_API_KEY');
  const fromEmail = readEnv('NOTIFICATION_FROM_EMAIL');
  if (!apiKey || !fromEmail) {
    return { status: 'queued_awaiting_provider', provider: 'email_unconfigured' };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        text,
      }),
    });

    if (!res.ok) {
      return {
        status: 'failed',
        provider: 'resend',
        error: `Email provider returned HTTP ${res.status}.`,
      };
    }
    return { status: 'sent', provider: 'resend' };
  } catch {
    return {
      status: 'failed',
      provider: 'resend',
      error: 'Email provider network request failed.',
    };
  }
}

/**
 * Provider abstraction stub for WhatsApp Business API.
 * Never invents credentials or claims messages were sent when unconfigured.
 */
async function sendWhatsAppViaProvider(
  toPhoneE164: string,
  text: string
): Promise<NotificationDispatchResult> {
  const apiUrl = readEnv('WHATSAPP_API_URL');
  const apiToken = readEnv('WHATSAPP_API_TOKEN');
  if (!apiUrl || !apiToken) {
    return { status: 'queued_awaiting_provider', provider: 'whatsapp_unconfigured' };
  }

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: toPhoneE164,
        type: 'text',
        text: { body: text },
      }),
    });

    if (!res.ok) {
      return {
        status: 'failed',
        provider: 'whatsapp_webhook',
        error: `WhatsApp provider returned HTTP ${res.status}.`,
      };
    }
    return { status: 'sent', provider: 'whatsapp_webhook' };
  } catch {
    return {
      status: 'failed',
      provider: 'whatsapp_webhook',
      error: 'WhatsApp provider network request failed.',
    };
  }
}

/**
 * Dispatches a one-time verification OTP WITHOUT persisting or logging the plaintext code.
 */
export async function dispatchVerificationOtp(
  supabase: SupabaseClient,
  params: {
    trackingRecordId: string;
    projectId: string;
    trackingId: string;
    contactType: 'email' | 'phone';
    contactValue: string;
    otpCode: string;
    challengeId: string;
  }
): Promise<NotificationDispatchResult> {
  const subject = 'Meera Solar — Tracking Verification Code';
  const liveBody = `Your Meera Solar installation tracking verification code is ${params.otpCode}. It expires in 10 minutes. Do not share this code with anyone.`;
  const redactedMessage = 'One-time verification code dispatched (redacted).';

  const result =
    params.contactType === 'email'
      ? await sendEmailViaProvider(params.contactValue, subject, liveBody)
      : await sendWhatsAppViaProvider(params.contactValue, liveBody);

  const dedupeKey = buildNotificationDedupeKey(
    params.trackingRecordId,
    params.contactType === 'email' ? 'email' : 'whatsapp',
    'verification_code',
    params.challengeId
  );

  await supabase.from('installation_notifications').insert({
    tracking_record_id: params.trackingRecordId,
    project_id: params.projectId,
    notification_type: 'verification_code',
    channel: params.contactType === 'email' ? 'email' : 'whatsapp',
    recipient: params.contactValue,
    subject,
    message: redactedMessage,
    dedupe_key: dedupeKey,
    delivery_status: result.status,
    provider: result.provider,
    attempt_count: 1,
    last_error: result.error || '',
    sent_at: result.status === 'sent' ? new Date().toISOString() : null,
  });

  return result;
}

/**
 * Records deduplicated stage/schedule notifications and dispatches via configured providers.
 * Always emits email (when customer email exists) and WhatsApp queue entry (when phone exists).
 */
export async function emitInstallationNotification(
  supabase: SupabaseClient,
  params: {
    trackingRecordId: string;
    projectId: string;
    trackingId: string;
    customerEmail: string | null;
    customerPhone: string;
    type: NotificationType;
    qualifier: string;
    expectedCompletionDate?: string | null;
    note?: string;
  }
): Promise<Array<{ channel: 'email' | 'whatsapp'; result: NotificationDispatchResult }>> {
  const content = buildNotificationContent(params.type, {
    trackingId: params.trackingId,
    expectedCompletionDate: params.expectedCompletionDate,
    note: params.note,
  });

  const outputs: Array<{ channel: 'email' | 'whatsapp'; result: NotificationDispatchResult }> = [];

  if (params.customerEmail) {
    const dedupeKey = buildNotificationDedupeKey(
      params.trackingRecordId,
      'email',
      params.type,
      params.qualifier
    );
    const { data: existing } = await supabase
      .from('installation_notifications')
      .select('id')
      .eq('dedupe_key', dedupeKey)
      .maybeSingle();

    if (!existing) {
      const result = await sendEmailViaProvider(params.customerEmail, content.subject, content.body);
      await supabase.from('installation_notifications').insert({
        tracking_record_id: params.trackingRecordId,
        project_id: params.projectId,
        notification_type: params.type,
        channel: 'email',
        recipient: params.customerEmail,
        subject: content.subject,
        message: content.body,
        dedupe_key: dedupeKey,
        delivery_status: result.status,
        provider: result.provider,
        attempt_count: 1,
        last_error: result.error || '',
        sent_at: result.status === 'sent' ? new Date().toISOString() : null,
      });
      outputs.push({ channel: 'email', result });
    }
  }

  if (params.customerPhone) {
    const dedupeKey = buildNotificationDedupeKey(
      params.trackingRecordId,
      'whatsapp',
      params.type,
      params.qualifier
    );
    const { data: existing } = await supabase
      .from('installation_notifications')
      .select('id')
      .eq('dedupe_key', dedupeKey)
      .maybeSingle();

    if (!existing) {
      const result = await sendWhatsAppViaProvider(params.customerPhone, content.body);
      await supabase.from('installation_notifications').insert({
        tracking_record_id: params.trackingRecordId,
        project_id: params.projectId,
        notification_type: params.type,
        channel: 'whatsapp',
        recipient: params.customerPhone,
        subject: content.subject,
        message: content.body,
        dedupe_key: dedupeKey,
        delivery_status: result.status,
        provider: result.provider,
        attempt_count: 1,
        last_error: result.error || '',
        sent_at: result.status === 'sent' ? new Date().toISOString() : null,
      });
      outputs.push({ channel: 'whatsapp', result });
    }
  }

  return outputs;
}

/**
 * Safely retries a failed or queued non-OTP notification record.
 */
export async function retryNotificationRecord(
  supabase: SupabaseClient,
  notificationId: string
): Promise<{ ok: boolean; status?: DeliveryStatus; error?: string }> {
  const { data: row, error } = await supabase
    .from('installation_notifications')
    .select('*')
    .eq('id', notificationId)
    .maybeSingle();

  if (error || !row) return { ok: false, error: 'Notification not found.' };
  if (row.notification_type === 'verification_code') {
    return { ok: false, error: 'One-time verification codes cannot be retried for security reasons.' };
  }
  if (row.delivery_status === 'sent') {
    return { ok: false, error: 'Notification was already delivered.' };
  }
  if (row.attempt_count >= 10) {
    return { ok: false, error: 'Maximum retry attempts reached.' };
  }

  const dispatchResult =
    row.channel === 'email'
      ? await sendEmailViaProvider(row.recipient, row.subject, row.message)
      : await sendWhatsAppViaProvider(row.recipient, row.message);

  await supabase
    .from('installation_notifications')
    .update({
      delivery_status: dispatchResult.status,
      provider: dispatchResult.provider,
      attempt_count: (row.attempt_count || 0) + 1,
      last_error: dispatchResult.error || '',
      sent_at: dispatchResult.status === 'sent' ? new Date().toISOString() : null,
    })
    .eq('id', notificationId);

  return { ok: true, status: dispatchResult.status };
}

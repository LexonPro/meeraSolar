import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { jsonResponse } from '../../../lib/admin-helpers';
import type { QuotationItemRecord, QuotationRecord } from '../../../lib/catalog-types';
import { getSiteSettings } from '../../../lib/content';
import { PRODUCT_IMAGES_BUCKET, isValidProductStoragePath } from '../../../lib/product-storage';
import { generateQuotationPdfBytes } from '../../../lib/quotation-pdf';
import {
  isValidQuotationNumber,
  verifyQuotationAccessToken,
} from '../../../lib/quotation-security';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseAdminClient } from '../../../lib/supabase';

export const GET: APIRoute = async ({ url, request }) => {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`quote-pdf-public:${ip}`, 15, 10 * 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many PDF download requests. Please wait briefly and try again.' },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const number = (url.searchParams.get('number') || '').trim();
  const token = (url.searchParams.get('token') || '').trim();

  if (!isValidQuotationNumber(number) || !token || token.length < 32) {
    return jsonResponse({ error: 'Invalid quotation access credentials.' }, 401);
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonResponse({ error: 'Quotation service is not currently available.' }, 503);
  }

  try {
    const { data: quoteRow, error } = await supabase
      .from('quotations')
      .select(
        'id, quotation_number, pricing_config_id, customer_name, customer_phone, customer_email, customer_address, customer_city, customer_state, customer_pincode, system_type, subtotal, installation_charges, transportation_charges, extra_charges_total, discount_amount, taxable_amount, tax_amount, grand_total, currency, pricing_snapshot, compatibility_snapshot, valid_until, status, public_access_token_hash, token_expires_at, pdf_storage_path, pdf_version, revision_number, customer_notes, admin_notes, source_page, created_at, updated_at'
      )
      .eq('quotation_number', number)
      .maybeSingle();

    // Generic 403/404 response to avoid quotation number enumeration
    if (error || !quoteRow) {
      return jsonResponse({ error: 'Quotation not found or access token invalid.' }, 403);
    }

    const tokenOk = verifyQuotationAccessToken(token, String(quoteRow.public_access_token_hash));
    const expired = new Date(String(quoteRow.token_expires_at)).getTime() < Date.now();
    if (!tokenOk || expired) {
      return jsonResponse({ error: 'Quotation link is invalid or expired.' }, 403);
    }

    const { data: itemRows, error: itemsErr } = await supabase
      .from('quotation_items')
      .select(
        'id, quotation_id, product_id, category_name_snapshot, product_name_snapshot, brand_snapshot, model_snapshot, sku_snapshot, specifications_snapshot, image_path_snapshot, unit_snapshot, warranty_snapshot, quantity, unit_price_snapshot, line_total, created_at'
      )
      .eq('quotation_id', quoteRow.id)
      .order('created_at', { ascending: true });

    if (itemsErr || !itemRows) {
      return jsonResponse({ error: 'Unable to prepare quotation PDF.' }, 500);
    }

    // Best-effort immutable thumbnail loading from product-images (converted to PNG for pdf-lib)
    const thumbnails = new Map<string, { bytes: Uint8Array; mime: string }>();
    for (const row of itemRows.slice(0, 20)) {
      const storagePath = row.image_path_snapshot;
      if (!storagePath || thumbnails.has(storagePath) || !isValidProductStoragePath(storagePath)) {
        continue;
      }
      try {
        const { data: blob } = await supabase.storage
          .from(PRODUCT_IMAGES_BUCKET)
          .download(storagePath);
        if (blob) {
          const buf = Buffer.from(await blob.arrayBuffer());
          const png = await sharp(buf, { limitInputPixels: 20_000_000 })
            .resize({ width: 96, height: 96, fit: 'cover' })
            .png({ compressionLevel: 9 })
            .toBuffer();
          thumbnails.set(storagePath, { bytes: new Uint8Array(png), mime: 'image/png' });
        }
      } catch {
        // Ignore individual missing thumbnail without failing PDF generation
      }
    }

    const { settings } = await getSiteSettings();
    const quotation: QuotationRecord = {
      ...(quoteRow as unknown as QuotationRecord),
      subtotal: Number(quoteRow.subtotal),
      installation_charges: Number(quoteRow.installation_charges),
      transportation_charges: Number(quoteRow.transportation_charges),
      extra_charges_total: Number(quoteRow.extra_charges_total),
      discount_amount: Number(quoteRow.discount_amount),
      taxable_amount: Number(quoteRow.taxable_amount),
      tax_amount: Number(quoteRow.tax_amount),
      grand_total: Number(quoteRow.grand_total),
    };
    const items: QuotationItemRecord[] = itemRows.map((it) => ({
      ...(it as unknown as QuotationItemRecord),
      quantity: Number(it.quantity),
      unit_price_snapshot: Number(it.unit_price_snapshot),
      line_total: Number(it.line_total),
    }));

    const pdfBytes = await generateQuotationPdfBytes(quotation, items, settings.business, {
      itemThumbnails: thumbnails,
    });

    await supabase.from('quotation_audit_logs').insert({
      quotation_id: quotation.id,
      event_type: 'pdf_downloaded',
      actor_type: 'customer',
      details: { via: 'access_token' },
    });

    const safeFilename = `${quotation.quotation_number.replace(/[^A-Z0-9-]/gi, '')}.pdf`;
    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Robots-Tag': 'noindex, nofollow',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return jsonResponse({ error: 'Unable to generate quotation PDF right now.' }, 500);
  }
};

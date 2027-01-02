import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { jsonResponse, requireActiveAdmin, uuidSchema } from '../../../../../lib/admin-helpers';
import type { QuotationItemRecord, QuotationRecord } from '../../../../../lib/catalog-types';
import { getSiteSettings } from '../../../../../lib/content';
import {
  PRODUCT_IMAGES_BUCKET,
  isValidProductStoragePath,
  uploadQuotationPdf,
} from '../../../../../lib/product-storage';
import { generateQuotationPdfBytes } from '../../../../../lib/quotation-pdf';
import { createSupabaseServerClient } from '../../../../../lib/supabase';

export const GET: APIRoute = async ({ params, url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid quotation ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const shouldArchive = url.searchParams.get('archive') === '1';

  const [quoteRes, itemsRes] = await Promise.all([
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
  ]);

  if (quoteRes.error || !quoteRes.data) {
    return jsonResponse({ error: 'Quotation not found.' }, 404);
  }
  if (itemsRes.error || !itemsRes.data) {
    return jsonResponse({ error: 'Unable to load quotation items.' }, 500);
  }

  // Load best-effort thumbnails strictly from product-images snapshot paths
  const thumbnails = new Map<string, { bytes: Uint8Array; mime: string }>();
  for (const row of itemsRes.data.slice(0, 20)) {
    const storagePath = row.image_path_snapshot;
    if (!storagePath || thumbnails.has(storagePath) || !isValidProductStoragePath(storagePath)) {
      continue;
    }
    try {
      const { data: blob } = await supabase.storage
        .from(PRODUCT_IMAGES_BUCKET)
        .download(storagePath);
      if (blob) {
        const png = await sharp(Buffer.from(await blob.arrayBuffer()), {
          limitInputPixels: 20_000_000,
        })
          .resize({ width: 96, height: 96, fit: 'cover' })
          .png({ compressionLevel: 9 })
          .toBuffer();
        thumbnails.set(storagePath, { bytes: new Uint8Array(png), mime: 'image/png' });
      }
    } catch {
      // Skip missing thumbnail safely
    }
  }

  const q = quoteRes.data;
  const quotation: QuotationRecord = {
    ...(q as unknown as QuotationRecord),
    subtotal: Number(q.subtotal),
    installation_charges: Number(q.installation_charges),
    transportation_charges: Number(q.transportation_charges),
    extra_charges_total: Number(q.extra_charges_total),
    discount_amount: Number(q.discount_amount),
    taxable_amount: Number(q.taxable_amount),
    tax_amount: Number(q.tax_amount),
    grand_total: Number(q.grand_total),
  };
  const items: QuotationItemRecord[] = itemsRes.data.map((it) => ({
    ...(it as unknown as QuotationItemRecord),
    quantity: Number(it.quantity),
    unit_price_snapshot: Number(it.unit_price_snapshot),
    line_total: Number(it.line_total),
  }));

  try {
    const { settings } = await getSiteSettings();
    const pdfBytes = await generateQuotationPdfBytes(quotation, items, settings.business, {
      itemThumbnails: thumbnails,
    });

    if (shouldArchive) {
      const nextVersion = Number(quotation.pdf_version || 0) + 1;
      const stored = await uploadQuotationPdf(supabase, quotation.quotation_number, nextVersion, pdfBytes);
      if (stored.ok) {
        await supabase
          .from('quotations')
          .update({ pdf_storage_path: stored.storagePath, pdf_version: nextVersion })
          .eq('id', quotation.id);
      }
    }

    await supabase.from('quotation_audit_logs').insert({
      quotation_id: quotation.id,
      event_type: shouldArchive ? 'pdf_generated' : 'pdf_downloaded',
      actor_type: 'admin',
      actor_id: admin.userId,
      details: { actor_email: admin.email, archived: shouldArchive },
    });

    const safeName = `${quotation.quotation_number.replace(/[^A-Z0-9-]/gi, '')}.pdf`;
    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Robots-Tag': 'noindex, nofollow',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return jsonResponse({ error: 'Failed to generate quotation PDF.' }, 500);
  }
};

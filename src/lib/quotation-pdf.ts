import fs from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import type { QuotationItemRecord, QuotationRecord } from './catalog-types';
import { QUOTATION_STATUS_LABELS } from './catalog-types';
import type { BusinessSettings } from './defaults';
import { formatInr, formatQuantity } from './quotation-calc';

const NAVY = rgb(0x10 / 255, 0x24 / 255, 0x3a / 255);
const NAVY_SOFT = rgb(0x1a / 255, 0x35 / 255, 0x52 / 255);
const AMBER = rgb(0xf2 / 255, 0xa9 / 255, 0x3b / 255);
const TEAL = rgb(0x2b / 255, 0x5b / 255, 0x6c / 255);
const TEXT = rgb(0x16 / 255, 0x26 / 255, 0x38 / 255);
const MUTED = rgb(0x4b / 255, 0x5d / 255, 0x70 / 255);
const BORDER = rgb(0xd8 / 255, 0xd4 / 255, 0xc8 / 255);
const ROW_ALT = rgb(0xf8 / 255, 0xf7 / 255, 0xf2 / 255);
const WHITE = rgb(1, 1, 1);

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 36;
const CONTENT_W = A4_WIDTH - MARGIN_X * 2;
const FOOTER_SAFE_Y = 56;

let cachedAssets: {
  regularFont: Uint8Array;
  boldFont: Uint8Array;
  logoPng: Uint8Array | null;
} | null = null;

function resolveAssetPath(fileName: string): string {
  const candidates = [
    path.resolve(process.cwd(), 'src/assets/pdf', fileName),
    path.resolve(import.meta.dirname ?? process.cwd(), '../assets/pdf', fileName),
    path.resolve(process.cwd(), 'assets/pdf', fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Missing PDF asset: ${fileName}`);
}

function loadPdfAssets() {
  if (cachedAssets) return cachedAssets;
  const regularFont = new Uint8Array(fs.readFileSync(resolveAssetPath('NotoSans-Regular.ttf')));
  const boldFont = new Uint8Array(fs.readFileSync(resolveAssetPath('NotoSans-Bold.ttf')));
  let logoPng: Uint8Array | null = null;
  try {
    logoPng = new Uint8Array(fs.readFileSync(resolveAssetPath('meera-logo-mark.png')));
  } catch {
    logoPng = null;
  }
  cachedAssets = { regularFont, boldFont, logoPng };
  return cachedAssets;
}

function safePdfText(input: string): string {
  return String(input ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const paragraphs = safePdfText(text).split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Handle extremely long unbroken strings (SKUs / URLs)
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

function formatSpecSummary(specs: QuotationItemRecord['specifications_snapshot']): string {
  if (!specs || typeof specs !== 'object') return '';
  const entries = Object.entries(specs)
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .slice(0, 6)
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${String(v)}`);
  return entries.join(' · ');
}

function formatDateIn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function drawFooter(
  page: PDFPage,
  pageNumber: number,
  totalPages: number,
  quotationNumber: string,
  business: BusinessSettings,
  regular: PDFFont
) {
  page.drawLine({
    start: { x: MARGIN_X, y: 40 },
    end: { x: A4_WIDTH - MARGIN_X, y: 40 },
    thickness: 0.6,
    color: BORDER,
  });
  page.drawText(
    safePdfText(`${business.name} · ${business.phone} · ${business.email}`),
    { x: MARGIN_X, y: 27, size: 7.5, font: regular, color: MUTED }
  );
  const rightLabel = `${quotationNumber} · Page ${pageNumber} of ${totalPages}`;
  const rw = regular.widthOfTextAtSize(rightLabel, 7.5);
  page.drawText(rightLabel, {
    x: A4_WIDTH - MARGIN_X - rw,
    y: 27,
    size: 7.5,
    font: regular,
    color: MUTED,
  });
}

function drawTableHeader(page: PDFPage, y: number, bold: PDFFont): number {
  const headerH = 22;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - headerH,
    width: CONTENT_W,
    height: headerH,
    color: NAVY,
  });
  const cols = [
    { label: '#', x: MARGIN_X + 6 },
    { label: 'PRODUCT & SPECIFICATIONS', x: MARGIN_X + 24 },
    { label: 'QTY / UNIT', x: MARGIN_X + 318 },
    { label: 'UNIT PRICE', x: MARGIN_X + 382 },
    { label: 'LINE TOTAL', x: MARGIN_X + 455 },
  ];
  for (const col of cols) {
    page.drawText(col.label, {
      x: col.x,
      y: y - 14.5,
      size: 7.5,
      font: bold,
      color: WHITE,
    });
  }
  return y - headerH;
}

/**
 * Generates an immutable, multi-page A4 quotation PDF purely from the persisted
 * quotation snapshot (never re-reads live product prices or renders untrusted HTML).
 */
export async function generateQuotationPdfBytes(
  quotation: QuotationRecord,
  items: QuotationItemRecord[],
  business: BusinessSettings,
  options?: {
    itemThumbnails?: Map<string, { bytes: Uint8Array; mime: string }>;
  }
): Promise<Uint8Array> {
  const assets = loadPdfAssets();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  doc.setTitle(`Quotation ${quotation.quotation_number} — ${business.name}`);
  doc.setAuthor(business.name);
  doc.setSubject(`Solar Product Quotation ${quotation.quotation_number}`);
  doc.setCreator(`${business.name} Quotation System`);

  const regular = await doc.embedFont(assets.regularFont, { subset: true });
  const bold = await doc.embedFont(assets.boldFont, { subset: true });

  let logoImage: PDFImage | null = null;
  if (assets.logoPng) {
    try {
      logoImage = await doc.embedPng(assets.logoPng);
    } catch {
      logoImage = null;
    }
  }

  let page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = A4_HEIGHT - 32;

  const ensureSpace = (neededHeight: number, redrawTableHead = false) => {
    if (y - neededHeight < FOOTER_SAFE_Y) {
      page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - 36;
      // Compact continuation bar
      page.drawRectangle({ x: MARGIN_X, y: y - 2, width: CONTENT_W, height: 2, color: AMBER });
      page.drawText(`${business.name} — Quotation ${quotation.quotation_number} (continued)`, {
        x: MARGIN_X,
        y: y - 16,
        size: 8.5,
        font: bold,
        color: NAVY,
      });
      y -= 28;
      if (redrawTableHead) {
        y = drawTableHeader(page, y, bold);
      }
    }
  };

  // Header Banner
  const bannerH = 82;
  page.drawRectangle({ x: 0, y: A4_HEIGHT - bannerH, width: A4_WIDTH, height: bannerH, color: NAVY });
  page.drawRectangle({ x: 0, y: A4_HEIGHT - bannerH - 3, width: A4_WIDTH, height: 3, color: AMBER });

  let brandTextX = MARGIN_X;
  if (logoImage) {
    const logoH = 38;
    const logoW = (logoImage.width / logoImage.height) * logoH;
    page.drawImage(logoImage, {
      x: MARGIN_X,
      y: A4_HEIGHT - 22 - logoH,
      width: Math.min(logoW, 74),
      height: logoH,
    });
    brandTextX = MARGIN_X + Math.min(logoW, 74) + 12;
  }

  page.drawText(safePdfText(business.name), {
    x: brandTextX,
    y: A4_HEIGHT - 34,
    size: 14,
    font: bold,
    color: WHITE,
  });
  const addrLines = wrapText(business.address, regular, 7.6, 250);
  let addrY = A4_HEIGHT - 48;
  for (const line of addrLines.slice(0, 2)) {
    page.drawText(line, { x: brandTextX, y: addrY, size: 7.6, font: regular, color: rgb(0.86, 0.89, 0.92) });
    addrY -= 10;
  }
  page.drawText(safePdfText(`${business.phone} · ${business.email}`), {
    x: brandTextX,
    y: addrY,
    size: 7.6,
    font: regular,
    color: AMBER,
  });

  // Right-side Quotation Title
  const qLabel = 'SOLAR QUOTATION';
  const qLabelW = bold.widthOfTextAtSize(qLabel, 13);
  page.drawText(qLabel, {
    x: A4_WIDTH - MARGIN_X - qLabelW,
    y: A4_HEIGHT - 34,
    size: 13,
    font: bold,
    color: AMBER,
  });
  const numText = safePdfText(quotation.quotation_number);
  const numW = bold.widthOfTextAtSize(numText, 10);
  page.drawText(numText, {
    x: A4_WIDTH - MARGIN_X - numW,
    y: A4_HEIGHT - 50,
    size: 10,
    font: bold,
    color: WHITE,
  });
  const statusText = `Status: ${QUOTATION_STATUS_LABELS[quotation.status] || quotation.status} · Rev ${quotation.revision_number || 1}`;
  const stW = regular.widthOfTextAtSize(statusText, 7.6);
  page.drawText(statusText, {
    x: A4_WIDTH - MARGIN_X - stW,
    y: A4_HEIGHT - 64,
    size: 7.6,
    font: regular,
    color: rgb(0.84, 0.88, 0.92),
  });

  y = A4_HEIGHT - bannerH - 22;

  // Customer & Quotation Meta Boxes
  const boxGap = 14;
  const leftW = CONTENT_W * 0.58 - boxGap / 2;
  const rightW = CONTENT_W * 0.42 - boxGap / 2;
  const custAddrLines = wrapText(
    [
      quotation.customer_address,
      [quotation.customer_city, quotation.customer_state, quotation.customer_pincode]
        .filter(Boolean)
        .join(', '),
    ]
      .filter(Boolean)
      .join(', '),
    regular,
    8.5,
    leftW - 20
  );
  const metaH = Math.max(76, 48 + custAddrLines.length * 11);

  page.drawRectangle({
    x: MARGIN_X,
    y: y - metaH,
    width: leftW,
    height: metaH,
    color: ROW_ALT,
    borderColor: BORDER,
    borderWidth: 0.7,
  });
  page.drawText('PREPARED FOR', { x: MARGIN_X + 10, y: y - 15, size: 7.2, font: bold, color: TEAL });
  page.drawText(safePdfText(quotation.customer_name), {
    x: MARGIN_X + 10,
    y: y - 29,
    size: 10.5,
    font: bold,
    color: NAVY,
  });
  page.drawText(
    safePdfText(
      [quotation.customer_phone, quotation.customer_email || ''].filter(Boolean).join(' · ')
    ),
    { x: MARGIN_X + 10, y: y - 41, size: 8.4, font: regular, color: TEXT }
  );
  let caY = y - 53;
  for (const line of custAddrLines.slice(0, 4)) {
    page.drawText(line, { x: MARGIN_X + 10, y: caY, size: 8.1, font: regular, color: MUTED });
    caY -= 11;
  }

  const rightX = MARGIN_X + leftW + boxGap;
  page.drawRectangle({
    x: rightX,
    y: y - metaH,
    width: rightW,
    height: metaH,
    color: ROW_ALT,
    borderColor: BORDER,
    borderWidth: 0.7,
  });
  page.drawText('QUOTATION DETAILS', { x: rightX + 10, y: y - 15, size: 7.2, font: bold, color: TEAL });
  const metaRows: Array<[string, string]> = [
    ['Date', formatDateIn(quotation.created_at)],
    ['Valid Until', formatDateIn(quotation.valid_until)],
    ['System Type', quotation.system_type.toUpperCase()],
    ['Currency', quotation.currency],
  ];
  let mY = y - 30;
  for (const [k, v] of metaRows) {
    page.drawText(`${k}:`, { x: rightX + 10, y: mY, size: 8.2, font: bold, color: MUTED });
    const vw = regular.widthOfTextAtSize(safePdfText(v), 8.2);
    page.drawText(safePdfText(v), {
      x: rightX + rightW - 10 - vw,
      y: mY,
      size: 8.2,
      font: regular,
      color: NAVY,
    });
    mY -= 12.5;
  }

  y -= metaH + 16;

  // Pricing unreviewed notice banner if applicable
  const pricingSnap = quotation.pricing_snapshot as {
    tax_enabled?: boolean;
    tax_name?: string;
    tax_rate_percent?: number;
    is_reviewed?: boolean;
    extra_charges?: Array<{ label: string; amount: number }>;
    terms_and_conditions?: string;
  };
  if (pricingSnap?.is_reviewed === false) {
    const noticeText =
      'Note: Default tax (0%) and additional charges (₹0) are indicative placeholders awaiting final review.';
    page.drawRectangle({
      x: MARGIN_X,
      y: y - 20,
      width: CONTENT_W,
      height: 20,
      color: rgb(0.99, 0.96, 0.9),
      borderColor: AMBER,
      borderWidth: 0.6,
    });
    page.drawText(noticeText, {
      x: MARGIN_X + 8,
      y: y - 13,
      size: 7.4,
      font: regular,
      color: rgb(0.48, 0.3, 0.03),
    });
    y -= 28;
  }

  // Line items table
  y = drawTableHeader(page, y, bold);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const thumbEntry = item.image_path_snapshot
      ? options?.itemThumbnails?.get(item.image_path_snapshot)
      : undefined;
    let embeddedThumb: PDFImage | null = null;
    if (thumbEntry) {
      try {
        if (thumbEntry.mime === 'image/png') embeddedThumb = await doc.embedPng(thumbEntry.bytes);
        else if (thumbEntry.mime === 'image/jpeg') embeddedThumb = await doc.embedJpg(thumbEntry.bytes);
      } catch {
        embeddedThumb = null;
      }
    }

    const nameMaxW = embeddedThumb ? 248 : 284;
    const textX = embeddedThumb ? MARGIN_X + 60 : MARGIN_X + 24;
    const titleLines = wrapText(item.product_name_snapshot, bold, 8.6, nameMaxW);
    const metaLine = [
      item.category_name_snapshot,
      item.brand_snapshot,
      item.model_snapshot ? `Model: ${item.model_snapshot}` : '',
      item.sku_snapshot ? `SKU: ${item.sku_snapshot}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const metaLines = metaLine ? wrapText(metaLine, regular, 7.2, nameMaxW) : [];
    const specText = formatSpecSummary(item.specifications_snapshot);
    const specLines = specText ? wrapText(specText, regular, 7.0, nameMaxW).slice(0, 2) : [];

    const rowHeight = Math.max(
      embeddedThumb ? 38 : 28,
      10 + titleLines.length * 10.5 + metaLines.length * 9 + specLines.length * 8.5 + 8
    );

    ensureSpace(rowHeight + 4, true);

    if (i % 2 === 1) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowHeight,
        width: CONTENT_W,
        height: rowHeight,
        color: ROW_ALT,
      });
    }
    page.drawLine({
      start: { x: MARGIN_X, y: y - rowHeight },
      end: { x: A4_WIDTH - MARGIN_X, y: y - rowHeight },
      thickness: 0.5,
      color: BORDER,
    });

    page.drawText(String(i + 1), {
      x: MARGIN_X + 6,
      y: y - 14,
      size: 8.2,
      font: regular,
      color: MUTED,
    });

    if (embeddedThumb) {
      page.drawImage(embeddedThumb, {
        x: MARGIN_X + 22,
        y: y - 34,
        width: 30,
        height: 30,
      });
    }

    let ty = y - 13;
    for (const line of titleLines) {
      page.drawText(line, { x: textX, y: ty, size: 8.6, font: bold, color: NAVY });
      ty -= 10.5;
    }
    for (const line of metaLines) {
      page.drawText(line, { x: textX, y: ty, size: 7.2, font: regular, color: TEAL });
      ty -= 9;
    }
    for (const line of specLines) {
      page.drawText(line, { x: textX, y: ty, size: 7.0, font: regular, color: MUTED });
      ty -= 8.5;
    }

    const qtyLabel = `${formatQuantity(item.quantity)} ${item.unit_snapshot}`;
    page.drawText(safePdfText(qtyLabel), {
      x: MARGIN_X + 318,
      y: y - 14,
      size: 8.2,
      font: regular,
      color: TEXT,
    });

    const unitStr = formatInr(item.unit_price_snapshot);
    page.drawText(unitStr, {
      x: MARGIN_X + 382,
      y: y - 14,
      size: 8.1,
      font: regular,
      color: TEXT,
    });

    const lineTotalStr = formatInr(item.line_total);
    const ltw = bold.widthOfTextAtSize(lineTotalStr, 8.3);
    page.drawText(lineTotalStr, {
      x: A4_WIDTH - MARGIN_X - 6 - ltw,
      y: y - 14,
      size: 8.3,
      font: bold,
      color: NAVY,
    });

    y -= rowHeight;
  }

  y -= 16;

  // Totals breakdown box
  const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: 'Product Subtotal', value: formatInr(quotation.subtotal) },
  ];
  if (quotation.installation_charges > 0) {
    summaryRows.push({ label: 'Installation Charges', value: formatInr(quotation.installation_charges) });
  }
  if (quotation.transportation_charges > 0) {
    summaryRows.push({ label: 'Transportation Charges', value: formatInr(quotation.transportation_charges) });
  }
  if (Array.isArray(pricingSnap?.extra_charges)) {
    for (const ec of pricingSnap.extra_charges) {
      if (ec && Number(ec.amount) > 0) {
        summaryRows.push({ label: String(ec.label || 'Additional Charge'), value: formatInr(Number(ec.amount)) });
      }
    }
  }
  if (quotation.discount_amount > 0) {
    summaryRows.push({ label: 'Discount', value: `- ${formatInr(quotation.discount_amount)}` });
  }
  if (pricingSnap?.tax_enabled && quotation.tax_amount > 0) {
    summaryRows.push({ label: 'Taxable Amount', value: formatInr(quotation.taxable_amount) });
    summaryRows.push({
      label: `${pricingSnap.tax_name || 'GST'} (${Number(pricingSnap.tax_rate_percent || 0)}%)`,
      value: formatInr(quotation.tax_amount),
    });
  } else {
    summaryRows.push({ label: 'Tax (Configured: 0% / Not Enabled)', value: formatInr(0) });
  }

  const boxW = 248;
  const boxX = A4_WIDTH - MARGIN_X - boxW;
  const boxH = summaryRows.length * 16 + 38;
  ensureSpace(boxH + 16);

  page.drawRectangle({
    x: boxX,
    y: y - boxH,
    width: boxW,
    height: boxH,
    color: ROW_ALT,
    borderColor: BORDER,
    borderWidth: 0.7,
  });

  let sy = y - 16;
  for (const row of summaryRows) {
    page.drawText(safePdfText(row.label), {
      x: boxX + 10,
      y: sy,
      size: 8.2,
      font: regular,
      color: MUTED,
    });
    const vw = regular.widthOfTextAtSize(row.value, 8.2);
    page.drawText(row.value, {
      x: boxX + boxW - 10 - vw,
      y: sy,
      size: 8.2,
      font: regular,
      color: TEXT,
    });
    sy -= 16;
  }

  page.drawRectangle({
    x: boxX,
    y: y - boxH,
    width: boxW,
    height: 28,
    color: NAVY_SOFT,
  });
  page.drawText('GRAND TOTAL', {
    x: boxX + 10,
    y: y - boxH + 10,
    size: 9.2,
    font: bold,
    color: AMBER,
  });
  const grandStr = formatInr(quotation.grand_total);
  const gtw = bold.widthOfTextAtSize(grandStr, 10.5);
  page.drawText(grandStr, {
    x: boxX + boxW - 10 - gtw,
    y: y - boxH + 9.5,
    size: 10.5,
    font: bold,
    color: WHITE,
  });

  // Left-side customer notes / warranty summary beside totals
  const noteMaxW = CONTENT_W - boxW - 18;
  const warrantyItems = items.filter((it) => it.warranty_snapshot && it.warranty_snapshot.trim());
  if (quotation.customer_notes || warrantyItems.length > 0) {
    let ny = y - 12;
    if (quotation.customer_notes) {
      page.drawText('CUSTOMER NOTES', { x: MARGIN_X, y: ny, size: 7.4, font: bold, color: TEAL });
      ny -= 11;
      const nLines = wrapText(quotation.customer_notes, regular, 7.8, noteMaxW).slice(0, 4);
      for (const l of nLines) {
        page.drawText(l, { x: MARGIN_X, y: ny, size: 7.8, font: regular, color: MUTED });
        ny -= 10;
      }
      ny -= 6;
    }
    if (warrantyItems.length > 0) {
      page.drawText('WARRANTY HIGHLIGHTS', { x: MARGIN_X, y: ny, size: 7.4, font: bold, color: TEAL });
      ny -= 11;
      for (const wit of warrantyItems.slice(0, 3)) {
        const wLines = wrapText(
          `${wit.product_name_snapshot}: ${wit.warranty_snapshot}`,
          regular,
          7.4,
          noteMaxW
        ).slice(0, 2);
        for (const l of wLines) {
          page.drawText(l, { x: MARGIN_X, y: ny, size: 7.4, font: regular, color: MUTED });
          ny -= 9.5;
        }
      }
    }
  }

  y -= boxH + 20;

  // Terms & Conditions
  const termsText =
    pricingSnap?.terms_and_conditions ||
    'This quotation is an indicative estimate subject to site inspection, engineering confirmation, and prevailing tax applicability.';
  const termLines = wrapText(termsText, regular, 7.6, CONTENT_W - 16);
  const termsH = 22 + termLines.length * 10;
  ensureSpace(Math.min(termsH, 160));

  page.drawText('TERMS & CONDITIONS', { x: MARGIN_X, y: y - 10, size: 7.8, font: bold, color: NAVY });
  y -= 21;
  for (const line of termLines) {
    ensureSpace(14);
    page.drawText(line, { x: MARGIN_X, y, size: 7.6, font: regular, color: MUTED });
    y -= 10;
  }

  y -= 10;
  ensureSpace(28);
  page.drawText(
    safePdfText(`For site survey or confirmation, contact ${business.name} at ${business.phone} (${business.hours}).`),
    { x: MARGIN_X, y, size: 7.8, font: bold, color: TEAL }
  );

  // Stamp footers on every page
  const allPages = doc.getPages();
  for (let idx = 0; idx < allPages.length; idx++) {
    drawFooter(allPages[idx], idx + 1, allPages.length, quotation.quotation_number, business, regular);
  }

  return doc.save();
}

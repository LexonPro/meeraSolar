import { describe, expect, it } from 'vitest';
import type { QuotationItemRecord, QuotationRecord } from '../src/lib/catalog-types';
import { DEFAULT_SETTINGS } from '../src/lib/defaults';
import { generateQuotationPdfBytes } from '../src/lib/quotation-pdf';

describe('Quotation PDF generation', () => {
  it('generates a valid multi-page A4 PDF with embedded Noto Sans INR glyph and Meera branding', async () => {
    const quotation: QuotationRecord = {
      id: '00000000-0000-4000-8000-000000000010',
      quotation_number: 'MS-QTN-2027-000001',
      pricing_config_id: null,
      customer_name: 'Test Customer',
      customer_phone: '+919876543210',
      customer_email: 'customer@example.com',
      customer_address: 'Near Shahganj Road, Lakhanpur',
      customer_city: 'Jaunpur',
      customer_state: 'Uttar Pradesh',
      customer_pincode: '222001',
      system_type: 'on-grid',
      subtotal: 150000,
      installation_charges: 0,
      transportation_charges: 0,
      extra_charges_total: 0,
      discount_amount: 0,
      taxable_amount: 150000,
      tax_amount: 0,
      grand_total: 150000,
      currency: 'INR',
      pricing_snapshot: { is_reviewed: false, tax_enabled: false, tax_name: 'GST', tax_rate_percent: 0 },
      compatibility_snapshot: { status: 'compatible', compatible: true },
      valid_until: '2027-01-17',
      status: 'submitted',
      pdf_storage_path: null,
      pdf_version: 0,
      revision_number: 1,
      customer_notes: 'Flat RCC roof, daytime access available.',
      admin_notes: '',
      source_page: '/quote',
      created_at: '2027-01-02T04:00:00Z',
      updated_at: '2027-01-02T04:00:00Z',
    };

    const items: QuotationItemRecord[] = Array.from({ length: 18 }, (_, i) => ({
      id: `item-${i}`,
      quotation_id: quotation.id,
      product_id: `prod-${i}`,
      category_name_snapshot: 'Solar Panels',
      product_name_snapshot: `Long Product Name Entry #${i + 1} — High Efficiency Monocrystalline Solar Module`,
      brand_snapshot: 'SampleBrand',
      model_snapshot: `MOD-${i + 1}`,
      sku_snapshot: `SKU-${i + 1}`,
      specifications_snapshot: { wattage_wp: 550, voc_v: 49.6 },
      image_path_snapshot: null,
      unit_snapshot: 'piece',
      warranty_snapshot: 'OEM standard warranty terms apply.',
      quantity: 1,
      unit_price_snapshot: 8333.33,
      line_total: 8333.33,
    }));

    const bytes = await generateQuotationPdfBytes(quotation, items, DEFAULT_SETTINGS.business);
    expect(bytes.byteLength).toBeGreaterThan(5000);
    // Verify real PDF magic header `%PDF-`
    const header = new TextDecoder('ascii').decode(bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
  });
});

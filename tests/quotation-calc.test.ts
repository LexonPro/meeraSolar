import { describe, expect, it } from 'vitest';
import type { ProductRecord, QuotationPricingConfig } from '../src/lib/catalog-types';
import { calculateQuotation, fromPaise, multiplyPaiseByQuantity, toPaise } from '../src/lib/quotation-calc';

const BASE_CONFIG: QuotationPricingConfig = {
  id: 'cfg-1',
  version: 1,
  is_active: true,
  is_reviewed: true,
  currency: 'INR',
  installation_charges: 0,
  installation_charge_type: 'flat',
  transportation_charges: 0,
  discount_type: 'none',
  discount_value: 0,
  max_discount_amount: null,
  tax_enabled: false,
  tax_name: 'GST',
  tax_rate_percent: 0,
  validity_days: 15,
  extra_charges: [],
  terms_and_conditions: '',
  notes: '',
};

const makeProduct = (overrides: Partial<ProductRecord> = {}): ProductRecord => ({
  id: '11111111-1111-4111-8111-111111111111',
  category_id: 'cat-panel',
  category: { id: 'cat-panel', name: 'Solar Panels', slug: 'solar-panels', storage_folder: 'panels' },
  name: 'Mono PERC 550W Panel',
  slug: 'mono-perc-550w-panel',
  sku: 'PNL-550',
  brand: 'TestBrand',
  model_number: 'M-550',
  short_description: '',
  description: '',
  specifications: { wattage_wp: 550, voc_v: 49.6 },
  selling_price: 15000.25,
  currency: 'INR',
  unit: 'piece',
  allows_decimal_qty: false,
  min_quantity: 1,
  max_quantity: 20,
  availability_status: 'available',
  is_active: true,
  warranty_information: '',
  display_order: 1,
  images: [],
  ...overrides,
});

describe('Integer-paise arithmetic helpers', () => {
  it('avoids floating point drift on classic decimal edge cases', () => {
    expect(fromPaise(toPaise(0.1) + toPaise(0.2))).toBe(0.3);
    expect(fromPaise(multiplyPaiseByQuantity(toPaise(123.45), 12.5))).toBe(1543.13);
    expect(fromPaise(multiplyPaiseByQuantity(toPaise(100), 2.333))).toBe(233.3);
  });
});

describe('calculateQuotation', () => {
  it('calculates exact totals with per-kW installation, capped percent discount, and tax', () => {
    const panel = makeProduct(); // 550W * 4 = 2.2 kW, 4 * 15000.25 = 60001.00
    const cable = makeProduct({
      id: '22222222-2222-4222-8222-222222222222',
      category: { id: 'cat-wire', name: 'Wires', slug: 'wires-and-cables', storage_folder: 'wires' },
      name: 'DC Solar Cable 4 sq.mm',
      sku: 'CBL-4',
      selling_price: 85.5,
      unit: 'metre',
      allows_decimal_qty: true,
      min_quantity: 0.5,
      max_quantity: 500,
      specifications: { cross_section_sqmm: 4 },
    }); // 12.5 * 85.50 = 1068.75

    const map = new Map([
      [panel.id, panel],
      [cable.id, cable],
    ]);

    const cfg: QuotationPricingConfig = {
      ...BASE_CONFIG,
      installation_charges: 2000,
      installation_charge_type: 'per_kw', // 2.2 kW * 2000 = 4400.00
      transportation_charges: 500,
      extra_charges: [{ label: 'Earthing Kit', amount: 1500, charge_type: 'flat' }],
      discount_type: 'percent',
      discount_value: 10, // 10% of 61069.75 = 6106.98 -> capped to 5000
      max_discount_amount: 5000,
      tax_enabled: true,
      tax_name: 'GST',
      tax_rate_percent: 12,
      validity_days: 15,
    };

    const res = calculateQuotation(
      [
        { product_id: panel.id, quantity: 4 },
        { product_id: cable.id, quantity: 12.5 },
      ],
      map,
      cfg,
      new Date('2027-01-02T00:00:00Z')
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.totals.subtotal).toBe(61069.75);
    expect(res.totals.estimated_panel_kw).toBe(2.2);
    expect(res.totals.installation_charges).toBe(4400);
    expect(res.totals.transportation_charges).toBe(500);
    expect(res.totals.extra_charges_total).toBe(1500);
    expect(res.totals.discount_amount).toBe(5000);
    expect(res.totals.taxable_amount).toBe(62469.75);
    expect(res.totals.tax_amount).toBe(7496.37);
    expect(res.totals.grand_total).toBe(69966.12);
    expect(res.totals.valid_until).toBe('2027-01-17');
  });

  it('rejects unavailable, inactive, and missing products', () => {
    const unavail = makeProduct({ availability_status: 'unavailable' });
    const res1 = calculateQuotation(
      [{ product_id: unavail.id, quantity: 1 }],
      new Map([[unavail.id, unavail]]),
      BASE_CONFIG
    );
    expect(res1.ok).toBe(false);
    if (!res1.ok) expect(res1.code).toBe('PRODUCT_UNAVAILABLE');

    const inactive = makeProduct({ is_active: false });
    const res2 = calculateQuotation(
      [{ product_id: inactive.id, quantity: 1 }],
      new Map([[inactive.id, inactive]]),
      BASE_CONFIG
    );
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.code).toBe('PRODUCT_INACTIVE');

    const res3 = calculateQuotation(
      [{ product_id: unavail.id, quantity: 1 }],
      new Map(),
      BASE_CONFIG
    );
    expect(res3.ok).toBe(false);
    if (!res3.ok) expect(res3.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('rejects decimal quantities on whole-number units and enforces min/max bounds', () => {
    const panel = makeProduct({ min_quantity: 2, max_quantity: 10 });
    const map = new Map([[panel.id, panel]]);

    expect(calculateQuotation([{ product_id: panel.id, quantity: 2.5 }], map, BASE_CONFIG).ok).toBe(false);
    expect(calculateQuotation([{ product_id: panel.id, quantity: 1 }], map, BASE_CONFIG).ok).toBe(false);
    expect(calculateQuotation([{ product_id: panel.id, quantity: 12 }], map, BASE_CONFIG).ok).toBe(false);
  });

  it('consolidates duplicate product rows before validating max_quantity', () => {
    const panel = makeProduct({ max_quantity: 5 });
    const map = new Map([[panel.id, panel]]);
    const res = calculateQuotation(
      [
        { product_id: panel.id, quantity: 3 },
        { product_id: panel.id, quantity: 3 },
      ],
      map,
      BASE_CONFIG
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('INVALID_QUANTITY');
  });
});

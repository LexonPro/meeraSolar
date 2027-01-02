import { describe, expect, it } from 'vitest';
import type { CompatibilityRule, ProductRecord } from '../src/lib/catalog-types';
import { evaluateCompatibility } from '../src/lib/compatibility';

const makeProd = (
  id: string,
  slug: string,
  name: string,
  specs: ProductRecord['specifications']
): ProductRecord => ({
  id,
  category_id: `cat-${slug}`,
  category: { id: `cat-${slug}`, name: slug, slug, storage_folder: slug },
  name,
  slug: `${slug}-${id}`,
  sku: `SKU-${id}`,
  brand: 'Brand',
  model_number: 'M1',
  short_description: '',
  description: '',
  specifications: specs,
  selling_price: 1000,
  currency: 'INR',
  unit: 'piece',
  allows_decimal_qty: false,
  min_quantity: 1,
  max_quantity: null,
  availability_status: 'available',
  is_active: true,
  warranty_information: '',
  display_order: 0,
  images: [],
});

describe('Solar compatibility engine', () => {
  it('marks compatible when specs satisfy voltage, power, battery, and phase rules', () => {
    const panel = makeProd('p1', 'solar-panels', '550W Panel', { wattage_wp: 550, voc_v: 49.6 });
    const inv = makeProd('i1', 'inverters', '5kW Hybrid Inverter', {
      inverter_type: 'hybrid',
      rated_power_kw: 5,
      max_dc_input_w: 6500,
      max_dc_voltage_v: 550,
      min_mppt_voltage_v: 120,
      battery_voltage_v: 48,
      supported_battery_chemistry: 'lithium, lead-acid',
      phase: 'single',
    });
    const batt = makeProd('b1', 'batteries', '48V LFP Battery', {
      voltage_v: 48,
      chemistry: 'lithium',
    });
    const acdb = makeProd('a1', 'acdb', '5kW 1-Phase ACDB', { phase: 'single', rated_power_kw: 5 });

    const res = evaluateCompatibility(
      [
        { product: panel, quantity: 6 },
        { product: inv, quantity: 1 },
        { product: batt, quantity: 1 },
        { product: acdb, quantity: 1 },
      ],
      [],
      'hybrid'
    );

    expect(res.status).toBe('compatible');
    expect(res.compatible).toBe(true);
    expect(res.issues).toHaveLength(0);
    expect(res.missingInfo).toHaveLength(0);
  });

  it('returns needs_info (NOT compatible) when required technical specs are missing', () => {
    const panel = makeProd('p1', 'solar-panels', 'Panel Missing Specs', {});
    const inv = makeProd('i1', 'inverters', 'Inverter Missing Specs', { rated_power_kw: 3 });

    const res = evaluateCompatibility(
      [
        { product: panel, quantity: 4 },
        { product: inv, quantity: 1 },
      ],
      [],
      'on-grid'
    );

    expect(res.status).toBe('needs_info');
    expect(res.compatible).toBe(false);
    expect(res.missingInfo.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects battery/inverter voltage mismatch, wrong series count, and chemistry mismatch', () => {
    const inv = makeProd('i1', 'inverters', '24V Off-Grid Inverter', {
      inverter_type: 'off-grid',
      battery_voltage_v: 24,
      supported_battery_chemistry: 'lead-acid',
    });
    const batt12 = makeProd('b1', 'batteries', '12V Battery', {
      voltage_v: 12,
      chemistry: 'lithium',
    });

    const res = evaluateCompatibility(
      [
        { product: inv, quantity: 1 },
        { product: batt12, quantity: 1 },
      ],
      [],
      'off-grid'
    );
    expect(res.status).toBe('incompatible');
    expect(res.issues.some((i) => i.code === 'BATTERY_SERIES_COUNT_INVALID')).toBe(true);
    expect(res.issues.some((i) => i.code === 'BATTERY_CHEMISTRY_MISMATCH')).toBe(true);
  });

  it('enforces on-grid battery conflict, phase mismatch, and panel over-wattage', () => {
    const panel = makeProd('p1', 'solar-panels', '550W Panel', { wattage_wp: 550, voc_v: 49.6 });
    const inv = makeProd('i1', 'inverters', '3kW 1-Phase Inverter', {
      inverter_type: 'on-grid',
      max_dc_input_w: 3500,
      max_dc_voltage_v: 500,
      phase: 'single',
    });
    const batt = makeProd('b1', 'batteries', '12V Battery', { voltage_v: 12 });
    const acdb3 = makeProd('a3', 'acdb', '3-Phase ACDB', { phase: 'three' });

    const res = evaluateCompatibility(
      [
        { product: panel, quantity: 10 }, // 5500W > 3500W
        { product: inv, quantity: 1 },
        { product: batt, quantity: 1 },
        { product: acdb3, quantity: 1 },
      ],
      [],
      'on-grid'
    );
    expect(res.issues.some((i) => i.code === 'ON_GRID_BATTERY_CONFLICT')).toBe(true);
    expect(res.issues.some((i) => i.code === 'PANEL_OVER_INVERTER_CAPACITY')).toBe(true);
    expect(res.issues.some((i) => i.code === 'PHASE_MISMATCH')).toBe(true);
  });

  it('enforces DB-configured required_category, cable_rating, and mutually_exclusive rules', () => {
    const panel = makeProd('p1', 'solar-panels', '550W Panel', { wattage_wp: 550, voc_v: 49 });
    const cable = makeProd('c1', 'wires-and-cables', '2.5 sqmm Wire', { cross_section_sqmm: 2.5 });

    const rules: CompatibilityRule[] = [
      {
        id: 'r1',
        name: 'Require DCDB',
        description: '',
        rule_type: 'required_category',
        rule_config: { when_category_slug: 'solar-panels', require_category_slug: 'dcdb' },
        severity: 'error',
        is_active: true,
        display_order: 1,
      },
      {
        id: 'r2',
        name: 'Min 4 sqmm DC cable',
        description: '',
        rule_type: 'cable_rating',
        rule_config: { min_cross_section_sqmm: 4 },
        severity: 'error',
        is_active: true,
        display_order: 2,
      },
      {
        id: 'r3',
        name: 'Exclusive combo',
        description: '',
        rule_type: 'mutually_exclusive_products',
        rule_config: {},
        severity: 'error',
        is_active: true,
        display_order: 3,
        product_links: [
          { product_id: 'p1', role: 'excluded' },
          { product_id: 'c1', role: 'excluded' },
        ],
      },
    ];

    const res = evaluateCompatibility(
      [
        { product: panel, quantity: 2 },
        { product: cable, quantity: 10 },
      ],
      rules
    );
    expect(res.issues.some((i) => i.code === 'RULE_REQUIRED_CATEGORY')).toBe(true);
    expect(res.issues.some((i) => i.code === 'RULE_CABLE_UNDERSIZED')).toBe(true);
    expect(res.issues.some((i) => i.code === 'RULE_MUTUALLY_EXCLUSIVE')).toBe(true);
  });
});

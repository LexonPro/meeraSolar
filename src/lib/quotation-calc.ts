import type {
  CalculatedQuotationItem,
  CalculatedQuotationTotals,
  ProductRecord,
  QuotationItemInput,
  QuotationPricingConfig,
} from './catalog-types';
import { isValidQuantityForProduct } from './catalog-validation';

/**
 * Converts INR decimal rupees (at most 2 decimal places) to exact integer paise.
 */
export function toPaise(rupees: number): number {
  return Math.round((rupees + Number.EPSILON) * 100);
}

/**
 * Converts integer paise back to exact 2-decimal INR numeric value.
 */
export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

/**
 * Multiplies an integer paise unit price by a decimal quantity (up to 3 decimal places)
 * using pure integer arithmetic (`qtyMilli = Math.round(qty * 1000)`), rounding half-up to paise.
 */
export function multiplyPaiseByQuantity(unitPaise: number, quantity: number): number {
  const qtyMilli = Math.round(quantity * 1000);
  return Math.round((unitPaise * qtyMilli) / 1000);
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatQuantity(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(3).replace(/\.?0+$/, '');
}

function estimatePanelKw(items: CalculatedQuotationItem[]): number {
  let totalWatts = 0;
  for (const item of items) {
    if (item.category_slug === 'solar-panels') {
      const raw =
        item.specifications.wattage_wp ??
        item.specifications.power_wp ??
        item.specifications.rated_power_w;
      const num =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string'
            ? Number(raw.replace(/[^0-9.]/g, ''))
            : NaN;
      if (Number.isFinite(num) && num > 0) {
        totalWatts += num * item.quantity;
      }
    }
  }
  return Math.round((totalWatts / 1000) * 100) / 100;
}

export type QuotationCalculationResult =
  | {
      ok: true;
      items: CalculatedQuotationItem[];
      totals: CalculatedQuotationTotals;
    }
  | {
      ok: false;
      code:
        | 'EMPTY_ITEMS'
        | 'PRODUCT_NOT_FOUND'
        | 'PRODUCT_INACTIVE'
        | 'PRODUCT_UNAVAILABLE'
        | 'INVALID_QUANTITY';
      message: string;
      productId?: string;
    };

/**
 * Authoritative server-side quotation calculator.
 *
 * Rules:
 * - Consolidates duplicate product_id rows safely before validating limits.
 * - Rejects inactive or unavailable products.
 * - Validates decimal precision & min/max quantity per product unit rules.
 * - Uses integer paise arithmetic exclusively (zero float drift).
 * - Never trusts client-provided prices, discounts, tax rates, or totals.
 */
export function calculateQuotation(
  rawItems: QuotationItemInput[],
  productsById: Map<string, ProductRecord>,
  pricingConfig: QuotationPricingConfig,
  nowDate = new Date()
): QuotationCalculationResult {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { ok: false, code: 'EMPTY_ITEMS', message: 'Select at least one product.' };
  }

  // Consolidate duplicates deterministically in thousandths
  const consolidated = new Map<string, number>();
  for (const entry of rawItems) {
    const prevMilli = consolidated.get(entry.product_id) ?? 0;
    const addMilli = Math.round(entry.quantity * 1000);
    if (!Number.isFinite(entry.quantity) || addMilli <= 0) {
      return {
        ok: false,
        code: 'INVALID_QUANTITY',
        message: 'Every selected product must have a positive quantity.',
        productId: entry.product_id,
      };
    }
    consolidated.set(entry.product_id, prevMilli + addMilli);
  }

  const calculatedItems: CalculatedQuotationItem[] = [];
  let subtotalPaise = 0;

  for (const [productId, qtyMilli] of consolidated.entries()) {
    const product = productsById.get(productId);
    if (!product) {
      return {
        ok: false,
        code: 'PRODUCT_NOT_FOUND',
        message: 'One or more selected products no longer exist.',
        productId,
      };
    }
    if (!product.is_active) {
      return {
        ok: false,
        code: 'PRODUCT_INACTIVE',
        message: `"${product.name}" is no longer active and cannot be quoted.`,
        productId,
      };
    }
    if (product.availability_status !== 'available') {
      return {
        ok: false,
        code: 'PRODUCT_UNAVAILABLE',
        message: `"${product.name}" is currently unavailable and cannot be added to new quotations.`,
        productId,
      };
    }

    const quantity = qtyMilli / 1000;
    const qtyCheck = isValidQuantityForProduct(
      quantity,
      product.allows_decimal_qty,
      product.min_quantity,
      product.max_quantity
    );
    if (!qtyCheck.ok) {
      return {
        ok: false,
        code: 'INVALID_QUANTITY',
        message: `"${product.name}": ${qtyCheck.message}`,
        productId,
      };
    }

    const unitPaise = toPaise(product.selling_price);
    if (unitPaise < 0) {
      return {
        ok: false,
        code: 'INVALID_QUANTITY',
        message: `"${product.name}" has an invalid selling price.`,
        productId,
      };
    }

    const linePaise = multiplyPaiseByQuantity(unitPaise, qtyCheck.normalized);
    subtotalPaise += linePaise;

    const primaryImage =
      product.images.find((img) => img.is_primary) ?? product.images[0] ?? null;

    calculatedItems.push({
      product_id: product.id,
      category_id: product.category_id,
      category_name: product.category?.name ?? '',
      category_slug: product.category?.slug ?? '',
      product_name: product.name,
      brand: product.brand,
      model_number: product.model_number,
      sku: product.sku,
      specifications: { ...(product.specifications || {}) },
      image_path: primaryImage?.storage_path ?? null,
      unit: product.unit,
      warranty_information: product.warranty_information,
      quantity: qtyCheck.normalized,
      unit_price: fromPaise(unitPaise),
      line_total: fromPaise(linePaise),
    });
  }

  const estimatedPanelKw = estimatePanelKw(calculatedItems);

  // Additional charges from server-controlled configuration
  const installationPaise =
    pricingConfig.installation_charge_type === 'per_kw'
      ? Math.round(toPaise(pricingConfig.installation_charges) * estimatedPanelKw)
      : toPaise(pricingConfig.installation_charges);

  const transportPaise = toPaise(pricingConfig.transportation_charges);

  let extraChargesTotalPaise = 0;
  const extraChargesList: Array<{ label: string; amount: number }> = [];
  for (const ec of pricingConfig.extra_charges || []) {
    const ecPaise =
      ec.charge_type === 'per_kw'
        ? Math.round(toPaise(ec.amount) * estimatedPanelKw)
        : toPaise(ec.amount);
    if (ecPaise > 0) {
      extraChargesTotalPaise += ecPaise;
      extraChargesList.push({ label: ec.label, amount: fromPaise(ecPaise) });
    }
  }

  const preDiscountPaise = subtotalPaise + installationPaise + transportPaise + extraChargesTotalPaise;

  // Discount strictly per active config (never arbitrary client discount)
  let discountPaise = 0;
  if (pricingConfig.discount_type === 'flat') {
    discountPaise = toPaise(pricingConfig.discount_value);
  } else if (pricingConfig.discount_type === 'percent') {
    const rateBps = Math.round(pricingConfig.discount_value * 100); // e.g., 5.25% -> 525 bps
    discountPaise = Math.round((subtotalPaise * rateBps) / 10_000);
  }

  if (pricingConfig.max_discount_amount !== null && pricingConfig.max_discount_amount >= 0) {
    discountPaise = Math.min(discountPaise, toPaise(pricingConfig.max_discount_amount));
  }
  discountPaise = Math.max(0, Math.min(discountPaise, preDiscountPaise));

  const taxablePaise = Math.max(0, preDiscountPaise - discountPaise);

  // Tax strictly per active config (0% when disabled/unreviewed)
  const taxRateBps = pricingConfig.tax_enabled
    ? Math.round(Math.max(0, Math.min(100, pricingConfig.tax_rate_percent)) * 100)
    : 0;
  const taxPaise = taxRateBps > 0 ? Math.round((taxablePaise * taxRateBps) / 10_000) : 0;

  const grandTotalPaise = taxablePaise + taxPaise;

  const validUntilDate = new Date(
    Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate() + Math.max(1, Math.floor(pricingConfig.validity_days))
    )
  );
  const validUntil = validUntilDate.toISOString().split('T')[0];

  return {
    ok: true,
    items: calculatedItems,
    totals: {
      currency: 'INR',
      subtotal: fromPaise(subtotalPaise),
      installation_charges: fromPaise(installationPaise),
      transportation_charges: fromPaise(transportPaise),
      extra_charges: extraChargesList,
      extra_charges_total: fromPaise(extraChargesTotalPaise),
      discount_amount: fromPaise(discountPaise),
      taxable_amount: fromPaise(taxablePaise),
      tax_enabled: Boolean(pricingConfig.tax_enabled),
      tax_name: pricingConfig.tax_name || 'GST',
      tax_rate_percent: Number(pricingConfig.tax_rate_percent || 0),
      tax_amount: fromPaise(taxPaise),
      grand_total: fromPaise(grandTotalPaise),
      estimated_panel_kw: estimatedPanelKw,
      valid_until: validUntil,
      pricing_config_version: pricingConfig.version,
      pricing_is_reviewed: pricingConfig.is_reviewed,
    },
  };
}

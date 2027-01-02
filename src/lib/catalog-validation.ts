import { z } from 'zod';
import { indianPhoneSchema, slugSchema, stripControlChars } from './validation';

/**
 * Exact monetary check: finite, non-negative, at most 2 decimal places.
 * Avoids floating-point drift by validating decimal precision before converting to paise.
 */
export function hasAtMostDecimals(value: number, maxDecimals: number): boolean {
  if (!Number.isFinite(value)) return false;
  const factor = 10 ** maxDecimals;
  return Math.abs(Math.round(value * factor) - value * factor) < 1e-6;
}

export function roundTo2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isValidQuantityForProduct(
  quantity: number,
  allowsDecimal: boolean,
  minQty: number,
  maxQty: number | null
): { ok: true; normalized: number } | { ok: false; message: string } {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { ok: false, message: 'Quantity must be greater than zero.' };
  }
  if (!allowsDecimal && !Number.isInteger(quantity)) {
    return { ok: false, message: 'This product requires a whole-number quantity.' };
  }
  if (allowsDecimal && !hasAtMostDecimals(quantity, 3)) {
    return { ok: false, message: 'Quantity may have at most 3 decimal places.' };
  }
  if (quantity < minQty) {
    return { ok: false, message: `Minimum quantity is ${minQty}.` };
  }
  if (maxQty !== null && quantity > maxQty) {
    return { ok: false, message: `Maximum allowed quantity is ${maxQty}.` };
  }
  return { ok: true, normalized: Math.round(quantity * 1000) / 1000 };
}

export const folderSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Folder name may contain only lowercase letters, numbers, and hyphens.');

export const skuSchema = z
  .string()
  .trim()
  .min(2, 'SKU must be at least 2 characters.')
  .max(64, 'SKU must be 64 characters or fewer.')
  .regex(/^[A-Za-z0-9][A-Za-z0-9._\-]{1,63}$/, 'SKU may contain letters, numbers, dots, hyphens, and underscores.');

export const sellingPriceSchema = z.coerce
  .number()
  .finite('Enter a valid selling price.')
  .min(0, 'Selling price cannot be negative.')
  .max(99_999_999.99, 'Selling price exceeds maximum allowed value.')
  .refine((v) => hasAtMostDecimals(v, 2), 'Selling price may have at most 2 decimal places.');

export const productSpecificationsSchema = z
  .record(
    z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_.\- ]+$/, 'Invalid specification key.'),
    z.union([
      z.string().transform((v) => stripControlChars(v, false).trim()).pipe(z.string().max(240)),
      z.number().finite(),
      z.boolean(),
      z.null(),
    ])
  )
  .refine((obj) => Object.keys(obj).length <= 40, 'Maximum 40 specification fields per product.');

export const productCategoryInputSchema = z.object({
  name: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2, 'Category name is required.').max(100)),
  slug: slugSchema.optional(),
  storage_folder: folderSlugSchema.optional(),
  description: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(1000))
    .default(''),
  display_order: z.coerce.number().int().min(0).max(10000).default(0),
  is_active: z.boolean().default(true),
});

export const productInputSchema = z
  .object({
    category_id: z.uuid('Select a valid product category.'),
    name: z
      .string()
      .transform((v) => stripControlChars(v, false).trim())
      .pipe(z.string().min(2, 'Product name must be at least 2 characters.').max(180)),
    slug: slugSchema.optional(),
    sku: skuSchema,
    brand: z
      .string()
      .transform((v) => stripControlChars(v, false).trim())
      .pipe(z.string().max(100))
      .default(''),
    model_number: z
      .string()
      .transform((v) => stripControlChars(v, false).trim())
      .pipe(z.string().max(100))
      .default(''),
    short_description: z
      .string()
      .transform((v) => stripControlChars(v, true).trim())
      .pipe(z.string().max(320))
      .default(''),
    description: z
      .string()
      .transform((v) => stripControlChars(v, true).trim())
      .pipe(z.string().max(4000))
      .default(''),
    specifications: productSpecificationsSchema.default({}),
    selling_price: sellingPriceSchema,
    unit: z
      .string()
      .transform((v) => stripControlChars(v, false).trim().toLowerCase())
      .pipe(z.string().min(1, 'Unit is required.').max(32))
      .default('piece'),
    allows_decimal_qty: z.boolean().default(false),
    min_quantity: z.coerce
      .number()
      .finite()
      .positive('Minimum quantity must be greater than zero.')
      .max(100_000)
      .refine((v) => hasAtMostDecimals(v, 3), 'Minimum quantity allows at most 3 decimal places.')
      .default(1),
    max_quantity: z
      .union([
        z.coerce
          .number()
          .finite()
          .positive()
          .max(100_000)
          .refine((v) => hasAtMostDecimals(v, 3), 'Maximum quantity allows at most 3 decimal places.'),
        z.literal(''),
        z.null(),
      ])
      .optional()
      .transform((v) => (v === '' || v === undefined ? null : v)),
    availability_status: z.enum(['available', 'unavailable']).default('available'),
    is_active: z.boolean().default(true),
    warranty_information: z
      .string()
      .transform((v) => stripControlChars(v, true).trim())
      .pipe(z.string().max(1000))
      .default(''),
    display_order: z.coerce.number().int().min(0).max(10000).default(0),
    price_change_reason: z
      .string()
      .transform((v) => stripControlChars(v, false).trim())
      .pipe(z.string().max(500))
      .optional(),
  })
  .refine(
    (d) => d.max_quantity === null || d.max_quantity >= d.min_quantity,
    { message: 'Maximum quantity cannot be less than minimum quantity.', path: ['max_quantity'] }
  );

export const productPatchSchema = z.object({
  category_id: z.uuid('Select a valid product category.').optional(),
  name: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2).max(180))
    .optional(),
  slug: slugSchema.optional(),
  sku: skuSchema.optional(),
  brand: z.string().transform((v) => stripControlChars(v, false).trim()).pipe(z.string().max(100)).optional(),
  model_number: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().max(100))
    .optional(),
  short_description: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(320))
    .optional(),
  description: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(4000))
    .optional(),
  specifications: productSpecificationsSchema.optional(),
  selling_price: sellingPriceSchema.optional(),
  unit: z
    .string()
    .transform((v) => stripControlChars(v, false).trim().toLowerCase())
    .pipe(z.string().min(1).max(32))
    .optional(),
  allows_decimal_qty: z.boolean().optional(),
  min_quantity: z.coerce
    .number()
    .finite()
    .positive()
    .max(100_000)
    .refine((v) => hasAtMostDecimals(v, 3))
    .optional(),
  max_quantity: z
    .union([
      z.coerce
        .number()
        .finite()
        .positive()
        .max(100_000)
        .refine((v) => hasAtMostDecimals(v, 3)),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' ? null : v)),
  availability_status: z.enum(['available', 'unavailable']).optional(),
  is_active: z.boolean().optional(),
  warranty_information: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(1000))
    .optional(),
  display_order: z.coerce.number().int().min(0).max(10000).optional(),
  price_change_reason: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().max(500))
    .optional(),
});

export const productPriceUpdateSchema = z.object({
  new_price: sellingPriceSchema,
  change_reason: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2, 'Provide a brief reason for the selling-price change.').max(500)),
});

export const productImagePatchSchema = z.object({
  image_id: z.uuid('Valid image ID is required.'),
  is_primary: z.boolean().optional(),
  display_order: z.coerce.number().int().min(0).max(1000).optional(),
  alt_text: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().max(240))
    .optional(),
});

export const productImageReorderSchema = z.object({
  ordered_ids: z.array(z.uuid()).min(1).max(50),
});

export const compatibilityRuleTypeSchema = z.enum([
  'panel_inverter_voltage',
  'panel_inverter_power',
  'battery_inverter_voltage',
  'battery_inverter_chemistry',
  'system_phase',
  'string_panel_count',
  'required_category',
  'acdb_dcdb_rating',
  'cable_rating',
  'mutually_exclusive_products',
]);

export const compatibilityRuleInputSchema = z.object({
  name: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(3, 'Rule name must be at least 3 characters.').max(160)),
  description: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(1000))
    .default(''),
  rule_type: compatibilityRuleTypeSchema,
  rule_config: z.record(z.string().max(64), z.unknown()).default({}),
  severity: z.enum(['error', 'warning']).default('error'),
  is_active: z.boolean().default(true),
  display_order: z.coerce.number().int().min(0).max(10000).default(0),
  product_links: z
    .array(
      z.object({
        product_id: z.uuid(),
        role: z.enum(['source', 'target', 'excluded']).default('source'),
      })
    )
    .max(50)
    .default([]),
});

export const extraChargeSchema = z.object({
  label: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2).max(100)),
  amount: z.coerce
    .number()
    .finite()
    .min(0)
    .max(10_000_000)
    .refine((v) => hasAtMostDecimals(v, 2), 'Amount allows at most 2 decimal places.'),
  charge_type: z.enum(['flat', 'per_kw']).default('flat'),
});

export const quotationPricingConfigInputSchema = z
  .object({
    is_reviewed: z.boolean().default(true),
    installation_charges: z.coerce
      .number()
      .finite()
      .min(0)
      .max(10_000_000)
      .refine((v) => hasAtMostDecimals(v, 2)),
    installation_charge_type: z.enum(['flat', 'per_kw']).default('flat'),
    transportation_charges: z.coerce
      .number()
      .finite()
      .min(0)
      .max(10_000_000)
      .refine((v) => hasAtMostDecimals(v, 2)),
    discount_type: z.enum(['none', 'flat', 'percent']).default('none'),
    discount_value: z.coerce
      .number()
      .finite()
      .min(0)
      .max(10_000_000)
      .refine((v) => hasAtMostDecimals(v, 2)),
    max_discount_amount: z
      .union([
        z.coerce
          .number()
          .finite()
          .min(0)
          .max(10_000_000)
          .refine((v) => hasAtMostDecimals(v, 2)),
        z.literal(''),
        z.null(),
      ])
      .optional()
      .transform((v) => (v === '' || v === undefined ? null : v)),
    tax_enabled: z.boolean().default(false),
    tax_name: z
      .string()
      .transform((v) => stripControlChars(v, false).trim())
      .pipe(z.string().min(1).max(40))
      .default('GST'),
    tax_rate_percent: z.coerce
      .number()
      .finite()
      .min(0)
      .max(100)
      .refine((v) => hasAtMostDecimals(v, 2)),
    validity_days: z.coerce.number().int().min(1).max(365).default(15),
    extra_charges: z.array(extraChargeSchema).max(15).default([]),
    terms_and_conditions: z
      .string()
      .transform((v) => stripControlChars(v, true).trim())
      .pipe(z.string().max(5000))
      .default(''),
    notes: z
      .string()
      .transform((v) => stripControlChars(v, true).trim())
      .pipe(z.string().max(1000))
      .default(''),
  })
  .refine(
    (d) => d.discount_type !== 'percent' || d.discount_value <= 100,
    { message: 'Percentage discount cannot exceed 100%.', path: ['discount_value'] }
  );

export const quotationItemInputSchema = z.object({
  product_id: z.uuid('Invalid product selected.'),
  quantity: z.coerce
    .number()
    .finite('Enter a valid quantity.')
    .positive('Quantity must be greater than zero.')
    .max(100_000, 'Quantity exceeds maximum allowed value.')
    .refine((v) => hasAtMostDecimals(v, 3), 'Quantity may have at most 3 decimal places.'),
});

export const quotationSystemTypeSchema = z.enum([
  'on-grid',
  'hybrid',
  'off-grid',
  'custom',
  'not-specified',
]);

/**
 * Notice: NEVER accepts prices, discounts, tax rates, totals, or compatibility flags from client.
 */
export const quotationValidateSchema = z.object({
  system_type: quotationSystemTypeSchema.default('not-specified'),
  items: z
    .array(quotationItemInputSchema)
    .min(1, 'Select at least one product to validate.')
    .max(50, 'Maximum 50 products per quotation.'),
});

export const quotationSubmitSchema = z.object({
  customer_name: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2, 'Please enter your full name.').max(120)),
  customer_phone: indianPhoneSchema,
  customer_email: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || (v.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)), {
      message: 'Please enter a valid email address.',
    }),
  customer_address: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().min(5, 'Please enter your installation address.').max(400)),
  customer_city: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2, 'Please enter your city or town.').max(100)),
  customer_state: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2, 'Please enter your state.').max(100))
    .default('Uttar Pradesh'),
  customer_pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code.'),
  system_type: quotationSystemTypeSchema.default('not-specified'),
  customer_notes: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(2000))
    .default(''),
  source_page: z
    .string()
    .transform((v) => stripControlChars(v, false).trim().slice(0, 120))
    .optional()
    .transform((v) => {
      if (!v) return '/quote';
      return v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v : '/quote';
    }),
  items: z
    .array(quotationItemInputSchema)
    .min(1, 'Add at least one product to generate a quotation.')
    .max(50, 'Maximum 50 products per quotation.'),
  // Honeypot & speed check
  botcheck: z.string().max(200).optional().default(''),
  form_started_at: z.number().int().positive().optional(),
});

export const quotationStatusSchema = z.enum([
  'draft',
  'submitted',
  'under_review',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'cancelled',
]);

export const adminQuotationUpdateSchema = z.object({
  status: quotationStatusSchema.optional(),
  admin_notes: z
    .string()
    .transform((v) => stripControlChars(v, true))
    .pipe(z.string().max(3000))
    .optional(),
});

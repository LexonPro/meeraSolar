import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CompatibilityRule,
  ProductCategory,
  ProductImage,
  ProductRecord,
  QuotationPricingConfig,
} from './catalog-types';
import { buildProductImagePublicUrl } from './product-storage';

/**
 * Safe unreviewed fallback pricing config used ONLY when DB migration/row is absent.
 * Clearly flagged `is_reviewed: false` with 0% tax and ₹0 charges so nothing is fabricated.
 */
export const UNREVIEWED_FALLBACK_PRICING_CONFIG: QuotationPricingConfig = {
  id: '00000000-0000-0000-0000-000000000000',
  version: 0,
  is_active: true,
  is_reviewed: false,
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
  terms_and_conditions:
    '1. This quotation is an indicative product-based estimate subject to site inspection and final engineering review.\n2. Tax rates, installation, and transportation charges are unreviewed defaults (0 / ₹0) pending owner configuration.\n3. Manufacturer warranties apply strictly per OEM terms.',
  notes:
    'UNREVIEWED FALLBACK: Apply 0003_quotations_catalog.sql and review pricing configuration in /admin/quotation-config.',
};

interface RawImageRow {
  id: string;
  product_id: string;
  storage_path: string;
  original_filename: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  file_size: number;
  width: number | null;
  height: number | null;
  is_primary: boolean;
  display_order: number;
  alt_text: string;
  created_at?: string;
  updated_at?: string;
}

export function hydrateProductImage(row: RawImageRow, supabase?: SupabaseClient | null): ProductImage {
  return {
    ...row,
    public_url: buildProductImagePublicUrl(row.storage_path, supabase) || '',
  };
}

export function hydrateProductRow(
  row: Record<string, unknown>,
  supabase?: SupabaseClient | null
): ProductRecord {
  const rawImages = Array.isArray(row.product_images) ? (row.product_images as RawImageRow[]) : [];
  const sortedImages = [...rawImages]
    .sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      if (a.display_order !== b.display_order) return a.display_order - b.display_order;
      return String(a.created_at || '').localeCompare(String(b.created_at || ''));
    })
    .map((img) => hydrateProductImage(img, supabase));

  const rawCat = row.product_categories;
  const category =
    rawCat && typeof rawCat === 'object' && !Array.isArray(rawCat)
      ? (rawCat as Pick<ProductCategory, 'id' | 'name' | 'slug' | 'storage_folder'>)
      : undefined;

  return {
    id: String(row.id),
    category_id: String(row.category_id),
    category,
    name: String(row.name),
    slug: String(row.slug),
    sku: String(row.sku),
    brand: String(row.brand ?? ''),
    model_number: String(row.model_number ?? ''),
    short_description: String(row.short_description ?? ''),
    description: String(row.description ?? ''),
    specifications:
      row.specifications && typeof row.specifications === 'object' && !Array.isArray(row.specifications)
        ? (row.specifications as ProductRecord['specifications'])
        : {},
    selling_price: Number(row.selling_price ?? 0),
    currency: 'INR',
    unit: String(row.unit ?? 'piece'),
    allows_decimal_qty: Boolean(row.allows_decimal_qty),
    min_quantity: Number(row.min_quantity ?? 1),
    max_quantity: row.max_quantity !== null && row.max_quantity !== undefined ? Number(row.max_quantity) : null,
    availability_status: row.availability_status === 'unavailable' ? 'unavailable' : 'available',
    is_active: Boolean(row.is_active),
    warranty_information: String(row.warranty_information ?? ''),
    display_order: Number(row.display_order ?? 0),
    images: sortedImages,
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export async function fetchActiveCategories(supabase: SupabaseClient): Promise<ProductCategory[]> {
  const { data, error } = await supabase
    .from('product_categories')
    .select('id, name, slug, storage_folder, description, image_path, display_order, is_active')
    .eq('is_active', true)
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });

  if (error || !data) return [];
  return data.map((c) => ({
    ...c,
    image_url: buildProductImagePublicUrl(c.image_path, supabase),
  })) as ProductCategory[];
}

export async function fetchActivePricingConfig(
  supabase: SupabaseClient
): Promise<{ config: QuotationPricingConfig; fromDb: boolean }> {
  const { data, error } = await supabase
    .from('quotation_pricing_configs')
    .select(
      'id, version, is_active, is_reviewed, currency, installation_charges, installation_charge_type, transportation_charges, discount_type, discount_value, max_discount_amount, tax_enabled, tax_name, tax_rate_percent, validity_days, extra_charges, terms_and_conditions, notes, updated_at'
    )
    .eq('is_active', true)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) {
    return { config: UNREVIEWED_FALLBACK_PRICING_CONFIG, fromDb: false };
  }

  return {
    fromDb: true,
    config: {
      id: data.id,
      version: Number(data.version),
      is_active: Boolean(data.is_active),
      is_reviewed: Boolean(data.is_reviewed),
      currency: 'INR',
      installation_charges: Number(data.installation_charges ?? 0),
      installation_charge_type: data.installation_charge_type === 'per_kw' ? 'per_kw' : 'flat',
      transportation_charges: Number(data.transportation_charges ?? 0),
      discount_type:
        data.discount_type === 'flat' || data.discount_type === 'percent'
          ? data.discount_type
          : 'none',
      discount_value: Number(data.discount_value ?? 0),
      max_discount_amount:
        data.max_discount_amount !== null && data.max_discount_amount !== undefined
          ? Number(data.max_discount_amount)
          : null,
      tax_enabled: Boolean(data.tax_enabled),
      tax_name: String(data.tax_name || 'GST'),
      tax_rate_percent: Number(data.tax_rate_percent ?? 0),
      validity_days: Number(data.validity_days ?? 15),
      extra_charges: Array.isArray(data.extra_charges)
        ? data.extra_charges.map((ec: Record<string, unknown>) => ({
            label: String(ec.label ?? ''),
            amount: Number(ec.amount ?? 0),
            charge_type: ec.charge_type === 'per_kw' ? 'per_kw' : 'flat',
          }))
        : [],
      terms_and_conditions: String(data.terms_and_conditions ?? ''),
      notes: String(data.notes ?? ''),
      updated_at: typeof data.updated_at === 'string' ? data.updated_at : undefined,
    },
  };
}

export async function fetchActiveCompatibilityRules(
  supabase: SupabaseClient
): Promise<CompatibilityRule[]> {
  const { data, error } = await supabase
    .from('product_compatibility_rules')
    .select(
      'id, name, description, rule_type, rule_config, severity, is_active, display_order, product_compatibility_rule_products(product_id, role)'
    )
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    rule_type: row.rule_type,
    rule_config:
      row.rule_config && typeof row.rule_config === 'object' && !Array.isArray(row.rule_config)
        ? (row.rule_config as Record<string, unknown>)
        : {},
    severity: row.severity === 'warning' ? 'warning' : 'error',
    is_active: Boolean(row.is_active),
    display_order: Number(row.display_order ?? 0),
    product_links: Array.isArray(row.product_compatibility_rule_products)
      ? row.product_compatibility_rule_products
      : [],
  })) as CompatibilityRule[];
}

export async function fetchProductsByIds(
  supabase: SupabaseClient,
  ids: string[]
): Promise<ProductRecord[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from('products')
    .select(
      'id, category_id, name, slug, sku, brand, model_number, short_description, description, specifications, selling_price, currency, unit, allows_decimal_qty, min_quantity, max_quantity, availability_status, is_active, warranty_information, display_order, product_categories(id, name, slug, storage_folder), product_images(id, product_id, storage_path, original_filename, mime_type, file_size, width, height, is_primary, display_order, alt_text, created_at)'
    )
    .in('id', ids);

  if (error || !data) return [];
  return data.map((row) => hydrateProductRow(row as unknown as Record<string, unknown>, supabase));
}

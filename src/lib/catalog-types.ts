/**
 * Shared TypeScript models for Meera Enterprises (Solar) Product Catalogue
 * and Product-Based Quotation System.
 *
 * Business rules enforced across all layers:
 * - Selling price only (NO purchase cost, NO supplier cost, NO profit margin).
 * - Availability only: 'available' | 'unavailable' (NO stock quantity tracking).
 * - Guided selection with server-side compatibility validation.
 */

export type AvailabilityStatus = 'available' | 'unavailable';

export type QuotationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'sent'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export type QuotationSystemType =
  | 'on-grid'
  | 'hybrid'
  | 'off-grid'
  | 'custom'
  | 'not-specified';

export type CompatibilityRuleType =
  | 'panel_inverter_voltage'
  | 'panel_inverter_power'
  | 'battery_inverter_voltage'
  | 'battery_inverter_chemistry'
  | 'system_phase'
  | 'string_panel_count'
  | 'required_category'
  | 'acdb_dcdb_rating'
  | 'cable_rating'
  | 'mutually_exclusive_products';

export type CompatibilityStatus = 'compatible' | 'incompatible' | 'needs_info';

export interface ProductCategory {
  id: string;
  name: string;
  slug: string;
  storage_folder: string;
  description: string;
  image_path: string | null;
  image_url?: string | null;
  display_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ProductImage {
  id: string;
  product_id: string;
  storage_path: string;
  public_url: string;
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

export type ProductSpecifications = Record<string, string | number | boolean | null>;

export interface ProductRecord {
  id: string;
  category_id: string;
  category?: Pick<ProductCategory, 'id' | 'name' | 'slug' | 'storage_folder'>;
  name: string;
  slug: string;
  sku: string;
  brand: string;
  model_number: string;
  short_description: string;
  description: string;
  specifications: ProductSpecifications;
  selling_price: number;
  currency: 'INR';
  unit: string;
  allows_decimal_qty: boolean;
  min_quantity: number;
  max_quantity: number | null;
  availability_status: AvailabilityStatus;
  is_active: boolean;
  warranty_information: string;
  display_order: number;
  images: ProductImage[];
  created_at?: string;
  updated_at?: string;
}

export interface ProductPriceHistoryItem {
  id: string;
  product_id: string;
  old_price: number;
  new_price: number;
  changed_by: string | null;
  change_reason: string;
  changed_at: string;
}

export interface CompatibilityRule {
  id: string;
  name: string;
  description: string;
  rule_type: CompatibilityRuleType;
  rule_config: Record<string, unknown>;
  severity: 'error' | 'warning';
  is_active: boolean;
  display_order: number;
  product_links?: Array<{
    product_id: string;
    role: 'source' | 'target' | 'excluded';
  }>;
  created_at?: string;
  updated_at?: string;
}

export interface CompatibilityIssue {
  code: string;
  ruleId?: string;
  ruleName?: string;
  severity: 'error' | 'warning' | 'needs_info';
  message: string;
  affectedProductIds?: string[];
  missingFields?: string[];
}

export interface CompatibilityResult {
  status: CompatibilityStatus;
  compatible: boolean;
  issues: CompatibilityIssue[];
  warnings: CompatibilityIssue[];
  missingInfo: CompatibilityIssue[];
  checkedAt: string;
  evaluatedRuleCount: number;
}

export interface ExtraChargeItem {
  label: string;
  amount: number;
  charge_type: 'flat' | 'per_kw';
}

export interface QuotationPricingConfig {
  id: string;
  version: number;
  is_active: boolean;
  is_reviewed: boolean;
  currency: 'INR';
  installation_charges: number;
  installation_charge_type: 'flat' | 'per_kw';
  transportation_charges: number;
  discount_type: 'none' | 'flat' | 'percent';
  discount_value: number;
  max_discount_amount: number | null;
  tax_enabled: boolean;
  tax_name: string;
  tax_rate_percent: number;
  validity_days: number;
  extra_charges: ExtraChargeItem[];
  terms_and_conditions: string;
  notes: string;
  updated_at?: string;
}

export interface QuotationItemInput {
  product_id: string;
  quantity: number;
}

export interface CalculatedQuotationItem {
  product_id: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  product_name: string;
  brand: string;
  model_number: string;
  sku: string;
  specifications: ProductSpecifications;
  image_path: string | null;
  unit: string;
  warranty_information: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface CalculatedQuotationTotals {
  currency: 'INR';
  subtotal: number;
  installation_charges: number;
  transportation_charges: number;
  extra_charges: Array<{ label: string; amount: number }>;
  extra_charges_total: number;
  discount_amount: number;
  taxable_amount: number;
  tax_enabled: boolean;
  tax_name: string;
  tax_rate_percent: number;
  tax_amount: number;
  grand_total: number;
  estimated_panel_kw: number;
  valid_until: string;
  pricing_config_version: number;
  pricing_is_reviewed: boolean;
}

export interface QuotationRecord {
  id: string;
  quotation_number: string;
  pricing_config_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  customer_address: string;
  customer_city: string;
  customer_state: string;
  customer_pincode: string;
  system_type: QuotationSystemType;
  subtotal: number;
  installation_charges: number;
  transportation_charges: number;
  extra_charges_total: number;
  discount_amount: number;
  taxable_amount: number;
  tax_amount: number;
  grand_total: number;
  currency: 'INR';
  pricing_snapshot: Record<string, unknown>;
  compatibility_snapshot: CompatibilityResult | Record<string, unknown>;
  valid_until: string;
  status: QuotationStatus;
  pdf_storage_path: string | null;
  pdf_version: number;
  revision_number: number;
  customer_notes: string;
  admin_notes: string;
  source_page: string;
  created_at: string;
  updated_at: string;
  items?: QuotationItemRecord[];
}

export interface QuotationItemRecord {
  id: string;
  quotation_id: string;
  product_id: string;
  category_name_snapshot: string;
  product_name_snapshot: string;
  brand_snapshot: string;
  model_snapshot: string;
  sku_snapshot: string;
  specifications_snapshot: ProductSpecifications;
  image_path_snapshot: string | null;
  unit_snapshot: string;
  warranty_snapshot: string;
  quantity: number;
  unit_price_snapshot: number;
  line_total: number;
  created_at?: string;
}

export interface QuotationAuditLogRecord {
  id: string;
  quotation_id: string;
  event_type:
    | 'created'
    | 'status_changed'
    | 'notes_updated'
    | 'revised'
    | 'pdf_generated'
    | 'pdf_downloaded';
  old_status: string | null;
  new_status: string | null;
  actor_type: 'customer' | 'admin' | 'system';
  actor_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

/**
 * Controlled quotation status transition matrix.
 * Prevents invalid backward/terminal jumps on the backend.
 */
export const ALLOWED_QUOTATION_TRANSITIONS: Record<QuotationStatus, readonly QuotationStatus[]> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['under_review', 'sent', 'rejected', 'expired', 'cancelled'],
  under_review: ['sent', 'accepted', 'rejected', 'expired', 'cancelled'],
  sent: ['under_review', 'accepted', 'rejected', 'expired', 'cancelled'],
  accepted: ['cancelled'],
  rejected: ['under_review'],
  expired: ['under_review', 'cancelled'],
  cancelled: [],
};

export const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under Review',
  sent: 'Sent',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

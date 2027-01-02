import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { isValidIsoDate, slugSchema, stripControlChars } from './validation';

export type ProjectCategory = 'residential' | 'commercial' | 'industrial';
export type ProjectLifecycleStatus = 'draft' | 'completed' | 'archived';
export type ProjectImageCategory =
  | 'main'
  | 'gallery'
  | 'before'
  | 'after'
  | 'installation'
  | 'equipment';

export const PROJECT_CATEGORY_OPTIONS: ReadonlyArray<{ value: ProjectCategory; label: string }> = [
  { value: 'residential', label: 'Residential' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'industrial', label: 'Industrial' },
];

export const PROJECT_CATEGORY_LABELS: Record<ProjectCategory, string> = {
  residential: 'Residential',
  commercial: 'Commercial',
  industrial: 'Industrial',
};

export const PROJECT_STATUS_LABELS: Record<ProjectLifecycleStatus, string> = {
  draft: 'Draft',
  completed: 'Completed',
  archived: 'Archived',
};

export const SYSTEM_TYPE_LABELS: Record<string, string> = {
  'on-grid': 'On-Grid',
  hybrid: 'Hybrid',
  'off-grid': 'Off-Grid',
  commercial: 'Commercial',
  maintenance: 'Maintenance',
};

export const IMAGE_CATEGORY_LABELS: Record<ProjectImageCategory, string> = {
  main: 'Main Project Photo',
  gallery: 'Gallery',
  before: 'Before',
  after: 'After',
  installation: 'Installation',
  equipment: 'Equipment',
};

export const CAPACITY_RANGES: ReadonlyArray<{
  key: string;
  label: string;
  min?: number;
  max?: number;
}> = [
  { key: 'all', label: 'Any capacity' },
  { key: 'below-5', label: 'Below 5 kW', max: 5 },
  { key: '5-10', label: '5–10 kW', min: 5, max: 10 },
  { key: '10-25', label: '10–25 kW', min: 10, max: 25 },
  { key: '25-100', label: '25–100 kW', min: 25, max: 100 },
  { key: 'above-100', label: 'Above 100 kW', min: 100 },
];

export interface ShowcaseMediaItem {
  id: string;
  project_id: string | null;
  storage_path: string;
  public_url: string;
  alt_text: string;
  original_filename: string;
  caption: string;
  image_category: ProjectImageCategory;
  display_order: number;
  is_primary: boolean;
  pair_key: string | null;
  mime_type?: string;
  file_size_bytes?: number;
  width: number | null;
  height: number | null;
  created_at?: string;
}

export interface ShowcaseProject {
  id: string;
  slug: string;
  title: string;
  short_description: string;
  description: string;
  project_category: ProjectCategory;
  system_type: 'on-grid' | 'hybrid' | 'off-grid' | 'commercial' | 'maintenance';
  capacity_kw: number | null;
  location: string;
  city: string;
  state: string;
  project_date: string | null;
  completion_date: string | null;
  technical_details: Record<string, string | number | boolean | null>;
  project_status: ProjectLifecycleStatus;
  status: 'draft' | 'published';
  is_featured: boolean;
  display_order: number;
  created_at?: string;
  updated_at?: string;
  media: ShowcaseMediaItem[];
}

export interface BeforeAfterPair {
  pairKey: string;
  before: ShowcaseMediaItem;
  after: ShowcaseMediaItem;
}

export interface ShowcaseMetrics {
  total: number;
  published: number;
  draft: number;
  archived: number;
  residential: number;
  commercial: number;
  industrial: number;
  featured: number;
}

// ------------------------------------------------------------------------------
// Zod v4 Schemas
// ------------------------------------------------------------------------------
export const projectCategorySchema = z.enum(['residential', 'commercial', 'industrial']);
export const projectLifecycleStatusSchema = z.enum(['draft', 'completed', 'archived']);
export const projectImageCategorySchema = z.enum([
  'main',
  'gallery',
  'before',
  'after',
  'installation',
  'equipment',
]);

export const technicalDetailsSchema = z
  .record(
    z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_.\- ]+$/),
    z.union([
      z.string().transform((v) => stripControlChars(v, false).trim()).pipe(z.string().max(240)),
      z.number(),
      z.boolean(),
      z.null(),
    ])
  )
  .refine((o) => Object.keys(o).length <= 30, 'Maximum 30 technical detail fields allowed.');

export const showcaseProjectInputSchema = z.object({
  title: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(3, 'Project title must be at least 3 characters.').max(140)),
  slug: slugSchema.optional(),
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
  project_category: projectCategorySchema.default('residential'),
  system_type: z.enum(['on-grid', 'hybrid', 'off-grid', 'commercial', 'maintenance']),
  capacity_kw: z
    .union([z.coerce.number().positive().max(100000), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  location: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2, 'Location is required.').max(140)),
  city: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().max(100))
    .default(''),
  state: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().max(100))
    .default('Uttar Pradesh'),
  project_date: z
    .union([
      z.string().refine(isValidIsoDate, 'Enter a valid calendar date (YYYY-MM-DD).'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  completion_date: z
    .union([
      z.string().refine(isValidIsoDate, 'Enter a valid calendar date (YYYY-MM-DD).'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  technical_details: technicalDetailsSchema.default({}),
  project_status: projectLifecycleStatusSchema.default('draft'),
  status: z.enum(['draft', 'published']).default('draft'),
  is_featured: z.boolean().default(false),
  display_order: z.coerce.number().int().min(0).max(10000).default(0),
});

export const showcaseMediaPatchSchema = z.object({
  alt_text: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2).max(240))
    .optional(),
  caption: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().max(300))
    .optional(),
  image_category: projectImageCategorySchema.optional(),
  display_order: z.coerce.number().int().min(0).max(1000).optional(),
  is_primary: z.boolean().optional(),
  pair_key: z
    .union([
      z.string().transform((v) => stripControlChars(v, false).trim()).pipe(z.string().max(64)),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' ? null : v)),
});

/**
 * Validates that a project has verified core details before publishing publicly.
 */
export function validateProjectReadyToPublish(project: {
  title?: string;
  location?: string;
  description?: string;
  project_category?: string;
  project_status?: string;
}): { ok: true } | { ok: false; message: string } {
  if (!project.title || project.title.trim().length < 3) {
    return { ok: false, message: 'A project title is required before publishing.' };
  }
  if (!project.location || project.location.trim().length < 2) {
    return { ok: false, message: 'A verified installation location is required before publishing.' };
  }
  if (!project.description || project.description.trim().length < 15) {
    return { ok: false, message: 'Add a factual project description (at least 15 characters) before publishing.' };
  }
  if (project.project_status === 'archived') {
    return { ok: false, message: 'Archived projects cannot be published directly. Mark as completed first.' };
  }
  return { ok: true };
}

export function extractBeforeAfterPairs(media: ShowcaseMediaItem[]): BeforeAfterPair[] {
  const byKey = new Map<string, { before?: ShowcaseMediaItem; after?: ShowcaseMediaItem }>();
  for (const item of media) {
    if (item.image_category !== 'before' && item.image_category !== 'after') continue;
    const key = (item.pair_key || 'default').trim();
    const slot = byKey.get(key) ?? {};
    if (item.image_category === 'before' && !slot.before) slot.before = item;
    if (item.image_category === 'after' && !slot.after) slot.after = item;
    byKey.set(key, slot);
  }
  const pairs: BeforeAfterPair[] = [];
  for (const [pairKey, slot] of byKey.entries()) {
    // STRICT: Only emit pair when BOTH real before and after photos exist!
    if (slot.before && slot.after) {
      pairs.push({ pairKey, before: slot.before, after: slot.after });
    }
  }
  return pairs;
}

export function getPrimaryProjectImage(project: Pick<ShowcaseProject, 'media'>): ShowcaseMediaItem | null {
  if (!project.media || project.media.length === 0) return null;
  return (
    project.media.find((m) => m.is_primary) ||
    project.media.find((m) => m.image_category === 'main') ||
    project.media[0]
  );
}

export function sortProjectMedia(media: ShowcaseMediaItem[]): ShowcaseMediaItem[] {
  return [...media].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    if (a.display_order !== b.display_order) return a.display_order - b.display_order;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}

export function hydrateShowcaseProject(raw: Record<string, unknown>): ShowcaseProject {
  const mediaList = Array.isArray(raw.media)
    ? sortProjectMedia(
        raw.media.map((m) => {
          const mr = m as Record<string, unknown>;
          return {
            id: String(mr.id),
            project_id: mr.project_id ? String(mr.project_id) : null,
            storage_path: String(mr.storage_path ?? ''),
            public_url: String(mr.public_url ?? ''),
            alt_text: String(mr.alt_text ?? ''),
            original_filename: String(mr.original_filename ?? ''),
            caption: String(mr.caption ?? ''),
            image_category: (mr.image_category as ProjectImageCategory) || 'gallery',
            display_order: Number(mr.display_order ?? 0),
            is_primary: Boolean(mr.is_primary),
            pair_key: mr.pair_key ? String(mr.pair_key) : null,
            mime_type: mr.mime_type ? String(mr.mime_type) : undefined,
            file_size_bytes: mr.file_size_bytes !== undefined ? Number(mr.file_size_bytes) : undefined,
            width: mr.width !== null && mr.width !== undefined ? Number(mr.width) : null,
            height: mr.height !== null && mr.height !== undefined ? Number(mr.height) : null,
            created_at: mr.created_at ? String(mr.created_at) : undefined,
          };
        })
      )
    : [];

  return {
    id: String(raw.id),
    slug: String(raw.slug),
    title: String(raw.title),
    short_description: String(raw.short_description ?? ''),
    description: String(raw.description ?? ''),
    project_category: (raw.project_category as ProjectCategory) || 'residential',
    system_type: (raw.system_type as ShowcaseProject['system_type']) || 'on-grid',
    capacity_kw: raw.capacity_kw !== null && raw.capacity_kw !== undefined ? Number(raw.capacity_kw) : null,
    location: String(raw.location ?? ''),
    city: String(raw.city ?? ''),
    state: String(raw.state ?? 'Uttar Pradesh'),
    project_date: raw.project_date ? String(raw.project_date) : null,
    completion_date: raw.completion_date ? String(raw.completion_date) : null,
    technical_details:
      raw.technical_details &&
      typeof raw.technical_details === 'object' &&
      !Array.isArray(raw.technical_details)
        ? (raw.technical_details as ShowcaseProject['technical_details'])
        : {},
    project_status:
      (raw.project_status as ProjectLifecycleStatus) ||
      (raw.status === 'published' ? 'completed' : 'draft'),
    status: raw.status === 'published' ? 'published' : 'draft',
    is_featured: Boolean(raw.is_featured),
    display_order: Number(raw.display_order ?? 0),
    created_at: raw.created_at ? String(raw.created_at) : undefined,
    updated_at: raw.updated_at ? String(raw.updated_at) : undefined,
    media: mediaList,
  };
}

export function sanitizeFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() || 'project-photo';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 180);
  return cleaned || 'project-photo';
}

export function parseCapacityRange(rangeKey: string): { min?: number; max?: number } | null {
  const found = CAPACITY_RANGES.find((r) => r.key === rangeKey);
  if (!found || found.key === 'all') return null;
  return { min: found.min, max: found.max };
}

/**
 * Queries ONLY published + verified completed projects for public pages & sitemap.
 * Gracefully falls back if `0005_project_showcase.sql` columns are not yet applied.
 */
export async function fetchPublishedShowcaseProjects(
  supabase: SupabaseClient,
  opts: {
    category?: string;
    capacityRange?: string;
    city?: string;
    state?: string;
    q?: string;
    sort?: string;
    page?: number;
    pageSize?: number;
  } = {}
): Promise<{ items: ShowcaseProject[]; total: number; page: number; pageSize: number; totalPages: number }> {
  const page = Math.max(1, opts.page || 1);
  const pageSize = Math.min(48, Math.max(1, opts.pageSize || 12));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('projects')
    .select(
      'id, slug, title, short_description, description, project_category, system_type, capacity_kw, location, city, state, project_date, completion_date, technical_details, project_status, status, is_featured, display_order, created_at, updated_at, media(id, project_id, storage_path, public_url, alt_text, original_filename, caption, image_category, display_order, is_primary, pair_key, width, height, created_at)',
      { count: 'exact' }
    )
    .eq('status', 'published')
    .eq('project_status', 'completed');

  if (opts.category && ['residential', 'commercial', 'industrial'].includes(opts.category)) {
    query = query.eq('project_category', opts.category);
  }
  const cap = parseCapacityRange(opts.capacityRange || '');
  if (cap) {
    if (cap.min !== undefined) query = query.gte('capacity_kw', cap.min);
    if (cap.max !== undefined) query = query.lt('capacity_kw', cap.max);
  }
  if (opts.city && opts.city !== 'all') query = query.ilike('city', opts.city);
  if (opts.state && opts.state !== 'all') query = query.ilike('state', opts.state);
  if (opts.q) {
    query = query.or(
      `title.ilike.%${opts.q}%,location.ilike.%${opts.q}%,city.ilike.%${opts.q}%,short_description.ilike.%${opts.q}%,description.ilike.%${opts.q}%`
    );
  }

  switch (opts.sort) {
    case 'oldest':
      query = query.order('completion_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true });
      break;
    case 'capacity_desc':
      query = query.order('capacity_kw', { ascending: false, nullsFirst: false });
      break;
    case 'capacity_asc':
      query = query.order('capacity_kw', { ascending: true, nullsFirst: false });
      break;
    case 'featured':
      query = query.order('is_featured', { ascending: false }).order('display_order', { ascending: true }).order('completion_date', { ascending: false, nullsFirst: false });
      break;
    default:
      query = query.order('completion_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
      break;
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    // Graceful fallback if 0005 columns are not yet applied in Supabase
    const fallback = await supabase
      .from('projects')
      .select(
        'id, slug, title, location, system_type, capacity_kw, completion_date, description, status, is_featured, display_order, created_at, updated_at, media(id, storage_path, public_url, alt_text)',
        { count: 'exact' }
      )
      .eq('status', 'published')
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (fallback.error || !fallback.data) {
      return { items: [], total: 0, page, pageSize, totalPages: 1 };
    }
    const items = fallback.data.map((r) => hydrateShowcaseProject(r as unknown as Record<string, unknown>));
    const total = fallback.count ?? items.length;
    return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  const items = (data ?? []).map((r) => hydrateShowcaseProject(r as unknown as Record<string, unknown>));
  const total = count ?? items.length;
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function fetchPublishedProjectBySlug(
  supabase: SupabaseClient,
  slug: string
): Promise<ShowcaseProject | null> {
  const { data, error } = await supabase
    .from('projects')
    .select(
      'id, slug, title, short_description, description, project_category, system_type, capacity_kw, location, city, state, project_date, completion_date, technical_details, project_status, status, is_featured, display_order, created_at, updated_at, media(id, project_id, storage_path, public_url, alt_text, original_filename, caption, image_category, display_order, is_primary, pair_key, width, height, created_at)'
    )
    .eq('slug', slug)
    .eq('status', 'published')
    .eq('project_status', 'completed')
    .maybeSingle();

  if (error) {
    // Fallback if 0005 columns aren't applied yet
    const fb = await supabase
      .from('projects')
      .select(
        'id, slug, title, location, system_type, capacity_kw, completion_date, description, status, is_featured, display_order, created_at, updated_at, media(id, storage_path, public_url, alt_text)'
      )
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle();
    if (fb.error || !fb.data) return null;
    return hydrateShowcaseProject(fb.data as unknown as Record<string, unknown>);
  }

  if (!data) return null;
  return hydrateShowcaseProject(data as unknown as Record<string, unknown>);
}

export async function fetchPublicProjectFilterFacets(
  supabase: SupabaseClient
): Promise<{ cities: string[]; states: string[]; categories: ProjectCategory[] }> {
  const { data, error } = await supabase
    .from('projects')
    .select('city, state, project_category')
    .eq('status', 'published')
    .eq('project_status', 'completed');

  if (error || !data) {
    return { cities: [], states: [], categories: [] };
  }

  const cities = [...new Set(data.map((r) => String(r.city || '').trim()).filter(Boolean))].sort();
  const states = [...new Set(data.map((r) => String(r.state || '').trim()).filter(Boolean))].sort();
  const categories = [
    ...new Set(data.map((r) => r.project_category as ProjectCategory).filter(Boolean)),
  ];
  return { cities, states, categories };
}

export async function fetchPublishedProjectSlugsForSitemap(
  supabase: SupabaseClient
): Promise<Array<{ slug: string; updated_at: string }>> {
  const { data, error } = await supabase
    .from('projects')
    .select('slug, updated_at')
    .eq('status', 'published')
    .eq('project_status', 'completed')
    .order('updated_at', { ascending: false })
    .limit(500);

  if (error) {
    const fb = await supabase
      .from('projects')
      .select('slug, updated_at')
      .eq('status', 'published')
      .limit(500);
    return fb.error || !fb.data ? [] : fb.data;
  }
  return data ?? [];
}

import {
  DEFAULT_FAQS,
  DEFAULT_SERVICES,
  DEFAULT_SETTINGS,
  type FaqItem,
  type ProjectItem,
  type ServiceItem,
  type SiteSettingsBundle,
} from './defaults';
import { createSupabasePublicClient } from './supabase';

export const PUBLIC_CACHE_CONTROL =
  'public, max-age=0, s-maxage=60, stale-while-revalidate=300';

export function applyPublicCacheHeaders(headers: Headers): void {
  headers.set('Cache-Control', PUBLIC_CACHE_CONTROL);
}

export async function getSiteSettings(): Promise<{
  settings: SiteSettingsBundle;
  source: 'supabase' | 'default';
}> {
  const supabase = createSupabasePublicClient();
  if (!supabase) {
    return { settings: DEFAULT_SETTINGS, source: 'default' };
  }

  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('key, value')
      .in('key', ['business', 'social', 'homepage', 'about', 'seo']);

    if (error || !data || data.length === 0) {
      return { settings: DEFAULT_SETTINGS, source: 'default' };
    }

    const merged: SiteSettingsBundle = {
      business: { ...DEFAULT_SETTINGS.business },
      social: { ...DEFAULT_SETTINGS.social },
      homepage: { ...DEFAULT_SETTINGS.homepage },
      about: { ...DEFAULT_SETTINGS.about },
      seo: { ...DEFAULT_SETTINGS.seo },
    };

    for (const row of data) {
      if (row.key === 'business' && row.value && typeof row.value === 'object') {
        merged.business = { ...merged.business, ...(row.value as object) };
      } else if (row.key === 'social' && row.value && typeof row.value === 'object') {
        merged.social = { ...merged.social, ...(row.value as object) };
      } else if (row.key === 'homepage' && row.value && typeof row.value === 'object') {
        merged.homepage = { ...merged.homepage, ...(row.value as object) };
      } else if (row.key === 'about' && row.value && typeof row.value === 'object') {
        merged.about = { ...merged.about, ...(row.value as object) };
      } else if (row.key === 'seo' && row.value && typeof row.value === 'object') {
        merged.seo = { ...merged.seo, ...(row.value as object) };
      }
    }

    return { settings: merged, source: 'supabase' };
  } catch {
    return { settings: DEFAULT_SETTINGS, source: 'default' };
  }
}

export async function getPublishedServices(): Promise<ServiceItem[]> {
  const supabase = createSupabasePublicClient();
  if (!supabase) return DEFAULT_SERVICES;

  try {
    const { data, error } = await supabase
      .from('services')
      .select(
        'id, slug, title, category, summary, description, suitable_for, key_considerations, icon_name, display_order, is_featured, is_published'
      )
      .eq('is_published', true)
      .order('display_order', { ascending: true });

    if (error || !data || data.length === 0) {
      return DEFAULT_SERVICES;
    }
    return data as ServiceItem[];
  } catch {
    return DEFAULT_SERVICES;
  }
}

export async function getPublishedFaqs(): Promise<FaqItem[]> {
  const supabase = createSupabasePublicClient();
  if (!supabase) return DEFAULT_FAQS;

  try {
    const { data, error } = await supabase
      .from('faqs')
      .select('id, question, answer, display_order, is_published')
      .eq('is_published', true)
      .order('display_order', { ascending: true });

    if (error || !data || data.length === 0) {
      return DEFAULT_FAQS;
    }
    return data as FaqItem[];
  } catch {
    return DEFAULT_FAQS;
  }
}

/**
 * Returns ONLY real published projects stored in Supabase.
 * Intentionally returns an empty array when Supabase is not configured or has zero published
 * projects — never returns fictional customer installations.
 */
export async function getPublishedProjects(): Promise<ProjectItem[]> {
  const supabase = createSupabasePublicClient();
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from('projects')
      .select(
        'id, slug, title, location, system_type, capacity_kw, completion_date, description, status, is_featured, display_order, media(id, storage_path, public_url, alt_text)'
      )
      .eq('status', 'published')
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error || !data) return [];
    return data.map((row) => ({
      ...(row as Omit<ProjectItem, 'media'>),
      capacity_kw: row.capacity_kw !== null ? Number(row.capacity_kw) : null,
      media: Array.isArray(row.media) ? row.media : [],
    }));
  } catch {
    return [];
  }
}

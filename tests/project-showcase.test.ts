import { describe, expect, it } from 'vitest';
import {
  extractBeforeAfterPairs,
  getPrimaryProjectImage,
  parseCapacityRange,
  sanitizeFilename,
  showcaseProjectInputSchema,
  sortProjectMedia,
  validateProjectReadyToPublish,
  type ShowcaseMediaItem,
} from '../src/lib/project-showcase';

const makeMedia = (overrides: Partial<ShowcaseMediaItem>): ShowcaseMediaItem => ({
  id: 'm1',
  project_id: 'p1',
  storage_path: 'projects/p1/a.webp',
  public_url: 'https://example.supabase.co/storage/v1/object/public/project-media/projects/p1/a.webp',
  alt_text: 'Solar array',
  original_filename: 'a.jpg',
  caption: '',
  image_category: 'gallery',
  display_order: 0,
  is_primary: false,
  pair_key: null,
  width: 1200,
  height: 800,
  ...overrides,
});

describe('Project Showcase validation & helpers', () => {
  it('validates project categories, capacities, and dates', () => {
    const ok = showcaseProjectInputSchema.safeParse({
      title: 'Verified Rooftop Solar',
      project_category: 'industrial',
      system_type: 'commercial',
      capacity_kw: 50,
      location: 'Jaunpur Industrial Area',
      city: 'Jaunpur',
      state: 'Uttar Pradesh',
      completion_date: '2026-11-15',
      project_status: 'completed',
      status: 'draft',
    });
    expect(ok.success).toBe(true);

    const badCat = showcaseProjectInputSchema.safeParse({
      title: 'Invalid Cat',
      project_category: 'agriculture',
      system_type: 'on-grid',
      location: 'Jaunpur',
    });
    expect(badCat.success).toBe(false);

    const badDate = showcaseProjectInputSchema.safeParse({
      title: 'Bad Date',
      project_category: 'residential',
      system_type: 'on-grid',
      location: 'Jaunpur',
      completion_date: '2026-02-31',
    });
    expect(badDate.success).toBe(false);
  });

  it('enforces factual completeness before publishing and blocks archived projects', () => {
    expect(
      validateProjectReadyToPublish({
        title: 'Test',
        location: 'Jaunpur',
        description: 'Short',
        project_status: 'completed',
      }).ok
    ).toBe(false);

    expect(
      validateProjectReadyToPublish({
        title: 'Verified Solar Site',
        location: 'Jaunpur',
        description: 'Completed rooftop solar installation with verified commissioning records.',
        project_status: 'archived',
      }).ok
    ).toBe(false);

    expect(
      validateProjectReadyToPublish({
        title: 'Verified Solar Site',
        location: 'Jaunpur',
        description: 'Completed rooftop solar installation with verified commissioning records.',
        project_status: 'completed',
      }).ok
    ).toBe(true);
  });

  it('emits before/after pairs ONLY when both real before and after photos exist', () => {
    const completePair = extractBeforeAfterPairs([
      makeMedia({ id: 'b1', image_category: 'before', pair_key: 'west' }),
      makeMedia({ id: 'a1', image_category: 'after', pair_key: 'west' }),
      makeMedia({ id: 'b2', image_category: 'before', pair_key: 'east' }), // missing after!
    ]);
    expect(completePair).toHaveLength(1);
    expect(completePair[0].pairKey).toBe('west');
    expect(completePair[0].before.id).toBe('b1');
    expect(completePair[0].after.id).toBe('a1');
  });

  it('selects primary image deterministically and sorts gallery order', () => {
    const sorted = sortProjectMedia([
      makeMedia({ id: 'g2', display_order: 2, is_primary: false }),
      makeMedia({ id: 'g1', display_order: 1, is_primary: false }),
      makeMedia({ id: 'prim', display_order: 9, is_primary: true }),
    ]);
    expect(sorted.map((m) => m.id)).toEqual(['prim', 'g1', 'g2']);
    expect(getPrimaryProjectImage({ media: sorted })?.id).toBe('prim');
  });

  it('parses capacity filter ranges and sanitizes uploaded filenames', () => {
    expect(parseCapacityRange('all')).toBeNull();
    expect(parseCapacityRange('below-5')).toEqual({ min: undefined, max: 5 });
    expect(parseCapacityRange('10-25')).toEqual({ min: 10, max: 25 });
    expect(parseCapacityRange('above-100')).toEqual({ min: 100, max: undefined });
    expect(sanitizeFilename('../../dir/roof photo (1).jpg')).toBe('roof_photo__1_.jpg');
  });
});

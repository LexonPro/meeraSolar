import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  selectVideoAsset,
  selectVideoBucket,
  type VideoSourceOptions,
} from '../src/scripts/solar-animation';

const ROOT = path.resolve(__dirname, '..');

const OPTS: VideoSourceOptions = {
  desktopSrc: '/videos/solar-intro.mp4',
  mobileSrc: '/videos/solar-intro-mobile.mp4',
  portraitSrc: '/videos/solar-intro-portrait-v2.mp4',
  desktopPoster: '/videos/solar-intro-poster.webp',
  portraitPoster: '/videos/solar-intro-poster-portrait-v2.webp',
};

describe('Responsive video intro source selector', () => {
  it('selects portrait 9:16 encode and poster for all portrait smartphone sizes', () => {
    const portraitPhones = [
      [320, 640],
      [360, 800],
      [375, 812],
      [390, 844],
      [414, 896],
      [430, 932],
    ];
    for (const [w, h] of portraitPhones) {
      expect(selectVideoBucket(w, h)).toBe('portrait');
      const asset = selectVideoAsset(w, h, OPTS);
      expect(asset.src).toBe('/videos/solar-intro-portrait-v2.mp4');
      expect(asset.poster).toBe('/videos/solar-intro-poster-portrait-v2.webp');
    }
  });

  it('selects lightweight 16:9 mobile encode for all landscape smartphone sizes', () => {
    const landscapePhones = [
      [640, 360],
      [740, 360],
      [844, 390],
      [932, 430],
    ];
    for (const [w, h] of landscapePhones) {
      expect(selectVideoBucket(w, h)).toBe('mobile-landscape');
      const asset = selectVideoAsset(w, h, OPTS);
      expect(asset.src).toBe('/videos/solar-intro-mobile.mp4');
      expect(asset.poster).toBe('/videos/solar-intro-poster.webp');
    }
  });

  it('selects crisp HD 1280x720 encode for all tablets, desktops, and large displays', () => {
    const tabletAndDesktop = [
      [600, 960],
      [768, 1024],
      [820, 1180],
      [1024, 768],
      [1280, 800],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
    ];
    for (const [w, h] of tabletAndDesktop) {
      expect(selectVideoBucket(w, h)).toBe('desktop');
      const asset = selectVideoAsset(w, h, OPTS);
      expect(asset.src).toBe('/videos/solar-intro.mp4');
      expect(asset.poster).toBe('/videos/solar-intro-poster.webp');
    }
  });
});

describe('Video intro zero-flash bootstrap', () => {
  it('enables pre-paint intro locking only on the homepage with matching session key and fail-safe', () => {
    const indexAstro = fs.readFileSync(path.join(ROOT, 'src/pages/index.astro'), 'utf8');
    const layoutAstro = fs.readFileSync(path.join(ROOT, 'src/layouts/MainLayout.astro'), 'utf8');
    const introAstro = fs.readFileSync(path.join(ROOT, 'src/components/SolarIntro.astro'), 'utf8');
    const animTs = fs.readFileSync(path.join(ROOT, 'src/scripts/solar-animation.ts'), 'utf8');

    expect(indexAstro).toContain('hasIntro={true}');
    expect(layoutAstro).toContain('hasIntro = false');
    expect(layoutAstro).toContain('html.intro-pending');
    expect(layoutAstro).toContain('prefers-reduced-motion: reduce');
    expect(layoutAstro).toContain('meera_solar_intro_video_seen');
    expect(layoutAstro).toContain('__meeraIntroSafetyTimer');

    // Avoid hardcoded desktop poster fetch on mobile portrait / repeat / reduced-motion visits
    expect(introAstro).not.toMatch(/<video[\s\S]*?\n\s+poster="/);
    expect(introAstro).toContain('data-poster-desktop="/videos/solar-intro-poster.webp"');
    expect(introAstro).toContain('data-poster-portrait="/videos/solar-intro-poster-portrait-v2.webp"');
    expect(introAstro).toContain('is-instant');
    expect(introAstro).toContain('__meeraIntroCleanupBoot');

    // Module script claims ownership and cleans up intro-pending without resetting bootstrapped playback
    expect(animTs).toContain('__meeraIntroMounted = true');
    expect(animTs).toContain("classList.remove('intro-pending', 'intro-lock')");
    expect(animTs).toContain('startIntro(wasBootstrapped)');
  });
});

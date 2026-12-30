import { describe, expect, it } from 'vitest';
import {
  selectVideoAsset,
  selectVideoBucket,
  type VideoSourceOptions,
} from '../src/scripts/solar-animation';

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

const SESSION_KEY = 'meera_solar_intro_video_seen';
const FALLBACK_DURATION_SEC = 10;
const FADE_OUT_MS = 560;
const WELCOME_HOLD_MS = 2600;
const START_TIMEOUT_MS = 4500;
const MAX_PLAY_TIMEOUT_MS = 13500;

export type VideoBucket = 'portrait' | 'mobile-landscape' | 'desktop';

export interface VideoSourceOptions {
  desktopSrc: string;
  mobileSrc: string;
  portraitSrc: string;
  desktopPoster: string;
  portraitPoster: string;
}

export interface SelectedVideoAsset {
  bucket: VideoBucket;
  src: string;
  poster: string;
}

/**
 * Picks the optimal encode from the exact same original footage for every device ratio:
 * - Portrait smartphones (<=540px wide, taller than wide): dedicated native 9:16 portrait video (720x1280)
 * - Landscape smartphones (<=1000px wide, <=520px tall): lightweight 16:9 encode (960x540)
 * - Tablets (portrait & landscape), desktops, and large displays: crisp 16:9 HD encode (1280x720)
 */
export function selectVideoBucket(width: number, height: number): VideoBucket {
  if (height > width && width <= 540) return 'portrait';
  if (width >= height && height <= 520 && width <= 1000) return 'mobile-landscape';
  return 'desktop';
}

export function selectVideoAsset(
  width: number,
  height: number,
  options: VideoSourceOptions
): SelectedVideoAsset {
  const bucket = selectVideoBucket(width, height);
  if (bucket === 'portrait') {
    return { bucket, src: options.portraitSrc, poster: options.portraitPoster };
  }
  if (bucket === 'mobile-landscape') {
    return { bucket, src: options.mobileSrc, poster: options.desktopPoster };
  }
  return { bucket, src: options.desktopSrc, poster: options.desktopPoster };
}

export function initVideoIntro(): void {
  const overlay = document.querySelector<HTMLElement>('[data-video-intro]');
  const video = document.querySelector<HTMLVideoElement>('[data-video-el]');
  const skipBtn = document.querySelector<HTMLButtonElement>('[data-video-skip]');
  const muteBtn = document.querySelector<HTMLButtonElement>('[data-video-mute]');
  const muteLabel = document.querySelector<HTMLElement>('[data-mute-label]');
  const mutedIcon = document.querySelector<HTMLElement>('[data-icon-muted]');
  const unmutedIcon = document.querySelector<HTMLElement>('[data-icon-unmuted]');
  const progressBar = document.querySelector<HTMLElement>('[data-video-progressbar]');
  const progressFill = document.querySelector<HTMLElement>('[data-video-progress-fill]');
  const controls = document.querySelector<HTMLElement>('[data-video-controls]');
  const welcome = document.querySelector<HTMLElement>('[data-video-welcome]');
  const welcomeDismissBtn = document.querySelector<HTMLButtonElement>('[data-welcome-dismiss]');
  const replayBtn = document.querySelector<HTMLButtonElement>('[data-video-replay]');

  if (!overlay || !video) return;

  const sourceOptions: VideoSourceOptions = {
    desktopSrc: video.dataset.srcDesktop || '/videos/solar-intro.mp4',
    mobileSrc: video.dataset.srcMobile || '/videos/solar-intro-mobile.mp4',
    portraitSrc: video.dataset.srcPortrait || '/videos/solar-intro-portrait-v2.mp4',
    desktopPoster: video.dataset.posterDesktop || '/videos/solar-intro-poster.webp',
    portraitPoster: video.dataset.posterPortrait || '/videos/solar-intro-poster-portrait-v2.webp',
  };

  const setBackgroundInert = (inert: boolean) => {
    const header = document.querySelector<HTMLElement>('header.site-header');
    const footer = document.querySelector<HTMLElement>('footer.site-footer');
    const fab = document.querySelector<HTMLElement>('.whatsapp-fab');
    const heroSection = document.getElementById('solar-intro');
    const siblings = Array.from(document.querySelectorAll<HTMLElement>('main > section')).filter(
      (el) => el !== heroSection
    );
    for (const el of [header, footer, fab, heroSection, ...siblings]) {
      if (!el) continue;
      if (inert) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    }
  };

  const lockBackgroundScroll = () => {
    document.documentElement.classList.add('intro-lock');
    document.body.classList.add('intro-lock');
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    setBackgroundInert(true);
  };

  const unlockBackgroundScroll = () => {
    document.documentElement.classList.remove('intro-lock');
    document.body.classList.remove('intro-lock');
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    setBackgroundInert(false);
  };

  const preventBackgroundScroll = (event: Event) => {
    if (!overlay.hidden) {
      event.preventDefault();
    }
  };

  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

  const getViewportSize = () => ({
    width: window.innerWidth || document.documentElement.clientWidth || 1280,
    height: window.innerHeight || document.documentElement.clientHeight || 720,
  });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    unlockBackgroundScroll();
    overlay.hidden = true;
    if (replayBtn) replayBtn.hidden = true;
    return;
  }

  let rafId = 0;
  let exitTimer: number | undefined;
  let welcomeTimer: number | undefined;
  let startTimer: number | undefined;
  let maxTimer: number | undefined;
  let resizeTimer: number | undefined;
  let isExiting = false;
  let isWelcoming = false;
  let restoreFocusToReplay = false;
  let activeBucket: VideoBucket | null = null;
  let pendingSwapHandler: (() => void) | null = null;

  const markSeen = () => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore storage errors in restricted browsing modes
    }
  };

  const hasSeen = (): boolean => {
    try {
      return window.sessionStorage.getItem(SESSION_KEY) === '1';
    } catch {
      return false;
    }
  };

  const clearPendingSwap = () => {
    if (pendingSwapHandler) {
      video.removeEventListener('loadedmetadata', pendingSwapHandler);
      pendingSwapHandler = null;
    }
  };

  const clearTimers = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (exitTimer !== undefined) {
      window.clearTimeout(exitTimer);
      exitTimer = undefined;
    }
    if (welcomeTimer !== undefined) {
      window.clearTimeout(welcomeTimer);
      welcomeTimer = undefined;
    }
    if (startTimer !== undefined) {
      window.clearTimeout(startTimer);
      startTimer = undefined;
    }
    if (maxTimer !== undefined) {
      window.clearTimeout(maxTimer);
      maxTimer = undefined;
    }
    if (resizeTimer !== undefined) {
      window.clearTimeout(resizeTimer);
      resizeTimer = undefined;
    }
  };

  const syncMuteUi = (isMuted: boolean) => {
    if (!muteBtn) return;
    muteBtn.setAttribute('aria-pressed', String(!isMuted));
    muteBtn.setAttribute('aria-label', isMuted ? 'Unmute intro video' : 'Mute intro video');
    if (muteLabel) muteLabel.textContent = isMuted ? 'Unmute' : 'Mute';
    if (mutedIcon) mutedIcon.hidden = !isMuted;
    if (unmutedIcon) unmutedIcon.hidden = isMuted;
  };

  const updateProgress = () => {
    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : FALLBACK_DURATION_SEC;
    const ratio = Math.min(1, Math.max(0, video.currentTime / duration));
    if (progressFill) {
      progressFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    if (progressBar) {
      progressBar.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    }
    if (!video.paused && !video.ended && !isExiting) {
      rafId = window.requestAnimationFrame(updateProgress);
    } else {
      rafId = 0;
    }
  };

  const closeOverlay = (immediate = false) => {
    if (isExiting) return;
    isExiting = true;
    markSeen();
    clearTimers();
    clearPendingSwap();

    video.pause();

    if (immediate) {
      overlay.classList.remove('is-visible', 'is-exiting');
      overlay.hidden = true;
      if (welcome) {
        welcome.classList.remove('is-active');
        welcome.hidden = true;
      }
      if (controls) controls.hidden = false;
      isWelcoming = false;
      unlockBackgroundScroll();
      if (video.readyState >= 1) {
        try {
          video.currentTime = 0;
        } catch {
          // ignore if not seekable
        }
      }
      isExiting = false;
      return;
    }

    overlay.classList.remove('is-visible');
    overlay.classList.add('is-exiting');

    exitTimer = window.setTimeout(() => {
      overlay.classList.remove('is-exiting');
      overlay.hidden = true;
      if (welcome) {
        welcome.classList.remove('is-active');
        welcome.hidden = true;
      }
      if (controls) controls.hidden = false;
      isWelcoming = false;
      unlockBackgroundScroll();
      if (restoreFocusToReplay && replayBtn) {
        replayBtn.focus({ preventScroll: true });
      }
      restoreFocusToReplay = false;
      if (video.readyState >= 1) {
        try {
          video.currentTime = 0;
        } catch {
          // ignore if media element is not seekable yet
        }
      }
      if (progressFill) progressFill.style.transform = 'scaleX(0)';
      if (progressBar) progressBar.setAttribute('aria-valuenow', '0');
      isExiting = false;
    }, FADE_OUT_MS);
  };

  const handleViewportChange = () => {
    if (overlay.hidden || isExiting) return;
    const { width, height } = getViewportSize();
    const nextAsset = selectVideoAsset(width, height, sourceOptions);

    // Update poster always so ratio matches if video resets
    if (video.getAttribute('poster') !== nextAsset.poster) {
      video.setAttribute('poster', nextAsset.poster);
    }

    // Only swap active video encode when switching across orientation/size buckets
    if (!activeBucket || nextAsset.bucket === activeBucket) return;

    const resumeTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const keepMuted = video.muted;
    const wasPlaying = !video.paused && !video.ended;

    clearPendingSwap();
    activeBucket = nextAsset.bucket;
    video.src = nextAsset.src;
    video.muted = keepMuted;

    pendingSwapHandler = () => {
      clearPendingSwap();
      if (overlay.hidden || isExiting) return;
      if (resumeTime > 0 && Number.isFinite(video.duration) && resumeTime < video.duration - 0.15) {
        try {
          video.currentTime = resumeTime;
        } catch {
          // ignore seek error
        }
      }
      if (wasPlaying) {
        video.play().catch(() => {
          // keep graceful playback state without freezing user
        });
      }
    };

    video.addEventListener('loadedmetadata', pendingSwapHandler);
  };

  const onResizeDebounced = () => {
    if (overlay.hidden || isExiting) return;
    if (resizeTimer !== undefined) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(handleViewportChange, 140);
  };

  const showWelcomeReveal = () => {
    if (isExiting || isWelcoming || !welcome) {
      closeOverlay(false);
      return;
    }
    isWelcoming = true;
    markSeen();
    clearTimers();
    clearPendingSwap();
    video.pause();

    if (controls) controls.hidden = true;
    welcome.classList.remove('is-active');
    welcome.hidden = false;
    window.requestAnimationFrame(() => {
      welcome.classList.add('is-active');
      welcome.focus({ preventScroll: true });
    });

    welcomeTimer = window.setTimeout(() => {
      closeOverlay(false);
    }, WELCOME_HOLD_MS);
  };

  const startIntro = () => {
    clearTimers();
    clearPendingSwap();
    isExiting = false;
    isWelcoming = false;
    if (welcome) {
      welcome.classList.remove('is-active');
      welcome.hidden = true;
    }
    if (controls) controls.hidden = false;

    // Reveal overlay and lock background scroll BEFORE assigning src so browsers allocate decode cleanly
    lockBackgroundScroll();
    overlay.classList.remove('is-exiting');
    overlay.hidden = false;
    window.requestAnimationFrame(() => {
      overlay.classList.add('is-visible');
      skipBtn?.focus({ preventScroll: true });
    });

    // Always start muted for cross-browser autoplay compliance, no loop
    video.muted = true;
    video.defaultMuted = true;
    video.loop = false;
    syncMuteUi(true);

    if (progressFill) progressFill.style.transform = 'scaleX(0)';
    if (progressBar) progressBar.setAttribute('aria-valuenow', '0');

    const { width, height } = getViewportSize();
    const asset = selectVideoAsset(width, height, sourceOptions);
    activeBucket = asset.bucket;
    video.setAttribute('poster', asset.poster);

    const isSameSrc = video.getAttribute('src') === asset.src;
    if (!isSameSrc) {
      video.src = asset.src;
    } else if (video.readyState >= 1) {
      try {
        video.currentTime = 0;
      } catch {
        // ignore seek errors when resetting playback
      }
    }

    // If media fails to start playing in time, fall back cleanly to the homepage
    startTimer = window.setTimeout(() => {
      if (video.paused && video.readyState < 2 && !isExiting) {
        closeOverlay(false);
      }
    }, START_TIMEOUT_MS);

    // Defensive cap so users can never remain stuck if `ended` never fires
    maxTimer = window.setTimeout(() => {
      if (!overlay.hidden && !isExiting) {
        closeOverlay(false);
      }
    }, MAX_PLAY_TIMEOUT_MS);

    const triggerPlay = () => {
      if (isExiting || overlay.hidden) return;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (isExiting || overlay.hidden) {
              video.pause();
              return;
            }
            if (startTimer !== undefined) {
              window.clearTimeout(startTimer);
              startTimer = undefined;
            }
            if (!rafId && !isExiting) {
              rafId = window.requestAnimationFrame(updateProgress);
            }
          })
          .catch(() => {
            // Autoplay blocked or playback unsupported -> cleanly reveal homepage
            closeOverlay(false);
          });
      } else if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    if (!isSameSrc) {
      window.requestAnimationFrame(triggerPlay);
    } else {
      triggerPlay();
    }
  };

  const onMuteToggle = () => {
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    if (!nextMuted) {
      video.volume = 1;
      if (video.paused && !video.ended) {
        video.play().catch(() => {});
      }
    }
    syncMuteUi(nextMuted);
  };

  const onSkip = () => closeOverlay(false);
  const onWelcomeDismiss = () => closeOverlay(false);
  const onEnded = () => {
    if (progressFill) progressFill.style.transform = 'scaleX(1)';
    if (progressBar) progressBar.setAttribute('aria-valuenow', '100');
    showWelcomeReveal();
  };
  const onError = () => closeOverlay(false);
  const onPlaying = () => {
    if (startTimer !== undefined) {
      window.clearTimeout(startTimer);
      startTimer = undefined;
    }
    if (!rafId && !isExiting) {
      rafId = window.requestAnimationFrame(updateProgress);
    }
  };
  const onReplay = () => {
    restoreFocusToReplay = true;
    window.scrollTo({ top: 0, behavior: 'auto' });
    startIntro();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (overlay.hidden) return;
    if (event.key === 'Escape' && !isExiting) {
      closeOverlay(false);
      return;
    }
    const target = event.target as HTMLElement | null;
    const isButton = target?.tagName === 'BUTTON';
    if (SCROLL_KEYS.has(event.key) && !(event.key === ' ' && isButton)) {
      event.preventDefault();
    }
  };

  skipBtn?.addEventListener('click', onSkip);
  muteBtn?.addEventListener('click', onMuteToggle);
  welcome?.addEventListener('click', onWelcomeDismiss);
  welcomeDismissBtn?.addEventListener('click', onWelcomeDismiss);
  replayBtn?.addEventListener('click', onReplay);
  video.addEventListener('ended', onEnded);
  video.addEventListener('error', onError);
  video.addEventListener('playing', onPlaying);
  video.addEventListener('timeupdate', updateProgress);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('wheel', preventBackgroundScroll, { passive: false });
  overlay.addEventListener('touchmove', preventBackgroundScroll, { passive: false });
  window.addEventListener('resize', onResizeDebounced);
  window.addEventListener('orientationchange', onResizeDebounced);

  // Only load and autoplay the MP4 once per browser session
  if (!hasSeen()) {
    startIntro();
  }

  const cleanup = () => {
    clearTimers();
    clearPendingSwap();
    unlockBackgroundScroll();
    skipBtn?.removeEventListener('click', onSkip);
    muteBtn?.removeEventListener('click', onMuteToggle);
    welcome?.removeEventListener('click', onWelcomeDismiss);
    welcomeDismissBtn?.removeEventListener('click', onWelcomeDismiss);
    replayBtn?.removeEventListener('click', onReplay);
    video.removeEventListener('ended', onEnded);
    video.removeEventListener('error', onError);
    video.removeEventListener('playing', onPlaying);
    video.removeEventListener('timeupdate', updateProgress);
    document.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('wheel', preventBackgroundScroll);
    overlay.removeEventListener('touchmove', preventBackgroundScroll);
    window.removeEventListener('resize', onResizeDebounced);
    window.removeEventListener('orientationchange', onResizeDebounced);
  };

  window.addEventListener('pagehide', cleanup, { once: true });
}

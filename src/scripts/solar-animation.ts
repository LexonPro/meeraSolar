const SESSION_KEY = 'meera_solar_intro_video_seen';
const FALLBACK_DURATION_SEC = 10;
const FADE_OUT_MS = 560;
const START_TIMEOUT_MS = 4500;
const MAX_PLAY_TIMEOUT_MS = 13500;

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
  const replayBtn = document.querySelector<HTMLButtonElement>('[data-video-replay]');

  if (!overlay || !video) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    overlay.hidden = true;
    if (replayBtn) replayBtn.hidden = true;
    return;
  }

  let rafId = 0;
  let exitTimer: number | undefined;
  let startTimer: number | undefined;
  let maxTimer: number | undefined;
  let isExiting = false;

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

  const clearTimers = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (exitTimer !== undefined) {
      window.clearTimeout(exitTimer);
      exitTimer = undefined;
    }
    if (startTimer !== undefined) {
      window.clearTimeout(startTimer);
      startTimer = undefined;
    }
    if (maxTimer !== undefined) {
      window.clearTimeout(maxTimer);
      maxTimer = undefined;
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

    video.pause();

    if (immediate) {
      overlay.classList.remove('is-visible', 'is-exiting');
      overlay.hidden = true;
      video.currentTime = 0;
      isExiting = false;
      return;
    }

    overlay.classList.remove('is-visible');
    overlay.classList.add('is-exiting');

    exitTimer = window.setTimeout(() => {
      overlay.classList.remove('is-exiting');
      overlay.hidden = true;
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

  const pickVideoSrc = (): string => {
    const isMobile = window.matchMedia('(max-width: 767px)').matches;
    const mobileSrc = video.dataset.srcMobile || '/videos/solar-intro-mobile.mp4';
    const desktopSrc = video.dataset.srcDesktop || '/videos/solar-intro.mp4';
    return isMobile ? mobileSrc : desktopSrc;
  };

  const startIntro = () => {
    clearTimers();
    isExiting = false;

    // Reveal overlay BEFORE loading/playing so Chromium/Safari immediately allocate video decode
    overlay.classList.remove('is-exiting');
    overlay.hidden = false;
    window.requestAnimationFrame(() => {
      overlay.classList.add('is-visible');
    });

    // Always start muted for cross-browser autoplay compliance, no loop
    video.muted = true;
    video.defaultMuted = true;
    video.loop = false;
    syncMuteUi(true);

    if (progressFill) progressFill.style.transform = 'scaleX(0)';
    if (progressBar) progressBar.setAttribute('aria-valuenow', '0');

    const desiredSrc = pickVideoSrc();
    const isSameSrc = video.getAttribute('src') === desiredSrc;
    if (!isSameSrc) {
      video.src = desiredSrc;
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

    // Wait one tick when attaching a fresh src after overlay reveal so browsers decode reliably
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
      // Ensure playback continues after manual user gesture to unmute
      if (video.paused && !video.ended) {
        video.play().catch(() => {});
      }
    }
    syncMuteUi(nextMuted);
  };

  const onSkip = () => closeOverlay(false);
  const onEnded = () => {
    if (progressFill) progressFill.style.transform = 'scaleX(1)';
    if (progressBar) progressBar.setAttribute('aria-valuenow', '100');
    closeOverlay(false);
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
    window.scrollTo({ top: 0, behavior: 'auto' });
    startIntro();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !overlay.hidden && !isExiting) {
      closeOverlay(false);
    }
  };

  skipBtn?.addEventListener('click', onSkip);
  muteBtn?.addEventListener('click', onMuteToggle);
  replayBtn?.addEventListener('click', onReplay);
  video.addEventListener('ended', onEnded);
  video.addEventListener('error', onError);
  video.addEventListener('playing', onPlaying);
  video.addEventListener('timeupdate', updateProgress);
  document.addEventListener('keydown', onKeyDown);

  // Only load and autoplay the MP4 once per browser session
  if (!hasSeen()) {
    startIntro();
  }

  const cleanup = () => {
    clearTimers();
    skipBtn?.removeEventListener('click', onSkip);
    muteBtn?.removeEventListener('click', onMuteToggle);
    replayBtn?.removeEventListener('click', onReplay);
    video.removeEventListener('ended', onEnded);
    video.removeEventListener('error', onError);
    video.removeEventListener('playing', onPlaying);
    video.removeEventListener('timeupdate', updateProgress);
    document.removeEventListener('keydown', onKeyDown);
  };

  window.addEventListener('pagehide', cleanup, { once: true });
}

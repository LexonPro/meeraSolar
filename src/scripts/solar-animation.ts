import { gsap } from 'gsap';

const SESSION_KEY = 'meera_solar_intro_played';

function formatINR(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function initSolarIntro(): void {
  const root = document.querySelector<HTMLElement>('[data-solar-intro]');
  if (!root) return;

  const skipBtn = root.querySelector<HTMLButtonElement>('[data-anim="skip"]');
  const replayBtn = root.querySelector<HTMLButtonElement>('[data-anim="replay"]');
  const billAmountEl = root.querySelector<HTMLElement>('[data-anim="bill-amount"]');
  const billBarEl = root.querySelector<HTMLElement>('[data-anim="bill-bar"]');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alreadyPlayed = false;
  try {
    alreadyPlayed = window.sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    alreadyPlayed = false;
  }

  const showCompletedControls = () => {
    if (skipBtn) skipBtn.hidden = true;
    if (replayBtn) replayBtn.hidden = false;
  };

  const showPlayingControls = () => {
    if (skipBtn) skipBtn.hidden = false;
    if (replayBtn) replayBtn.hidden = true;
  };

  // Static final frame fallback for reduced-motion or repeat visits within same session
  if (reducedMotion) {
    if (billAmountEl) billAmountEl.textContent = formatINR(300);
    if (billBarEl) billBarEl.style.transform = 'scaleX(0.094)';
    if (skipBtn) skipBtn.hidden = true;
    if (replayBtn) replayBtn.hidden = true;
    return;
  }

  let ctx: gsap.Context | null = null;
  let master: gsap.core.Timeline | null = null;
  let fanTween: gsap.core.Tween | null = null;
  const billCounter = { value: 3200 };

  const applyFinalStaticFrame = () => {
    if (billAmountEl) billAmountEl.textContent = formatINR(300);
    if (billBarEl) billBarEl.style.transform = 'scaleX(0.094)';
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore storage errors in private browsing
    }
    showCompletedControls();
  };

  const buildAndPlay = (jumpToEnd: boolean) => {
    if (ctx) {
      ctx.revert();
      ctx = null;
    }

    ctx = gsap.context(() => {
      const skyDay = root.querySelectorAll('[data-anim="sky-day"]');
      const stars = root.querySelectorAll('[data-anim="stars"]');
      const suns = root.querySelectorAll('[data-anim="sun"]');
      const sunBeams = root.querySelectorAll('[data-anim="sun-beams"]');
      const houseShadows = root.querySelectorAll('[data-anim="house-shadow"]');
      const panelSheens = root.querySelectorAll('[data-anim="panel-sheen"]');
      const panelGlows = root.querySelectorAll('[data-anim="panel-glow"]');
      const energyLines = root.querySelectorAll('[data-anim="energy-line"]');
      const winGlows = root.querySelectorAll('[data-anim="win-glow"]');
      const inverterLeds = root.querySelectorAll('[data-anim="inverter-led"]');
      const fans = root.querySelectorAll('[data-anim="ceiling-fan"]');
      const billCard = root.querySelectorAll('[data-anim="bill-card"]');
      const ctaBlock = root.querySelectorAll('[data-anim="cta"]');

      billCounter.value = 3200;

      // Initial pre-dawn state (transforms & opacity only)
      gsap.set(skyDay, { opacity: 0 });
      gsap.set(stars, { opacity: 0.9 });
      gsap.set(suns, { y: 190, x: -75, opacity: 0.15, scale: 0.85, transformOrigin: 'center center' });
      gsap.set(sunBeams, { opacity: 0 });
      gsap.set(houseShadows, { x: 40, opacity: 0.18 });
      gsap.set(panelSheens, { x: -40, opacity: 0 });
      gsap.set(panelGlows, { opacity: 0 });
      gsap.set(energyLines, { opacity: 0, strokeDashoffset: 0 });
      gsap.set(winGlows, { opacity: 0 });
      gsap.set(inverterLeds, { opacity: 0.25 });
      gsap.set(billCard, { opacity: 0, y: 18 });
      gsap.set(ctaBlock, { opacity: 0, y: 16 });
      if (billBarEl) gsap.set(billBarEl, { scaleX: 1, transformOrigin: 'left center' });
      if (billAmountEl) billAmountEl.textContent = formatINR(3200);

      master = gsap.timeline({
        defaults: { ease: 'power2.out' },
        onComplete: () => {
          try {
            window.sessionStorage.setItem(SESSION_KEY, '1');
          } catch {
            // ignore
          }
          showCompletedControls();
        },
      });

      // Scene 1: Pre-dawn hold (0.0s -> 0.7s)
      // Scene 2: Sunrise arc & sky warming (0.7s -> 2.5s)
      master
        .to(stars, { opacity: 0, duration: 1.4 }, 0.7)
        .to(skyDay, { opacity: 1, duration: 2.0, ease: 'power1.inOut' }, 0.7)
        .to(
          suns,
          { x: 0, y: 0, opacity: 1, scale: 1, duration: 2.0, ease: 'power2.out' },
          0.7
        )
        .to(houseShadows, { x: 0, opacity: 0.42, duration: 1.8 }, 0.9)

        // Scene 3: Solar activation & reflection sweep across panels (2.4s -> 3.8s)
        .to(sunBeams, { opacity: 1, duration: 0.9 }, 2.3)
        .to(panelGlows, { opacity: 0.95, duration: 0.7 }, 2.5)
        .fromTo(
          panelSheens,
          { x: -30, opacity: 0 },
          { x: 430, opacity: 0.34, duration: 1.25, ease: 'power2.inOut' },
          2.55
        )
        .to(panelSheens, { opacity: 0, duration: 0.35 }, 3.55)

        // Scene 4: Energy lines travel, windows light up, ceiling fan starts (3.6s -> 5.3s)
        .to(energyLines, { opacity: 1, duration: 0.4 }, 3.6)
        .to(
          energyLines,
          { strokeDashoffset: -120, duration: 2.2, ease: 'none', repeat: 1 },
          3.6
        )
        .to(inverterLeds, { opacity: 1, duration: 0.3 }, 3.85)
        .to(winGlows, { opacity: 0.92, duration: 0.75, stagger: 0.12 }, 4.0)
        .add(() => {
          fanTween = gsap.to(fans, {
            rotation: 360,
            duration: 1.4,
            ease: 'none',
            repeat: -1,
            transformOrigin: 'center center',
          });
        }, 4.1)

        // Scene 5: Electricity bill illustration card ₹3,200 -> ₹300 (5.1s -> 6.8s)
        .to(billCard, { opacity: 1, y: 0, duration: 0.55 }, 5.0)
        .to(
          billCounter,
          {
            value: 300,
            duration: 1.45,
            ease: 'power2.inOut',
            onUpdate: () => {
              if (billAmountEl) billAmountEl.textContent = formatINR(billCounter.value);
            },
          },
          5.3
        )
        .to(
          billBarEl,
          { scaleX: 0.094, duration: 1.45, ease: 'power2.inOut' },
          5.3
        )

        // Scene 6: Main CTA reveal (~6.5s -> 7.9s)
        .to(ctaBlock, { opacity: 1, y: 0, duration: 0.75 }, 6.3);

      if (jumpToEnd) {
        master.progress(1, false);
        showCompletedControls();
      } else {
        showPlayingControls();
      }
    }, root);
  };

  try {
    buildAndPlay(alreadyPlayed);
  } catch {
    applyFinalStaticFrame();
  }

  const onSkip = () => {
    if (master) {
      master.progress(1, false);
    }
    applyFinalStaticFrame();
  };

  const onReplay = () => {
    try {
      buildAndPlay(false);
    } catch {
      applyFinalStaticFrame();
    }
  };

  skipBtn?.addEventListener('click', onSkip);
  replayBtn?.addEventListener('click', onReplay);

  const cleanup = () => {
    skipBtn?.removeEventListener('click', onSkip);
    replayBtn?.removeEventListener('click', onReplay);
    fanTween?.kill();
    ctx?.revert();
  };

  window.addEventListener('pagehide', cleanup, { once: true });
}

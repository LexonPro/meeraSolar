import { gsap } from 'gsap';

const SESSION_KEY = 'meera_solar_splash_seen';

function formatINR(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function initSolarSplash(): void {
  const splash = document.querySelector<HTMLElement>('[data-solar-splash]');
  const skipBtn = document.querySelector<HTMLButtonElement>('[data-splash="skip"]');
  const replayBtn = document.querySelector<HTMLButtonElement>('[data-splash="replay"]');
  if (!splash) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    splash.hidden = true;
    if (replayBtn) replayBtn.hidden = true;
    return;
  }

  let alreadySeen = false;
  try {
    alreadySeen = window.sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    alreadySeen = false;
  }

  let ctx: gsap.Context | null = null;
  let master: gsap.core.Timeline | null = null;
  let fanTween: gsap.core.Tween | null = null;
  let isDismissing = false;

  const markSeen = () => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore private browsing errors
    }
  };

  const dismissSplash = (instant = false) => {
    if (isDismissing) return;
    isDismissing = true;
    markSeen();
    master?.kill();
    master = null;
    fanTween?.kill();
    fanTween = null;
    gsap.killTweensOf(splash);

    if (instant) {
      ctx?.revert();
      ctx = null;
      splash.hidden = true;
      splash.style.opacity = '1';
      isDismissing = false;
      return;
    }

    gsap.to(splash, {
      opacity: 0,
      duration: 0.55,
      ease: 'power2.inOut',
      onComplete: () => {
        ctx?.revert();
        ctx = null;
        splash.hidden = true;
        splash.style.opacity = '1';
        isDismissing = false;
      },
    });
  };

  const playSplash = () => {
    gsap.killTweensOf(splash);
    master?.kill();
    master = null;
    if (ctx) {
      ctx.revert();
      ctx = null;
    }
    fanTween?.kill();
    fanTween = null;
    isDismissing = false;

    splash.style.opacity = '1';
    splash.hidden = false;

    ctx = gsap.context(() => {
      const s1 = splash.querySelector<HTMLElement>('[data-splash-scene="1"]');
      const s2 = splash.querySelector<HTMLElement>('[data-splash-scene="2"]');
      const s3 = splash.querySelector<HTMLElement>('[data-splash-scene="3"]');
      const s4 = splash.querySelector<HTMLElement>('[data-splash-scene="4"]');

      const img1 = splash.querySelector<HTMLElement>('[data-splash="img-1"]');
      const img2 = splash.querySelector<HTMLElement>('[data-splash="img-2"]');
      const img3 = splash.querySelector<HTMLElement>('[data-splash="img-3"]');
      const img4 = splash.querySelector<HTMLElement>('[data-splash="img-4"]');

      const sunriseGlow = splash.querySelector<HTMLElement>('[data-splash="sunrise-glow"]');
      const panelSheen = splash.querySelector<HTMLElement>('[data-splash="panel-sheen"]');
      const invLeds = splash.querySelectorAll<SVGElement>('[data-splash="inv-led"]');
      const conduitPulses = splash.querySelectorAll<SVGElement>('[data-splash="conduit-pulse"]');
      const meter = splash.querySelector<HTMLElement>('[data-splash="meter"]');
      const meterVal = splash.querySelector<HTMLElement>('[data-splash="meter-value"]');
      const meterBar = splash.querySelector<HTMLElement>('[data-splash="meter-bar"]');
      const homeDims = splash.querySelectorAll<SVGElement>('[data-splash="home-dim"]');
      const winLights = splash.querySelectorAll<SVGElement>('[data-splash="win-lights"]');
      const fanWraps = splash.querySelectorAll<SVGElement>('[data-splash="fan-wrap"]');
      const fanBlades = splash.querySelectorAll<SVGElement>('[data-splash="fan-blades"]');
      const progress = splash.querySelector<HTMLElement>('[data-splash="progress"]');

      if (!s1 || !s2 || !s3 || !s4) {
        dismissSplash(true);
        return;
      }

      const counter = { val: 3200 };

      // Initial clean pre-dawn state
      gsap.set(s1, { opacity: 1 });
      gsap.set(s2, { opacity: 0 });
      gsap.set(s3, { opacity: 0 });
      gsap.set(s4, { opacity: 0 });
      if (img1) gsap.set(img1, { scale: 1.09, yPercent: 1.2 });
      if (img2) gsap.set(img2, { scale: 1.13, xPercent: -1.8 });
      if (img3) gsap.set(img3, { scale: 1.06 });
      if (img4) gsap.set(img4, { scale: 1.08 });
      if (sunriseGlow) gsap.set(sunriseGlow, { opacity: 0 });
      if (panelSheen) gsap.set(panelSheen, { xPercent: -35, opacity: 0 });
      gsap.set(invLeds, { opacity: 0 });
      gsap.set(conduitPulses, { opacity: 0, strokeDashoffset: 0 });
      if (meter) gsap.set(meter, { opacity: 0, y: 16 });
      if (meterVal) meterVal.textContent = formatINR(3200);
      if (meterBar) gsap.set(meterBar, { scaleX: 1 });
      gsap.set(homeDims, { opacity: 0.42 });
      gsap.set(winLights, { opacity: 0 });
      gsap.set(fanWraps, { opacity: 0 });
      if (progress) gsap.set(progress, { scaleX: 0 });

      master = gsap.timeline({
        defaults: { ease: 'power2.out' },
        onComplete: () => dismissSplash(false),
      });

      // Continuous hairline progress (9.0s total before smooth fade into page)
      if (progress) {
        master.to(progress, { scaleX: 1, duration: 9.0, ease: 'none' }, 0);
      }

      // ---- 1. Pre-dawn house & sunrise glow (0.0s -> 2.3s) ----
      if (img1) master.to(img1, { scale: 1.0, yPercent: 0, duration: 2.5, ease: 'power1.out' }, 0);
      if (sunriseGlow) {
        master.to(sunriseGlow, { opacity: 1, duration: 1.85, ease: 'power1.inOut' }, 0.35);
      }

      // ---- 2. Rooftop solar panels generate power (1.9s -> 4.1s) ----
      master.to(s2, { opacity: 1, duration: 0.65, ease: 'power2.inOut' }, 1.9);
      if (img2) {
        master.to(img2, { scale: 1.01, xPercent: 1.2, duration: 2.4, ease: 'power1.out' }, 1.9);
      }
      if (panelSheen) {
        master
          .fromTo(
            panelSheen,
            { xPercent: -35, opacity: 0 },
            { xPercent: 320, opacity: 0.9, duration: 1.55, ease: 'power2.inOut' },
            2.25
          )
          .to(panelSheen, { opacity: 0, duration: 0.25 }, 3.6);
      }

      // ---- 3. Inverter pulses & meter electricity bill reduces ₹3,200 -> ₹300 (3.7s -> 6.3s) ----
      master.to(s3, { opacity: 1, duration: 0.65, ease: 'power2.inOut' }, 3.7);
      if (img3) master.to(img3, { scale: 1.0, duration: 2.5, ease: 'power1.out' }, 3.7);
      master
        .to(invLeds, { opacity: 0.95, duration: 0.35 }, 4.05)
        .to(conduitPulses, { opacity: 0.9, duration: 0.35 }, 4.1)
        .to(
          conduitPulses,
          { strokeDashoffset: -180, duration: 2.1, ease: 'none' },
          4.1
        );
      if (meter) {
        master.to(meter, { opacity: 1, y: 0, duration: 0.45 }, 4.05);
      }
      master.to(
        counter,
        {
          val: 300,
          duration: 1.65,
          ease: 'power2.inOut',
          onUpdate: () => {
            if (meterVal) meterVal.textContent = formatINR(counter.val);
          },
        },
        4.35
      );
      if (meterBar) {
        master.to(meterBar, { scaleX: 0.094, duration: 1.65, ease: 'power2.inOut' }, 4.35);
      }

      // ---- 4. Real house lights brighten & ceiling fan spins inside window (5.9s -> 9.0s) ----
      master.to(s4, { opacity: 1, duration: 0.75, ease: 'power2.inOut' }, 5.9);
      if (img4) master.to(img4, { scale: 1.0, duration: 3.1, ease: 'power2.out' }, 5.9);
      master
        .to(homeDims, { opacity: 0, duration: 1.4, ease: 'power1.inOut' }, 6.15)
        .to(winLights, { opacity: 0.92, duration: 0.9, ease: 'power2.out' }, 6.45)
        .to(fanWraps, { opacity: 1, duration: 0.55 }, 6.55)
        .add(() => {
          fanTween = gsap.to(fanBlades, {
            rotation: 360,
            duration: 0.95,
            ease: 'none',
            repeat: -1,
            svgOrigin: '0 0',
          });
        }, 6.55);
    }, splash);
  };

  // Play automatically once per session
  if (!alreadySeen) {
    try {
      playSplash();
    } catch {
      dismissSplash(true);
    }
  }

  const onSkip = () => dismissSplash(false);
  const onReplay = () => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    try {
      playSplash();
    } catch {
      dismissSplash(true);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !splash.hidden) {
      dismissSplash(false);
    }
  };

  skipBtn?.addEventListener('click', onSkip);
  replayBtn?.addEventListener('click', onReplay);
  document.addEventListener('keydown', onKeyDown);

  const cleanup = () => {
    skipBtn?.removeEventListener('click', onSkip);
    replayBtn?.removeEventListener('click', onReplay);
    document.removeEventListener('keydown', onKeyDown);
    fanTween?.kill();
    ctx?.revert();
  };

  window.addEventListener('pagehide', cleanup, { once: true });
}

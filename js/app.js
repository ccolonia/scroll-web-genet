/* ═══════════════════════════════════════════════════════════
   GENET S.A. — App.js
   Scroll-controlled premium animation engine
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  /* ── Config ─────────────────────────────────────────── */
  const CONFIG = {
    TOTAL_FRAMES: 121,
    IMAGE_SCALE: 0.85,
    FRAME_RATE: 24,
    FRAME_END_PROGRESS: 0.55,     // frames finish at 55% of scroll
    OVERLAY_START: 0.50,          // dark overlay activation start
    OVERLAY_END: 0.64,            // dark overlay activation end
    OVERLAY_OPACITY: 0.90,
    MARQUEE_SPEED: 0.15,          // px per scroll unit
    PRELOAD_BATCH: 18,
    PRELOAD_INITIAL: 10,
    HERO_EXIT_START: 0,           // hero exit progress
    HERO_EXIT_END: 0.08,          // hero fully gone
    CIRCLE_REVEAL_START: 0,
    CIRCLE_REVEAL_END: 0.08,
  };

  /* ── State ──────────────────────────────────────────── */
  const state = {
    frames: [],
    framesLoaded: 0,
    isReady: false,
    currentFrame: 0,
    renderFrame: 0,
  };

  /* ── DOM Refs ───────────────────────────────────────── */
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const loader = $('#loader');
  const loaderFill = $('#loader-fill');
  const loaderText = $('#loader-text');
  const canvas = $('#video-canvas');
  const ctx = canvas.getContext('2d');
  const scrollContainer = $('#scroll-container');
  const darkOverlay = $('#dark-overlay');
  const hero = $('#hero');
  const siteHeader = $('#site-header');
  const marqueeWrap = $('#marquee');
  const marqueeTrack = marqueeWrap ? marqueeWrap.querySelector('.marquee-track') : null;

  /* ── Lenis Smooth Scroll ────────────────────────────── */
  const lenis = new Lenis({
    duration: 1.4,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    orientation: 'vertical',
    gestureOrientation: 'vertical',
    smoothWheel: true,
    wheelMultiplier: 1,
    touchMultiplier: 2,
  });

  // Sync Lenis with ScrollTrigger
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  /* ── Canvas Sizing ──────────────────────────────────── */
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.scale(dpr, dpr);
  }

  window.addEventListener('resize', () => {
    resizeCanvas();
    ScrollTrigger.refresh();
  });

  resizeCanvas();

  /* ── Frame Preloading ───────────────────────────────── */
  function preloadFrames() {
    return new Promise((resolve) => {
      let batchIndex = 0;
      const total = CONFIG.TOTAL_FRAMES;
      const initialBatch = Math.min(CONFIG.PRELOAD_INITIAL, total);
      const restFrames = [];

      // Build all frame URLs
      for (let i = 1; i <= total; i++) {
        const url = `frames/frame_${String(i).padStart(4, '0')}.webp`;
        restFrames.push(url);
      }

      // Load initial batch
      const initialUrls = restFrames.slice(0, initialBatch);
      const remainingUrls = restFrames.slice(initialBatch);

      let loaded = 0;

      function onLoad() {
        loaded++;
        state.framesLoaded = loaded;
        const pct = Math.round((loaded / total) * 100);
        loaderFill.style.width = pct + '%';
        loaderText.textContent = pct + '%';

        if (loaded >= total) {
          state.isReady = true;
          resolve();
        }
      }

      function loadImg(url) {
        return new Promise((res) => {
          const img = new Image();
          img.onload = () => {
            state.frames.push(img);
            onLoad();
            res();
          };
          img.onerror = () => {
            state.frames.push(null);
            onLoad();
            res();
          };
          img.src = url;
        });
      }

      // Initial batch
      Promise.all(initialUrls.map(loadImg)).then(() => {
        // Load remaining in batches
        function loadBatch(startIdx) {
          const batch = remainingUrls.slice(startIdx, startIdx + CONFIG.PRELOAD_BATCH);
          if (batch.length === 0) return;
          Promise.all(batch.map(loadImg)).then(() => {
            loadBatch(startIdx + CONFIG.PRELOAD_BATCH);
          });
        }
        loadBatch(0);
      });
    });
  }

  /* ── Canvas Drawing ─────────────────────────────────── */
  function drawFrame(index) {
    const img = state.frames[index];
    if (!img) return;

    const cw = canvas.width / (Math.min(window.devicePixelRatio || 1, 2));
    const ch = canvas.height / (Math.min(window.devicePixelRatio || 1, 2));

    ctx.clearRect(0, 0, cw, ch);

    // Calculate cover-fit dimensions
    const scale = CONFIG.IMAGE_SCALE;
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const canAspect = cw / ch;

    let drawW, drawH, drawX, drawY;

    if (canAspect > imgAspect) {
      drawW = cw * scale;
      drawH = drawW / imgAspect;
    } else {
      drawH = ch * scale;
      drawW = drawH * imgAspect;
    }

    drawX = (cw - drawW) / 2;
    drawY = (ch - drawH) / 2;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  }

  /* ── Scroll → Frame Sync ────────────────────────────── */
  function getScrollProgress() {
    const rect = scrollContainer.getBoundingClientRect();
    const containerTop = -rect.top;
    const containerHeight = scrollContainer.offsetHeight - window.innerHeight;
    if (containerHeight <= 0) return 0;
    return Math.max(0, Math.min(1, containerTop / containerHeight));
  }

  function updateFrameFromScroll() {
    const progress = getScrollProgress();
    const frameProgress = Math.min(progress / CONFIG.FRAME_END_PROGRESS, 1);
    const frameIndex = Math.min(
      Math.floor(frameProgress * (CONFIG.TOTAL_FRAMES - 1)),
      CONFIG.TOTAL_FRAMES - 1
    );
    state.renderFrame = frameIndex;
  }

  // Render loop — separate from scroll events
  function renderLoop() {
    if (state.isReady && state.renderFrame !== state.currentFrame) {
      state.currentFrame = state.renderFrame;
      drawFrame(state.currentFrame);
    }
    requestAnimationFrame(renderLoop);
  }

  /* ── Hero → Canvas Transition ───────────────────────── */
  function setupHeroTransition() {
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: 'top bottom',
      end: 'top+=5% top',
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;

        // Hero fade out
        gsap.set(hero, { opacity: 1 - p });

        // Canvas circle reveal
        const radius = p * 150;
        gsap.set(canvas, {
          opacity: 1,
          clipPath: `circle(${radius}% at 50% 50%)`,
        });
      },
      onLeave: () => {
        gsap.set(hero, { opacity: 0, visibility: 'hidden' });
        gsap.set(canvas, { clipPath: 'circle(150% at 50% 50%)' });
      },
      onEnterBack: () => {
        gsap.set(hero, { opacity: 1, visibility: 'visible' });
      },
    });
  }

  /* ── Dark Overlay ───────────────────────────────────── */
  function setupOverlay() {
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: () => `${CONFIG.OVERLAY_START * 100}% center`,
      end: () => `${CONFIG.OVERLAY_END * 100}% center`,
      scrub: true,
      onUpdate: (self) => {
        darkOverlay.style.opacity = self.progress * CONFIG.OVERLAY_OPACITY;
      },
    });
  }

  /* ── Section Animations ─────────────────────────────── */
  function setupSectionAnimations() {
    const sections = $$('.content-section');

    sections.forEach((section) => {
      const enter = parseFloat(section.dataset.enter) || 0;
      const leave = parseFloat(section.dataset.leave) || 0.2;
      const animType = section.dataset.animation || 'fade-up';

      const startPct = enter * 100;
      const endPct = leave * 100;

      // Calculate entrance duration (40% of the section's visible range)
      const duration = Math.max((endPct - startPct) * 0.4, 2);

      const animProps = getAnimationProps(animType);

      ScrollTrigger.create({
        trigger: scrollContainer,
        start: () => `${startPct}% center`,
        end: () => `${startPct + duration}% center`,
        scrub: true,
        onUpdate: (self) => {
          const p = self.progress;
          applyAnimation(section, animType, animProps, p);
        },
      });

      // Exit animation
      ScrollTrigger.create({
        trigger: scrollContainer,
        start: () => `${endPct - duration * 0.5}% center`,
        end: () => `${endPct}% center`,
        scrub: true,
        onUpdate: (self) => {
          const p = self.progress;
          applyAnimation(section, animType, animProps, 1 - p, true);
        },
      });
    });
  }

  function getAnimationProps(type) {
    switch (type) {
      case 'fade-up':
        return { y: 50, opacity: 0 };
      case 'slide-left':
        return { x: -80, opacity: 0 };
      case 'slide-right':
        return { x: 80, opacity: 0 };
      case 'scale-up':
        return { scale: 0.85, opacity: 0 };
      case 'rotate-in':
        return { y: 40, rotation: 3, opacity: 0 };
      case 'stagger-up':
        return { y: 60, opacity: 0 };
      case 'clip-reveal':
        return { clipReveal: true };
      default:
        return { y: 50, opacity: 0 };
    }
  }

  function applyAnimation(section, type, props, progress, isExit) {
    const tag = section.querySelector('.section__tag');
    const title = section.querySelector('.section__title');
    const text = section.querySelector('.section__text');

    if (type === 'stagger-up') {
      // Stagger: tag → title → text
      if (tag) {
        const p = Math.max(0, Math.min(1, (progress - 0) * 3));
        gsap.set(tag, { y: props.y * (1 - p), opacity: p });
      }
      if (title) {
        const p = Math.max(0, Math.min(1, (progress - 0.2) * 2.5));
        gsap.set(title, { y: props.y * (1 - p), opacity: p });
      }
      if (text) {
        const p = Math.max(0, Math.min(1, (progress - 0.4) * 2.5));
        gsap.set(text, { y: props.y * (1 - p), opacity: p * 0.6 });
      }
      return;
    }

    if (type === 'clip-reveal') {
      if (title) {
        const clipSize = Math.round(progress * 100);
        gsap.set(title, {
          clipPath: `inset(0 ${100 - clipSize}% 0 0)`,
          opacity: progress,
        });
      }
      if (tag) {
        const p = Math.max(0, Math.min(1, progress * 2));
        gsap.set(tag, { opacity: p });
      }
      if (text) {
        const p = Math.max(0, Math.min(1, (progress - 0.3) * 2));
        gsap.set(text, { opacity: p * 0.6 });
      }
      return;
    }

    // Standard animations with stagger
    const stagger = 0.15;
    const targets = [tag, title, text];
    targets.forEach((el, i) => {
      if (!el) return;
      const delay = i * stagger;
      const p = Math.max(0, Math.min(1, (progress - delay) / (1 - delay)));

      const transforms = {};
      if (props.y !== undefined) transforms.y = props.y * (1 - p);
      if (props.x !== undefined) transforms.x = props.x * (1 - p);
      if (props.scale !== undefined) transforms.scale = props.scale + (1 - props.scale) * p;
      if (props.rotation !== undefined) transforms.rotation = props.rotation * (1 - p);

      const finalOpacity = el === text ? p * 0.6 : p;
      transforms.opacity = finalOpacity;

      gsap.set(el, transforms);
    });
  }

  /* ── Animated Counters ──────────────────────────────── */
  function setupCounters() {
    const counters = $$('.stat-number');

    counters.forEach((counter) => {
      const target = parseFloat(counter.dataset.target) || 0;
      const suffix = counter.dataset.suffix || '';
      const hasDecimal = String(target).includes('.');

      ScrollTrigger.create({
        trigger: scrollContainer,
        start: () => `${CONFIG.OVERLAY_START * 100 + 2}% center`,
        end: () => `${CONFIG.OVERLAY_END * 100 - 5}% center`,
        scrub: true,
        onUpdate: (self) => {
          const p = self.progress;
          const current = hasDecimal
            ? (target * p).toFixed(1)
            : Math.round(target * p);
          counter.textContent = current + suffix;
        },
      });
    });

    // Stat items fade in with stagger
    const statItems = $$('.stat-item');
    statItems.forEach((item, i) => {
      ScrollTrigger.create({
        trigger: scrollContainer,
        start: () => `${CONFIG.OVERLAY_START * 100 + 2}% center`,
        end: () => `${CONFIG.OVERLAY_START * 100 + 8}% center`,
        scrub: true,
        onUpdate: (self) => {
          const stagger = 0.12;
          const p = Math.max(0, Math.min(1, (self.progress - i * stagger) / (1 - i * stagger)));
          gsap.set(item, { y: 40 * (1 - p), opacity: p });
        },
      });
    });
  }

  /* ── Marquee ────────────────────────────────────────── */
  function setupMarquee() {
    if (!marqueeTrack) return;

    ScrollTrigger.create({
      trigger: marqueeWrap,
      start: 'top bottom',
      end: 'bottom top',
      scrub: true,
      onUpdate: (self) => {
        const totalScroll = self.end - self.start;
        const distance = self.scroll() - self.start;
        const translateX = -distance * CONFIG.MARQUEE_SPEED;
        marqueeTrack.style.transform = `translateX(${translateX}px)`;
      },
    });
  }

  /* ── CTA Section ────────────────────────────────────── */
  function setupCTA() {
    const ctaSection = $('.cta-section');
    if (!ctaSection) return;

    const ctaTag = ctaSection.querySelector('.cta__tag');
    const ctaTitle = ctaSection.querySelector('.cta__title');
    const ctaText = ctaSection.querySelector('.cta__text');
    const ctaButton = ctaSection.querySelector('.cta__button');

    ScrollTrigger.create({
      trigger: ctaSection,
      start: 'top 80%',
      end: 'top 30%',
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;

        if (ctaTag) gsap.set(ctaTag, { y: 30 * (1 - p), opacity: p });
        if (ctaTitle) gsap.set(ctaTitle, { y: 50 * (1 - p), opacity: p });
        if (ctaText) {
          const pt = Math.max(0, Math.min(1, (p - 0.2) * 1.5));
          gsap.set(ctaText, { y: 30 * (1 - pt), opacity: pt * 0.55 });
        }
        if (ctaButton) {
          const pb = Math.max(0, Math.min(1, (p - 0.4) * 1.8));
          gsap.set(ctaButton, { y: 20 * (1 - pb), opacity: pb });
        }
      },
    });

    // Persist the CTA once visible
    if (ctaSection.dataset.persist === 'true') {
      ScrollTrigger.create({
        trigger: ctaSection,
        start: 'top center',
        onEnter: () => {
          ctaSection.classList.add('is-persistent');
        },
      });
    }
  }

  /* ── Hero Entrance Animation ────────────────────────── */
  function animateHero() {
    const tl = gsap.timeline({ delay: 0.2 });

    tl.to('.hero__tag', {
      opacity: 1,
      y: 0,
      duration: 0.8,
      ease: 'power3.out',
    })
    .to('.hero__line--1', {
      opacity: 1,
      y: 0,
      duration: 1,
      ease: 'power3.out',
    }, '-=0.5')
    .to('.hero__line--2', {
      opacity: 1,
      y: 0,
      duration: 1,
      ease: 'power3.out',
    }, '-=0.7')
    .to('.hero__line--3', {
      opacity: 1,
      y: 0,
      duration: 1,
      ease: 'power3.out',
    }, '-=0.7')
    .to('.hero__subtitle', {
      opacity: 0.5,
      y: 0,
      duration: 0.8,
      ease: 'power3.out',
    }, '-=0.5')
    .to('.hero__scroll-hint', {
      opacity: 1,
      duration: 0.6,
      ease: 'power2.out',
    }, '-=0.3');
  }

  /* ── Scroll → Frame binding (efficient) ─────────────── */
  ScrollTrigger.create({
    trigger: scrollContainer,
    start: 'top bottom',
    end: 'bottom top',
    onUpdate: () => {
      updateFrameFromScroll();
    },
  });

  /* ── Init ───────────────────────────────────────────── */
  async function init() {
    // Start render loop immediately
    renderLoop();

    // Preload all frames
    await preloadFrames();

    // Small delay for visual smoothness
    await new Promise((r) => setTimeout(r, 400));

    // Hide loader
    loader.classList.add('is-hidden');

    // Show header
    siteHeader.classList.remove('is-hidden');

    // Animate hero
    animateHero();

    // Setup all scroll-driven systems
    setupHeroTransition();
    setupOverlay();
    setupSectionAnimations();
    setupCounters();
    setupMarquee();
    setupCTA();

    // Draw first frame
    if (state.frames[0]) {
      drawFrame(0);
    }

    // Refresh ScrollTrigger after everything is set
    ScrollTrigger.refresh();
  }

  // Hide header initially
  siteHeader.classList.add('is-hidden');

  // Start
  init();

})();

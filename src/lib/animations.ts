'use client';

import {
  animate,
  createScope,
  spring,
  stagger,
  waapi,
  type JSAnimation,
  type WAAPIAnimation,
} from 'animejs';

export type AnyAnim = JSAnimation | WAAPIAnimation | null;

export const SPRINGS = {
  snappy: () => spring({ bounce: 0.16, duration: 320 }),
  tactile: () => spring({ bounce: 0.42, duration: 420 }),
  gentle: () => spring({ bounce: 0.1, duration: 280 }),
  soft: () => spring({ bounce: 0.21, duration: 260 }),
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(max-width: 719px)').matches;
}

export function triggerHaptic(pattern: number | number[] = 8): void {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function' &&
    !prefersReducedMotion()
  ) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported or blocked vibration
    }
  }
}

function resetStyles(elements: ArrayLike<Element> | Element | null) {
  if (!elements) return;
  const list = elements instanceof Element ? [elements] : Array.from(elements);
  for (const el of list) {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      el.style.opacity = '';
      el.style.transform = '';
      el.style.translate = '';
      el.style.scale = '';
      el.style.rotate = '';
    }
  }
}

export function cancelAnim(anim: AnyAnim): void {
  if (!anim) return;
  try {
    anim.cancel();
  } catch {
    // ignore already cancelled
  }
}

/* ==================== PHASE 1: GPU WAAPI + SVG DRAW + EXITS ==================== */

export function animateStatsEntrance(container: HTMLElement | null): () => void {
  if (!container || prefersReducedMotion()) return () => {};
  const scope = createScope({
    root: container,
    mediaQueries: {
      isMobile: '(max-width: 719px)',
      reduceMotion: '(prefers-reduced-motion: reduce)',
    },
  }).add((ctx) => {
    if (!ctx || ctx.matches.reduceMotion) return;
    const cards = container.querySelectorAll<HTMLElement>('.stat');
    if (!cards.length) return;
    const mobile = ctx.matches.isMobile;
    waapi.animate(cards, {
      translate: [mobile ? '0 8px' : '0 12px', '0 0'],
      opacity: [0, 1],
      delay: stagger(mobile ? 35 : 55),
      duration: mobile ? 240 : 320,
      ease: 'outCubic',
    });
  });
  return () => scope.revert();
}

export function animateGridEntrance(gridEl: HTMLElement | null): () => void {
  if (!gridEl) return () => {};
  const allCards = Array.from(gridEl.querySelectorAll<HTMLElement>('article'));
  if (!allCards.length) return () => {};

  if (prefersReducedMotion()) {
    for (const c of allCards) c.dataset.revealed = '1';
    resetStyles(allCards);
    return () => {};
  }

  const mobile = isMobileViewport();
  const batchSize = mobile ? 10 : 16;
  const batch = allCards.slice(0, batchSize);
  for (const c of batch) c.dataset.revealed = '1';

  const anim = waapi.animate(batch, {
    translate: [mobile ? '0 10px' : '0 14px', '0 0'],
    opacity: [0, 1],
    delay: stagger(mobile ? 40 : 50),
    duration: mobile ? 230 : 280,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(batch);
    },
  });

  return () => {
    cancelAnim(anim);
    resetStyles(batch);
  };
}

/**
 * Slides the new photo in once it can be drawn. Without the wait the motion ran
 * on the old picture and the new one popped in halfway, which read as a jump.
 */
export function animatePhotoSwap(
  imgEl: HTMLElement | null,
  direction: 1 | -1
): { cancel: () => void } | null {
  if (!imgEl || prefersReducedMotion()) return null;
  let anim: AnyAnim = null;
  let cancelled = false;
  const img = imgEl as HTMLImageElement;
  const ready: Promise<unknown> =
    typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
  ready.then(() => {
    if (cancelled) return;
    anim = waapi.animate(imgEl, {
      translate: [`${direction * 12}px 0`, '0 0'],
      opacity: [0.75, 1],
      ease: SPRINGS.gentle(),
      onComplete: () => {
        resetStyles(imgEl);
      },
    });
  });
  return {
    cancel() {
      cancelled = true;
      anim?.cancel();
    },
  };
}

/** Starts downloading photos the person is about to see, so the swap has them ready. */
export function preloadPhotos(urls: Array<string | undefined>) {
  if (typeof window === 'undefined') return;
  for (const url of urls) {
    if (!url || PRELOADED.has(url)) continue;
    PRELOADED.add(url);
    const im = new Image();
    im.referrerPolicy = 'no-referrer';
    im.decoding = 'async';
    im.src = url;
  }
}
const PRELOADED = new Set<string>();

export function animatePhotoSnapBack(
  imgEl: HTMLElement | null,
  fromX: number
): AnyAnim {
  if (!imgEl) return null;
  if (prefersReducedMotion() || Math.abs(fromX) < 1) {
    imgEl.style.transform = '';
    imgEl.style.translate = '';
    return null;
  }
  imgEl.style.transform = '';
  return waapi.animate(imgEl, {
    translate: [`${fromX}px 0`, '0 0'],
    ease: SPRINGS.snappy(),
    onComplete: () => {
      resetStyles(imgEl);
    },
  });
}

export function animateDrawerEnter(dialogEl: HTMLElement | null): AnyAnim {
  if (!dialogEl || prefersReducedMotion()) return null;
  resetStyles(dialogEl);
  return waapi.animate(dialogEl, {
    translate: ['100% 0', '0% 0'],
    ease: SPRINGS.snappy(),
    onComplete: () => {
      resetStyles(dialogEl);
    },
  });
}

export function animateDrawerExit(dialogEl: HTMLElement | null): Promise<void> {
  if (!dialogEl || prefersReducedMotion()) {
    resetStyles(dialogEl);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resetStyles(dialogEl);
      resolve();
    };
    const timer = setTimeout(done, 220);
    waapi.animate(dialogEl, {
      translate: ['0% 0', '100% 0'],
      opacity: [1, 0.85],
      duration: 170,
      ease: 'inCubic',
      onComplete: () => {
        clearTimeout(timer);
        done();
      },
    });
  });
}

export function animateSheetEnter(dialogEl: HTMLElement | null): AnyAnim {
  if (!dialogEl || prefersReducedMotion()) return null;
  resetStyles(dialogEl);
  return waapi.animate(dialogEl, {
    translate: ['0 100%', '0 0%'],
    ease: SPRINGS.snappy(),
    onComplete: () => {
      resetStyles(dialogEl);
    },
  });
}

export function animateSheetExit(dialogEl: HTMLElement | null): Promise<void> {
  if (!dialogEl || prefersReducedMotion()) {
    resetStyles(dialogEl);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resetStyles(dialogEl);
      resolve();
    };
    const timer = setTimeout(done, 220);
    waapi.animate(dialogEl, {
      translate: [dialogEl.style.transform ? '0 0' : '0 0%', '0 100%'],
      opacity: [1, 0.7],
      duration: 170,
      ease: 'inCubic',
      onComplete: () => {
        clearTimeout(timer);
        done();
      },
    });
  });
}

export function animateDetailContentSwap(
  detailEl: HTMLElement | null,
  startDelay = 0,
  skip: Element | null = null
): () => void {
  if (!detailEl || prefersReducedMotion()) return () => {};
  const children = (Array.from(detailEl.children).slice(0, 8) as HTMLElement[]).filter(
    (el) => !skip || !el.contains(skip)
  );
  if (!children.length) return () => {};
  const anim = waapi.animate(children, {
    translate: ['0 8px', '0 0'],
    opacity: [0, 1],
    delay: stagger(40, { start: startDelay }),
    duration: 220,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(children);
    },
  });
  return () => {
    cancelAnim(anim);
    resetStyles(children);
  };
}

export function animateTrayEnter(trayEl: HTMLElement | null): AnyAnim {
  if (!trayEl || prefersReducedMotion()) return null;
  return waapi.animate(trayEl, {
    translate: ['0 16px', '0 0'],
    opacity: [0, 1],
    duration: 220,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(trayEl);
    },
  });
}

export function animateTrayItemPop(el: HTMLElement | null): AnyAnim {
  if (!el || prefersReducedMotion()) return null;
  return waapi.animate(el, {
    scale: [0.95, 1],
    opacity: [0, 1],
    duration: 200,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(el);
    },
  });
}

export function animateModalPop(dialogEl: HTMLElement | null): AnyAnim {
  if (!dialogEl || prefersReducedMotion()) return null;
  resetStyles(dialogEl);
  return waapi.animate(dialogEl, {
    scale: [0.95, 1],
    opacity: [0, 1],
    duration: 200,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(dialogEl);
    },
  });
}

export function animateModalExit(dialogEl: HTMLElement | null): Promise<void> {
  if (!dialogEl || prefersReducedMotion()) {
    resetStyles(dialogEl);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resetStyles(dialogEl);
      resolve();
    };
    const timer = setTimeout(done, 210);
    waapi.animate(dialogEl, {
      scale: [1, 0.96],
      opacity: [1, 0],
      duration: 160,
      ease: 'inCubic',
      onComplete: () => {
        clearTimeout(timer);
        done();
      },
    });
  });
}

export function animateToastEnter(toastEl: HTMLElement | null): AnyAnim {
  if (!toastEl || prefersReducedMotion()) return null;
  return waapi.animate(toastEl, {
    translate: ['0 16px', '0 0'],
    opacity: [0, 1],
    ease: SPRINGS.snappy(),
    onComplete: () => {
      resetStyles(toastEl);
    },
  });
}

export function animateToastExit(toastEl: HTMLElement | null): Promise<void> {
  if (!toastEl || prefersReducedMotion()) {
    resetStyles(toastEl);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resetStyles(toastEl);
      resolve();
    };
    const timer = setTimeout(done, 200);
    waapi.animate(toastEl, {
      translate: ['0 0', '0 14px'],
      opacity: [1, 0],
      duration: 160,
      ease: 'inCubic',
      onComplete: () => {
        clearTimeout(timer);
        done();
      },
    });
  });
}

export function animateToastProgress(
  barEl: HTMLElement | null,
  durationMs: number
): AnyAnim {
  if (!barEl || prefersReducedMotion()) return null;
  return waapi.animate(barEl, {
    scale: ['1 1', '0 1'],
    duration: durationMs,
    ease: 'linear',
  });
}

/* ==================== PHASE 2: MOBILE DRAG-TO-DISMISS ==================== */

export function attachSheetDragToDismiss(
  dialogEl: HTMLElement | null,
  handleEl: HTMLElement | null,
  onDismiss: () => void
): () => void {
  if (!dialogEl || !handleEl) return () => {};
  let startY = 0;
  let lastY = 0;
  let lastTime = 0;
  let velocity = 0;
  let dragging = false;

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    if (e.target !== handleEl && !handleEl.contains(e.target as Node)) {
      return;
    }
    startY = e.touches[0].clientY;
    lastY = startY;
    lastTime = performance.now();
    velocity = 0;
    dragging = true;
    dialogEl.style.transition = 'none';
  };

  const onTouchMove = (e: TouchEvent) => {
    if (!dragging || e.touches.length !== 1) return;
    const y = e.touches[0].clientY;
    const dy = Math.max(0, y - startY);
    const now = performance.now();
    const dt = now - lastTime;
    if (dt > 0) velocity = (y - lastY) / dt;
    lastY = y;
    lastTime = now;
    if (dy > 0) {
      e.preventDefault();
      dialogEl.style.transform = `translateY(${dy}px)`;
      dialogEl.style.opacity = String(Math.max(0.55, 1 - dy / 480));
    }
  };

  const onTouchEnd = () => {
    if (!dragging) return;
    dragging = false;
    dialogEl.style.transition = '';
    const dy = Math.max(0, lastY - startY);
    const threshold = Math.min(120, dialogEl.clientHeight * 0.28);
    if (dy > threshold || (dy > 45 && velocity > 0.55)) {
      triggerHaptic(8);
      onDismiss();
    } else if (dy > 2) {
      const fromY = dy;
      dialogEl.style.transform = '';
      dialogEl.style.opacity = '';
      if (!prefersReducedMotion()) {
        waapi.animate(dialogEl, {
          translate: [`0 ${fromY}px`, '0 0'],
          opacity: [Math.max(0.55, 1 - fromY / 480), 1],
          ease: SPRINGS.snappy(),
          onComplete: () => resetStyles(dialogEl),
        });
      }
    } else {
      resetStyles(dialogEl);
    }
  };

  handleEl.addEventListener('touchstart', onTouchStart, { passive: true });
  handleEl.addEventListener('touchmove', onTouchMove, { passive: false });
  handleEl.addEventListener('touchend', onTouchEnd, { passive: true });
  handleEl.addEventListener('touchcancel', onTouchEnd, { passive: true });

  return () => {
    handleEl.removeEventListener('touchstart', onTouchStart);
    handleEl.removeEventListener('touchmove', onTouchMove);
    handleEl.removeEventListener('touchend', onTouchEnd);
    handleEl.removeEventListener('touchcancel', onTouchEnd);
  };
}

export function attachDrawerSwipeDismiss(
  dialogEl: HTMLElement | null,
  headerEl: HTMLElement | null,
  onDismiss: () => void
): () => void {
  if (!dialogEl || !headerEl) return () => {};
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTime = 0;
  let velocity = 0;
  let lockedHorizontal = false;
  let tracking = false;

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    if ((e.target as HTMLElement).closest('button')) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    lastX = startX;
    lastTime = performance.now();
    velocity = 0;
    lockedHorizontal = false;
    tracking = true;
  };

  const onTouchMove = (e: TouchEvent) => {
    if (!tracking || e.touches.length !== 1) return;
    const x = e.touches[0].clientX;
    const y = e.touches[0].clientY;
    const dx = x - startX;
    const dy = y - startY;
    if (!lockedHorizontal) {
      if (Math.abs(dx) > 10 && dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        lockedHorizontal = true;
      } else if (Math.abs(dy) > 10) {
        tracking = false;
        return;
      }
    }
    if (lockedHorizontal && dx > 0) {
      e.preventDefault();
      const now = performance.now();
      const dt = now - lastTime;
      if (dt > 0) velocity = (x - lastX) / dt;
      lastX = x;
      lastTime = now;
      dialogEl.style.transform = `translateX(${dx}px)`;
      dialogEl.style.opacity = String(Math.max(0.65, 1 - dx / 600));
    }
  };

  const onTouchEnd = () => {
    if (!tracking) return;
    tracking = false;
    if (!lockedHorizontal) return;
    const dx = Math.max(0, lastX - startX);
    if (dx > Math.min(130, dialogEl.clientWidth * 0.3) || (dx > 50 && velocity > 0.5)) {
      triggerHaptic(8);
      onDismiss();
    } else if (dx > 2) {
      dialogEl.style.transform = '';
      dialogEl.style.opacity = '';
      if (!prefersReducedMotion()) {
        waapi.animate(dialogEl, {
          translate: [`${dx}px 0`, '0 0'],
          opacity: [Math.max(0.65, 1 - dx / 600), 1],
          ease: SPRINGS.snappy(),
          onComplete: () => resetStyles(dialogEl),
        });
      }
    } else {
      resetStyles(dialogEl);
    }
  };

  headerEl.addEventListener('touchstart', onTouchStart, { passive: true });
  headerEl.addEventListener('touchmove', onTouchMove, { passive: false });
  headerEl.addEventListener('touchend', onTouchEnd, { passive: true });
  headerEl.addEventListener('touchcancel', onTouchEnd, { passive: true });

  return () => {
    headerEl.removeEventListener('touchstart', onTouchStart);
    headerEl.removeEventListener('touchmove', onTouchMove);
    headerEl.removeEventListener('touchend', onTouchEnd);
    headerEl.removeEventListener('touchcancel', onTouchEnd);
  };
}

/* ==================== PHASE 3: CHOREOGRAPHED MICRO-INTERACTIONS ==================== */

/**
 * Heart feedback. Only the heart may bounce, and only a little: it is the one
 * happy moment in the app. A shared favourite gets a double beat and one ring
 * in the heart's own colour; no confetti, glow or shine.
 */
export function animateHeartBurst(
  btnEl: HTMLElement | null,
  isNowFav: boolean,
  isNowMatch = false
): void {
  if (!btnEl) return;
  triggerHaptic(isNowMatch ? [10, 45, 18] : 8);
  if (prefersReducedMotion()) return;

  const clear = () => {
    btnEl.style.transform = '';
    btnEl.style.scale = '';
  };

  if (!isNowFav) {
    waapi.animate(btnEl, {
      scale: [0.9, 1],
      duration: 150,
      ease: 'outCubic',
      onComplete: clear,
    });
    return;
  }

  waapi.animate(btnEl, {
    scale: isNowMatch ? [1, 1.18, 0.96, 1.12, 1] : [1, 1.18, 1],
    duration: isNowMatch ? 440 : 260,
    ease: isNowMatch ? 'inOutQuad' : SPRINGS.soft(),
    onComplete: clear,
  });

  const ring = btnEl.querySelector<HTMLElement>('.heart-ring');
  if (ring) {
    ring.classList.toggle('is-match', isNowMatch);
    waapi.animate(ring, {
      scale: [0.6, 1.85],
      opacity: [0.85, 0],
      duration: 440,
      ease: 'outQuart',
      onComplete: () => {
        ring.style.opacity = '';
        ring.style.transform = '';
        ring.style.scale = '';
      },
    });
  }
}

/** The «Ambos» flag arrives quietly when both of them mark the same house. */
export function animateMatchCelebration(cardEl: HTMLElement | null): void {
  if (!cardEl || prefersReducedMotion()) return;
  const flag = cardEl.querySelector<HTMLElement>('.match-flag');
  if (!flag) return;
  waapi.animate(flag, {
    scale: [0.9, 1],
    opacity: [0, 1],
    duration: 200,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(flag);
    },
  });
}

export function animateThemeIcon(btnEl: HTMLElement | null): AnyAnim {
  if (!btnEl || prefersReducedMotion()) return null;
  triggerHaptic(6);
  const icon = btnEl.querySelector('svg') || btnEl;
  return waapi.animate(icon, {
    rotate: ['-48deg', '0deg'],
    scale: [0.9, 1],
    ease: SPRINGS.gentle(),
    onComplete: () => {
      resetStyles(icon);
    },
  });
}

export function animateCopySuccess(btnEl: HTMLElement | null): AnyAnim {
  triggerHaptic(8);
  if (!btnEl || prefersReducedMotion()) return null;
  return waapi.animate(btnEl, {
    scale: [1, 1.1, 1],
    duration: 220,
    ease: 'inOutQuad',
    onComplete: () => {
      resetStyles(btnEl);
    },
  });
}

export function animateSlidingIndicator(
  containerEl: HTMLElement | null,
  indicatorEl: HTMLElement | null,
  activeSelector: string,
  instant = false
): void {
  if (!containerEl || !indicatorEl) return;
  const active = containerEl.querySelector<HTMLElement>(activeSelector);
  if (!active || active.offsetWidth === 0) {
    indicatorEl.style.opacity = '0';
    return;
  }
  const left = active.offsetLeft;
  const width = active.offsetWidth;
  indicatorEl.style.opacity = '1';

  if (instant || prefersReducedMotion()) {
    indicatorEl.style.width = `${width}px`;
    indicatorEl.style.transform = `translateX(${left}px)`;
    return;
  }

  animate(indicatorEl, {
    x: left,
    width,
    ease: SPRINGS.snappy(),
  });
}

export function attachScrollProgress(barEl: HTMLElement | null): () => void {
  if (!barEl || typeof window === 'undefined') return () => {};
  let rafId = 0;

  const update = () => {
    rafId = 0;
    const maxScroll =
      document.documentElement.scrollHeight - window.innerHeight;
    const progress =
      maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0;
    barEl.style.transform = `scaleX(${progress.toFixed(4)})`;
  };

  const onScrollEvent = () => {
    if (!rafId) rafId = requestAnimationFrame(update);
  };

  update();
  window.addEventListener('scroll', onScrollEvent, { passive: true });
  window.addEventListener('resize', onScrollEvent, { passive: true });

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('scroll', onScrollEvent);
    window.removeEventListener('resize', onScrollEvent);
  };
}

/* ==================== FASE 2: CONTINUIDAD (FLIP) ==================== */

/**
 * Keeps a list in place while it changes. `record()` notes where each item is
 * before React commits; `play()` runs after the commit and moves every item
 * from its old place to its new one, fades out the ones that left and fades in
 * the new ones. Only items near the screen move, only `translate` and
 * `opacity` are animated, and it switches itself off for the visit if the
 * measuring gets slow on the device.
 */
export interface FlipPlayOptions {
  /** Move duration in ms for items that stay. */
  duration?: number;
  /** Fade-out duration in ms for items that left. */
  exitDuration?: number;
  /** Mark the items that just appeared with a short tint. */
  highlightEntering?: boolean;
  /** Items that left were already faded out by the caller. */
  skipExit?: boolean;
}

export interface Flip {
  record(): void;
  play(options?: FlipPlayOptions): void;
  cancel(): void;
}

interface FlipSnap {
  el: HTMLElement;
  rect: DOMRect;
}

const FLIP_MARGIN = 120;
const FLIP_BUDGET_MS = 14;
let flipSlowStrikes = 0;

function nearViewport(rect: DOMRect): boolean {
  if (rect.width === 0 && rect.height === 0) return false;
  const h = typeof window === 'undefined' ? 0 : window.innerHeight;
  return rect.bottom > -FLIP_MARGIN && rect.top < h + FLIP_MARGIN;
}

/** True once the device has been too slow twice; motion then stays off for the visit. */
export function flipDisabled(): boolean {
  return flipSlowStrikes >= 2;
}

function noteFlipCost(start: number) {
  if (typeof performance === 'undefined') return;
  if (performance.now() - start > FLIP_BUDGET_MS) flipSlowStrikes++;
}

export function createFlip(
  getRoot: () => HTMLElement | null,
  selector: string,
  keyAttr: string,
  options: { maxItems?: number; ghostHost?: () => HTMLElement | null } = {}
): Flip {
  const maxItems = options.maxItems ?? 30;
  let snap: Map<string, FlipSnap> | null = null;
  let recordedAt = 0;
  const running = new Set<AnyAnim>();
  const ghosts = new Set<HTMLElement>();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const cancel = () => {
    for (const a of running) cancelAnim(a);
    running.clear();
    for (const g of ghosts) g.remove();
    ghosts.clear();
  };

  const track = (a: AnyAnim) => {
    if (a) running.add(a);
  };

  return {
    record() {
      snap = null;
      if (prefersReducedMotion() || flipDisabled()) return;
      const root = getRoot();
      if (!root) return;
      const start = performance.now();
      const next = new Map<string, FlipSnap>();
      for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
        const key = el.getAttribute(keyAttr);
        if (!key) continue;
        // Measured mid-animation on purpose: the next move starts from where
        // the item is right now, so a second tap never makes it jump.
        const rect = el.getBoundingClientRect();
        if (nearViewport(rect)) next.set(key, { el, rect });
      }
      cancel();
      noteFlipCost(start);
      snap = next;
      recordedAt = start;
    },

    play(opts: FlipPlayOptions = {}) {
      const before = snap;
      snap = null;
      if (!before || prefersReducedMotion() || flipDisabled()) return;
      if (performance.now() - recordedAt > 1000) return;
      const root = getRoot();
      if (!root) return;
      const start = performance.now();

      const moves: Array<{ el: HTMLElement; dx: number; dy: number }> = [];
      const entering: HTMLElement[] = [];
      const present = new Set<string>();
      for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
        const key = el.getAttribute(keyAttr);
        if (!key) continue;
        present.add(key);
        const rect = el.getBoundingClientRect();
        const old = before.get(key);
        if (old) {
          const dx = old.rect.left - rect.left;
          const dy = old.rect.top - rect.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moves.push({ el, dx, dy });
        } else if (nearViewport(rect)) {
          entering.push(el);
        }
      }
      const leaving = [...before.entries()].filter(
        ([key, s]) => !present.has(key) && !s.el.isConnected
      );
      noteFlipCost(start);
      if (moves.length + entering.length + leaving.length > maxItems) return;

      for (const { el, dx, dy } of moves) {
        track(
          waapi.animate(el, {
            translate: [`${dx.toFixed(1)}px ${dy.toFixed(1)}px`, '0 0'],
            duration: opts.duration ?? 240,
            ease: 'outCubic',
            onComplete: () => resetStyles(el),
          })
        );
      }

      entering.slice(0, 6).forEach((el, i) => {
        track(
          waapi.animate(el, {
            translate: ['0 8px', '0 0'],
            opacity: [0, 1],
            duration: 200,
            delay: 80 + i * 30,
            ease: 'outCubic',
            onComplete: () => resetStyles(el),
          })
        );
      });
      if (opts.highlightEntering) {
        for (const el of entering) {
          el.classList.add('just-shown');
          const t = setTimeout(() => {
            el.classList.remove('just-shown');
            timers.delete(t);
          }, 1600);
          timers.add(t);
        }
      }

      if (!leaving.length || opts.skipExit) return;
      const host = options.ghostHost?.() ?? document.body;
      const hostRect = host === document.body ? null : host.getBoundingClientRect();
      for (const [, { el, rect }] of leaving) {
        // The node React just removed is shown once more where it was and
        // faded out, so the gap closes with something leaving it.
        const ghost = el;
        Object.assign(ghost.style, {
          position: hostRect ? 'absolute' : 'fixed',
          left: `${rect.left - (hostRect?.left ?? 0)}px`,
          top: `${rect.top - (hostRect?.top ?? 0)}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          margin: '0',
          pointerEvents: 'none',
          zIndex: '1',
        });
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        host.appendChild(ghost);
        ghosts.add(ghost);
        track(
          waapi.animate(ghost, {
            opacity: [1, 0],
            scale: [1, 0.98],
            duration: opts.exitDuration ?? 120,
            ease: 'inCubic',
            onComplete: () => {
              ghost.remove();
              ghosts.delete(ghost);
            },
          })
        );
      }
    },

    cancel() {
      snap = null;
      cancel();
      for (const t of timers) clearTimeout(t);
      timers.clear();
    },
  };
}

/** Brief fade for content that just changed in place, such as the zone mark. */
export function animateSwapIn(el: HTMLElement | null, duration = 150): AnyAnim {
  if (!el || prefersReducedMotion()) return null;
  return waapi.animate(el, {
    opacity: [0, 1],
    duration,
    ease: 'outCubic',
    onComplete: () => resetStyles(el),
  });
}

/** Fades an element out before it is removed; resolves right away without motion. */
export function animateFadeOut(
  els: ArrayLike<HTMLElement>,
  duration = 140
): Promise<void> {
  const list = Array.from(els);
  if (!list.length || prefersReducedMotion()) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(done, duration + 60);
    waapi.animate(list, {
      opacity: [1, 0],
      duration,
      ease: 'inCubic',
      onComplete: () => {
        clearTimeout(timer);
        done();
      },
    });
  });
}

/** Opens or closes a <details> with a short height and fade, instead of a jump. */
export function toggleDetailsAnimated(
  details: HTMLDetailsElement,
  event: { preventDefault(): void }
): void {
  if (prefersReducedMotion()) return;
  const body = details.querySelector<HTMLElement>(':scope > :not(summary)');
  if (!body) return;
  event.preventDefault();
  const opening = !details.open;
  const finish = () => {
    body.style.height = '';
    body.style.overflow = '';
    body.style.opacity = '';
  };
  if (opening) {
    details.open = true;
    const h = body.scrollHeight;
    body.style.overflow = 'hidden';
    animate(body, {
      height: [0, h],
      opacity: [0, 1],
      duration: 180,
      ease: 'outCubic',
      onComplete: finish,
    });
  } else {
    const h = body.scrollHeight;
    body.style.overflow = 'hidden';
    animate(body, {
      height: [h, 0],
      opacity: [1, 0],
      duration: 120,
      ease: 'inCubic',
      onComplete: () => {
        details.open = false;
        finish();
      },
    });
  }
}

/* ==================== FASE 3: LA FOTO DE LA TARJETA SE ABRE EN EL DETALLE ==================== */

let lastCardOpen: { id: string; at: number } | null = null;

/** The card calls this right before opening the detail, so the detail knows where the photo came from. */
export function markCardOpen(id: string): void {
  lastCardOpen = { id, at: typeof performance === 'undefined' ? 0 : performance.now() };
}

/** True when the detail for `id` was opened from its card a moment ago. */
export function takeCardOpen(id: string): boolean {
  const hit =
    !!lastCardOpen &&
    lastCardOpen.id === id &&
    typeof performance !== 'undefined' &&
    performance.now() - lastCardOpen.at < 800;
  lastCardOpen = null;
  return hit;
}

/** The card's cover photo for a listing, when it is drawn and fully inside `within`. */
export function cardPhotoRect(id: string, within: DOMRect): { rect: DOMRect; src: string } | null {
  if (typeof document === 'undefined') return null;
  const card = Array.from(document.querySelectorAll<HTMLElement>('article[data-listing-id]')).find(
    (el) => el.dataset.listingId === id
  );
  const img = card?.querySelector<HTMLImageElement>('.cover > img');
  if (!img || !img.complete || !img.naturalWidth) return null;
  const rect = img.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return null;
  if (rect.top < within.top || rect.bottom > within.bottom) return null;
  return { rect, src: img.currentSrc || img.src };
}

/**
 * Moves the detail's photo box between the card's photo and its own place.
 * It scales the whole box and clips it to the card's shape, so the photo
 * looks like it grows out of the card (open) or shrinks back into it (close).
 */
export function animatePhotoFlight(
  stage: HTMLElement,
  card: DOMRect,
  direction: 'open' | 'close'
): Promise<void> {
  if (prefersReducedMotion()) return Promise.resolve();
  const box = stage.getBoundingClientRect();
  if (!box.width || !box.height) return Promise.resolve();
  const s = Math.max(card.width / box.width, card.height / box.height);
  const ix = Math.max(0, (box.width - card.width / s) / 2);
  const iy = Math.max(0, (box.height - card.height / s) / 2);
  const tx = card.left - box.left - ix * s;
  const ty = card.top - box.top - iy * s;
  const radius = parseFloat(getComputedStyle(stage).borderTopLeftRadius) || 0;
  const small = `inset(${iy.toFixed(1)}px ${ix.toFixed(1)}px ${iy.toFixed(1)}px ${ix.toFixed(1)}px round ${(radius / s).toFixed(1)}px)`;
  const full = `inset(0px 0px 0px 0px round ${radius.toFixed(1)}px)`;
  const opening = direction === 'open';
  stage.style.transformOrigin = '0 0';
  stage.style.willChange = 'transform';
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      stage.style.transform = '';
      stage.style.transformOrigin = '';
      stage.style.clipPath = '';
      stage.style.willChange = '';
      resolve();
    };
    const duration = opening ? 280 : 220;
    const timer = setTimeout(done, duration + 120);
    animate(stage, {
      translateX: opening ? [tx, 0] : [0, tx],
      translateY: opening ? [ty, 0] : [0, ty],
      scale: opening ? [s, 1] : [1, s],
      clipPath: opening ? [small, full] : [full, small],
      duration,
      ease: opening ? 'outCubic' : 'inCubic',
      onComplete: () => {
        clearTimeout(timer);
        done();
      },
    });
  });
}

/** Fades an element's background in or out, for the detail sheet while the photo moves. */
export function animateBackdropFill(el: HTMLElement, direction: 'in' | 'out', duration: number): AnyAnim {
  if (prefersReducedMotion()) return null;
  return waapi.animate(el, {
    backgroundColor:
      direction === 'in'
        ? ['rgba(0, 0, 0, 0)', getComputedStyle(el).backgroundColor]
        : [getComputedStyle(el).backgroundColor, 'rgba(0, 0, 0, 0)'],
    duration,
    ease: direction === 'in' ? 'outCubic' : 'inCubic',
  });
}

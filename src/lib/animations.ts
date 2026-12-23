'use client';

import {
  animate,
  createScope,
  createTimeline,
  spring,
  stagger,
  svg,
  waapi,
  type JSAnimation,
  type WAAPIAnimation,
} from 'animejs';

export type AnyAnim = JSAnimation | WAAPIAnimation | null;

export const SPRINGS = {
  snappy: () => spring({ bounce: 0.16, duration: 320 }),
  tactile: () => spring({ bounce: 0.42, duration: 420 }),
  gentle: () => spring({ bounce: 0.1, duration: 280 }),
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

export function animateSkyline(svgEl: SVGSVGElement | null): () => void {
  if (!svgEl || prefersReducedMotion()) return () => {};
  const scope = createScope({
    root: svgEl,
    mediaQueries: { reduceMotion: '(prefers-reduced-motion: reduce)' },
  }).add((ctx) => {
    if (!ctx || ctx.matches.reduceMotion) return;
    const shapes = svgEl.querySelectorAll('path, circle');
    if (!shapes.length) return;
    try {
      const drawables = svg.createDrawable(shapes);
      if (drawables.length) {
        animate(drawables, {
          draw: ['0 0', '0 1'],
          duration: 1100,
          delay: stagger(160),
          ease: 'outCubic',
        });
        return;
      }
    } catch {
      // fall through to opacity reveal
    }
    waapi.animate(shapes, {
      opacity: [0, 1],
      translate: ['0 8px', '0 0'],
      duration: 620,
      delay: stagger(140),
      ease: 'outCubic',
    });
  });
  return () => scope.revert();
}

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

export function animateNumberValue(
  el: HTMLElement | null,
  from: number,
  to: number
): JSAnimation | null {
  if (!el) return null;
  if (
    prefersReducedMotion() ||
    from === to ||
    !Number.isFinite(from) ||
    !Number.isFinite(to)
  ) {
    el.textContent = String(to);
    return null;
  }
  const counter = { val: from };
  return animate(counter, {
    val: to,
    duration: 360,
    ease: 'outQuart',
    onUpdate: () => {
      el.textContent = String(Math.round(counter.val));
    },
    onComplete: () => {
      el.textContent = String(to);
    },
  });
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

export function animateCardReveal(cardEl: HTMLElement | null): AnyAnim {
  if (!cardEl || cardEl.dataset.revealed === '1') return null;
  cardEl.dataset.revealed = '1';
  if (prefersReducedMotion()) {
    resetStyles(cardEl);
    return null;
  }
  return waapi.animate(cardEl, {
    translate: ['0 14px', '0 0'],
    opacity: [0, 1],
    duration: 240,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(cardEl);
    },
  });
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
  startDelay = 0
): () => void {
  if (!detailEl || prefersReducedMotion()) return () => {};
  const children = Array.from(detailEl.children).slice(0, 8) as HTMLElement[];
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
    translate: ['0 28px', '0 0'],
    opacity: [0, 1],
    scale: [0.95, 1],
    ease: SPRINGS.gentle(),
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

function spawnMatchSparkBurst(btnEl: HTMLElement): void {
  const rect = btnEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const host = btnEl.closest('dialog') || document.body;

  const layer = document.createElement('div');
  layer.className = 'match-burst-layer';
  layer.style.left = `${cx}px`;
  layer.style.top = `${cy}px`;
  host.appendChild(layer);

  // Double concentric rings (coral inner + cyan outer)
  const ringInner = document.createElement('span');
  ringInner.className = 'match-burst-ring ring-coral';
  layer.appendChild(ringInner);

  const ringOuter = document.createElement('span');
  ringOuter.className = 'match-burst-ring ring-cyan';
  layer.appendChild(ringOuter);

  waapi.animate(ringInner, {
    scale: [0.5, 2.15],
    opacity: [0.95, 0],
    duration: 460,
    ease: 'outQuart',
  });
  waapi.animate(ringOuter, {
    scale: [0.45, 2.6],
    opacity: [0.85, 0],
    delay: 70,
    duration: 540,
    ease: 'outQuart',
  });

  // 10 radial sparks alternating stars, pills, and glowing dots
  const palette = ['#ff4d8d', '#02c2e2', '#facc15', '#ffffff', '#fb7185'];
  const count = 10;
  const svgNs = 'http://www.w3.org/2000/svg';

  for (let i = 0; i < count; i++) {
    const baseAngle = (Math.PI * 2 * i) / count;
    const angle = baseAngle + (i % 2 === 0 ? -0.1 : 0.12);
    const radius = 34 + (i % 3) * 11;
    const tx = Math.cos(angle) * radius;
    const ty = Math.sin(angle) * radius;
    const color = palette[i % palette.length];
    const kind = i % 3; // 0: star, 1: spark pill, 2: dot

    const spark = document.createElement('span');
    spark.className = 'match-spark';

    if (kind === 0) {
      spark.classList.add('spark-star');
      const starSvg = document.createElementNS(svgNs, 'svg');
      starSvg.setAttribute('viewBox', '0 0 24 24');
      starSvg.style.width = '14px';
      starSvg.style.height = '14px';
      starSvg.style.fill = color;
      starSvg.style.stroke = 'none';
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute(
        'd',
        'M12 1.5l2.35 7.45L21.8 11.3l-7.45 2.35L12 21.1l-2.35-7.45L2.2 11.3l7.45-2.35L12 1.5z'
      );
      starSvg.appendChild(path);
      spark.appendChild(starSvg);
    } else if (kind === 1) {
      spark.classList.add('spark-pill');
      spark.style.background = color;
      spark.style.boxShadow = `0 0 8px ${color}99`;
    } else {
      spark.classList.add('spark-dot');
      spark.style.background = color;
      spark.style.boxShadow = `0 0 8px ${color}bb`;
    }

    layer.appendChild(spark);

    const deg = (angle * 180) / Math.PI;
    waapi.animate(spark, {
      translate: ['0 0', `${tx.toFixed(1)}px ${ty.toFixed(1)}px`],
      scale: [0.4, 1.18, 0],
      rotate:
        kind === 0
          ? [`${deg - 45}deg`, `${deg + 75}deg`]
          : [`${deg}deg`, `${deg}deg`],
      opacity: [1, 1, 0],
      duration: 540 + (i % 3) * 65,
      delay: (i % 4) * 18,
      ease: 'outExpo',
    });
  }

  setTimeout(() => {
    layer.remove();
  }, 820);
}

export function animateHeartBurst(
  btnEl: HTMLElement | null,
  isNowFav: boolean,
  isNowMatch = false
): void {
  if (!btnEl) return;
  triggerHaptic(isNowMatch ? [10, 45, 18] : 8);
  if (prefersReducedMotion()) return;

  if (isNowFav && isNowMatch) {
    // Celebratory double-beat (lub-dub) + multicolor radial spark burst
    waapi.animate(btnEl, {
      scale: [1, 1.42, 0.9, 1.2, 1],
      duration: 520,
      ease: SPRINGS.tactile(),
      onComplete: () => {
        btnEl.style.transform = '';
        btnEl.style.scale = '';
      },
    });
    spawnMatchSparkBurst(btnEl);
    return;
  }

  const ring = btnEl.querySelector<HTMLElement>('.heart-ring');
  const tl = createTimeline({ defaults: { ease: 'outCubic' } });
  tl.add(btnEl, {
    scale: isNowFav ? [1, 1.34, 0.92, 1] : [1, 0.86, 1],
    duration: isNowFav ? 380 : 220,
    ease: isNowFav ? SPRINGS.tactile() : 'outQuad',
    onComplete: () => {
      btnEl.style.transform = '';
      btnEl.style.scale = '';
    },
  });

  if (ring && isNowFav) {
    tl.add(
      ring,
      {
        scale: [0.6, 1.85],
        opacity: [0.85, 0],
        duration: 440,
        ease: 'outQuart',
        onComplete: () => {
          ring.style.opacity = '';
          ring.style.transform = '';
        },
      },
      0
    );
  }
}

export function animateMatchCelebration(cardEl: HTMLElement | null): void {
  if (!cardEl || prefersReducedMotion()) return;
  cardEl.classList.add('card-matched-flash');
  const flag = cardEl.querySelector<HTMLElement>('.match-flag');
  if (flag) {
    flag.classList.add('is-shimmering');
    const tl = createTimeline();
    tl.add(flag, {
      scale: [0.78, 1.18, 1],
      duration: 460,
      ease: SPRINGS.tactile(),
      onComplete: () => {
        flag.style.transform = '';
      },
    });
  }
  setTimeout(() => {
    cardEl.classList.remove('card-matched-flash');
    flag?.classList.remove('is-shimmering');
  }, 780);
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

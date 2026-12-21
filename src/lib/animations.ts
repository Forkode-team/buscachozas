'use client';

import { animate, createScope, stagger, type JSAnimation } from 'animejs';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function resetStyles(elements: ArrayLike<Element> | Element | null) {
  if (!elements) return;
  const list = elements instanceof Element ? [elements] : Array.from(elements);
  for (const el of list) {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      el.style.opacity = '';
      el.style.transform = '';
    }
  }
}

export function animateSkyline(svgEl: SVGSVGElement | null): () => void {
  if (!svgEl || prefersReducedMotion()) return () => {};
  const scope = createScope({
    root: svgEl,
    mediaQueries: { reduceMotion: '(prefers-reduced-motion: reduce)' },
  }).add((ctx) => {
    if (!ctx || ctx.matches.reduceMotion) return;
    const shapes = svgEl.querySelectorAll('path, circle');
    if (!shapes.length) return;
    animate(shapes, {
      opacity: [0, 1],
      translateY: [8, 0],
      duration: 620,
      delay: stagger(140),
      ease: 'outCubic',
    });
  });
  return () => scope.revert();
}

export function animateStatsEntrance(container: HTMLElement | null): () => void {
  if (!container || prefersReducedMotion()) return () => {};
  const scope = createScope({ root: container }).add(() => {
    const cards = container.querySelectorAll('.stat');
    if (!cards.length) return;
    animate(cards, {
      y: [10, 0],
      opacity: [0, 1],
      delay: stagger(55),
      duration: 320,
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
  if (prefersReducedMotion() || from === to || !Number.isFinite(from) || !Number.isFinite(to)) {
    el.textContent = String(to);
    return null;
  }
  const counter = { val: from };
  return animate(counter, {
    val: to,
    duration: 380,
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
  const allCards = Array.from(gridEl.querySelectorAll('article'));
  if (!allCards.length) return () => {};
  if (prefersReducedMotion()) {
    resetStyles(allCards);
    return () => {};
  }

  const batch = allCards.slice(0, 16);
  const anim = animate(batch, {
    y: [14, 0],
    opacity: [0, 1],
    delay: stagger(24),
    duration: 280,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(batch);
    },
  });

  return () => {
    anim.cancel();
    resetStyles(batch);
  };
}

export function animatePhotoSwap(
  imgEl: HTMLElement | null,
  direction: 1 | -1
): JSAnimation | null {
  if (!imgEl || prefersReducedMotion()) return null;
  return animate(imgEl, {
    x: [direction * 16, 0],
    opacity: [0.35, 1],
    duration: 220,
    ease: 'outQuart',
    onComplete: () => {
      imgEl.style.opacity = '';
      imgEl.style.transform = '';
    },
  });
}

export function animateHeartPop(btnEl: HTMLElement | null): JSAnimation | null {
  if (!btnEl || prefersReducedMotion()) return null;
  return animate(btnEl, {
    scale: [1, 1.32, 0.92, 1],
    duration: 360,
    ease: 'outBack',
    onComplete: () => {
      btnEl.style.transform = '';
    },
  });
}

export function animateDrawerEnter(dialogEl: HTMLElement | null): JSAnimation | null {
  if (!dialogEl || prefersReducedMotion()) return null;
  return animate(dialogEl, {
    x: ['100%', '0%'],
    duration: 280,
    ease: 'outExpo',
    onComplete: () => {
      dialogEl.style.transform = '';
    },
  });
}

export function animateDetailContentSwap(detailEl: HTMLElement | null): () => void {
  if (!detailEl || prefersReducedMotion()) return () => {};
  const children = Array.from(detailEl.children).slice(0, 8);
  if (!children.length) return () => {};
  const anim = animate(children, {
    y: [8, 0],
    opacity: [0, 1],
    delay: stagger(20),
    duration: 220,
    ease: 'outCubic',
    onComplete: () => {
      resetStyles(children);
    },
  });
  return () => {
    anim.cancel();
    resetStyles(children);
  };
}

export function animateTrayEnter(trayEl: HTMLElement | null): JSAnimation | null {
  if (!trayEl || prefersReducedMotion()) return null;
  return animate(trayEl, {
    y: [28, 0],
    opacity: [0, 1],
    scale: [0.95, 1],
    duration: 280,
    ease: 'outBack',
    onComplete: () => {
      trayEl.style.opacity = '';
      trayEl.style.transform = '';
    },
  });
}

export function animateTrayItemPop(el: HTMLElement | null): JSAnimation | null {
  if (!el || prefersReducedMotion()) return null;
  return animate(el, {
    scale: [0.7, 1.08, 1],
    opacity: [0, 1],
    duration: 260,
    ease: 'outBack',
    onComplete: () => {
      el.style.opacity = '';
      el.style.transform = '';
    },
  });
}

export function animateModalPop(dialogEl: HTMLElement | null): JSAnimation | null {
  if (!dialogEl || prefersReducedMotion()) return null;
  return animate(dialogEl, {
    scale: [0.96, 1],
    opacity: [0, 1],
    duration: 240,
    ease: 'outQuart',
    onComplete: () => {
      dialogEl.style.opacity = '';
      dialogEl.style.transform = '';
    },
  });
}

export function animateToastEnter(toastEl: HTMLElement | null): JSAnimation | null {
  if (!toastEl || prefersReducedMotion()) return null;
  return animate(toastEl, {
    y: [16, 0],
    opacity: [0, 1],
    duration: 240,
    ease: 'outBack',
    onComplete: () => {
      toastEl.style.opacity = '';
      toastEl.style.transform = '';
    },
  });
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import {
  animatePhotoSnapBack,
  animatePhotoSwap,
  preloadPhotos,
  triggerHaptic,
} from '@/lib/animations';

interface PhotoGalleryProps {
  urls: string[];
  title: string;
  originalUrl?: string;
  /** Portal name for the link when the listing has no photos. */
  portal?: string;
  initialIndex?: number;
}

export function PhotoGallery({
  urls: inputUrls,
  title,
  originalUrl,
  portal,
  initialIndex = 0,
}: PhotoGalleryProps) {
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const [index, setIndex] = useState(initialIndex);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const lightboxRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const inlineImgRef = useRef<HTMLImageElement>(null);
  const lightboxImgRef = useRef<HTMLImageElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const lightboxThumbsRef = useRef<HTMLDivElement>(null);
  const lastDirRef = useRef<1 | -1>(1);
  const didMountRef = useRef(false);
  const gestureRef = useRef<{
    x: number;
    y: number;
    ox: number;
    oy: number;
    s: number;
    d: number;
    lockedAxis: 'x' | 'y' | null;
    appliedX: number;
    appliedY: number;
  } | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const urls = inputUrls.filter((u) => !broken.has(u));
  const safeIndex = urls.length
    ? ((index % urls.length) + urls.length) % urls.length
    : 0;
  const activeUrl = urls[safeIndex];

  // Keep the photos on either side ready so moving through them never waits.
  useEffect(() => {
    const n = urls.length;
    if (n < 2) return;
    preloadPhotos([urls[(safeIndex + 1) % n], urls[(safeIndex - 1 + n) % n]]);
  }, [safeIndex, inputUrls, broken]);

  useEffect(() => {
    setIndex(initialIndex);
    setBroken(new Set());
    setScale(1);
    setOffset({ x: 0, y: 0 });
    didMountRef.current = false;
  }, [title, initialIndex, inputUrls]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const targetImg = lightboxOpen ? lightboxImgRef.current : inlineImgRef.current;
    const anim = scale === 1 ? animatePhotoSwap(targetImg, lastDirRef.current) : null;

    const thumbContainer = lightboxOpen ? lightboxThumbsRef.current : thumbsRef.current;
    const activeThumb = thumbContainer?.querySelector<HTMLButtonElement>(
      'button[aria-current="true"]'
    );
    activeThumb?.scrollIntoView({
      inline: 'center',
      block: 'nearest',
      behavior: 'smooth',
    });

    return () => {
      anim?.cancel();
    };
  }, [safeIndex, lightboxOpen, scale]);

  const clampTransform = (nextScale: number, dx: number, dy: number) => {
    const s = Math.max(1, Math.min(nextScale, 4));
    const el = stageRef.current;
    const maxX = el ? (el.clientWidth * (s - 1)) / 2 : 0;
    const maxY = el ? (el.clientHeight * (s - 1)) / 2 : 0;
    setScale(s);
    setOffset({
      x: Math.max(-maxX, Math.min(maxX, dx)),
      y: Math.max(-maxY, Math.min(maxY, dy)),
    });
  };

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const go = useCallback(
    (delta: 1 | -1) => {
      if (urls.length < 2) return;
      lastDirRef.current = delta;
      resetZoom();
      setIndex((prev) => (prev + delta + urls.length) % urls.length);
    },
    [urls.length, resetZoom]
  );

  const openLightbox = () => {
    setLightboxOpen(true);
    resetZoom();
    lightboxRef.current?.showModal();
  };

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
    resetZoom();
    if (lightboxRef.current?.open) {
      lightboxRef.current.close();
    }
  }, [resetZoom]);

  const preventRapidSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.detail > 1) e.preventDefault();
  };

  const stopDblClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input,select,textarea')) return;
      if (e.key === 'Escape' && lightboxOpen) {
        e.preventDefault();
        closeLightbox();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (urls.length > 1) {
          e.preventDefault();
          go(e.key === 'ArrowRight' ? 1 : -1);
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, urls.length, closeLightbox, go]);

  if (!urls.length) {
    return (
      <section className="no-photo" aria-label="Fotografías del anuncio">
        <span>Este anuncio no trae fotos</span>
        {originalUrl && (
          <a href={originalUrl} target="_blank" rel="noopener noreferrer">
            {portal ? `Verlo en ${portal}` : 'Ver el anuncio original'}
          </a>
        )}
      </section>
    );
  }

  const renderGalleryContent = (inLightbox: boolean) => (
    <div className="gallery">
      <div
        ref={inLightbox ? stageRef : undefined}
        className="stage"
        onTouchStart={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          const t = e.touches;
          const dist =
            t.length === 2
              ? Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
              : 0;
          gestureRef.current = {
            x: t[0].clientX,
            y: t[0].clientY,
            ox: offset.x,
            oy: offset.y,
            s: scale,
            d: dist,
            lockedAxis: null,
            appliedX: 0,
            appliedY: 0,
          };
        }}
        onTouchMove={(e) => {
          const g = gestureRef.current;
          if (!g) return;
          const t = e.touches;
          if (inLightbox && g.d && t.length === 2) {
            const dist = Math.hypot(
              t[0].clientX - t[1].clientX,
              t[0].clientY - t[1].clientY
            );
            clampTransform((g.s * dist) / g.d, offset.x, offset.y);
            return;
          }
          if (inLightbox && !g.d && scale > 1) {
            clampTransform(
              scale,
              g.ox + t[0].clientX - g.x,
              g.oy + t[0].clientY - g.y
            );
            return;
          }
          if (!g.d && scale === 1 && t.length === 1) {
            const dx = t[0].clientX - g.x;
            const dy = t[0].clientY - g.y;
            if (!g.lockedAxis) {
              if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                g.lockedAxis = 'x';
              } else if (inLightbox && dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.2) {
                g.lockedAxis = 'y';
              } else if (!inLightbox && Math.abs(dy) > 10) {
                gestureRef.current = null;
                return;
              } else {
                return;
              }
            }
            const activeImg = inLightbox ? lightboxImgRef.current : inlineImgRef.current;
            if (g.lockedAxis === 'x' && activeImg) {
              const resistance = urls.length > 1 ? 0.85 : 0.28;
              const ax = dx * resistance;
              g.appliedX = ax;
              activeImg.style.transform = `translateX(${ax}px)`;
            } else if (g.lockedAxis === 'y' && inLightbox && dy > 0 && activeImg) {
              g.appliedY = dy;
              const sc = Math.max(0.84, 1 - dy / 700);
              activeImg.style.transform = `translateY(${dy}px) scale(${sc})`;
              if (lightboxRef.current) {
                lightboxRef.current.style.opacity = String(Math.max(0.5, 1 - dy / 520));
              }
            }
          }
        }}
        onTouchCancel={() => {
          const g = gestureRef.current;
          gestureRef.current = null;
          const activeImg = inLightbox ? lightboxImgRef.current : inlineImgRef.current;
          if (g && activeImg) animatePhotoSnapBack(activeImg, g.appliedX);
          if (lightboxRef.current) lightboxRef.current.style.opacity = '';
        }}
        onTouchEnd={(e) => {
          const g = gestureRef.current;
          gestureRef.current = null;
          if (!g || g.d || scale > 1) return;
          const dx = e.changedTouches[0].clientX - g.x;
          const dy = e.changedTouches[0].clientY - g.y;
          const activeImg = inLightbox ? lightboxImgRef.current : inlineImgRef.current;
          if (lightboxRef.current) lightboxRef.current.style.opacity = '';
          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) && urls.length > 1) {
            if (activeImg) activeImg.style.transform = '';
            triggerHaptic(8);
            go(dx < 0 ? 1 : -1);
          } else if (inLightbox && dy > 85 && g.lockedAxis === 'y') {
            if (activeImg) activeImg.style.transform = '';
            triggerHaptic(8);
            closeLightbox();
          } else if (activeImg) {
            if (g.lockedAxis === 'y') {
              activeImg.style.transform = '';
            } else if (Math.abs(g.appliedX) > 1) {
              animatePhotoSnapBack(activeImg, g.appliedX);
            }
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || scale === 1 || !inLightbox) return;
          if ((e.target as HTMLElement).tagName !== 'IMG') return;
          dragRef.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          clampTransform(
            scale,
            e.clientX - dragRef.current.x,
            e.clientY - dragRef.current.y
          );
        }}
        onLostPointerCapture={() => {
          dragRef.current = null;
        }}
      >
        <img
          ref={inLightbox ? lightboxImgRef : inlineImgRef}
          src={activeUrl}
          alt={`${title} · Foto ${safeIndex + 1} de ${urls.length}`}
          referrerPolicy="no-referrer"
          draggable={false}
          className={inLightbox && scale > 1 ? 'zoomed' : undefined}
          style={
            inLightbox
              ? {
                  transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                }
              : undefined
          }
          onClick={() => {
            if (!inLightbox) openLightbox();
          }}
          onDoubleClick={() => {
            if (inLightbox) {
              clampTransform(scale > 1 ? 1 : 2, 0, 0);
            }
          }}
          onError={() => {
            setBroken((prev) => {
              const next = new Set(prev);
              next.add(activeUrl);
              return next;
            });
          }}
        />
        {urls.length > 1 && (
          <>
            <button
              type="button"
              className="nav-prev"
              aria-label="Foto anterior"
              onMouseDown={preventRapidSelect}
              onDoubleClick={stopDblClick}
              onClick={() => go(-1)}
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="nav-next"
              aria-label="Foto siguiente"
              onMouseDown={preventRapidSelect}
              onDoubleClick={stopDblClick}
              onClick={() => go(1)}
            >
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </>
        )}
        {inLightbox && (
          <button
            type="button"
            className="zoom"
            aria-label={scale > 1 ? 'Reducir' : 'Acercar'}
            onMouseDown={preventRapidSelect}
            onDoubleClick={stopDblClick}
            onClick={() => clampTransform(scale > 1 ? 1 : 2, 0, 0)}
          >
            {scale > 1 ? '−' : '+'}
          </button>
        )}
        <button
          type="button"
          className="expand"
          aria-label={inLightbox ? 'Cerrar ampliación' : 'Ampliar fotografía'}
          onMouseDown={preventRapidSelect}
          onDoubleClick={stopDblClick}
          onClick={() => (inLightbox ? closeLightbox() : openLightbox())}
        >
          {inLightbox ? (
            <X size={20} aria-hidden="true" />
          ) : (
            <Maximize2 size={18} aria-hidden="true" />
          )}
        </button>
        <output aria-live="polite">
          {safeIndex + 1} / {urls.length}
        </output>
      </div>

      {urls.length > 1 && (
        <div
          ref={inLightbox ? lightboxThumbsRef : thumbsRef}
          className="thumbs"
        >
          {urls.map((src, i) => (
            <button
              key={src}
              type="button"
              aria-label={`Foto ${i + 1}`}
              aria-current={i === safeIndex}
              onMouseDown={preventRapidSelect}
              onClick={() => {
                if (i !== safeIndex) {
                  lastDirRef.current = i > safeIndex ? 1 : -1;
                }
                resetZoom();
                setIndex(i);
              }}
            >
              <img
                src={src}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <section aria-label="Fotografías del anuncio">
      {renderGalleryContent(false)}
      <dialog
        ref={lightboxRef}
        id="lightbox"
        aria-label="Fotografías ampliadas"
        onCancel={(e) => {
          e.preventDefault();
          closeLightbox();
        }}
      >
        {lightboxOpen && renderGalleryContent(true)}
      </dialog>
    </section>
  );
}

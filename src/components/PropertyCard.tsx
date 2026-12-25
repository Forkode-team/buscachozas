'use client';

import { MapLinks } from './MapLinks';

import { revisionNote } from '@/lib/listing-facts';

import { CONTACT_LABELS, fitCount, formatDay, fitReason, servicesLine } from '@/lib/presentation';
import { useEffect, useRef, useState } from 'react';
import {
  Bath,
  BedDouble,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  Copy,
  ExternalLink,
  Heart,
  MessageCircle,
  Phone,
  PhoneMissed,
  Ban,
} from 'lucide-react';
import {
  animateCopySuccess,
  animateHeartBurst,
  animateMatchCelebration,
  markCardOpen,
  animatePhotoSnapBack,
  animatePhotoSwap,
  preloadPhotos,
  triggerHaptic,
} from '@/lib/animations';
import {
  ageDays,
  formatCrPhone,
  formatMoney,
  isNewListing,
} from '@/lib/parser';
import { SecurityChip } from './SecurityPanel';
import { PEOPLE, type ParsedListing, type Person } from '@/lib/types';

const STATUS_ICONS = [Clock, Phone, PhoneMissed, CalendarCheck, CircleX];

interface PropertyCardProps {
  listing: ParsedListing;
  photos: string[];
  personIndex: number;
  todayUtc: number;
  isFav: boolean;
  isOtherFav: boolean;
  isMatched: boolean;
  callStateIndex: number;
  isCompared: boolean;
  isAvoided?: boolean;
  onToggleFav: (listing: ParsedListing) => void;
  onChangeCallState: (listing: ParsedListing, stateIndex: number) => void;
  onCopyPhone: (phone506: string) => void;
  onOpenDetail: (listing: ParsedListing) => void;
  onToggleCompare: (listing: ParsedListing) => void;
}

export function PropertyCard({
  listing: p,
  photos,
  personIndex,
  todayUtc,
  isFav,
  isOtherFav,
  isMatched,
  callStateIndex,
  isCompared,
  isAvoided = false,
  onToggleFav,
  onCopyPhone,
  onOpenDetail,
  onToggleCompare,
}: PropertyCardProps) {
  const [photoIdx, setPhotoIdx] = useState(0);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const [phoneIdx, setPhoneIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const articleRef = useRef<HTMLElement | null>(null);
  const copyBtnRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    lockedHorizontal: boolean;
    appliedDx: number;
  } | null>(null);
  const justSwipedRef = useRef(false);
  const swipeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const favBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastDirRef = useRef<1 | -1>(1);
  const didMountRef = useRef(false);

  const visiblePhotos = photos.filter((u) => !broken.has(u));
  const safePhotoIdx = visiblePhotos.length
    ? ((photoIdx % visiblePhotos.length) + visiblePhotos.length) % visiblePhotos.length
    : 0;
  const activePhoto = visiblePhotos[safePhotoIdx];
  const activePhone = p.tel[phoneIdx] || p.tel[0];
  const otherPerson: Person = PEOPLE[1 - personIndex];
  const StatusIcon = STATUS_ICONS[callStateIndex] || Clock;

  // The neighbours of the photo in view, so «siguiente» never waits for a download.
  const warmNeighbours = () => {
    const n = visiblePhotos.length;
    if (n < 2) return;
    preloadPhotos([visiblePhotos[(safePhotoIdx + 1) % n], visiblePhotos[(safePhotoIdx - 1 + n) % n]]);
  };

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    warmNeighbours();
    const anim = animatePhotoSwap(imgRef.current, lastDirRef.current);
    return () => {
      anim?.cancel();
    };
  }, [safePhotoIdx]);

  useEffect(() => {
    return () => {
      if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const reason = p.tier === 'FLEXIBLE' ? fitReason(p.pctFit) : '';
  const isFresh = isNewListing(p, todayUtc);
  const freshLabel = isFresh
    ? `Agregada · ${['hoy', 'ayer', 'hace 2 días'][Math.max(0, Math.min(2, Math.floor(ageDays(p.time, todayUtc))))]}`
    : '';

  const waMsg = `¡Hola! Buen día. Vi su anuncio de alquiler${p.raw.zona_exacta ? ` en ${p.raw.zona_exacta}` : ''}${Number.isFinite(p.price) ? ` por ${formatMoney(p.price)}` : ''}. Quisiera saber si todavía está disponible y si sería posible coordinar una visita. ¡Muchas gracias!`;

  const movePhoto = (delta: 1 | -1, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (visiblePhotos.length < 2) return;
    lastDirRef.current = delta;
    setPhotoIdx((prev) => prev + delta);
  };

  const preventRapidSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.detail > 1) e.preventDefault();
  };

  const stopDblClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const dotWindow = (() => {
    const total = visiblePhotos.length;
    if (total <= 1) return [];
    const maxDots = Math.min(5, total);
    let start = Math.max(0, safePhotoIdx - Math.floor(maxDots / 2));
    if (start + maxDots > total) start = total - maxDots;
    return Array.from({ length: maxDots }, (_, idx) => start + idx);
  })();

  return (
    <article
      ref={articleRef}
      data-listing-id={p.id}
      className={isCompared ? 'card-compared' : undefined}
      onClick={(e) => {
        if (justSwipedRef.current) {
          justSwipedRef.current = false;
          return;
        }
        if (
          (e.target as HTMLElement).closest('a,button,select,input') ||
          window.getSelection()?.toString()
        ) {
          return;
        }
        markCardOpen(p.id);
        onOpenDetail(p);
      }}
    >
      <div
        className={activePhoto ? 'cover' : 'cover cover-empty'}
        onMouseEnter={warmNeighbours}
        onTouchStart={(e) => {
          warmNeighbours();
          if ((e.target as HTMLElement).closest('button') || e.touches.length !== 1) {
            return;
          }
          const x = e.touches[0].clientX;
          const y = e.touches[0].clientY;
          touchStartRef.current = {
            x,
            y,
            lastX: x,
            lastTime: performance.now(),
            velocity: 0,
            lockedHorizontal: false,
            appliedDx: 0,
          };
        }}
        onTouchMove={(e) => {
          const st = touchStartRef.current;
          if (!st || e.touches.length !== 1) return;
          const x = e.touches[0].clientX;
          const y = e.touches[0].clientY;
          const dx = x - st.x;
          const dy = y - st.y;
          if (!st.lockedHorizontal) {
            if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              st.lockedHorizontal = true;
            } else if (Math.abs(dy) > 10) {
              touchStartRef.current = null;
              return;
            } else {
              return;
            }
          }
          const now = performance.now();
          const dt = now - st.lastTime;
          if (dt > 0) st.velocity = (x - st.lastX) / dt;
          st.lastX = x;
          st.lastTime = now;
          const resistance = visiblePhotos.length > 1 ? 0.85 : 0.28;
          const applied = dx * resistance;
          st.appliedDx = applied;
          if (imgRef.current) {
            imgRef.current.style.transform = `translateX(${applied}px)`;
          }
        }}
        onTouchCancel={() => {
          const st = touchStartRef.current;
          touchStartRef.current = null;
          if (st && imgRef.current) {
            animatePhotoSnapBack(imgRef.current, st.appliedDx);
          }
        }}
        onTouchEnd={(e) => {
          const st = touchStartRef.current;
          touchStartRef.current = null;
          if (!st || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - st.x;
          const dy = e.changedTouches[0].clientY - st.y;
          const shouldSwitch =
            visiblePhotos.length > 1 &&
            st.lockedHorizontal &&
            ((Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) ||
              (Math.abs(dx) > 20 && Math.abs(st.velocity) > 0.35));

          if (shouldSwitch) {
            if (imgRef.current) imgRef.current.style.transform = '';
            justSwipedRef.current = true;
            if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current);
            swipeTimerRef.current = setTimeout(() => {
              justSwipedRef.current = false;
            }, 250);
            triggerHaptic(8);
            movePhoto(dx < 0 ? 1 : -1);
          } else if (Math.abs(st.appliedDx) > 1 && imgRef.current) {
            animatePhotoSnapBack(imgRef.current, st.appliedDx);
          }
        }}
      >
        {activePhoto ? (
          <img
            ref={imgRef}
            src={activePhoto}
            alt={`${p.raw.zona_exacta || p.zone} · Foto ${safePhotoIdx + 1}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => {
              setBroken((prev) => {
                const next = new Set(prev);
                next.add(activePhoto);
                return next;
              });
            }}
          />
        ) : (
          <div className="placeholder">
            <span>Este anuncio no trae fotos</span>
            {p.url && (
              <a href={p.url} target="_blank" rel="noopener noreferrer">
                Verlo en {p.raw.portal_origen || 'el portal'}
              </a>
            )}
          </div>
        )}

        <div className="flags">
          {isFresh && <span className="new">{freshLabel}</span>}
          {isMatched ? (
            <span className="match-flag">♥ Ambos</span>
          ) : isOtherFav ? (
            <span>♥ {otherPerson}</span>
          ) : null}
        </div>

        <button
          ref={favBtnRef}
          type="button"
          className={isMatched ? 'fav is-matched' : 'fav'}
          aria-label={isMatched ? 'Favorita de ambos' : 'Favorita'}
          title={
            isMatched
              ? 'Favorita de ambos'
              : isFav
                ? 'Tu favorita · tocá para quitarla'
                : 'Marcar como favorita'
          }
          aria-pressed={isFav}
          disabled={!p.id}
          onMouseDown={preventRapidSelect}
          onDoubleClick={stopDblClick}
          onClick={(e) => {
            e.stopPropagation();
            const nextFav = !isFav;
            const willMatch = nextFav && isOtherFav;
            animateHeartBurst(favBtnRef.current, nextFav, willMatch);
            onToggleFav(p);
            if (willMatch) {
              setTimeout(() => animateMatchCelebration(articleRef.current), 40);
            }
          }}
        >
          <span className="heart-ring" aria-hidden="true" />
          <Heart size={20} aria-hidden="true" />
        </button>

        {visiblePhotos.length > 1 && (
          <>
            <button
              type="button"
              className="step"
              aria-label="Foto anterior"
              onMouseDown={preventRapidSelect}
              onDoubleClick={stopDblClick}
              onClick={(e) => movePhoto(-1, e)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="step next"
              aria-label="Foto siguiente"
              onMouseDown={preventRapidSelect}
              onDoubleClick={stopDblClick}
              onClick={(e) => movePhoto(1, e)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <div className="cover-dots" aria-hidden="true">
              {dotWindow.map((dotIdx) => (
                <span
                  key={dotIdx}
                  className={dotIdx === safePhotoIdx ? 'active' : undefined}
                />
              ))}
            </div>
            <output>
              {safePhotoIdx + 1} / {visiblePhotos.length}
            </output>
          </>
        )}
      </div>

      <div className="cardPrice">
        <div className="price">
          {formatMoney(p.price)}{Number.isFinite(p.price) && <small> / mes</small>}
        </div>
        {!p.inactive && <span className="badge fit-score">{fitCount(p.pctFit, p.tier)}</span>}
      </div>

      <div>
        <h2 className="row location">
          {/* El nombre abre el detalle: una sola acción principal por tarjeta (fase 2.3). */}
          <button
            type="button"
            className="open-detail title-link"
            onMouseDown={preventRapidSelect}
            onDoubleClick={stopDblClick}
            onClick={() => {
              markCardOpen(p.id);
              onOpenDetail(p);
            }}
          >
            {p.raw.zona_exacta || p.zone}
          </button>
        </h2>
        <div className="origin">
          <span>
            {p.zone} · {p.raw.portal_origen}
          </span>
          {p.inactive && (
            <span className="badge dead-badge" title="El anuncio ya no está disponible">
              Inactiva
            </span>
          )}
        </div>
        <MapLinks listing={p} />
        {reason && <span className="clamp fit-reason">{reason}</span>}
      </div>

      <div className="facts">
        <div className="row">
          <BedDouble size={16} aria-hidden="true" />
          <span>{p.raw.cuartos || '—'} hab.</span>
          <Bath size={16} aria-hidden="true" />
          <span>
            {p.raw.banos || '—'} {p.raw.banos === '1' ? 'baño' : 'baños'}
          </span>
        </div>
        <div className="row">
          <span className="clamp">{servicesLine(p.raw.servicios_incluidos)}</span>
        </div>
        {isAvoided && (
          <div className="row avoid-badge">
            <Ban size={16} aria-hidden="true" />
            <span>Zona que preferimos evitar</span>
          </div>
        )}
        <SecurityChip a={p.security} />
        {p.raw.condiciones_ocupacion && <strong>{p.raw.condiciones_ocupacion}</strong>}
        {(() => {
          // A working link says nothing; only a problem with it is worth a line.
          const meta = [
            p.raw.fecha_publicacion ? `Publicada el ${formatDay(p.raw.fecha_publicacion)}` : '',
            revisionNote(p.raw),
          ].filter(Boolean).join(' · ');
          return meta ? <small>{meta}</small> : null;
        })()}
      </div>

      <div className="bottom">
        <div className="cardTools">
          <button
            type="button"
            className="comparePick compact"
            onMouseDown={preventRapidSelect}
            onDoubleClick={stopDblClick}
            aria-pressed={isCompared}
            disabled={!p.id}
            onClick={() => onToggleCompare(p)}
          >
            {isCompared ? (
              <CircleCheck size={15} aria-hidden="true" />
            ) : (
              <Copy size={15} aria-hidden="true" />
            )}
            Comparar
          </button>
        </div>

        {activePhone ? (
          <div className="row contact">
            {p.tel.length > 1 ? (
              <select
                aria-label="Teléfono"
                className="phone"
                value={phoneIdx}
                onChange={(e) => setPhoneIdx(Number(e.target.value))}
              >
                {p.tel.map((t, i) => (
                  <option key={t} value={i}>
                    {formatCrPhone(t)}
                  </option>
                ))}
              </select>
            ) : (
              <span>{formatCrPhone(activePhone)}</span>
            )}
            <button
              ref={copyBtnRef}
              type="button"
              className={`plain square${copied ? ' copied' : ''}`}
              aria-label="Copiar teléfono"
              onMouseDown={preventRapidSelect}
              onDoubleClick={stopDblClick}
              onClick={() => {
                if (!activePhone) return;
                onCopyPhone(activePhone);
                setCopied(true);
                animateCopySuccess(copyBtnRef.current);
                if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
                copiedTimerRef.current = setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        ) : null}

        {callStateIndex > 0 && <div className="row status-row">
          {/* Solo lectura en la tarjeta: el estado se cambia desde el detalle. */}
          <button
            type="button"
            className={`status-chip s${callStateIndex}`}
            title="Cambiar el estado desde el detalle"
            onClick={() => {
              markCardOpen(p.id);
              onOpenDetail(p);
            }}
          >
            <StatusIcon size={15} aria-hidden="true" />
            <span>{CONTACT_LABELS[callStateIndex]}</span>
          </button>
        </div>}

        {activePhone ? (
          <div className="actions">
            <a className="btn primary" href={`tel:+${activePhone}`}>
              <Phone size={15} aria-hidden="true" />
              Llamar
            </a>
            {!/solo por llamada/i.test(p.raw.condiciones_ocupacion || '') && <a
              className="btn"
              href={`https://wa.me/${activePhone}?text=${encodeURIComponent(waMsg)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={15} aria-hidden="true" />
              WhatsApp
            </a>}
            <a
              className="btn square"
              href={p.url || undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Ver anuncio original"
              title="Ver anuncio original"
            >
              <ExternalLink size={15} aria-hidden="true" />
            </a>
          </div>
        ) : (
          <div className="actions">
            <a
              className="btn primary"
              href={p.url || undefined}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={15} aria-hidden="true" />
              {p.raw.portal_origen ? `Escribir en ${p.raw.portal_origen}` : 'Abrir el anuncio'}
            </a>
          </div>
        )}
      </div>
    </article>
  );
}

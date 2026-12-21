'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bath,
  BedDouble,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  Copy,
  ExternalLink,
  Heart,
  House,
  MapPin,
  MessageCircle,
  Phone,
  PhoneMissed,
  Plug,
  Shield,
  Star,
} from 'lucide-react';
import { animateHeartPop, animatePhotoSwap } from '@/lib/animations';
import {
  ageDays,
  formatCrPhone,
  formatMoney,
  getSecurityLevel,
  isNewListing,
} from '@/lib/parser';
import { CALL_STATES, PEOPLE, type ParsedListing, type Person } from '@/lib/types';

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
  onToggleFav,
  onChangeCallState,
  onCopyPhone,
  onOpenDetail,
  onToggleCompare,
}: PropertyCardProps) {
  const [photoIdx, setPhotoIdx] = useState(0);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const [phoneIdx, setPhoneIdx] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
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

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const anim = animatePhotoSwap(imgRef.current, lastDirRef.current);
    return () => {
      anim?.cancel();
    };
  }, [safePhotoIdx]);

  useEffect(() => {
    return () => {
      if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current);
    };
  }, []);

  const isFresh = isNewListing(p, todayUtc);
  const freshLabel = isFresh
    ? `Nueva · ${['hoy', 'ayer', 'hace 2 días'][Math.max(0, Math.min(2, Math.floor(ageDays(p.time, todayUtc))))]}`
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
        onOpenDetail(p);
      }}
    >
      <div
        className="cover"
        onTouchStart={(e) => {
          if ((e.target as HTMLElement).closest('button') || e.touches.length !== 1) {
            return;
          }
          touchStartRef.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
          };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          if (!start || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
            justSwipedRef.current = true;
            if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current);
            swipeTimerRef.current = setTimeout(() => {
              justSwipedRef.current = false;
            }, 250);
            movePhoto(dx < 0 ? 1 : -1);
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
            <House size={40} aria-hidden="true" />
            <span>Sin fotos</span>
          </div>
        )}

        <div className="flags">
          {isFresh && <span className="new">{freshLabel}</span>}
          {isMatched ? (
            <span>♥ Ambos</span>
          ) : isOtherFav ? (
            <span>♥ {otherPerson}</span>
          ) : null}
        </div>

        <button
          ref={favBtnRef}
          type="button"
          className="fav"
          aria-label="Favorita"
          aria-pressed={isFav}
          disabled={!p.id}
          onMouseDown={preventRapidSelect}
          onDoubleClick={stopDblClick}
          onClick={(e) => {
            e.stopPropagation();
            animateHeartPop(favBtnRef.current);
            onToggleFav(p);
          }}
        >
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
        <div className="price">{formatMoney(p.price)}</div>
        <span
          className={`badge ${p.score >= 9 ? 'high' : p.score >= 8 ? 'mid' : ''}`}
        >
          <Star size={14} aria-hidden="true" />
          {p.score ? `${p.score.toLocaleString('es-CR')} / 10` : 'Sin evaluar'}
        </span>
      </div>

      <div>
        <h2 className="row location">
          <MapPin size={17} aria-hidden="true" />
          <span>{p.raw.zona_exacta || p.zone}</span>
        </h2>
        <div className="origin">
          <span>
            {p.zone} · {p.raw.portal_origen}
          </span>
          <span
            className={`badge ${
              p.inactive ? 'dead-badge' : p.tier === 'FLEXIBLE' ? 'flex-badge' : ''
            }`}
          >
            {p.inactive
              ? 'Caída'
              : p.tier === 'ESTRICTA'
                ? 'Estricta'
                : `Flexible ${(p.pctFit || '').split(' ')[0]}`}
          </span>
        </div>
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
          {p.included ? (
            <CircleCheck size={16} aria-hidden="true" />
          ) : (
            <Plug size={16} aria-hidden="true" />
          )}
          <span className="clamp">
            {p.raw.servicios_incluidos || 'Servicios sin confirmar'}
          </span>
        </div>
        {p.secStr && (() => {
          const secLevel = getSecurityLevel(p.secScore, p.secStr);
          const secClass = secLevel !== 'none' ? `sec-${secLevel}` : '';
          return (
            <div className={`row ${secClass}`}>
              <Shield size={16} aria-hidden="true" />
              <span>
                Seguridad · <strong>{p.secStr}</strong>
              </span>
            </div>
          );
        })()}
      </div>

      <div className="bottom">
        <div className="cardTools">
          <button
            type="button"
            className="plain"
            onClick={() => onOpenDetail(p)}
          >
            Ver detalles <ArrowRight size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="comparePick"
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

        <div className="row between contact">
          <div>
            <strong>{p.raw.nombre_contacto || 'Contacto'}</strong>
            <br />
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
            ) : activePhone ? (
              formatCrPhone(activePhone)
            ) : (
              p.raw.telefono_contacto || 'Sin teléfono'
            )}
          </div>
          <button
            type="button"
            className="plain square"
            aria-label="Copiar teléfono"
            disabled={!activePhone}
            onClick={() => activePhone && onCopyPhone(activePhone)}
          >
            <Copy size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="row">
          <StatusIcon size={16} aria-hidden="true" />
          <select
            className={`status s${callStateIndex}`}
            aria-label="Estado de llamada"
            disabled={!p.id}
            value={callStateIndex}
            onChange={(e) => onChangeCallState(p, Number(e.target.value))}
          >
            {CALL_STATES.map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {activePhone ? (
          <div className="actions">
            <a className="btn primary" href={`tel:+${activePhone}`}>
              <Phone size={15} aria-hidden="true" />
              Llamar
            </a>
            <a
              className="btn"
              href={`https://wa.me/${activePhone}?text=${encodeURIComponent(waMsg)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={15} aria-hidden="true" />
              WhatsApp
            </a>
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
              Contactar en portal
            </a>
          </div>
        )}
      </div>
    </article>
  );
}

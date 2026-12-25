'use client';

import { MapLinks } from './MapLinks';

import { revisionText } from '@/lib/listing-facts';

import {
  CONTACT_LABELS,
  contactName,
  formatDay,
  fitCount,
  fitReason,
  formatFit,
  phoneFallback,
  plainNote,
  servicesLine,
  splitProsCons,
} from '@/lib/presentation';
import { useCallback, useEffect, useRef, useState } from 'react';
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
  Wallet,
  X,
  Ban,
} from 'lucide-react';
import { avoidKeyFor } from '@/lib/avoid';
import {
  animateCopySuccess,
  animateDetailContentSwap,
  animateDrawerEnter,
  animateDrawerExit,
  animateBackdropFill,
  animateFadeOut,
  animateHeartBurst,
  animatePhotoFlight,
  animateSwapIn,
  cardPhotoRect,
  isMobileViewport,
  prefersReducedMotion,
  takeCardOpen,
  attachDrawerSwipeDismiss,
  toggleDetailsAnimated,
} from '@/lib/animations';
import {
  formatCrPhone,
  formatDeposit,
  formatMoney,
} from '@/lib/parser';
import { PEOPLE, type ParsedListing, type Person } from '@/lib/types';
import { NoteEditor } from './NoteEditor';
import type { FreshnessReport } from '@/lib/security-freshness';
import { SecurityDetail } from './SecurityPanel';
import { PhotoGallery } from './PhotoGallery';

const STATUS_ICONS = [Clock, Phone, PhoneMissed, CalendarCheck, CircleX];

interface DetailDrawerProps {
  listing: ParsedListing | null;
  freshness?: FreshnessReport | null;
  toast: React.ReactNode;
  photos: string[];
  positionText: string;
  canPrev: boolean;
  canNext: boolean;
  personIndex: number;
  isFav: boolean;
  isOtherFav: boolean;
  isMatched: boolean;
  votesLabel: string;
  myNote: string;
  otherNote: string;
  callStateIndex: number;
  isCompared: boolean;
  isAvoided?: boolean;
  onToggleAvoid?: (listing: ParsedListing) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleFav: (listing: ParsedListing) => void;
  onToggleCompare: (listing: ParsedListing) => void;
  onChangeCallState: (listing: ParsedListing, stateIndex: number) => void;
  onCopyPhone: (phone506: string) => void;
  onSaveNote: (
    listing: ParsedListing,
    value: string,
    anterior: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function DetailDrawer({
  listing: p,
  freshness = null,
  toast,
  photos,
  positionText,
  canPrev,
  canNext,
  personIndex,
  isFav,
  isOtherFav,
  isMatched,
  votesLabel,
  myNote,
  otherNote,
  callStateIndex,
  isCompared,
  isAvoided = false,
  onToggleAvoid,
  onPrev,
  onNext,
  onClose,
  onToggleFav,
  onToggleCompare,
  onChangeCallState,
  onCopyPhone,
  onSaveNote,
}: DetailDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const favBtnRef = useRef<HTMLButtonElement>(null);
  const avoidBoxRef = useRef<HTMLDivElement>(null);
  /** Fase 3: the photo box flying in from the card, so the content stagger leaves it alone. */
  const flightStageRef = useRef<HTMLElement | null>(null);
  const flewInRef = useRef(false);
  const avoidSeen = useRef<{ id: string; on: boolean } | null>(null);

  // The zone mark replaces the button with a short fade, so the change reads as
  // the answer to the tap rather than a jump.
  useEffect(() => {
    const id = p?.id;
    if (!id) {
      avoidSeen.current = null;
      return;
    }
    const last = avoidSeen.current;
    avoidSeen.current = { id, on: isAvoided };
    if (last && last.id === id && last.on !== isAvoided) {
      animateSwapIn(avoidBoxRef.current, 150);
    }
  }, [p?.id, isAvoided]);
  const copyBtnRef = useRef<HTMLButtonElement>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closingRef = useRef(false);
  const wasOpenRef = useRef(false);
  const prevIdRef = useRef<string | null>(null);
  /** Last listing shown, so focus can go back to its card on close. */
  const lastIdRef = useRef<string | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [phoneIdx, setPhoneIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const requestClose = useCallback(() => {
    const dlg = dialogRef.current;
    if (!dlg || !dlg.open || closingRef.current) return;
    closingRef.current = true;
    // Fase 3: en celular, si la foto que se ve es la misma de la tarjeta y la
    // tarjeta está a la vista, la foto vuelve a su lugar en la lista.
    const back = flightBackTarget();
    if (back) {
      const { stage, rect } = back;
      const others = Array.from(detailRef.current?.children ?? []).filter(
        (el) => !el.contains(stage)
      ) as HTMLElement[];
      if (barRef.current) others.push(barRef.current);
      const actions = dlg.querySelector<HTMLElement>(':scope > #foot');
      if (actions) others.push(actions);
      void animateFadeOut(others, 120);
      animateBackdropFill(dlg, 'out', 220);
      void animatePhotoFlight(stage, rect, 'close').then(() => {
        if (dlg.open) dlg.close();
        for (const el of others) el.style.opacity = '';
        dlg.style.backgroundColor = '';
        closingRef.current = false;
        wasOpenRef.current = false;
      });
      return;
    }
    void animateDrawerExit(dlg).then(() => {
      if (dlg.open) dlg.close();
      closingRef.current = false;
      wasOpenRef.current = false;
    });
  }, []);

  // Where the photo would fly back to on close, or null to close the usual way.
  function flightBackTarget(): { stage: HTMLElement; rect: DOMRect } | null {
    const dlg = dialogRef.current;
    const detail = detailRef.current;
    const id = lastIdRef.current;
    if (!dlg || !detail || !id || !flewInRef.current) return null;
    if (prefersReducedMotion() || !isMobileViewport() || dlg.style.transform) return null;
    const stage = detail.querySelector<HTMLElement>('.gallery .stage');
    const img = stage?.querySelector<HTMLImageElement>('img');
    if (!stage || !img) return null;
    const stageRect = stage.getBoundingClientRect();
    const view = detail.getBoundingClientRect();
    if (stageRect.top < view.top || stageRect.bottom > view.bottom) return null;
    // The card sits under the sheet; it has to be inside the area the photo can move in.
    const card = cardPhotoRect(id, view);
    if (!card || card.src !== (img.currentSrc || img.src)) return null;
    return { stage, rect: card.rect };
  }

  useEffect(() => {
    return attachDrawerSwipeDismiss(dialogRef.current, barRef.current, requestClose);
  }, [p, requestClose]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (p && !dlg.open) {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dlg.showModal();
      // Teclado: el foco entra al contenido para que las flechas y Re Pág lo desplacen.
      detailRef.current?.focus({ preventScroll: true });
      if (!wasOpenRef.current) {
        flightStageRef.current = null;
        flewInRef.current = false;
        const detail = detailRef.current;
        const fromCard = takeCardOpen(p.id) && isMobileViewport() && !prefersReducedMotion();
        const stage = fromCard ? detail?.querySelector<HTMLElement>('.gallery .stage') : null;
        const img = stage?.querySelector<HTMLImageElement>('img');
        if (detail) detail.scrollTop = 0;
        const card =
          stage && img && detail ? cardPhotoRect(p.id, detail.getBoundingClientRect()) : null;
        if (stage && img && card && card.src === (img.currentSrc || img.src)) {
          // Fase 3: la foto crece desde la tarjeta; el panel aparece alrededor.
          flightStageRef.current = stage;
          flewInRef.current = true;
          animateBackdropFill(dlg, 'in', 220);
          animateSwapIn(barRef.current, 200);
          animateSwapIn(dlg.querySelector<HTMLElement>(':scope > #foot'), 200);
          void animatePhotoFlight(stage, card.rect, 'open').then(() => {
            flightStageRef.current = null;
          });
        } else {
          animateDrawerEnter(dlg);
        }
      }
      wasOpenRef.current = true;
    } else if (!p && dlg.open) {
      dlg.close();
      wasOpenRef.current = false;
    } else if (!p) {
      wasOpenRef.current = false;
    }
  }, [p]);

  useEffect(() => {
    if (!p) {
      prevIdRef.current = null;
      return;
    }
    const switchedProperty = prevIdRef.current !== null && prevIdRef.current !== p.id;
    const justOpened = prevIdRef.current === null;
    prevIdRef.current = p.id;
    lastIdRef.current = p.id;
    setPhoneIdx(0);
    if (detailRef.current) {
      detailRef.current.scrollTop = 0;
      if (switchedProperty) {
        return animateDetailContentSwap(detailRef.current);
      }
      // Seguimiento: al abrir, el contenido llega un poco después del panel.
      if (justOpened) {
        return animateDetailContentSwap(detailRef.current, 90, flightStageRef.current);
      }
    }
  }, [p?.id, personIndex]);

  if (!p) {
    return <dialog ref={dialogRef} id="drawer" aria-label="Detalle de la propiedad" />;
  }

  const person: Person = PEOPLE[personIndex];
  const otherPerson: Person = PEOPLE[1 - personIndex];
  const activePhone = p.tel[phoneIdx] || p.tel[0];
  const StatusIcon = STATUS_ICONS[callStateIndex] || Clock;

  const waMsg = `¡Hola! Buen día. Vi su anuncio de alquiler${p.raw.zona_exacta ? ` en ${p.raw.zona_exacta}` : ''}${Number.isFinite(p.price) ? ` por ${formatMoney(p.price)}` : ''}. Quisiera saber si todavía está disponible y si sería posible coordinar una visita. ¡Muchas gracias!`;

  const privacyLabel = p.privacy.includes("Cocina") ? p.privacy :
    p.raw.privacidad_confirmada === 'casa_independiente'
      ? 'Casa independiente'
      : p.raw.privacidad_confirmada === 'apartamento_independiente'
        ? 'Apartamento independiente'
        : p.raw.privacidad_confirmada || 'Sin confirmar';

  return (
    <dialog
      ref={dialogRef}
      id="drawer"
      aria-label="Detalle de la propiedad"
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClose={() => {
        onClose();
        // Al cerrar, el foco vuelve a la tarjeta del anuncio que se estaba viendo.
        const id = lastIdRef.current;
        const prev = returnFocusRef.current;
        returnFocusRef.current = null;
        requestAnimationFrame(() => {
          const card = id
            ? document.querySelector<HTMLElement>(
                `[data-listing-id="${CSS.escape(id)}"] .open-detail`
              )
            : null;
          const target = card ?? (prev && prev.isConnected ? prev : null);
          target?.focus({ preventScroll: false });
        });
      }}
      onClick={(e) => {
        const dlg = dialogRef.current;
        if (!dlg || e.target !== dlg) return;
        const r = dlg.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        ) {
          requestClose();
        }
      }}
    >
      <div ref={barRef} className="row bar">
        <button
          type="button"
          className="square"
          aria-label="Anterior"
          disabled={!canPrev}
          onClick={onPrev}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span id="pos">{positionText}</span>
        <button
          type="button"
          className="square"
          aria-label="Siguiente"
          disabled={!canNext}
          onClick={onNext}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="square"
          style={{ marginLeft: 'auto' }}
          aria-label="Cerrar"
          onClick={requestClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div id="detail" ref={detailRef} tabIndex={-1} aria-label="Contenido del anuncio">
        <div className="row between">
          <div className="fit-summary">
            {p.inactive ? (
              <span className="badge dead-badge" title={p.adStatus}>
                Desactivado
              </span>
            ) : (
              <>
                <strong>{fitCount(p.pctFit, p.tier)}</strong>
                {p.score > 0 && (
                  <details className="fit-why">
                    <summary
                      onClick={(e) =>
                        toggleDetailsAnimated(e.currentTarget.parentElement as HTMLDetailsElement, e)
                      }
                    >
                      {formatFit(p.score)}
                    </summary>
                    <FitBreakdown listing={p} />
                  </details>
                )}
              </>
            )}
          </div>
          <button
            ref={favBtnRef}
            type="button"
            className={isMatched ? 'fav is-matched' : 'fav'}
            aria-label={isMatched ? 'Favorita de ambos' : 'Favorita'}
            aria-pressed={isFav}
            disabled={!p.id}
            onClick={() => {
              const nextFav = !isFav;
              const willMatch = nextFav && isOtherFav;
              animateHeartBurst(favBtnRef.current, nextFav, willMatch);
              onToggleFav(p);
            }}
          >
            <span className="heart-ring" aria-hidden="true" />
            <Heart size={20} aria-hidden="true" />
          </button>
        </div>

        <div>
          <div className="price">
            {formatMoney(p.price)}{Number.isFinite(p.price) && <small> / mes</small>}
          </div>
          <h2 className="row location">
            <span>{p.raw.zona_exacta || p.zone}</span>
          </h2>
          <div className="meta">{p.raw.canton}</div>
          <MapLinks listing={p} />
        </div>

        <PhotoGallery
          urls={photos}
          title={p.raw.zona_exacta || p.zone}
          originalUrl={p.url}
          portal={p.raw.portal_origen || undefined}
        />

        <div className="specs-grid" aria-label="Especificaciones principales">
          <div className="spec-card">
            <BedDouble aria-hidden="true" />
            <div>
              <small>Cuartos</small>
              <strong>{p.raw.cuartos || '—'} hab.</strong>
            </div>
          </div>
          <div className="spec-card">
            <Bath aria-hidden="true" />
            <div>
              <small>Baños</small>
              <strong>
                {p.raw.banos || '—'} {p.raw.banos === '1' ? 'baño' : 'baños'}
              </strong>
            </div>
          </div>
          <div className="spec-card">
            <Wallet aria-hidden="true" />
            <div>
              <small>Depósito</small>
              <strong>{formatDeposit(p.raw.deposito || '')}</strong>
            </div>
          </div>
          <div className="spec-card">
            <CircleCheck aria-hidden="true" />
            <div>
              <small>Privacidad</small>
              <strong>{privacyLabel}</strong>
            </div>
          </div>
        </div>

        <div className="facts">
          <div className="row">
            <span>{servicesLine(p.raw.servicios_incluidos)}</span>
          </div>
        </div>

        <div ref={avoidBoxRef} className={isAvoided ? 'avoid-box is-on' : 'avoid-box'}>
          <div className="row">
            <Ban size={16} aria-hidden="true" />
            <span>
              {isAvoided
                ? <><strong>Zona que preferimos evitar</strong> · {avoidKeyFor(p).label}. Los anuncios de aquí se ocultan.</>
                : <>¿Conocen esta zona? Pueden marcarla para ocultar sus anuncios a los dos.</>}
            </span>
          </div>
          {onToggleAvoid && (
            <button type="button" className="avoid-btn" aria-pressed={isAvoided} onClick={() => onToggleAvoid(p)}>
              {isAvoided ? 'Quitar la marca' : 'Marcar zona para evitar'}
            </button>
          )}
        </div>

        <p>
          Agregada el {formatDay(p.raw.fecha_hallazgo) || 'día sin registrar'} ·{' '}
          {p.raw.fecha_publicacion ? `Publicada el ${formatDay(p.raw.fecha_publicacion)}` : 'Sin fecha de publicación'}
        </p>
        <p>{revisionText(p.raw)}</p>
        {p.raw.condiciones_ocupacion && <p><strong>{p.raw.condiciones_ocupacion}</strong></p>}
        <SecurityDetail a={p.security} freshness={freshness} />

        <div className="row between">
          <strong>{votesLabel}</strong>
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

        <section className="memo">
          <h3>Notas de la propiedad</h3>
          <div className="memo-row">
            <span
              className={`note-avatar ${otherPerson === 'Luis' ? 'luis' : 'brenda'}`}
              aria-hidden="true"
            >
              {otherPerson[0]}
            </span>
            <p>
              <b>{otherPerson}</b> · {otherNote || 'Sin notas todavía'}
            </p>
          </div>
          <label htmlFor="memoText" className="row" style={{ gap: 8 }}>
            <span
              className={`note-avatar ${person === 'Luis' ? 'luis' : 'brenda'}`}
              aria-hidden="true"
            >
              {person[0]}
            </span>
            <span>Nota de {person} · Visible para cualquiera con el enlace</span>
          </label>
          <small>Podés pegar un enlace de Google Maps para verlo en la ficha.</small>
          <NoteEditor
            key={`${person}:${p.id}`}
            storageKey={`buscachozas.draft:${person}:${p.id}`}
            saved={myNote}
            disabled={!p.id}
            onSave={(text, base) => onSaveNote(p, text, base)}
          />
        </section>

        {(() => {
          // Pros and cons already show under «Encaja», so here only what is left.
          const pc = splitProsCons(p.raw.notas_pros_contras);
          if (!pc.pros && !pc.contras) {
            return (
              <div>
                <h3>Notas del anuncio</h3>
                <p className="notes">{plainNote(pc.otro) || 'Sin notas'}</p>
              </div>
            );
          }
          return pc.evidencia ? (
            <details className="pc-evidence">
              <summary>Texto del anuncio</summary>
              <p>{pc.evidencia}</p>
            </details>
          ) : null;
        })()}

        <div className="row between contact">
          <div>
            <strong>{contactName(p.raw.nombre_contacto)}</strong>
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
              phoneFallback(p.raw.telefono_contacto)
            )}
          </div>
          {activePhone && (
          <button
            ref={copyBtnRef}
            type="button"
            className={`plain square${copied ? ' copied' : ''}`}
            aria-label="Copiar teléfono"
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
          )}
        </div>

        <div className="row">
          <StatusIcon size={16} aria-hidden="true" />
          <select
            className={`status s${callStateIndex}`}
            aria-label="Estado de contacto"
            disabled={!p.id}
            value={callStateIndex}
            onChange={(e) => onChangeCallState(p, Number(e.target.value))}
          >
            {CONTACT_LABELS.map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <dl>
          <dt>Portal</dt>
          <dd>{p.raw.portal_origen || 'Sin confirmar'}</dd>
        </dl>

      </div>

      {toast}
      <div id="foot">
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
    </dialog>
  );
}

/** What weighs for and against a listing, taken from the catalog's own notes. */
function FitBreakdown({ listing: p }: { listing: ParsedListing }) {
  const pc = splitProsCons(p.raw.notas_pros_contras);
  const missing = p.tier === 'FLEXIBLE' ? fitReason(p.pctFit) : '';
  const pros = plainNote(pc.pros);
  // The catalog's cons often repeat what «missing» already says (price, zone, phone).
  const extra = plainNote(pc.contras)
    .split(/,\s*|\s+y\s+|;\s*/)
    .map((c) => c.trim())
    .filter(Boolean)
    .filter((c) => !(/tope/.test(missing) && /tope|precio/i.test(c)))
    .filter((c) => !(/zonas/.test(missing) && /zonas|^queda en/i.test(c)))
    .filter((c) => !(/tel[eé]fono/.test(missing) && /tel[eé]fono/i.test(c)))
    .map((c) => c.charAt(0).toUpperCase() + c.slice(1));
  const against = [missing, ...extra].filter(Boolean).join(' · ');
  if (!pros && !against) {
    return <p className="v-note">El anuncio no trae notas que expliquen el puntaje.</p>;
  }
  return (
    <dl className="fit-breakdown">
      {pros && (
        <>
          <dt>A favor</dt>
          <dd>{pros}</dd>
        </>
      )}
      {against && (
        <>
          <dt>En contra</dt>
          <dd>{against}</dd>
        </>
      )}
      {pc.compensa && (
        <>
          <dt>Lo que lo compensa</dt>
          <dd>{plainNote(pc.compensa)}</dd>
        </>
      )}
    </dl>
  );
}

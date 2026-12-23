'use client';

import { MapLinks } from './MapLinks';

import { revisionRaw, revisionText } from '@/lib/listing-facts';

import {
  CONTACT_LABELS,
  contactName,
  formatDay,
  fitCount,
  fitReason,
  formatFit,
  phoneFallback,
  servicesLine,
  sentenceCase,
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
  animateHeartBurst,
  attachDrawerSwipeDismiss,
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
    void animateDrawerExit(dlg).then(() => {
      if (dlg.open) dlg.close();
      closingRef.current = false;
      wasOpenRef.current = false;
    });
  }, []);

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
        animateDrawerEnter(dlg);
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
        return animateDetailContentSwap(detailRef.current, 90);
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
                    <summary>{formatFit(p.score)}</summary>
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

        <div className={isAvoided ? 'avoid-box is-on' : 'avoid-box'}>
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
          const pc = splitProsCons(p.raw.notas_pros_contras);
          if (!pc.pros && !pc.contras) {
            return (
              <div>
                <h3>Notas, pros y contras</h3>
                <p className="notes">{pc.otro || 'Sin notas'}</p>
              </div>
            );
          }
          return (
            <section className="pros-cons" aria-label="Pros y contras">
              <h3>Pros y contras</h3>
              {pc.pros && (
                <p className="pc-row pc-pro">
                  <span aria-hidden="true">✓</span>
                  <span>
                    <strong>Pros:</strong> {pc.pros}
                  </span>
                </p>
              )}
              {pc.contras && (
                <p className="pc-row pc-con">
                  <span aria-hidden="true">✗</span>
                  <span>
                    <strong>Contras:</strong> {pc.contras}
                  </span>
                </p>
              )}
              {pc.compensa && (
                <p className="pc-row pc-pro">
                  <span aria-hidden="true">+</span>
                  <span>
                    <strong>Lo que lo compensa:</strong> {pc.compensa}
                  </span>
                </p>
              )}
              {pc.evidencia && (
                <details className="pc-evidence">
                  <summary>Texto del anuncio</summary>
                  <p>{pc.evidencia}</p>
                </details>
              )}
            </section>
          );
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
          <dt>
            {(p.raw.privacidad_confirmada || '').endsWith('_independiente')
              ? 'Tipo de vivienda'
              : 'Privacidad'}
          </dt>
          <dd>{privacyLabel}</dd>
          <dt>Portal</dt>
          <dd>{p.raw.portal_origen || 'Sin confirmar'}</dd>
        </dl>

        <details className="tech-details">
          <summary>Datos técnicos</summary>
          <dl>
            <dt>Precio original</dt>
            <dd>{p.raw.precio_original || 'Sin confirmar'}</dd>
            <dt>Coincidencia</dt>
            <dd>
              {sentenceCase(p.tier)}
              {p.pctFit ? ` · ${p.pctFit}` : ''}
            </dd>
            <dt>Vigencia</dt>
            <dd>{sentenceCase(p.adStatus)}</dd>
            <dt>Teléfono original</dt>
            <dd>{p.raw.telefono_contacto || 'Sin confirmar'}</dd>
            {p.raw.nivel_verificacion && (
              <>
                <dt>Verificación</dt>
                <dd>
                  {p.raw.nivel_verificacion === 'VERIFICADO_HTTP'
                    ? 'Verificación HTTP al incorporarse'
                    : p.raw.nivel_verificacion}
                </dd>
              </>
            )}
            <dt>Orquestador</dt>
            <dd>{p.raw.orquestador || 'Sin confirmar'}</dd>
            {p.raw.revision_estado && (
              <>
                <dt>Revisión del enlace</dt>
                <dd>{revisionRaw(p.raw)}</dd>
              </>
            )}
            <dt>Hallazgo</dt>
            <dd>{p.raw.fecha_hallazgo || 'Sin confirmar'}</dd>
            <dt>ID</dt>
            <dd>{p.id}</dd>
          </dl>
        </details>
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
  const against = [missing, pc.contras].filter(Boolean).join(' · ');
  if (!pc.pros && !against) {
    return <p className="v-note">El anuncio no trae notas que expliquen el puntaje.</p>;
  }
  return (
    <dl className="fit-breakdown">
      {pc.pros && (
        <>
          <dt>A favor</dt>
          <dd>{pc.pros}</dd>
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
          <dd>{pc.compensa}</dd>
        </>
      )}
    </dl>
  );
}

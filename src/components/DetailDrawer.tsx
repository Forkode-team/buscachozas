'use client';

import {
  CONTACT_LABELS,
  formatScore,
  formatSecurity,
  formatSecurityDetail,
} from '@/lib/presentation';
import {
  getHomicideAlert,
  homicideAlertSummary,
  homicideAlertValidity,
} from '@/lib/security-alerts';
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
  MapPin,
  MessageCircle,
  Phone,
  PhoneMissed,
  Plug,
  Shield,
  Star,
  TriangleAlert,
  Wallet,
  X,
} from 'lucide-react';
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
  getSecurityLevel,
} from '@/lib/parser';
import { PEOPLE, type ParsedListing, type Person } from '@/lib/types';
import { NoteEditor } from './NoteEditor';
import { PhotoGallery } from './PhotoGallery';

const STATUS_ICONS = [Clock, Phone, PhoneMissed, CalendarCheck, CircleX];

interface DetailDrawerProps {
  listing: ParsedListing | null;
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

function SecurityLinks({ sources }: { sources: string }) {
  const links = sources.split(' · ').filter(url => url.startsWith('https://'));
  return (
    <nav className="security-links" aria-label="Fuentes de incidencia delictiva">
      {links.map(url => {
        const label = url.endsWith('.csv') ? 'Registros OIJ (CSV)'
          : url.endsWith('.xlsx') ? 'Población INEC (Excel)'
          : url.includes('observatorio.mj.go.cr') ? 'Atlas 2025'
          : 'Catálogo del Poder Judicial';
        return <a key={url} href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>;
      })}
    </nav>
  );
}

export function DetailDrawer({
  listing: p,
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
      dlg.showModal();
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
    prevIdRef.current = p.id;
    setPhoneIdx(0);
    if (detailRef.current) {
      detailRef.current.scrollTop = 0;
      if (switchedProperty) {
        return animateDetailContentSwap(detailRef.current);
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
  const homicideAlert = getHomicideAlert({
    secDetail: p.secDetail,
    zone: p.raw.zona_exacta,
    canton: p.raw.canton,
  });

  const waMsg = `¡Hola! Buen día. Vi su anuncio de alquiler${p.raw.zona_exacta ? ` en ${p.raw.zona_exacta}` : ''}${Number.isFinite(p.price) ? ` por ${formatMoney(p.price)}` : ''}. Quisiera saber si todavía está disponible y si sería posible coordinar una visita. ¡Muchas gracias!`;

  const privacyLabel =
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
      onClose={onClose}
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

      <div id="detail" ref={detailRef}>
        <div className="row between">
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span
              className={`badge ${
                p.score >= 9
                  ? 'high'
                  : p.score >= 8
                    ? 'mid'
                    : p.score >= 7
                      ? ''
                      : 'low'
              }`}
            >
              <Star size={14} aria-hidden="true" />
              {formatScore(p.score)}
            </span>
            {p.inactive ? (
              <span className="badge dead-badge" title={p.adStatus}>
                Desactivado
              </span>
            ) : p.tier === 'FLEXIBLE' ? (
              <span className="badge flex-badge" title={p.pctFit}>
                Flexible · {(p.pctFit || '').split(' ')[0] || '≥60%'}
              </span>
            ) : null}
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
            <MapPin size={17} aria-hidden="true" />
            <span>{p.raw.zona_exacta || p.zone}</span>
          </h2>
          <div className="meta">{p.raw.canton}</div>
        </div>

        <PhotoGallery
          urls={photos}
          title={p.raw.zona_exacta || p.zone}
          originalUrl={p.url}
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
            {p.included ? (
              <CircleCheck size={16} aria-hidden="true" />
            ) : (
              <Plug size={16} aria-hidden="true" />
            )}
            <span>{p.raw.servicios_incluidos || 'Servicios sin confirmar'}</span>
          </div>
          {p.secStr && (() => {
            const secLevel = getSecurityLevel(p.secScore, p.secStr);
            const secClass = secLevel !== 'none' ? `sec-${secLevel}` : '';
            return (
              <div className={`row ${secClass}`}>
                <Shield size={16} aria-hidden="true" />
                <span>
                  <strong aria-label={`Incidencia distrital: ${formatSecurity(p.secStr)}`}>{formatSecurity(p.secStr)}</strong>
                </span>
              </div>
            );
          })()}
          {homicideAlert && (
            <div className={`row sec-alert sec-alert-${homicideAlert.level}`} role="note">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>
                <strong>{homicideAlert.label}</strong>
                {homicideAlert.expired ? ' · revisión vencida' : ` · ${homicideAlert.district}`}
              </span>
            </div>
          )}
        </div>

        <dl>
          <dt>Precio original</dt>
          <dd>{p.raw.precio_original || 'Sin confirmar'}</dd>
          <dt>Coincidencia</dt>
          <dd>
            {p.tier}
            {p.pctFit ? ` · ${p.pctFit}` : ''}
          </dd>
          <dt>Vigencia</dt>
          <dd>{p.adStatus}</dd>
        </dl>

        <div className="row between">
          <strong>Favorita · {votesLabel}</strong>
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
          <NoteEditor
            key={`${person}:${p.id}`}
            storageKey={`buscachozas.draft:${person}:${p.id}`}
            saved={myNote}
            disabled={!p.id}
            onSave={(text, base) => onSaveNote(p, text, base)}
          />
        </section>

        {p.secStr && (() => {
          const secLevel = getSecurityLevel(p.secScore, p.secStr);
          return (
            <div
              className={`sec-box${secLevel !== 'none' ? ` sec-box-${secLevel}` : ''}`}
            >
              <h3>Incidencia delictiva en el distrito</h3>
              {homicideAlert && (
                <div className={`sec-alert-detail sec-alert-${homicideAlert.level}`} role="note">
                  <strong>
                    <TriangleAlert size={16} aria-hidden="true" /> {homicideAlert.label}
                  </strong>
                  <p>{homicideAlertSummary(homicideAlert)}</p>
                  {homicideAlert.note && <p>{homicideAlert.note}</p>}
                  <small>{homicideAlertValidity(homicideAlert)}</small>
                </div>
              )}
              <strong>{formatSecurity(p.secStr)}</strong>
              <div className="security-data">{formatSecurityDetail(p.secDetail)}</div>
              <details key={p.id}>
                <summary>¿Cómo se calcula el índice?</summary>
                <p>
                  BuscaChozas compara 55 distritos de ocho cantones. Suma los seis tipos de
                  registros del OIJ con el mismo peso y divide el total entre la población
                  del INEC de 2022, multiplicando por 10.000. Se usa una base fija para comparar.
                </p>
                <p>
                  El puntaje es 10 × (distritos con tasa mayor + la mitad de los empatados)
                  / 55, redondeado a un decimal. Una cifra más alta indica menor incidencia
                  relativa. Hasta 3,3 es mayor, de 3,4 a 6,6 es media y desde 6,7 es menor.
                </p>
                <p>
                  Una cifra alta no significa que la zona sea segura. Un homicidio pesa lo
                  mismo que una tacha de vehículo, así que muchos hurtos pueden ocultar
                  violencia letal. Por eso la alerta de homicidios se muestra aparte.
                </p>
                <p>
                  Es una comparación interna de registros, no una calificación oficial
                  ni una predicción para esta vivienda. El tránsito de visitantes y las
                  diferencias en las denuncias pueden afectar las tasas. Sin distrito
                  identificable o sin cobertura, dejamos la propiedad sin puntaje.
                </p>
              </details>
              <SecurityLinks sources={p.secSource} />
            </div>
          );
        })()}

        <div>
          <h3>Notas, pros y contras</h3>
          <p className="notes">
            {(p.raw.notas_pros_contras || 'Sin notas').replace(
              /\s*\|\s*(?=CONTRAS:)/i,
              '\n\n'
            )}
          </p>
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
            ref={copyBtnRef}
            type="button"
            className={`plain square${copied ? ' copied' : ''}`}
            aria-label="Copiar teléfono"
            disabled={!activePhone}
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
          <dt>Teléfono original</dt>
          <dd>{p.raw.telefono_contacto || 'Sin confirmar'}</dd>
          <dt>
            {(p.raw.privacidad_confirmada || '').endsWith('_independiente')
              ? 'Tipo de vivienda'
              : 'Privacidad'}
          </dt>
          <dd>{privacyLabel}</dd>
          <dt>Portal</dt>
          <dd>{p.raw.portal_origen || 'Sin confirmar'}</dd>
          {p.raw.nivel_verificacion && (
            <>
              <dt>Verificación</dt>
              <dd>
                {p.raw.nivel_verificacion === 'VERIFICADO_HTTP'
                  ? 'Verificado por HTTP'
                  : p.raw.nivel_verificacion}
              </dd>
            </>
          )}
          <dt>Orquestador</dt>
          <dd>{p.raw.orquestador || 'Sin confirmar'}</dd>
          <dt>Hallazgo</dt>
          <dd>{p.raw.fecha_hallazgo || 'Sin confirmar'}</dd>
          <dt>ID</dt>
          <dd>{p.id}</dd>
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
    </dialog>
  );
}

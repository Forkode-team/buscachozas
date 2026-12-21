'use client';

import { useEffect, useRef, useState } from 'react';
import {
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
  MapPin,
  MessageCircle,
  Phone,
  PhoneMissed,
  Plug,
  Shield,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatCrPhone,
  formatDeposit,
  formatMoney,
  getSecurityLevel,
} from '@/lib/parser';
import { CALL_STATES, PEOPLE, type ParsedListing, type Person } from '@/lib/types';
import { PhotoGallery } from './PhotoGallery';

const STATUS_ICONS = [Clock, Phone, PhoneMissed, CalendarCheck, CircleX];

interface DetailDrawerProps {
  listing: ParsedListing | null;
  photos: string[];
  positionText: string;
  canPrev: boolean;
  canNext: boolean;
  personIndex: number;
  isFav: boolean;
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

function renderLinks(text: string) {
  const safeText = text || 'Sin fuente';
  const parts = safeText.split(/(https:\/\/[^\s)]+)/g);
  return parts.map((part, idx) =>
    part.startsWith('https://') ? (
      <a key={idx} href={part} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function DetailDrawer({
  listing: p,
  photos,
  positionText,
  canPrev,
  canNext,
  personIndex,
  isFav,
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
  const detailRef = useRef<HTMLDivElement>(null);
  const [phoneIdx, setPhoneIdx] = useState(0);
  const [draft, setDraft] = useState('');
  const [originalNote, setOriginalNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteHint, setNoteHint] = useState('');

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (p && !dlg.open) {
      dlg.showModal();
    } else if (!p && dlg.open) {
      dlg.close();
    }
  }, [p]);

  useEffect(() => {
    if (!p) return;
    setPhoneIdx(0);
    setDraft(myNote);
    setOriginalNote(myNote);
    setNoteHint(myNote ? 'Guardada' : 'Hasta 1200 caracteres');
    if (detailRef.current) {
      detailRef.current.scrollTop = 0;
    }
  }, [p?.id, personIndex]);

  useEffect(() => {
    if (draft === originalNote) {
      setDraft(myNote);
      setOriginalNote(myNote);
    }
  }, [myNote]);

  if (!p) {
    return <dialog ref={dialogRef} id="drawer" aria-label="Detalle de la propiedad" />;
  }

  const person: Person = PEOPLE[personIndex];
  const otherPerson: Person = PEOPLE[1 - personIndex];
  const activePhone = p.tel[phoneIdx] || p.tel[0];
  const StatusIcon = STATUS_ICONS[callStateIndex] || Clock;
  const dirty = draft !== originalNote;

  const waMsg = `¡Hola! Buen día. Vi su anuncio de alquiler${p.raw.zona_exacta ? ` en ${p.raw.zona_exacta}` : ''}${Number.isFinite(p.price) ? ` por ${formatMoney(p.price)}` : ''}. Quisiera saber si todavía está disponible y si sería posible coordinar una visita. ¡Muchas gracias!`;

  const privacyLabel =
    p.raw.privacidad_confirmada === 'casa_independiente'
      ? 'Casa independiente'
      : p.raw.privacidad_confirmada === 'apartamento_independiente'
        ? 'Apartamento independiente'
        : p.raw.privacidad_confirmada || 'Sin confirmar';

  const handleSaveNote = async () => {
    setSavingNote(true);
    setNoteHint('Guardando…');
    const result = await onSaveNote(p, draft, originalNote);
    setSavingNote(false);
    if (result.ok) {
      setOriginalNote(draft);
      setNoteHint('Guardada');
    } else {
      setNoteHint(
        result.error ||
          'No se guardó. Cerrá el detalle y actualizá antes de reintentar.'
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      id="drawer"
      aria-label="Detalle de la propiedad"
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
          dlg.close();
        }
      }}
    >
      <div className="row bar">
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
          onClick={() => dialogRef.current?.close()}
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
              {p.score ? `${p.score.toLocaleString('es-CR')} / 10` : 'Sin evaluar'}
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
            type="button"
            className="fav"
            aria-label="Favorita"
            aria-pressed={isFav}
            disabled={!p.id}
            onClick={() => onToggleFav(p)}
          >
            <Heart size={20} aria-hidden="true" />
          </button>
        </div>

        <div>
          <div className="price">{formatMoney(p.price)}</div>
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
            <span>{p.raw.servicios_incluidos || 'Servicios sin confirmar'}</span>
          </div>
          <div className="row">
            <CircleCheck size={16} aria-hidden="true" />
            <span>{p.privacy}</span>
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
          <div className="row">
            <Wallet size={16} aria-hidden="true" />
            <span>Depósito · {formatDeposit(p.raw.deposito || '')}</span>
          </div>
        </div>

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
          <h3>Notas de la visita</h3>
          <p>
            <b>{otherPerson}</b> · {otherNote || 'Sin notas todavía'}
          </p>
          <label htmlFor="memoText">
            Nota de {person} · Visible para cualquiera con el enlace
          </label>
          <textarea
            id="memoText"
            rows={3}
            maxLength={1200}
            value={draft}
            disabled={savingNote}
            placeholder="Disponibilidad, depósito, próxima llamada…"
            onChange={(e) => {
              setDraft(e.target.value);
              setNoteHint(
                e.target.value === originalNote
                  ? originalNote
                    ? 'Guardada'
                    : 'Hasta 1200 caracteres'
                  : 'Sin guardar'
              );
            }}
          />
          <div className="row between">
            <small role="status">{noteHint}</small>
            <button
              type="button"
              className="primary"
              disabled={!p.id || !dirty || savingNote}
              onClick={handleSaveNote}
            >
              Guardar nota
            </button>
          </div>
        </section>

        {p.secStr && (
          <div
            className={`sec-box${
              getSecurityLevel(p.secScore, p.secStr) === 'high'
                ? ' sec-box-high'
                : ''
            }`}
          >
            <strong>Seguridad de la zona · {p.secStr}</strong>
            <div>{p.secDetail}</div>
            <small>Fuentes: {renderLinks(p.secSource)}</small>
          </div>
        )}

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

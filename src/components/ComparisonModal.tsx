'use client';

import { CONTACT_LABELS, formatScore, formatSecurity, formatEntryCost } from '@/lib/presentation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { House, X } from 'lucide-react';
import { animateModalExit, animateModalPop } from '@/lib/animations';
import { formatDeposit, formatMoney, getSecurityLevel } from '@/lib/parser';
import { type ParsedListing } from '@/lib/types';

interface ComparisonModalProps {
  open: boolean;
  items: ParsedListing[];
  photosMap: Record<string, string[]>;
  getCallState: (p: ParsedListing) => number;
  getVotesLabel: (p: ParsedListing) => string;
  getNote: (p: ParsedListing, personIndex: number) => string;
  onRemove: (id: string) => void;
  onInspect: (p: ParsedListing) => void;
  onClose: () => void;
}

export function ComparisonModal({
  open,
  items,
  photosMap,
  getCallState,
  getVotesLabel,
  getNote,
  onRemove,
  onInspect,
  onClose,
}: ComparisonModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const closingRef = useRef(false);

  const requestClose = useCallback(() => {
    const dlg = dialogRef.current;
    if (!dlg || !dlg.open || closingRef.current) return;
    closingRef.current = true;
    void animateModalExit(dlg).then(() => {
      if (dlg.open) dlg.close();
      closingRef.current = false;
    });
  }, []);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && items.length >= 2) {
      if (!dlg.open) {
        dlg.showModal();
        animateModalPop(dlg);
      }
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open, items.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!open || !el) return;
    const measure = () => setOverflow(el.scrollWidth > el.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const table = el.querySelector('table');
    if (table) observer.observe(table);
    return () => observer.disconnect();
  }, [open]);

  const minPrice = items.length ? Math.min(...items.map((p) => p.price)) : Infinity;
  const maxScore = items.length ? Math.max(...items.map((p) => p.score)) : 0;
  const maxSecScore = items.length
    ? Math.max(...items.map((p) => p.secScore))
    : 0;

  const fields: Array<{
    label: string;
    get: (p: ParsedListing) => string;
    highlightMinPrice?: boolean;
    highlightMaxScore?: boolean;
    highlightMaxSec?: boolean;
    dashIfEmpty?: boolean;
  }> = [
    { label: 'Alquiler', get: (p) => formatMoney(p.price), highlightMinPrice: true },
    { label: 'Cantón', get: (p) => p.zone },
    { label: 'Cuartos', get: (p) => p.raw.cuartos || '' },
    { label: 'Baños', get: (p) => p.raw.banos || '' },
    { label: 'Servicios', get: (p) => p.raw.servicios_incluidos || '' },
    { label: 'Depósito', get: (p) => formatDeposit(p.raw.deposito || '') },
    {
      label: 'Costo de entrada',
      get: (p) => formatEntryCost(p.price, p.raw.deposito),
    },
    { label: 'Privacidad', get: (p) => p.privacy },
    {
      label: 'Puntaje',
      get: (p) => (formatScore(p.score)),
      highlightMaxScore: true,
    },
    {
      label: 'Incidencia distrital',
      get: (p) => formatSecurity(p.secStr),
      highlightMaxSec: true,
    },
    { label: 'Ajuste', get: (p) => p.pctFit },
    { label: 'Favoritas', get: (p) => getVotesLabel(p) },
    { label: 'Contacto', get: (p) => CONTACT_LABELS[getCallState(p)] || 'Pendiente' },
    { label: 'Luis', get: (p) => getNote(p, 0), dashIfEmpty: true },
    { label: 'Brenda', get: (p) => getNote(p, 1), dashIfEmpty: true },
    { label: 'Hallazgo', get: (p) => p.raw.fecha_hallazgo || '' },
    { label: 'Vigencia', get: (p) => p.adStatus },
  ];

  const cellText = (field: typeof fields[number], p: ParsedListing) =>
    field.get(p) || (field.dashIfEmpty ? '—' : 'Sin confirmar');
  const visibleFields = onlyDifferences
    ? fields.filter((field) => new Set(items.map((p) => cellText(field, p))).size > 1)
    : fields;

  return (
    <dialog
      ref={dialogRef}
      id="comparison"
      aria-label="Comparar propiedades"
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
      <div className="row bar">
        <h2>Comparar alquileres</h2>
        <button
          type="button"
          className="square"
          aria-label="Cerrar comparación"
          onClick={requestClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="row between compare-controls">
        <label className="toggle-chip" data-checked={onlyDifferences}>
          <input
            type="checkbox"
            checked={onlyDifferences}
            onChange={(event) => setOnlyDifferences(event.target.checked)}
          />
          Solo diferencias
        </label>
        {overflow && <small>↔ Deslizá para ver más</small>}
      </div>
      <div className="tableScroll" ref={scrollRef} tabIndex={0} role="region" aria-label="Tabla comparativa">
        <table>
          <thead>
            <tr>
              <th>Propiedad</th>
              {items.map((p) => {
                const thumb = photosMap[p.id]?.[0];
                return (
                  <th key={p.id}>
                    <button
                      type="button"
                      className="remove"
                      aria-label="Quitar de comparación"
                      onClick={() => onRemove(p.id)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                    {thumb ? (
                      <img src={thumb} alt="" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="blankPic">
                        <House size={28} aria-hidden="true" />
                      </div>
                    )}
                    <button
                      type="button"
                      className="plain"
                      onClick={() => {
                        dialogRef.current?.close();
                        onInspect(p);
                      }}
                    >
                      {p.raw.zona_exacta || p.zone} ↗
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {!visibleFields.length && (
              <tr><td colSpan={items.length + 1}>Sin diferencias en los datos comparados.</td></tr>
            )}
            {visibleFields.map((field) => (
              <tr key={field.label}>
                <th scope="row">{field.label}</th>
                {items.map((p) => {
                  const secLevel =
                    field.label === 'Incidencia distrital'
                      ? getSecurityLevel(p.secScore, p.secStr)
                      : 'none';
                  const isBest =
                    (field.highlightMinPrice &&
                      Number.isFinite(minPrice) &&
                      p.price === minPrice) ||
                    (field.highlightMaxScore &&
                      maxScore > 0 &&
                      p.score === maxScore) ||
                    (field.highlightMaxSec &&
                      secLevel === 'good' &&
                      p.secScore === maxSecScore);
                  const cellClass =
                    secLevel !== 'none'
                      ? `sec-cell-${secLevel}`
                      : isBest
                        ? 'best'
                        : undefined;
                  return (
                    <td key={p.id} className={cellClass}>
                      {cellText(field, p)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </dialog>
  );
}

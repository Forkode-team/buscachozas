'use client';

import { useEffect, useRef } from 'react';
import { House, X } from 'lucide-react';
import { formatDeposit, formatMoney, getSecurityLevel } from '@/lib/parser';
import { CALL_STATES, type ParsedListing } from '@/lib/types';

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

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && items.length >= 2) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open, items.length]);

  const minPrice = items.length ? Math.min(...items.map((p) => p.price)) : Infinity;

  const fields: Array<{
    label: string;
    get: (p: ParsedListing) => string;
    highlightMinPrice?: boolean;
    dashIfEmpty?: boolean;
  }> = [
    { label: 'Alquiler', get: (p) => formatMoney(p.price), highlightMinPrice: true },
    { label: 'Cantón', get: (p) => p.zone },
    { label: 'Cuartos', get: (p) => p.raw.cuartos || '' },
    { label: 'Baños', get: (p) => p.raw.banos || '' },
    { label: 'Servicios', get: (p) => p.raw.servicios_incluidos || '' },
    { label: 'Depósito', get: (p) => formatDeposit(p.raw.deposito || '') },
    { label: 'Privacidad', get: (p) => p.privacy },
    { label: 'Puntaje', get: (p) => (p.score ? `${p.score} / 10` : '') },
    { label: 'Seguridad', get: (p) => p.secStr },
    { label: 'Ajuste', get: (p) => p.pctFit },
    { label: 'Favoritas', get: (p) => getVotesLabel(p) },
    { label: 'Llamada', get: (p) => CALL_STATES[getCallState(p)] || 'Pendiente' },
    { label: 'Luis', get: (p) => getNote(p, 0), dashIfEmpty: true },
    { label: 'Brenda', get: (p) => getNote(p, 1), dashIfEmpty: true },
    { label: 'Hallazgo', get: (p) => p.raw.fecha_hallazgo || '' },
    { label: 'Vigencia', get: (p) => p.adStatus },
  ];

  return (
    <dialog
      ref={dialogRef}
      id="comparison"
      aria-label="Comparar propiedades"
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
        <h2>Comparar alquileres</h2>
        <button
          type="button"
          className="square"
          aria-label="Cerrar comparación"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="tableScroll">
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
            {fields.map((field) => (
              <tr key={field.label}>
                <th scope="row">{field.label}</th>
                {items.map((p) => {
                  const val = field.get(p);
                  const isBest =
                    field.highlightMinPrice &&
                    Number.isFinite(minPrice) &&
                    p.price === minPrice;
                  const isHighRisk =
                    field.label === 'Seguridad' &&
                    getSecurityLevel(p.secScore, p.secStr) === 'high';
                  const cellClass = isBest
                    ? 'best'
                    : isHighRisk
                      ? 'sec-cell-high'
                      : undefined;
                  return (
                    <td key={p.id} className={cellClass}>
                      {val || (field.dashIfEmpty ? '—' : 'Sin confirmar')}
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

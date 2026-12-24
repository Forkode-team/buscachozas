'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  animateFadeOut,
  animateSwapIn,
  animateModalExit,
  animateModalPop,
  animateSheetEnter,
  animateSheetExit,
  animateSlidingIndicator,
  attachScrollProgress,
  attachSheetDragToDismiss,
} from '@/lib/animations';
import { controls, defaults, preferences, type Precautions } from '@/lib/precaution';
import { formatMoney } from '@/lib/parser';
import { CONTACT_LABELS } from '@/lib/presentation';

export type QuickMode = 'all' | 'only' | 'other' | 'both' | 'fresh';
export type TierFilter = 'activas' | 'estrictas' | 'flexibles' | 'inactivas';

export interface FilterState extends Precautions {
  query: string;
  mode: QuickMode;
  tier: TierFilter;
  selectedZones: string[];
  limit: number;
  unlimited: boolean;
  services: boolean;
  hideDiscard: boolean;
  /** Show listings excluded by a strong lethal-violence alert. */
  showExcluded: boolean;
  /** Show listings in zones the couple marked to avoid. */
  showAvoided: boolean;
  rooms: string;
  callState: string;
  sortIndex: number;
}

interface FilterBarProps {
  filters: FilterState;
  /** Called before and after «Más filtros» opens or closes, so the list below can glide. */
  onLayoutWillChange?: () => void;
  onLayoutChanged?: () => void;
  zoneOptions: Array<{ name: string; count: number; parent?: string }>;
  roomOptions: string[];
  resultCount: number;
  otherPerson: string;
  counts: {
    otherCount: number;
    favCount: number;
    bothCount: number;
    freshCount: number;
    tAll: number;
    tStrict: number;
    tFlex: number;
    tDead: number;
    excludedCount: number;
    avoidedCount: number;
  };
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (patch: Partial<FilterState>) => void;
}

export function FilterBar({
  filters,
  zoneOptions,
  roomOptions,
  counts,
  resultCount,
  otherPerson,
  searchInputRef,
  onChange,
  onLayoutWillChange,
  onLayoutChanged,
}: FilterBarProps) {
  const zonesDialogRef = useRef<HTMLDialogElement>(null);
  const sheetDialogRef = useRef<HTMLDialogElement>(null);
  const sheetHandleRef = useRef<HTMLDivElement>(null);
  const scrollProgressRef = useRef<HTMLDivElement>(null);
  const quickGroupRef = useRef<HTMLDivElement>(null);
  const quickIndicatorRef = useRef<HTMLSpanElement>(null);
  const tiersGroupRef = useRef<HTMLDivElement>(null);
  const tiersIndicatorRef = useRef<HTMLSpanElement>(null);
  const closingSheetRef = useRef(false);
  const closingZonesRef = useRef(false);
  const quickMountedRef = useRef(false);
  const tiersMountedRef = useRef(false);
  // Desktop: the less used filters live one click away (plan «menos IA», fase 2.1).
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreToggled = useRef(false);

  // «Más filtros» fades in and out, and the list below glides instead of jumping.
  const toggleMore = () => {
    if (!moreOpen) {
      onLayoutWillChange?.();
      moreToggled.current = true;
      setMoreOpen(true);
      return;
    }
    void animateFadeOut(moreRef.current ? [moreRef.current] : [], 150).then(() => {
      onLayoutWillChange?.();
      moreToggled.current = true;
      setMoreOpen(false);
    });
  };

  useLayoutEffect(() => {
    if (!moreToggled.current) return;
    moreToggled.current = false;
    if (moreOpen) animateSwapIn(moreRef.current, 200);
    onLayoutChanged?.();
  }, [moreOpen, onLayoutChanged]);

  const openZonesModal = () => {
    const dlg = zonesDialogRef.current;
    if (!dlg || dlg.open) return;
    dlg.showModal();
    animateModalPop(dlg);
  };

  const closeZonesModal = useCallback(() => {
    const dlg = zonesDialogRef.current;
    if (!dlg || !dlg.open || closingZonesRef.current) return;
    closingZonesRef.current = true;
    void animateModalExit(dlg).then(() => {
      if (dlg.open) dlg.close();
      closingZonesRef.current = false;
    });
  }, []);

  const openSheet = () => {
    const dlg = sheetDialogRef.current;
    if (!dlg || dlg.open) return;
    dlg.showModal();
    animateSheetEnter(dlg);
  };

  const closeSheet = useCallback(() => {
    const dlg = sheetDialogRef.current;
    if (!dlg || !dlg.open || closingSheetRef.current) return;
    closingSheetRef.current = true;
    void animateSheetExit(dlg).then(() => {
      if (dlg.open) dlg.close();
      closingSheetRef.current = false;
    });
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const onMqChange = () => {
      if (!mq.matches && sheetDialogRef.current?.open) {
        sheetDialogRef.current.close();
      }
    };
    mq.addEventListener('change', onMqChange);
    return () => mq.removeEventListener('change', onMqChange);
  }, []);

  useEffect(() => {
    return attachScrollProgress(scrollProgressRef.current);
  }, []);

  useEffect(() => {
    return attachSheetDragToDismiss(
      sheetDialogRef.current,
      sheetHandleRef.current,
      closeSheet
    );
  }, [closeSheet]);

  useEffect(() => {
    const group = quickGroupRef.current;
    const revealSelection = () => {
      const active = group?.querySelector<HTMLElement>('button[aria-pressed="true"]');
      if (!group || !active) return;
      const left = active.offsetLeft - 3;
      const right = active.offsetLeft + active.offsetWidth + 3;
      if (left < group.scrollLeft) group.scrollLeft = left;
      else if (right > group.scrollLeft + group.clientWidth) group.scrollLeft = right - group.clientWidth;
    };
    revealSelection();
    const instant = !quickMountedRef.current;
    quickMountedRef.current = true;
    animateSlidingIndicator(
      quickGroupRef.current,
      quickIndicatorRef.current,
      'button[aria-pressed="true"]',
      instant
    );
    const onResize = () => {
      revealSelection();
      animateSlidingIndicator(
        quickGroupRef.current,
        quickIndicatorRef.current,
        'button[aria-pressed="true"]',
        true
      );
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [filters.mode, otherPerson, counts.otherCount, counts.favCount, counts.bothCount, counts.freshCount]);

  useEffect(() => {
    const instant = !tiersMountedRef.current;
    tiersMountedRef.current = true;
    animateSlidingIndicator(
      tiersGroupRef.current,
      tiersIndicatorRef.current,
      'button[aria-pressed="true"]',
      instant
    );
    const onResize = () => {
      animateSlidingIndicator(
        tiersGroupRef.current,
        tiersIndicatorRef.current,
        'button[aria-pressed="true"]',
        true
      );
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [filters.tier, counts.tAll, counts.tStrict, counts.tFlex, counts.tDead]);

  const chips: Array<{ key: string; label: string; remove: () => void }> = [];
  for (const z of filters.selectedZones) {
    chips.push({
      key: `zone:${z}`,
      label: z,
      remove: () =>
        onChange({
          selectedZones: filters.selectedZones.filter((item) => item !== z),
        }),
    });
  }
  if (filters.query) {
    chips.push({
      key: 'query',
      label: filters.query,
      remove: () => onChange({ query: '' }),
    });
  }
  if (filters.tier !== 'activas') {
    chips.push({
      key: 'tier',
      label: { estrictas: 'Cumplen todo', flexibles: 'Les falta algo', inactivas: 'Inactivas' }[filters.tier],
      remove: () => onChange({ tier: 'activas' }),
    });
  }
  if (!filters.unlimited) {
    chips.push({
      key: 'budget',
      label: `Hasta ${formatMoney(filters.limit)}`,
      remove: () => onChange({ unlimited: true }),
    });
  }
  if (filters.services) {
    chips.push({
      key: 'services',
      label: 'Servicios',
      remove: () => onChange({ services: false }),
    });
  }
  if (filters.rooms) {
    chips.push({
      key: 'rooms',
      label: `${filters.rooms} hab.`,
      remove: () => onChange({ rooms: '' }),
    });
  }
  if (filters.hideDiscard) {
    chips.push({
      key: 'hideDiscard',
      label: 'Sin descartadas',
      remove: () => onChange({ hideDiscard: false }),
    });
  }
  for (const key of controls) {
    if (filters[key] !== defaults[key]) chips.push({
      key,
      label: filters[key] ? preferences[key] : 'Sin ' + preferences[key].toLowerCase(),
      remove: () => onChange({ [key]: defaults[key] }),
    });
  }
  if (filters.showExcluded && counts.excludedCount > 0) {
    chips.push({
      key: 'showExcluded',
      label: 'Con alerta de homicidios',
      remove: () => onChange({ showExcluded: false }),
    });
  }
  if (filters.showAvoided && counts.avoidedCount > 0) {
    chips.push({
      key: 'showAvoided',
      label: 'Con zonas evitadas',
      remove: () => onChange({ showAvoided: false }),
    });
  }
  if (filters.callState) {
    const label =
      filters.callState === 'contact'
        ? 'Contactadas'
        : CONTACT_LABELS[Number(filters.callState)] || '';
    if (label) {
      chips.push({
        key: 'callState',
        label,
        remove: () => onChange({ callState: '' }),
      });
    }
  }

  const toggleZone = (name: string) => {
    const exists = filters.selectedZones.includes(name);
    onChange({
      selectedZones: exists
        ? filters.selectedZones.filter((z) => z !== name)
        : [...filters.selectedZones, name],
    });
  };

  const moreCount =
    Number(filters.services) +
    Number(filters.hideDiscard) +
    Number(Boolean(filters.rooms)) +
    Number(Boolean(filters.callState)) +
    controls.filter((key) => filters[key] !== defaults[key]).length +
    Number(filters.showExcluded && counts.excludedCount > 0) +
    Number(filters.showAvoided && counts.avoidedCount > 0);

  const sortSelect = (
      <select
        aria-label="Ordenar por"
        value={String(filters.sortIndex)}
        onChange={(e) => onChange({ sortIndex: Number(e.target.value) })}
      >
        <option value="0">Orden: ajuste</option>
        <option value="1">Orden: precaución</option>
        <option value="2">Orden: precio</option>
        <option value="3">Orden: recientes</option>
        <option value="4">Orden: favoritas</option>
      </select>
  );

  const secondaryControls = () => (
    <>
      <label className="toggle-chip" data-checked={filters.services}>
        <input
          type="checkbox"
          checked={filters.services}
          onChange={(e) => onChange({ services: e.target.checked })}
        />
        Incluye servicios
      </label>

      <label className="toggle-chip" data-checked={filters.hideDiscard}>
        <input
          type="checkbox"
          checked={filters.hideDiscard}
          onChange={(e) => {
            const checked = e.target.checked;
            onChange({
              hideDiscard: checked,
              ...(checked && filters.callState === '4' ? { callState: '' } : {}),
            });
          }}
        />
        Ocultar descartadas
      </label>

      <fieldset className="zone-safety">
        <legend>Qué zonas mostrar</legend>
      {controls.map(key => (
        <label className="toggle-chip" data-checked={filters[key]} key={key}>
          <input type="checkbox" checked={filters[key]} onChange={e => onChange({ [key]: e.target.checked })} />
          {preferences[key]}
        </label>
      ))}
      {counts.excludedCount > 0 && (
        <label
          className="toggle-chip"
          data-checked={filters.showExcluded}
          title="Incluye las alertas fuertes, incluso si la ubicación es incierta"
        >
          <input
            type="checkbox"
            checked={filters.showExcluded}
            onChange={(e) => onChange({ showExcluded: e.target.checked })}
          />
          Con alerta de homicidios ({counts.excludedCount})
        </label>
      )}

      {counts.avoidedCount > 0 && (
        <label className="toggle-chip" data-checked={filters.showAvoided}>
          <input
            type="checkbox"
            checked={filters.showAvoided}
            onChange={(e) => onChange({ showAvoided: e.target.checked })}
          />
          Zonas que evitan ({counts.avoidedCount})
        </label>
      )}
      </fieldset>

      <select
        aria-label="Cuartos"
        value={filters.rooms}
        onChange={(e) => onChange({ rooms: e.target.value })}
      >
        <option value="">Cuartos: todos</option>
        {roomOptions.map((n) => (
          <option key={n} value={n}>
            Cuartos: {n}
          </option>
        ))}
      </select>

      <select
        aria-label="Estado de contacto"
        value={filters.callState}
        onChange={(e) => {
          const val = e.target.value;
          onChange({
            callState: val,
            ...(val === '4' ? { hideDiscard: false } : {}),
          });
        }}
      >
        <option value="">Contacto: todos</option>
        {CONTACT_LABELS.map((s, i) => (
          <option key={s} value={String(i)}>
            Contacto: {s}
          </option>
        ))}
        <option value="contact">Contacto: ya les escribimos</option>
      </select>
    </>
  );

  const renderFilterControls = (inSheet = false) => (
    <div className={inSheet ? 'sheet-filters' : 'row filters-row'}>
      <div
        ref={inSheet ? undefined : tiersGroupRef}
        className={`group${inSheet ? '' : ' has-indicator'}`}
        id={inSheet ? undefined : 'tiers'}
        role="group"
        aria-label="Sección de coincidencia"
      >
        {!inSheet && (
          <span
            ref={tiersIndicatorRef}
            className="pill-indicator"
            aria-hidden="true"
          />
        )}
        {(
          [
            ['activas', 'Cualquiera', counts.tAll],
            ['estrictas', 'Cumplen todo', counts.tStrict],
            ['flexibles', 'Les falta algo', counts.tFlex],
            ['inactivas', 'Inactivas', counts.tDead],
          ] as Array<[TierFilter, string, number]>
        ).map(([tier, label, count]) => (
          <button
            key={tier}
            type="button"
            aria-pressed={filters.tier === tier}
            onClick={() => onChange({ tier })}
          >
            {label} <span>{count}</span>
          </button>
        ))}
      </div>

      <button
        id={inSheet ? undefined : 'zoneBtn'}
        type="button"
        onClick={openZonesModal}
      >
        <MapPin size={16} aria-hidden="true" />
        <span>
          {filters.selectedZones.length
            ? `Zonas · ${filters.selectedZones.length}`
            : 'Zona'}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>

      <div className="row budget">
        <label htmlFor={inSheet ? 'limit-m' : 'limit'}>Máx. ₡</label>
        <input
          type="number"
          id={inSheet ? 'limit-m' : 'limit'}
          min={0}
          max={385000}
          value={filters.limit}
          disabled={filters.unlimited}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val)) {
              onChange({
                limit: Math.min(385000, Math.max(0, val)),
                unlimited: false,
              });
            }
          }}
        />
        <input
          type="range"
          aria-label="Presupuesto máximo en colones"
          min={0}
          max={385000}
          step={5000}
          value={filters.limit}
          disabled={filters.unlimited}
          onChange={(e) =>
            onChange({ limit: Number(e.target.value), unlimited: false })
          }
        />
        <label className="toggle-chip" data-checked={filters.unlimited}>
          <input
            type="checkbox"
            checked={filters.unlimited}
            onChange={(e) => onChange({ unlimited: e.target.checked })}
          />
          Sin límite
        </label>
      </div>

      {sortSelect}
      {inSheet ? secondaryControls() : (
        <button
          type="button"
          className="more-toggle"
          aria-expanded={moreOpen}
          aria-controls="more-filters"
          onClick={toggleMore}
        >
          {moreCount ? `Más filtros (${moreCount} ${moreCount === 1 ? 'activo' : 'activos'})` : 'Más filtros'}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );

  const handleBackdropClick = (
    e: React.MouseEvent<HTMLDialogElement>,
    ref: React.RefObject<HTMLDialogElement | null>,
    closeFn: () => void
  ) => {
    const dlg = ref.current;
    if (!dlg || e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    ) {
      closeFn();
    }
  };

  return (
    <>
      <div className="sticky">
        <div className="wrap">
          <div className="row top">
            <label className="input">
              <Search size={18} aria-hidden="true" />
              <input
                ref={searchInputRef}
                id="query"
                type="search"
                value={filters.query}
                onChange={(e) => onChange({ query: e.target.value })}
                placeholder="Buscar zona, seguridad, notas…"
                aria-label="Buscar propiedades"
              />
              {filters.query ? (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Limpiar búsqueda"
                  onClick={() => {
                    onChange({ query: '' });
                    searchInputRef.current?.focus();
                  }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              ) : (
                <kbd className="kbd-hint" aria-hidden="true">
                  /
                </kbd>
              )}
            </label>
            <div
              ref={quickGroupRef}
              className="group has-indicator"
              id="quick"
              aria-label="Selección de anuncios"
            >
              <span
                ref={quickIndicatorRef}
                className="pill-indicator"
                aria-hidden="true"
              />
              <button
                type="button"
                aria-pressed={filters.mode === 'all'}
                onClick={() => onChange({ mode: 'all' })}
              >
                Todas
              </button>
              <button
                type="button"
                aria-pressed={filters.mode === 'only'}
                onClick={() => onChange({ mode: 'only' })}
              >
                Mis favoritas <span>{counts.favCount}</span>
              </button>
              <button
                type="button"
                aria-pressed={filters.mode === 'other'}
                title={`Solo favoritas de ${otherPerson} que todavía no marcaste`}
                onClick={() => onChange({ mode: 'other' })}
              >
                De {otherPerson} <span>{counts.otherCount}</span>
              </button>
              <button
                type="button"
                aria-pressed={filters.mode === 'both'}
                onClick={() => onChange({ mode: 'both' })}
              >
                Ambos <span>{counts.bothCount}</span>
              </button>
              <button
                type="button"
                aria-pressed={filters.mode === 'fresh'}
                title="Hoy y los dos días anteriores · Costa Rica"
                onClick={() => onChange({ mode: 'fresh' })}
              >
                Agregadas <span>{counts.freshCount}</span>
              </button>
            </div>
            <button
              type="button"
              className="mobile"
              id="openFilters"
              aria-label="Filtros y orden"
              onClick={openSheet}
            >
              <SlidersHorizontal size={18} aria-hidden="true" />
              {chips.length > 0 && (
                <span className="filter-count">{chips.length}</span>
              )}
            </button>
          </div>

          <div className="desktop-filters">
            {renderFilterControls(false)}
            {moreOpen && (
              <div ref={moreRef} id="more-filters" className="row filters-row more-filters">
                {secondaryControls()}
              </div>
            )}
          </div>

          {chips.length > 0 && (
            <div id="chips" className="row">
              {chips.map((c) => (
                <button key={c.key} type="button" onClick={c.remove}>
                  {c.label} <X size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div ref={scrollProgressRef} className="scroll-progress" aria-hidden="true" />
      </div>

      <dialog
        ref={zonesDialogRef}
        className="zones-dialog"
        aria-label="Zonas"
        onCancel={(e) => {
          e.preventDefault();
          closeZonesModal();
        }}
        onClick={(e) => handleBackdropClick(e, zonesDialogRef, closeZonesModal)}
      >
        <h2>Cantones y zonas</h2>
        <div id="areas">
          {zoneOptions.map((z) => (
            <label key={z.name} className={z.parent ? 'row zone-child' : 'row'}>
              <input
                type="checkbox"
                checked={filters.selectedZones.includes(z.name)}
                onChange={() => toggleZone(z.name)}
              />
              <span>{z.parent ? `↳ ${z.name}` : z.name}</span>
              <small>{z.count}</small>
            </label>
          ))}
        </div>
        <div className="zones-actions">
          {filters.selectedZones.length > 0 && (
            <button
              type="button"
              className="clear"
              onClick={() => onChange({ selectedZones: [] })}
            >
              Limpiar zonas
            </button>
          )}
          <button
            type="button"
            className="primary"
            onClick={closeZonesModal}
          >
            Listo
          </button>
        </div>
      </dialog>

      <dialog
        ref={sheetDialogRef}
        id="sheet"
        aria-label="Filtros y orden"
        onCancel={(e) => {
          e.preventDefault();
          closeSheet();
        }}
        onClick={(e) => handleBackdropClick(e, sheetDialogRef, closeSheet)}
      >
        <div ref={sheetHandleRef} className="sheet-handle-zone" aria-hidden="true">
          <span className="sheet-handle" />
        </div>
        <div className="row between">
          <h2>Filtros y orden</h2>
          <button
            type="button"
            className="primary"
            onClick={closeSheet}
          >
            Ver {resultCount} {resultCount === 1 ? 'resultado' : 'resultados'}
          </button>
        </div>
        {renderFilterControls(true)}
      </dialog>
    </>
  );
}

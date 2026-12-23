'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, RotateCcw, Search } from 'lucide-react';
import {
  animateCardReveal,
  animateGridEntrance,
  animateToastEnter,
  animateToastExit,
  animateToastProgress,
} from '@/lib/animations';
import {
  getCostaRicaClock,
  getCostaRicaDayUtc,
  isNewListing,
  norm,
  parseListing,
} from '@/lib/parser';
import {
  CALL_STATES,
  PEOPLE,
  type ParsedListing,
  type Person,
  type RawListing,
  type TrackingData,
} from '@/lib/types';
import { CONTACT_LABELS } from '@/lib/presentation';
import { controls, defaults, hiddenBy, readPreferences, reasons, type Precautions } from '@/lib/precaution';
import { securitySeverity } from '@/lib/security-model';
import { avoidKeyFor, type AvoidedZone } from '@/lib/avoid';
import { ComparisonModal } from './ComparisonModal';
import { ComparisonTray } from './ComparisonTray';
import type { FreshnessReport } from '@/lib/security-freshness';
import { DetailDrawer } from './DetailDrawer';
import { FilterBar, type FilterState } from './FilterBar';
import { HeaderBar } from './HeaderBar';
import { PropertyCard } from './PropertyCard';
import { StatsBar } from './StatsBar';

interface AlquileresAppProps {
  initialReadAt: string;
  initialAvoided: AvoidedZone[];
  initialListings: RawListing[];
  initialPhotos: Record<string, string[]>;
  initialError?: string | null;
  freshness?: FreshnessReport | null;
  freshnessNotice?: string | null;
}

const DEFAULT_FILTERS: FilterState = {
  query: '',
  mode: 'all',
  tier: 'activas',
  selectedZones: [],
  limit: 385000,
  unlimited: true,
  services: false,
  hideDiscard: false,
  ...defaults,
  rooms: '',
  callState: '',
  sortIndex: 1,
};

/** Filters that differ from the defaults. The sort order is not a filter. */
function countActiveFilters(f: FilterState): number {
  let n = 0;
  if (f.query.trim()) n++;
  if (f.mode !== DEFAULT_FILTERS.mode) n++;
  if (f.tier !== DEFAULT_FILTERS.tier) n++;
  n += f.selectedZones.length;
  if (!f.unlimited) n++;
  if (f.services) n++;
  if (f.hideDiscard) n++;
  n += controls.filter(key => f[key] !== defaults[key]).length;
  if (f.showExcluded) n++;
  if (f.showAvoided) n++;
  if (f.rooms) n++;
  if (f.callState) n++;
  return n;
}

function formatSyncTimestamp(date = new Date()): string {
  const c = getCostaRicaClock(date);
  return `Catálogo leído a las ${c.hour}:${c.minute}`;
}

export function AlquileresApp({
  initialReadAt,
  initialAvoided,
  initialListings,
  initialPhotos,
  initialError = null,
  freshness = null,
  freshnessNotice = null,
}: AlquileresAppProps) {
  const [rawListings, setRawListings] = useState<RawListing[]>(initialListings);
  const [photosMap, setPhotosMap] = useState<Record<string, string[]>>(initialPhotos);
  const [personIndex, setPersonIndex] = useState(0);
  const [avoidedZones, setAvoidedZones] = useState<AvoidedZone[]>(initialAvoided);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [visibleCount, setVisibleCount] = useState(24);
  // Use the server clock for both hydration and the cutoff date of this catalog.
  const [readAt, setReadAt] = useState(() => new Date(initialReadAt));
  const [statusText, setStatusText] = useState(() => formatSyncTimestamp(readAt));
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [savingCount, setSavingCount] = useState(0);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    version: number;
    message: string;
    durationMs: number;
    undo?: () => void;
  } | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastRef = useRef<HTMLDivElement | null>(null);
  const toastBarRef = useRef<HTMLSpanElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const toastVersion = useRef(0);
  const dismissToast = useCallback(() => {
    const version = toastVersion.current;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const el = toastRef.current;
    if (el) {
      void animateToastExit(el).then(() => {
        if (version === toastVersion.current) setToast(null);
      });
    } else {
      setToast(null);
    }
  }, []);

  const showToast = useCallback(
    (message: string, undo?: () => void) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastVersion.current++;
      const durationMs = undo ? 5000 : 3000;
      setToast({ version: toastVersion.current, message, durationMs, undo });
      toastTimerRef.current = setTimeout(() => {
        dismissToast();
      }, durationMs);
    },
    [dismissToast]
  );

  useEffect(() => {
    const currentTheme = document.documentElement.dataset.theme;
    setTheme(currentTheme === 'dark' ? 'dark' : 'light');
    try {
      const savedPerson = sessionStorage.getItem('alquileres.person');
      if (savedPerson === 'Brenda') setPersonIndex(1);
    } catch {
      // ignore storage failure
    }
    try {
      const prefs = readPreferences(localStorage.getItem('alquileres.c2.precaution'));
      setFilters(prev => ({ ...prev, ...prefs }));
      const savedSort = localStorage.getItem('alquileres.c2.sortIndex');
      if (savedSort !== null) {
        const parsed = Number(savedSort);
        if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 4) {
          setFilters((prev) => ({ ...prev, sortIndex: parsed }));
        }
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.key === '/' &&
        !document.querySelector('dialog[open]') &&
        !target?.matches('input,select,textarea')
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshData = useCallback(async () => {
    if (savingCount > 0) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [listingsRes, photosRes, avoidedRes] = await Promise.all([
        fetch('/api/listings', { cache: 'no-store' }),
        fetch('/api/photos', { cache: 'no-store' }),
        fetch('/api/zonas-evitadas', { cache: 'no-store' }),
      ]);
      const avoided = await avoidedRes.json();
      if (!avoidedRes.ok || !avoided.ok || !Array.isArray(avoided.zonas)) throw new Error('Zonas no disponibles');
      setAvoidedZones(avoided.zonas);
      if (!listingsRes.ok) throw new Error(`HTTP ${listingsRes.status}`);
      const listingsJson = (await listingsRes.json()) as {
        ok: boolean;
        listings: RawListing[];
        updatedAt: string;
      };
      if (listingsJson.ok && Array.isArray(listingsJson.listings)) {
        setReadAt(new Date(listingsJson.updatedAt));
        setRawListings(listingsJson.listings);
      }
      if (photosRes.ok) {
        const photosJson = (await photosRes.json()) as {
          ok: boolean;
          photos: Record<string, string[]>;
        };
        if (photosJson.ok && photosJson.photos) {
          setPhotosMap(photosJson.photos);
        }
      }
      setStatusText(formatSyncTimestamp(new Date(listingsJson.updatedAt)));
    } catch {
      setErrorMsg('No se pudo actualizar. Intentá de nuevo con el botón Actualizar.');
    } finally {
      setLoading(false);
    }
  }, [savingCount]);

  useEffect(() => {
    const id = setInterval(() => {
      if (
        !document.hidden &&
        !document.querySelector('dialog[open]') &&
        savingCount === 0
      ) {
        void refreshData();
      }
    }, 60000);
    return () => clearInterval(id);
  }, [refreshData, savingCount]);

  const parsedListings = useMemo(
    () => rawListings.map((r, i) => parseListing(r, i, readAt)),
    [rawListings, readAt]
  );

  const todayUtc = getCostaRicaDayUtc(readAt);

  const applyTrackingToRaw = useCallback((t: TrackingData) => {
    setRawListings((prev) =>
      prev.map((row) =>
        row.id_hash === t.id_hash
          ? {
              ...row,
              favorito: t.favorito_luis || t.favorito_brenda ? 'SI' : 'NO',
              favorito_luis: t.favorito_luis ? 'SI' : 'NO',
              favorito_brenda: t.favorito_brenda ? 'SI' : 'NO',
              nota_luis: t.nota_luis,
              nota_brenda: t.nota_brenda,
              estado_llamada: t.estado_llamada || row.estado_llamada,
            }
          : row
      )
    );
  }, []);

  const patchTracking = useCallback(
    async (
      listing: ParsedListing,
      payload:
        | { key: 'favorito'; value: boolean }
        | { key: 'estado_llamada'; value: string }
        | { key: 'nota'; value: string; anterior: string },
      actor: Person = PEOPLE[personIndex]
    ): Promise<{ ok: boolean; error?: string }> => {
      setSavingCount((n) => n + 1);
      setStatusText('Guardando cambios…');
      setErrorMsg(null);
      try {
        const res = await fetch(
          `/api/tracking/${encodeURIComponent(listing.id)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ persona: actor, ...payload }),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          tracking?: TrackingData;
          currentNote?: string;
        };
        if (res.status === 409 && payload.key === 'nota' && typeof data.currentNote === 'string') {
          const { currentNote } = data;
          const key = actor === 'Luis' ? 'nota_luis' : 'nota_brenda';
          setRawListings((rows) => rows.map((row) =>
            row.id_hash === listing.id ? { ...row, [key]: currentNote } : row
          ));
          if (currentNote === payload.value) {
            setStatusText('Cambios guardados');
            return { ok: true };
          }
          setStatusText('Revisá los cambios de la nota');
          return { ok: false, error: 'Otra sesión modificó la nota.' };
        }
        if (!res.ok || !data.ok || !data.tracking) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        applyTrackingToRaw(data.tracking);
        setStatusText('Cambios guardados');
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'No se pudo confirmar el cambio.';
        setErrorMsg(message);
        setStatusText(formatSyncTimestamp());
        return { ok: false, error: message };
      } finally {
        setSavingCount((n) => Math.max(0, n - 1));
      }
    },
    [applyTrackingToRaw, personIndex]
  );

  const isFavFor = useCallback(
    (p: ParsedListing, idx: number) => (idx === 0 ? p.favLuis : p.favBrenda),
    []
  );

  const avoidedKeys = useMemo(
    () => new Set(avoidedZones.map((z) => z.key)),
    [avoidedZones]
  );
  const isAvoided = useCallback(
    (p: ParsedListing) => avoidedKeys.has(avoidKeyFor(p).key),
    [avoidedKeys]
  );

  const handleToggleAvoid = useCallback(
    async (p: ParsedListing) => {
      const { key, label } = avoidKeyFor(p);
      const value = !avoidedKeys.has(key);
      const persona = PEOPLE[personIndex];
      const prev = avoidedZones;
      setAvoidedZones((zs) =>
        value ? [...zs, { key, label, marcadoPor: persona }] : zs.filter((z) => z.key !== key)
      );
      try {
        const res = await fetch('/api/zonas-evitadas', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, label, persona, value }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        showToast(
          value
            ? `${label}: marcada como zona que prefieren evitar`
            : `${label}: ya no está marcada`
        );
      } catch {
        setAvoidedZones(prev);
        setErrorMsg('No se pudo guardar la marca de la zona. Intentá de nuevo.');
      }
    },
    [avoidedKeys, avoidedZones, personIndex, showToast]
  );
  const isMatched = useCallback(
    (p: ParsedListing) => p.favLuis && p.favBrenda,
    []
  );
  const getVotesLabel = useCallback(
    (p: ParsedListing) =>
      p.favLuis && p.favBrenda
        ? 'Ambos'
        : p.favLuis
          ? 'Luis'
          : p.favBrenda
            ? 'Brenda'
            : 'Sin votos',
    []
  );
  const getCallState = useCallback(
    (p: ParsedListing) => Math.max(0, p.initialState),
    []
  );
  const getNote = useCallback(
    (p: ParsedListing, idx: number) => (idx === 0 ? p.notaLuis : p.notaBrenda),
    []
  );

  const zoneOptions = useMemo(() => {
    // Cantones primero; los distritos sueltos (San Pedro, Sabanilla) van
    // debajo de su cantón para que el menú no mezcle niveles.
    const counts = new Map<string, number>();
    const parentOf = new Map<string, string>();
    for (const p of parsedListings) {
      const [canton, ...districts] = p.zones;
      for (const z of p.zones) {
        counts.set(z, (counts.get(z) || 0) + 1);
      }
      for (const d of districts) parentOf.set(d, canton);
    }
    const byName = (a: string, b: string) => a.localeCompare(b, 'es');
    const cantons = [...counts.keys()].filter((z) => !parentOf.has(z)).sort(byName);
    const out: Array<{ name: string; count: number; parent?: string }> = [];
    for (const c of cantons) {
      out.push({ name: c, count: counts.get(c) || 0 });
      const kids = [...parentOf.entries()]
        .filter(([, parent]) => parent === c)
        .map(([d]) => d)
        .sort(byName);
      for (const d of kids) out.push({ name: d, count: counts.get(d) || 0, parent: c });
    }
    return out;
  }, [parsedListings]);

  const roomOptions = useMemo(() => {
    return [...new Set(parsedListings.map((p) => p.raw.cuartos).filter(Boolean))].sort(
      (a, b) => Number(a) - Number(b)
    );
  }, [parsedListings]);

  const counts = useMemo(() => {
    let tAll = 0;
    let tStrict = 0;
    let tFlex = 0;
    let tDead = 0;
    let favCount = 0;
    let otherCount = 0;
    let bothCount = 0;
    let freshCount = 0;
    let contactedCount = 0;
    let visitCount = 0;
    let excludedCount = 0;
    let avoidedCount = 0;

    for (const p of parsedListings) {
      if (isNewListing(p, todayUtc)) freshCount++;
      if (p.inactive) {
        tDead++;
        continue;
      }
      tAll++;
      if (p.security.excluded) excludedCount++;
      if (isAvoided(p)) avoidedCount++;
      if (p.tier === 'FLEXIBLE') tFlex++;
      else tStrict++;
      if (isFavFor(p, personIndex)) favCount++;
      else if (isFavFor(p, 1 - personIndex)) otherCount++;
      if (isMatched(p)) bothCount++;
      const s = getCallState(p);
      if (s > 0 && s < 4) contactedCount++;
      if (s === 3) visitCount++;
    }

    return {
      tAll,
      tStrict,
      tFlex,
      tDead,
      favCount,
      otherCount,
      bothCount,
      freshCount,
      contactedCount,
      visitCount,
      excludedCount,
      avoidedCount,
    };
  }, [parsedListings, personIndex, todayUtc, isFavFor, isMatched, getCallState, isAvoided]);

  const { filtered, hidden } = useMemo(() => {
    const hidden = new Map<keyof Precautions, number>();
    const q = norm(filters.query);
    const term = /^[+\d -]+$/.test(q) ? q.replace(/\D/g, '') : q;
    const maxPrice = filters.unlimited ? Infinity : filters.limit;

    const list = parsedListings.filter((p) => {
      const tierOk =
        filters.tier === 'inactivas'
          ? p.inactive
          : !p.inactive &&
            (filters.tier === 'activas' ||
              (filters.tier === 'estrictas'
                ? p.tier === 'ESTRICTA'
                : p.tier === 'FLEXIBLE'));
      if (!tierOk) return false;
      if (filters.mode === 'only' && !isFavFor(p, personIndex)) return false;
      if (filters.mode === 'other' && (isFavFor(p, personIndex) || !isFavFor(p, 1 - personIndex))) {
        return false;
      }
      if (filters.mode === 'both' && !isMatched(p)) return false;
      if (filters.mode === 'fresh' && !isNewListing(p, todayUtc)) return false;
      if (filters.rooms && p.raw.cuartos !== filters.rooms) return false;
      if (filters.hideDiscard && getCallState(p) === 4) return false;
      if (p.price > maxPrice) return false;
      if (
        filters.selectedZones.length > 0 &&
        !p.zones.some((z) => filters.selectedZones.includes(z))
      ) {
        return false;
      }
      if (filters.services && !p.included) return false;
      if (filters.callState) {
        const s = getCallState(p);
        if (filters.callState === 'contact') {
          if (![1, 2, 3].includes(s)) return false;
        } else if (s !== Number(filters.callState)) {
          return false;
        }
      }
      if (
        term &&
        !p.search.includes(term) &&
        !norm(`${p.notaLuis} ${p.notaBrenda}`).includes(term)
      ) {
        return false;
      }
      const reason = hiddenBy(p.security, isAvoided(p), filters);
      if (reason) hidden.set(reason, (hidden.get(reason) ?? 0) + 1);
      return !reason;
    });

    list.sort((a, b) => {
      const secOrder = securitySeverity(a.security) - securitySeverity(b.security);
      const primary = [
        b.score - a.score,
        secOrder,
        a.price - b.price,
        b.time - a.time,
        Number(isFavFor(b, personIndex)) - Number(isFavFor(a, personIndex)),
      ][filters.sortIndex];
      return (
        primary ||
        b.score - a.score ||
        secOrder ||
        a.price - b.price ||
        b.time - a.time ||
        a.id.localeCompare(b.id)
      );
    });

    return { filtered: list, hidden };
  }, [parsedListings, filters, personIndex, todayUtc, isFavFor, isMatched, getCallState, isAvoided]);

  const visibleItems = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= filtered.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => prev + 16);
        }
      },
      { rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, filtered.length]);

  const updateFilters = (patch: Partial<FilterState>) => {
    if (controls.some(k => patch[k] !== undefined)) {
      try {
        const next = { ...filters, ...patch };
        localStorage.setItem('alquileres.c2.precaution', JSON.stringify({ version: 2, ...Object.fromEntries(controls.map(k => [k, next[k]])) }));
      } catch { /* Session-only when storage is unavailable. */ }
    }
    if (patch.sortIndex !== undefined) {
      try {
        localStorage.setItem('alquileres.c2.sortIndex', String(patch.sortIndex));
      } catch {
        // ignore
      }
    }
    setFilters((prev) => ({ ...prev, ...patch }));
    setVisibleCount(24);
  };

  const activeFilterCount = countActiveFilters(filters);

  const resetFilters = () => {
    updateFilters({ ...DEFAULT_FILTERS, sortIndex: filters.sortIndex });
    setVisibleCount(24);
  };

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('buscachozas.theme', next);
      } catch {
        // ignore storage failure
      }
      return next;
    });
  };

  const handlePersonChange = (nextPerson: Person) => {
    const idx = PEOPLE.indexOf(nextPerson);
    setPersonIndex(idx >= 0 ? idx : 0);
    try {
      sessionStorage.setItem('alquileres.person', nextPerson);
    } catch {
      // ignore
    }
    showToast(`Perfil activo · ${nextPerson}`);
  };

  const handleToggleFav = async (p: ParsedListing) => {
    const actor = PEOPLE[personIndex];
    const nextVal = !isFavFor(p, personIndex);
    setRawListings((prev) =>
      prev.map((row) =>
        row.id_hash === p.id
          ? {
              ...row,
              ...(personIndex === 0
                ? { favorito_luis: nextVal ? 'SI' : 'NO' }
                : { favorito_brenda: nextVal ? 'SI' : 'NO' }),
            }
          : row
      )
    );
    const res = await patchTracking(
      p,
      { key: 'favorito', value: nextVal },
      actor
    );
    if (!res.ok) {
      void refreshData();
    } else if (!nextVal) {
      const message = isFavFor(p, 1 - personIndex)
        ? `Sigue en las favoritas de ${PEOPLE[1 - personIndex]}`
        : 'Eliminada de tus favoritas';
      showToast(message, () => {
        void patchTracking(p, { key: 'favorito', value: true }, actor);
      });
    } else {
      showToast(isFavFor(p, 1 - personIndex) ? '¡A ambos les gusta!' : 'Guardada en tus favoritas');
    }
  };

  const handleChangeCallState = async (p: ParsedListing, stateIndex: number) => {
    const stateLabel = CALL_STATES[stateIndex] || 'Pendiente';
    setRawListings((prev) =>
      prev.map((row) =>
        row.id_hash === p.id ? { ...row, estado_llamada: stateLabel } : row
      )
    );
    const res = await patchTracking(p, {
      key: 'estado_llamada',
      value: stateLabel,
    });
    if (!res.ok) {
      setRawListings((rows) => rows.map((row) =>
        row.id_hash === p.id ? { ...row, estado_llamada: p.raw.estado_llamada } : row
      ));
      void refreshData();
    } else {
      const previous = CALL_STATES[getCallState(p)];
      showToast(`Estado actualizado · ${CONTACT_LABELS[stateIndex]}`, () => {
        void patchTracking(p, { key: 'estado_llamada', value: previous });
      });
    }
  };

  const handleCopyPhone = async (phone506: string) => {
    try {
      await navigator.clipboard.writeText(`+${phone506}`);
      showToast('✓ Teléfono copiado');
    } catch {
      showToast(`Copia el número: +${phone506}`);
    }
  };

  const handleToggleCompare = (p: ParsedListing) => {
    setCompareIds((prev) => {
      if (prev.includes(p.id)) return prev.filter((id) => id !== p.id);
      if (prev.length >= 4) {
        showToast('Podés comparar hasta cuatro propiedades.');
        return prev;
      }
      return [...prev, p.id];
    });
  };

  const currentListing = useMemo(
    () => (currentId ? parsedListings.find((p) => p.id === currentId) || null : null),
    [currentId, parsedListings]
  );

  const currentFilteredIdx = currentListing
    ? filtered.findIndex((p) => p.id === currentListing.id)
    : -1;

  const comparedItems = useMemo(
    () =>
      compareIds
        .map((id) => parsedListings.find((p) => p.id === id))
        .filter((x): x is ParsedListing => Boolean(x)),
    [compareIds, parsedListings]
  );

  const activeStats = [
    filters.tier === 'activas',
    filters.mode === 'only',
    filters.callState === 'contact',
    filters.callState === '3',
  ];

  const filterAnimKey = useMemo(
    () =>
      JSON.stringify([
        filters.query,
        filters.mode,
        filters.tier,
        filters.selectedZones,
        filters.limit,
        filters.unlimited,
        filters.services,
        filters.hideDiscard,
        filters.rooms,
        filters.callState,
        filters.sortIndex, filters.showExcluded, filters.showAvoided, ...controls.map(k => filters[k]),
      ]),
    [filters]
  );

  useEffect(() => {
    return animateGridEntrance(gridRef.current);
  }, [filterAnimKey]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof IntersectionObserver === 'undefined') return;
    const unrevealed = Array.from(
      grid.querySelectorAll<HTMLElement>('article:not([data-revealed="1"])')
    );
    if (!unrevealed.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            obs.unobserve(el);
            animateCardReveal(el);
          }
        }
      },
      { rootMargin: '40px 0px' }
    );
    for (const el of unrevealed) obs.observe(el);
    return () => obs.disconnect();
  }, [visibleItems.length, filterAnimKey]);

  useEffect(() => {
    if (!toast) return;
    const enterAnim = animateToastEnter(toastRef.current);
    const barAnim = animateToastProgress(toastBarRef.current, toast.durationMs);
    return () => {
      enterAnim?.cancel();
      barAnim?.cancel();
    };
  }, [toast, !!currentListing]);

  const toastContent = toast && (
    <div key={toast.version} ref={toastRef} id="toast" className="row" role="status">
      <span>{toast.message}</span>
      {toast.undo && (
        <button
          type="button"
          onClick={(event) => {
            event.currentTarget.disabled = true;
            dismissToast();
            toast.undo?.();
          }}
        >
          Deshacer
        </button>
      )}
      <span ref={toastBarRef} className="toast-progress" aria-hidden="true" />
    </div>
  );

  return (
    <div className={comparedItems.length > 0 ? 'has-tray' : undefined}>
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}
      >
        <defs>
          <linearGradient id="matchHeartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ff4d8d" />
            <stop offset="52%" stopColor="#f472b6" />
            <stop offset="100%" stopColor="#02c2e2" />
          </linearGradient>
        </defs>
      </svg>
      <HeaderBar
        statusText={statusText}
        person={PEOPLE[personIndex]}
        theme={theme}
        loading={loading}
        hasListings={parsedListings.length > 0}
        onPersonChange={handlePersonChange}
        onToggleTheme={handleToggleTheme}
        onRefresh={() => void refreshData()}
      />

      {errorMsg && (
        <div className="alert-banner warn" role="alert">
          {errorMsg}
        </div>
      )}

      {freshnessNotice && (
        <div className="alert-banner data-notice" role="status">
          {freshnessNotice}
        </div>
      )}

      <main>
        <StatsBar
          activeCount={counts.tAll}
          favoriteCount={counts.favCount}
          contactedCount={counts.contactedCount}
          visitCount={counts.visitCount}
          activeStats={activeStats}
          onStatClick={(idx) => {
            if (idx === 0) updateFilters({ tier: 'activas' });
            else if (idx === 1) updateFilters({ mode: activeStats[1] ? 'all' : 'only' });
            else updateFilters({ callState: activeStats[idx] ? '' : idx === 2 ? 'contact' : '3' });
          }}
        />

        <FilterBar
          filters={filters}
          zoneOptions={zoneOptions}
          roomOptions={roomOptions}
          counts={counts}
          resultCount={filtered.length}
          otherPerson={PEOPLE[1 - personIndex]}
          searchInputRef={searchInputRef}
          onChange={updateFilters}
        />

        <div className="wrap">
          <div className="row between" id="results">
            <h2 id="total" role="status">
              {filtered.length} {filtered.length === 1 ? 'resultado' : 'resultados'}
            </h2>
            {activeFilterCount > 0 && (
              <button type="button" className="clear" onClick={resetFilters}>
                <RotateCcw size={16} aria-hidden="true" /> Limpiar filtros ({activeFilterCount})
              </button>
            )}
          </div>
          <div className="precaution-summary">
            <p>«Estricta» y «Flexible» miden el ajuste al alquiler. Los datos del distrito no garantizan la seguridad de la vivienda.</p>
            {hidden.size > 0 && <div className="precaution-reasons">
              <strong>{[...hidden.values()].reduce((n, x) => n + x, 0)} ocultas</strong>
              {Array.from(hidden, ([key, n]) => <span key={key}>{reasons[key]} · {n}</span>)}
            </div>}
          </div>

          {filtered.length > 0 ? (
            <>
              <div ref={gridRef} className="grid" id="grid">
                {visibleItems.map((p) => (
                  <PropertyCard
                    key={p.id}
                    listing={p}
                    photos={photosMap[p.id] || []}
                    personIndex={personIndex}
                    todayUtc={todayUtc}
                    isFav={isFavFor(p, personIndex)}
                    isOtherFav={isFavFor(p, 1 - personIndex)}
                    isMatched={isMatched(p)}
                    callStateIndex={getCallState(p)}
                    isCompared={compareIds.includes(p.id)}
                    isAvoided={isAvoided(p)}
                    onToggleFav={(item) => void handleToggleFav(item)}
                    onChangeCallState={(item, s) =>
                      void handleChangeCallState(item, s)
                    }
                    onCopyPhone={(phone) => void handleCopyPhone(phone)}
                    onOpenDetail={(item) => setCurrentId(item.id)}
                    onToggleCompare={handleToggleCompare}
                  />
                ))}
              </div>
              <div ref={sentinelRef} />
              {visibleCount < filtered.length && (
                <button
                  id="more"
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 16)}
                >
                  Cargar más <ChevronDown size={16} aria-hidden="true" />
                </button>
              )}
            </>
          ) : (
            <div id="empty" className="surface">
              <div className="big">
                <Search size={34} aria-hidden="true" />
              </div>
              <h2>
                {!parsedListings.length
                  ? 'Todavía no hay propiedades'
                  : filters.mode === 'only' && counts.favCount === 0
                    ? 'Marca el corazón para guardar favoritas'
                    : 'Sin resultados para estos filtros'}
              </h2>
              {parsedListings.length > 0 && activeFilterCount > 0 && (
                <p className="empty-hint">
                  {activeFilterCount === 1
                    ? 'Hay 1 filtro activo.'
                    : `Hay ${activeFilterCount} filtros activos.`}
                  {filters.query.trim() ? ` La búsqueda es «${filters.query.trim()}».` : ''}
                </p>
              )}
              <div className="empty-actions">
                {filters.query.trim() && activeFilterCount > 1 && (
                  <button type="button" onClick={() => updateFilters({ query: '' })}>
                    Quitar la búsqueda
                  </button>
                )}
                <button type="button" onClick={resetFilters}>
                  {activeFilterCount > 0 ? 'Limpiar todos los filtros' : 'Restablecer filtros'}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <DetailDrawer
        toast={toastContent}
        freshness={freshness}
        listing={currentListing}
        photos={currentListing ? photosMap[currentListing.id] || [] : []}
        positionText={
          currentFilteredIdx < 0
            ? 'Fuera del filtro'
            : `${currentFilteredIdx + 1} de ${filtered.length}`
        }
        canPrev={currentFilteredIdx > 0}
        canNext={
          currentFilteredIdx >= 0 && currentFilteredIdx < filtered.length - 1
        }
        personIndex={personIndex}
        isFav={currentListing ? isFavFor(currentListing, personIndex) : false}
        isOtherFav={
          currentListing ? isFavFor(currentListing, 1 - personIndex) : false
        }
        isMatched={currentListing ? isMatched(currentListing) : false}
        votesLabel={currentListing ? getVotesLabel(currentListing) : ''}
        myNote={currentListing ? getNote(currentListing, personIndex) : ''}
        otherNote={currentListing ? getNote(currentListing, 1 - personIndex) : ''}
        callStateIndex={currentListing ? getCallState(currentListing) : 0}
        isCompared={
          currentListing ? compareIds.includes(currentListing.id) : false
        }
        isAvoided={currentListing ? isAvoided(currentListing) : false}
        onToggleAvoid={(item) => void handleToggleAvoid(item)}
        onPrev={() => {
          if (currentFilteredIdx > 0) {
            setCurrentId(filtered[currentFilteredIdx - 1].id);
          }
        }}
        onNext={() => {
          if (
            currentFilteredIdx >= 0 &&
            currentFilteredIdx < filtered.length - 1
          ) {
            setCurrentId(filtered[currentFilteredIdx + 1].id);
          }
        }}
        onClose={() => setCurrentId(null)}
        onToggleFav={(item) => void handleToggleFav(item)}
        onToggleCompare={handleToggleCompare}
        onChangeCallState={(item, s) => void handleChangeCallState(item, s)}
        onCopyPhone={(phone) => void handleCopyPhone(phone)}
        onSaveNote={async (item, value, anterior) => {
          const res = await patchTracking(item, {
            key: 'nota',
            value,
            anterior,
          });
          if (res.ok) showToast('Nota guardada');
          else showToast('Nota sin guardar. Se conserva el borrador.');
          return res;
        }}
      />

      <ComparisonTray
        items={comparedItems}
        photosMap={photosMap}
        onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
        onCompare={() => setComparisonOpen(true)}
        onClear={() => setCompareIds([])}
      />

      <ComparisonModal
        open={comparisonOpen}
        items={comparedItems}
        photosMap={photosMap}
        getCallState={getCallState}
        getVotesLabel={getVotesLabel}
        getNote={getNote}
        onRemove={(id) => {
          setCompareIds((prev) => {
            const next = prev.filter((x) => x !== id);
            if (next.length < 2) setComparisonOpen(false);
            return next;
          });
        }}
        onInspect={(item) => setCurrentId(item.id)}
        onClose={() => setComparisonOpen(false)}
      />

      {!currentListing && toastContent}
    </div>
  );
}

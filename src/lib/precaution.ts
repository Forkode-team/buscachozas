import type { SecurityAssessment } from './security-model';

export const preferences = {
  showHigh: 'Precaución alta',
  showUnknown: 'Sin evidencia suficiente',
  showWeak: 'Datos de zona poco seguros',
} as const;
export const controls = Object.keys(preferences) as (keyof typeof preferences)[];
export const reasons = {
  showExcluded: 'Alerta fuerte de homicidios',
  showAvoided: 'Zona evitada',
  ...preferences,
};
export type Precautions = Record<keyof typeof reasons, boolean>;
export const defaults: Precautions = {
  showExcluded: false, showAvoided: false, showHigh: true, showUnknown: false, showWeak: false,
};

export function readPreferences(value: string | null) {
  const prefs = { ...defaults };
  try {
    const saved = JSON.parse(value || '{}');
    for (const key of controls) {
      // Old clients persisted false even when the user never touched the high-risk filter.
      if (key === 'showHigh' && saved?.version !== 2) continue;
      if (typeof saved?.[key] === 'boolean') prefs[key] = saved[key];
    }
  } catch { /* Keep protective defaults. */ }
  return prefs;
}

// Count each hidden listing once. Explicitly revealing lethal alerts never overrides avoided zones.
export function hiddenBy(a: SecurityAssessment, avoided: boolean, f: Precautions): keyof Precautions | null {
  if (avoided && !f.showAvoided) return 'showAvoided';
  if (a.excluded) return f.showExcluded ? null : 'showExcluded';
  if (a.slug === 'alta' && !f.showHigh) return 'showHigh';
  if (a.slug === 'sin' && !f.showUnknown) return 'showUnknown';
  if (a.confidence === 'Baja' && !f.showWeak) return 'showWeak';
  return null;
}

const HIDDEN_PHRASES: Record<keyof Precautions, (n: number) => string> = {
  showExcluded: (n) => `${n} con muchos homicidios`,
  showAvoided: (n) => `${n} en zonas que prefieren evitar`,
  showHigh: (n) => `${n} en zonas de precaución alta`,
  showUnknown: (n) => `${n} sin datos de la zona`,
  showWeak: (n) => `${n} con datos de zona poco seguros`,
};

/** «73 fichas ocultas: 61 con datos de zona poco seguros, 8 sin datos de la zona y 4 con muchos homicidios.» */
export function hiddenSummary(hidden: Map<keyof Precautions, number>): string {
  const entries = [...hidden].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (!total) return '';
  const parts = entries.map(([key, n]) => HIDDEN_PHRASES[key](n));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0];
  return `${total} ${total === 1 ? 'ficha oculta' : 'fichas ocultas'}: ${list}.`;
}

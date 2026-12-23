import type { SecurityAssessment } from './security-model';

export const preferences = {
  showHigh: 'Precaución alta',
  showUnknown: 'Sin evidencia suficiente',
  showWeak: 'Confianza baja',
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

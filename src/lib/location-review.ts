// Manual checks of the original ads on 2026-12-23. Never infer a precise district
// from a canton's name. Keep every plausible district when portal and ad disagree.
export const reviews: Record<string, { label: string; keys: string[]; evidence: string }> = {
  '7ebe7affce55': {
    label: 'Moravia (distrito sin confirmar)',
    keys: ['moravia|san vicente', 'moravia|san jeronimo', 'moravia|la trinidad'],
    evidence: 'Casa506 solo indica Moravia. El anuncio no confirma San Vicente.',
  },
  '6fb1ef225fff': {
    label: 'Sabanilla o Mercedes (distrito sin confirmar)',
    keys: ['montes de oca|sabanilla', 'montes de oca|mercedes'],
    evidence: 'MercadoTop indica Mercedes y el texto del anuncio dice Sabanilla.',
  },
  'd06f8148d8ff': {
    label: 'Sabana Sur o Sabanilla (ubicación contradictoria)',
    keys: ['san jose|mata redonda','montes de oca|sabanilla'],
    evidence: 'Anuntico indica Sabanilla, Montes de Oca, pero el título dice Sabana Sur.',
  },
  '11a8e81a0c94': {
    label: 'Rohrmoser (Pavas o Mata Redonda)',
    keys: ['san jose|pavas','san jose|mata redonda'],
    evidence: 'Encuentra24 indica Mata Redonda y la referencia de Favorita Sur corresponde a Pavas.',
  },
};

// A navigation category is a weak signal. Flag the mismatch without claiming that
// the rental belongs to the other district or adding it to the OIJ counts.
export const portalConflicts: Record<string, string> = {
  '0392c7d81305': 'El Porvenir de Desamparados figura en la categoría de Tres Ríos.',
  '6ae2fe635925': 'El Carmen de Guadalupe figura en la categoría de San Pedro de Montes de Oca.',
  'fd8db99d6073': 'Barrio Naciones Unidas figura en la categoría de Rohrmoser, Pavas y La Sabana.',
  '60296511fe87': 'Zapote figura en la categoría de Zona Norte. El cantón no se pudo confirmar.',
  'dc2ff99ba62b': 'Alto de Guadalupe figura en la categoría de Moravia.',
  '47bf8b2f965b': 'Purral figura en la categoría de Coronado.',
  '3f7d89390710': 'El portal solo indica Costa Rica y la categoría apunta a Curridabat.',
  '773f0eb89fd6': 'Sabanilla figura en la categoría de San Pedro de Montes de Oca.',
  '0ecd9e608ea4': 'El anuncio menciona tanto Sabanilla como San Pedro.',
  '70e020e04c6e': 'El enlace redirige a una categoría. No se pudo verificar el distrito.',
};

// Editorial notices are separate from OIJ counts. Retire when the month enters the model.
export const notices = [
  { key: 'curridabat|granadilla', date: '2026-12-05', subject: 'Homicidio reportado en Granadilla',
    sources: [
      { name: 'La Nación', url: 'https://www.nacion.com/sucesos/rina-dentro-de-una-casa-deja-a-un-joven-de-24-anos/52ZAPDZ57NGSHDZ6NJLS2DX4EQ/story/' },
      { name: 'CR Hoy', url: 'https://crhoy.com/nacionales/rina-dentro-de-casa-deja-a-hombre-muerto-en-curridabat/' },
    ] },
  { key: 'desamparados|los guido', date: '2026-10-31', subject: 'Agresión reportada en Los Guido',
    sources: [
      { name: 'CR Hoy', url: 'https://crhoy.com/nacionales/apunalan-a-hombre-en-la-cara-dentro-de-su-casa-en-los-guido/' },
    ] },
];

export function pendingNotices(keys: string[], cutoff: string, today: string) {
  return notices.filter(n => keys.includes(n.key) && n.date.slice(0, 7) > cutoff && n.date <= today);
}

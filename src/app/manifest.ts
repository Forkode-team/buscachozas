import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BuscaChozas · Costa Rica',
    short_name: 'BuscaChozas',
    description: 'Explorador y seguimiento compartido de alquileres independientes en Costa Rica.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0e1d29',
    theme_color: '#0e1d29',
    lang: 'es-CR',
  };
}

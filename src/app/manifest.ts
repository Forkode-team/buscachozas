import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Alquileres · Costa Rica',
    short_name: 'Alquileres CR',
    description: 'Explorador y seguimiento compartido de alquileres en Costa Rica.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0e1d29',
    theme_color: '#0e1d29',
    lang: 'es-CR',
  };
}

// Only return links to map destinations. Never copy an iframe's key or open it in the app.
export function mapsLink(text = ''): string {
  for (const match of text.matchAll(/https:\/\/[^\s<>"']+/gi)) {
    try {
      const u = new URL(match[0].replace(/[.,;!)\]]+$/, ''));
      if (u.username || u.password || u.port || u.searchParams.has('key')) continue;
      const h = u.hostname;
      if (h === 'maps.app.goo.gl' && /^\/[\w-]+\/?$/.test(u.pathname)) return u.href;
      if (h === 'goo.gl' && /^\/maps\/[\w-]+\/?$/.test(u.pathname)) return u.href;
      if (!/^(?:(?:www|maps)\.)?google\.(?:com|co\.cr)$/.test(h)) continue;
      if (!/^\/maps(?:\/|$)/.test(u.pathname) && !(h.startsWith('maps.') && u.pathname === '/')) continue;
      if (/^\/maps\/(?:embed|api)(?:\/|$)/.test(u.pathname)) continue;
      if (u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('cid') ||
          /^\/maps\/(?:(?:place|search|dir)\/.+|@[\d.-]+,)/.test(u.pathname)) return u.href;
    } catch { /* Skip malformed links in free text. */ }
  }
  return '';
}

export function portalMap(html: string): string {
  const pins = new Set<string>();
  const shared = new Set<string>();
  const add = (lat: unknown, lon: unknown) => {
    const y = Number(lat), x = Number(lon);
    // San José and surrounding cantons. Exclude empty, reversed and placeholder coordinates.
    if (y > 9.7 && y < 10.2 && x > -84.4 && x < -83.8)
      pins.add('https://www.google.com/maps/search/?api=1&query=' + y + '%2C' + x);
  };
  for (const [, src] of html.matchAll(/<iframe\b[^>]*?\bsrc=["'](https:\/\/(?:www\.)?google\.com\/maps[^"']*)["']/gi)) {
    try {
      const u = new URL(src.replace(/&amp;/g, '&'));
      const pair = u.searchParams.get('q')?.split(',');
      if (pair?.length === 2) add(pair[0], pair[1]);
    } catch { /* No usable map */ }
  }
  for (const [, json] of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const doc = JSON.parse(json);
      for (const place of doc['@graph'] ?? [doc]) {
        if (!['Accommodation', 'RealEstateListing', 'Apartment', 'House'].includes(place?.['@type'])) continue;
        const link = typeof place.description === 'string' && mapsLink(place.description);
        if (link) shared.add(link);
        if (place.geo?.['@type'] === 'GeoCoordinates') add(place.geo.latitude, place.geo.longitude);
      }
    } catch { /* Missing or invalid structured data */ }
  }
  if (shared.size) return shared.size === 1 ? [...shared][0] : '';
  return pins.size === 1 ? [...pins][0] : '';
}

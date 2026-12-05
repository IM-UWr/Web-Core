import type { APIContext } from 'astro';
import { absolute } from '../lib/url';
import { INDEKSOWANIE } from '../lib/indeksowanie';

// Zlecenie 70 (A4): „Allow: /” i mapa strony tylko w budowie z INDEKSOWANIE=tak (strona na serwerze pod właściwym adresem).
// Inaczej (adres roboczy serwera, lustro, Podgląd) „Disallow: /”. Opis zmiennych: src/lib/indeksowanie.ts.
export function GET(context: APIContext) {
  const tekst = INDEKSOWANIE
    ? `User-agent: *\nAllow: /\n\nSitemap: ${absolute('/sitemap.xml', context.site)}\n`
    : 'User-agent: *\nDisallow: /\n';
  return new Response(tekst, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

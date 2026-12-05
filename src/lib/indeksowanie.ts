// Zlecenie 70: widoczność strony dla wyszukiwarek, ustawiana zmiennymi budowy (workflow serwer.yml), a nie kodem.
//  - INDEKSOWANIE=tak (zmienna repozytorium INDEKSOWANIE, tylko budowa na serwer): canonical, hreflang, robots.txt „Allow: /”
//    i sitemap, jak dotąd. Każda inna wartość (także brak): każda strona ma <meta name="robots" content="noindex, nofollow">,
//    a robots.txt „Disallow: /”. Podgląd tej zmiennej nie ustawia, więc ma „Disallow: /” (jego strony i tak mają noindex, github.io).
//  - LUSTRO=1 (kopia strony publicznej na im-uwr.github.io/Web-Core): zawsze noindex, niezależnie od INDEKSOWANIE, a canonical
//    i hreflang wskazują tę samą stronę na serwerze (ADRES_STRONY, bez /Web-Core/). Lustro nie ma sitemap.xml
//    (src/integracje/serwer.mjs). Poza tymi znacznikami lustro niczym nie różni się od strony na serwerze.
import { absolute, isAbsolute, stripBase, u } from './url';

export const LUSTRO = process.env.LUSTRO === '1';
export const INDEKSOWANIE = process.env.INDEKSOWANIE === 'tak' && !LUSTRO;
/** Adres strony na serwerze bez końcowego ukośnika (tylko lustro; budowa lustra bez ADRES_STRONY kończy się błędem). */
export const ADRES_SERWERA = LUSTRO ? (process.env.ADRES_STRONY ?? '').trim().replace(/\/+$/, '') : '';
if (LUSTRO && !/^https?:\/\/[^/]+$/.test(ADRES_SERWERA)) {
  throw new Error(`LUSTRO=1 wymaga ADRES_STRONY z adresem strony na serwerze (np. https://dev.math.uni.wroc.pl), jest: „${ADRES_SERWERA}”`);
}

/** Adres kanoniczny strony (canonical, hreflang, og:url): w lustrze ta sama ścieżka na serwerze, poza nim adres tej budowy. */
export function adresKanoniczny(sciezka: string, site: URL | undefined): string {
  return LUSTRO && !isAbsolute(sciezka) ? ADRES_SERWERA + stripBase(u(sciezka)) : absolute(sciezka, site);
}

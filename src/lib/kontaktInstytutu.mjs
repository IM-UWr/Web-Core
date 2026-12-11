// Zlecenie 82: wspólne dane bloku „Kontakt i dojazd” (strona działu /instytut i wstawka ::kontakt-instytutu na stronie /instytut/kontakt)
// i linków wstawki ::w-sieci. Bez importów z danych strony, więc da się to sprawdzić testem (src/plugins/jawne-bloki.test.mjs).

const NAZWA_NA_MAPIE = 'Instytut Matematyczny Uniwersytetu Wrocławskiego';

/**
 * Adresy Google Maps dla adresu Instytutu (pole kontakt.adres w Web-Ustawienia): `mapa` — link „Pokaż na mapie”, `mapaEmbed` — mapa
 * osadzana dopiero po kliknięciu (bez cookies Google do czasu zgody — Polityka prywatności). Pusty adres: bez obu.
 * @param {string | undefined} adres
 * @param {'pl' | 'en'} lang
 * @returns {{ mapa?: string, mapaEmbed?: string }}
 */
export function adresyMapy(adres, lang) {
  const a = adres?.trim();
  if (!a) return {};
  const q = encodeURIComponent(`${NAZWA_NA_MAPIE}, ${a}`);
  return {
    mapa: `https://www.google.com/maps/search/?api=1&query=${q}`,
    mapaEmbed: `https://www.google.com/maps?q=${q}&output=embed&hl=${lang}`,
  };
}

/**
 * Dane kontaktowe Instytutu z Web-Ustawienia (obiekt kontakt): adres, telefon, drugi numer (telefon_2, zlecenie 82) i e-mail,
 * bez pustych pól. `jest` — czy jest cokolwiek do pokazania (bez tego wstawka ::kontakt-instytutu znika).
 * @param {{ adres?: string, telefon?: string, telefon_2?: string, email?: string } | undefined} k
 */
export function kontaktInstytutu(k) {
  const pole = (/** @type {string | undefined} */ x) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
  const wynik = { adres: pole(k?.adres), telefon: pole(k?.telefon), telefon_2: pole(k?.telefon_2), email: pole(k?.email) };
  return { ...wynik, jest: Object.values(wynik).some(Boolean) };
}

/** Numer do linku tel: (bez spacji). @param {string} numer */
export const telHref = (numer) => `tel:${numer.replace(/\s/g, '')}`;

/**
 * Linki wstawki ::w-sieci (zlecenie 82): Facebook i YouTube (pola facebook i youtube w Web-Ustawienia, z ikoną) oraz portal usług
 * (pole portal, portalUslug() w src/lib/menu.ts) jako „{etykieta}: {opis} ↗” — strzałkę dopisuje CSS linku poza stronę. Po polsku
 * opis po dwukropku zaczyna się małą literą („IM Home: portal usług Instytutu”), chyba że to skrót. Puste pole: bez tego linku.
 * @param {{ facebook?: string, youtube?: string }} ust
 * @param {{ adres: string, etykieta: string, opis?: string } | undefined} portal
 * @param {'pl' | 'en'} lang
 * @returns {{ adres: string, etykieta: string, ikona?: 'facebook' | 'youtube' }[]}
 */
export function linkiWSieci(ust, portal, lang) {
  const opis = portal?.opis?.trim();
  const opisPo = !opis ? '' : lang === 'pl' && /^\p{Lu}\p{Ll}/u.test(opis) ? opis[0].toLocaleLowerCase('pl') + opis.slice(1) : opis;
  return [
    { adres: ust.facebook?.trim() ?? '', etykieta: 'Facebook', ikona: /** @type {const} */ ('facebook') },
    { adres: ust.youtube?.trim() ?? '', etykieta: 'YouTube', ikona: /** @type {const} */ ('youtube') },
    ...(portal?.adres?.trim() ? [{ adres: portal.adres.trim(), etykieta: opisPo ? `${portal.etykieta}: ${opisPo}` : portal.etykieta }] : []),
  ].filter((l) => l.adres);
}

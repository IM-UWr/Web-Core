// Bezpieczna treść z CMS (audyt 7.12.2026, B1). Redaktorzy piszą Markdown, w którym wolno wstawić surowy HTML
// (dziś w treściach tylko <sup>, <sub>, <div> i komentarze). Strona stoi w domenie uczelni, więc HTML z treści
// nie może uruchamiać skryptów ani podsuwać obcych formularzy i ramek.
//
// Wtyczka działa jako OSTATNIA wtyczka rehype (astro.config.mjs i procesory w src/lib/markdown.ts):
//  1. rozkłada surowy HTML (węzły „raw”) na elementy — tak samo jak robi to Astro na końcu (rehype-raw),
//     więc wynik dla zwykłych treści jest ten sam bajt w bajt;
//  2. usuwa elementy, które mogą wykonać kod albo zmienić stronę (script, style, iframe, form, object, …) razem z treścią;
//  3. z pozostałych elementów usuwa atrybuty zdarzeń (on…) i adresy z niebezpiecznym protokołem (javascript:, data:, …),
//     a z atrybutu style — odwołania url(), expression() i podobne.
// Wszystko inne zostaje (klasy, data-*, aria-*, style KaTeX, MathML, ikony SVG z wtyczek), więc wygląd się nie zmienia.
// Testy: src/plugins/rehype-bezpieczny.test.mjs.
import rehypeRaw from 'rehype-raw';

// Elementy usuwane razem z zawartością (małe litery; SVG w hast ma np. „foreignObject”).
// <button> zostaje: wtyczka bloków robi z niego zakładki programów (rehype-bloki.mjs), a bez formularza i atrybutów on… nic nie robi.
export const ELEMENTY_ZAKAZANE = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'param',
  'form', 'input', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'keygen', 'output',
  'base', 'meta', 'link', 'noscript', 'noembed', 'noframes', 'template', 'portal', 'xmp', 'plaintext',
  'foreignobject', 'animate', 'animatemotion', 'animatetransform', 'set', 'use', 'handler', 'listener',
  'mglyph', 'malignmark',
]);

// Atrybuty z adresem (nazwy właściwości hast).
const ATRYBUTY_ADRESU = new Set([
  'href', 'src', 'action', 'formAction', 'xLinkHref', 'poster', 'data', 'cite', 'background', 'longDesc',
  'lowsrc', 'dynsrc', 'codeBase', 'manifest', 'icon', 'archive', 'classId',
]);
const ATRYBUTY_USUWANE = new Set(['srcDoc', 'ping', 'formAction', 'formTarget', 'httpEquiv']);
const PROTOKOLY = new Set(['http', 'https', 'mailto', 'tel']);
const STYL_ZAKAZANY = /url\s*\(|expression\s*\(|javascript\s*:|@import|behavior\s*:|-moz-binding/i;

/** Czy adres jest bezpieczny: względny, kotwica albo protokół http(s), mailto, tel. */
export function bezpiecznyAdres(wartosc) {
  // przeglądarki pomijają w schemacie znaki sterujące i białe (np. „java\tscript:”)
  const v = String(wartosc).replace(/[\u0000- \u007f-\u009f]/g, '').toLowerCase();
  const m = /^([a-z][a-z0-9+.-]*):/.exec(v);
  return !m || PROTOKOLY.has(m[1]);
}

function wyczyscAtrybuty(wezel) {
  const w = wezel.properties;
  if (!w) return;
  for (const klucz of Object.keys(w)) {
    const wartosc = w[klucz];
    if (/^on/i.test(klucz) || ATRYBUTY_USUWANE.has(klucz)) {
      delete w[klucz];
    } else if (ATRYBUTY_ADRESU.has(klucz)) {
      const lista = Array.isArray(wartosc) ? wartosc : [wartosc];
      if (!lista.every(bezpiecznyAdres)) delete w[klucz];
    } else if (klucz === 'srcSet') {
      const adresy = String(Array.isArray(wartosc) ? wartosc.join(',') : wartosc).split(',').map((s) => s.trim().split(/\s+/)[0]);
      if (!adresy.every(bezpiecznyAdres)) delete w[klucz];
    } else if (klucz === 'style' && STYL_ZAKAZANY.test(String(wartosc))) {
      delete w[klucz];
    }
  }
}

/** Czyści drzewo hast w miejscu (po rozłożeniu surowego HTML). */
export function wyczysc(wezel) {
  if (!wezel.children) return;
  const dzieci = [];
  for (const d of wezel.children) {
    if (d.type === 'raw') continue; // po rehype-raw nie powinno ich być; na wszelki wypadek nie przepuszczamy
    if (d.type === 'element') {
      if (ELEMENTY_ZAKAZANE.has(String(d.tagName).toLowerCase())) continue;
      wyczyscAtrybuty(d);
      if (d.content) wyczysc(d.content);
    }
    wyczysc(d);
    dzieci.push(d);
  }
  wezel.children = dzieci;
}

// ---------- Druga linia obrony: adresy w gotowym HTML strony (src/middleware.ts) ----------
// Pola z adresami (strona osoby, album, link, adres w stopce …) trafiają do szablonów jako href bez Markdownu.
// Middleware przepuszcza każdą stronę przez tę funkcję: atrybut z adresem o niebezpiecznym protokole znika.
// Wyjątek: src / srcset z obrazkiem data:image/… (zastępcze obrazki szablonów). Strona bez takich adresów
// wychodzi bajt w bajt taka sama.
const ATRYBUT_HTML = /(\s)(href|src|srcset|action|formaction|xlink:href|poster)="([^"]*)"/gi;
const ENCJE = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', tab: '\t', newline: '\n', colon: ':' };
const odkoduj = (s) => s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);?/gi, (c, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : c; }
  return ENCJE[e.toLowerCase()] ?? c;
});
const obrazekData = (v) => /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i.test(v.trim());

export function bezpieczneAtrybuty(html) {
  return html.replace(ATRYBUT_HTML, (caly, odstep, nazwa, wartosc) => {
    const v = odkoduj(wartosc);
    const n = nazwa.toLowerCase();
    const adresy = n === 'srcset' ? v.split(',').map((s) => s.trim().split(/\s+/)[0]) : [v];
    const ok = adresy.every((a) => bezpiecznyAdres(a) || ((n === 'src' || n === 'srcset') && obrazekData(a)));
    return ok ? caly : '';
  });
}

export default function rehypeBezpieczny() {
  const rozloz = rehypeRaw();
  return (drzewo, plik) => {
    const wynik = rozloz(drzewo, plik) || drzewo;
    wyczysc(wynik);
    return wynik;
  };
}

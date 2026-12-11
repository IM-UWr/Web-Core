// Linki poza stronę w treściach Markdown (zlecenie 14, zalecenie 23): klasa `zew` (strzałka ↗ z CSS, global.css)
// i ukryty dopisek dla czytników ekranu „(inna strona)” / „(external site)”. Zewnętrzny = adres http(s) do innej strony
// niż nasza (site + base z astro.config.mjs; po przejściu na domenę UWr nic nie trzeba zmieniać) — ta sama zasada
// co isExternal() w src/lib/url.ts. Bez zmian: mailto:, tel:, kotwice, linki wewnętrzne i nasze pliki.
// Od 9.12.2026 (zlecenie 14, uwagi testerów) link poza stronę otwiera się w nowej karcie: target="_blank" rel="noopener"
// (wcześniej ta sama karta).
// Opcje: site (np. 'https://im-uwr.github.io'), base (np. '/Web-Core'), lang ('pl' | 'en').
export function zewnetrzny(href, site, base = '/') {
  if (typeof href !== 'string' || !/^https?:\/\//i.test(href)) return false;
  let a, s;
  try { a = new URL(href); s = new URL(site); } catch { return true; }
  if (a.host !== s.host) return true;
  const b = (base || '/').replace(/\/$/, '');
  return !!b && !(a.pathname === b || a.pathname.startsWith(b + '/'));
}

export default function rehypeZewn(options = {}) {
  const { site = '', base = '/', lang = 'pl' } = options;
  const dopisek = lang === 'en' ? ' (external site)' : ' (inna strona)';
  const walk = (node) => {
    if (node.type === 'element' && node.tagName === 'a' && node.properties && zewnetrzny(String(node.properties.href ?? ''), site, base)) {
      const kl = node.properties.className;
      const lista = Array.isArray(kl) ? kl : typeof kl === 'string' ? kl.split(/\s+/) : [];
      if (!lista.includes('zew')) node.properties.className = [...lista, 'zew'];
      // nowa karta; noopener: otwarta strona nie dostaje dostępu do naszej (window.opener)
      node.properties.target = '_blank';
      const rel = node.properties.rel;
      const rele = Array.isArray(rel) ? rel.map(String) : typeof rel === 'string' ? rel.split(/\s+/).filter(Boolean) : [];
      node.properties.rel = rele.includes('noopener') ? rele : [...rele, 'noopener'];
      // strzałka ↗ wpisana na końcu tekstu linku (np. „[Otwórz na mapie ↗](…)”, zlecenie 82) — znika, bo dopisuje ją CSS (jedna strzałka)
      const ost = node.children?.at(-1);
      if (ost?.type === 'text' && /\S\s*↗\s*$/.test(ost.value)) ost.value = ost.value.replace(/\s*↗\s*$/, '');
      node.children = [...(node.children || []),{ type: 'element', tagName: 'span', properties: { className: ['sr-only'] }, children: [{ type: 'text', value: dopisek }] }];
    }
    if (node.children) node.children.forEach(walk);
  };
  return (tree) => walk(tree);
}

// ---------- Gotowy HTML strony (src/middleware.ts) ----------
// Linki poza stronę stoją też poza Link.astro i Markdownem (orzeł UWr i wydział w nagłówku, ikony w stopce, widoki
// z własnym <a>, HTML składany w src/lib). Middleware przepuszcza każdą stronę przez tę funkcję: link http(s) poza
// stronę bez atrybutu target dostaje target="_blank" i rel="noopener" (zaraz po href). Link z własnym target
// (np. target="_self") zostaje bez zmian, tak samo linki wewnętrzne, mailto:, tel: i kotwice.
// czyZewnetrzny: isExternal() z src/lib/url.ts (w testach dowolna funkcja adres → true/false).
const ZNACZNIK_A = /<a\s[^>]*>/gi;
const HREF = /\shref="([^"]*)"/i;
const REL = /\srel="([^"]*)"/i;

export function nowaKarta(html, czyZewnetrzny) {
  return html.replace(ZNACZNIK_A, (znacznik) => {
    const href = HREF.exec(znacznik);
    if (!href || /\starget=/i.test(znacznik) || !czyZewnetrzny(href[1].replace(/&amp;/g, '&'))) return znacznik;
    const rel = REL.exec(znacznik);
    // zamiana funkcją: „$” w adresie nie jest wzorcem zamiany
    if (!rel) return znacznik.replace(href[0], () => `${href[0]} target="_blank" rel="noopener"`);
    const tokeny = rel[1].split(/\s+/).filter(Boolean);
    const nowyRel = tokeny.includes('noopener') ? rel[0] : ` rel="${[...tokeny, 'noopener'].join(' ')}"`;
    return znacznik.replace(rel[0], () => nowyRel).replace(href[0], () => `${href[0]} target="_blank"`);
  });
}

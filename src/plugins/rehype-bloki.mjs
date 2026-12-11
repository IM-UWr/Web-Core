// Bloki wzorca treści (src/styles/zal-tresc.css) z samego Markdownu, bez HTML (zlecenie 15, punkt 4; przebudowa: zlecenie 28).
// Formularz CMS (rich-text) nie przepuszcza surowego HTML, więc blok rozpoznajemy po budowie listy. Działa:
// - na stronach z polem „Bloki wzorca” (bloki: true w nagłówku) — na najwyższym poziomie treści; pierwszy akapit po pierwszym ## — .wst;
// - na kierunkach zawsze (opcja frontmatter.kierunek z src/lib/markdown.ts): treść dzielona na sekcje po ## (kotwice w kotwice.mjs).
//
// Linie punktu listy: osobne akapity oraz kawałki akapitu rozdzielone <br>. Edytor Pages CMS (TipTap) robi oba zapisy:
// Enter w liście tworzy nowy punkt, Shift+Enter zapisuje złamanie linii („  \n”, czyli <br> w jednym akapicie).
// Pierwsza linia: pogrubienie i dalej (po separatorze „ — ”, „ – ” albo „: ”, usuwanym) reszta linii.
// - lista punktowana, każdy punkt zaczyna się pogrubieniem — ul.dwa (kafelki): <b> tytuł, <span> reszta pierwszej linii
//   (albo druga linia), pary „Klucz: wartość” — dl.para, linia z samym linkiem — p.akcja;
// - lista numerowana, pierwszy punkt zaczyna się pogrubieniem — ol.etapy (oś): pogrubienie „Etykieta: Tytuł” — span.etyk + p.t,
//   bez dwukropka etykieta „Krok N” („Step N”); reszta pierwszej linii — akapit opisu; punkt bez pogrubienia doklejamy do
//   poprzedniego kroku jako dalsze linie (edytor wcisnął Enter zamiast Shift+Enter);
// - lista „*rola*” i „**osoba**” (w tej samej albo w następnej linii), dalej pary — .kontakty;
// - lista samych linków (opcjonalnie „ — opis”) — ul.pliki z ikoną i typem (PDF, DOCX…, „strona”/„page”), gdy w sekcji ## jest
//   choć jeden link do pliku (rozszerzenie w adresie albo /pliki/); inaczej ul.linki; akapit z samym linkiem — ul.linki;
// - ### zakończony „?” — rozwijane pytanie (.faq, details/summary), odpowiedź = wszystko do następnego nagłówka;
// - cytat zaczynający się akapitem z samym pogrubieniem — ramka uwagi z etykietą .etyk;
// - tylko kierunki: tabela w sekcji blokowej — table.tab; sekcja „Program studiów” — ### jako zakładki; „Specjalności” —
//   miejsce na kafelki (komentarz <!--specjalnosci-->, wstawia je widok Kierunek.astro).
// Opcje: lang ('pl' | 'en', domyślnie pl), site i base (linki poza stronę: typ „strona”/„website” na liście plików).
import { kotwica, kolejnosc, idNaglowka, KOTWICE, NAGLOWEK_SPECJALNOSCI } from './kotwice.mjs';
import { zewnetrzny } from './rehype-zewn.mjs';
import { parsujGrafik, POWODY } from '../lib/grafik.mjs';
import { pomijanyPunkt } from '../lib/ww.mjs';

const el = (tagName, klasa, children = [], props = {}) => ({
  type: 'element', tagName, properties: { ...(klasa ? { className: [klasa] } : {}), ...props }, children,
});
const tekst = (value) => ({ type: 'text', value });
const pusty = (c) => c?.type === 'text' && !c.value.trim();
// dzieci bez pustych tekstów (nowych linii między blokami)
const bloki = (n) => (n.children ?? []).filter((c) => !pusty(c));
const jest = (n, tag) => n?.type === 'element' && n.tagName === tag;
const tekstW = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(tekstW).join(''));
// akapit złożony wyłącznie z jednego elementu tag (np. <p><strong>…</strong></p>)
const sam = (p, tag) => {
  if (!jest(p, 'p')) return undefined;
  const d = bloki(p);
  return d.length === 1 && jest(d[0], tag) ? d[0] : undefined;
};
const pozycje = (lista) => bloki(lista).filter((n) => jest(n, 'li'));
// rozpoznany blok (w sekcjach „proza” stoi poza div.prose); node.data nie trafia do HTML
const zBlokiem = (n) => { n.data = { ...n.data, blok: true }; return n; };
const jestBlokiem = (n) => !!n?.data?.blok;

// ---------- linie punktu ----------
const BLOKOWE = new Set(['p', 'ul', 'ol', 'table', 'blockquote', 'div', 'pre', 'hr', 'dl', 'details', 'section', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const jestBr = (n) => jest(n, 'br') || (n?.type === 'raw' && /^<br\s*\/?>$/i.test(n.value.trim()));

// bez pustych tekstów i białych znaków na początku i końcu linii (po <br> zostaje „\n”)
function przytnij(nodes) {
  const w = [...nodes];
  while (w.length && pusty(w[0])) w.shift();
  while (w.length && pusty(w[w.length - 1])) w.pop();
  if (w[0]?.type === 'text') w[0] = tekst(w[0].value.replace(/^\s+/, ''));
  if (w[w.length - 1]?.type === 'text') w[w.length - 1] = tekst(w[w.length - 1].value.replace(/\s+$/, ''));
  return w;
}

// [{ linia: [węzły w linii] } | { blok: element }] — akapity i kawałki akapitu między <br>; inne bloki (lista w liście) osobno
function linie(li) {
  const out = [];
  let biez = [];
  const zamknij = () => {
    const l = przytnij(biez);
    if (l.length) out.push({ linia: l });
    biez = [];
  };
  // „**Tytuł**” i dalszy tekst po zwykłym znaku nowej linii (bez <br>) — też dwie linie: tak edytor zapisuje tytuł i opis
  // w osobnych akapitach ostatniego punktu listy (zlecenie 30, symulacja zapisu „Jak zacząć” na stronie „Dla uczniów”)
  const poTytule = (n) => n.type === 'text' && /^[ \t]*\n/.test(n.value) && biez.filter((x) => !pusty(x)).length === 1 && jest(biez.find((x) => !pusty(x)), 'strong');
  const wiersz = (nodes) => { nodes = nodes.flatMap((n) => n.type === 'text' ? n.value.split(/\n(?=[ \t]*(?:[^:\n]{1,20}:\s))/).flatMap((v, i) => i ? [el('br'), tekst(v)] : [tekst(v)]) : [n]); for (const n of nodes) { if (jestBr(n)) zamknij(); else { if (poTytule(n)) zamknij(); biez.push(n); } } };
  for (const c of li.children ?? []) {
    if (jest(c, 'p')) { zamknij(); wiersz(c.children ?? []); zamknij(); }
    else if (c.type === 'element' && BLOKOWE.has(c.tagName)) { zamknij(); out.push({ blok: c }); }
    else wiersz([c]);
  }
  zamknij();
  return out;
}

// „**Tytuł** — reszta”: { tytul, reszta } albo undefined (linia nie zaczyna się pogrubieniem albo po nim nie ma separatora)
const SEPARATOR = /^(?:[—–]|:)\s*/;
function pogrubiony(linia) {
  if (!linia?.length || !jest(linia[0], 'strong')) return undefined;
  const reszta = przytnij(linia.slice(1));
  if (!reszta.length) return { tytul: linia[0].children, reszta: [] };
  if (reszta[0].type !== 'text') return undefined;
  const m = SEPARATOR.exec(reszta[0].value);
  if (!m) return undefined;
  return { tytul: linia[0].children, reszta: przytnij([tekst(reszta[0].value.slice(m[0].length)), ...reszta.slice(1)]) };
}

// „Klucz: wartość” — para etykieta–wartość; klucz krótki (do 20 znaków), zwykły tekst na początku linii
function para(linia) {
  let [a, ...r] = linia;
  if (jest(a, 'strong') && /^([^:\n]{1,20}):\s*/.test(tekstW(a))) { a = tekst(tekstW(a)); if (r[0]?.type === 'text' && !/\s$/.test(a.value)) a.value += ' '; }
  if (a?.type !== 'text') return undefined;
  const m = /^([^:\n]{1,20}):\s+([\s\S]*)$/.exec(a.value);
  if (!m || !m[1].trim()) return undefined;
  return { klucz: m[1], wartosc: przytnij([...(m[2] ? [tekst(m[2])] : []), ...r]) };
}
const samLink = (linia) => (linia?.length === 1 && jest(linia[0], 'a') ? linia[0] : undefined);

// punkt bloku :::pary (zlecenie 45): „**Etykieta:** treść” (także „**Etykieta**: treść”) → { etyk, tresc }; dalsze linie punktu
// (Shift+Enter albo kolejne akapity) idą do tej samej treści, po <br>. Bez etykiety albo bez treści — undefined (błąd bloku).
// Zlecenie 82: pustaOk — sama etykieta („- **godziny:**”) to pusta para { etyk, tresc: [] } (znacznik na Podglądzie, parySWiersze).
function paraPunktu(L, pustaOk = false) {
  const [a, ...r] = L[0]?.linia ?? [];
  if (!jest(a, 'strong')) return undefined;
  const t = tekstW(a).replace(/\s+/g, ' ').trim();
  let reszta = przytnij(r);
  let etyk;
  if (/:$/.test(t)) etyk = t.replace(/\s*:$/, '');
  else if (reszta[0]?.type === 'text' && /^:/.test(reszta[0].value)) {
    etyk = t;
    reszta = przytnij([tekst(reszta[0].value.slice(1)), ...reszta.slice(1)]);
  }
  if (!etyk) return undefined;
  const tresc = [...reszta];
  for (const x of L.slice(1)) {
    if (x.blok) tresc.push(x.blok);
    else tresc.push(...(tresc.length ? [el('br')] : []), ...x.linia);
  }
  return tresc.length || pustaOk ? { etyk: [tekst(etyk)], tresc } : undefined;
}

// dalsze linie punktu: pary — dl.para (paryNaPoczatku: wszystkie w jednej liście zaraz po opisie, jak w kafelkach),
// sam link — p.akcja, inne bloki bez zmian, reszta — akapit
function dalszeLinie(lista, paryNaPoczatku = false) {
  const pary = [];
  const out = [];
  let dl;
  for (const x of lista) {
    if (x.blok) {
      out.push(sam(x.blok, 'a') ? el('p', 'akcja', x.blok.children) : x.blok);
      dl = undefined;
      continue;
    }
    const pr = samLink(x.linia) ? undefined : para(x.linia);
    if (pr) {
      const dzieci = [el('dt', null, [tekst(pr.klucz)]), el('dd', null, pr.wartosc)];
      if (paryNaPoczatku) pary.push(...dzieci);
      else {
        if (!dl) { dl = el('dl', 'para'); out.push(dl); }
        dl.children.push(...dzieci);
      }
      continue;
    }
    dl = undefined;
    out.push(el('p', samLink(x.linia) ? 'akcja' : null, x.linia));
  }
  return paryNaPoczatku && pary.length ? [el('dl', 'para', pary), ...out] : out;
}

// ---------- bloki z list ----------
const naDwa = (lista) => {
  lista.properties = { ...lista.properties, className: ['dwa'] };
  lista.children = pozycje(lista).map((li) => {
    const L = linie(li);
    const p = pogrubiony(L[0].linia);
    const dzieci = [el('b', null, p.tytul)];
    let dalej = L.slice(1);
    // opis: reszta linii z tytułem, a przy samym tytule — następna linia (także „Archiwa zadań: …”, jak dotąd; sam link to przycisk)
    if (p.reszta.length) dzieci.push(el('span', null, p.reszta));
    else if (dalej[0]?.linia && !samLink(dalej[0].linia)) {
      dzieci.push(el('span', null, dalej[0].linia));
      dalej = dalej.slice(1);
    }
    li.children = [...dzieci, ...dalszeLinie(dalej, true)];
    return li;
  });
  return zBlokiem(lista);
};

// „Etykieta: Tytuł” w pogrubieniu — mała etykieta i tytuł; bez dwukropka — „Krok N” / „Step N”
function etykieta(tytul, slowo, i) {
  const k = tytul.findIndex((n) => n.type === 'text' && /:\s/.test(n.value));
  if (k >= 0) {
    const t = tytul[k].value;
    const m = /:\s+/.exec(t);
    const przed = przytnij([...tytul.slice(0, k), tekst(t.slice(0, m.index))]);
    const po = przytnij([tekst(t.slice(m.index + m[0].length)), ...tytul.slice(k + 1)]);
    if (przed.length && po.length) return { etyk: przed, t: po };
  }
  return { etyk: [tekst(`${slowo} ${i + 1}`)], t: tytul };
}

const naEtapy = (lista, slowo) => {
  lista.properties = { ...lista.properties, className: ['etapy'] };
  const kroki = [];
  for (const li of pozycje(lista)) {
    const L = linie(li);
    const p = L[0]?.linia ? pogrubiony(L[0].linia) : undefined;
    if (p) kroki.push({ li, p, dalej: L.slice(1) });
    else kroki[kroki.length - 1]?.dalej.push(...L); // punkt bez pogrubienia: dalsze linie poprzedniego kroku
  }
  lista.children = kroki.map(({ li, p, dalej }, i) => {
    const { etyk, t } = etykieta(p.tytul, slowo, i);
    li.children = [el('span', 'etyk', etyk), el('p', 't', t), ...(p.reszta.length ? [el('p', null, p.reszta)] : []), ...dalszeLinie(dalej)];
    return li;
  });
  return zBlokiem(lista);
};

// kontakt: pierwsza linia zaczyna się kursywą (rola), osoba pogrubiona w tej samej linii (po spacji albo separatorze) albo w następnej
function kontakt(L) {
  const [a, ...r] = L[0]?.linia ?? [];
  if (!jest(a, 'em')) return undefined;
  const reszta = przytnij(r);
  if (reszta.length) {
    const i = reszta[0].type === 'text' ? 1 : 0;
    if (i && !/^[\s—–,:]*$/.test(reszta[0].value)) return undefined;
    if (reszta.length !== i + 1 || !jest(reszta[i], 'strong')) return undefined;
    return { rola: a.children, osoba: reszta[i].children, dalej: L.slice(1) };
  }
  const b = L[1]?.linia;
  if (b?.length === 1 && jest(b[0], 'strong')) return { rola: a.children, osoba: b[0].children, dalej: L.slice(2) };
  return undefined;
}

const naKontakty = (lista) => zBlokiem(el('div', 'kontakty', pozycje(lista).map((li) => {
  const k = kontakt(linie(li));
  return el('div', null, [el('span', 'etyk', k.rola), el('b', null, k.osoba), ...dalszeLinie(k.dalej)]);
})));

// ---------- karty kontaktu z osobami ze spisu i parami (zlecenie 82, :::kontakty{szerokie}; makieta „Kontakt i dojazd”) ----------
// Pozycja bloku :::kontakty może mieć (w każdym wariancie; bloki bez tych zapisów renderują się jak dotąd, naKontakty):
// - linię „ze spisu: Imię Nazwisko, Imię Nazwisko” — osoby z pola strony „Osoby ze spisu (kontakt)”, dopasowane po imieniu i nazwisku
//   (opcje.spis(nazwa) → { nazwa, email, telefon, pokoj } albo undefined); dla każdej div.osoba: imię i nazwisko, e-mail, „tel. …”;
// - listę par „- **etykieta:** treść” → dl.karta-pary (etykieta obok treści, bez kresek);
// - pusta para („- **godziny:**”) i osoba bez dopasowania — opcje.braki({ rodzaj, opis }): true = znacznik na Podglądzie (i wiersz
//   plakietki stanu budowy, src/lib/widoki/strona.ts), false = strona publiczna: wiersz albo osoba znika;
// - pokój ze spisu: karta z osobami bez pary „pokój” dostaje go jako pierwszy wiersz par (ten sam u wszystkich), przy każdej osobie
//   pod telefonem (różne) albo pustą parę (żadna osoba nie ma pokoju). Karta bez osób ze spisu — bez wiersza „pokój”.
// Karta, której wszystkie dane zniknęły na stronie publicznej, znika; blok bez kart też.
const ZE_SPISU = /^\s*ze spisu\s*:\s*/i;
const POKOJ = /^(?:pokój|pokoj|room)$/i;
const domyslneBraki = () => (typeof process === 'undefined' || process.env.TYLKO_OPUBLIKOWANE !== '1');
// znacznik brakującej treści (tylko Podgląd; styl .do-uzup w zal-tresc.css): tekst wpisany wielkimi literami, nie przez CSS
const znacznikDanych = (en) => el('span', 'do-uzup', [tekst(en ? 'TO BE COMPLETED' : 'DO UZUPEŁNIENIA')], {
  dataDoUzupelnienia: '',
  title: en ? 'Preview only: fill this in in the CMS (on the public site this line is hidden)' : 'Tylko na Podglądzie: uzupełnij w CMS (na stronie publicznej tego wiersza nie będzie)',
});
// znacznik osoby jak BrakOsoby.astro (zlecenie 42; styl etykiety „szkic” dopisuje src/middleware.ts)
const znacznikOsoby = (en) => el('span', 'szkic-etykieta', [tekst(en ? 'no person assigned — fill in the CMS' : 'nie przypisano osoby — uzupełnij w CMS')], {
  dataBrakOsoby: '',
  title: en ? 'Preview only: choose the person from the staff list in the CMS (on the public site this line is hidden)' : 'Tylko na Podglądzie: wybierz osobę ze spisu pracowników w CMS (na stronie publicznej tego wiersza nie będzie)',
});
const zeSpisu = (x) => !x.blok && x.linia.every((n) => n.type === 'text') && ZE_SPISU.test(tekstW({ children: x.linia }));
const listaPar = (x) => !!x.blok && jest(x.blok, 'ul') && pozycje(x.blok).length > 0 && pozycje(x.blok).every((li) => paraPunktu(linie(li), true));
/** Czy pozycja kontaktu używa zapisów ze zlecenia 82 (osoby ze spisu, lista par). */
const kartaZeSpisu = (dalej) => dalej.some((x) => zeSpisu(x) || listaPar(x));

function kartaKontaktu(li, ctx, opcje) {
  const { rola, osoba: tytul, dalej } = kontakt(linie(li));
  if (!kartaZeSpisu(dalej) && !opcje.szerokie) return el('div', null, [el('span', 'etyk', rola), el('b', null, tytul), ...dalszeLinie(dalej)]);
  const en = ctx.en;
  const braki = opcje.braki ?? domyslneBraki;
  const tytulT = tekstW({ children: tytul }).replace(/\s+/g, ' ').trim();
  const slowoPokoj = en ? 'room' : 'pokój';
  // osoby ze wszystkich linii „ze spisu:” (w kolejności), pary ze wszystkich list par
  const nazwy = dalej.filter(zeSpisu).flatMap((x) => tekstW({ children: x.linia }).replace(ZE_SPISU, '').split(',').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean));
  const listy = dalej.filter(listaPar);
  const pary = listy.flatMap((x) => pozycje(x.blok).map((p) => paraPunktu(linie(p), true)));
  const osoby = nazwy.map((nazwa) => ({ nazwa, o: opcje.spis?.(nazwa) }));
  const znalezione = osoby.filter((x) => x.o).map((x) => x.o);
  const pokojOd = (o) => String(o.pokoj ?? '').trim();
  const pokoje = new Set(znalezione.map(pokojOd));
  const pokojRedaktora = pary.some((p) => POKOJ.test(tekstW({ children: p.etyk }).trim()));
  const pokojPrzyOsobie = znalezione.length > 0 && !pokojRedaktora && pokoje.size > 1;
  if (znalezione.length && !pokojRedaktora && !pokojPrzyOsobie) pary.unshift({ etyk: [tekst(slowoPokoj)], tresc: [...pokoje][0] ? [tekst([...pokoje][0])] : [] });
  // div.osoba: imię i nazwisko, e-mail, telefon, pokój (różne pokoje); osoba bez dopasowania: znacznik albo nic
  const wOsobach = osoby.flatMap(({ nazwa, o }) => {
    if (!o) return braki({ rodzaj: 'osoba', opis: `${tytulT}: ${nazwa}` }) ? [el('div', 'osoba', [znacznikOsoby(en)])] : [];
    const p = pokojOd(o);
    const pokoj = !pokojPrzyOsobie ? [] : p ? [el('span', null, [tekst(`${slowoPokoj} ${p}`)])]
      : braki({ rodzaj: 'dane', opis: `${tytulT}: ${slowoPokoj} (${o.nazwa})` }) ? [el('span', null, [tekst(`${slowoPokoj} `), znacznikDanych(en)])] : [];
    return [el('div', 'osoba', [
      el('span', 'os-n', [tekst(o.nazwa)]),
      ...(o.email ? [el('a', null, [tekst(o.email)], { href: `mailto:${o.email}` })] : []),
      ...(o.telefon ? [el('span', null, [tekst(`${en ? 'phone' : 'tel.'} ${o.telefon}`)])] : []),
      ...pokoj,
    ])];
  });
  const wParach = pary.flatMap(({ etyk, tresc }) => {
    if (tresc.length) return [el('dt', null, etyk), el('dd', null, tresc)];
    return braki({ rodzaj: 'dane', opis: `${tytulT}: ${tekstW({ children: etyk }).trim()}` }) ? [el('dt', null, etyk), el('dd', null, [znacznikDanych(en)])] : [];
  });
  // kolejność jak w tekście: osoby w miejscu pierwszej linii „ze spisu:”, pary w miejscu pierwszej listy (bez listy — zaraz po osobach)
  const blokOsob = wOsobach.length ? [el('div', 'osoby', wOsobach)] : [];
  const blokPar = wParach.length ? [el('dl', 'karta-pary', wParach)] : [];
  const reszta = [];
  let osobyWstawione = false, paryWstawione = false;
  const wstawOsoby = () => { if (!osobyWstawione) { reszta.push(...blokOsob); osobyWstawione = true; } };
  const wstawPary = () => { if (!paryWstawione) { reszta.push(...blokPar); paryWstawione = true; } };
  const inne = [];
  for (const x of dalej) {
    if (zeSpisu(x)) { wstawOsoby(); if (!listy.length) wstawPary(); continue; }
    if (listaPar(x)) { wstawPary(); continue; }
    const r = dalszeLinie([x]);
    inne.push(...r);
    reszta.push(...r);
  }
  wstawOsoby();
  wstawPary();
  const mialaDane = nazwy.length > 0 || pary.length > 0;
  if (mialaDane && !inne.length && !wOsobach.length && !wParach.length) return undefined;
  return el('div', null, [el('span', 'etyk', rola), el('b', null, tytul), ...reszta]);
}

// blok :::kontakty z kartami (zlecenie 82): wariant {szerokie} albo zwykły blok z osobami ze spisu lub listą par w pozycji
function naKartyKontaktu(lista, ctx, opcje) {
  const karty = pozycje(lista).map((li) => kartaKontaktu(li, ctx, opcje)).filter(Boolean);
  if (!karty.length) return undefined;
  return zBlokiem(el('div', null, karty, { className: opcje.szerokie ? ['kontakty', 'szerokie'] : ['kontakty'] }));
}

// punkt bloku :::kafelek (zlecenie 76): pierwsza linia „*Etykieta* **Tytuł**” jak w kontaktach (bez etykiety: sam „**Tytuł**”, także
// „**Tytuł** — opis”, jak w zleceniu 75), dalej zdania opisu, jedna lista usług (każdy punkt „**Nazwa** — opis”) i najwyżej dwie linie
// z samym linkiem (przycisk, link „… →”). → { etyk, tytul, opis: [linie], uslugi: ul, linki: [a] } albo undefined (błąd bloku)
function kafelekPunktu(L) {
  let etyk, tytul, dalej;
  const k = kontakt(L);
  if (k) ({ rola: etyk, osoba: tytul, dalej } = k);
  else {
    const p = L[0]?.linia ? pogrubiony(L[0].linia) : undefined;
    if (!p) return undefined;
    tytul = p.tytul;
    dalej = [...(p.reszta.length ? [{ linia: p.reszta }] : []), ...L.slice(1)];
  }
  const opis = [], linki = [];
  let uslugi;
  const usluga = (li) => { const m = linie(li); return m.length === 1 && !!m[0].linia && !!pogrubiony(m[0].linia); };
  for (const x of dalej) {
    if (x.blok) {
      if (!jest(x.blok, 'ul') || uslugi || !pozycje(x.blok).length || !pozycje(x.blok).every(usluga)) return undefined;
      uslugi = x.blok;
    } else if (samLink(x.linia)) linki.push(samLink(x.linia));
    else opis.push(x.linia);
  }
  return linki.length <= 2 ? { etyk, tytul, opis, uslugi, linki } : undefined;
}

// div.kafelek: z lewej etykieta, tytuł, opis i usługi w jednym wierszu (ul.uslugi), z prawej przycisk (p.akcja.glowny) i pod nim
// link (p.akcja.dalej, strzałka → z CSS; strzałkę wpisaną na końcu linku zdejmujemy, żeby nie było dwóch)
const naKafelek = ({ etyk, tytul, opis, uslugi, linki }) => {
  const lewa = [...(etyk ? [el('span', 'etyk', etyk)] : []), el('b', null, tytul), ...opis.map((l) => el('p', null, l))];
  if (uslugi) {
    uslugi.properties = { ...uslugi.properties, className: ['uslugi'] };
    uslugi.children = pozycje(uslugi);
    lewa.push(uslugi);
  }
  const [glowny, dalej] = linki;
  if (dalej) {
    const t = dalej.children?.[dalej.children.length - 1];
    if (t?.type === 'text') t.value = t.value.replace(/\s*(?:→|->)\s*$/, '');
  }
  const prawa = [
    ...(glowny ? [el('p', null, [glowny], { className: ['akcja', 'glowny'] })] : []),
    ...(dalej ? [el('p', null, [dalej], { className: ['akcja', 'dalej'] })] : []),
  ];
  return zBlokiem(el('div', 'kafelek', [el('div', 'kafelek-opis', lewa), ...(prawa.length ? [el('div', 'kafelek-akcje', prawa)] : [])]));
};

// punkt listy linków: sam link, opcjonalnie „ — opis”
function linkPunktu(li) {
  const L = linie(li);
  if (L.length !== 1 || !L[0].linia) return undefined;
  const [a, ...r] = L[0].linia;
  if (!jest(a, 'a')) return undefined;
  const reszta = przytnij(r);
  if (!reszta.length) return { a, opis: [] };
  if (reszta[0].type !== 'text') return undefined;
  const m = /^[—–]\s*/.exec(reszta[0].value);
  if (!m) return undefined;
  return { a, opis: przytnij([tekst(reszta[0].value.slice(m[0].length)), ...reszta.slice(1)]) };
}

const adresBez = (h) => String(h ?? '').split(/[?#]/)[0];
const rozszerzenie = (h) => adresBez(h).match(/\.([a-z0-9]{2,5})$/i)?.[1];
const jestPlikiem = (h) => !!rozszerzenie(h) || /(^|\/)pliki\//.test(adresBez(h));
// typ pozycji na liście plików (wzorzec: „PDF”, „strona ↗”): rozszerzenie pliku, strona zewnętrzna albo nasza podstrona
const typPliku = (h, ctx) => {
  const roz = rozszerzenie(h);
  if (roz) return roz.toUpperCase();
  if (zewnetrzny(String(h ?? ''), ctx.site, ctx.base)) return ctx.en ? 'website' : 'strona';
  return ctx.en ? 'page' : 'strona';
};
// ikona „plik” (src/components/Ikona.astro, rozmiar 18)
const IKONA_PLIKU = '<svg class="ico " style="width:18px;height:18px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';

const naPliki = (lista, ctx) => {
  lista.properties = { ...lista.properties, className: ['pliki'] };
  lista.children = pozycje(lista).map((li) => {
    const { a, opis } = linkPunktu(li);
    const href = a.properties?.href;
    a.children = [
      { type: 'raw', value: IKONA_PLIKU },
      el('span', null, [...a.children, ...(opis.length ? [el('small', null, opis)] : [])]),
      el('span', 'typ', [tekst(typPliku(href, ctx))]),
    ];
    li.children = [a];
    return li;
  });
  return zBlokiem(lista);
};

const naLinki = (lista) => {
  lista.properties = { ...lista.properties, className: ['linki'] };
  lista.children = pozycje(lista).map((li) => {
    const { a, opis } = linkPunktu(li);
    li.children = [a, ...(opis.length ? [el('small', null, opis)] : [])];
    return li;
  });
  return zBlokiem(lista);
};

const listaLinkow = (n) => jest(n, 'ul') && pozycje(n).length > 0 && pozycje(n).every(linkPunktu);
// czy w sekcji jest lista linków z choć jednym plikiem (wtedy wszystkie listy linków w sekcji to listy plików)
const maPliki = (nodes) => nodes.some((n) => listaLinkow(n) && pozycje(n).some((li) => jestPlikiem(linkPunktu(li).a.properties?.href)));

function przeksztalc(n, ctx) {
  if (sam(n, 'a')) return zBlokiem(el('ul', 'linki', [el('li', null, [sam(n, 'a')])]));
  if (jest(n, 'ul')) {
    const li = pozycje(n);
    if (!li.length) return n;
    const L = li.map(linie);
    if (L.every((x) => kontakt(x))) return naKontakty(n);
    const pp = L.map((x) => (x[0]?.linia ? pogrubiony(x[0].linia) : undefined));
    if (pp.every(Boolean) && L.some((x, i) => x.length > 1 || pp[i].reszta.length)) return naDwa(n);
    if (listaLinkow(n)) return ctx.pliki ? naPliki(n, ctx) : naLinki(n);
    return n;
  }
  if (jest(n, 'ol')) {
    const pierwszy = pozycje(n)[0];
    const L = pierwszy ? linie(pierwszy) : [];
    return L[0]?.linia && pogrubiony(L[0].linia) ? naEtapy(n, ctx.slowo) : n;
  }
  if (jest(n, 'blockquote')) {
    const b = bloki(n);
    const g = b.length >= 2 ? sam(b[0], 'strong') : undefined;
    // specjalność: ramka uwagi jak dotąd w szablonie („Dla kogo”): div.uwaga, etykieta i tekst w osobnym div
    if (g && ctx.klasaRamki) return zBlokiem(el('div', 'uwaga', [el('span', 'etyk', g.children), el('div', ctx.klasaRamki, b.slice(1))]));
    if (g) n.children = [el('span', 'etyk', g.children), ...b.slice(1)];
    return n;
  }
  if (jest(n, 'table') && ctx.tab) {
    n.properties = { ...n.properties, className: ['tab'] };
    return zBlokiem(n);
  }
  return n;
}

// ---------- pytania (### zakończony „?”) ----------
const jestNaglowkiem = (n) => n?.type === 'element' && /^h[1-6]$/.test(n.tagName);
const pytanie = (n) => jest(n, 'h3') && /\?\s*$/.test(tekstW(n));
function pytania(nodes) {
  const out = [];
  let faq;
  for (let i = 0; i < nodes.length;) {
    const n = nodes[i];
    if (!pytanie(n)) { out.push(n); faq = undefined; i++; continue; }
    let j = i + 1;
    while (j < nodes.length && !jestNaglowkiem(nodes[j])) j++;
    if (!faq) { faq = zBlokiem(el('div', 'faq')); out.push(faq); }
    faq.children.push(el('details', null, [el('summary', null, n.children), el('div', null, nodes.slice(i + 1, j))]));
    i = j;
  }
  return out;
}

// ---------- tabela z klikalnymi wierszami (:::tabela{klikalne}, zlecenie 78, makieta Infrastruktury informatycznej) ----------
// Wiersz, którego pierwsza komórka to jeden link, dostaje tr.klik, a link a.cel (CSS rozciąga go na cały wiersz, bez zagnieżdżania
// linków; inne linki w wierszu leżą nad nim). Pod tabelą, w tym samym bloku, najwyżej jedno pytanie ### z odpowiedzią — jak w :::pytania;
// staje się ostatnim wierszem tabeli tr.pyt z jedną komórką na wszystkie kolumny: details > summary (pytanie i strzałka) + div (odpowiedź).
const STRZALKA_PYTANIA = '<svg class="znak" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const ZAPIS_KLIKALNEJ = 'Zapis: :::tabela{klikalne}, tabela Markdown, pod nią nieobowiązkowo jedno pytanie ### z odpowiedzią, :::.';
function naKlikalna(b, n, fail, transform) {
  const [tab, ...reszta] = b;
  if (!jest(tab, 'table')) fail(`Blok tabela{klikalne} zaczyna się od tabeli Markdown${b.some((x) => jest(x, 'h3')) ? ' (pytanie ### stoi pod tabelą)' : ''}. ${ZAPIS_KLIKALNEJ}`, n);
  if (reszta.some((x) => jest(x, 'table'))) fail(`Blok tabela{klikalne} ma jedną tabelę. ${ZAPIS_KLIKALNEJ}`, n);
  if (reszta.length && !jest(reszta[0], 'h3')) fail(`Pod tabelą w bloku tabela{klikalne} może stać tylko pytanie ### z odpowiedzią. ${ZAPIS_KLIKALNEJ}`, n);
  const naglowki = reszta.filter(jestNaglowkiem);
  if (naglowki.length > 1) fail(`Blok tabela{klikalne} ma najwyżej jedno pytanie ###. ${ZAPIS_KLIKALNEJ}`, n);
  if (naglowki.length === 1 && reszta.length === 1) fail(`Pytanie ### w bloku tabela{klikalne} wymaga odpowiedzi pod nim. ${ZAPIS_KLIKALNEJ}`, n);
  tab.properties = { ...tab.properties, className: ['tab', 'klikalne'] };
  const czesci = bloki(tab);
  const wiersze = (cz) => (cz ? bloki(cz).filter((x) => jest(x, 'tr')) : []);
  let tbody = czesci.find((x) => jest(x, 'tbody'));
  for (const tr of wiersze(tbody)) {
    const td = bloki(tr)[0];
    const d = td ? bloki(td) : [];
    if (d.length !== 1 || !jest(d[0], 'a')) continue;
    tr.properties = { ...tr.properties, className: ['klik'] };
    const kl = d[0].properties.className;
    d[0].properties.className = [...(Array.isArray(kl) ? kl : kl ? [kl] : []), 'cel'];
  }
  if (naglowki.length) {
    const [h, ...odp] = reszta;
    const kolumn = Math.max(1, ...czesci.flatMap(wiersze).map((tr) => bloki(tr).filter((c) => jest(c, 'td') || jest(c, 'th')).length));
    const pyt = el('tr', 'pyt', [el('td', null, [el('details', null, [
      el('summary', null, [el('span', null, h.children), { type: 'raw', value: STRZALKA_PYTANIA }]),
      el('div', null, transform(odp)),
    ])], { colSpan: kolumn })]);
    if (!tbody) { tbody = el('tbody'); tab.children.push(tbody); }
    tbody.children.push(pyt);
  }
  return tab;
}

// ---------- lista z kreskami (specjalność: „Co będziesz umieć”, „Przykładowe tematy prac”) ----------
// Punkt w jednej linii: sam tekst (bez <p>, także z listy „luźnej”, jaką bywa zapis edytora). opisPo: „Tytuł — opis” →
// tytuł i span.sp-opis „ — opis”; tytuł wyglądający na polski na stronie EN (ctx.polski) w <span lang="pl">.
function opisPo(linia, ctx) {
  const k = linia.findIndex((n) => n.type === 'text' && n.value.includes(' — '));
  let tytul = linia;
  let opis = [];
  if (k >= 0) {
    const t = linia[k].value;
    const i = t.indexOf(' — ');
    tytul = przytnij([...linia.slice(0, k), tekst(t.slice(0, i))]);
    opis = [el('span', 'sp-opis', [tekst(` — ${t.slice(i + 3).replace(/^\s+/, '')}`), ...linia.slice(k + 1)])];
  }
  if (ctx.en && !ctx.polskaTresc && ctx.polski?.(tekstW({ children: tytul }))) tytul = [el('span', null, tytul, { lang: 'pl' })];
  return [...tytul, ...opis];
}

const naKreski = (lista, ctx) => {
  lista.properties = { ...lista.properties, className: ['kreski'] };
  for (const li of pozycje(lista)) {
    const L = linie(li);
    if (L.length === 1 && L[0].linia) li.children = ctx.opisPo ? opisPo(L[0].linia, ctx) : L[0].linia;
  }
  return zBlokiem(lista);
};

// ---------- kierunki i specjalności: sekcje po ## ----------
// układ sekcji: przekształcone bloki; w „prozie” kolejne zwykłe węzły w div.prose
function uklad(nodes, typ, ctx) {
  const prz = nodes.map((n) => {
    const p = ctx.jawne ? n : przeksztalc(n, ctx);
    return ctx.kreski && jest(p, 'ul') && !jestBlokiem(p) ? naKreski(p, ctx) : p;
  });
  if (typ !== 'proza') return prz;
  const out = [];
  let prose;
  for (const n of prz) {
    if (jestBlokiem(n)) { out.push(n); prose = undefined; continue; }
    if (!prose) { prose = el('div', 'prose'); out.push(prose); }
    prose.children.push(n);
  }
  return out;
}

const kopia = (x) => structuredClone(x);
// „Program studiów”: ### to zakładki (.tresc-taby i panele .kier-prog jak dotąd); akapit w panelu — p.dotyczy.
// Jedna podsekcja albo brak ### — jeden panel bez zakładek. Bez JS wszystkie panele jeden pod drugim, z podpisami.
function zakladki(nodes, ctx, etykietaSekcji) {
  const prefix = ctx.tabPrefix ?? '';
  const iH = nodes.flatMap((n, i) => (jest(n, 'h3') ? [i] : []));
  const wstep = iH.length ? nodes.slice(0, iH[0]) : [];
  const czesci = iH.length ? iH.map((i, k) => ({ h: nodes[i], tresc: nodes.slice(i + 1, iH[k + 1] ?? nodes.length) })) : [{ tresc: nodes }];
  const wiele = czesci.length > 1;
  const panel = (c, i) => zBlokiem(el('div', 'kier-prog', [
    ...(wiele ? [el('p', 'kier-podpis', kopia(c.h.children))] : c.h ? [c.h] : []),
    ...c.tresc.map((n) => (jest(n, 'p') && !sam(n, 'a') ? el('p', 'dotyczy', n.children) : (ctx.jawne ? n : przeksztalc(n, ctx)))),
  ], { ...(wiele ? { role: 'tabpanel' } : {}), id: `${prefix}prog-${i}`, ...(wiele ? { ariaLabelledBy: `${prefix}tab-${i}` } : {}), dataPanel: '' }));
  const taby = wiele
    ? [zBlokiem(el('div', 'tresc-taby', czesci.map((c, i) => el('button', null, kopia(c.h.children), {
      type: 'button', role: 'tab', id: `${prefix}tab-${i}`, ariaControls: `${prefix}prog-${i}`, ariaSelected: i === 0 ? 'true' : 'false', tabIndex: i === 0 ? 0 : -1,
    })), { role: 'tablist', ariaLabel: etykietaSekcji }))]
    : [];
  return [...wstep.map((n) => ctx.jawne ? n : przeksztalc(n, ctx)), ...taby, ...czesci.map(panel)];
}

const slug = (s) => s.toLocaleLowerCase('pl').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Treść kierunku albo specjalności: <section id aria-labelledby> dla każdego ##; zwraca listę sekcji do spisu „Na tej stronie”.
// typ: 'kierunek' | 'specjalnosc' (kotwice z kotwice.mjs). opcje: lang ('pl', gdy na /en pokazujemy treść polską) oraz
//   kierunek: specjalnosci — czy kierunek ma kafelki specjalności (miejsce: komentarz <!--specjalnosci-->);
//   specjalność: wstawki — { seminaria, opiekun, wybor: czy są dane } (miejsce sekcji liczonej: komentarz <!--wstaw:nazwa-->),
//     naglowki — { seminaria, opiekun: tekst nagłówka sekcji dopisanej przez stronę; opiekun zastępuje też tekst edytora
//     (liczba pojedyncza albo mnoga zależy od liczby opiekunów) }, klasaRamki — klasa tekstu w ramce uwagi („Dla kogo”);
//     dane (wynik) — { etapy: [{ etyk, t }], grupy: [{ nazwa, n }] } z sekcji „Jak przebiega” i „Czego się uczysz”
//     (liczby banera specjalności);
//   zwykła strona: wstawki — { kontakt } (zlecenie 75, TYP_WSTAWKI niżej).
const wstaw = (nazwa) => ({ type: 'comment', value: `wstaw:${nazwa}` });

// ---------- bloki „Warto wiedzieć” (zlecenie 47) ----------
// Punkty są już sprawdzone w remark-jawne-bloki.mjs (złe linie wypadły z bloku). Opcje strony: ww = { lata — liczba z pola „Lata”
// (punkt „W skrócie” z tą wartością albo podpisem „lata życia”/„rok urodzenia” strona pomija), portrety — { plik sylwetki: HTML
// małego portretu } tylko dla sylwetek widocznych (widoczny(): przy fladze TYLKO_OPUBLIKOWANE szkice bez portretu; sam link do szkicu
// zamienia w tekst src/middleware.ts), bledy (wynik) — złe linie bloków do ramki na Podglądzie }.
// :::w-skrocie — `- **wartość** — podpis` → dl.ww2-skrot (wartość dt, podpis dd; podpis to Markdown w jednej linii, z linkami).
function naWSkrocie(lis, ww) {
  const dl = el('dl', 'ww2-skrot');
  for (const li of lis) {
    const l = linie(li)[0]?.linia ?? [];
    if (!jest(l[0], 'strong')) continue;
    let reszta = przytnij(l.slice(1));
    if (reszta[0]?.type === 'text') reszta = przytnij([tekst(reszta[0].value.replace(/^\s*[—–-]\s*/, '')), ...reszta.slice(1)]);
    if (pomijanyPunkt(tekstW(l[0]).trim(), reszta.map(tekstW).join(''), ww.lata)) continue;
    dl.children.push(el('div', null, [el('dt', null, l[0].children), el('dd', null, reszta)]));
  }
  return dl.children.length ? [zBlokiem(dl)] : [];
}
// :::laureaci — `- **rok** kto — [aktualność](/aktualnosci/…)` → ul.ww2-l (rok, osoba, „aktualność →” z tekstem dla czytnika).
// „kto” jako sam link do sylwetki (/instytut/warto-wiedziec/<plik>) dostaje mini portret; część po „ — ” opcjonalna.
function naLaureatow(lis, ww) {
  const ul = el('ul', 'ww2-l');
  for (const li of lis) {
    const l = linie(li)[0]?.linia ?? [];
    if (!jest(l[0], 'strong')) continue;
    const reszta = przytnij(l.slice(1));
    let kto = reszta, po = [];
    for (let i = 0; i < reszta.length; i++) {
      const m = reszta[i].type === 'text' && /\s[—–-]\s/.exec(reszta[i].value);
      if (!m) continue;
      kto = przytnij([...reszta.slice(0, i), tekst(reszta[i].value.slice(0, m.index))]);
      po = przytnij([tekst(reszta[i].value.slice(m.index + m[0].length)), ...reszta.slice(i + 1)]);
      break;
    }
    const ktoTekst = kto.map(tekstW).join('').replace(/\s+/g, ' ').trim();
    // „kto” z jednym linkiem do sylwetki (obok najwyżej zwykły tekst, np. „prof. [Marek Bożejko](…)”): cały napis staje się linkiem
    // z mini portretem, jak w prototypie; link do szkicu przy fladze — bez portretu (portrety mają tylko sylwetki widoczne)
    const linki = kto.filter((x) => jest(x, 'a'));
    const link = linki.length === 1 && kto.every((x) => x === linki[0] || x.type === 'text') ? linki[0] : undefined;
    const plik = link && /^(?:\/en)?\/instytut\/warto-wiedziec\/([a-z0-9-]+)\/?$/.exec(String(link.properties?.href ?? ''))?.[1];
    const portret = plik && ww.portrety?.[plik];
    if (link && portret) {
      const caly = el('a', 'ww2-l-os', [{ type: 'raw', value: portret }, ...kto.flatMap((x) => (x === link ? link.children : [x]))], { href: link.properties.href });
      kto = [caly];
    }
    const poLink = po.length === 1 && jest(po[0], 'a') ? po[0] : undefined;
    if (poLink) poLink.children = [...poLink.children, el('span', 'sr-only', [tekst(`: ${ktoTekst}`)]), el('span', null, [tekst(' →')], { ariaHidden: 'true' })];
    ul.children.push(el('li', null, [el('span', 'ww2-l-rok', l[0].children), el('span', 'ww2-l-kto', kto), ...(po.length ? [poLink ?? el('span', 'ww2-l-po', po)] : [])]));
  }
  return ul.children.length ? [zBlokiem(ul)] : [];
}
const ZAMIENIA_NAGLOWEK = new Set(['opiekun']);
// Wstawki spoza specjalności (zlecenie 75): kontakt — zwykła strona (Strony), osoby z pola „Osoby ze spisu (kontakt)”.
// Miejsce w HTML jak przy specjalności: komentarz <!--wstaw:kontakt-->, blok wstawia widok Strona.astro. opcje.wstawki.kontakt:
// czy są dane — wartość albo funkcja, wołana dopiero, gdy wstawka jest w tekście (bez wstawki nic się nie liczy ani nie ostrzega).
// Zlecenie 82: kontakt-instytutu (blok „Kontakt i dojazd” ze strony /instytut: dane z Web-Ustawienia, godziny działu i mapa) i w-sieci
// (Facebook, YouTube i portal usług z Web-Ustawienia) — też tylko zwykłe Strony, w HTML <!--wstaw:kontakt-instytutu--> i <!--wstaw:w-sieci-->,
// bloki wstawia TrescZKontaktem.astro. Bez danych w ustawieniach wstawka znika (a sekcja ## z samą wstawką razem z nią).
const TYP_WSTAWKI = { kontakt: 'strona', 'kontakt-instytutu': 'strona', 'w-sieci': 'strona' };

// Jawne strony nie odgadują bloków ani wstawek z nazw nagłówków.
function jawnaSekcja(tree, ctx, opcje, typ, file) {
  const usedIds = new Set(), usedInserts = new Set();
  let tabGroups = 0;
  // nazwa bieżącej sekcji ## (opis pustej pary w :::pary na plakietce stanu budowy)
  let sekcja = '';
  const fail = (message, node) => file.fail(message, node);
  const listIn = (node, tag) => {
    const b = bloki(node);
    if (b.length !== 1 || !jest(b[0], tag)) fail(`Blok ${node.properties.dataBlok} wymaga jednej listy ${tag}.`, node);
    return b[0];
  };
  // Zwykły Markdown jest prozą domyślnie. Oddzielne znaczniki wymagane są
  // wyłącznie dla specjalnych układów. Zachowujemy też dawne :::proza.
  const prose = (nodes, implicit = false) => {
    const out = []; let group;
    for (const child of nodes) {
      const special = jestBlokiem(child) || jest(child, 'section') || jest(child, 'h2') || child.type === 'comment'
        || ['prose', 'dwa', 'kafelek', 'etapy', 'kontakty', 'linki', 'pliki', 'faq', 'uwaga', 'tresc-taby', 'kier-prog', 'tab', 'kreski', 'pary', 'ww2-skrot', 'ww2-l'].some((c) => child.properties?.className?.includes(c));
      if (special) { out.push(child); group = undefined; }
      else { if (!group) { group = el('div', 'prose', [], implicit ? { dataProzaDomyslna: '' } : {}); out.push(group); } group.children.push(child); }
    }
    return out;
  };
  const transform = (nodes) => nodes.flatMap((n) => {
    const insert = n.properties?.dataWstawka;
    if (insert) {
      const dla = TYP_WSTAWKI[insert] ?? 'specjalnosc';
      if (typ !== dla) fail(dla === 'strona' ? `Wstawka ${insert} jest przeznaczona dla zwykłych stron (Strony).` : `Wstawka ${insert} jest przeznaczona dla specjalności.`, n);
      if (usedInserts.has(insert)) fail(`Powtórzona wstawka ${insert}.`, n);
      usedInserts.add(insert);
      const dane = opcje.wstawki?.[insert];
      return (typeof dane === 'function' ? dane() : dane) ? [wstaw(insert)] : [];
    }
    const kind = n.properties?.dataBlok;
    if (!kind) return [n];
    if (kind === 'proza') {
      // Zwykła strona ma już zewnętrzne .prose w swoim szablonie.
      // Nie dodajemy drugiego kontenera zmieniającego odstępy pierwszych akapitów.
      if (typ === 'strona') return transform(bloki(n));
      return prose(transform(bloki(n)));
    }
    if (kind === 'specjalnosci') {
      if (typ !== 'kierunek') fail('Kafelki specjalności należą do kierunku.', n);
      // Pełna zawartość kafelków jest Markdownem kierunku, bez automatycznego dopisywania.
      const ul = listIn(n, 'ul');
      if (!pozycje(ul).every((li) => pogrubiony(linie(li)[0]?.linia))) fail('Każdy kafelek zaczyna się od **Tytułu** i opisu po —.', n);
      const result = naDwa(ul);
      result.properties.className.push('kier-spec');
      for (const li of pozycje(result)) for (const dl of li.children.filter((x) => jest(x, 'dl'))) {
        for (let i = 0; i < dl.children.length; i += 2) if (tekstW(dl.children[i]).trim() === 'Etykieta') {
          li.children.unshift(el('span', 'etyk', dl.children[i + 1].children)); dl.children.splice(i, 2); break;
        }
        if (!dl.children.length) li.children = li.children.filter((x) => x !== dl);
      }

      return [result];
    }
    if (kind === 'kafelki') {
      const ul = listIn(n, 'ul');
      if (!pozycje(ul).every((li) => pogrubiony(linie(li)[0]?.linia))) fail('Każdy kafelek wymaga **Tytułu**; opis oddziel przez —.', n);
      return [naDwa(ul)];
    }
    if (kind === 'kafelek') {
      // zlecenie 76: szeroki pasek (wariant A z makiety; wcześniej, w zleceniu 75, kafelek na środku). Jeden punkt jak w kontaktach:
      // „*Etykieta* **Tytuł**”, zdanie opisu, lista usług „**Nazwa** — opis”, linie z samym linkiem: przycisk i link „… →” (naKafelek).
      const li = pozycje(listIn(n, 'ul'));
      const k = li.length === 1 ? kafelekPunktu(linie(li[0])) : undefined;
      if (!k) fail('Blok kafelek to jeden punkt: *Etykieta* **Tytuł**, zdanie opisu, lista usług (- **Nazwa** — opis) i w osobnych liniach najwyżej dwa linki: przycisk i link „… →”. Kilka kafelków: blok kafelki.', n);
      return [naKafelek(k)];
    }
    if (kind === 'etapy') {
      const ol = listIn(n, 'ol');
      if (!pozycje(ol).every((li) => pogrubiony(linie(li)[0]?.linia))) fail('Każdy krok wymaga **Etykieta: Tytuł**. Sprawdź wcięcia.', n);
      return [naEtapy(ol, ctx.slowo)];
    }
    if (kind === 'kontakty') {
      const ul = listIn(n, 'ul');
      if (!pozycje(ul).every((li) => kontakt(linie(li)))) fail('Kontakt wymaga *roli* i **osoby**.', n);
      // zlecenie 82: {szerokie} albo pozycja z „ze spisu:” lub listą par — karty (kartaKontaktu); inne bloki jak dotąd
      const szerokie = n.properties.dataSzerokie !== undefined;
      if (!szerokie && !pozycje(ul).some((li) => kartaZeSpisu(kontakt(linie(li)).dalej))) return [naKontakty(ul)];
      const karty = naKartyKontaktu(ul, ctx, { szerokie, spis: opcje.spis, braki: opcje.braki });
      return karty ? [karty] : [];
    }
    if (kind === 'linki' || kind === 'pliki') {
      const ul = listIn(n, 'ul');
      if (!listaLinkow(ul)) fail('Każdy punkt listy odnośników musi zawierać link i ewentualny opis po —.', n);
      return [kind === 'pliki' ? naPliki(ul, ctx) : naLinki(ul)];
    }
    if (kind === 'kreski' || kind === 'tematy') return [naKreski(listIn(n, 'ul'), { ...ctx, opisPo: kind === 'tematy' })];
    if (kind === 'pary') {
      // zlecenie 45: „- **Etykieta:** treść” → dl.pary (etykieta obok treści, linie między parami); dalsze linie punktu w tej samej treści
      // zlecenie 82: pusta para („- **REGON:**”) — na Podglądzie znacznik w miejscu treści (opcje.braki), na stronie publicznej wiersz znika
      const ul = listIn(n, 'ul');
      const pary = pozycje(ul).map((li) => paraPunktu(linie(li), true));
      if (!pary.every(Boolean)) fail('Każdy punkt bloku pary zaczyna się od **Etykiety:** i treści, np. - **Gdzie:** sala 202.', n);
      const braki = opcje.braki ?? domyslneBraki;
      const wiersze = pary.flatMap(({ etyk, tresc }) => {
        if (tresc.length) return [el('dt', null, etyk), el('dd', null, tresc)];
        const opis = `${sekcja ? `${sekcja}: ` : ''}${tekstW({ children: etyk }).trim()}`;
        return braki({ rodzaj: 'dane', opis }) ? [el('dt', null, etyk), el('dd', null, [znacznikDanych(ctx.en)])] : [];
      });
      return wiersze.length ? [zBlokiem(el('dl', 'pary', wiersze))] : [];
    }
    if (kind === 'grafik') {
      // zlecenie 45: grafik dyżurów. Błędy linii nie zatrzymują budowy (grafik zmieniają też studenci-redaktorzy): parser je zbiera,
      // a widok strony pokazuje na Podglądzie czerwoną ramkę. W HTML tylko znacznik <!--wstaw:grafik-->, w jego miejsce widok
      // (Strona.astro) wstawia plan z kalendarzem zajęć; wynik parsera w opcje.grafik. Drugi blok na stronie: błąd w tej samej ramce.
      if (typ !== 'strona') fail('Blok grafik jest dla zwykłych stron (np. Strony studiów).', n);
      if (opcje.grafik) {
        opcje.grafik.bledy.push({ nr: 1, tekst: `:::grafik (linia ${n.properties.dataLinia ?? '?'} treści)`, powod: POWODY.drugi });
        return [];
      }
      opcje.grafik = parsujGrafik(JSON.parse(n.properties.dataZrodlo ?? '[]'));
      return [wstaw('grafik')];
    }
    if (kind === 'w-skrocie' || kind === 'laureaci') {
      const ww = (opcje.ww ??= {});
      (ww.bledy ??= []).push(...JSON.parse(n.properties.dataBledy ?? '[]').map((b) => ({ ...b, blok: kind })));
      const lis = bloki(n).filter((x) => jest(x, 'ul')).flatMap(pozycje);
      return kind === 'w-skrocie' ? naWSkrocie(lis, ww) : naLaureatow(lis, ww);
    }
    if (kind === 'tabela') {
      const b = bloki(n);
      if (n.properties.dataKlikalne !== undefined) return [naKlikalna(b, n, fail, transform)];
      if (b.length !== 1 || !jest(b[0], 'table')) fail(`Blok tabela wymaga jednej tabeli Markdown.${b.some((x) => jest(x, 'h3')) ? ' Pytanie ### pod tabelą działa w bloku :::tabela{klikalne}.' : ''}`, n);
      b[0].properties = { ...b[0].properties, className: ['tab'] };
      return b;
    }
    if (kind === 'pytania') {
      const b = bloki(n);
      if (!b.some((x) => jest(x, 'h3'))) fail('Blok pytania wymaga nagłówków ###.', n);
      // W jawnym bloku nazwa pytania nie musi kończyć się znakiem zapytania.
      const out = []; let faq;
      for (let i = 0; i < b.length;) {
        if (!jest(b[i], 'h3')) { out.push(b[i++]); continue; }
        let j = i + 1; while (j < b.length && !jestNaglowkiem(b[j])) j++;
        if (!faq) { faq = el('div', 'faq'); out.push(faq); }
        faq.children.push(el('details', null, [el('summary', null, b[i].children), el('div', null, transform(b.slice(i + 1, j)))])); i = j;
      }
      return out;
    }
    if (kind === 'ramka') {
      const title = n.properties.dataTytul;
      if (!title) fail('Ramka wymaga etykiety: :::ramka{tytul="Dla kogo"}.', n);
      const label = el('span', 'etyk', [tekst(title)]), body = transform(bloki(n));
      if (typ === 'strona') return [el('blockquote', null, [label, ...body])];
      return [el('div', 'uwaga', [label, el('div', ctx.klasaRamki ?? null, body)])];
    }
    if (kind === 'zakladki') {
      const b = transform(bloki(n));
      // zakladki() zachowuje dotychczasowy HTML; zawartość już przetworzona jawnie.
      return zakladki(b, { ...ctx, jawne: true, tabPrefix: `blok-${++tabGroups}-` }, ctx.slowo === 'Step' ? 'Tabs' : 'Zakładki');
    }
    fail(`Nieobsługiwany blok ${kind}.`, n);
  });
  const children = bloki(tree), sections = [], out = [];
  let current;
  for (const n of children) {
    if (jest(n, 'h2')) {
      const label = tekstW(n).trim();
      sekcja = label;
      const id = n.properties?.dataSekcjaId || slug(label) || 'sekcja';
      if (usedIds.has(id)) fail(`Powtórzony identyfikator sekcji ${id}.`, n);
      usedIds.add(id); n.properties = { id: `${id}-h` };
      if (typ === 'strona') {
        n.properties = { id };
        out.push(n); sections.push({ id, etykieta: label });
        continue;
      }
      current = el('section', null, [n], { id, ariaLabelledBy: `${id}-h`, ...(opcje.lang ? { lang: opcje.lang } : {}) });
      out.push(current); sections.push({ id, etykieta: label });
    } else (current ? current.children : out).push(...transform([n]));
  }
  const nonempty = (n) => (n.type !== 'comment' || /^wstaw:/.test(n.value)) && !(n.type === 'raw' && /^<!--/.test(n.value)) && !pusty(n);
  if (typ === 'strona') {
    // zlecenie 76: blok :::kontakty zaraz po wstawce ::kontakt stoi z nią w jednej siatce (osoby ze spisu, potem pozycje bloku): znacznik
    // <!--wstaw:kontakt--> idzie na początek div.kontakty, a TrescZKontaktem.astro wstawia w to miejsce same pozycje, bez drugiej ramki.
    for (let i = 0; i < out.length; i++) {
      if (out[i].type !== 'comment' || out[i].value !== 'wstaw:kontakt') continue;
      let j = i + 1;
      while (j < out.length && pusty(out[j])) j++;
      if (jest(out[j], 'div') && out[j].properties?.className?.includes('kontakty')) { out[j].children.unshift(out[i]); out.splice(i, 1); }
    }
    const flat = out.filter((n, i) => {
      if (!jest(n, 'h2')) return true;
      let end = out.findIndex((x, j) => j > i && jest(x, 'h2'));
      if (end < 0) end = out.length;
      return out.slice(i + 1, end).some(nonempty);
    });
    // Typografia podstron Popularyzacji: pierwszy akapit po pierwszym
    // nagłówku zachowuje dotychczasowe wyróżnienie niezależnie od jego nazwy.
    const firstH2 = flat.findIndex((n) => jest(n, 'h2'));
    const intro = flat[firstH2 + 1];
    if (opcje.wstepPoH2 && firstH2 >= 0 && jest(intro, 'p')) intro.properties = { ...intro.properties, className: ['wst'] };
    tree.children = flat;
    return sections.filter((s) => flat.some((n) => jest(n, 'h2') && n.properties.id === s.id));
  }
  const visible = out.filter((n) => !jest(n, 'section') || n.children.slice(1).some(nonempty));
  for (const section of visible.filter((n) => jest(n, 'section'))) section.children = [section.children[0], ...prose(section.children.slice(1), true)];
  tree.children = prose(visible, true);
  const ids = new Set(visible.filter((n) => jest(n, 'section')).map((n) => n.properties.id));
  return typ === 'strona' ? sections : sections.filter((s) => ids.has(s.id));
}

function sekcjeTresci(tree, ctx, opcje, typ) {
  const dzieci = bloki(tree);
  const iH2 = dzieci.flatMap((n, i) => (jest(n, 'h2') ? [i] : []));
  const lang = opcje.lang ? { lang: opcje.lang } : {};
  const c0 = { ...ctx, polskaTresc: !!opcje.lang, ...(typ === 'specjalnosc' ? { klasaRamki: opcje.klasaRamki } : {}) };
  const wynik = [];
  const sek = []; // { node, wpis, k } — sekcja, pozycja spisu, miejsce w kolejności kotwic typu (-1: spoza listy)
  const uzyte = new Set();
  const porzadek = kolejnosc(typ);
  const wstawki = opcje.wstawki ?? {};
  const wstawione = new Set();
  const dane = { etapy: [], grupy: [] };
  const przed = dzieci.slice(0, iH2[0] ?? dzieci.length);
  if (przed.length) wynik.push(...uklad(pytania(przed), 'proza', { ...c0, pliki: maPliki(przed), tab: false }).map((n) => (jest(n, 'div') ? { ...n, properties: { ...n.properties, ...lang } } : n)));
  let zeSpecjalnosciami = false;
  const noweId = (baza) => {
    let id = baza;
    for (let n = 2; uzyte.has(id); n++) id = `${baza}-${n}`;
    uzyte.add(id);
    return id;
  };
  const sekcja = (h, srodek, etykietaH, id, krotka, kId) => {
    h.properties = { id: `${id}-h` };
    return { node: el('section', null, [h, ...srodek], { id, ariaLabelledBy: `${id}-h`, ...lang }), wpis: { id, etykieta: etykietaH, ...(krotka ? { krotka } : {}) }, k: porzadek.indexOf(kId) };
  };
  // nagłówek wstawki z osią (np. „Wybór specjalności”) — wtedy wstawka idzie pod niego, nie na koniec osi
  const naglowkiWstawek = new Set(iH2.map((i) => kotwica(tekstW(dzieci[i]).replace(/\s+/g, ' ').trim(), typ)?.wstawka).filter(Boolean));
  iH2.forEach((i, k) => {
    const h = dzieci[i];
    const tresc = dzieci.slice(i + 1, iH2[k + 1] ?? dzieci.length);
    let etykietaH = tekstW(h).replace(/\s+/g, ' ').trim();
    const kt = kotwica(etykietaH, typ);
    if (kt?.wstawka && !wstawki[kt.wstawka] && !tresc.length) return; // sekcja liczona bez danych i bez tekstu: bez nagłówka
    if (kt?.rola === 'specjalnosci') {
      if (!opcje.specjalnosci && !tresc.length) return; // kierunek bez specjalności: bez pustego nagłówka
      zeSpecjalnosciami = true;
    }
    const id = noweId(kt?.id ?? (slug(etykietaH) || 'sekcja'));
    const c = { ...c0, pliki: kt?.pliki !== false && maPliki(tresc), tab: (kt?.uklad ?? 'proza') === 'bloki', kreski: kt?.lista === 'kreski', opisPo: !!kt?.opisPo };
    const srodek = kt?.rola === 'program' ? zakladki(tresc, c, etykietaH) : uklad(pytania(tresc), kt?.uklad ?? 'proza', c);
    if (kt?.rola === 'specjalnosci' && opcje.specjalnosci) srodek.push({ type: 'comment', value: 'specjalnosci' });
    if (kt?.wstawka && wstawki[kt.wstawka] && !wstawione.has(kt.wstawka)) { srodek.push(wstaw(kt.wstawka)); wstawione.add(kt.wstawka); }
    if (kt?.wstawkaNaKoncu && wstawki[kt.wstawkaNaKoncu] && !naglowkiWstawek.has(kt.wstawkaNaKoncu) && !wstawione.has(kt.wstawkaNaKoncu)) {
      srodek.push(wstaw(kt.wstawkaNaKoncu));
      wstawione.add(kt.wstawkaNaKoncu);
    }
    if (kt?.wstawka && ZAMIENIA_NAGLOWEK.has(kt.wstawka) && opcje.naglowki?.[kt.wstawka]) {
      etykietaH = opcje.naglowki[kt.wstawka];
      h.children = [tekst(etykietaH)];
    }
    if (typ === 'specjalnosc' && kt?.id === 'przebieg') {
      for (const ol of srodek.filter((n) => jest(n, 'ol') && n.properties.className?.includes('etapy'))) {
        for (const li of pozycje(ol)) dane.etapy.push({ etyk: tekstW(li.children[0]).trim(), t: tekstW(li.children[1]).trim() });
      }
    }
    if (typ === 'specjalnosc' && kt?.id === 'przedmioty') {
      for (const n of srodek) {
        if (jest(n, 'h3')) dane.grupy.push({ nazwa: tekstW(n).replace(/\s+/g, ' ').trim(), n: 0 });
        else if (jest(n, 'ul') && dane.grupy.length) dane.grupy[dane.grupy.length - 1].n += pozycje(n).length;
      }
    }
    sek.push(sekcja(h, srodek, etykietaH, id, kt?.krotko, kt?.id));
  });
  if (opcje.specjalnosci && !zeSpecjalnosciami) {
    const etykietaH = NAGLOWEK_SPECJALNOSCI[ctx.en && !opcje.lang ? 'en' : 'pl'];
    sek.push(sekcja(el('h2', null, [tekst(etykietaH)]), [{ type: 'comment', value: 'specjalnosci' }], etykietaH, noweId('specjalnosci'), undefined, 'specjalnosci'));
  }
  // specjalność: sekcje liczone bez nagłówka w treści — w ich dawnym miejscu (kolejność kotwic); ramka wyboru bez osi —
  // na końcu pierwszej sekcji („O specjalności”), jak dotąd
  for (const kt of KOTWICE.filter((x) => x.typ === typ && x.wstawka)) {
    const w = kt.wstawka;
    if (!wstawki[w] || wstawione.has(w)) continue;
    wstawione.add(w);
    if (KOTWICE.some((x) => x.typ === typ && x.wstawkaNaKoncu === w)) {
      if (sek.length) sek[0].node.children.push(wstaw(w));
      else wynik.push(wstaw(w));
      continue;
    }
    const etykietaH = opcje.naglowki?.[w] ?? kt.nazwy[0];
    const nowa = sekcja(el('h2', null, [tekst(etykietaH)]), [wstaw(w)], etykietaH, noweId(kt.id), kt.krotko, kt.id);
    const gdzie = sek.findIndex((s) => s.k > nowa.k);
    sek.splice(gdzie < 0 ? sek.length : gdzie, 0, nowa);
  }
  wynik.push(...sek.map((s) => s.node));
  tree.children = wynik;
  if (typ === 'specjalnosc') opcje.dane = dane;
  return sek.map((s) => s.wpis);
}

export default function rehypeBloki(options = {}) {
  const en = options.lang === 'en';
  // polski — (tekst) => czy wygląda na polski (src/lib/jezykTekstu.ts; tematy prac na stronie EN dostają lang="pl")
  const ctx = { slowo: en ? 'Step' : 'Krok', en, site: options.site ?? '', base: options.base ?? '/', polski: options.polski };
  return (tree, file) => {
    const fm = file?.data?.astro?.frontmatter ?? {};
    for (const typ of ['kierunek', 'specjalnosc', 'strona']) {
      if (fm[typ] && typeof fm[typ] === 'object') {
        fm[typ].sekcje = fm[typ].jawne ? jawnaSekcja(tree, { ...ctx, ...(typ === 'specjalnosc' ? { klasaRamki: fm[typ].klasaRamki } : {}) }, fm[typ], typ, file) : sekcjeTresci(tree, ctx, fm[typ], typ);
        return;
      }
    }
    // zwykła strona: stałe id nagłówków ## (kotwice typu 'naglowek' w kotwice.mjs, np. „Office hours” → #konsultacje)
    for (const n of tree.children) {
      const id = jest(n, 'h2') && !n.properties?.id ? idNaglowka(tekstW(n).replace(/\s+/g, ' ').trim()) : undefined;
      if (id) n.properties = { ...n.properties, id };
    }
    if (fm.bloki !== true) return;
    const b = bloki(tree);
    const h = b.findIndex((n) => jest(n, 'h2'));
    if (jest(b[h + 1], 'p') && h >= 0) b[h + 1].properties = { ...b[h + 1].properties, className: ['wst'] };
    if (b.some(pytanie)) tree.children = pytania(b);
    // listy plików: decyzja na sekcję ## (od nagłówka do następnego)
    const pierwszyH2 = tree.children.findIndex((n) => jest(n, 'h2'));
    let pliki = maPliki(pierwszyH2 < 0 ? tree.children : tree.children.slice(0, pierwszyH2));
    tree.children = tree.children.map((n, i, all) => {
      if (jest(n, 'h2')) {
        const k = all.findIndex((m, j) => j > i && jest(m, 'h2'));
        pliki = maPliki(all.slice(i + 1, k < 0 ? all.length : k));
      }
      return przeksztalc(n, { ...ctx, pliki, tab: false });
    });
  };
}

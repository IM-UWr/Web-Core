import remarkDirective from 'remark-directive';
import remarkJawneBloki from '../plugins/remark-jawne-bloki.mjs';
// Renderowanie Markdownu z pól tekstowych (np. treść angielska wpisana w formularzu).
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeBase from '../plugins/rehype-base.mjs';
import rehypeZewn from '../plugins/rehype-zewn.mjs';
import rehypeBezpieczny from '../plugins/rehype-bezpieczny.mjs';
import rehypeBloki from '../plugins/rehype-bloki.mjs';
import rehypeLimity from '../plugins/rehype-limity.mjs';
import remarkWzoryEdytora from '../plugins/remark-wzory-edytora.mjs';
import { wygladaNaPolski } from './jezykTekstu';
import fs from 'node:fs';
import path from 'node:path';

import type { Lang } from './daty';

// osobny procesor dla stron /en: linki wewnętrzne w tekście dostają /en (src/plugins/rehype-base.mjs, opcja lang)
const procesory = new Map<string, Awaited<ReturnType<typeof createMarkdownProcessor>>>();

export interface Naglowek { depth: number; slug: string; text: string }
// ww — „Warto wiedzieć” (zlecenie 47): bloki :::w-skrocie i :::laureaci; wejście { lata, portrety }, wyjście bledy (złe linie)
// wstawki — zwykła strona (zlecenie 75): kontakt = czy blok kontaktu ze spisu ma dane (funkcja wołana dopiero, gdy ::kontakt jest
//   w tekście); w HTML w miejscu wstawki <!--wstaw:kontakt-->; zlecenie 82: tak samo kontakt-instytutu i w-sieci
// spis i braki (zlecenie 82, karty :::kontakty): spis(nazwa) — osoba z linii „ze spisu:” albo undefined; braki({ rodzaj, opis }) —
//   true: znacznik na Podglądzie (i wiersz plakietki), false: wiersz znika (strona publiczna)
type Wstawka = boolean | (() => boolean);
type TrybJawny = boolean | {
  wstepPoH2?: boolean; limityLinii?: boolean; ww?: Record<string, unknown>;
  wstawki?: { kontakt?: Wstawka; 'kontakt-instytutu'?: Wstawka; 'w-sieci'?: Wstawka };
  spis?: (nazwa: string) => { nazwa: string; email?: string; telefon?: string; pokoj?: string } | undefined;
  braki?: (b: { rodzaj: 'osoba' | 'dane'; opis: string }) => boolean;
};

// ---------- Błędy składni w treści (zlecenie 83) ----------
// Treść renderujemy z tekstu, nie z pliku, więc błąd (np. samotny „:::” 18.12.2026) zatrzymywał całą budowę z komunikatem
// „Failed to parse Markdown file "undefined"” — bez nazwy strony. Teraz każdy błąd renderowania trafia do
// .tresci/bledy-renderu.jsonl: komunikat, linia, fragment i niepuste linie wokół (po nich skrypty/bledy_budowy.py znajduje plik
// i pole w kopiach repozytoriów treści; adnotacja „Błąd składni” i czerwony pasek plakietki Podglądu).
// - Podgląd (PODGLAD=1): budowa idzie dalej. Linia z błędem zamienia się w czerwoną ramkę w tym miejscu strony (do 5 poprawek
//   jednej treści, np. zły koniec bloku i potem niezamknięty początek). Błąd bez linii: ramka na początku, a treść jako zwykły
//   Markdown, bez bloków.
// - Strona publiczna i budowa lokalna: błąd zatrzymuje budowę jak dotąd (zapis do pliku zostaje, więc adnotacja ma plik i linię).
const TOLERANCJA = process.env.PODGLAD === '1';
const ZNACZNIK = (n: number) => `ZNACZNIKBLEDUSKLADNI${n}X`;
interface BladSkladni { komunikat: string; linia?: number; fragment: string }
type Wynik = Awaited<ReturnType<Awaited<ReturnType<typeof createMarkdownProcessor>>['render']>>;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function zapiszBlad(b: BladSkladni, zrodlo: string, lang: Lang) {
  const linie = zrodlo.split('\n');
  const kontekst: string[] = [];
  let wiersz: number | undefined;
  if (b.linia && b.linia <= linie.length) {
    const przed: string[] = [], po: string[] = [];
    for (let i = b.linia - 2; i >= 0 && przed.length < 2; i--) if (linie[i].trim()) przed.unshift(linie[i]);
    for (let i = b.linia; i < linie.length && po.length < 2; i++) if (linie[i].trim()) po.push(linie[i]);
    if (linie[b.linia - 1].trim()) { wiersz = przed.length; kontekst.push(...przed, linie[b.linia - 1], ...po); }
  }
  try {
    const kat = path.join(process.cwd(), '.tresci');
    fs.mkdirSync(kat, { recursive: true });
    fs.appendFileSync(path.join(kat, 'bledy-renderu.jsonl'), JSON.stringify({ ...b, kontekst, wiersz, lang, podglad: TOLERANCJA }) + '\n');
  } catch { /* bez zapisu: błąd i tak jest w dzienniku budowy */ }
  const gdzie = b.linia ? `linia ${b.linia}: ` : '';
  console.log(`\n[Błąd składni] ${gdzie}${b.komunikat}${b.fragment ? ` „${b.fragment}”` : ''}${TOLERANCJA ? ' (Podgląd: ramka w treści, budowa idzie dalej)' : ''}`);
}

function ramka(b: BladSkladni, lang: Lang, bezBlokow = false): string {
  const en = lang === 'en';
  const fragment = b.fragment ? (en ? ` At this point the text has: <code>${esc(b.fragment)}</code>.` : ` W tym miejscu treści jest: <code>${esc(b.fragment)}</code>.`) : '';
  const co = bezBlokow
    ? (en ? 'The preview shows this text without blocks (as plain text).' : 'Podgląd pokazuje tę treść bez bloków (jako zwykły tekst).')
    : (en ? 'The preview skips this line.' : 'Podgląd pomija tę linię.');
  const cms = en ? 'Fix it in the CMS — the link is in the red bar at the top of the page.' : 'Popraw ją w CMS — link jest w czerwonym pasku u góry strony.';
  return `<div class="blad-skladni" role="alert" lang="${en ? 'en' : 'pl'}" data-pagefind-ignore><p><strong>${en ? 'Syntax error:' : 'Błąd składni:'}</strong> ${esc(b.komunikat)}${fragment}</p><p>${co} ${cms}</p></div>`;
}

const procesoryZwykle = new Map<string, Awaited<ReturnType<typeof createMarkdownProcessor>>>();
async function zwyklyMarkdown(src: string, lang: Lang): Promise<string> {
  let p = procesoryZwykle.get(lang);
  if (!p) {
    const site = import.meta.env.SITE, base = import.meta.env.BASE_URL;
    p = await createMarkdownProcessor({
      remarkPlugins: [remarkMath, remarkWzoryEdytora],
      rehypePlugins: [rehypeKatex, [rehypeBase, { base, lang }], [rehypeZewn, { site, base, lang }], rehypeBezpieczny],
    } as any);
    procesoryZwykle.set(lang, p);
  }
  try {
    return (await p.render(src)).code;
  } catch {
    return `<pre>${esc(src)}</pre>`;
  }
}

async function renderujTresc(processor: Awaited<ReturnType<typeof createMarkdownProcessor>>, src: string, opcje: any, lang: Lang): Promise<Wynik> {
  try {
    return await processor.render(src, opcje);
  } catch (pierwszy: any) {
    let e = pierwszy;
    const bledy: BladSkladni[] = [];
    // numer linii w src dla każdej linii poprawianego tekstu (0 = linia dopisana wokół ramki)
    let linie = src.split('\n');
    let numery = linie.map((_, i) => i + 1);
    for (let proba = 0; proba < 5; proba++) {
      const nr = Number(e?.line) || 0;
      const linia = nr >= 1 && nr <= linie.length && numery[nr - 1] ? numery[nr - 1] : undefined;
      const komunikat = String(e?.reason ?? e?.message ?? e).replace(/^Failed to parse Markdown file "[^"]*":\s*/, '').trim();
      const b: BladSkladni = { komunikat, linia, fragment: linia ? src.split('\n')[linia - 1].trim().slice(0, 160) : '' };
      bledy.push(b);
      zapiszBlad(b, src, lang);
      if (!TOLERANCJA) throw pierwszy;
      if (!linia) break;
      linie = [...linie.slice(0, nr - 1), '', ZNACZNIK(bledy.length - 1), '', ...linie.slice(nr)];
      numery = [...numery.slice(0, nr - 1), 0, 0, 0, ...numery.slice(nr)];
      try {
        const wynik = await processor.render(linie.join('\n'), opcje);
        let code = wynik.code;
        bledy.forEach((x, i) => {
          code = code.replace(new RegExp(`<p>${ZNACZNIK(i)}</p>`, 'g'), ramka(x, lang)).replace(new RegExp(ZNACZNIK(i), 'g'), ramka(x, lang));
        });
        return { ...wynik, code };
      } catch (dalej) {
        e = dalej;
      }
    }
    if (!TOLERANCJA) throw pierwszy;
    const ostatni = bledy[bledy.length - 1];
    return { code: ramka(ostatni, lang, true) + (await zwyklyMarkdown(src, lang)), metadata: { headings: [], localImagePaths: [], remoteImagePaths: [], frontmatter: opcje?.frontmatter ?? {} } } as any;
  }
}

export async function renderMarkdown(src: string | undefined, lang: Lang = 'pl'): Promise<string> {
  return (await renderMarkdownZNaglowkami(src, lang)).html;
}

// Wynik parsera bloku :::grafik (src/lib/grafik.mjs, zlecenie 45); w HTML w miejscu bloku <!--wstaw:grafik-->.
export interface DyzurGrafiku { dz: number; od: number; do: number; kto: string; przedm: string; nr: number }
export interface WynikGrafiku { dyzury: DyzurGrafiku[]; bledy: { nr: number; tekst: string; powod: string }[]; pola: { sala?: string; od?: string; do?: string }; pusty: boolean }

// bloki — pole „Bloki wzorca” strony: listy Markdown jako bloki wzorca treści (src/plugins/rehype-bloki.mjs)
// grafik — tylko treść jawna z blokiem :::grafik (zlecenie 45)
export async function renderMarkdownZNaglowkami(src: string | undefined, lang: Lang = 'pl', bloki = false, jawne: TrybJawny = false): Promise<{ html: string; naglowki: Naglowek[]; grafik?: WynikGrafiku }> {
  if (!src) return { html: '', naglowki: [] };
  const format = typeof jawne === 'object' ? jawne : {};
  const key = `${lang}:${Boolean(jawne)}:${Boolean(format.limityLinii)}`;
  let processor = procesory.get(key);
  if (!processor) {
    const site = import.meta.env.SITE, base = import.meta.env.BASE_URL;
    processor = await createMarkdownProcessor({
      // wzory zapisane edytorem (Treść EN, Koniec strony — rich-text od zlecenia 30) — src/plugins/remark-wzory-edytora.mjs
      remarkPlugins: [remarkMath, remarkWzoryEdytora, ...(jawne ? [remarkDirective, remarkJawneBloki] : [])],
      // linki poza stronę: klasa zew (↗ z CSS), ukryty dopisek „(inna strona)” / „(external site)” i nowa karta — zlecenie 14, zalecenie 23
      rehypePlugins: [rehypeKatex, [rehypeBloki, { lang, ...(format.limityLinii ? { site, base } : {}) }], ...(format.limityLinii ? [rehypeLimity] : []), [rehypeBase, { base, lang }], [rehypeZewn, { site, base, lang }], rehypeBezpieczny],
    } as any);
    procesory.set(key, processor);
  }
  const strona: Record<string, unknown> | undefined = jawne ? { jawne: true, ...format } : undefined;
  const result = await renderujTresc(processor, src, { frontmatter: { bloki, ...(strona ? { strona } : {}) } }, lang);
  return { html: result.code, naglowki: ((result.metadata as any)?.headings ?? []) as Naglowek[], ...(strona?.grafik ? { grafik: strona.grafik as WynikGrafiku } : {}) };
}

// ---------- Treść kierunku (zlecenie 28): jeden Markdown, sekcje po ## (src/plugins/rehype-bloki.mjs, kotwice w kotwice.mjs) ----------
// Ten sam procesor dla treści polskiej (body) i angielskiej (tresc_en), z limitami linii (rehype-limity.mjs: komórki tabel,
// nazwiska i e-maile w kontaktach), jak treść z pliku. Wynik: HTML sekcji (miejsce na kafelki specjalności: <!--specjalnosci-->)
// i spis sekcji do „Na tej stronie”.
export interface SekcjaKierunku { id: string; etykieta: string; krotka?: string }
const procesoryKierunku = new Map<string, Awaited<ReturnType<typeof createMarkdownProcessor>>>();

async function procesorSekcji(lang: Lang, jawne = false) {
  const key = `${lang}:${jawne}`;
  let processor = procesoryKierunku.get(key);
  if (!processor) {
    const site = import.meta.env.SITE, base = import.meta.env.BASE_URL;
    processor = await createMarkdownProcessor({
      // wzory zapisane edytorem Pages CMS (ukośniki Markdownu we wzorze) — src/plugins/remark-wzory-edytora.mjs
      remarkPlugins: [remarkMath, remarkWzoryEdytora, ...(jawne ? [remarkDirective, remarkJawneBloki] : [])],
      // polski: tematy prac na stronie specjalności po angielsku — tytuł po polsku dostaje lang="pl" (jak langTekstu())
      rehypePlugins: [rehypeKatex, [rehypeBloki, { lang, site, base, polski: wygladaNaPolski }], rehypeLimity, [rehypeBase, { base, lang }], [rehypeZewn, { site, base, lang }], rehypeBezpieczny],
    } as any);
    procesoryKierunku.set(key, processor);
  }
  return processor;
}

export async function renderKierunku(src: string | undefined, lang: Lang, opcje: { specjalnosci: boolean; polski?: boolean; jawne?: boolean }): Promise<{ html: string; sekcje: SekcjaKierunku[] }> {
  const processor = await procesorSekcji(lang, opcje.jawne);
  const kierunek: Record<string, unknown> = { jawne: opcje.jawne, specjalnosci: opcje.specjalnosci, ...(opcje.polski ? { lang: 'pl' } : {}) };
  const result = await renderujTresc(processor, src ?? '', { frontmatter: { kierunek } }, lang);
  return { html: result.code, sekcje: (kierunek.sekcje ?? []) as SekcjaKierunku[] };
}

// ---------- Treść specjalności (zlecenie 29): jeden Markdown, sekcje po ## jak na kierunku (kotwice typu „specjalnosc”) ----------
// Sekcje liczone z innych danych (seminaria, opiekunowie, ramka „Wybór specjalności”): w HTML komentarz <!--wstaw:nazwa-->
// w miejscu sekcji, wstawia je widok Specjalnosc.astro. dane — oś i grupy przedmiotów (liczby banera).
export type WstawkaSpecjalnosci = 'seminaria' | 'opiekun' | 'wybor';
export interface DaneSpecjalnosci { etapy: { etyk: string; t: string }[]; grupy: { nazwa: string; n: number }[] }

export async function renderSpecjalnosci(src: string | undefined, lang: Lang, opcje: {
  jawne?: boolean; wstawki: Partial<Record<WstawkaSpecjalnosci, boolean>>; naglowki: Partial<Record<WstawkaSpecjalnosci, string>>; klasaRamki: string; polski?: boolean;
}): Promise<{ html: string; sekcje: SekcjaKierunku[]; dane: DaneSpecjalnosci }> {
  const processor = await procesorSekcji(lang, opcje.jawne);
  const specjalnosc: Record<string, unknown> = { jawne: opcje.jawne, wstawki: opcje.wstawki, naglowki: opcje.naglowki, klasaRamki: opcje.klasaRamki, ...(opcje.polski ? { lang: 'pl' } : {}) };
  const result = await renderujTresc(processor, src ?? '', { frontmatter: { specjalnosc } }, lang);
  return { html: result.code, sekcje: (specjalnosc.sekcje ?? []) as SekcjaKierunku[], dane: (specjalnosc.dane ?? { etapy: [], grupy: [] }) as DaneSpecjalnosci };
}

// ---------- Wzory w tytułach (np. tytuły referatów: „… $\ell^2$ estimates …”) ----------
// Ten sam renderer co treść (remark-math + rehype-katex), wzory w trybie inline, bez owijania w <p> (decyzja 31.10.2026).
// Z Markdownu bierzemy tylko wzory: reszta tytułu zostaje dosłownym tekstem ze źródła — bez kursywy z gwiazdek
// (np. „C*-algebras … C*-dynamical”), list z „1.”, nagłówków z „#” ani cudzysłowów drukarskich.
// Tytuł bez „$” (albo bez poprawnego wzoru) → undefined: szablon wstawia sam tekst, jak dotąd. Atrybuty (title, alt),
// meta, .ics i powiadomienia e-mail dostają dalej zwykły tekst — ta funkcja jest tylko do treści strony.
let processorTytulow: Awaited<ReturnType<typeof createMarkdownProcessor>> | undefined;

// wtyczka remark: drzewo = jeden akapit z tekstem ze źródła i wzorami (math → inlineMath, czyli też w trybie inline)
function tylkoWzory() {
  return (tree: any, file: any) => {
    const zrodlo = String(file.value);
    const wzory: any[] = [];
    const szukaj = (n: any) => {
      if ((n.type === 'inlineMath' || n.type === 'math') && n.position) wzory.push(n);
      else n.children?.forEach(szukaj);
    };
    szukaj(tree);
    const dzieci: any[] = [];
    let poz = 0;
    for (const w of wzory) {
      const od = w.position.start.offset;
      const doo = w.position.end.offset;
      if (od > poz) dzieci.push({ type: 'text', value: zrodlo.slice(poz, od) });
      dzieci.push({
        type: 'inlineMath',
        value: w.value,
        data: { hName: 'code', hProperties: { className: ['language-math', 'math-inline'] }, hChildren: [{ type: 'text', value: w.value }] },
      });
      poz = doo;
    }
    if (poz < zrodlo.length) dzieci.push({ type: 'text', value: zrodlo.slice(poz) });
    tree.children = [{ type: 'paragraph', children: dzieci }];
  };
}

export async function renderTytulZWzorami(src: string | undefined): Promise<string | undefined> {
  const tekst = src?.trim();
  if (!tekst || !tekst.includes('$')) return undefined;
  if (!processorTytulow) {
    processorTytulow = await createMarkdownProcessor({
      remarkPlugins: [remarkMath, tylkoWzory],
      rehypePlugins: [rehypeKatex, rehypeBezpieczny],
      gfm: false,
      smartypants: false,
      syntaxHighlight: false,
    } as any);
  }
  const html = (await processorTytulow.render(tekst)).code.trim();
  const akapit = /^<p>([\s\S]*)<\/p>$/.exec(html);
  return akapit && html.includes('class="katex') ? akapit[1] : undefined;
}

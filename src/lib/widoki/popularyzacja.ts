// Dane strony działu „Popularyzacja” (Popularyzacja.astro): liczby w banerze (lata tradycji), grupy z menu działu, tekst
// „O popularyzacji” z „W skrócie”. Karty „Dla kogo” usunięte 7.12.2026 (decyzja właściciela: dublowały kafelki w tekście „O popularyzacji”).
// Zlecenie 29: dane w src/data/popularyzacja.md (Pages CMS, Web-Popularyzacja: „Strona działu Popularyzacja”) — treść „O popularyzacji”
// to Markdown (body po polsku, tresc_en po angielsku; puste = polska), pozostałe pola w nagłówku pliku. Pole linki (ukryte w
// formularzu) nie jest wyświetlane: grupy linków nad tekstem biorą się z menu działu.
import { wybierz } from '../i18n';
import { TYLKO_OPUBLIKOWANE } from '../tresci';
import { polaPlikuDzialu, szkicDzialu, wstPierwszemu } from '../tekstyStron';
import type { Lang } from '../daty';
import * as Strona from '../../data/popularyzacja.md';
import { renderMarkdownZNaglowkami } from '../markdown';
import { menuGlowne } from '../menu';

type Tekst = string | null | undefined;
// wartosc_en — etykieta w wersji angielskiej (puste = jak po polsku)
type Fakt = { wartosc?: Tekst; wartosc_en?: Tekst; opis?: Tekst; opis_en?: Tekst; adres?: Tekst };
// nazwa w dopełniaczu, bo liczba stoi przed nią („37 lat Zimowych Szkół”); EN: „37 years of Winter Schools”
type Tradycja = { rok: number; nazwa: string; nazwa_en?: Tekst };
type Dane = {
  tytul: string; tytul_en?: Tekst; tresc_en?: Tekst; wstep?: Tekst; wstep_en?: Tekst; haslo?: Tekst; haslo_en?: Tekst;
  format_tresci?: 'jawne';
  o_popularyzacji_fakty?: Fakt[] | null; tradycja?: Tradycja[] | null;
};

// polska odmiana: 1 rok, 2–4 lata, 5+ lat (22 lata, ale 12 lat)
const lata = (n: number) => (n === 1 ? 'rok' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'lata' : 'lat');

export async function danePopularyzacji(lang: Lang) {
  const en = lang === 'en';
  const T = (pl: string, angielski: string) => (en ? angielski : pl);
  const w = (o: any, pole: string) => wybierz(o, pole, lang) as string;
  const d = polaPlikuDzialu(Strona.frontmatter) as Dane;

  const tytul = w(d, 'tytul') || T('Popularyzacja', 'Outreach');
  const lead = w(d, 'wstep');
  const haslo = w(d, 'haslo');

  // Liczby w banerze: lata tradycji liczone przy budowie strony, od roku założenia.
  const rok = new Date().getFullYear();
  const liczby = (d.tradycja ?? [])
    .map((t) => ({ n: rok - t.rok, nazwa: (en && t.nazwa_en) || t.nazwa }))
    .filter((x) => x.n > 0)
    .map(({ n, nazwa }) => ({ n, l: en ? `${n === 1 ? 'year' : 'years'} of ${nazwa}` : `${lata(n)} ${nazwa}` }));

  // Grupy z menu „Popularyzacja”: same nazwy, linki poza stronę dostają strzałkę ↗.
  const pozycja = (await menuGlowne()).find((m) => m.adres === '/popularyzacja');
  const grupy = (pozycja?.grupy ?? []).filter((g) => g.linki.length > 0);

  // „O popularyzacji”: Markdown z pola Treść (po angielsku Treść EN; pusta — polska, jak dotąd) przez wtyczkę bloków (kafelki,
  // listy plików — ściągawka w opisie pola) i „W skrócie” obok, jak „O studiach”. Pierwszy akapit większy (p.wst, jak pierwszy
  // z dawnych akapitów oddzielonych pustą linią).
  const zrodlo = TYLKO_OPUBLIKOWANE && Strona.frontmatter?.opublikowany === false ? '' : (en && d.tresc_en?.trim()) || Strona.rawContent();
  const jawne = d.format_tresci === 'jawne';
  const html = wstPierwszemu((await renderMarkdownZNaglowkami(zrodlo, lang, !jawne, jawne)).html);
  const fakty = (d.o_popularyzacji_fakty ?? [])
    .filter((f) => f?.wartosc?.trim())
    .map((f) => ({ w: ((en && f.wartosc_en?.trim()) || f.wartosc!).trim(), o: ((en && f.opis_en) || f.opis || '').replace(/(\d)–(\d)/g, '$1⁠–⁠$2'), a: f.adres?.trim() || undefined }));

  return { tytul, lead, haslo, liczby, grupy, html, fakty, szkic: szkicDzialu(Strona.frontmatter) };
}

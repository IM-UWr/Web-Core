// Wspólne zapytania do treści: aktualności, wydarzenia, seminaria, obrony.
import { getCollection, type CollectionEntry } from 'astro:content';
import { now, today, weekday, addDays, hasTime, plusMinutes, type Lang } from './daty';
import { swietaPanstwowe, pozycjeZamianDni } from './kolory-dni';
import { zTytulem, tytulyWJezyku } from './osoby';
import { langPola } from './i18n';
import { aktywny, osobaPoId, idy, teksty } from './osobySpisu';

export type Aktualnosc = CollectionEntry<'aktualnosci'>;
export type Obrona = CollectionEntry<'obrony'>;
export type Referat = CollectionEntry<'referaty'>;
export type Seminarium = CollectionEntry<'seminaria'>;
export type Konferencja = CollectionEntry<'konferencje'>;
export type Grant = CollectionEntry<'granty'>;
export type Zaklad = CollectionEntry<'zaklady'>;
export type Pracownik = CollectionEntry<'pracownicy'>;

// Szkice (zlecenie 33): wpis z „opublikowany: false”. Podgląd (domyślnie) pokazuje wszystko: szkic ma żółty pasek na swojej stronie
// i etykietę „szkic” przy każdym linku do niego (src/middleware.ts). Budowa strony publicznej z TYLKO_OPUBLIKOWANE=1 pomija szkice
// wszędzie: strony, listy, menu, kafelki, liczby w banerach, mapa strony, wyszukiwarka i .ics. Flagi dziś nigdzie nie ustawiamy.
export const TYLKO_OPUBLIKOWANE = process.env.TYLKO_OPUBLIKOWANE === '1';
export const jestSzkicem = (e: { data: { opublikowany?: boolean } }) => e.data.opublikowany === false;
/** Jedna funkcja widoczności dla list, stron i odnośników: na Podglądzie zawsze true, przy fladze tylko opublikowane. */
export const widoczny = <T extends { data: { opublikowany?: boolean } }>(e: T) => !TYLKO_OPUBLIKOWANE || !jestSzkicem(e);

// Treść wpisu bez komentarzy HTML (zlecenie 40): szablon nowego wpisu w Pages CMS (`default` pola Treść) to sam komentarz
// z podpowiedzią, a CMS wstawia go też przy otwarciu wpisu z pustą Treścią. Treść z samymi komentarzami = wpis bez opisu
// (grant bez własnej strony, obrona z zaproszeniem, „Warto wiedzieć” bez podstrony, referat bez streszczenia).
export const bezKomentarzy = (t?: string | null) => (t ?? '').replace(/<!--[\s\S]*?-->/g, '');
/** Czy Treść wpisu ma tekst (poza komentarzami HTML i białymi znakami). */
export const maTresc = (t?: string | null) => bezKomentarzy(t).trim() !== '';

// Identyfikator wpisu bez rozszerzenia i podfolderów daty.
export const slugOf = (id: string) => id.split('/').pop()!.replace(/\.(md|ya?ml)$/, '');

// Nazwy plików aktualności zajęte przez strony (zlecenie 44): /aktualnosci/kariera to podstrona ofert. Generator nazw w Pages CMS
// (data na początku nazwy) takiej nazwy nie da, ale plik wgrany na GitHubie mógłby; taki wpis strona pomija (ostrzeżenie w logu budowy:
// content.config.ts, błąd w skrypty/sprawdz_tresci.py).
export const ZAJETE_NAZWY_AKTUALNOSCI = ['kariera'];

export async function aktualnosci(): Promise<Aktualnosc[]> {
  const items = await getCollection('aktualnosci');
  return items
    .filter((a) => widoczny(a) && !ZAJETE_NAZWY_AKTUALNOSCI.includes(slugOf(a.id)))
    .sort((a, b) => (a.data.data < b.data.data ? 1 : a.data.data > b.data.data ? -1 : 0) || a.id.localeCompare(b.id));
}

export async function obrony(): Promise<Obrona[]> {
  const items = await getCollection('obrony');
  return items
    .filter(widoczny)
    .sort((a, b) => (a.data.termin < b.data.termin ? 1 : a.data.termin > b.data.termin ? -1 : 0) || a.id.localeCompare(b.id));
}

// Promotorzy obrony pokazywani na stronie (decyzja właściciela 22.11.2026): bez promotorów pomocniczych. W CMS zostają w polu
// promotorów z dopiskiem „(promotor pomocniczy)”, na stronie ich nie ma: wiersz listy obron (ListaObron.astro), strona obrony
// (Obrona.astro) i zaproszenie EN złożone z danych (widoki/obrona.ts). Kopromotor zostaje.
export const promotorzyNaStronie = (o: Obrona): string[] => o.data.promotorzy.filter((p) => !/\(\s*promotor\s+pomocniczy\s*\)/i.test(p));

export async function seminaria(): Promise<Seminarium[]> {
  const items = await getCollection('seminaria');
  return items
    .filter(widoczny)
    .sort((a, b) => a.data.nazwa.localeCompare(b.data.nazwa, 'pl'));
}

export async function konferencje(): Promise<Konferencja[]> {
  const items = await getCollection('konferencje');
  return items
    .filter(widoczny)
    .sort((a, b) => (a.data.poczatek < b.data.poczatek ? 1 : a.data.poczatek > b.data.poczatek ? -1 : 0) || a.id.localeCompare(b.id));
}

// Dokąd prowadzi konferencja (lista, strona działu Nauka, strona zakładu, kalendarz). Zlecenie 40, decyzja 18.11:
// konferencja z opisem ma własną stronę (/nauka/konferencje/<slug>, src/views/Konferencja.astro), jak projekt;
// bez opisu — od razu strona internetowa konferencji (pole `strona`); bez obu — pozycja bez linku.
export const adresKonferencji = (k: Konferencja): string | undefined =>
  maTresc(k.body) ? `/nauka/konferencje/${slugOf(k.id)}` : k.data.strona || undefined;

export async function granty(): Promise<Grant[]> {
  const items = await getCollection('granty');
  return items
    .filter(widoczny)
    .sort((a, b) => (b.data.rok_od ?? 0) - (a.data.rok_od ?? 0) || (b.data.rok_do ?? 0) - (a.data.rok_do ?? 0) || a.data.tytul.localeCompare(b.data.tytul, 'pl'));
}

export async function zaklady(): Promise<Zaklad[]> {
  const items = await getCollection('zaklady');
  return items.filter(widoczny).sort((a, b) => a.data.kolejnosc - b.data.kolejnosc || a.data.nazwa.localeCompare(b.data.nazwa, 'pl'));
}

// Spis pracowników bez osób, które odeszły (zlecenie 42: „Pracuje w Instytucie” odznaczone) — spis, listy zakładów, liczby
// i dopasowanie starych pól tekstowych. Odwołania z pól „… ze spisu” sięgają też do osób, które odeszły (osobySpisu.ts).
export async function pracownicy(): Promise<Pracownik[]> {
  return (await getCollection('pracownicy')).filter(aktywny);
}

// Pierwsza osoba z zapisu typu „prof. dr hab. P. Borodulin-Nadzieja”, „dr Ś. R. Gal” albo „prof. Piotr Biler, prof. Grzegorz Karch”:
// nazwisko (ostatni wyraz) i inicjał imienia (pierwszy wyraz), bez tytułów naukowych.
const TYTULY = new Set(['prof', 'dr', 'hab', 'inż', 'mgr', 'uwr']);
const osobaZ = (s: string): { nazwisko: string; inicjal?: string } | undefined => {
  for (const czesc of s.split(/[,;]/)) {
    const slowa = czesc.split(/[\s.]+/).map((w) => w.replace(/[^\p{L}-]/gu, '')).filter((w) => /\p{L}/u.test(w) && !TYTULY.has(w.toLowerCase()));
    if (slowa.length) return { nazwisko: slowa[slowa.length - 1], inicjal: slowa.length > 1 ? slowa[0][0] : undefined };
  }
  return undefined;
};
const duze = (s: string) => s.toLocaleUpperCase('pl');

// Osoba ze spisu pracowników pasująca do zapisu (nazwisko + inicjał imienia, jeśli podany).
// Brak dopasowania albo kilka różnych osób (np. dwóch Cyganów przy zapisie bez imienia) → undefined.
// Ta sama osoba bywa w spisie dwa razy (np. w administracji i w zakładzie) — wtedy wpis z zakładem.
export function osobaGrantu(zapis: string | undefined, osoby: Pracownik[]): Pracownik | undefined {
  const k = zapis ? osobaZ(zapis) : undefined;
  if (!k) return undefined;
  const pasujace = osoby.filter((o) => {
    const w = o.data.imie_nazwisko.trim().split(/\s+/);
    return w[w.length - 1] === k.nazwisko && (!k.inicjal || duze(w[0][0]) === duze(k.inicjal));
  });
  if (new Set(pasujace.map((o) => o.data.imie_nazwisko)).size !== 1) return undefined;
  return pasujace.find((o) => o.data.zaklad) ?? pasujace[0];
}

// Zlecenie 42: czy grant ma już pola kierownika z wyboru („ze spisu” / „spoza spisu”); bez nich — stare pole tekstowe „kierownik”.
const nowyKierownik = (g: Grant) => idy(g.data.kierownik_ze_spisu).length > 0 || teksty(g.data.kierownik_spoza).length > 0;

// Zakład projektu: pole „zakład”, a gdy puste — zakład kierownika (pierwszej osoby). Zlecenie 42: pierwsza osoba ze spisu
// (także taka, która odeszła: historia projektu), a gdy jej nie ma — dopasowanie pierwszej osoby spoza spisu po nazwisku.
// `wszyscy` — cały spis (wszyscyPracownicy()); stare pole tekstowe dopasowuje się tylko do osób, które pracują.
export function zakladGrantu(g: Grant, wszyscy: Pracownik[]): string | undefined {
  if (g.data.zaklad) return g.data.zaklad;
  const aktywni = wszyscy.filter(aktywny);
  if (!nowyKierownik(g)) return osobaGrantu(g.data.kierownik, aktywni)?.data.zaklad;
  const pierwszy = idy(g.data.kierownik_ze_spisu).map((id) => wszyscy.find((p) => p.id === id)).find(Boolean);
  return pierwszy ? pierwszy.data.zaklad : osobaGrantu(teksty(g.data.kierownik_spoza)[0], aktywni)?.data.zaklad;
}

// Lata realizacji projektu do wyświetlenia: „2019–2023”, „2010” (początek = koniec albo tylko jeden rok), '' gdy brak.
export const lataGrantu = (g: Grant) => {
  const { rok_od: od, rok_do: d } = g.data;
  return od && d && od !== d ? `${od}–${d}` : String(od ?? d ?? '');
};

// Kierownicy projektu z pola „kierownik” (kilka osób rozdzielonych przecinkami lub średnikami), każdy dopasowany do spisu pracowników.
// Fragment z samym tytułem („dr hab. Jan Dymara, prof. UWr”, „dr hab., prof. UWr Jan Dymara”) zostaje przy sąsiedniej osobie.
// `tekst` — zapis z pola; `nazwa` — imię i nazwisko z tytułem ze spisu (zTytulem), a gdy osoby nie ma w spisie lub nie ma tam tytułu — `tekst`.
// Zlecenie 42: najpierw kierownicy ze spisu (imię, nazwisko i tytuł z aktualnego spisu; osoba, która odeszła — ten sam tekst bez linku:
// `osoba` puste), potem spoza spisu (tekst jak wpisany, tytuły po angielsku jak dotąd). Bez nowych pól — stare pole tekstowe jak dotąd.
// `wszyscy` — cały spis (wszyscyPracownicy()).
export interface KierownikGrantu { tekst: string; nazwa: string; osoba?: Pracownik }
export function kierownicyGrantu(g: Grant, wszyscy: Pracownik[], lang: Lang = 'pl'): KierownikGrantu[] {
  const aktywni = wszyscy.filter(aktywny);
  if (!nowyKierownik(g)) return kierownicyZTekstu(g.data.kierownik, aktywni, lang);
  const ze = idy(g.data.kierownik_ze_spisu)
    .map((id) => osobaPoId(id, wszyscy, `Projekt ${g.id}: Kierownik ze spisu`))
    .filter((o): o is Pracownik => !!o)
    .map((o) => {
      const nazwa = zTytulem(o.data.stopien, o.data.imie_nazwisko, lang);
      return { tekst: nazwa, nazwa, osoba: aktywny(o) ? o : undefined };
    });
  return [...ze, ...teksty(g.data.kierownik_spoza).map((t) => ({ tekst: t, nazwa: tytulyWJezyku(t, lang) }))];
}

/** Kierownicy projektu jednym tekstem (strona działu Nauka, strona zakładu). Stare pole: tekst z pola jak dotąd. */
export function kierownikGrantuTekst(g: Grant, wszyscy: Pracownik[], lang: Lang = 'pl'): string {
  if (!nowyKierownik(g)) return g.data.kierownik ? tytulyWJezyku(g.data.kierownik, lang) : '';
  return kierownicyGrantu(g, wszyscy, lang).map((k) => k.nazwa).join(', ');
}

function kierownicyZTekstu(zapis: string | undefined, osoby: Pracownik[], lang: Lang): KierownikGrantu[] {
  const czesci: { tekst: string; osoba?: Pracownik }[] = [];
  let przedrostek = '';
  for (const czesc of (zapis ?? '').split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
    const zImieniem = czesc.split(/[\s.]+/).some((w) => /\p{L}/u.test(w) && !TYTULY.has(w.replace(/[^\p{L}]/gu, '').toLowerCase()));
    if (!zImieniem) {
      if (czesci.length) czesci[czesci.length - 1].tekst += `, ${czesc}`;
      else przedrostek += `${czesc}, `;
      continue;
    }
    czesci.push({ tekst: przedrostek + czesc, osoba: osobaGrantu(czesc, osoby) });
    przedrostek = '';
  }
  if (!czesci.length && zapis?.trim()) czesci.push({ tekst: zapis.trim() });
  return czesci.map((k) => ({ ...k, nazwa: k.osoba?.data.stopien ? zTytulem(k.osoba.data.stopien, k.osoba.data.imie_nazwisko, lang) : tytulyWJezyku(k.tekst, lang) }));
}

// Kolejność na liście składu: profesorowie, doktorzy habilitowani, doktorzy, magistrzy.
export function rangaStopnia(stopien?: string): number {
  const s = (stopien ?? '').toLowerCase();
  if (s.includes('prof. dr hab') || s.startsWith('prof')) return 0;
  if (s.includes('hab')) return 1;
  if (s.startsWith('dr')) return 2;
  if (s.startsWith('mgr')) return 3;
  return 4;
}

// Folder referatu = identyfikator seminarium (np. referaty/statystyka/2026-10-13-x.md).
// Seminarium referatu: pole „Seminarium” z CMS, a gdy puste — folder, w którym leży plik.
export const seminariumReferatu = (r: Referat) => r.data.seminarium || r.id.split('/')[0];

// Zlecenie 48: przy fladze referaty seminarium-szkicu znikają razem z nim (ukrycie pośrednie, jak podstrony w zleceniu 33) —
// także z Kalendarza, .ics, „Najbliższych seminariów”, stron zakładów i liczb. Na Podglądzie referat-szkic zostaje z etykietą.
export async function referaty(): Promise<Referat[]> {
  const items = await getCollection('referaty');
  const seminariaSzkice = TYLKO_OPUBLIKOWANE ? new Set((await getCollection('seminaria')).filter(jestSzkicem).map((s) => s.id)) : undefined;
  return items
    .filter((r) => widoczny(r) && !seminariaSzkice?.has(seminariumReferatu(r)))
    .sort((a, b) => (a.data.termin < b.data.termin ? -1 : a.data.termin > b.data.termin ? 1 : 0) || a.id.localeCompare(b.id));
}

// Sala i afiliacja referatu w języku strony: pole *_en (opcjonalne), a gdy puste — polskie (sala przechodzi potem przez sala()).
export const salaReferatu = (d: { sala?: string; sala_en?: string }, lang: Lang): string | undefined => (lang === 'en' && d.sala_en) || d.sala;
export const afiliacjaReferatu = (d: { afiliacja?: string; afiliacja_en?: string }, lang: Lang): string | undefined =>
  (lang === 'en' && d.afiliacja_en) || d.afiliacja;

// Sala referatu (decyzja właściciela 23.11: miejsce u nas zawsze krótko „IM UWr”): "605" → "sala 605, IM UWr"
// (EN "room 605, IM UWr"); krótkie słowa zdalne („online”, „zoom”, „Teams”, „webinar”) i dłuższe opisy miejsca
// (np. sale na Politechnice) zostają bez zmian. Redaktor wpisuje w CMS sam numer albo symbol sali.
const ZDALNIE = /^(online|zoom|teams|webinar|webinarium)$/i;
export function sala(s: string | undefined, lang: Lang = 'pl'): string | undefined {
  if (!s) return undefined;
  if (!/^[\w.\-]{1,6}$/.test(s) || ZDALNIE.test(s)) return s;
  return `${lang === 'en' ? 'room' : 'sala'} ${s}, IM UWr`;
}

// Miejsce wydarzenia, obrony albo konferencji. Pola miejsca nie mają wersji angielskiej, więc na stronach /en
// typowe polskie fragmenty tłumaczymy tutaj („sala WS, Instytut Matematyczny UWr” → „room WS, Mathematical
// Institute, University of Wrocław”, „Warszawa” → „Warsaw”). Nazwy spoza listy zostają bez zmian; po polsku — bez zmian.
const MIEJSCA_EN: [RegExp, string][] = [
  [/Wydział Matematyki i Informatyki (?:UWr|Uniwersytetu Wrocławskiego)/g, 'Faculty of Mathematics and Computer Science, University of Wrocław'],
  [/Instytut Matematyczny (?:UWr|Uniwersytetu Wrocławskiego)/g, 'Mathematical Institute, University of Wrocław'],
  [/Instytut Informatyki (?:UWr|Uniwersytetu Wrocławskiego)/g, 'Institute of Computer Science, University of Wrocław'],
  [/Instytut Informatyki/g, 'Institute of Computer Science'],
  [/Politechnika Wrocławska/g, 'Wrocław University of Science and Technology'],
  [/(^|, )sale ([\w.]+) i ([\w.]+)/g, '$1rooms $2 and $3'],
  [/(^|, )sale /g, '$1rooms '],
  [/(^|, )sala /g, '$1room '],
  [/(^|, )budynek /g, '$1Building '],
  // „Instytut Informatyki sala 119” → „Institute of Computer Science, room 119” (sala po nazwie miejsca)
  [/ sala ([\w.]+)/g, ', room $1'],
  [/Warszawa/g, 'Warsaw'],
  [/Wiedeń/g, 'Vienna'],
];
export function miejsce(s: string | null | undefined, lang: Lang = 'pl'): string | undefined {
  if (!s) return undefined;
  return lang === 'en' ? MIEJSCA_EN.reduce((m, [re, en]) => m.replace(re, en), s) : s;
}

// Wspólny format pozycji kalendarza.
// Referat po polsku na stronie angielskiej (pole jezyk; decyzja D10, zlecenie 16).
export const DOPISEK_PO_POLSKU = '(talk in Polish)';
export const poPolskuNaEn = (jezyk: string | undefined, lang: Lang) => lang === 'en' && jezyk === 'pl';

export interface Wydarzenie {
  rodzaj: 'wydarzenie' | 'obrona' | 'referat' | 'konferencja' | 'termin';
  tytul: string;
  // referat: język (pole jezyk w CMS)
  jezyk?: string;
  // 'pl', gdy na /en tytuł to wartość polska (decyzja D14, zlecenie 16)
  tytulLang?: string;
  podtytul?: string;
  poczatek: string;
  // koniec podany przez redaktora (wyświetlany na stronie)
  koniec?: string;
  // koniec do kalendarza .ics i do ustalania, czy wydarzenie trwa (domyślnie +2 h / +1,5 h)
  koniecIcs?: string;
  miejsce?: string;
  // adres pozycji: ścieżka na naszej stronie (/aktualnosci/…) albo adres zewnętrzny (strona konferencji bez opisu,
  // adresKonferencji); brak = pozycja bez linku (konferencja bez opisu i bez podanej strony)
  href?: string;
  uid: string;
  opis?: string;
  // od kiedy pokazywać w „Najbliższych wydarzeniach” (terminy z tabel kierunków); bez pola — reguła dni roboczych
  widoczneOd?: string;
}

// Chronologicznie, a przy tym samym początku według uid (zlecenie 70): kolejność wpisów z getCollection bywa różna między
// budowami, a bez rozstrzygnięcia remisów ta sama treść dawałaby inną stronę (i nową wersję do pobrania na serwer).
export const wgPoczatku = (a: Wydarzenie, b: Wydarzenie): number =>
  a.poczatek < b.poczatek ? -1 : a.poczatek > b.poczatek ? 1 : a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0;

const koniecDomyslny = (start: string, minuty: number) => (hasTime(start) ? plusMinutes(start, minuty) : undefined);

export async function wszystkieWydarzenia(lang: Lang = 'pl'): Promise<Wydarzenie[]> {
  const [akt, obr, ref, sem, konf] = await Promise.all([aktualnosci(), obrony(), referaty(), seminaria(), konferencje()]);
  const nazwy = new Map(sem.map((s) => [s.id, (lang === 'en' && s.data.nazwa_en) || s.data.nazwa]));
  const out: Wydarzenie[] = [];
  for (const a of akt) {
    if (!a.data.wydarzenie_poczatek) continue;
    out.push({
      rodzaj: 'wydarzenie', tytul: (lang === 'en' && a.data.tytul_en) || a.data.tytul, tytulLang: langPola(a.data, 'tytul', lang), poczatek: a.data.wydarzenie_poczatek,
      koniec: a.data.wydarzenie_koniec, koniecIcs: a.data.wydarzenie_koniec || koniecDomyslny(a.data.wydarzenie_poczatek, 120),
      miejsce: miejsce(a.data.wydarzenie_miejsce, lang), href: `/aktualnosci/${slugOf(a.id)}`, uid: `akt-${slugOf(a.id)}`, opis: (lang === 'en' && a.data.zajawka_en) || a.data.zajawka,
    });
  }
  for (const o of obr) {
    out.push({
      rodzaj: 'obrona', tytul: o.data.kandydat, podtytul: o.data.tytul_rozprawy, poczatek: o.data.termin,
      koniecIcs: koniecDomyslny(o.data.termin, 120), miejsce: miejsce(o.data.miejsce, lang), href: `/obrony-doktorskie/${slugOf(o.id)}`, uid: `obr-${slugOf(o.id)}`,
    });
  }
  for (const k of konf) {
    if (k.data.odwolana) continue;
    out.push({
      rodzaj: 'konferencja', tytul: (lang === 'en' && k.data.tytul_en) || k.data.tytul, tytulLang: langPola(k.data, 'tytul', lang), poczatek: k.data.poczatek, koniec: k.data.koniec,
      miejsce: miejsce(k.data.miejsce, lang), href: adresKonferencji(k), uid: `konf-${slugOf(k.id)}`,
    });
  }
  for (const r of ref) {
    const semId = seminariumReferatu(r);
    if (!nazwy.has(semId)) continue;
    out.push({
      rodzaj: 'referat', tytul: r.data.tytul, jezyk: r.data.jezyk, podtytul: `${r.data.prelegent}${afiliacjaReferatu(r.data, lang) ? ` (${afiliacjaReferatu(r.data, lang)})` : ''}`,
      poczatek: r.data.termin, koniecIcs: koniecDomyslny(r.data.termin, 90), miejsce: sala(salaReferatu(r.data, lang), lang),
      href: `/seminaria/${semId}#${slugOf(r.id)}`, uid: `ref-${semId}-${slugOf(r.id)}`, opis: `${lang === 'en' ? 'Seminar' : 'Seminarium'}: ${nazwy.get(semId)}`,
    });
  }
  return out.sort(wgPoczatku);
}

// Czy wydarzenie jeszcze się nie skończyło.
export function trwaLubBedzie(w: { poczatek: string; koniec?: string; koniecIcs?: string }): boolean {
  const n = now();
  const end = w.koniec || w.koniecIcs || w.poczatek;
  return hasTime(end) ? end >= n : end >= today();
}

export async function najblizszeWydarzenia(limit = 4, lang: Lang = 'pl'): Promise<Wydarzenie[]> {
  const all = await wszystkieWydarzenia(lang);
  // obrony ważne, ale za pozostałymi wydarzeniami (kolejność w grupie — chronologiczna)
  const nad = all.filter((w) => w.rodzaj !== 'referat' && trwaLubBedzie(w));
  return [...nad.filter((w) => w.rodzaj !== 'obrona'), ...nad.filter((w) => w.rodzaj === 'obrona')].slice(0, limit);
}

// Data po `n` dniach roboczych od `od` (pn–pt bez świąt państwowych).
export function poDniachRoboczych(od: string, n: number): string {
  let d = od;
  for (let k = 0; k < n; ) {
    d = addDays(d, 1);
    const wd = weekday(d);
    if (wd !== 0 && wd !== 6 && !swietaPanstwowe(Number(d.slice(0, 4))).has(d)) k++;
  }
  return d;
}

// Strona główna: tylko wydarzenia, które trwają albo zaczynają się w ciągu najbliższych `dniRoboczych` dni roboczych
// (Ustawienia → „Wydarzenia na stronie głównej”). Gdy żadnego nie ma, sekcja się nie pokazuje.
export async function wydarzeniaNaGlowna(limit = 3, lang: Lang = 'pl', dniRoboczych = 5): Promise<Wydarzenie[]> {
  return wydarzeniaDo(poDniachRoboczych(today(), dniRoboczych), limit, lang);
}

// Telefon (zlecenie 06): nadchodzące wydarzenia z najbliższych `dni` dni kalendarzowych (Ustawienia →
// wydarzenia_dni_telefon, domyślnie 30) i przypomnienia terminów jak wyżej — chronologicznie, najwyżej `limit`.
// Na stronie widać pierwsze 3, resztę po „Zobacz więcej”.
export async function wydarzeniaNaTelefon(limit = 10, lang: Lang = 'pl', dni = 30): Promise<Wydarzenie[]> {
  return wydarzeniaDo(addDays(today(), dni), limit, lang);
}

async function wydarzeniaDo(granica: string, limit: number, lang: Lang): Promise<Wydarzenie[]> {
  const blisko = (await najblizszeWydarzenia(100, lang)).filter((w) => w.poczatek.slice(0, 10) <= granica);
  const terminy = (await przypomnieniaTerminow(lang)).filter((w) => today() >= w.widoczneOd! && today() <= w.poczatek);
  // ściśle chronologicznie (obrony razem z innymi wydarzeniami, według terminu)
  return [...blisko, ...terminy].sort(wgPoczatku).slice(0, limit);
}

// Przypomnienia o terminach (src/data/przypomnienia.json w Web-Studia, formularz „Przypomnienia o terminach”; zlecenie 28 —
// dawniej pole „Przypomnienie” w tabeli terminów kierunku): wydarzenie typu „Termin”, widoczne od `dni_przed` dni (kalendarzowych)
// przed terminem do dnia terminu. „Co roku” = najbliższe wystąpienie tego dnia i miesiąca. UID: ukryte pole `uid` (trzy dawne
// przypomnienia Matematyki zachowują „termin-matematyka-<indeks>”, żeby subskrybenci kalendarza nie dostali duplikatów),
// nowe pozycje — z adresu i sprawy; na końcu data wystąpienia.
type Przypomnienie = { sprawa?: string; sprawa_en?: string; podpis?: string; podpis_en?: string; data?: string; co_roku?: boolean; dni_przed?: number; adres?: string; uid?: string };
const PLIK_PRZYPOMNIEN = import.meta.glob('../data/przypomnienia.json', { eager: true, import: 'default' });
const czescUid = (s?: string) => (s ?? '').toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export async function przypomnieniaTerminow(lang: Lang = 'pl'): Promise<Wydarzenie[]> {
  const dzis = today();
  const out: Wydarzenie[] = [];
  const lista = ((Object.values(PLIK_PRZYPOMNIEN)[0] as any)?.przypomnienia ?? []) as Przypomnienie[];
  for (const t of lista) {
    if (!t?.sprawa || !t.data) continue;
    let d = String(t.data).slice(0, 10);
    if (t.co_roku !== false) {
      const md = d.slice(4);
      d = `${dzis.slice(0, 4)}${md}`;
      if (d < dzis) d = `${Number(dzis.slice(0, 4)) + 1}${md}`;
    }
    if (d < dzis) continue;
    const pl = lang !== 'en';
    const dni = t.dni_przed == null || String(t.dni_przed) === '' || Number.isNaN(Number(t.dni_przed)) ? 14 : Number(t.dni_przed);
    out.push({
      rodzaj: 'termin', tytul: (pl ? t.sprawa : t.sprawa_en || t.sprawa), podtytul: (pl ? t.podpis : t.podpis_en || t.podpis) || undefined,
      poczatek: d, href: t.adres || undefined, uid: `${t.uid || `termin-${czescUid(t.adres)}-${czescUid(t.sprawa)}`}-${d}`, widoczneOd: addDays(d, -dni),
    });
  }
  return out.sort(wgPoczatku);
}

// Okno seminariów na stronie głównej i w /seminaria: od dziś na 7 dni do przodu (dziś + 6 dni), liczone przy
// budowaniu strony (2× dziennie i po każdej zmianie treści). Dawniej: bieżący tydzień kalendarzowy, od soboty —
// następny; pole `przyszly` zostaje dla zgodności widoków i zawsze jest false.
export function tydzienSeminariow(): { od: string; do: string; przyszly: boolean } {
  const od = today();
  return { od, do: addDays(od, 6), przyszly: false };
}

export interface ReferatWLiscie { termin: string; sala?: string; seminarium: string; seminariumId: string; jezyk?: string; tytul: string; prelegent: string; href: string }

export async function referatyWTygodniu(lang: Lang = 'pl'): Promise<ReferatWLiscie[]> {
  const { od, do: doDnia } = tydzienSeminariow();
  return referatyMiedzy(od, doDnia, lang);
}

// Referaty seminariów z listy (seminaria opublikowane) z datą od `od` do `doDnia` włącznie, chronologicznie.
async function referatyMiedzy(od: string, doDnia: string, lang: Lang): Promise<ReferatWLiscie[]> {
  const [ref, sem] = await Promise.all([referaty(), seminaria()]);
  const nazwy = new Map(sem.map((s) => [s.id, (lang === 'en' && s.data.nazwa_en) || s.data.nazwa]));
  return ref
    .filter((r) => r.data.termin.slice(0, 10) >= od && r.data.termin.slice(0, 10) <= doDnia && nazwy.has(seminariumReferatu(r)))
    .map((r) => {
      const semId = seminariumReferatu(r);
      return {
        termin: r.data.termin, sala: salaReferatu(r.data, lang), seminarium: nazwy.get(semId)!, seminariumId: semId, tytul: r.data.tytul, jezyk: r.data.jezyk,
        prelegent: r.data.prelegent, href: `/seminaria/${semId}#${slugOf(r.id)}`,
      };
    });
}

// „Ostatnio” na drugim ekranie strony głównej (zlecenie 35, część B): minione pozycje z ostatnich OSTATNIO_DNI dni, od najnowszej,
// najwyżej OSTATNIO_LIMIT. Strona pokazuje je tylko w wolnym miejscu krótkiej kolumny, pod nadchodzącymi (src/scripts/zal/drugi-ekran.ts).
// Stałe w kodzie, bez pola w CMS.
export const OSTATNIO_DNI = 14;
export const OSTATNIO_LIMIT = 6;

// Wydarzenia (bez referatów i przypomnień terminów) zakończone w chwili budowy, z początkiem nie wcześniej niż dziś − `dni`.
// Koniec jak w kalendarzu .ics (koniecIcs: koniec podany przez redaktora albo domyślny), a gdy go brak — koniec albo początek.
export async function wydarzeniaMinione(lang: Lang = 'pl', dni = OSTATNIO_DNI, limit = OSTATNIO_LIMIT): Promise<Wydarzenie[]> {
  const od = addDays(today(), -dni), n = now(), d = today();
  const zakonczone = (w: Wydarzenie) => { const k = w.koniecIcs || w.koniec || w.poczatek; return hasTime(k) ? k < n : k < d; };
  return (await wszystkieWydarzenia(lang))
    .filter((w) => w.rodzaj !== 'referat' && w.rodzaj !== 'termin' && w.poczatek.slice(0, 10) >= od && zakonczone(w))
    .sort((a, b) => wgPoczatku(b, a))
    .slice(0, limit);
}

// Referaty z ostatnich `dni` dni (od dziś − `dni` do wczoraj), od najnowszego.
export async function referatyMinione(lang: Lang = 'pl', dni = OSTATNIO_DNI, limit = OSTATNIO_LIMIT): Promise<ReferatWLiscie[]> {
  return (await referatyMiedzy(addDays(today(), -dni), addDays(today(), -1), lang)).reverse().slice(0, limit);
}

// Domyślne zdjęcie obrony doktorskiej (gdy w CMS nie dodano własnego).
export const ZDJECIE_OBRONY = '/grafiki/obrona-domyslna.jpg';

// Pozycja listy aktualności (aktualność albo obrona doktorska).
export interface PozycjaListy {
  rodzaj: string;
  tytul: string;
  // 'pl', gdy na /en to wartość polska (decyzja D14, zlecenie 16)
  tytulLang?: string;
  zajawkaLang?: string;
  data: string;
  zajawka?: string;
  zdjecie?: string;
  zdjecie_opis?: string;
  dla: string[];
  href: string;
  wydarzenie?: string;
  id: string;
  // pilne = automatyczne ogłoszenie o zamianie dni (src/lib/kolory-dni.ts) — na stronie głównej zawsze na górze
  pilne?: boolean;
  // koniec wydarzenia (wpis z polem „Wydarzenie: początek” albo obrona) — po nim wpis znika z Aktualności na stronie głównej
  koniec?: string;
  // zakład z CMS — do reguły działu wpisu (dzialWpisu w src/lib/patroni.ts)
  zaklad?: string;
  // oferta („Kariera”, zlecenie 44): ostatni dzień zgłoszeń RRRR-MM-DD z grupy „Termin zgłoszeń”; brak = bez terminu
  zgloszenia?: string;
}

// Oferty pracy, staży i stypendiów (rodzaj „Kariera”, zlecenie 44) mają własną podstronę /aktualnosci/kariera: nie ma ich na liście
// Aktualności, na stronie głównej (kolumna Aktualności i liczba na okładce) ani w RSS. Strona Studiów pokazuje tylko aktualne.
export const jestOferta = (p: { rodzaj: string }) => p.rodzaj === 'kariera';
// Aktualna = bez terminu zgłoszeń albo termin dziś lub później (cały dzień terminu oferta jest jeszcze aktualna). Liczone przy budowie;
// Podgląd przebudowuje się codziennie, więc oferta sama przechodzi do „Zakończonych”.
export const ofertaAktualna = (p: { zgloszenia?: string }) => !p.zgloszenia || p.zgloszenia >= today();

// Czy wydarzenie z wpisu już się odbyło (wpis bez wydarzenia — nigdy).
const odbyloSie = (p: PozycjaListy) => !!p.wydarzenie && !trwaLubBedzie({ poczatek: p.wydarzenie, koniec: p.koniec });

// Wszystkie pozycje list aktualności, także oferty „Kariera” (listaAktualnosci, listaOfert, strona Studiów).
export async function pozycjeAktualnosci(lang: Lang = 'pl'): Promise<PozycjaListy[]> {
  const [akt, obr] = await Promise.all([aktualnosci(), obrony()]);
  const items: PozycjaListy[] = akt.map((a) => ({
    rodzaj: a.data.rodzaj, tytul: (lang === 'en' && a.data.tytul_en) || a.data.tytul, tytulLang: langPola(a.data, 'tytul', lang), data: a.data.data,
    zajawka: (lang === 'en' && a.data.zajawka_en) || a.data.zajawka, zajawkaLang: langPola(a.data, 'zajawka', lang), zdjecie: a.data.zdjecie,
    zdjecie_opis: (lang === 'en' && a.data.zdjecie_opis_en) || a.data.zdjecie_opis, dla: a.data.dla, href: `/aktualnosci/${slugOf(a.id)}`, wydarzenie: a.data.wydarzenie_poczatek,
    koniec: a.data.wydarzenie_poczatek && (a.data.wydarzenie_koniec || koniecDomyslny(a.data.wydarzenie_poczatek, 120)),
    id: `akt-${slugOf(a.id)}`, zaklad: a.data.zaklad, zgloszenia: a.data.zgloszenia_do,
  }));
  for (const o of obr) {
    if (o.data.w_aktualnosciach === false) continue;
    items.push({
      rodzaj: 'obrona', tytul: o.data.kandydat, data: o.data.data_ogloszenia || o.data.termin.slice(0, 10),
      // obrona zawsze ma zdjęcie: własne z CMS albo domyślna grafika (public/grafiki/obrona-domyslna.jpg)
      zajawka: o.data.tytul_rozprawy, zdjecie: o.data.zdjecie || ZDJECIE_OBRONY, zdjecie_opis: o.data.zdjecie ? (lang === 'en' && o.data.zdjecie_opis_en) || o.data.zdjecie_opis : '', dla: [],
      href: `/obrony-doktorskie/${slugOf(o.id)}`, wydarzenie: o.data.termin, koniec: koniecDomyslny(o.data.termin, 120), id: `obr-${slugOf(o.id)}`,
    });
  }
  // Ogłoszenia o zamianach dni z src/data/kolory-dni.json — tylko od N dni roboczych przed zamianą do dnia zamiany.
  items.push(...pozycjeZamianDni(lang, today()));
  // przy tej samej dacie stała kolejność (po id), żeby lista nie zmieniała się między przebudowami
  return items.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0) || a.id.localeCompare(b.id));
}

// Lista Aktualności (strona /aktualnosci, strona główna, RSS): bez ofert „Kariera” (zlecenie 44).
export async function listaAktualnosci(lang: Lang = 'pl'): Promise<PozycjaListy[]> {
  return (await pozycjeAktualnosci(lang)).filter((p) => !jestOferta(p));
}

// Oferty „Kariera” (podstrona /aktualnosci/kariera, zlecenie 44): od najnowszej daty publikacji.
export async function listaOfert(lang: Lang = 'pl'): Promise<PozycjaListy[]> {
  return (await pozycjeAktualnosci(lang)).filter(jestOferta);
}

// Strona główna (decyzja z 30.10.2026): Aktualności to zapowiedzi — chronologicznie według daty publikacji (obrony razem
// z innymi wpisami), a wpis, którego wydarzenie już się odbyło, znika (liczone przy budowaniu strony, 2× dziennie).
// Dublowanie z „Najbliższymi wydarzeniami” (kalendarium-przypomnienie) jest dozwolone. Na górze nadal automatyczne
// ogłoszenie o zamianie dni (wyróżniania wpisów nie ma od zlecenia 30).
export async function aktualnosciNaGlowna(limit = 6, lang: Lang = 'pl'): Promise<PozycjaListy[]> {
  const lista = (await listaAktualnosci(lang)).filter((p) => !odbyloSie(p));
  const pilne = lista.filter((p) => p.pilne);
  const reszta = lista.filter((p) => !p.pilne);
  return [...pilne, ...reszta].slice(0, limit);
}

// Liczby na okładce strony głównej nad „Szybkim dostępem” (zlecenie 11, zalecenie 15), z tych samych danych co kolumny
// drugiego ekranu: wydarzenia w najbliższych 7 dniach (dziś i 6 kolejnych, z przypomnieniami terminów), referaty
// seminariów z kolumny „Seminaria” (ten sam tydzień) i aktualności z ostatnich 7 dni (bez wpisów, których wydarzenie
// już się odbyło — jak w kolumnie). Liczone przy budowaniu strony, jak cały drugi ekran.
export async function liczbyNaOkladke(lang: Lang = 'pl'): Promise<{ wyd: number; sem: number; akt: number }> {
  const dzis = today(), odDnia = addDays(dzis, -6);
  const [wyd, sem, akt] = await Promise.all([wydarzeniaNaTelefon(100, lang, 6), referatyWTygodniu(lang), aktualnosciNaGlowna(1000, lang)]);
  return { wyd: wyd.length, sem: sem.length, akt: akt.filter((p) => p.data.slice(0, 10) >= odDnia && p.data.slice(0, 10) <= dzis).length };
}


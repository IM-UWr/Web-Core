// Dane strony stałej: tytuł, opis, hasło i liczby banera, treść ze spisem nagłówków, dział menu, strona nadrzędna, prawy pasek.
import { dzialZeSciezki } from '../patroni';
import { render, type CollectionEntry } from 'astro:content';
import { menuGlowne } from '../menu';
import { isExternal } from '../url';
import { renderMarkdownZNaglowkami } from '../markdown';
import { wybierzGrafik, liczbyBaneraGrafiku } from '../grafikStrony';
import { wszyscyPracownicy, aktywny, osobaPoId, idy, brakOsoby } from '../osobySpisu';
import { zTytulem } from '../osoby';
import { wybierz } from '../i18n';
import type { Lang } from '../daty';

type Link = { etykieta: string; etykieta_en?: string; adres: string };

// Wygląd na komputerze (≥ 1024 px): strony działów „Instytut” i „Studia” (adres /instytut/… lub /studia/…; `adres` to id pliku,
// więc obejmuje też wersje angielskie /en/instytut/…, /en/studia/…) — np. kontakt, infrastruktura informatyczna z podstronami,
// pierwszy rok, egzaminy i dyplom, sprawy studenckie, podstrony szkoły doktorskiej — mają baner jak w wariancie „Portal”
// i treść jak w wariancie „Zwarta”, tak jak strony tych działów i ich pozostałe podstrony. Strony innych działów z tego
// widoku — bez zmian (bez propu `uklad`). Telefon (≤ 1023 px) bez zmian na wszystkich stronach. Popularyzacja: zlecenie 15.
const DZIALY_PORTAL_ZWARTA = ['/instytut/', '/studia/', '/popularyzacja/'];

// Blok kontaktu ze spisu pracowników (zlecenie 75): osoby z pola „Osoby ze spisu (kontakt)” (osoby_ze_spisu) w miejscu wstawki
// ::kontakt w jawnym Markdownie strony (treść polska i tresc_en). Funkcja, imię i nazwisko, e-mail, telefon i pokój są z aktualnego
// spisu, więc zmiana w spisie sama zmienia stronę. Bez wstawki pole nic nie zmienia. Reguła funkcji bieżących ze zlecenia 42
// (src/lib/osobySpisu.ts): osoba, która odeszła, albo pusta lista = na Podglądzie znacznik „nie przypisano osoby” (BrakOsoby.astro),
// na stronie publicznej pozycja znika (a z nią wstawka, gdy nie zostaje nikt). Odwołanie do osoby spoza spisu: ostrzeżenie, pominięte.
export interface PozycjaKontaktu { funkcja?: string; nazwa: string; strona?: string; email?: string; telefon?: string; pokoj?: string; brak: boolean }
type Pracownik = CollectionEntry<'pracownicy'>;

function kontaktStrony(strona: CollectionEntry<'strony'>, wszyscy: Pracownik[], lang: Lang): PozycjaKontaktu[] {
  const brak = () => brakOsoby({ adres: `/${strona.id}`, funkcja: 'Kontakt: osoby ze spisu', kolekcja: 'strony', plik: strona.filePath });
  const znacznik: PozycjaKontaktu = { nazwa: '', brak: true };
  const pozycje = idy(strona.data.osoby_ze_spisu)
    .map((id) => osobaPoId(id, wszyscy, `Strona ${strona.id}: Osoby ze spisu (kontakt)`))
    .filter((p): p is Pracownik => !!p)
    .flatMap((p): PozycjaKontaktu[] => (aktywny(p)
      ? [{
        funkcja: wybierz(p.data, 'funkcja', lang) || undefined,
        nazwa: zTytulem(p.data.stopien, p.data.imie_nazwisko, lang),
        strona: p.data.strona, email: p.data.email, telefon: p.data.telefon, pokoj: p.data.pokoj, brak: false,
      }]
      : brak() ? [znacznik] : []));
  if (pozycje.length) return pozycje;
  return brak() ? [znacznik] : [];
}

export async function daneStrony(strona: CollectionEntry<'strony'>, lang: Lang) {
  const d = strona.data;
  const tytul = (lang === 'en' && d.tytul_en) || d.tytul;
  const opis = (lang === 'en' && d.opis_en) || d.opis;
  // Baner na telefonie (zlecenie 01): hasło z pól haslo / haslo_en (po angielsku tylko haslo_en — bez polskich resztek;
  // puste = opis jak dotąd) i stałe liczby z pola „liczby” (wartość + etykieta; po angielsku tylko pozycje z etykieta_en).
  const haslo = (lang === 'en' ? d.haslo_en : d.haslo) || undefined;
  const liczbyPola = d.liczby
    .filter((l) => lang !== 'en' || l.etykieta_en)
    .map((l) => ({ n: l.n, n_en: l.n_en, pl: l.etykieta, en: l.etykieta_en }));
  const { Content, headings } = await render(strona);
  const jawne = d.format_tresci === 'jawne';
  const tylkoPolski = lang === 'en' && !d.tresc_en;
  const popularyzacja = strona.id.startsWith('popularyzacja/');
  const langTekstu = tylkoPolski ? 'pl' : lang;
  // Limity linii (src/plugins/rehype-limity.mjs: krótkie komórki tabel, kontakty) jak w dawnej treści z pliku: tylko tekst polski.
  // Strony Studiów są w jawnym formacie bez nich od jego wprowadzenia — tak zostaje (zlecenie 40: wygląd bez zmian).
  const limityLinii = langTekstu === 'pl' && !strona.id.startsWith('studia/');
  // Kontakt ze spisu: liczony dopiero, gdy parser trafi na wstawkę ::kontakt (wtedy też ostrzeżenie o braku osoby); spis czytamy
  // tylko dla tekstu, w którym wstawka może być.
  const zrodlo = (lang === 'en' && d.tresc_en) || strona.body;
  const spis = jawne && zrodlo?.includes('::kontakt') ? await wszyscyPracownicy() : [];
  let kontakt: PozycjaKontaktu[] = [];
  const wstawki = { kontakt: () => (kontakt = kontaktStrony(strona, spis, langTekstu)).length > 0 };
  const en = jawne
    ? await renderMarkdownZNaglowkami(zrodlo, langTekstu, false, { wstepPoH2: popularyzacja, limityLinii, wstawki })
    : lang === 'en' && d.tresc_en ? await renderMarkdownZNaglowkami(d.tresc_en, lang, d.bloki === true) : undefined;
  const htmlEn = en?.html ?? '';
  const naglowki = en ? en.naglowki : headings;
  // Grafik dyżurów z bloku :::grafik (zlecenie 45: Tutornia): plan w miejscu bloku, ramka „Teraz” nad treścią; pusty blok w treści EN
  // bierze grafik z treści polskiej. Puste pole „Liczby” — liczby banera z bloku (tutorzy, dyżury w tygodniu, sala).
  const grafik = jawne ? wybierzGrafik(en?.grafik, strona.body, langTekstu) : undefined;
  const liczby = d.liczby.length || !grafik?.wynik.dyzury.length ? liczbyPola : liczbyBaneraGrafiku(grafik);

  // Dział menu, do którego należy strona — do okruszków i bocznej nawigacji.
  const adres = '/' + strona.id;
  // Podstrona (np. /instytut/infrastruktura-informatyczna/regulamin) należy do działu swojej strony nadrzędnej.
  const wDziale = (l: Link) => l.adres === adres || adres.startsWith(l.adres + '/');
  const menu = (await menuGlowne()) as any[];
  // Organizatorzy Popularyzacji nie ma w menu (decyzja 5.11, 11:36), ale to strona działu: okruszki i powrót jak na pozostałych.
  const dzial = menu.find((m) => (m.grupy ?? []).some((g: any) => g.linki.some(wDziale)))
    ?? (adres.startsWith('/popularyzacja/') ? menu.find((m) => m.adres === '/popularyzacja') : undefined);
  const linkiDzialu: Link[] = dzial ? dzial.grupy.flatMap((g: any) => g.linki) : [];
  const rodzic = linkiDzialu.filter((l) => !isExternal(l.adres) && adres.startsWith(l.adres + '/')).sort((x, y) => y.adres.length - x.adres.length)[0];
  // Prawy pasek: domyślnie tylko spis „Na tej stronie”, bez menu działu (decyzja właściciela); pole „Prawy pasek” w CMS może to zmienić dla strony.
  const pasek = d.pasek_boczny ?? 'spis';
  const wygladPortalZwarta = DZIALY_PORTAL_ZWARTA.some((p) => adres.startsWith(p));

  // komputer (kierunek „Założyciele”): dział strony (boczna nawigacja) i spis „Na tej stronie” z nagłówków drugiego stopnia
  const dzialZ = dzialZeSciezki('/' + strona.id.replace(/\.md$/, ''));
  const spisZ = naglowki.filter((h: { depth: number }) => h.depth === 2).map((h: { slug: string; text: string }) => ({ id: h.slug, etykieta: h.text }));
  return { d, tytul, opis, haslo, liczby, Content, htmlEn, naglowki, tylkoPolski, adres, dzial, linkiDzialu, rodzic, pasek, wygladPortalZwarta, dzialZ, spisZ, grafik, kontakt };
}

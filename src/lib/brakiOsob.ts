// Zlecenie 42: funkcje bez osoby na danej stronie — dla plakietki stanu budowy na Podglądzie (StanBudowy.astro, wiersz z linkiem
// „Popraw w CMS”). Liczy je od nowa z danych tymi samymi funkcjami co widoki (osobySpisu.ts), raz na budowę, więc wynik nie zależy
// od tego, czy plakietka renderuje się przed treścią strony, czy po niej. Zlecenie 75: także kontakt ze spisu na Stronach (::kontakt).
// Zlecenie 82: karty :::kontakty z osobami ze spisu i puste pary (brakująca treść, wiersz „Do uzupełnienia”).
import { getCollection } from 'astro:content';
import { zaklady, seminaria, widoczny } from './tresci';
import { specjalnosci } from './specjalnosci';
import { jestTekstemListy } from './tekstyStron';
import { wszyscyPracownicy, kierownikZakladu, koordynatorzySeminarium, zebraneBraki, wszystkieBraki, type BrakOsoby } from './osobySpisu';
import { daneWladz } from './widoki/wladze';
import { daneSpecjalnosci } from './widoki/specjalnosc';
import { daneStrony } from './widoki/strona';

// tekst Strony, w którym może być funkcja bez osoby albo brakująca treść: wstawka ::kontakt, linia „ze spisu:”, punkt z samą etykietą
const PUSTA_PARA = /^\s*[-*+]\s+\*\*[^*\n]+\*\*\s*:?\s*$/m;
const mozeMiecBraki = (t?: string) => !!t && (t.includes('::kontakt') || /ze spisu\s*:/i.test(t) || PUSTA_PARA.test(t));

let policzone: Promise<void> | undefined;
async function policz() {
  const wszyscy = await wszyscyPracownicy();
  for (const z of await zaklady()) kierownikZakladu(z, wszyscy);
  for (const s of await seminaria()) koordynatorzySeminarium(s, wszyscy, 'pl');
  await daneWladz('pl');
  for (const s of await specjalnosci()) if (widoczny(s) && !s.data.bez_podstrony && s.data.opiekunowie.some((o) => o.osoba)) await daneSpecjalnosci(s, 'pl');
  // zlecenie 75: kontakt ze spisu na Stronach — tylko strony, w których tekście (polskim albo angielskim) może być wstawka ::kontakt;
  // zlecenie 82: także karta :::kontakty z linią „ze spisu:” i pusta para („- **godziny:**” w karcie albo w :::pary)
  for (const s of await getCollection('strony')) {
    if (!widoczny(s) || jestTekstemListy(s.id) || s.data.format_tresci !== 'jawne') continue;
    if (mozeMiecBraki(s.body)) await daneStrony(s, 'pl');
    // strona /en bez Treści EN pokazuje tekst polski — jego braki mają wiersze plakietki w języku strony (zlecenie 82)
    if (mozeMiecBraki(s.data.tresc_en) || (!s.data.tresc_en && mozeMiecBraki(s.body))) await daneStrony(s, 'en');
  }
}

/** Braki osób na stronie o adresie `adres` (bez /en i bazy). Lista zakładów i lista seminariów pokazują braki swoich podstron. */
export async function brakiNaStronie(adres: string): Promise<BrakOsoby[]> {
  policzone ??= policz();
  await policzone;
  const listy: Record<string, string> = { '/instytut/zaklady': '/instytut/zaklady/', '/seminaria': '/seminaria/' };
  const pod = listy[adres];
  return pod ? [...zebraneBraki(adres), ...zebranePodstron(pod)] : zebraneBraki(adres);
}

function zebranePodstron(przedrostek: string): BrakOsoby[] {
  return wszystkieBraki().filter((b) => b.adres.startsWith(przedrostek));
}

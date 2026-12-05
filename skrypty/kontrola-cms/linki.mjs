// Zlecenie 72, część B: linki do Pages CMS otwierane bez logowania (Playwright). Część workflowu „Kontrola CMS”
// (.github/workflows/kontrola-cms.yml), da się też uruchomić lokalnie.
//
// Użycie:  node skrypty/kontrola-cms/linki.mjs <wynik.json> [<dodatkowy link> …]
//   PODGLAD_MJS    src/lib/podglad.ts zbudowany esbuildem (npx esbuild src/lib/podglad.ts --bundle --platform=node
//                  --format=esm --outfile=…); z niego przykłady formularzWCms(). Bez tej zmiennej przykładów nie ma (błąd).
//   PRZEGLADARKA   chrome | msedge | ścieżka do pliku przeglądarki; bez niej Chromium z Playwrighta.
//
// Sprawdzane linki:
//   - każdy href do app.pagescms.org z dok/dla-redaktorow/mapa-cms.html (17 linków „CMS ↗”);
//   - po jednym przykładzie z formularzWCms() (src/lib/podglad.ts, linki „Popraw w CMS” na Podglądzie): wpis kolekcji,
//     formularz jednego pliku, referat seminarium. Plik wpisu nie musi istnieć: bez logowania CMS przekierowuje,
//     zanim go wczyta;
//   - dodatkowe z wiersza poleceń (test alarmu).
// Poprawny link kończy się na /sign-in?redirect=<ścieżka tego linku> (Pages CMS 3.0: trasa repozytorium bez sesji
// przenosi na logowanie, a po nim wraca pod ten adres). Błąd: tekst „Page not found”, tekst „Could not start the app”,
// brak odpowiedzi albo strona, która po 30 s nie jest żadnym z tych końców. Każdy link z błędem jest sprawdzany drugi raz.
// Wynik: JSON [{ zrodlo, link, ok, koniec, problem }]. Kod wyjścia 0 także przy błędach linków (alarm ustala
// skrypty/kontrola-cms/alarm.py), 2 przy błędzie samego skryptu.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const [plikWyniku, ...dodatkowe] = process.argv.slice(2);
if (!plikWyniku) {
  console.error('Użycie: node skrypty/kontrola-cms/linki.mjs <wynik.json> [<dodatkowy link> …]');
  process.exit(2);
}
const KORZEN = fileURLToPath(new URL('../..', import.meta.url));
const MAPA = 'dok/dla-redaktorow/mapa-cms.html';

// Przykłady formularzWCms(): [opis, kolekcja, plik, repozytorium]
const PRZYKLADY = [
  ['wpis kolekcji (Aktualności)', 'aktualnosci', 'src/content/aktualnosci/2026-11-18-wyklad-popularnonaukowy-z-cyklu-misiu.md', 'Web-Aktualnosci'],
  ['formularz jednego pliku (opis seminarium)', 'seminaria', 'src/content/seminaria/prawdopodobienstwo.md', 'Web-Sem-Prawdopodobienstwo'],
  ['referat seminarium', 'referaty', 'src/content/referaty/statystyka/2026-11-17-wu.md', 'Web-Sem-Statystyka'],
];

const linki = [];
const mapa = fs.readFileSync(path.join(KORZEN, MAPA), 'utf8');
for (const [, href] of mapa.matchAll(/href="(https?:\/\/app\.pagescms\.org[^"]*)"/g)) {
  const link = href.replaceAll('&amp;', '&');
  if (!linki.some((l) => l.link === link)) linki.push({ zrodlo: `mapa CMS (${MAPA})`, link });
}
if (process.env.PODGLAD_MJS) {
  // formularzWCms czyta .tresci/pochodzenie.json z bieżącego katalogu: na chwilę katalog tymczasowy z trzema plikami
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kontrola-cms-'));
  fs.mkdirSync(path.join(tmp, '.tresci'));
  fs.writeFileSync(path.join(tmp, '.tresci', 'pochodzenie.json'), JSON.stringify(Object.fromEntries(PRZYKLADY.map(([, , p, r]) => [p, r]))));
  const cwd = process.cwd();
  process.chdir(tmp);
  const { formularzWCms } = await import(pathToFileURL(path.resolve(cwd, process.env.PODGLAD_MJS)).href);
  for (const [opis, kolekcja, plik] of PRZYKLADY) {
    const link = formularzWCms(kolekcja, plik);
    linki.push({ zrodlo: `Podgląd, „Popraw w CMS”: ${opis} (formularzWCms, src/lib/podglad.ts)`, link: link ?? '', ...(link ? {} : { brak: true }) });
  }
  process.chdir(cwd);
  fs.rmSync(tmp, { recursive: true, force: true });
} else {
  linki.push({ zrodlo: 'Podgląd (formularzWCms, src/lib/podglad.ts)', link: '', brak: true });
}
for (const link of dodatkowe.filter(Boolean)) linki.push({ zrodlo: 'dodatkowy link (ręczny przebieg)', link });

const P = process.env.PRZEGLADARKA || '';
const przegladarka = await chromium.launch(
  P === 'chrome' || P === 'msedge' ? { channel: P } : P ? { executablePath: P } : {},
);
const kontekst = await przegladarka.newContext({ locale: 'en-US' });

const bezUkosnika = (s) => decodeURIComponent(s).replace(/\/+$/, '');
async function sprawdz(link) {
  const strona = await kontekst.newPage();
  try {
    let odp;
    try {
      odp = await strona.goto(link, { waitUntil: 'domcontentloaded', timeout: 45000 });
    } catch (e) {
      return { koniec: '', problem: `brak odpowiedzi (${String(e.message).split('\n')[0]})` };
    }
    if (!odp || odp.status() >= 500) return { koniec: strona.url(), problem: `brak odpowiedzi (HTTP ${odp ? odp.status() : '—'})` };
    const koniec = await strona
      .waitForFunction(
        () => {
          const t = document.body ? document.body.innerText : '';
          if (location.pathname.startsWith('/sign-in')) return 'logowanie';
          if (/Page not found/i.test(t)) return 'nie-ma-strony';
          if (/Could not start the app/i.test(t)) return 'nie-startuje';
          return false;
        },
        null,
        { timeout: 30000, polling: 250 },
      )
      .then((h) => h.jsonValue())
      .catch(() => 'nic');
    const url = strona.url();
    if (koniec === 'nie-ma-strony') return { koniec: url, problem: '„Page not found” (adres w formacie, którego CMS nie zna)' };
    if (koniec === 'nie-startuje') return { koniec: url, problem: '„Could not start the app” (aplikacja CMS nie wystartowała)' };
    if (koniec === 'nic') return { koniec: url, problem: 'po 30 s ani logowanie, ani komunikat błędu (strona CMS się nie wczytała?)' };
    const redirect = new URL(url).searchParams.get('redirect') ?? '';
    const cel = new URL(redirect || '/', 'https://app.pagescms.org');
    if (bezUkosnika(cel.pathname) !== bezUkosnika(new URL(link).pathname)) {
      return { koniec: url, problem: `logowanie, ale redirect prowadzi gdzie indziej (${redirect || 'brak'})` };
    }
    return { koniec: url, problem: '' };
  } finally {
    await strona.close();
  }
}

const wynik = [];
for (const l of linki) {
  if (l.brak) {
    wynik.push({ zrodlo: l.zrodlo, link: '', ok: false, koniec: '', problem: 'formularzWCms nie dał adresu (zmiana w src/lib/podglad.ts?)' });
    continue;
  }
  let r = await sprawdz(l.link);
  if (r.problem) r = await sprawdz(l.link); // drugi raz, żeby chwilowy błąd sieci nie dał alarmu
  wynik.push({ zrodlo: l.zrodlo, link: l.link, ok: !r.problem, koniec: r.koniec, problem: r.problem });
  console.log(`${r.problem ? 'ŹLE' : 'OK '} ${l.link}${r.problem ? ` — ${r.problem}` : ''}`);
}
await przegladarka.close();
fs.writeFileSync(plikWyniku, JSON.stringify(wynik, null, 2));
console.log(`Linki: ${wynik.length}, z błędem: ${wynik.filter((w) => !w.ok).length}`);

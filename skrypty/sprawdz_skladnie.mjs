#!/usr/bin/env node
// Zlecenie 83: kontrola składni treści przed budową. Szuka błędów znaczników bloków (:::blok, ::wstawka) we wszystkich treściach
// w jawnym Markdownie i zapisuje je razem, z plikiem, polem i linią, zanim budowa zatrzyma się na pierwszym z nich.
// Reguły bierze z wtyczki budowy (bledyZnacznikow w src/plugins/remark-jawne-bloki.mjs), więc kontrola i budowa się nie rozjadą.
//
// Sprawdza pliki *.md w src/content i src/data (nakładka treści z pobierz_tresci.py): wpisy z „format_tresci: jawne” i wszystkie
// wpisy „Warto wiedzieć” (zawsze jawne); pola: Treść (body), tresc_en, dalej, dalej_en.
// Wynik: .tresci/bledy-skladni.json — [{ plik, klucz, linia, liniaPliku, komunikat, fragment, szkic }]; linia liczona w polu
// (tak jak w budowie), liniaPliku tylko dla Treści. Adnotacje z linkiem do formularza w Pages CMS wypisuje
// skrypty/bledy_budowy.py --skladnia (zna .pages.yml repozytoriów treści).
// Przy okazji usuwa .tresci/bledy-renderu.jsonl z poprzedniej budowy (błędy zapisane przy renderowaniu: src/lib/markdown.ts).
//
// Uruchomienie z katalogu Web-Core, po nałożeniu treści i npm ci:
//   node skrypty/sprawdz_skladnie.mjs               — zawsze kod 0 (Podgląd: błędy pokazuje strona, budowa idzie dalej)
//   node skrypty/sprawdz_skladnie.mjs --zatrzymaj   — kod 1, gdy błąd jest we wpisie opublikowanym (strona publiczna)
// Szkic (opublikowany: false) nie zatrzymuje: budowa strony publicznej go pomija (TYLKO_OPUBLIKOWANE, src/lib/tresci.ts).
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { bledyZnacznikow } from '../src/plugins/remark-jawne-bloki.mjs';

const KORZEN = process.cwd();
const KATALOGI = ['src/content', 'src/data'];
const POLA = ['tresc_en', 'dalej', 'dalej_en'];
const zatrzymaj = process.argv.includes('--zatrzymaj');

function pliki(kat) {
  const wynik = [];
  const idz = (k) => {
    let wpisy = [];
    try { wpisy = fs.readdirSync(k, { withFileTypes: true }); } catch { return; }
    for (const w of wpisy) {
      const p = path.join(k, w.name);
      if (w.isDirectory()) idz(p);
      else if (w.isFile() && w.name.endsWith('.md')) wynik.push(p);
    }
  };
  idz(path.join(KORZEN, kat));
  return wynik;
}

const bledy = [];
for (const pelna of KATALOGI.flatMap(pliki).sort()) {
  const plik = path.relative(KORZEN, pelna).replaceAll(path.sep, '/');
  const tekst = fs.readFileSync(pelna, 'utf8').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(tekst);
  let fm = {};
  if (m) {
    try { fm = parse(m[1]) ?? {}; } catch { continue; } // zły YAML zgłasza budowa (Astro) i sprawdz_tresci.py
  }
  if (typeof fm !== 'object' || Array.isArray(fm)) continue;
  if (fm.format_tresci !== 'jawne' && !plik.startsWith('src/content/warto_wiedziec/')) continue;
  const przesuniecie = m ? m[0].split('\n').length - 1 : 0; // linii przed Treścią (z kreskami frontmattera)
  const pola = [['body', m ? tekst.slice(m[0].length) : tekst], ...POLA.filter((k) => typeof fm[k] === 'string').map((k) => [k, fm[k]])];
  for (const [klucz, zrodlo] of pola) {
    const linie = zrodlo.split('\n');
    for (const b of bledyZnacznikow(zrodlo).sort((x, y) => x.linia - y.linia)) {
      bledy.push({
        plik, klucz, linia: b.linia, liniaPliku: klucz === 'body' ? przesuniecie + b.linia : null, komunikat: b.komunikat,
        fragment: (linie[b.linia - 1] ?? '').trim().slice(0, 160), szkic: fm.opublikowany === false,
      });
    }
  }
}

fs.mkdirSync(path.join(KORZEN, '.tresci'), { recursive: true });
fs.rmSync(path.join(KORZEN, '.tresci', 'bledy-renderu.jsonl'), { force: true });
fs.writeFileSync(path.join(KORZEN, '.tresci', 'bledy-skladni.json'), JSON.stringify(bledy, null, 1));

const publiczne = bledy.filter((b) => !b.szkic);
if (!bledy.length) console.log('Kontrola składni: bez błędów.');
else {
  console.log(`Kontrola składni: ${bledy.length} ${bledy.length === 1 ? 'błąd' : 'błędy/błędów'} (${publiczne.length} we wpisach opublikowanych):`);
  for (const b of bledy) {
    console.log(`  ${b.plik}${b.liniaPliku ? `:${b.liniaPliku}` : ''} (${b.klucz}, linia ${b.linia}${b.szkic ? ', szkic' : ''}): ${b.komunikat} „${b.fragment}”`);
  }
}
process.exit(zatrzymaj && publiczne.length ? 1 : 0);

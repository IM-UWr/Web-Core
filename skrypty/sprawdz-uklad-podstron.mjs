// Sprawdzenie układu podstron w zbudowanej stronie (zasada treści ze zlecenia 25; wniosek po zleceniach 79–80, skrypt od zlecenia 82).
// Skrypt zasady treści w src/components/zal/Podstrona.astro przełącza podstronę w węższy układ, gdy tekst się nie mieści:
// najpierw data-pole="zwiniete" (bez pola bocznego), a gdy to nie wystarczy, data-tresc="telefon" (treść jak na telefonie).
// Zmiana CSS w treści może po cichu przełączyć tak wiele stron (zlecenie 79: strona kierunku zwężona przez kafelki), a HTML stron
// zostaje ten sam. Ten skrypt otwiera każdą stronę z dist w Edge (playwright-core) przy podanych szerokościach i notuje stan:
// data-pole, data-tresc, szerokość kolumny treści (.z-pd-tresc) i poziome przewijanie całej strony.
//
// Uruchomienie (z katalogu Web-Core, po npm run build):
//   node skrypty/sprawdz-uklad-podstron.mjs                          # dist, 1440 i 1100 px
//   node skrypty/sprawdz-uklad-podstron.mjs --zapisz przed.json      # stan do pliku (np. przed zmianą CSS)
//   node skrypty/sprawdz-uklad-podstron.mjs --porownaj przed.json    # po zmianie: różnice względem zapisu
// Opcje: [katalog; domyślnie dist] --szerokosci 1440,1100 --strony instytut/kontakt,en/instytut/kontakt (adresy bez bazy; w Git Bash
//        bez ukośnika na początku, bo Git Bash zamienia /instytut/… w ścieżkę Windows)
//        --rownolegle 6 (karty naraz) --kanal msedge (Edge z systemu; chrome, albo chromium = przeglądarka Playwrighta)
// Błąd (kod wyjścia 1): przy szerokości od 1440 px strona w węższym układzie (tam wszystko ma się mieścić), przy każdej szerokości
// poziome przewijanie albo strona, której nie udało się otworzyć, a z --porownaj każda różnica względem zapisu.
// Przy mniejszych szerokościach węższy układ bywa zamierzony (np. /pracownicy przy 1100 px), więc jest tylko w zestawieniu.
// Adres bazowy jak w astro.config.mjs: BASE_PATH (domyślnie /Web-Core). Strony bez podstrony (.z-pd, np. główna) są pomijane.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const arg = process.argv.slice(2);
const opcja = (nazwa) => { const i = arg.indexOf(nazwa); if (i < 0) return undefined; const v = arg[i + 1]; arg.splice(i, 2); return v; };
const zapisz = opcja('--zapisz');
const porownaj = opcja('--porownaj');
const szerokosci = (opcja('--szerokosci') ?? '1440,1100').split(',').map(Number).filter((n) => n > 0);
const wybrane = opcja('--strony')?.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
  if (/^[A-Za-z]:[\\/]/.test(s)) { console.error(`--strony: „${s}” to ścieżka Windows (Git Bash zamienia /adres). Podaj adres bez ukośnika na początku, np. instytut/kontakt.`); process.exit(2); }
  return `/${s.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
});
const PELNA = 1440; // od tej szerokości węższy układ to błąd
const rownolegle = Math.max(1, Number(opcja('--rownolegle') ?? 6));
const kanal = opcja('--kanal') ?? 'msedge';
const dist = path.resolve(arg[0] ?? 'dist');
if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`Brak zbudowanej strony w ${dist} (najpierw npm run build).`);
  process.exit(2);
}
const BASE = (process.env.BASE_PATH !== undefined ? process.env.BASE_PATH || '/' : '/Web-Core').replace(/\/$/, '');

// strony: katalogi z index.html (bez plików technicznych)
const strony = [];
(function chodz(kat) {
  for (const n of fs.readdirSync(kat, { withFileTypes: true })) {
    const p = path.join(kat, n.name);
    if (n.isDirectory()) { if (!['_astro', 'pagefind'].includes(n.name)) chodz(p); }
    else if (n.name === 'index.html') { const w = path.relative(dist, kat).split(path.sep).join('/'); strony.push(w ? `/${w}/` : '/'); }
  }
})(dist);
const lista = (wybrane ?? strony).sort();

// serwer plików dist pod adresem bazowym
const TYPY = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif' };
const serwer = http.createServer((q, o) => {
  let u;
  try { u = decodeURIComponent(q.url.split('?')[0]); } catch { o.writeHead(400); return o.end(); }
  if (!u.startsWith(`${BASE}/`) && u !== BASE) { o.writeHead(404); return o.end(); }
  let f = path.join(dist, u.slice(BASE.length));
  if (!f.startsWith(dist)) { o.writeHead(403); return o.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { o.writeHead(404); return o.end(); }
  o.writeHead(200, { 'content-type': TYPY[path.extname(f).toLowerCase()] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(o);
});
await new Promise((ok) => serwer.listen(0, '127.0.0.1', ok));
const adres = `http://127.0.0.1:${serwer.address().port}${BASE}`;

let przegladarka;
try {
  przegladarka = await chromium.launch(kanal === 'chromium' ? {} : { channel: kanal });
} catch (e) {
  console.error(`Nie udało się uruchomić przeglądarki (--kanal ${kanal}): ${e.message.split('\n')[0]}`);
  serwer.close();
  process.exit(2);
}

/** @type {Record<string, { pole: string|null, tresc: string|null, kolumna: number|null, przewijanie: number } | string>} */
const wyniki = {};
for (const szer of szerokosci) {
  const kolejka = [...lista];
  const robotnik = async () => {
    const ctx = await przegladarka.newContext({ viewport: { width: szer, height: 900 } });
    await ctx.route((u) => !u.href.startsWith(adres.slice(0, adres.length - BASE.length)), (r) => r.abort()); // bez zewnętrznych zasobów
    const karta = await ctx.newPage();
    for (let s; (s = kolejka.shift()) !== undefined;) {
      const klucz = `${szer} ${s}`;
      try {
        await karta.goto(adres + s, { waitUntil: 'load', timeout: 30000 });
        // zasada treści układa stronę przy wczytaniu i po wczytaniu krojów; dwie klatki na jej requestAnimationFrame
        await karta.evaluate(() => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
        const w = await karta.evaluate(() => {
          const pd = document.querySelector('.z-pd');
          if (!pd) return null;
          const tr = pd.querySelector('.z-pd-tresc');
          return { pole: pd.getAttribute('data-pole'), tresc: pd.getAttribute('data-tresc'), kolumna: tr ? Math.round(tr.getBoundingClientRect().width) : null,
            przewijanie: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
        });
        if (w) wyniki[klucz] = w;
      } catch (e) {
        wyniki[klucz] = `nie otwiera się: ${String(e.message).split('\n')[0].replace(/ at https?:\/\/\S+/, '').slice(0, 120)}`;
      }
    }
    await ctx.close();
  };
  await Promise.all(Array.from({ length: Math.min(rownolegle, lista.length) }, robotnik));
  console.log(`${szer} px: sprawdzone strony: ${lista.length}.`);
}
await przegladarka.close();
serwer.close();

// zestawienie
const problemy = [];
const opis = (w) => typeof w === 'string' ? w : [w.tresc === 'telefon' ? 'treść jak na telefonie' : w.pole === 'zwiniete' ? 'bez pola bocznego' : 'pełny układ',
  `kolumna ${w.kolumna ?? '—'} px`, w.przewijanie ? `poziome przewijanie ${w.przewijanie} px` : ''].filter(Boolean).join(', ');
for (const szer of szerokosci) {
  const tu = Object.entries(wyniki).filter(([k]) => k.startsWith(`${szer} `));
  const wezsze = tu.filter(([, w]) => typeof w !== 'string' && (w.pole || w.tresc));
  console.log(`${szer} px: podstrony: ${tu.length}, w węższym układzie: ${wezsze.length}${wezsze.length ? '' : '.'}`);
  for (const [k, w] of wezsze) console.log(`   ${k.slice(k.indexOf(' ') + 1)}  ${opis(w)}`);
  for (const [k, w] of tu) {
    if (typeof w === 'string') problemy.push(`${k}: ${w}`);
    else if (szer >= PELNA && (w.pole || w.tresc || w.przewijanie)) problemy.push(`${k}: ${opis(w)} (od ${PELNA} px wszystko ma się mieścić)`);
    else if (w.przewijanie) problemy.push(`${k}: ${opis(w)}`);
  }
}
if (zapisz) {
  fs.writeFileSync(zapisz, JSON.stringify({ wersja: 1, katalog: dist, szerokosci, wyniki }, null, 1));
  console.log(`Zapisano stan: ${zapisz}`);
}
if (porownaj) {
  const stary = JSON.parse(fs.readFileSync(porownaj, 'utf8')).wyniki ?? {};
  const klucze = new Set([...Object.keys(stary), ...Object.keys(wyniki)].filter((k) => szerokosci.some((s) => k.startsWith(`${s} `)) && (!wybrane || wybrane.includes(k.slice(k.indexOf(' ') + 1)))));
  let roznic = 0;
  for (const k of [...klucze].sort()) {
    const a = stary[k], b = wyniki[k];
    if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue;
    roznic++;
    problemy.push(`${k}: było ${a === undefined ? 'brak strony' : opis(a)}, jest ${b === undefined ? 'brak strony' : opis(b)}`);
  }
  console.log(`Porównanie z ${porownaj}: różnice: ${roznic}.`);
}
if (problemy.length) {
  console.log(`\nProblemy (${problemy.length}):`);
  for (const p of problemy) console.log(`  ${p}`);
  process.exit(1);
}
console.log('Bez problemów.');

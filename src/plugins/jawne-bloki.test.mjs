import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import directive from 'remark-directive';
import jawne from './remark-jawne-bloki.mjs';
import bloki from './rehype-bloki.mjs';

const p=await createMarkdownProcessor({remarkPlugins:[directive,jawne],rehypePlugins:[bloki]});
const render=async (md,typ='kierunek',extra={}) => (await p.render(md,{frontmatter:{[typ]:{jawne:true,specjalnosci:false,wstawki:{opiekun:true,seminaria:true,wybor:true},...extra}}})).code;
test('dowolna nazwa sekcji i stabilna kotwica; zakładki działają bez magicznej nazwy',async()=>{
 const html=await render('## Dowolny tytuł {#program}\n\n:::zakladki\n\n### Nowy\n\nTekst.\n\n### Stary\n\nInny.\n\n:::');
 assert.match(html,/id="program"/);assert.match(html,/role="tablist"/);assert.doesNotMatch(html,/\{#program\}/);
});
test('nazwa Program studiów nie uruchamia zakładek bez znacznika',async()=>{
 const html=await render('## Program studiów\n\n### Nowy\n\nA\n\n### Stary\n\nB');assert.doesNotMatch(html,/tablist/);
});
test('brak wstawki nie powoduje automatycznego dopisania opiekuna',async()=>{
 const html=await render('## O specjalności\n\nOpis.','specjalnosc');assert.doesNotMatch(html,/wstaw:/);
});
test('wstawka ma dokładnie wskazane miejsce',async()=>{
 const html=await render('## Kontakt {#kontakt}\n\nPrzed.\n\n::opiekun\n\nPo.','specjalnosc');assert.match(html,/Przed\.[\s\S]*<!--wstaw:opiekun-->[\s\S]*Po\./);
});
test('powtórzone wstawki i nieistniejące bloki zgłaszają błąd',async()=>{
 await assert.rejects(render('::opiekun\n\n::opiekun','specjalnosc'),/Powtórzona/);
 await assert.rejects(render(':::literowka\n\nTekst\n\n:::'),/znacznik/);
});
test('niepoprawny krok nie znika i nie jest doklejany do poprzedniego',async()=>{
 await assert.rejects(render(':::etapy\n\n1. **Etap: Tytuł** — Opis\n2. Bez tytułu\n\n:::'),/Każdy krok/);
});
test('termin po zwykłej nowej linii zostaje parą, także z pogrubioną etykietą',async()=>{
 const html=await render(':::etapy\n\n1. **Etap: Tytuł** — Opis\n   Termin: Do czerwca\n\n:::');assert.match(html,/<dt>Termin<\/dt>/);
 const bold=await render(':::etapy\n\n1. **Etap: Tytuł** — Opis  \n   **Termin:** Do czerwca\n\n:::');assert.match(bold,/<dt>Termin<\/dt>/);
});
test('kafelki kierunku pochodzą wyłącznie z treści i zachowują kolejność',async()=>{
 const html=await render('## Oferta\n\n:::specjalnosci\n\n- **[Druga](/studia/matematyka/druga)** — B\n- **Pierwsza** — A\n\n:::');
 assert.match(html,/class="dwa kier-spec"/);assert.ok(html.indexOf('Druga')<html.indexOf('Pierwsza'));assert.doesNotMatch(html,/<!--specjalnosci-->/);
});
test('ramka i pytanie nie wymagają magicznych tytułów',async()=>{
 const html=await render(':::ramka{tytul="Uwaga"}\n\nOpis.\n\n:::\n\n:::pytania\n\n### Dowolny tytuł\n\nOdpowiedź.\n\n:::');assert.match(html,/class="uwaga"/);assert.match(html,/<summary>Dowolny tytuł<\/summary>/);
});

test('sekcja zawierająca tylko wstawkę pozostaje widoczna',async()=>{
 const html=await render('## Opiekun {#opiekun}\n\n::opiekun','specjalnosc');assert.match(html,/id="opiekun"/);assert.match(html,/<!--wstaw:opiekun-->/);
});
test('niezamknięty blok zgłasza linię błędu',async()=>{
 await assert.rejects(render(':::kafelki\n\n- **Tytuł** — opis'),/Niezamknięty/);
});

test('kilka bloków zakładek ma niezależne identyfikatory paneli',async()=>{
 const block=':::zakladki\n\n### A\n\nTreść A.\n\n### B\n\nTreść B.\n\n:::';
 const html=await render(block+'\n\n'+block,'specjalnosc');
 const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,8);assert.equal(new Set(ids).size,8);
 for(const m of html.matchAll(/aria-controls="([^"]+)"/g))assert.ok(ids.includes(m[1]));
});

test('zwykła strona zachowuje adres nagłówka, Unicode i zwykłe listy wewnątrz prozy',async()=>{
 const html=await render('## Inna nazwa {#ważne-terminy}\n\n::::proza\n\n- **Tytuł** — opis\n- **Drugi** — opis\n\n::::','strona');
 assert.match(html,/<h2 id="ważne-terminy">Inna nazwa<\/h2>/);
 assert.doesNotMatch(html,/class="dwa"|class="prose"|data-sekcja-id|\{#/);
});

test('na zwykłej stronie układ uruchamia wyłącznie jawny blok',async()=>{
 const html=await render('## Program studiów\n\n:::kafelki\n\n- **A** — opis\n- **B** — opis\n\n:::','strona');
 assert.match(html,/class="dwa"/);assert.doesNotMatch(html,/tablist/);
});

test('komentarz redakcyjny bez treści nie tworzy pustego opisu nad planem',async()=>{
 const html=await render('<!-- PLAN ZAJĘĆ: instrukcja dla redaktora. -->','strona');
 assert.equal(html.trim(),'');
});

test('pusta sekcja zwykłej strony nie trafia do HTML ani spisu',async()=>{
 const html=await render('## Pusta\n\n<!-- Tylko komentarz. -->\n\n## AA\n\n::::proza\n\nTreść.\n\n::::','strona');
 assert.doesNotMatch(html,/>Pusta</);assert.match(html,/<h2 id="aa">AA<\/h2>/);
});

test('pary: etykieta i treść w dl.pary, dalsze linie w tej samej treści, błąd bez etykiety',async()=>{
 const html=await render('## Gdzie {#gdzie}\n\n:::pary\n- **Gdzie:** sala 202.\n- **Kto**: starsi studenci\n  i tutorzy.\n:::','strona');
 assert.match(html,/<dl class="pary"><dt>Gdzie<\/dt><dd>sala 202\.<\/dd><dt>Kto<\/dt><dd>starsi studenci\s*i tutorzy\.<\/dd><\/dl>/);
 await assert.rejects(render(':::pary\n- Gdzie: sala 202\n:::','strona'),/Etykiety:/);
 await assert.rejects(render(':::pary\n- **Gdzie:**\n:::','strona'),/Etykiety:/);
});

test('grafik: znacznik w miejscu bloku, wynik parsera w opcjach, błędne linie nie zatrzymują budowy',async()=>{
 const strona={jawne:true};
 const md='## Plan {#plan}\n\n<!-- GRAFIK: instrukcja. -->\n\n:::grafik\nSala: 202\nOd: 19.10.2026\n\n- pon. 12:15–14:00 **Paulina Pawlik** — AM1: wstęp\n- sob. 10–11 **Ktoś**\n- :zle 12\n:::\n\nTekst pod siatką.';
 const html=(await p.render(md,{frontmatter:{strona}})).code;
 assert.match(html,/<h2 id="plan">Plan<\/h2>\s*<!--wstaw:grafik-->\s*<p>Tekst pod siatką\.<\/p>/);
 assert.equal(strona.grafik.dyzury.length,1);
 assert.equal(strona.grafik.dyzury[0].przedm,'AM1: wstęp');
 assert.deepEqual(strona.grafik.bledy.map((b)=>b.nr),[6,7]);
 assert.deepEqual(strona.grafik.pola,{sala:'202',od:'2026-10-19'});
});

test('grafik: pusty blok (EN), drugi blok jako błąd, sekcja z samym grafikiem zostaje, poza zwykłą stroną błąd',async()=>{
 const strona={jawne:true};
 const html=(await p.render('## Plan {#plan}\n\n:::grafik\n:::\n\n:::grafik\n- pon. 1–2 **A B**\n:::',{frontmatter:{strona}})).code;
 assert.match(html,/<h2 id="plan">Plan<\/h2>\s*<!--wstaw:grafik-->/);
 assert.equal(strona.grafik.pusty,true);
 assert.match(strona.grafik.bledy[0].powod,/drugi blok/);
 await assert.rejects(render(':::grafik\n:::','kierunek'),/zwykłych stron/);
});

test('jawna podstrona Popularyzacji zachowuje wyróżniony wstęp i wygląd ramki',async()=>{
 const html=await render('## Dowolna nazwa {#sekcja}\n\nWstęp.\n\n:::ramka{tytul="Uwaga"}\n\nOpis.\n\n:::','strona',{wstepPoH2:true});
 assert.match(html,/<p class="wst">Wstęp\.<\/p>/);
 assert.match(html,/<blockquote><span class="etyk">Uwaga<\/span><p>Opis\.<\/p><\/blockquote>/);
});
// Zlecenie 75: wstawka ::kontakt na zwykłej stronie (Strony). W HTML treści zostaje znacznik <!--wstaw:kontakt-->; blok z osobami
// ze spisu wstawia widok (Strona.astro), a o tym, czy są dane, mówi opcja wstawki.kontakt (wartość albo funkcja).
test('kontakt: wstawka z osobą ma dokładnie wskazane miejsce; dane liczone tylko raz',async()=>{
 let ile=0;
 const html=await render('## Kontakt {#kontakt}\n\nPrzed.\n\n::kontakt\n\nPo.','strona',{wstawki:{kontakt:()=>{ile++;return true;}}});
 assert.match(html,/<h2 id="kontakt">Kontakt<\/h2>\s*<p>Przed\.<\/p>\s*<!--wstaw:kontakt-->\s*<p>Po\.<\/p>/);assert.equal(ile,1);
 const pierwszy=await render('::kontakt\n\nSprawy techniczne.','strona',{wstawki:{kontakt:true}});
 assert.match(pierwszy,/^<!--wstaw:kontakt-->\s*<p>Sprawy techniczne\.<\/p>/);
});
test('kontakt: osoba, która odeszła (brak danych na stronie publicznej) — wstawka znika, a sekcja z samą wstawką razem z nią',async()=>{
 const html=await render('Przed.\n\n::kontakt\n\nPo.','strona',{wstawki:{kontakt:()=>false}});
 assert.doesNotMatch(html,/wstaw:|kontakt/);assert.match(html,/<p>Przed\.<\/p>\s*<p>Po\.<\/p>/);
 const sekcja=await render('## Kontakt {#kontakt}\n\n::kontakt\n\n## Dalej\n\nTekst.','strona',{wstawki:{kontakt:false}});
 assert.doesNotMatch(sekcja,/>Kontakt<|wstaw:/);assert.match(sekcja,/<h2 id="dalej">Dalej<\/h2>/);
 const zostaje=await render('## Kontakt {#kontakt}\n\n::kontakt','strona',{wstawki:{kontakt:true}});
 assert.match(zostaje,/<h2 id="kontakt">Kontakt<\/h2>\s*<!--wstaw:kontakt-->/);
});
test('kontakt: bez wstawki nic się nie dopisuje i dane nie są liczone',async()=>{
 let ile=0;
 const html=await render('## Kontakt\n\nTekst o kontakcie, bez wstawki.','strona',{wstawki:{kontakt:()=>{ile++;return true;}}});
 assert.doesNotMatch(html,/wstaw:/);assert.equal(ile,0);
});
test('kontakt: raz na stronę i tylko na zwykłej stronie; wstawki specjalności nie działają na zwykłej stronie',async()=>{
 await assert.rejects(render('::kontakt\n\nTekst.\n\n::kontakt','strona',{wstawki:{kontakt:true}}),/Powtórzona wstawka kontakt/);
 await assert.rejects(render('::kontakt','specjalnosc'),/dla zwykłych stron/);
 await assert.rejects(render('::kontakt','kierunek'),/dla zwykłych stron/);
 await assert.rejects(render('::opiekun','strona'),/dla specjalności/);
});
// Zlecenie 76: :::kafelek to szeroki pasek (wariant A z makiety). Punkt jak w kontaktach: *Etykieta* **Tytuł** (etykieta nieobowiązkowa),
// zdanie opisu, lista usług (nieobowiązkowa), pierwszy samodzielny link — przycisk, drugi (nieobowiązkowy) — link „… →”.
const PELNY=':::kafelek\n\n- *Zdalny dostęp* **IM Home**\n\n  Jedno logowanie do usług:\n\n  - **LabGate** — zdalny pulpit\n  - **Liczydło** — klaster\n\n  [Zaloguj się: im-math.pl](https://im-math.pl)\n\n  [Jak to działa](/instytut/im-home)\n\n:::';
test('kafelek: etykieta, opis, lista usług, przycisk i link „… →” (każdy typ strony)',async()=>{
 for(const typ of ['strona','kierunek','specjalnosc']){
  const html=await render(PELNY,typ);
  assert.match(html,/<div class="kafelek"><div class="kafelek-opis"><span class="etyk">Zdalny dostęp<\/span><b>IM Home<\/b><p>Jedno logowanie do usług:<\/p><ul class="uslugi"><li><strong>LabGate<\/strong> — zdalny pulpit<\/li><li><strong>Liczydło<\/strong> — klaster<\/li><\/ul><\/div><div class="kafelek-akcje"><p class="akcja glowny"><a href="https:\/\/im-math\.pl">Zaloguj się: im-math\.pl<\/a><\/p><p class="akcja dalej"><a href="\/instytut\/im-home">Jak to działa<\/a><\/p><\/div><\/div>/);
  assert.doesNotMatch(html,/class="prose"|class="dwa"|class="kontakty"/);
 }
});
test('kafelek: bez etykiety, bez listy usług, z jednym linkiem; etykieta też w linii nad tytułem',async()=>{
 const html=await render(':::kafelek\n\n- **IM Home**\n\n  Portal usług Instytutu.\n\n  [im-math.pl](https://im-math.pl)\n\n:::','strona');
 assert.match(html,/<div class="kafelek"><div class="kafelek-opis"><b>IM Home<\/b><p>Portal usług Instytutu\.<\/p><\/div><div class="kafelek-akcje"><p class="akcja glowny"><a href="https:\/\/im-math\.pl">im-math\.pl<\/a><\/p><\/div><\/div>/);
 assert.doesNotMatch(html,/etyk|uslugi|dalej/);
 const wLinii=await render(':::kafelek\n\n- **IM Home** — portal usług.\n\n:::','strona');
 assert.match(wLinii,/<div class="kafelek"><div class="kafelek-opis"><b>IM Home<\/b><p>portal usług\.<\/p><\/div><\/div>/);
 const dwieLinie=await render(':::kafelek\n\n- *Zdalny dostęp*  \n  **IM Home**\n\n  Opis.\n\n:::','strona');
 assert.match(dwieLinie,/<div class="kafelek-opis"><span class="etyk">Zdalny dostęp<\/span><b>IM Home<\/b><p>Opis\.<\/p><\/div>/);
});
test('kafelek: z etykietą bez listy usług; z listą usług bez etykiety; dwa linki, strzałka wpisana w link nie dubluje się',async()=>{
 const etyk=await render(':::kafelek\n\n- *Usługi* **IM Home**\n\n  Opis.\n\n  [Wejdź](https://im-math.pl)\n\n  [Więcej →](/im-home)\n\n:::','strona');
 assert.match(etyk,/<span class="etyk">Usługi<\/span><b>IM Home<\/b><p>Opis\.<\/p><\/div><div class="kafelek-akcje"><p class="akcja glowny"><a href="https:\/\/im-math\.pl">Wejdź<\/a><\/p><p class="akcja dalej"><a href="\/im-home">Więcej<\/a><\/p><\/div>/);
 assert.doesNotMatch(etyk,/uslugi/);
 const uslugi=await render(':::kafelek\n\n- **IM Home**\n\n  - **LabGate** — zdalny pulpit\n\n  [Wejdź](https://im-math.pl)\n\n:::','strona');
 assert.match(uslugi,/<div class="kafelek-opis"><b>IM Home<\/b><ul class="uslugi"><li><strong>LabGate<\/strong> — zdalny pulpit<\/li><\/ul><\/div><div class="kafelek-akcje"><p class="akcja glowny">/);
 assert.doesNotMatch(uslugi,/etyk|dalej/);
});
test('kafelek: błędy zapisu — kilka punktów, brak tytułu, sam akapit, trzy linki, dwie listy, usługa bez **Nazwy**, tabela',async()=>{
 await assert.rejects(render(':::kafelek\n\n- **A** — opis\n- **B** — opis\n\n:::','strona'),/jeden punkt/);
 await assert.rejects(render(':::kafelek\n\n- Bez tytułu\n\n:::','strona'),/jeden punkt/);
 await assert.rejects(render(':::kafelek\n\n- *Etykieta* bez tytułu\n\n:::','strona'),/jeden punkt/);
 await assert.rejects(render(':::kafelek\n\nSam akapit.\n\n:::','strona'),/jednej listy ul/);
 await assert.rejects(render(':::kafelek\n\n- **A**\n\n  [1](/a)\n\n  [2](/b)\n\n  [3](/c)\n\n:::','strona'),/najwyżej dwa linki/);
 await assert.rejects(render(':::kafelek\n\n- **A**\n\n  - **X** — x\n\n  Tekst.\n\n  - **Y** — y\n\n:::','strona'),/jeden punkt/);
 await assert.rejects(render(':::kafelek\n\n- **A**\n\n  - zwykły punkt\n\n:::','strona'),/jeden punkt/);
 await assert.rejects(render(':::kafelek\n\n- **A**\n\n  | a | b |\n  | --- | --- |\n  | 1 | 2 |\n\n:::','strona'),/jeden punkt/);
});
// Zlecenie 76: :::kontakty zaraz po ::kontakt — jedna siatka. Znacznik wstawki idzie na początek div.kontakty (TrescZKontaktem.astro
// wstawia tam same pozycje osób); bez danych (osoba odeszła) zostaje sam blok; akapit między nimi — dwa osobne bloki, jak dotąd.
test('kontakt: :::kontakty zaraz po wstawce stoi w tej samej siatce',async()=>{
 const md='## Kontakt {#kontakt}\n\n::kontakt\n\n:::kontakty\n\n- *Zgłoszenia techniczne* **Administratorzy**\n\n  Konta i sieć.\n\n:::';
 const html=await render(md,'strona',{wstawki:{kontakt:true}});
 assert.match(html,/<h2 id="kontakt">Kontakt<\/h2>\s*<div class="kontakty"><!--wstaw:kontakt--><div><span class="etyk">Zgłoszenia techniczne<\/span><b>Administratorzy<\/b><p>Konta i sieć\.<\/p><\/div><\/div>/);
 const odszedl=await render(md,'strona',{wstawki:{kontakt:false}});
 assert.match(odszedl,/<h2 id="kontakt">Kontakt<\/h2>\s*<div class="kontakty"><div><span class="etyk">Zgłoszenia techniczne/);assert.doesNotMatch(odszedl,/wstaw:/);
 const osobno=await render('::kontakt\n\nTekst.\n\n:::kontakty\n\n- *Rola* **Osoba**\n\n:::','strona',{wstawki:{kontakt:true}});
 assert.match(osobno,/^<!--wstaw:kontakt-->\s*<p>Tekst\.<\/p>\s*<div class="kontakty"><div>/);
});
test('zlecenie 53: {#id} bez spacji przy ## i przy ### (bez trybu ww)',async()=>{
 const html=await render('## Tytuł{#id-sekcji}\n\nA.\n\n### Pod{#pod}\n\nB.\n\n#### Głębiej {#glebiej}\n\nC.');
 assert.match(html,/<section id="id-sekcji" aria-labelledby="id-sekcji-h"><h2 id="id-sekcji-h">Tytuł<\/h2>/);
 assert.match(html,/<h3 id="pod">Pod<\/h3>/);assert.match(html,/<h4 id="glebiej">Głębiej<\/h4>/);
 assert.doesNotMatch(html,/\{#/);
 const s=await render('## Tytuł{#a}\n\nA.','strona');assert.match(s,/<h2 id="a">Tytuł<\/h2>/);assert.doesNotMatch(s,/\{#/);
});

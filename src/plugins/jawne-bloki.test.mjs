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

// Zlecenie 78 (A1): :::tabela{klikalne}. Wiersz, którego pierwsza komórka to sam link, dostaje tr.klik, a link klasę cel (CSS rozciąga go
// na wiersz). Jedno pytanie ### pod tabelą staje się ostatnim wierszem tr.pyt na całą szerokość (details/summary).
const TAB_KONT='| Konto | Do czego |\n| --- | --- |\n| [Sieć](https://im-math.pl) | pracownie |\n| [UWr](https://www.microsoft365.com) | eduroam |\n| Bez linku | opis |\n| [A](/a) i [B](/b) | dwa linki |';
test('tabela{klikalne}: wiersze z jednym linkiem w pierwszej komórce klikalne, pozostałe zwykłe, bez pytania',async()=>{
 const html=await render(`:::tabela{klikalne}\n\n${TAB_KONT}\n\n:::`,'strona');
 assert.match(html,/<table class="tab klikalne">/);
 assert.equal((html.match(/<tr class="klik">/g)||[]).length,2);
 assert.match(html,/<tr class="klik">\s*<td><a href="https:\/\/im-math\.pl" class="cel">Sieć<\/a><\/td>/);
 assert.match(html,/<tr>\s*<td>Bez linku<\/td>/);assert.match(html,/<tr>\s*<td><a href="\/a">A<\/a> i <a href="\/b">B<\/a><\/td>/);
 assert.doesNotMatch(html,/class="pyt"|<details/);
});
test('tabela{klikalne}: bez linków to zwykła tabela .tab.klikalne, bez wierszy klikalnych',async()=>{
 const html=await render(':::tabela{klikalne}\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n:::','strona');
 assert.match(html,/<table class="tab klikalne">/);assert.doesNotMatch(html,/class="klik"|class="pyt"/);
});
test('tabela{klikalne}: pytanie ### pod tabelą to ostatni wiersz z colspan, odpowiedź z akapitami i listą',async()=>{
 const html=await render(`:::tabela{klikalne}\n\n${TAB_KONT}\n\n### Masz prywatne konto?\n\nOdpowiedź:\n\n- **Google:** jedno\n- **Microsoft 365:** drugie\n\nKoniec.\n\n:::`,'strona');
 assert.match(html,/<tr class="pyt"><td colspan="2"><details><summary><span>Masz prywatne konto\?<\/span><svg class="znak"[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg><\/summary><div>\s*<p>Odpowiedź:<\/p>\s*<ul>[\s\S]*<strong>Google:<\/strong>[\s\S]*<\/ul>\s*<p>Koniec\.<\/p>\s*<\/div><\/details><\/td><\/tr><\/tbody>\s*<\/table>/);
 assert.doesNotMatch(html,/<h3/);
 assert.equal((html.match(/<table/g)||[]).length,1);
});
test('tabela{klikalne}: błędy zapisu — dwa pytania, pytanie bez tabeli, pytanie bez odpowiedzi, inny nagłówek, druga tabela, opcja przy innym bloku',async()=>{
 const t='| a | b |\n| --- | --- |\n| [x](/x) | 2 |';
 await assert.rejects(render(`:::tabela{klikalne}\n\n${t}\n\n### Jedno?\n\nA.\n\n### Drugie?\n\nB.\n\n:::`,'strona'),/najwyżej jedno pytanie/);
 await assert.rejects(render(':::tabela{klikalne}\n\n### Pytanie?\n\nOdpowiedź.\n\n:::','strona'),/zaczyna się od tabeli Markdown \(pytanie ### stoi pod tabelą\)/);
 await assert.rejects(render(`:::tabela{klikalne}\n\n${t}\n\n### Pytanie?\n\n:::`,'strona'),/wymaga odpowiedzi/);
 await assert.rejects(render(`:::tabela{klikalne}\n\n${t}\n\n#### Pytanie?\n\nA.\n\n:::`,'strona'),/może stać tylko pytanie ###/);
 await assert.rejects(render(`:::tabela{klikalne}\n\n${t}\n\nAkapit.\n\n:::`,'strona'),/może stać tylko pytanie ###/);
 await assert.rejects(render(`:::tabela{klikalne}\n\n${t}\n\n${t}\n\n:::`,'strona'),/jedną tabelę/);
 await assert.rejects(render(':::pytania{klikalne}\n\n### P?\n\nO.\n\n:::','strona'),/tylko w bloku :::tabela/);
 await assert.rejects(render(`:::tabela\n\n${t}\n\n### Pytanie?\n\nO.\n\n:::`,'strona'),/działa w bloku :::tabela\{klikalne\}/);
});
// Zlecenie 78 (A2): blok z własną dolną linią na końcu sekcji traci ją, bo sekcję zamyka kreska nad ## (CSS w zal-tresc.css). Reguła działa,
// gdy blok jest bezpośrednio przed <h2> w tej samej .prose — to sprawdza HTML; a reguła CSS obejmuje wszystkie bloki z dolną linią.
test('bez podwójnych kresek: blok na końcu sekcji stoi tuż przed ## i reguła CSS obejmuje bloki z dolną linią',async()=>{
 const md=(blok)=>`## Pierwsza\n\n${blok}\n\n## Druga\n\nTekst.`;
 for(const [blok,znak] of [
  [':::tabela{klikalne}\n\n| a | b |\n| --- | --- |\n| [x](/x) | 2 |\n\n### P?\n\nO.\n\n:::',/<\/table>\s*<h2/],
  [':::tabela\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n:::',/<\/table>\s*<h2/],
  [':::pytania\n\n### P?\n\nO.\n\n:::',/<\/details><\/div>\s*<h2/],
  [':::pary\n\n- **A:** 1\n- **B:** 2\n\n:::',/<\/dl>\s*<h2/],
 ]) assert.match(await render(md(blok),'strona'),znak,blok);
 const css=await (await import('node:fs/promises')).readFile(new URL('../styles/zal-tresc.css',import.meta.url),'utf8');
 const a2=css.slice(css.indexOf('bez podwójnych kresek'),css.indexOf('/* Lista wyboru'));
 assert.match(a2,/body \.tresc \.prose > :has\(\+ h2\)/);
 for(const s of [':is(table) > tbody > tr:last-child > td','.faq > details:last-child','.pary > :nth-last-child(-n+2)','ul.pliki','.linki > li','.ref ','ol.prace','ul.zk-daty','ul.ww-lista','ul.ww2-l','ul.zp-lista']) assert.ok(a2.includes(s),s);
 assert.match(a2,/border-bottom-color: transparent/);
});
// Zlecenie 79 (A): kafelek specjalności z linkiem w tytule jest klikalny w całości (CSS w Kierunek.astro, li:has(> b a)); bez linku — nie.
test('kafelki specjalności: tytuł z linkiem (b > a) i link zakładu osobno; kafelek bez linku bez a w tytule',async()=>{
 const html=await render('## Oferta\n\n:::specjalnosci\n\n- **[Teoretyczna](/studia/matematyka/teoretyczna)** — opis  \n  Zakład: [Algebra](/instytut/zaklady/algebra)\n- **W ekonomii** — opis  \n  Etykieta: wygaszana\n\n:::');
 assert.match(html,/<li><b><a href="\/studia\/matematyka\/teoretyczna">Teoretyczna<\/a><\/b>/);
 assert.match(html,/<a href="\/instytut\/zaklady\/algebra">Algebra<\/a>/);
 assert.match(html,/<b>W ekonomii<\/b>/);assert.doesNotMatch(html,/<b><a[^>]*>W ekonomii/);
 const astro=await (await import('node:fs/promises')).readFile(new URL('../views/Kierunek.astro',import.meta.url),'utf8');
 for(const s of ['li:has(> b a)::before','li > b a::before','li:has(> b a) a:not(b > a)','li:has(> b a):has(a:not(b > a):hover)','li:has(> b a:focus-visible)::before']) assert.ok(astro.includes(s),s);
 // pole kliknięcia i tło nie wystają pudełkiem poza kolumnę (scrollWidth treści → skrypt zasady treści włączyłby wąski widok); 12 px rysuje cień
 assert.doesNotMatch(astro,/kier-spec[^{}]*\)\s*\{[^}]*inset:\s*[^;}]*-\d/);assert.match(astro,/box-shadow: -12px 0 0 var\(--d-t\), 12px 0 0 var\(--d-t\)/);
});

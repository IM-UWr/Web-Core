// Testy linków poza stronę (nowa karta od 9.12.2026, zlecenie 14 — uwagi testerów):  node --test src/plugins/rehype-zewn.test.mjs
// Markdown (rehypeZewn) i gotowy HTML strony (nowaKarta w middleware): link poza stronę otwiera się w nowej karcie,
// linki wewnętrzne, mailto:, tel: i kotwice — bez zmian.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import rehypeZewn, { nowaKarta, zewnetrzny } from './rehype-zewn.mjs';
import rehypeBezpieczny from './rehype-bezpieczny.mjs';

const SITE = 'https://im-uwr.github.io';
const BASE = '/Web-Core';
const zew = (a) => zewnetrzny(a, SITE, BASE);

let procesor;
async function render(md) {
  procesor ??= await createMarkdownProcessor({ rehypePlugins: [[rehypeZewn, { site: SITE, base: BASE }], rehypeBezpieczny] });
  return (await procesor.render(md, { frontmatter: {} })).code;
}

test('Markdown: link poza stronę — nowa karta, klasa zew i dopisek', async () => {
  const html = await render('[USOS](https://usosweb.uni.wroc.pl/) i [nasza](https://im-uwr.github.io/Web-Core/studia)');
  assert.match(html, /<a href="https:\/\/usosweb\.uni\.wroc\.pl\/" class="zew" target="_blank" rel="noopener">USOS<span class="sr-only"> \(inna strona\)<\/span><\/a>/);
  assert.match(html, /<a href="https:\/\/im-uwr\.github\.io\/Web-Core\/studia">nasza<\/a>/);
});

test('Markdown: wewnętrzne, mailto:, tel: i kotwice bez nowej karty', async () => {
  const html = await render('[a](/studia) [b](mailto:x@uwr.edu.pl) [c](tel:+48713757400) [d](#terminy)');
  assert.ok(!html.includes('target='), html);
});

// surowy HTML z treści jest dla rehypeZewn jeszcze węzłem „raw” — nową kartę dopisuje mu middleware (nowaKarta)
test('Markdown + middleware: surowy <a> z własnym rel dostaje noopener bez dublowania', async () => {
  const html = nowaKarta(await render('<a href="https://example.com" rel="me">x</a> <a href="https://example.org" rel="noopener">y</a>'), zew);
  assert.match(html, /href="https:\/\/example\.com"[^>]*target="_blank" rel="me noopener"/);
  assert.match(html, /href="https:\/\/example\.org"[^>]*target="_blank" rel="noopener"/);
});

test('HTML: link poza stronę dostaje target i rel zaraz po href', () => {
  assert.equal(
    nowaKarta('<a class="z-marka-uwr" href="https://uwr.edu.pl/" aria-label="UWr">x</a>', zew),
    '<a class="z-marka-uwr" href="https://uwr.edu.pl/" target="_blank" rel="noopener" aria-label="UWr">x</a>',
  );
});

test('HTML: wewnętrzne, mailto:, tel:, kotwice i linki z target — bez zmian', () => {
  const html = [
    '<a href="/Web-Core/studia">a</a>',
    '<a href="https://im-uwr.github.io/Web-Core/">b</a>',
    '<a href="mailto:x@uwr.edu.pl">c</a>',
    '<a href="tel:+48713757400">d</a>',
    '<a href="#tresc">e</a>',
    '<a href="https://example.com" target="_self">f</a>',
    '<a>g</a>',
    '<abbr title="x">h</abbr><area href="https://example.com">',
  ].join('');
  assert.equal(nowaKarta(html, zew), html);
});

test('HTML: istniejący rel — dopisany noopener, bez drugiego atrybutu rel', () => {
  assert.equal(nowaKarta('<a href="https://example.com" rel="me">x</a>', zew), '<a href="https://example.com" target="_blank" rel="me noopener">x</a>');
  assert.equal(nowaKarta('<a rel="noopener" href="https://example.com">x</a>', zew), '<a rel="noopener" href="https://example.com" target="_blank">x</a>');
});

test('HTML: &amp; i $ w adresie nie psują znacznika; drugie przejście nic nie zmienia', () => {
  const raz = nowaKarta('<a href="https://example.com/?a=1&amp;b=$&amp;c">x</a>', zew);
  assert.equal(raz, '<a href="https://example.com/?a=1&amp;b=$&amp;c" target="_blank" rel="noopener">x</a>');
  assert.equal(nowaKarta(raz, zew), raz);
});

// Zlecenie 82: strzałkę „↗” przy linku poza stronę rysuje CSS (a.zew::after), więc wpisana na końcu tekstu linku („Otwórz na mapie ↗”
// w karcie Dziekanatu) jest zdejmowana — bez podwójnej strzałki. Strzałka w środku tekstu i linki wewnętrzne zostają bez zmian.
test('Markdown: wpisana na końcu strzałka ↗ przy linku poza stronę nie podwaja się', async () => {
  const html = await render('[Otwórz na mapie ↗](https://www.google.com/maps/search/?api=1&query=x) [a ↗ b](https://example.org/) [Mapa ↗](/instytut/kontakt)');
  assert.match(html, /class="zew" target="_blank" rel="noopener">Otwórz na mapie<span class="sr-only">/);
  assert.match(html, />a ↗ b<span class="sr-only">/);
  assert.match(html, /<a href="\/instytut\/kontakt">Mapa ↗<\/a>/);
});

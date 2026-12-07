// Testy wtyczki rehype-bezpieczny (audyt 7.12.2026, B1):  node --test src/plugins/rehype-bezpieczny.test.mjs
// Sprawdza, że surowy HTML z treści nie przenosi skryptów, a zwykłe treści (wzory, bloki, <sup>, komentarze) zostają.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeBloki from './rehype-bloki.mjs';
import rehypeBezpieczny, { bezpiecznyAdres, bezpieczneAtrybuty } from './rehype-bezpieczny.mjs';

const procesory = {};
async function render(md, bezpieczny = true) {
  const k = String(bezpieczny);
  procesory[k] ??= await createMarkdownProcessor({
    remarkPlugins: [remarkMath],
    rehypePlugins: [rehypeKatex, [rehypeBloki, { lang: 'pl' }], ...(bezpieczny ? [rehypeBezpieczny] : [])],
  });
  return (await procesory[k].render(md, { frontmatter: { bloki: false } })).code;
}
const bez = (html, ...czesci) => czesci.forEach((c) => assert.ok(!html.toLowerCase().includes(c.toLowerCase()), `jest: ${c}\nw: ${html}`));
const ma = (html, ...czesci) => czesci.forEach((c) => assert.ok(html.includes(c), `brak: ${c}\nw: ${html}`));

test('skrypty i atrybuty zdarzeń znikają', async () => {
  const html = await render([
    'Przed <script>alert(1)</script> po',
    '',
    '<img src="x" onerror="alert(2)">',
    '',
    '<svg onload="alert(3)"><circle r="2"/></svg>',
    '',
    '<details open ontoggle="alert(4)"><summary>s</summary>d</details>',
    '',
    '<div onclick="alert(5)" ONMOUSEOVER="alert(6)">tekst</div>',
    '',
    '<button type="button" onclick="alert(7)" formaction="javascript:alert(8)">przycisk</button>',
  ].join('\n'));
  bez(html, '<script', 'alert(', 'onerror', 'onload', 'ontoggle', 'onclick', 'onmouseover');
  ma(html, 'Przed', 'po', '<img src="x">', '<details open>', '<div>tekst</div>', '<button type="button">przycisk</button>');
});

test('linki javascript: i data: tracą adres, zwykłe zostają', async () => {
  const html = await render([
    '[md](javascript:alert(1)) [tab](java\tscript:alert(1))',
    '',
    '<a href="JaVaScRiPt:alert(2)">raw</a> <a href="data:text/html,<b>x</b>">data</a>',
    '',
    '[www](https://example.org/a) [mail](mailto:a@b.pl) [tel](tel:+48123) [wew](/studia) [kotwica](#sekcja)',
  ].join('\n'));
  bez(html, 'javascript', 'data:text');
  ma(html, 'href="https://example.org/a"', 'href="mailto:a@b.pl"', 'href="tel:+48123"', 'href="/studia"', 'href="#sekcja"');
});

test('ramki, formularze, style, meta i base znikają razem z treścią', async () => {
  const html = await render([
    '<iframe src="https://example.org"></iframe>',
    '',
    '<form action="https://example.org/x"><input name="haslo" type="password"><button>Zaloguj</button></form>',
    '',
    '<style>body{display:none}</style>',
    '',
    '<meta http-equiv="refresh" content="0;url=https://example.org">',
    '',
    '<base href="https://example.org/">',
    '',
    '<object data="x.swf"></object><embed src="x.swf">',
    '',
    '<svg><a xlink:href="javascript:alert(1)">x</a><animate attributeName="href" values="javascript:alert(1)"/><use href="data:image/svg+xml,x"/></svg>',
    '',
    '<p style="background:url(https://example.org/t.png)">tło</p>',
  ].join('\n'));
  bez(html, '<iframe', '<form', '<input', '<button', 'Zaloguj', '<style', 'display:none', '<meta', '<base', '<object', '<embed', '<animate', '<use', 'javascript', 'url(');
  ma(html, '<p>tło</p>');
});

test('zwykłe treści bez zmian: sup, sub, div, komentarze, wzory', async () => {
  const md = [
    '<!-- UKŁAD JAWNY: komentarz dla redaktora -->',
    '',
    'Wzór $x^2 + \\sqrt{y}$ i m<sup>2</sup>, H<sub>2</sub>O.',
    '',
    '<div>blok</div>',
    '',
    '| a | b |',
    '|---|---|',
    '| 1 | 2 |',
    '',
    '$$\\int_0^1 f(x)\\,dx$$',
  ].join('\n');
  assert.equal(await render(md, true), await render(md, false));
});

test('bezpiecznyAdres', () => {
  for (const a of ['/pliki/a.pdf', 'pliki/a.pdf', '#x', 'https://a.pl', 'HTTP://a.pl', 'mailto:a@b.pl', 'tel:1', '//a.pl/x', '?a=1'])
    assert.ok(bezpiecznyAdres(a), a);
  for (const a of ['javascript:alert(1)', ' JAVASCRIPT:x', 'java\nscript:x', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd'])
    assert.ok(!bezpiecznyAdres(a), a);
});

test('bezpieczneAtrybuty: gotowy HTML strony (middleware)', () => {
  const dobre = '<a href="https://a.pl/x?a=1&amp;b=2">a</a><a href="/pliki/x.pdf">b</a><a href="mailto:a@b.pl">c</a>'
    + '<img src="data:image/webp;base64,UklGR" srcset="/_astro/a.webp 1x, data:image/png;base64,AAA 2x"><a href="#x" class="y">d</a>';
  assert.equal(bezpieczneAtrybuty(dobre), dobre);
  const zle = '<a class="o" href="javascript:alert(1)">a</a><a href="java\tscript:x">b</a><a href="&#106;avascript:x">c</a>'
    + '<a href="data:text/html,x">d</a><img src="javascript:x"><form action="javascript:x"></form><a href="JAVASCRIPT&colon;x">e</a>';
  const wynik = bezpieczneAtrybuty(zle);
  assert.ok(!/javascript|data:text|&colon;|&#106;/i.test(wynik), wynik);
  assert.ok(wynik.includes('<a class="o">a</a>'), wynik);
});

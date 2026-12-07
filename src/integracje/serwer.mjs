// Zlecenie 70: pliki zależne od celu budowy, dopisywane po budowie (astro:build:done).
//  - Strona na serwer UWr (bez PODGLAD i bez LUSTRO, także budowa lokalna): .htaccess dla Apache (A5) w katalogu głównym
//    i _astro/.htaccess (długa pamięć podręczna plików ze skrótem treści w nazwie). Ścieżka strony 404 bierze się z bazy
//    (BASE_PATH), nie jest wpisana na sztywno. Wszystko w <IfModule>, żeby brak modułu nie wywracał serwera; dyrektywy
//    wymagają „AllowOverride FileInfo Options=Indexes” (serwer/INSTRUKCJA-dla-administratorow.md, tam też nginx).
//    Plik nie leży w public/, bo wtedy trafiałby też do Podglądu, który ma zostać bez zmian.
//  - Lustro (LUSTRO=1, im-uwr.github.io/Web-Core): bez sitemap.xml — mapy strony dla wyszukiwarek lustro mieć nie powinno
//    (src/lib/indeksowanie.ts). GitHub Pages nie czyta .htaccess, więc lustro go nie dostaje.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Content-Security-Policy strony (audyt 7.12.2026, B2). Wbudowane skrypty (define:vars, wyspy Astro, speculationrules)
// wymagają na razie 'unsafe-inline'; Pagefind — 'wasm-unsafe-eval' i workera z tej samej domeny; mapa Google — ramki
// z www.google.com; formularze powiadomień — POST do script.google.com (przekierowanie na script.googleusercontent.com).
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "worker-src 'self'",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
  "frame-src https://www.google.com",
  "form-action 'self' https://script.google.com",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
].join('; ');
export const CSP_TRYB = 'Content-Security-Policy-Report-Only';

export function htaccess(base) {
  const b = base.endsWith('/') ? base : base + '/';
  return `# Strona Instytutu Matematycznego UWr: ustawienia Apache (plik z budowy, src/integracje/serwer.mjs; zlecenie 70).
# Wymaga AllowOverride FileInfo Options=Indexes (albo All). Odpowiednik dla nginx: serwer/INSTRUKCJA-dla-administratorow.md.

<IfModule core.c>
  # Strona 404 tej strony (także dla adresów spoza istniejących katalogów)
  ErrorDocument 404 ${b}404.html
  # Bez list plików w katalogach bez index.html
  Options -Indexes
  # Wszystkie pliki tekstowe strony są w UTF-8
  AddDefaultCharset UTF-8
</IfModule>

<IfModule mod_mime.c>
  AddCharset utf-8 .html .css .js .mjs .json .xml .txt .ics .svg .webmanifest
  AddType text/javascript .js .mjs
  AddType font/woff2 .woff2
  AddType application/manifest+json .webmanifest
  AddType text/calendar .ics
  AddType image/avif .avif
  AddType image/webp .webp
</IfModule>

# HTML, wersja.txt, pliki.sha256, mapy, kanały i wyszukiwarka (Pagefind): przeglądarka zawsze pyta serwer o nowszą wersję.
# Pliki w _astro/ mają skrót treści w nazwie, więc mogą być pamiętane rok (_astro/.htaccess).
<IfModule mod_headers.c>
  <FilesMatch "\\.(html|txt|sha256|sig|xml|json|ics|webmanifest)$|^pagefind|\\.pf_(fragment|index|meta)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>

# Nagłówki bezpieczeństwa (audyt 7.12.2026, B2; opis: serwer/INSTRUKCJA-dla-administratorow.md, „Nagłówki”).
# CSP na razie w trybie Report-Only: przeglądarka pokazuje naruszenia w konsoli, niczego nie blokuje. Po sprawdzeniu
# zmienić nazwę nagłówka na Content-Security-Policy (src/integracje/serwer.mjs, CSP_TRYB).
# Pliki HTML/SVG/XML w ${b}pliki/ (wgrane przez redaktorów) bez możliwości uruchomienia skryptów (sandbox).
<IfModule mod_headers.c>
  Header always set Strict-Transport-Security "max-age=31536000"
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()"
  Header always set ${CSP_TRYB} "${CSP}"
  <If "%{REQUEST_URI} =~ m#^${b}pliki/.*\\.(html?|xhtml|svg|xml)$#i">
    Header always set Content-Security-Policy "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
  </If>
</IfModule>
`;
}

export const HTACCESS_ASTRO = `# Pliki stylów i skryptów ze skrótem treści w nazwie: nowa wersja = nowa nazwa (zlecenie 70).
<IfModule mod_headers.c>
  Header set Cache-Control "public, max-age=31536000, immutable"
</IfModule>
`;

export default function serwer() {
  let base = '/';
  return {
    name: 'serwer',
    hooks: {
      'astro:config:done': ({ config }) => {
        base = config.base || '/';
      },
      'astro:build:done': async ({ dir, logger }) => {
        const korzen = fileURLToPath(dir);
        if (process.env.LUSTRO === '1') {
          await fs.rm(path.join(korzen, 'sitemap.xml'), { force: true });
          logger.info('lustro: bez sitemap.xml');
          return;
        }
        if (process.env.PODGLAD === '1') return;
        await fs.writeFile(path.join(korzen, '.htaccess'), htaccess(base));
        await fs.mkdir(path.join(korzen, '_astro'), { recursive: true });
        await fs.writeFile(path.join(korzen, '_astro', '.htaccess'), HTACCESS_ASTRO);
        logger.info(`.htaccess (ErrorDocument 404 ${base.endsWith('/') ? base : base + '/'}404.html) i _astro/.htaccess`);
      },
    },
  };
}

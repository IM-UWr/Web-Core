// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeBase from './src/plugins/rehype-base.mjs';
import rehypeZewn from './src/plugins/rehype-zewn.mjs';
import rehypeBezpieczny from './src/plugins/rehype-bezpieczny.mjs';
import rehypeBloki from './src/plugins/rehype-bloki.mjs';
import rehypeLimity from './src/plugins/rehype-limity.mjs';
import remarkWzoryEdytora from './src/plugins/remark-wzory-edytora.mjs';
import trescTelefon from './src/plugins/postcss-tresc-telefon.mjs';
import skrotyPodgladu from './src/integracje/skrotyPodgladu.mjs';
import serwer from './src/integracje/serwer.mjs';

// Adres strony i ścieżka bazowa ze zmiennych budowy (zlecenie 70):
//  - strona na serwerze UWr (.github/workflows/serwer.yml): SITE_URL = zmienna repozytorium ADRES_STRONY, BASE_PATH=/;
//  - lustro (ten sam workflow): SITE_URL=https://im-uwr.github.io, BASE_PATH=/Web-Core/;
//  - Podgląd (Web-Podglad): adres i bazę podaje actions/configure-pages.
// Bez zmiennych (budowa lokalna): https://im-uwr.github.io z bazą /Web-Core.
const site = process.env.SITE_URL || 'https://im-uwr.github.io';
const base = process.env.BASE_PATH !== undefined ? process.env.BASE_PATH || '/' : '/Web-Core';

export default defineConfig({
  site,
  base,
  trailingSlash: 'ignore',
  // skrotyPodgladu: tylko budowa Podglądu (PODGLAD=1) — skróty stron dla dymka „Nowa wersja gotowa” (zlecenie 33)
  // serwer: .htaccess dla Apache w budowie na serwer, lustro bez sitemap.xml (zlecenie 70)
  integrations: [react(), skrotyPodgladu(), serwer()],
  // Astro 7 domyślnie ma tu 'jsx', które usuwa spację przed elementem w nowej linii (np. „EN” przy fladze na 908 stronach).
  // true zostawia spacje jak w Astro 5 (porównanie wszystkich stron: raport Web-Zlecenia/raporty/RAPORT-ASTRO-7.md)
  compressHTML: true,
  markdown: {
    // Astro 7: domyślny procesor to Sätteri; nasze wtyczki remark/rehype działają w potoku unified z @astrojs/markdown-remark
    processor: unified({
      // wzory zapisane edytorem Pages CMS (Treść stron i wpisów, zlecenie 30) — src/plugins/remark-wzory-edytora.mjs
      remarkPlugins: [remarkMath, remarkWzoryEdytora],
      // rehypeBezpieczny na końcu: surowy HTML z treści bez skryptów, ramek i formularzy (audyt 7.12.2026, B1)
      rehypePlugins: [rehypeKatex, [rehypeBloki, { site, base }], rehypeLimity, [rehypeBase, { base }], [rehypeZewn, { site, base }], rehypeBezpieczny],
    }),
  },
  build: {
    format: 'directory',
  },
  vite: {
    css: { postcss: { plugins: [trescTelefon()] } },
  },
});

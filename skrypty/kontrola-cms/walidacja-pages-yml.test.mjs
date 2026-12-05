// Zlecenie 72, część A (od zlecenia 71): pliki .pages.yml sprawdzane oficjalnym walidatorem Pages CMS 3.x,
// czyli validateConfigurationSource z src/shared/configuration-source.ts projektu hunvreus/pagescms.
// Pakietu npm z komendą walidacji nie ma, a configuration-schema.ts importuje moduł wirtualny #pagescms/deployment/client,
// więc zwykły import w node nie działa. Dlatego workflow „Kontrola CMS” (.github/workflows/kontrola-cms.yml) kopiuje ten plik
// do katalogu głównego klonu Pages CMS w danej wersji i uruchamia go ich vitestem (z ich aliasami):
//   PAGES_YML_DIR=<katalog z <repozytorium>/.pages.yml> PAGES_YML_WYNIK=<wynik.json> npx vitest run walidacja-pages-yml.test.mjs
// Wynik: [{ repozytorium, plik, diagnostyka: [{ poziom: error|warning, kod, linia, tekst, komunikat }] }].
// Plik .mjs, a nie .ts: tsconfig Web-Core obejmuje wszystkie pliki, a importów Pages CMS nie da się tu rozwiązać.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'vitest'

import { validateConfigurationSource } from '#/shared/configuration-source'

function pliki(katalog) {
  const wynik = []
  for (const nazwa of readdirSync(katalog).sort()) {
    const sciezka = join(katalog, nazwa)
    if (statSync(sciezka).isDirectory()) {
      const plik = join(sciezka, '.pages.yml')
      try {
        statSync(plik)
        wynik.push([nazwa, plik])
      } catch {
        /* brak .pages.yml */
      }
    }
  }
  return wynik
}

const linia = (zrodlo, offset) => (offset === null || offset === undefined ? null : zrodlo.slice(0, offset).split('\n').length)

test('walidacja .pages.yml', () => {
  const katalog = process.env.PAGES_YML_DIR
  const plikWyniku = process.env.PAGES_YML_WYNIK
  if (!katalog || !plikWyniku) throw new Error('Ustaw PAGES_YML_DIR i PAGES_YML_WYNIK')
  const wynik = pliki(katalog).map(([repozytorium, plik]) => {
    const zrodlo = readFileSync(plik, 'utf8')
    const { diagnostics } = validateConfigurationSource(zrodlo)
    return {
      repozytorium,
      plik,
      diagnostyka: diagnostics.map((d) => ({
        poziom: d.severity,
        kod: d.code,
        linia: linia(zrodlo, d.from),
        tekst: d.from === null || d.from === undefined ? null : zrodlo.slice(d.from, Math.min(d.to ?? d.from, d.from + 80)),
        komunikat: d.message,
      })),
    }
  })
  writeFileSync(plikWyniku, JSON.stringify(wynik, null, 2))
})

"""Testy błędów budowy i składni (skrypty/bledy_budowy.py, zlecenie 83).  Uruchomienie:  python skrypty/test_bledy_budowy.py"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bledy_budowy as B  # noqa: E402

# Układ .pages.yml z Pages CMS 3 (lista „content:”, jak we wszystkich repozytoriach treści od grudnia 2026)
PAGES = '''media:
- name: studia
  label: 'Media'
  input: public/pliki/studia
content:
  - name: strona-dzialu
    label: Strona działu Studia
    type: file
    path: src/data/studia.md
    fields:
      - name: body
        label: Tekst „O studiach”
  - name: strony
    label: Strony studiów
    # komentarz w środku wpisu
    type: collection
    path: src/content/strony/studia
    fields:
      - name: tytul
        label: Tytuł
      - name: tresc_en
        label: Treść EN
        type: rich-text
      - name: body
        label: Treść
'''
ZLY = '''---
tytul: Zajęcia
opublikowany: true
tresc_en: >
  Text.
---
Wstęp.

- Szczegóły w regulaminie.

<!-- KONTAKTY: podpowiedź -->

:::

## Kontakt {#kontakt}
'''


class Tresci(unittest.TestCase):
    def setUp(self):
        self.kat = tempfile.mkdtemp()
        repo = os.path.join(self.kat, 'tresci', 'Web-Studia')
        os.makedirs(os.path.join(repo, 'src/content/strony/studia'))
        for plik, tresc in (('.pages.yml', PAGES), ('src/content/strony/studia/zajecia.md', ZLY), ('src/content/strony/studia/inna.md', '---\ntytul: Inna\n---\nTekst.\n')):
            with open(os.path.join(repo, plik), 'w', encoding='utf-8') as f:
                f.write(tresc)
        self.tresci = os.path.join(self.kat, 'tresci')
        self.stary = os.getcwd()
        os.chdir(self.kat)
        os.makedirs('.tresci')

    def tearDown(self):
        os.chdir(self.stary)

    def test_formularze_pages_cms_3(self):
        repo = os.path.join(self.tresci, 'Web-Studia')
        self.assertEqual(B.formularze(repo), [('strona-dzialu', 'file', 'src/data/studia.md'), ('strony', 'collection', 'src/content/strony/studia')])
        self.assertEqual(B.etykieta(repo, 'strony', 'tresc_en'), 'Treść EN')
        self.assertEqual(B.etykieta(repo, 'strona-dzialu', 'body'), 'Tekst „O studiach”')
        self.assertEqual(B.etykieta(repo, 'strony', 'dalej'), 'Dalej')
        self.assertEqual(B.zrodlo('src/content/strony/studia/zajecia.md', self.tresci, 'IM-UWr'), ('Web-Studia', 'strony',
            'https://app.pagescms.org/github/IM-UWr/Web-Studia/main/collection/strony/entry/src/content/strony/studia/zajecia.md'))

    def test_blad_z_renderowania_trafia_do_pliku_i_pola(self):
        # tak zapisuje src/lib/markdown.ts: niepuste linie wokół błędu i indeks linii błędu w kontekście
        wpis = {'komunikat': 'Niedopasowany koniec bloku. Użyj tylu dwukropków, ile na początku.', 'linia': 7, 'fragment': ':::',
                'kontekst': ['- Szczegóły w regulaminie.', '<!-- KONTAKTY: podpowiedź -->', ':::', '## Kontakt {#kontakt}'], 'wiersz': 2}
        with open('.tresci/bledy-renderu.jsonl', 'w', encoding='utf-8') as f:
            f.write(json.dumps(wpis) + '\n' + json.dumps(wpis) + '\n')
        lista = B.bledy_skladni(self.tresci, 'IM-UWr')
        self.assertEqual(len(lista), 1)  # ta sama treść renderowana dwa razy = jeden błąd
        b = lista[0]
        self.assertEqual((b['repo'], b['formularz'], b['plik'], b['pole'], b['linia'], b['szkic']),
                         ('Web-Studia', 'strony', 'src/content/strony/studia/zajecia.md', 'Treść', 7, False))
        poziom, tytul, tresc = B.adnotacja_skladni(b)
        self.assertEqual((poziom, tytul), ('error', 'Błąd składni'))
        self.assertEqual(tresc.split(' › ')[:4], ['Web-Studia', 'strony', 'src/content/strony/studia/zajecia.md',
                                                  'Treść, linia 7: Niedopasowany koniec bloku. Użyj tylu dwukropków, ile na początku. „:::”'])

    def test_kontrola_i_renderowanie_bez_powtorzen_szkic_ostrzega(self):
        with open('.tresci/bledy-skladni.json', 'w', encoding='utf-8') as f:
            json.dump([{'plik': 'src/content/strony/studia/zajecia.md', 'klucz': 'body', 'linia': 7, 'liniaPliku': 13,
                        'komunikat': 'Niedopasowany koniec bloku. Użyj tylu dwukropków, ile na początku.', 'fragment': ':::', 'szkic': True}], f)
        with open('.tresci/bledy-renderu.jsonl', 'w', encoding='utf-8') as f:
            f.write(json.dumps({'komunikat': 'Niedopasowany koniec bloku. Użyj tylu dwukropków, ile na początku.', 'linia': 3, 'fragment': ':::',
                                'kontekst': ['<!-- KONTAKTY: podpowiedź -->', ':::', '## Kontakt {#kontakt}'], 'wiersz': 1}) + '\n')
        lista = B.bledy_skladni(self.tresci, 'IM-UWr')
        self.assertEqual(len(lista), 1)
        self.assertEqual(lista[0]['linia'], 7)  # linia z kontroli (w polu), nie z fragmentu renderowanego tekstu
        self.assertEqual(B.adnotacja_skladni(lista[0])[:2], ('warning', 'Błąd składni (szkic)'))

    def test_nieznaleziony_plik_bez_formularza(self):
        with open('.tresci/bledy-renderu.jsonl', 'w', encoding='utf-8') as f:
            f.write(json.dumps({'komunikat': 'Kafelki specjalności należą do kierunku.', 'fragment': '', 'kontekst': [], 'wiersz': None}) + '\n')
        b = B.bledy_skladni(self.tresci, 'IM-UWr')[0]
        self.assertIsNone(b['plik'])
        self.assertEqual(B.adnotacja_skladni(b)[2], 'Treść: Kafelki specjalności należą do kierunku.')


if __name__ == '__main__':
    unittest.main()

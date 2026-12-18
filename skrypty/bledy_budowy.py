#!/usr/bin/env python3
"""Zlecenie 33, część B: błędy z dziennika nieudanej budowy Podglądu jako adnotacje GitHub Actions (::error).

Adnotacje czyta plakietka stanu budowy na Podglądzie (src/lib/stanBudowy/klient.js) przez API GitHuba bez logowania
i pokazuje je redaktorom po polsku, z linkiem „Popraw w CMS”. Format treści (rozdzielnik „ › ”):
  title=Błąd treści   <repozytorium> › <formularz> › <plik> › <pole>: <komunikat> › <adres formularza w Pages CMS>
  title=Błąd budowy   <rodzaj błędu>: <pierwszy wiersz komunikatu>[ (plik)]
Repozytorium = to, w którego kopii jest plik; formularz = wpis z .pages.yml tego repozytorium, którego `path` obejmuje plik.

Bez PyYAML (na maszynie GitHuba nie musi go być): .pages.yml czytany wierszami — formularze to wpisy „- name:” listy „content:”
(Pages CMS 3, dziś we wszystkich repozytoriach treści; dawniej wpisy od pierwszej kolumny) z kluczami „type:” i „path:” wciętymi
o 2 względem „-”. Zlecenie 83: do 18.12.2026 parser znał tylko dawny układ, więc „Błąd treści” nie miał formularza ani linku do CMS.

Uruchomienie (podglad.yml, po nieudanym kroku budowy):
  python3 skrypty/bledy_budowy.py <dziennik budowy> <katalog z kopiami repozytoriów treści> [<organizacja>]
(bez organizacji: „organizacja” z tresci.json w katalogu roboczym)

Błędy składni (zlecenie 83), title=Błąd składni, ten sam format co Błąd treści, pole z linią i fragmentem tekstu:
  <repozytorium> › <formularz> › <plik> › <pole>, linia <n>: <komunikat> „<fragment>” › <adres formularza w Pages CMS>
Źródła: .tresci/bledy-skladni.json (kontrola przed budową, skrypty/sprawdz_skladnie.mjs) i .tresci/bledy-renderu.jsonl (błędy
zapisane przy renderowaniu Markdownu, src/lib/markdown.ts: bez pliku, więc plik szukamy po kilku liniach wokół błędu w kopiach
repozytoriów treści). Przy nieudanej budowie trafiają na początek adnotacji. Osobno, także po udanej budowie (Podgląd):
  python3 skrypty/bledy_budowy.py --skladnia <katalog z kopiami repozytoriów treści> [--wynik <plik.json>]
wypisuje adnotacje (szkic: ostrzeżenie, bo nie zatrzymuje strony publicznej) i zapisuje listę dla plakietki Podglądu
(dist/podglad/bledy-skladni.json → czerwony pasek „Błąd składni w treści”, src/lib/stanBudowy/klient.js).
"""
import json
import os
import re
import sys
from urllib.parse import quote

ESC = re.compile(r'\x1b\[[0-9;]*m|\^\[\[[0-9;]*m')
NAGLOWEK = re.compile(r'\[(\w+(?:Error|Exception))\]\s*(.*)')
POLE = re.compile(r'^\s+([^\s:*][^:*]*?)(?:\*\*: \*\*\S+)?: (.+)$')
MAKS = 10


def wpisy_pages(repo_kat):
    """[(nazwa, wcięcie, wiersze wpisu)] formularzy z .pages.yml: lista „content:” albo (dawny układ) wpisy od pierwszej kolumny."""
    try:
        linie = open(os.path.join(repo_kat, '.pages.yml'), encoding='utf-8').read().splitlines()
    except OSError:
        return []
    wynik, w_content, wciecie_listy = [], False, None
    for i, l in enumerate(linie):
        if re.match(r'^content:\s*$', l):
            w_content = True
            continue
        if w_content and l.strip() and not l.startswith((' ', '-', '#')):
            w_content = False
        m = re.match(r'^( *)- name: (\S+)\s*$', l)
        if not m:
            continue
        wciecie = len(m.group(1))
        if w_content:
            wciecie_listy = wciecie if wciecie_listy is None else wciecie_listy
            if wciecie != wciecie_listy:
                continue  # pole formularza, nie formularz
        elif wciecie != 0:
            continue
        blok = []
        for k in linie[i + 1:]:
            if k.strip() and not k.lstrip().startswith('#') and len(k) - len(k.lstrip(' ')) <= wciecie:
                break
            blok.append(k)
        wynik.append((m.group(2), wciecie, blok))
    return wynik


def formularze(repo_kat):
    """[(nazwa, typ, ścieżka)] z .pages.yml repozytorium."""
    wynik = []
    for nazwa, wciecie, blok in wpisy_pages(repo_kat):
        typ, sciezka = None, None
        for k in blok:
            t = re.match(r'^ {%d}type: (\S+)' % (wciecie + 2), k)
            s = re.match(r'^ {%d}path: (\S+)' % (wciecie + 2), k)
            typ = typ or (t and t.group(1))
            sciezka = sciezka or (s and s.group(1).strip('\'"'))
        if typ in ('collection', 'file') and sciezka:
            wynik.append((nazwa, typ, sciezka.rstrip('/')))
    return wynik


def organizacja():
    """Organizacja na GitHubie z tresci.json (katalog roboczy = kod Web-Core), jak w src/lib/podglad.ts."""
    try:
        return json.load(open('tresci.json', encoding='utf-8'))['organizacja']
    except (OSError, KeyError, ValueError):
        return 'IM-UWr'


def zrodlo(plik, tresci, org):
    """(repozytorium, formularz, adres w Pages CMS) dla pliku src/… albo (None, None, None)."""
    if not plik or not os.path.isdir(tresci):
        return None, None, None
    for repo in sorted(os.listdir(tresci)):
        if not os.path.isfile(os.path.join(tresci, repo, plik)):
            continue
        najlepszy = None
        for nazwa, typ, sciezka in formularze(os.path.join(tresci, repo)):
            if (typ == 'file' and plik == sciezka) or (typ == 'collection' and plik.startswith(sciezka + '/')):
                if not najlepszy or len(sciezka) > len(najlepszy[2]):
                    najlepszy = (nazwa, typ, sciezka)
        if not najlepszy:
            return repo, None, None
        nazwa, typ, _ = najlepszy
        # Pages CMS 3.0 (zlecenie 72): /github/<Organizacja>/<Repozytorium>/main, wpis …/collection/<nazwa>/entry/<ścieżka> (jak src/lib/podglad.ts)
        baza = f'https://app.pagescms.org/github/{org}/{repo}/main'
        adres = f'{baza}/file/{nazwa}' if typ == 'file' else f'{baza}/collection/{nazwa}/entry/{quote(plik, safe="/")}'
        return repo, nazwa, adres
    return None, None, None


def komunikat(k):
    """Astro 5 zapisuje komunikaty zod po swojemu: Expected type `"string"`, received `"number"` → Expected string, received number
    (tę postać tłumaczy klient plakietki)."""
    return re.sub(r'Expected type `"?(\w+)"?`, received `"?(\w+)"?`', r'Expected \1, received \2', k.strip())


def wzgledna(sciezka):
    """…/Web-Podglad/src/content/x.md:0:0 → src/content/x.md"""
    s = re.sub(r':\d+:\d+$', '', sciezka.strip())
    m = re.search(r'(?:^|/)(src/.+)$', s.replace('\\', '/'))
    return m.group(1) if m else None


def bledy(dziennik):
    """[(rodzaj, nagłówek, [(pole, komunikat)], plik)] z dziennika budowy."""
    linie = [ESC.sub('', l.rstrip('\n')) for l in dziennik.splitlines()]
    wynik = []
    i = 0
    while i < len(linie):
        m = NAGLOWEK.search(linie[i])
        if not m:
            i += 1
            continue
        rodzaj, naglowek, pola, plik = m.group(1), m.group(2).strip(), [], None
        j = i + 1
        while j < len(linie) and not NAGLOWEK.search(linie[j]):
            l = linie[j].strip()
            if l in ('Hint:', 'Error reference:', 'Stack trace:'):
                pass
            elif l == 'Location:':
                k = j + 1
                while k < len(linie) and not linie[k].strip():
                    k += 1
                if k < len(linie):
                    plik = wzgledna(linie[k])
                j = k
            elif rodzaj == 'InvalidContentEntryDataError' and not plik:
                p = POLE.match(linie[j])
                if p and not p.group(1).startswith(('See ', 'at ', 'http')):
                    pola.append((p.group(1).strip(), komunikat(p.group(2))))
            if l.startswith('at ') or l.startswith('npm error') or l.startswith('Error:'):
                break
            j += 1
        wynik.append((rodzaj, naglowek, pola, plik))
        i = j if j > i else i + 1
    return wynik


def ucieczka(s, wlasciwosc=False):
    s = s.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
    return s.replace(':', '%3A').replace(',', '%2C') if wlasciwosc else s


# ---------- błędy składni (zlecenie 83) ----------
ETYKIETY = {'body': 'Treść', 'tresc_en': 'Treść EN', 'dalej': 'Dalej', 'dalej_en': 'Dalej EN'}


def etykieta(repo_kat, formularz, klucz):
    """Etykieta pola z .pages.yml (np. „Treść Markdown EN”) albo nazwa zastępcza z ETYKIETY."""
    zapas = ETYKIETY.get(klucz, klucz)
    for nazwa, _, blok in wpisy_pages(repo_kat):
        if nazwa != formularz:
            continue
        for i, l in enumerate(blok):
            m = re.match(r'^( +)- name: (\S+)\s*$', l)
            if not m or m.group(2) != klucz:
                continue
            wciecie = len(m.group(1))
            for k in blok[i + 1:]:
                if re.match(r'^ {0,%d}- ' % wciecie, k) or (k.strip() and len(k) - len(k.lstrip(' ')) < wciecie):
                    break
                e = re.match(r'^\s+label: (.+?)\s*$', k)
                if e:
                    return e.group(1).strip('\'"')
            return zapas
    return zapas


def pliki_tresci(tresci):
    """[(repozytorium, plik src/…, linie)] plików Markdown z kopii repozytoriów treści."""
    wynik = []
    if not os.path.isdir(tresci):
        return wynik
    for repo in sorted(os.listdir(tresci)):
        korzen = os.path.join(tresci, repo)
        for d, _, nazwy in os.walk(os.path.join(korzen, 'src')):
            for n in sorted(nazwy):
                if n.endswith('.md'):
                    sciezka = os.path.join(d, n)
                    try:
                        with open(sciezka, encoding='utf-8', errors='replace') as f:
                            linie = f.read().replace('\r\n', '\n').split('\n')
                    except OSError:
                        continue
                    wynik.append((repo, os.path.relpath(sciezka, korzen).replace(os.sep, '/'), linie))
    return wynik


def znajdz(blad, pliki):
    """Plik, pole i linię w polu dla błędu z renderowania albo (None, None, None). Szukamy niepustych linii wokół błędu
    (kontekst z src/lib/markdown.ts, wiersz = indeks linii błędu w kontekście), bez wcięć: tak samo w Treści i w polach YAML."""
    kontekst = [l.strip() for l in blad.get('kontekst') or [] if l.strip()]
    wiersz = blad.get('wiersz')
    if not kontekst or wiersz is None or wiersz >= len(kontekst):
        return None, None, None
    trafienia = []
    for repo, plik, linie in pliki:
        niepuste = [(j, l.strip()) for j, l in enumerate(linie) if l.strip()]
        tylko = [t for _, t in niepuste]
        for i in range(len(tylko) - len(kontekst) + 1):
            if tylko[i] == kontekst[0] and tylko[i:i + len(kontekst)] == kontekst:
                trafienia.append((plik, linie, niepuste[i + wiersz][0]))
    if len({t[0] for t in trafienia}) != 1:
        return None, None, None
    plik, linie, nr = trafienia[0]
    koniec = next((j for j in range(1, len(linie)) if linie[0] == '---' and linie[j] == '---'), 0)
    if nr > koniec:
        return plik, 'body', nr - koniec
    klucz, poczatek = None, 0
    for j in range(nr, 0, -1):
        m = re.match(r'^([A-Za-z_][\w-]*):', linie[j])
        if m:
            klucz, poczatek = m.group(1), j
            break
    return plik, klucz or 'body', nr - poczatek


def szkic_pliku(tresci, repo, plik):
    try:
        with open(os.path.join(tresci, repo, plik), encoding='utf-8', errors='replace') as f:
            tekst = f.read()
    except (OSError, TypeError):
        return False
    m = re.match(r'^---\r?\n([\s\S]*?)\r?\n---', tekst)
    return bool(m and re.search(r'^opublikowany:\s*false\s*$', m.group(1), re.M))


def bledy_skladni(tresci, org):
    """Lista błędów składni z kontroli przed budową i z renderowania, bez powtórzeń, z repozytorium, polem i adresem CMS."""
    lista = []
    try:
        with open(os.path.join('.tresci', 'bledy-skladni.json'), encoding='utf-8') as f:
            lista += [dict(b, zrodlo='kontrola') for b in json.load(f)]
    except (OSError, ValueError):
        pass
    render = []
    try:
        with open(os.path.join('.tresci', 'bledy-renderu.jsonl'), encoding='utf-8') as f:
            for l in f:
                try:
                    render.append(json.loads(l))
                except ValueError:
                    pass
    except OSError:
        pass
    pliki = pliki_tresci(tresci) if render else []
    for b in render:
        plik, klucz, linia = znajdz(b, pliki)
        lista.append({'plik': plik, 'klucz': klucz, 'linia': linia, 'komunikat': b.get('komunikat', ''), 'fragment': b.get('fragment', ''), 'zrodlo': 'budowa'})
    wynik, widziane = [], set()
    for b in lista:
        klucz = (b.get('plik'), b.get('klucz') if b.get('plik') else None, b.get('fragment'), b.get('komunikat'))
        if klucz in widziane:
            continue
        widziane.add(klucz)
        repo, form, adres = zrodlo(b.get('plik'), tresci, org)
        szkic = b.get('szkic') if 'szkic' in b else szkic_pliku(tresci, repo, b.get('plik'))
        pole = etykieta(os.path.join(tresci, repo), form, b.get('klucz')) if repo and form else ETYKIETY.get(b.get('klucz'), b.get('klucz') or '')
        wynik.append({'repo': repo, 'formularz': form, 'plik': b.get('plik'), 'pole': pole, 'linia': b.get('linia'),
                      'komunikat': b.get('komunikat', ''), 'fragment': (b.get('fragment') or '')[:160], 'adres': adres, 'szkic': bool(szkic)})
    return wynik


def adnotacja_skladni(b):
    """(poziom, tytuł, treść) adnotacji błędu składni; ' › ' rozdziela części, więc nie może być w tekście."""
    czysc = lambda t: str(t or '').replace(' › ', ' > ')
    opis = f'{czysc(b["pole"]) or "Treść"}' + (f', linia {b["linia"]}' if b.get('linia') else '')
    opis += f': {czysc(b["komunikat"])}' + (f' „{czysc(b["fragment"])}”' if b.get('fragment') else '')
    if b.get('repo') and b.get('formularz'):
        tresc = ' › '.join([b['repo'], b['formularz'], b['plik'], opis] + ([b['adres']] if b.get('adres') else []))
    else:
        tresc = (f'{b["plik"]}, ' if b.get('plik') else '') + opis
    return ('warning', 'Błąd składni (szkic)', tresc) if b.get('szkic') else ('error', 'Błąd składni', tresc)


def main_skladnia():
    argumenty = sys.argv[2:]
    wynik = None
    if '--wynik' in argumenty:
        i = argumenty.index('--wynik')
        wynik = argumenty[i + 1]
        del argumenty[i:i + 2]
    if not argumenty:
        raise SystemExit(__doc__)
    tresci = argumenty[0]
    org = argumenty[1] if len(argumenty) > 1 else organizacja()
    lista = bledy_skladni(tresci, org)
    for poziom, tytul, tresc in (adnotacja_skladni(b) for b in lista[:MAKS]):
        print(f'::{poziom} title={ucieczka(tytul, True)}::{ucieczka(tresc)}')
    if len(lista) > MAKS:
        print(f'::warning title={ucieczka("Błąd składni", True)}::…i {len(lista) - MAKS} kolejnych błędów składni (pełna lista na Podglądzie).')
    if wynik:
        os.makedirs(os.path.dirname(wynik) or '.', exist_ok=True)
        with open(wynik, 'w', encoding='utf-8') as f:
            json.dump(lista, f, ensure_ascii=False)
    print(f'Błędy składni: {len(lista)}' + (f' → {wynik}' if wynik else ''))


def main():
    if len(sys.argv) > 1 and sys.argv[1] == '--skladnia':
        return main_skladnia()
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    dziennik = open(sys.argv[1], encoding='utf-8', errors='replace').read()
    tresci = sys.argv[2]
    org = sys.argv[3] if len(sys.argv) > 3 else organizacja()
    # zlecenie 83: błędy składni (kontrola przed budową i renderowanie) — z plikiem, polem i linią, na początku listy
    adnotacje = [(t, tr) for p, t, tr in (adnotacja_skladni(b) for b in bledy_skladni(tresci, org)) if p == 'error']
    for rodzaj, naglowek, pola, plik in bledy(dziennik):
        repo, form, adres = zrodlo(plik, tresci, org)
        if rodzaj == 'InvalidContentEntryDataError' and repo and form:
            for pole, komunikat in pola or [('?', naglowek)]:
                czesci = [repo, form, plik, f'{pole}: {komunikat}'] + ([adres] if adres else [])
                adnotacje.append(('Błąd treści', ' › '.join(czesci)))
        else:
            gdzie = f' ({repo}: {plik})' if repo else f' ({plik})' if plik else ''
            adnotacje.append(('Błąd budowy', f'{rodzaj}: {naglowek}{gdzie}' + (f' › {adres}' if adres else '')))
    if not adnotacje:
        adnotacje.append(('Błąd budowy', 'Budowa zakończyła się błędem; szczegóły w dzienniku budowy.'))
    for tytul, tresc in adnotacje[:MAKS]:
        print(f'::error title={ucieczka(tytul, True)}::{ucieczka(tresc)}')
    if len(adnotacje) > MAKS:
        print(f'::error title={ucieczka("Błąd budowy", True)}::…i {len(adnotacje) - MAKS} kolejnych błędów (Szczegóły).')


if __name__ == '__main__':
    main()

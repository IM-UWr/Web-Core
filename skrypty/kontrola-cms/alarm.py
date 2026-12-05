"""Zlecenie 72: wynik „Kontroli CMS” i zgłoszenia na GitHubie (.github/workflows/kontrola-cms.yml).

Użycie:  python3 skrypty/kontrola-cms/alarm.py <katalog wyników>
  W katalogu:
    a-<wersja>.json  wynik walidatora dla danej wersji Pages CMS (skrypty/kontrola-cms/walidacja-pages-yml.test.mjs);
                     brak pliku = walidator tej wersji się nie uruchomił;
    b.json           wynik sprawdzenia linków (skrypty/kontrola-cms/linki.mjs).
  Zmienne: WERSJE (wersje walidatora po spacji, np. „3.0.1 main”), TAG i TAG_URL (najnowsze wydanie Pages CMS i jego opis),
  DODATKOWY_PAGES_YML (adres z ręcznego przebiegu, tylko do opisu), GITHUB_REPOSITORY, GITHUB_SERVER_URL, GITHUB_RUN_ID,
  GH_TOKEN (dla gh), GITHUB_STEP_SUMMARY. BEZ_ZGLOSZEN=1: tylko podsumowanie, bez gh (próba lokalna).

Co robi:
  - A i B: błędy walidatora (poziom „error”) i złe linki to problemy. Ostrzeżenia walidatora trafiają tylko do podsumowania.
  - Zgłoszenie „Alarm: Pages CMS” (etykieta cms-alarm): przy problemach otwiera je albo dopisuje komentarz z listą;
    bez problemów zamyka otwarte z komentarzem.
  - C: najnowsze wydanie Pages CMS wobec dok/pagescms-wersja.txt. Przy różnicy zgłoszenie „Nowa wersja Pages CMS X.Y.Z —
    przejrzyj zmiany” (etykieta cms-wersja). Zamyka się samo, gdy plik ma już tę wersję. Nie jest błędem przebiegu.
Kod wyjścia 1 przy problemie z A albo B (przebieg czerwony, GitHub wysyła maila), inaczej 0.
"""
import json
import os
import subprocess
import sys

KORZEN = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REPO = os.environ.get('GITHUB_REPOSITORY', 'IM-UWr/Web-Core')
PRZEBIEG = (f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/{REPO}/actions/runs/{os.environ['GITHUB_RUN_ID']}"
            if os.environ.get('GITHUB_RUN_ID') else 'przebieg lokalny')
TYTUL_ALARMU = 'Alarm: Pages CMS'
PCMS = 'https://github.com/hunvreus/pagescms'


def gh(*args, wejscie=None):
    return subprocess.run(['gh', *args], check=True, text=True, capture_output=True, input=wejscie, encoding='utf-8').stdout


def otwarte(etykieta):
    return json.loads(gh('issue', 'list', '--repo', REPO, '--label', etykieta, '--state', 'open', '--json', 'number,title', '--limit', '50'))


def etykieta(nazwa, kolor, opis):
    gh('label', 'create', nazwa, '--repo', REPO, '--color', kolor, '--description', opis, '--force')


def komentarz(numer, tekst):
    gh('issue', 'comment', str(numer), '--repo', REPO, '--body-file', '-', wejscie=tekst)


def komorka(bledow, ostrzezen):
    if bledow is None:
        return '—'
    return ', '.join(([f'**błędy: {bledow}**'] if bledow else []) + ([f'ostrzeżenia: {ostrzezen}'] if ostrzezen else [])) or 'bez uwag'


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    wyniki = sys.argv[1]
    cfg = json.load(open(os.path.join(KORZEN, 'tresci.json'), encoding='utf-8'))
    repozytoria = cfg['repozytoria']
    wersje = os.environ.get('WERSJE', '').split()
    tag = os.environ.get('TAG', '').strip()
    tag_url = os.environ.get('TAG_URL', '').strip() or (f'{PCMS}/releases/tag/{tag}' if tag else '')

    konfiguracje, linki, kontrola, podsumowanie = [], [], [], ['## Kontrola CMS', '']

    # ---------- A. konfiguracje ----------
    bledy, ostrzezenia, tabela = {}, [], {}
    for w in wersje:
        plik = os.path.join(wyniki, f'a-{w}.json')
        if not os.path.exists(plik):
            kontrola.append(f'Walidator Pages CMS {w} się nie uruchomił (log kroku „A. Walidator”). Najpewniej zmieniła się budowa '
                            f'źródeł Pages CMS: popraw `skrypty/kontrola-cms/walidacja-pages-yml.test.mjs` albo kroki w workflowie.')
            continue
        widziane = set()
        for r in json.load(open(plik, encoding='utf-8')):
            widziane.add(r['repozytorium'])
            e = [d for d in r['diagnostyka'] if d['poziom'] == 'error']
            o = [d for d in r['diagnostyka'] if d['poziom'] != 'error']
            tabela.setdefault(r['repozytorium'], {})[w] = (len(e), len(o))
            for d in e:
                bledy.setdefault((r['repozytorium'], d['linia'], d['komunikat']), []).append(w)
            for d in o:
                ostrzezenia.append(f"**{r['repozytorium']}**, linia {d['linia']}: {d['komunikat']} (Pages CMS {w})")
        for r in repozytoria:
            if r not in widziane:
                kontrola.append(f'{r}: nie udało się pobrać `.pages.yml` z `main` (walidator {w} go nie sprawdził).')
    for (r, linia, kom), ww in bledy.items():
        konfiguracje.append(f"**{r}**, linia {linia}: {kom} (Pages CMS {' i '.join(ww)})")
    kontrola = list(dict.fromkeys(kontrola))

    podsumowanie += ['### A. Konfiguracje formularzy (`.pages.yml` z `main`)', '',
                     '| Repozytorium | ' + ' | '.join(f'Pages CMS {w}' for w in wersje) + ' |',
                     '|---|' + '---|' * len(wersje)]
    for r in sorted(tabela):
        podsumowanie.append(f'| {r} | ' + ' | '.join(komorka(*tabela[r].get(w, (None, None))) for w in wersje) + ' |')
    if ostrzezenia:
        podsumowanie += ['', 'Ostrzeżenia (nie blokują CMS, bez alarmu):', ''] + [f'- {o}' for o in ostrzezenia]
    if os.environ.get('DODATKOWY_PAGES_YML'):
        podsumowanie += ['', f"Ręczny przebieg: sprawdzony też plik `{os.environ['DODATKOWY_PAGES_YML']}` (wiersz „Test-dodatkowy-pages-yml”)."]

    # ---------- B. linki ----------
    plik_b = os.path.join(wyniki, 'b.json')
    podsumowanie += ['', '### B. Linki do CMS bez logowania', '']
    if os.path.exists(plik_b):
        b = json.load(open(plik_b, encoding='utf-8'))
        for l in b:
            if not l['ok']:
                linki.append(f"{l['link'] or '(brak adresu)'} — {l['problem']} [{l['zrodlo']}]")
        podsumowanie.append(f"Sprawdzone: {len(b)}, prowadzą do `/sign-in?redirect=…`: {sum(l['ok'] for l in b)}.")
        podsumowanie += [f'- ŹLE: {l}' for l in linki]
    else:
        kontrola.append('Sprawdzenie linków (`skrypty/kontrola-cms/linki.mjs`) się nie uruchomiło (log kroku „B. Linki”).')
        podsumowanie.append('Brak wyniku.')

    # ---------- C. wersja ----------
    zapisana = open(os.path.join(KORZEN, 'dok', 'pagescms-wersja.txt'), encoding='utf-8').read().strip()
    norm = lambda v: v.strip().lstrip('vV')  # noqa: E731
    podsumowanie += ['', '### C. Wersja Pages CMS', '']
    if not tag:
        podsumowanie.append(f'Nie udało się ustalić najnowszego wydania (zapisana: {zapisana}).')
    elif norm(tag) == norm(zapisana):
        podsumowanie.append(f'Najnowsze wydanie {tag} = `dok/pagescms-wersja.txt`.')
    else:
        podsumowanie.append(f'Nowe wydanie: [{tag}]({tag_url}), w `dok/pagescms-wersja.txt`: {zapisana}. Zgłoszenie „Nowa wersja Pages CMS {tag}”.')

    problemy = konfiguracje + linki + kontrola
    podsumowanie += ['', f'**Wynik: {"ALARM — problemy: " + str(len(problemy)) if problemy else "wszystko w porządku"}.**', '']
    tekst = '\n'.join(podsumowanie) + '\n'
    print(tekst)
    for p in problemy:
        print(f"::error title=Kontrola CMS::{p.replace('**', '')}")
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as f:
            f.write(tekst)

    if os.environ.get('BEZ_ZGLOSZEN') == '1':
        return 1 if problemy else 0

    # ---------- zgłoszenie „Alarm: Pages CMS” ----------
    lista = []
    if konfiguracje:
        lista += ['### Konfiguracje formularzy (`.pages.yml`)', ''] + [f'- {p}' for p in konfiguracje] + [
            '', '**Co zrobić:** popraw `.pages.yml` w podanym repozytorium i linii. Pages CMS 3.x przy jednym błędzie odrzuca '
            'cały plik: redaktorzy tego repozytorium widzą „Configuration: Invalid” i pusty panel. Błąd zgłoszony tylko przez „main” '
            'Pages CMS jeszcze nie przeszkadza w wersji online, ale może tam trafić z najbliższym wydaniem, więc warto poprawić '
            'plik zawczasu.', '']
    if linki:
        lista += ['### Linki do CMS', ''] + [f'- {p}' for p in linki] + [
            '', '**Co zrobić:** „Page not found” znaczy, że Pages CMS zmienił format adresów. Ustal nowe trasy w źródle '
            f'([{PCMS.split("github.com/")[1]}]({PCMS}), katalog `src/routes`) i popraw format w mapie '
            '(`dok/dla-redaktorow/mapa-cms.html`, potem PDF: `node skrypty/pdf-dla-redaktorow.mjs`) oraz w `formularzWCms()` '
            '(`src/lib/podglad.ts`; też `skrypty/bledy_budowy.py` i `skrypty/test-stanu-budowy.mjs`). „Could not start the app” '
            f'albo brak odpowiedzi to zwykle awaria po stronie Pages CMS. Jeśli trwa, sprawdź [zgłoszenia projektu]({PCMS}/issues).', '']
    if kontrola:
        lista += ['### Sama kontrola', ''] + [f'- {p}' for p in kontrola] + ['']

    etykieta('cms-alarm', 'b60205', 'Kontrola CMS: problem z Pages CMS (konfiguracje albo linki)')
    alarmy = [i for i in otwarte('cms-alarm') if i['title'] == TYTUL_ALARMU]
    if problemy:
        tresc = '\n'.join(lista) + f'\nPrzebieg: {PRZEBIEG}\n'
        if alarmy:
            komentarz(alarmy[0]['number'], f'Kolejny przebieg z problemami ({len(problemy)}).\n\n' + tresc)
            print(f"Alarm: komentarz w zgłoszeniu #{alarmy[0]['number']}")
        else:
            naglowek = ('**Kontrola CMS** (`.github/workflows/kontrola-cms.yml`) znalazła problemy, przez które redaktorzy mogą '
                        'nie móc edytować w Pages CMS. Zgłoszenie zamknie się samo, gdy kolejny przebieg nie znajdzie problemów.\n\n')
            url = gh('issue', 'create', '--repo', REPO, '--title', TYTUL_ALARMU, '--label', 'cms-alarm', '--body-file', '-',
                     wejscie=naglowek + tresc).strip()
            print(f'Alarm: nowe zgłoszenie {url}')
    else:
        for i in alarmy:
            komentarz(i['number'], f'Wszystko wróciło do normy: konfiguracje bez błędów, każdy link prowadzi do logowania. Przebieg: {PRZEBIEG}')
            gh('issue', 'close', str(i['number']), '--repo', REPO)
            print(f"Alarm: zgłoszenie #{i['number']} zamknięte")

    # ---------- zgłoszenie „Nowa wersja Pages CMS” ----------
    if tag:
        etykieta('cms-wersja', '1d76db', 'Kontrola CMS: nowe wydanie Pages CMS do przejrzenia')
        tytul = f'Nowa wersja Pages CMS {tag} — przejrzyj zmiany'
        for i in otwarte('cms-wersja'):
            if norm(tag) == norm(zapisana):
                komentarz(i['number'], f'`dok/pagescms-wersja.txt` ma już {zapisana}. Zamykam. Przebieg: {PRZEBIEG}')
                gh('issue', 'close', str(i['number']), '--repo', REPO)
            elif i['title'] != tytul:
                komentarz(i['number'], f'Jest już nowsze wydanie: {tag} (osobne zgłoszenie). Zamykam. Przebieg: {PRZEBIEG}')
                gh('issue', 'close', str(i['number']), '--repo', REPO)
        if norm(tag) != norm(zapisana) and not any(i['title'] == tytul for i in otwarte('cms-wersja')):
            tresc = (f'Pages CMS ma nowe wydanie: **[{tag}]({tag_url})**. W `dok/pagescms-wersja.txt` jest {zapisana}.\n\n'
                     f'Zmiany: {PCMS}/compare/{zapisana}...{tag}\n\n'
                     'To informacja, nie awaria: walidator i linki sprawdza co tydzień zgłoszenie „Alarm: Pages CMS”. '
                     'Przy przeglądzie warto zajrzeć do:\n'
                     '- tras (`src/routes`): czy adresy repozytorium, wpisu i formularza pliku są takie same jak w mapie CMS i `src/lib/podglad.ts`;\n'
                     '- schematu konfiguracji (`src/shared/configuration-*`): czy nie doszły nowe wymagania dla `.pages.yml`;\n'
                     '- opisu wydania: logowanie, zaproszenia redaktorów.\n\n'
                     f'Po przeglądzie wpisz `{norm(tag)}` w `dok/pagescms-wersja.txt` (commit człowieka albo Code; bot nie commituje). '
                     'Zgłoszenie zamknie się samo przy następnym przebiegu.\n\n'
                     f'Przebieg: {PRZEBIEG}\n')
            url = gh('issue', 'create', '--repo', REPO, '--title', tytul, '--label', 'cms-wersja', '--body-file', '-', wejscie=tresc).strip()
            print(f'Nowa wersja: zgłoszenie {url}')

    return 1 if problemy else 0


if __name__ == '__main__':
    sys.exit(main())

"""Zlecenie 70 (A2): wersja.txt i pliki.sha256 w katalogu głównym zbudowanej strony (budowa na serwer, .github/workflows/serwer.yml).

Użycie:  python3 skrypty/wersja_strony.py <dist> <katalog klonów treści> <numer wersji>
  np.    python3 skrypty/wersja_strony.py dist "$RUNNER_TEMP/tresci" "${GITHUB_RUN_NUMBER}.${GITHUB_RUN_ATTEMPT}"

wersja.txt (klucz: wartość, po jednym w linii):
  wersja         numer przebiegu workflowu, np. 412.1
  zbudowano      czas UTC, ISO 8601
  web-core       pełny SHA kodu (GITHUB_SHA albo git rev-parse HEAD)
  <repozytorium> pełny SHA main każdego repozytorium treści (z klonów; audyt 30.10: wersje treści przy każdej publikacji)
  pliki, bajty   liczba i suma rozmiarów plików strony bez wersja.txt i pliki.sha256
  skrot-tresci   skrót całej strony bez znaczników czasu budowy (niżej) — do pomijania wersji bez zmian (A3)

pliki.sha256: wynik w formacie sha256sum („<skrót>  ./<ścieżka>”) dla wszystkich plików strony poza tymi dwoma;
skrypt aktualizuj-strone.sh sprawdza nim paczkę (sha256sum -c) i robi nocne porównanie (--pelna).

Znaczniki czasu budowy (strona ich nie traci, są tylko pomijane w skrot-tresci): DTSTAMP w plikach .ics kalendarza
(src/pages/kalendarz/[plik].ics.ts) i „wygenerowano” w seminaria/powiadomienia.json. Bez tego każda budowa
miałaby inny skrót i serwer pobierałby całą paczkę po każdej przebudowie z harmonogramu.
"""
import hashlib
import os
import re
import subprocess
import sys
from datetime import datetime, timezone

POMIJANE = {'wersja.txt', 'pliki.sha256'}
DTSTAMP = re.compile(rb'^DTSTAMP:[^\r\n]*\r?\n', re.M)
WYGENEROWANO = re.compile(rb'"wygenerowano":\s*"[^"]*"')


def bez_czasu(rel, dane):
    if rel.endswith('.ics'):
        return DTSTAMP.sub(b'', dane)
    if rel == 'seminaria/powiadomienia.json':
        return WYGENEROWANO.sub(b'"wygenerowano":""', dane)
    return dane


def sha(kat):
    try:
        return subprocess.check_output(['git', '-C', kat, 'rev-parse', 'HEAD'], text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        return ''


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    dist, tresci, wersja = sys.argv[1:]
    pliki = []
    for dp, katalogi, nazwy in os.walk(dist):
        katalogi.sort()
        for n in nazwy:
            rel = os.path.relpath(os.path.join(dp, n), dist).replace(os.sep, '/')
            if rel in POMIJANE:
                continue
            if '\\' in rel or '\n' in rel:
                sys.exit(f'Nazwa pliku z „\\” albo znakiem nowej linii (sha256sum zapisałby ją inaczej): {rel!r}')
            pliki.append(rel)
    pliki.sort()
    linie, linie_bez_czasu, bajty = [], [], 0
    for rel in pliki:
        with open(os.path.join(dist, rel), 'rb') as f:
            dane = f.read()
        bajty += len(dane)
        linie.append(f'{hashlib.sha256(dane).hexdigest()}  ./{rel}\n')
        linie_bez_czasu.append(f'{hashlib.sha256(bez_czasu(rel, dane)).hexdigest()}  ./{rel}\n')
    with open(os.path.join(dist, 'pliki.sha256'), 'w', encoding='utf-8', newline='\n') as f:
        f.writelines(linie)
    skrot = hashlib.sha256(''.join(linie_bez_czasu).encode('utf-8')).hexdigest()

    web_core = os.environ.get('GITHUB_SHA') or sha('.')
    wiersze = [
        f'wersja: {wersja}',
        f'zbudowano: {datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}',
        f'web-core: {web_core}',
    ]
    for r in sorted(os.listdir(tresci)) if os.path.isdir(tresci) else []:
        s = sha(os.path.join(tresci, r))
        if s:
            wiersze.append(f'{r}: {s}')
    wiersze += [f'pliki: {len(pliki)}', f'bajty: {bajty}', f'skrot-tresci: {skrot}']
    with open(os.path.join(dist, 'wersja.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(wiersze) + '\n')
    print('\n'.join(wiersze))


if __name__ == '__main__':
    main()

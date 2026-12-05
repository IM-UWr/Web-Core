"""Zlecenie 70 (C): strażnik strony na serwerze UWr (.github/workflows/straznik-serwera.yml).

Użycie:  python3 skrypty/straznik_serwera.py <adres strony> <wersja.txt z gałęzi serwer albo -> <czas commita gałęzi ISO 8601>
Wynik: kod 0 = wszystko w porządku, 1 = awaria. Każdy problem jako „::error” po polsku, opis (Markdown) w pliku
z GITHUB_STEP_SUMMARY i w straznik-opis.md (treść zgłoszenia „Awaria: strona na serwerze”).

Sprawdza:
  - <adres>/wersja.txt wobec wersja.txt na gałęzi „serwer” (serwer w tyle: wersja inna i nie nowsza niż na gałęzi, a gałąź ma ponad 2 godziny;
    nowsza bywa na lustrze po budowie bez zmian strony — to tylko uwaga);
  - stronę główną: kod 200 i nagłówek charset=utf-8;
  - jeden plik .js z _astro (typ JavaScript) i jeden .woff2 (typ czcionki), oba wzięte ze strony głównej;
  - nieistniejący adres: 404 z naszą stroną 404.
Bez zewnętrznych bibliotek (urllib), przekierowania śledzone, limit czasu 30 s na żądanie.
"""
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

LIMIT = 30
UA = 'IM-UWr-straznik/1.0 (+https://github.com/IM-UWr/Web-Core)'
ZNACZNIK_404 = 'Page not found'


def pobierz(adres):
    """(kod HTTP albo None, nagłówki, treść bajty, opis błędu)."""
    zad = urllib.request.Request(adres, headers={'User-Agent': UA, 'Cache-Control': 'no-cache'})
    try:
        with urllib.request.urlopen(zad, timeout=LIMIT) as odp:
            return odp.status, odp.headers, odp.read(), ''
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read() or b'', ''
    except Exception as e:  # noqa: BLE001 — każdy błąd sieci to „strona nie odpowiada”
        return None, {}, b'', f'{type(e).__name__}: {e}'


def wartosci(tekst):
    return {k.strip(): v.strip() for k, v in re.findall(r'^([\w.-]+):[ \t]*(.*)$', tekst, re.M)}


def numer(wersja):
    """„412.1” (numer przebiegu.próba) → (412, 1); nieczytelna → (0,)."""
    try:
        return tuple(int(x) for x in wersja.split('.'))
    except ValueError:
        return (0,)


def czas(iso):
    try:
        return datetime.fromisoformat(iso.replace('Z', '+00:00'))
    except (ValueError, AttributeError):
        return None


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    adres, plik_galezi, czas_galezi = sys.argv[1].rstrip('/'), sys.argv[2], sys.argv[3]
    zrodlo = urllib.parse.urlsplit(adres)
    korzen = f'{zrodlo.scheme}://{zrodlo.netloc}'
    bledy, uwagi = [], []

    def blad(tytul, tresc):
        bledy.append((tytul, tresc))
        print(f'::error title={tytul}::{tresc}')

    galaz = wartosci(open(plik_galezi, encoding='utf-8').read()) if plik_galezi != '-' and os.path.exists(plik_galezi) else {}
    teraz = datetime.now(timezone.utc)

    # 1. strona główna
    kod, nagl, tresc, err = pobierz(adres + '/')
    if kod is None or kod >= 500 or (kod != 200 and kod != 404):
        blad('Strona nie odpowiada', f'{adres}/ — {err or f"HTTP {kod}"}. Serwer WWW nie działa albo nie ma połączenia; napisz do adminów.')
        return koniec(adres, bledy, uwagi)
    if kod != 200:
        blad('Strona nie odpowiada', f'{adres}/ zwraca HTTP {kod} zamiast strony głównej (katalog strony pusty albo zły?).')
    typ = nagl.get('Content-Type', '') if nagl else ''
    if kod == 200 and 'charset=utf-8' not in typ.lower().replace(' ', ''):
        blad('Konfiguracja serwera WWW: kodowanie', f'Strona główna ma nagłówek Content-Type „{typ}”, a powinna „text/html; charset=utf-8” '
             '(AddDefaultCharset UTF-8 w .htaccess wymaga AllowOverride FileInfo; INSTRUKCJA-dla-administratorow.md).')
    html = tresc.decode('utf-8', 'replace')

    # 2. wersja.txt
    kod_w, _, tresc_w, err_w = pobierz(adres + '/wersja.txt')
    serwer = wartosci(tresc_w.decode('utf-8', 'replace')) if kod_w == 200 else {}
    if kod_w is None:
        blad('Strona nie odpowiada', f'{adres}/wersja.txt — {err_w}.')
    elif kod_w != 200:
        blad('Brak wersja.txt', f'{adres}/wersja.txt zwraca HTTP {kod_w}. Skrypt aktualizacji nie wdrożył jeszcze strony albo katalog strony jest inny niż w aktualizuj-strone.conf.')
    elif not serwer.get('wersja') or not re.fullmatch(r'[0-9a-f]{40}', serwer.get('web-core', '')):
        blad('Nieczytelny wersja.txt', f'{adres}/wersja.txt nie ma linii „wersja:” i „web-core:” (plik uszkodzony albo nie z tej strony).')
    elif galaz.get('wersja'):
        if serwer['wersja'] != galaz['wersja']:
            t = czas(czas_galezi)
            wiek = (teraz - t).total_seconds() / 3600 if t else None
            opis = (f'na serwerze {serwer["wersja"]} (zbudowana {serwer.get("zbudowano", "?")}), '
                    f'na gałęzi serwer {galaz["wersja"]} (zbudowana {galaz.get("zbudowano", "?")}, commit {czas_galezi})')
            if numer(serwer['wersja']) > numer(galaz['wersja']):
                # Serwer UWr pobiera tylko z gałęzi, więc nowszej wersji mieć nie może. Ma ją lustro: buduje się przy każdym
                # przebiegu serwer.yml, a gałąź dostaje commit tylko przy zmianie strony.
                uwagi.append(f'Wersja nowsza niż na gałęzi serwer (tak jest na lustrze po budowie bez zmian strony): {opis}.')
            elif wiek is not None and wiek > 2:
                blad('Serwer w tyle', f'Wersja na serwerze inna niż na gałęzi serwer od ponad 2 godzin: {opis}. '
                     'Najpewniej nie działa harmonogram albo skrypt — napisz do adminów (log: KATALOG_ROBOCZY/aktualizuj-strone.log).')
            else:
                uwagi.append(f'Nowa wersja czeka na serwer (gałąź młodsza niż 2 godziny): {opis}.')
        else:
            uwagi.append(f'Wersja na serwerze taka jak na gałęzi serwer: {serwer["wersja"]} (zbudowana {serwer.get("zbudowano", "?")}).')

    # 3. plik .js z _astro i czcionka .woff2 (adresy ze strony głównej)
    def adres_pliku(sciezka):
        return sciezka if re.match(r'^https?://', sciezka) else (korzen + sciezka if sciezka.startswith('/') else adres + '/' + sciezka)

    js = re.search(r'(?:src|href)="([^"]*/_astro/[^"]+\.js)"', html)
    if kod == 200 and not js:
        blad('Konfiguracja serwera WWW: JavaScript', 'Na stronie głównej nie ma odwołania do pliku .js z _astro (niepełna strona?).')
    elif js:
        k, n, _, e = pobierz(adres_pliku(js.group(1)))
        t = (n.get('Content-Type', '') if n else '').lower()
        if k != 200 or 'javascript' not in t:
            blad('Konfiguracja serwera WWW: typ MIME', f'{js.group(1)}: HTTP {k or e}, Content-Type „{t}” — potrzebny text/javascript (AddType w .htaccess).')
    woff = re.search(r'href="([^"]+\.woff2)"', html)
    if kod == 200 and not woff:
        uwagi.append('Na stronie głównej nie ma odwołania do pliku .woff2 — czcionka nie sprawdzona.')
    elif woff:
        k, n, _, e = pobierz(adres_pliku(woff.group(1)))
        t = (n.get('Content-Type', '') if n else '').lower()
        if k != 200 or not re.search(r'font/woff2|application/(x-)?font-woff2', t):
            blad('Konfiguracja serwera WWW: typ MIME', f'{woff.group(1)}: HTTP {k or e}, Content-Type „{t}” — potrzebny font/woff2 (AddType w .htaccess).')

    # 4. strona 404
    k, _, t404, e = pobierz(adres + '/straznik-nie-ma-takiej-strony-' + teraz.strftime('%Y%m%d%H%M') + '/')
    if k != 404 or ZNACZNIK_404 not in t404.decode('utf-8', 'replace'):
        blad('Konfiguracja serwera WWW: strona 404', f'Nieistniejący adres: HTTP {k or e}' + ('' if k != 404 else ', ale bez naszej strony 404')
             + ' — potrzebne 404 z 404.html (ErrorDocument w .htaccess).')
    return koniec(adres, bledy, uwagi)


def koniec(adres, bledy, uwagi):
    linie = [f'### Strażnik: {adres}', '']
    if bledy:
        linie += [f'- **{t}:** {o}' for t, o in bledy]
    else:
        linie.append('Wszystko w porządku: strona odpowiada, wersja.txt czytelny i nie w tyle za gałęzią serwer, '
                     'kodowanie, typy MIME i strona 404 poprawne.')
    linie += [f'- {u}' for u in uwagi]
    tekst = '\n'.join(linie) + '\n'
    with open('straznik-opis.md', 'w', encoding='utf-8') as f:
        f.write(tekst)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as f:
            f.write(tekst)
    print(tekst)
    return 1 if bledy else 0


if __name__ == '__main__':
    sys.exit(main())

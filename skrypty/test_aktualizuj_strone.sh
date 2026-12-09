#!/usr/bin/env bash
# Zlecenie 70 (B7): test skryptu serwer/aktualizuj-strone.sh.
#
#   bash skrypty/test_aktualizuj_strone.sh                    scenariusze na katalogach tymczasowych i paczkach
#                                                             przygotowanych w teście (adresy file:// i lokalny HTTP)
#   bash skrypty/test_aktualizuj_strone.sh --prawdziwa-galaz  przebiegi na prawdziwej gałęzi serwer z GitHuba
#
# Linux: bash, curl, tar, gzip, rsync, flock, python3, ssh-keygen (Ubuntu w GitHub Actions ma wszystko).
# Uruchamia go .github/workflows/test-skryptu-serwera.yml. Kod 0 = wszystkie warunki spełnione; każdy niespełniony
# jako „::error” (adnotacja w GitHub Actions) z wyjściem skryptu i końcem jego logu.
# Test leży poza serwer/, bo adminom idą tylko skrypt i instrukcja.
# Funkcje warunków (nie, rowne, cisza…) wywołuje sprawdz przez "$@" — shellcheck widzi je jako nieosiągalne (SC2317,
# do wersji 0.10) albo niewywoływane (SC2329, od 0.11; na GitHubie jest 0.11).
# shellcheck disable=SC2317,SC2329
set -uo pipefail
export LC_ALL=C
umask 022

KOD=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
SKRYPT="$KOD/serwer/aktualizuj-strone.sh"
T=$(mktemp -d)
SERWER_PID=""
trap 'if [ -n "$SERWER_PID" ]; then kill "$SERWER_PID" 2>/dev/null; fi; rm -rf "$T"' EXIT

BLEDY=0 UDANE=0 SCENARIUSZ="" E="" WYNIK=0 SHA="" NR=0 BUDOWA=""

scenariusz() { SCENARIUSZ=$1; printf '\n=== %s\n' "$1"; }

sprawdz() { # sprawdz <opis> <polecenie...>: jeden warunek testu
  local opis=$1
  shift
  if "$@"; then
    echo "  ok: $opis"
    UDANE=$((UDANE + 1))
  else
    echo "  BŁĄD: $opis"
    echo "::error title=Test skryptu serwera — ${SCENARIUSZ}::$opis"
    BLEDY=$((BLEDY + 1))
    echo "  --- kod wyjścia: $WYNIK; stdout:"; sed 's/^/    /' "$E/stdout" 2>/dev/null
    echo "  --- stderr:"; sed 's/^/    /' "$E/stderr" 2>/dev/null
    echo "  --- koniec logu:"; tail -n 5 "$E/roboczy/aktualizuj-strone.log" 2>/dev/null | sed 's/^/    /'
  fi
}
nie() { ! "$@"; }
rowne() { [ "$1" = "$2" ]; }
cisza() { [ ! -s "$E/stdout" ] && [ ! -s "$E/stderr" ]; }
w_logu() { grep -qF -- "$1" "$E/roboczy/aktualizuj-strone.log"; }
ile_w_logu() { grep -cF -- "$1" "$E/roboczy/aktualizuj-strone.log"; }
na_stronie() { sed -n 's/^wersja: //p' "$E/strona/wersja.txt" 2>/dev/null; }
w_poprzedniej() { sed -n 's/^wersja: //p' "$E/roboczy/poprzednia/wersja.txt" 2>/dev/null; }
odcisk() { (cd "$1" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum | sha256sum | cut -c1-64); }
sumy_strony_ok() { (cd "$E/strona" && sha256sum -c --quiet --strict pliki.sha256 > /dev/null 2>&1); }
rozmiar_logu() { if [ -f "$E/roboczy/aktualizuj-strone.log" ]; then wc -c < "$E/roboczy/aktualizuj-strone.log"; else echo 0; fi; }
bez_pozostalosci() {
  [ ! -e "$E/roboczy/nowa" ] && [ ! -e "$E/roboczy/rozpakowanie" ] \
    && [ ! -e "$E/roboczy/paczka.tar.gz" ] && [ ! -e "$E/roboczy/paczka.tar.gz.czesc" ]
}

srodowisko() { # srodowisko <nazwa>: puste katalogi strony i paczek, aktualizuj-strone.conf z adresami file://
  E="$T/$1"
  mkdir -p "$E/strona" "$E/paczki"
  cat > "$E/conf" <<EOF
KATALOG_STRONY=$E/strona
KATALOG_ROBOCZY=$E/roboczy
ADRES_REFS=file://$E/paczki/info-refs
ADRES_API=file://$E/paczki/api-ref.json
ADRES_PACZKI=file://$E/paczki/{SHA}.tar.gz
LIMIT_CZASU_POBRANIA=60
EOF
}

uruchom() { # uruchom [opcja]: skrypt z ustawieniami środowiska; kod w WYNIK, wyjście w $E/stdout i $E/stderr
  AKTUALIZUJ_STRONE_CONF="$E/conf" bash "$SKRYPT" "$@" > "$E/stdout" 2> "$E/stderr"
  WYNIK=$?
}

przygotuj() { # przygotuj <nr> <plik _astro>: „zbudowana strona” w wersji nr w $BUDOWA (układ paczki z codeload)
  NR=$1
  SHA=$(printf 'wersja %s w %s' "$NR" "$E" | sha1sum | cut -c1-40)
  BUDOWA="$E/budowa/Web-Core-$SHA"
  rm -rf "$E/budowa"
  mkdir -p "$BUDOWA/en" "$BUDOWA/_astro" "$BUDOWA/pliki"
  echo "<!doctype html><title>Strona $NR</title>" > "$BUDOWA/index.html"
  echo "<!doctype html><title>Page not found</title>" > "$BUDOWA/404.html"
  echo "<!doctype html><title>Page $NR</title>" > "$BUDOWA/en/index.html"
  echo "console.log($NR)" > "$BUDOWA/_astro/$2"
  echo "Options -Indexes" > "$BUDOWA/.htaccess"
  echo "PDF $NR" > "$BUDOWA/pliki/dokument-$NR.pdf"
  chmod 600 "$BUDOWA/index.html"
  chmod 700 "$BUDOWA/en"
  sumy
}
sumy() { # wersja.txt i pliki.sha256 tak jak w budowie strony
  GITHUB_SHA=$(printf '%040d' "$NR") python3 "$KOD/skrypty/wersja_strony.py" "$BUDOWA" "$E/brak-tresci" "$NR" > /dev/null
}
spakuj() { # paczka $E/paczki/<SHA>.tar.gz; gałąź serwer wskazuje na nią
  tar -czf "$E/paczki/$SHA.tar.gz" -C "$E/budowa" "Web-Core-$SHA"
  galaz "$SHA"
}
galaz() { # galaz <sha>: odpowiedź info/refs jak z github.com (git smart HTTP, z bajtem NUL po HEAD)
  local main=0123456789abcdef0123456789abcdef01234567
  {
    printf '001e# service=git-upload-pack\n0000'
    printf '00f0%s HEAD\0multi_ack thin-pack side-band ofs-delta symref=HEAD:refs/heads/main agent=git/github\n' "$main"
    printf '003f%s refs/heads/main\n' "$main"
    printf '0041%s refs/heads/serwer\n' "$1"
    printf '0000'
  } > "$E/paczki/info-refs"
}
wersja() { przygotuj "$1" "$2"; spakuj; }

# ---------------------------------------------------------------------------------------------------------------
if [ "${1:-}" = --prawdziwa-galaz ]; then
  REPO=${GITHUB_REPOSITORY:-IM-UWr/Web-Core}
  E="$T/prawdziwa"
  mkdir -p "$E/strona"
  printf 'KATALOG_STRONY=%s\nKATALOG_ROBOCZY=%s\nREPOZYTORIUM=%s\n' "$E/strona" "$E/roboczy" "$REPO" > "$E/conf"

  scenariusz "Prawdziwa gałąź serwer ($REPO): --sprawdz"
  uruchom --sprawdz
  sed 's/^/    /' "$E/stdout"
  sprawdz 'kod 0' rowne "$WYNIK" 0

  scenariusz 'Prawdziwa gałąź serwer: pierwsze wdrożenie (pobranie paczki z codeload.github.com)'
  start=$(date +%s)
  uruchom
  sprawdz 'kod 0' rowne "$WYNIK" 0
  sprawdz 'cisza na stdout i stderr' cisza
  sprawdz 'index.html, 404.html, en/index.html, .htaccess, _astro/.htaccess' \
    test -f "$E/strona/index.html" -a -f "$E/strona/404.html" -a -f "$E/strona/en/index.html" \
         -a -f "$E/strona/.htaccess" -a -f "$E/strona/_astro/.htaccess"
  sprawdz 'pliki strony zgodne z pliki.sha256' sumy_strony_ok
  zdalny=$(git ls-remote "https://github.com/$REPO.git" refs/heads/serwer | cut -f1)
  sprawdz 'wdrożony SHA = gałąź serwer na GitHubie' rowne "$(cat "$E/roboczy/wdrozony-sha" 2>/dev/null)" "$zdalny"
  echo "  wersja $(na_stronie), plików $(sed -n 's/^pliki: //p' "$E/strona/wersja.txt"), $(du -sh "$E/strona" | cut -f1), czas $(( $(date +%s) - start )) s"
  echo "  log: $(tail -n 1 "$E/roboczy/aktualizuj-strone.log")"

  scenariusz 'Prawdziwa gałąź serwer: drugi przebieg bez pobierania i --pelna'
  uruchom
  sprawdz 'kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr"
  sprawdz 'bez ponownego wdrożenia' rowne "$(ile_w_logu 'wdrożono')" 1
  uruchom --pelna
  sprawdz '--pelna: kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr"
  sprawdz '--pelna: strona zgodna z pliki.sha256' w_logu 'pełne porównanie: strona zgodna'

  printf '\nWynik: spełnione %d, niespełnione %d.\n' "$UDANE" "$BLEDY"
  exit $(( BLEDY > 0 ))
fi

# ---------------------------------------------------------------------------------------------------------------
scenariusz '1. Pierwsze uruchomienie na pustym katalogu'
srodowisko s1
wersja 1 a1.js
SHA1=$SHA
uruchom
sprawdz 'kod 0' rowne "$WYNIK" 0
sprawdz 'cisza na stdout i stderr (cron nie wysyła maili)' cisza
sprawdz 'strona w wersji 1' rowne "$(na_stronie)" 1
sprawdz 'są index.html, 404.html, en/index.html, .htaccess, _astro, PDF' \
  test -f "$E/strona/index.html" -a -f "$E/strona/404.html" -a -f "$E/strona/en/index.html" \
       -a -f "$E/strona/.htaccess" -a -f "$E/strona/_astro/a1.js" -a -f "$E/strona/pliki/dokument-1.pdf"
sprawdz 'uprawnienia: pliki 644, katalogi 755 (w paczce 600 i 700)' \
  rowne "$(stat -c %a "$E/strona/index.html" "$E/strona/en" "$E/strona" | tr '\n' ' ')" '644 755 755 '
sprawdz 'SHA wdrożonej wersji zapisany' rowne "$(cat "$E/roboczy/wdrozony-sha")" "$SHA1"
sprawdz 'linia w logu: wersja, SHA, liczba plików, czas' \
  w_logu "wdrożono wersję 1 (serwer ${SHA1:0:12}, web-core 000000000000), plików 6, czas"
sprawdz 'bez plików tymczasowych w katalogu roboczym' bez_pozostalosci

scenariusz '2. Przebieg bez nowej wersji: bez pobierania'
mv "$E/paczki/$SHA1.tar.gz" "$E/schowana.tar.gz"  # gdyby skrypt pobierał, nie znalazłby paczki
przed=$(odcisk "$E/strona")
uruchom
sprawdz 'kod 0' rowne "$WYNIK" 0
sprawdz 'cisza' cisza
sprawdz 'strona bez zmian' rowne "$(odcisk "$E/strona")" "$przed"
sprawdz 'bez ponownego wdrożenia' rowne "$(ile_w_logu 'wdrożono')" 1
mv "$E/schowana.tar.gz" "$E/paczki/$SHA1.tar.gz"

scenariusz '3. Nowa wersja: podmiana, poprzednia/, _astro sprzed podmiany zostaje (jedno pokolenie)'
wersja 2 a2.js
uruchom
sprawdz 'kod 0' rowne "$WYNIK" 0
sprawdz 'cisza' cisza
sprawdz 'strona w wersji 2' rowne "$(na_stronie)" 2
sprawdz 'poprzednia/ = wersja 1' rowne "$(w_poprzedniej)" 1
sprawdz 'nowe _astro/a2.js i stare _astro/a1.js na stronie' test -f "$E/strona/_astro/a2.js" -a -f "$E/strona/_astro/a1.js"
sprawdz 'plik usunięty w nowej wersji zniknął (pliki/dokument-1.pdf)' nie test -e "$E/strona/pliki/dokument-1.pdf"
wersja 3 a3.js
SHA3=$SHA
uruchom
sprawdz 'kolejna wersja: kod 0, strona w wersji 3' test "$WYNIK" = 0 -a "$(na_stronie)" = 3
sprawdz '_astro sprzed dwóch wersji usunięte (a1.js), sprzed jednej zostaje (a2.js)' \
  test ! -e "$E/strona/_astro/a1.js" -a -f "$E/strona/_astro/a2.js"
sprawdz 'poprzednia/ = wersja 2' rowne "$(w_poprzedniej)" 2

scenariusz '4. Paczka uszkodzona: strona bez zmian, kod ≠ 0'
przed=$(odcisk "$E/strona")
uszkodzona() { # uszkodzona <opis> <fragment komunikatu>
  uruchom
  sprawdz "$1: kod ≠ 0" nie rowne "$WYNIK" 0
  sprawdz "$1: komunikat na stderr: $2" grep -qF -- "$2" "$E/stderr"
  sprawdz "$1: strona bez zmian" rowne "$(odcisk "$E/strona")" "$przed"
  sprawdz "$1: wdrożona wersja bez zmian" rowne "$(cat "$E/roboczy/wdrozony-sha")" "$SHA3"
  sprawdz "$1: bez pozostałości w katalogu roboczym" bez_pozostalosci
}
przygotuj 4 a4.js; rm "$BUDOWA/index.html"; sumy; spakuj
uszkodzona 'brak index.html' 'paczka niekompletna: brak index.html'
przygotuj 4 a4.js; echo zmiana >> "$BUDOWA/en/index.html"; spakuj
uszkodzona 'zła suma kontrolna' 'sumy kontrolne się nie zgadzają'
przygotuj 4 a4.js; echo nadmiarowy > "$BUDOWA/nadmiarowy.html"; spakuj
uszkodzona 'plik spoza pliki.sha256' 'liczba plików 7 nie zgadza się'
przygotuj 4 a4.js; spakuj
truncate -s "$(( $(stat -c %s "$E/paczki/$SHA.tar.gz") / 2 ))" "$E/paczki/$SHA.tar.gz"
uszkodzona 'przerwane pobieranie (urwana paczka)' 'paczka uszkodzona'
przygotuj 4 a4.js; rm -f "$E/paczki/$SHA.tar.gz"; galaz "$SHA"  # gałąź wskazuje wersję, której paczki nie ma
uszkodzona 'paczki nie da się pobrać' 'nie udało się pobrać paczki'

scenariusz '5. Dwa przebiegi naraz: drugi wychodzi przez blokadę'
wersja 4 a4.js
SHA4=$SHA
PORT=$((20000 + RANDOM % 20000))
# Lokalny serwer HTTP, który oddaje paczkę po 4 s: pierwszy przebieg trzyma blokadę w trakcie pobierania.
python3 - "$E/paczki" "$PORT" 4 > /dev/null 2>&1 <<'PY' &
import functools, http.server, sys, time
katalog, port, zwloka = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
class Wolny(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        time.sleep(zwloka)
        super().do_GET()
    def log_message(self, *args):
        pass
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Wolny, directory=katalog)).serve_forever()
PY
SERWER_PID=$!
for _ in $(seq 50); do curl -sI -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.1; done
cp "$E/conf" "$E/conf-plik"
echo "ADRES_PACZKI=http://127.0.0.1:$PORT/{SHA}.tar.gz" >> "$E/conf"
AKTUALIZUJ_STRONE_CONF="$E/conf" bash "$SKRYPT" > "$E/stdout-a" 2> "$E/stderr-a" &
PID_A=$!
sleep 1
uruchom
sprawdz 'drugi przebieg: kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr"
sprawdz 'drugi przebieg skończył się, gdy pierwszy jeszcze pobierał' kill -0 "$PID_A"
sprawdz 'drugi przebieg: linia w logu o blokadzie' w_logu 'poprzedni przebieg jeszcze trwa'
wait "$PID_A"
WYNIK=$?
sprawdz 'pierwszy przebieg (pobranie przez HTTP): kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout-a" -a ! -s "$E/stderr-a"
sprawdz 'pierwszy przebieg: strona w wersji 4' rowne "$(na_stronie)" 4
kill "$SERWER_PID" 2>/dev/null
SERWER_PID=""
mv "$E/conf-plik" "$E/conf"

scenariusz '6. --przywroc i blokada wersji, przed którą się cofnięto'
uruchom --przywroc
sprawdz 'kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr"
sprawdz 'strona w wersji 3' rowne "$(na_stronie)" 3
sprawdz 'wersja 4 zablokowana' rowne "$(cat "$E/roboczy/zablokowany-sha" 2>/dev/null)" "$SHA4"
sprawdz 'w logu: przywrócono' w_logu 'przywrócono poprzednią wersję 3'
uruchom
sprawdz 'zwykły przebieg nie wdraża ponownie wersji 4' test "$WYNIK" = 0 -a "$(na_stronie)" = 3
sprawdz 'w logu: wersja zablokowana' w_logu 'zablokowana po --przywroc — czekam na nowszą'
uruchom --odblokuj
sprawdz '--odblokuj: kod 0, blokada zdjęta' test "$WYNIK" = 0 -a ! -e "$E/roboczy/zablokowany-sha"
uruchom
sprawdz 'po --odblokuj zwykły przebieg wdraża wersję 4' rowne "$(na_stronie)" 4
uruchom --przywroc
sprawdz 'drugie --przywroc: strona w wersji 3' rowne "$(na_stronie)" 3
wersja 5 a5.js
SHA5=$SHA
uruchom
sprawdz 'nowsza wersja 5 wdrożona mimo blokady 4' test "$WYNIK" = 0 -a "$(na_stronie)" = 5
sprawdz 'blokada zdjęta sama' test ! -e "$E/roboczy/zablokowany-sha"
sprawdz 'w logu: blokada zdjęta' w_logu 'nowsza wersja niż zablokowana — blokada zdjęta'

scenariusz '7. --pelna po ręcznym uszkodzeniu (usunięty, zmieniony i dodatkowy plik)'
rm "$E/strona/en/index.html"
echo zmiana >> "$E/strona/index.html"
echo obcy > "$E/strona/dodatkowy.html"
uruchom --pelna
sprawdz 'kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr"
sprawdz 'pliki strony znów zgodne z pliki.sha256 (usunięty wrócił, zmieniony naprawiony)' sumy_strony_ok
sprawdz 'dodatkowy plik usunięty' nie test -e "$E/strona/dodatkowy.html"
sprawdz '_astro poprzedniej wersji zostaje (a3.js)' test -f "$E/strona/_astro/a3.js"
sprawdz 'poprzednia/ nadal = wersja 3 (nie nadpisana uszkodzoną stroną)' rowne "$(w_poprzedniej)" 3
sprawdz 'wdrożona wersja nadal 5' rowne "$(cat "$E/roboczy/wdrozony-sha")" "$SHA5"
sprawdz 'w logu: co było nie tak' w_logu 'pełne porównanie: niezgodności'
niezgodnosci=$(grep -F 'pełne porównanie: niezgodności' "$E/roboczy/aktualizuj-strone.log")
sprawdz 'w logu: dodatkowy, usunięty i zmieniony plik' \
  test "$(printf '%s\n' "$niezgodnosci" | grep -oF -e 'nadmiarowy plik: ./dodatkowy.html' -e './en/index.html: FAILED' \
    -e './index.html: FAILED' | sort -u | wc -l)" = 3
mv "$E/paczki/$SHA5.tar.gz" "$E/schowana.tar.gz"
wdrozenia=$(ile_w_logu 'wdrożono')
uruchom --pelna
sprawdz '--pelna na zgodnej stronie: kod 0, cisza, bez pobierania' \
  test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr" -a "$(ile_w_logu 'wdrożono')" = "$wdrozenia"
sprawdz 'w logu: strona zgodna' w_logu 'pełne porównanie: strona zgodna z pliki.sha256'
mv "$E/schowana.tar.gz" "$E/paczki/$SHA5.tar.gz"

scenariusz '8. Obcy niepusty katalog strony: odmowa, potem --pierwsze-uruchomienie'
srodowisko s8
wersja 1 a1.js
echo stara > "$E/strona/stara-strona.html"
mkdir -p "$E/strona/stary-katalog"
echo stary > "$E/strona/stary-katalog/plik.txt"
przed=$(odcisk "$E/strona")
uruchom
sprawdz 'kod ≠ 0' nie rowne "$WYNIK" 0
sprawdz 'komunikat: co tam leży i podpowiedź --pierwsze-uruchomienie' \
  test "$(grep -c -e 'stara-strona.html' -e '--pierwsze-uruchomienie' "$E/stderr")" -ge 2
sprawdz 'katalog strony bez zmian' rowne "$(odcisk "$E/strona")" "$przed"
uruchom --przywroc
sprawdz '--przywroc bez poprzedniej wersji: kod ≠ 0, strona bez zmian' \
  test "$WYNIK" != 0 -a "$(odcisk "$E/strona")" = "$przed"
uruchom --pierwsze-uruchomienie
sprawdz '--pierwsze-uruchomienie: kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr"
sprawdz 'strona w wersji 1' rowne "$(na_stronie)" 1
sprawdz 'dotychczasowa zawartość przeniesiona do KATALOG_ROBOCZY, nie skasowana' \
  test -f "$E/roboczy/przed-pierwszym-uruchomieniem/stara-strona.html" \
    -a -f "$E/roboczy/przed-pierwszym-uruchomieniem/stary-katalog/plik.txt"
sprawdz 'na stronie nie ma starych plików' test ! -e "$E/strona/stara-strona.html" -a ! -e "$E/strona/stary-katalog"
uruchom
sprawdz 'następny zwykły przebieg: kod 0 i cisza' test "$WYNIK" = 0 -a ! -s "$E/stdout" -a ! -s "$E/stderr"

scenariusz '9. --sprawdz, zapasowe api.github.com, GitHub niedostępny, obrót logu, złe ustawienia'
przed=$(odcisk "$E/strona")
uruchom --sprawdz
sprawdz '--sprawdz: kod 0' rowne "$WYNIK" 0
sprawdz '--sprawdz: wersja wdrożona i na GitHubie' \
  test "$(grep -c -e '^Wersja wdrożona: 1,' -e 'ta sama co wdrożona' "$E/stdout")" = 2
sprawdz '--sprawdz: strona bez zmian' rowne "$(odcisk "$E/strona")" "$przed"
wersja 2 a2.js
rm "$E/paczki/info-refs"
printf '{\n  "ref": "refs/heads/serwer",\n  "object": {\n    "sha": "%s",\n    "type": "commit"\n  }\n}\n' "$SHA" > "$E/paczki/api-ref.json"
uruchom
sprawdz 'bez info/refs: SHA z api.github.com, wersja 2 wdrożona' test "$WYNIK" = 0 -a "$(na_stronie)" = 2
sprawdz 'w logu: SHA z api.github.com' w_logu 'SHA z api.github.com'
rm "$E/paczki/api-ref.json"
przed=$(odcisk "$E/strona")
uruchom
sprawdz 'GitHub niedostępny: kod ≠ 0, komunikat, strona bez zmian' \
  test "$WYNIK" != 0 -a "$(odcisk "$E/strona")" = "$przed" -a "$(grep -c 'nie udało się odczytać wersji gałęzi' "$E/stderr")" = 1
galaz "$SHA"
head -c 1100000 /dev/zero | tr '\0' x >> "$E/roboczy/aktualizuj-strone.log"
uruchom
sprawdz 'log ponad 1 MB obrócony na .1' \
  test -f "$E/roboczy/aktualizuj-strone.log.1" -a "$(rozmiar_logu)" -lt 10000
cp "$E/conf" "$E/conf-dobry"
echo "KATALOG_STRONY=$E/nie-ma-takiego" >> "$E/conf"
uruchom
sprawdz 'brak katalogu strony: kod 2 i komunikat' test "$WYNIK" = 2 -a "$(grep -c 'brak katalogu strony' "$E/stderr")" = 1
cp "$E/conf-dobry" "$E/conf"
echo "KATALOG_ROBOCZY=$E/strona/roboczy" >> "$E/conf"
uruchom
sprawdz 'KATALOG_ROBOCZY w katalogu strony: kod 2, komunikat, nic nie utworzone' \
  test "$WYNIK" = 2 -a "$(grep -c 'nie może leżeć w KATALOG_STRONY' "$E/stderr")" = 1 -a ! -e "$E/strona/roboczy"
cp "$E/conf-dobry" "$E/conf"
uruchom --nieznana
sprawdz 'nieznana opcja: kod 2' rowne "$WYNIK" 2

# ---------------------------------------------------------------------------------------------------------------
# Audyt 7.12.2026: kontrola zawartości paczki (A1), próg spadku liczby plików (A4) i podpis paczki (A2).
scenariusz '10. Pliki wykonywane przez serwer, pliki ukryte i dowiązania w paczce: odmowa'
srodowisko zawartosc
wersja 1 a1.js
uruchom
for zly in php htaccess userini dowiazanie; do
  przed=$(odcisk "$E/strona")
  przygotuj 2 a2.js
  case $zly in
    php) echo '<?php echo 1; ?>' > "$BUDOWA/pliki/x.php" ;;
    htaccess) printf 'SetHandler cgi-script\n' > "$BUDOWA/pliki/.htaccess" ;;
    userini) echo 'auto_prepend_file=x' > "$BUDOWA/pliki/.user.ini" ;;
    dowiazanie) ln -s ../index.html "$BUDOWA/pliki/skrot.html" ;;
  esac
  sumy; spakuj
  uruchom
  sprawdz "paczka z $zly: kod ≠ 0, strona bez zmian" \
    test "$WYNIK" != 0 -a "$(odcisk "$E/strona")" = "$przed" -a ! -e "$E/strona/pliki/x.php" -a ! -e "$E/strona/pliki/.htaccess"
  sprawdz "paczka z $zly: bez resztek w katalogu roboczym" bez_pozostalosci
done

scenariusz '11. Spadek liczby plików ponad próg: odmowa, --wymus wdraża'
srodowisko spadek
przygotuj 1 a1.js
for i in $(seq 1 20); do echo "PDF $i" > "$BUDOWA/pliki/dodatkowy-$i.pdf"; done
sumy; spakuj
uruchom
sprawdz 'wersja z 26 plikami wdrożona' rowne "$(na_stronie)" 1
wersja 2 a2.js
uruchom
sprawdz 'wersja z 6 plikami (spadek > 20 %): kod ≠ 0, komunikat z --wymus, strona bez zmian' \
  test "$WYNIK" != 0 -a "$(na_stronie)" = 1 -a "$(grep -c -e 'spadek ponad 20' "$E/stderr")" = 1
uruchom --wymus
sprawdz '--wymus wdraża wersję mimo spadku' test "$WYNIK" = 0 -a "$(na_stronie)" = 2

scenariusz '12. Podpis paczki (KLUCZ_PODPISU)'
srodowisko podpis
ssh-keygen -q -t ed25519 -N '' -C publikacja -f "$E/klucz"
ssh-keygen -q -t ed25519 -N '' -C obcy -f "$E/obcy"
echo "KLUCZ_PODPISU=\"$(cat "$E/klucz.pub")\"" >> "$E/conf"
podpisz() { # podpisz <klucz>: linia „podpis:” w wersja.txt nad wersja.txt i pliki.sha256, jak w serwer.yml
  cat "$BUDOWA/wersja.txt" "$BUDOWA/pliki.sha256" | ssh-keygen -q -Y sign -f "$1" -n im-uwr-strona > "$E/podpis.sig"
  printf 'podpis: %s\n' "$(base64 -w0 "$E/podpis.sig")" >> "$BUDOWA/wersja.txt"
}
wersja 1 a1.js
uruchom
sprawdz 'paczka bez podpisu: odmowa, katalog strony pusty' \
  test "$WYNIK" != 0 -a ! -e "$E/strona/index.html" -a "$(grep -c 'bez podpisu' "$E/stderr")" = 1
przygotuj 1 a1.js; podpisz "$E/klucz"; spakuj
uruchom
sprawdz 'paczka z dobrym podpisem: wdrożona' test "$WYNIK" = 0 -a "$(na_stronie)" = 1
uruchom --pelna
sprawdz '--pelna po wdrożeniu podpisanej wersji: bez uwag' test "$WYNIK" = 0
sprawdz '--pelna: cisza' cisza
przygotuj 2 a2.js; podpisz "$E/obcy"; spakuj
uruchom
sprawdz 'paczka podpisana obcym kluczem: odmowa, strona bez zmian' \
  test "$WYNIK" != 0 -a "$(na_stronie)" = 1 -a "$(grep -c 'podpis paczki nieprawidłowy' "$E/stderr")" = 1
przygotuj 3 a3.js; podpisz "$E/klucz"; echo 'zmiana: po podpisie' >> "$BUDOWA/wersja.txt"; spakuj
uruchom
sprawdz 'wersja.txt zmieniony po podpisie: odmowa, strona bez zmian' test "$WYNIK" != 0 -a "$(na_stronie)" = 1
uruchom --sprawdz
sprawdz '--sprawdz pokazuje, że podpis jest wymagany' test "$(grep -c '^Podpis paczki: wymagany' "$E/stdout")" = 1
przygotuj 4 a4.js; podpisz "$E/klucz"; sed -i 's/^\(podpis: .\{20\}\)./\1A/' "$BUDOWA/wersja.txt"; spakuj
uruchom
sprawdz 'uszkodzona linia podpisu: odmowa, strona bez zmian' test "$WYNIK" != 0 -a "$(na_stronie)" = 1

scenariusz '13. Podpisana paczka bez KLUCZ_PODPISU: wdrażana jak dotąd (linia podpisu nie przeszkadza)'
srodowisko podpis-bez-klucza
ssh-keygen -q -t ed25519 -N '' -C publikacja -f "$E/klucz"
przygotuj 1 a1.js; podpisz "$E/klucz"; spakuj
uruchom
sprawdz 'wdrożona, liczba plików zgodna' test "$WYNIK" = 0 -a "$(na_stronie)" = 1
uruchom --pelna
sprawdz '--pelna bez uwag' test "$WYNIK" = 0

printf '\nWynik: spełnione %d, niespełnione %d.\n' "$UDANE" "$BLEDY"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  echo "### Test skryptu serwera: spełnione $UDANE, niespełnione $BLEDY" >> "$GITHUB_STEP_SUMMARY"
fi
exit $(( BLEDY > 0 ))

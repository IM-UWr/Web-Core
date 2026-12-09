#!/usr/bin/env bash
# Aktualizacja strony Instytutu Matematycznego UWr na serwerze uczelni.
#
# Gotowa strona leży na gałęzi „serwer” publicznego repozytorium IM-UWr/Web-Core (buduje ją GitHub Actions).
# Skrypt sprawdza, czy na tej gałęzi jest nowa wersja, a jeśli jest: pobiera całą paczkę .tar.gz (curl, bez gita),
# sprawdza jej kompletność (pliki.sha256, liczba plików z wersja.txt), podpis (gdy ustawiony KLUCZ_PODPISU) i to, że nie ma
# w niej plików wykonywanych przez serwer (.php, .cgi, .htaccess w podkatalogach, dowiązania), i dopiero wtedy podmienia pliki
# strony. Poprzednią wersję zostawia obok (KATALOG_ROBOCZY/poprzednia), więc można ją przywrócić (--przywroc).
# Skrypt nie potrzebuje haseł: repozytorium jest publiczne. Klucz podpisu to klucz PUBLICZNY (nie jest tajny).
#
# Użycie (instrukcja: INSTRUKCJA-dla-administratorow.md):
#   aktualizuj-strone.sh                          zwykły przebieg (cron co 10 minut)
#   aktualizuj-strone.sh --pelna                  pełne porównanie plików strony z listą sum (cron raz na dobę, 4:00)
#   aktualizuj-strone.sh --sprawdz                sama diagnostyka, bez zmian
#   aktualizuj-strone.sh --przywroc               przywrócenie poprzedniej wersji
#   aktualizuj-strone.sh --odblokuj               zdjęcie blokady po --przywroc (następny przebieg wdroży najnowszą)
#   aktualizuj-strone.sh --wymus                  wdrożenie mimo dużego spadku liczby plików (PROG_SPADKU_PLIKOW)
#   aktualizuj-strone.sh --pierwsze-uruchomienie  pierwsze wdrożenie do katalogu, w którym już coś leży
#                                                 (dotychczasowa zawartość trafia do KATALOG_ROBOCZY, nie jest kasowana)
#
# Przy powodzeniu skrypt nic nie wypisuje (cron nie wysyła maili). Błędy idą na stderr i do logu, kod wyjścia ≠ 0.
# Log: KATALOG_ROBOCZY/aktualizuj-strone.log (najwyżej ok. 1 MB, potem obrót na .1).

set -uo pipefail
umask 022
export LC_ALL=C

# ---- Ustawienia domyślne. Nie zmieniaj ich tutaj: wpisz własne w aktualizuj-strone.conf obok skryptu. ----
KATALOG_STRONY=/var/www/html            # katalog, z którego serwer WWW podaje stronę
KATALOG_ROBOCZY=/var/lib/aktualizuj-strone  # poza katalogiem strony: poprzednia wersja, paczka, log, blokada
REPOZYTORIUM=IM-UWr/Web-Core
GALAZ=serwer
HTTPS_PROXY=${HTTPS_PROXY:-}            # opcjonalnie, np. http://proxy.uni.wroc.pl:8080
# Adresy (do testów można je podmienić, także na file://). {SHA} zastępuje się numerem wersji.
ADRES_REFS=""                           # puste = https://github.com/<REPOZYTORIUM>.git/info/refs?service=git-upload-pack
ADRES_API=""                            # puste = https://api.github.com/repos/<REPOZYTORIUM>/git/ref/heads/<GALAZ>
ADRES_PACZKI=""                         # puste = https://codeload.github.com/<REPOZYTORIUM>/tar.gz/{SHA}
LIMIT_CZASU_POBRANIA=1800               # sekundy na pobranie paczki
# Podpis paczki (INSTRUKCJA, „Podpis paczki”): publiczny klucz SSH, którym GitHub podpisuje paczkę, np.
# KLUCZ_PODPISU="ssh-ed25519 AAAAC3Nza… publikacja". Puste = bez sprawdzania podpisu. Wymaga OpenSSH ≥ 8.1 (ssh-keygen -Y).
KLUCZ_PODPISU=""
# Nowa wersja z liczbą plików mniejszą o więcej niż tyle procent od wdrożonej nie jest wdrażana bez --wymus.
PROG_SPADKU_PLIKOW=20
# ---------------------------------------------------------------------------------------------------------------

KATALOG_SKRYPTU=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PLIK_KONFIGURACJI=${AKTUALIZUJ_STRONE_CONF:-$KATALOG_SKRYPTU/aktualizuj-strone.conf}
if [ -f "$PLIK_KONFIGURACJI" ]; then
  # shellcheck source=/dev/null
  . "$PLIK_KONFIGURACJI"
fi
[ -n "$ADRES_REFS" ] || ADRES_REFS="https://github.com/$REPOZYTORIUM.git/info/refs?service=git-upload-pack"
[ -n "$ADRES_API" ] || ADRES_API="https://api.github.com/repos/$REPOZYTORIUM/git/ref/heads/$GALAZ"
[ -n "$ADRES_PACZKI" ] || ADRES_PACZKI="https://codeload.github.com/$REPOZYTORIUM/tar.gz/{SHA}"
if [ -n "$HTTPS_PROXY" ]; then export HTTPS_PROXY https_proxy="$HTTPS_PROXY"; fi

TRYB=zwykly
case "${1:-}" in
  "") ;;
  --pelna) TRYB=pelna ;;
  --sprawdz) TRYB=sprawdz ;;
  --przywroc) TRYB=przywroc ;;
  --odblokuj) TRYB=odblokuj ;;
  --pierwsze-uruchomienie) TRYB=pierwsze ;;
  --wymus) TRYB=wymus ;;
  -h|--help|--pomoc) sed -n '2,22p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
  *) echo "aktualizuj-strone: nieznana opcja: $1 (--pomoc wypisze opcje)" >&2; exit 2 ;;
esac

LOG="$KATALOG_ROBOCZY/aktualizuj-strone.log"
START=$(date +%s)
LOG_GOTOWY=0

loguj() { # linia do logu (bez wypisywania)
  [ "$LOG_GOTOWY" = 1 ] || return 0
  printf '%s [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$TRYB" "$*" >> "$LOG"
}
blad() { # komunikat na stderr i do logu
  echo "aktualizuj-strone: $*" >&2
  loguj "BŁĄD: $*"
}
koniec_bledem() { blad "$*"; exit 1; }
info() { # tryb --sprawdz wypisuje na ekran; pozostałe tylko do logu
  if [ "$TRYB" = sprawdz ]; then echo "$*"; fi
  loguj "$*"
}

# ---- Kontrola na starcie ----

sprawdz_narzedzia() {
  local brak=() n
  for n in bash curl tar gzip sha256sum flock rsync mktemp realpath find sort awk sed; do
    command -v "$n" >/dev/null 2>&1 || brak+=("$n")
  done
  if [ -n "$KLUCZ_PODPISU" ]; then
    command -v ssh-keygen >/dev/null 2>&1 || brak+=(ssh-keygen)
    command -v base64 >/dev/null 2>&1 || brak+=(base64)
  fi
  if [ "${#brak[@]}" -gt 0 ]; then
    for n in "${brak[@]}"; do
      case "$n" in
        flock) echo "aktualizuj-strone: brak flock — zainstaluj pakiet util-linux" >&2 ;;
        sha256sum|mktemp|realpath|sort|base64) echo "aktualizuj-strone: brak $n — zainstaluj pakiet coreutils" >&2 ;;
        find) echo "aktualizuj-strone: brak find — zainstaluj pakiet findutils" >&2 ;;
        awk) echo "aktualizuj-strone: brak awk — zainstaluj pakiet gawk albo mawk" >&2 ;;
        ssh-keygen) echo "aktualizuj-strone: brak ssh-keygen (potrzebny do sprawdzania podpisu, KLUCZ_PODPISU) — zainstaluj pakiet openssh-client" >&2 ;;
        *) echo "aktualizuj-strone: brak $n — zainstaluj pakiet $n" >&2 ;;
      esac
    done
    echo "aktualizuj-strone: niczego nie zmieniono." >&2
    return 1
  fi
}

sprawdz_katalogi() {
  local ks rs
  if [ -z "$KATALOG_STRONY" ] || [ -z "$KATALOG_ROBOCZY" ]; then
    echo "aktualizuj-strone: ustaw KATALOG_STRONY i KATALOG_ROBOCZY w $PLIK_KONFIGURACJI" >&2; return 1
  fi
  # Położenie katalogów sprawdzane przed utworzeniem KATALOG_ROBOCZY (realpath -m: ścieżka nie musi istnieć).
  ks=$(realpath -m -- "$KATALOG_STRONY"); rs=$(realpath -m -- "$KATALOG_ROBOCZY")
  if [ "$ks" = / ] || [ "$rs" = / ]; then
    echo "aktualizuj-strone: KATALOG_STRONY ani KATALOG_ROBOCZY nie może być katalogiem głównym /" >&2; return 1
  fi
  case "$rs/" in "$ks"/*) echo "aktualizuj-strone: KATALOG_ROBOCZY ($rs) nie może leżeć w KATALOG_STRONY ($ks) — byłby widoczny w internecie" >&2; return 1 ;; esac
  case "$ks/" in "$rs"/*) echo "aktualizuj-strone: KATALOG_STRONY ($ks) nie może leżeć w KATALOG_ROBOCZY ($rs)" >&2; return 1 ;; esac
  if [ ! -d "$KATALOG_STRONY" ]; then
    echo "aktualizuj-strone: brak katalogu strony $KATALOG_STRONY — utwórz go albo popraw KATALOG_STRONY w $PLIK_KONFIGURACJI" >&2; return 1
  fi
  if [ ! -w "$KATALOG_STRONY" ]; then
    echo "aktualizuj-strone: brak prawa zapisu do $KATALOG_STRONY — uruchamiaj skrypt jako właściciel tego katalogu" >&2; return 1
  fi
  if [ ! -d "$KATALOG_ROBOCZY" ] && ! mkdir -p "$KATALOG_ROBOCZY" 2>/dev/null; then
    echo "aktualizuj-strone: nie można utworzyć katalogu roboczego $KATALOG_ROBOCZY — utwórz go z prawem zapisu dla użytkownika skryptu" >&2; return 1
  fi
  if [ ! -w "$KATALOG_ROBOCZY" ]; then
    echo "aktualizuj-strone: brak prawa zapisu do $KATALOG_ROBOCZY — nadaj je użytkownikowi skryptu" >&2; return 1
  fi
  KATALOG_STRONY=$ks; KATALOG_ROBOCZY=$rs; LOG="$KATALOG_ROBOCZY/aktualizuj-strone.log"
}

host_z_adresu() { local a=${1#*://}; echo "${a%%/*}"; }

sprawdz_siec() { # połączenie HTTPS z hostami, z których skrypt pobiera (adresy file:// pomija)
  local adres host bledy=0
  for adres in "$ADRES_REFS" "$ADRES_PACZKI"; do
    case "$adres" in https://*|http://*) ;; *) continue ;; esac
    host=$(host_z_adresu "$adres")
    if ! curl -sS -o /dev/null --connect-timeout 15 --max-time 30 -I "${adres%%://*}://$host/" 2>/dev/null; then
      echo "aktualizuj-strone: brak połączenia HTTPS z $host — serwer musi mieć wyjście HTTPS (port 443) do github.com i codeload.github.com (przez proxy: HTTPS_PROXY w $PLIK_KONFIGURACJI)" >&2
      bledy=1
    fi
  done
  return "$bledy"
}

rotuj_log() {
  if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 1048576 ]; then mv -f "$LOG" "$LOG.1"; fi
}

# ---- Wersja na GitHubie ----

sha_galezi() { # SHA gałęzi: najpierw info/refs (bez limitów API), zapasowo api.github.com
  local sha
  sha=$(curl -sSf --connect-timeout 20 --max-time 60 --retry 2 --retry-delay 5 "$ADRES_REFS" 2>/dev/null \
        | tr -d '\000' | grep -ao "[0-9a-f]\{40\} refs/heads/$GALAZ\$" | head -n 1 | cut -c1-40) || true
  if [ -z "$sha" ]; then
    sha=$(curl -sSf --connect-timeout 20 --max-time 60 --retry 2 --retry-delay 5 \
            -H 'Accept: application/vnd.github+json' "$ADRES_API" 2>/dev/null \
          | tr -d '\n ' | grep -o '"sha":"[0-9a-f]\{40\}"' | head -n 1 | cut -d'"' -f4) || true
    [ -z "$sha" ] || loguj "uwaga: info/refs nie odpowiedziało, SHA z api.github.com"
  fi
  [ -n "$sha" ] || return 1
  echo "$sha"
}

wartosc() { # wartosc <plik wersja.txt> <klucz>
  sed -n "s/^$2: *//p" "$1" 2>/dev/null | head -n 1 | tr -d '\r'
}

wersja_z_systemu() { # czy katalog ma wersja.txt wygenerowany przez budowę strony
  [ -f "$1/wersja.txt" ] && grep -q '^web-core: [0-9a-f]\{40\}' "$1/wersja.txt" && grep -q '^pliki: [0-9]' "$1/wersja.txt"
}

lista_plikow() { # lista plików strony (ścieżki ./…, bez wersja.txt i pliki.sha256), posortowana
  (cd "$1" && find . -type f ! -path ./wersja.txt ! -path ./pliki.sha256 | sort)
}

sprawdz_podpis() { # sprawdz_podpis <katalog>: linia „podpis:” w wersja.txt (gdy KLUCZ_PODPISU ustawiony)
  # Podpis (ssh-keygen -Y sign, base64 w jednej linii) obejmuje wersja.txt bez tej linii i pliki.sha256. Jest w wersja.txt,
  # a nie w osobnym pliku, żeby starsza wersja skryptu (bez sprawdzania podpisu) dalej przyjmowała podpisane paczki.
  local k=$1 zaufani podpis
  [ -n "$KLUCZ_PODPISU" ] || return 0
  podpis=$(wartosc "$k/wersja.txt" podpis)
  if [ -z "$podpis" ]; then
    blad "paczka bez podpisu (brak linii podpis: w wersja.txt), a KLUCZ_PODPISU jest ustawiony — strona bez zmian"; return 1
  fi
  if ! printf '%s' "$podpis" | base64 -d > "$KATALOG_ROBOCZY/podpis.sig" 2>/dev/null; then
    blad "podpis paczki nieczytelny (base64) — strona bez zmian"; return 1
  fi
  zaufani="$KATALOG_ROBOCZY/zaufani-podpisujacy"
  printf 'publikacja namespaces="im-uwr-strona" %s\n' "$KLUCZ_PODPISU" > "$zaufani"
  if ! { sed '/^podpis: /d' "$k/wersja.txt"; cat "$k/pliki.sha256"; } \
       | ssh-keygen -Y verify -f "$zaufani" -I publikacja -n im-uwr-strona -s "$KATALOG_ROBOCZY/podpis.sig" > "$KATALOG_ROBOCZY/podpis.err" 2>&1; then
    blad "podpis paczki nieprawidłowy ($(head -c 200 "$KATALOG_ROBOCZY/podpis.err" | tr '\n' ' ')) — strona bez zmian. Paczka nie pochodzi z publikacji Web-Core albo klucz się zmienił (OpenSSH ≥ 8.1 wymagany)"
    return 1
  fi
  rm -f "$KATALOG_ROBOCZY/podpis.err" "$KATALOG_ROBOCZY/podpis.sig"
}

sprawdz_zawartosc() { # sprawdz_zawartosc <katalog>: tylko zwykłe pliki i katalogi, bez plików wykonywanych przez serwer
  local k=$1 zle
  zle=$(find "$k" ! -type f ! -type d | head -n 5)
  if [ -n "$zle" ]; then
    blad "paczka zawiera dowiązania albo pliki specjalne: $(printf '%s' "$zle" | sed "s#^$k#.#" | tr '\n' ' ') — strona bez zmian"; return 1
  fi
  zle=$(find "$k" -name '.*' ! -path "$k/.htaccess" ! -path "$k/_astro/.htaccess" | head -n 5)
  if [ -n "$zle" ]; then
    blad "paczka zawiera pliki ukryte (np. .htaccess w podkatalogu): $(printf '%s' "$zle" | sed "s#^$k#.#" | tr '\n' ' ') — strona bez zmian"; return 1
  fi
  zle=$(find "$k" -type f \( -iname '*.php' -o -iname '*.php[0-9]' -o -iname '*.phtml' -o -iname '*.phar' -o -iname '*.pht' \
        -o -iname '*.cgi' -o -iname '*.pl' -o -iname '*.py' -o -iname '*.sh' -o -iname '*.shtml' -o -iname '*.asp' -o -iname '*.aspx' \
        -o -iname '*.jsp' \) | head -n 5)
  if [ -n "$zle" ]; then
    blad "paczka zawiera pliki wykonywane przez serwer: $(printf '%s' "$zle" | sed "s#^$k#.#" | tr '\n' ' ') — strona bez zmian"; return 1
  fi
}

# ---- Pobranie i kontrola paczki ----

pobierz_i_sprawdz() { # pobierz_i_sprawdz <sha> → rozpakowana wersja w $NOWA
  local sha=$1 adres paczka tmp liczba oczekiwana
  adres=${ADRES_PACZKI//\{SHA\}/$sha}
  paczka="$KATALOG_ROBOCZY/paczka.tar.gz"
  NOWA="$KATALOG_ROBOCZY/nowa"
  rm -rf "$NOWA" "$KATALOG_ROBOCZY/rozpakowanie" "$paczka" "$paczka.czesc"
  if ! curl -sSfL --connect-timeout 30 --max-time "$LIMIT_CZASU_POBRANIA" --retry 3 --retry-delay 10 \
         -o "$paczka.czesc" "$adres" 2>"$KATALOG_ROBOCZY/curl.err"; then
    blad "nie udało się pobrać paczki $adres: $(tr '\n' ' ' < "$KATALOG_ROBOCZY/curl.err") — strona bez zmian"
    rm -f "$paczka.czesc"; return 1
  fi
  mv -f "$paczka.czesc" "$paczka"
  tmp="$KATALOG_ROBOCZY/rozpakowanie"
  mkdir -p "$tmp"
  if ! tar -xzf "$paczka" -C "$tmp" 2>"$KATALOG_ROBOCZY/tar.err"; then
    blad "paczka uszkodzona (tar: $(head -c 300 "$KATALOG_ROBOCZY/tar.err" | tr '\n' ' ')) — strona bez zmian"
    rm -rf "$tmp" "$paczka"; return 1
  fi
  # codeload pakuje wszystko w jeden katalog <repozytorium>-<sha>/
  local glowny
  glowny=$(find "$tmp" -mindepth 1 -maxdepth 1 -type d | head -n 1)
  if [ -z "$glowny" ] || [ "$(find "$tmp" -mindepth 1 -maxdepth 1 | wc -l)" -ne 1 ]; then
    blad "paczka ma nieoczekiwany układ (spodziewany jeden katalog główny) — strona bez zmian"
    rm -rf "$tmp" "$paczka"; return 1
  fi
  mv "$glowny" "$NOWA"; rm -rf "$tmp" "$paczka"
  local brak=() f
  for f in index.html 404.html en/index.html wersja.txt pliki.sha256; do [ -f "$NOWA/$f" ] || brak+=("$f"); done
  if [ "${#brak[@]}" -gt 0 ]; then
    blad "paczka niekompletna: brak ${brak[*]} — strona bez zmian"
    rm -rf "$NOWA"; return 1
  fi
  if ! sprawdz_podpis "$NOWA" || ! sprawdz_zawartosc "$NOWA"; then
    rm -rf "$NOWA"; return 1
  fi
  if ! (cd "$NOWA" && sha256sum -c --quiet --strict pliki.sha256) > "$KATALOG_ROBOCZY/sumy.err" 2>&1; then
    blad "sumy kontrolne się nie zgadzają: $(head -n 5 "$KATALOG_ROBOCZY/sumy.err" | tr '\n' ' ') — strona bez zmian"
    rm -rf "$NOWA"; return 1
  fi
  liczba=$(lista_plikow "$NOWA" | wc -l)
  oczekiwana=$(wartosc "$NOWA/wersja.txt" pliki)
  if [ "$liczba" != "$oczekiwana" ] || [ "$liczba" != "$(wc -l < "$NOWA/pliki.sha256")" ]; then
    blad "liczba plików $liczba nie zgadza się z wersja.txt ($oczekiwana) albo z pliki.sha256 — strona bez zmian"
    rm -rf "$NOWA"; return 1
  fi
  local obecna
  obecna=$(wartosc "$KATALOG_STRONY/wersja.txt" pliki)
  if [ "$TRYB" != wymus ] && wersja_z_systemu "$KATALOG_STRONY" && [ -n "$obecna" ] \
     && [ $(( liczba * 100 )) -lt $(( obecna * (100 - PROG_SPADKU_PLIKOW) )) ]; then
    blad "nowa wersja ma $liczba plików, wdrożona $obecna (spadek ponad $PROG_SPADKU_PLIKOW %) — strona bez zmian. Jeśli to zamierzone: $0 --wymus"
    rm -rf "$NOWA"; return 1
  fi
  rm -f "$KATALOG_ROBOCZY"/curl.err "$KATALOG_ROBOCZY"/tar.err "$KATALOG_ROBOCZY"/sumy.err
}

# ---- Podmiana ----

wdroz() { # wdroz <sha> [ponownie]: $NOWA → KATALOG_STRONY, poprzednia wersja do KATALOG_ROBOCZY/poprzednia
  local sha=$1 ponownie=${2:-0} poprzednia="$KATALOG_ROBOCZY/poprzednia" zrodlo=""
  if [ "$ponownie" = 1 ]; then
    # Ta sama wersja wdrażana od nowa (--pelna po niezgodności): poprzednia/ zostaje (to nadal wersja sprzed obecnej),
    # a _astro poprzedniego pokolenia bierzemy z niej, nie z uszkodzonego katalogu strony.
    zrodlo=$poprzednia
  elif wersja_z_systemu "$KATALOG_STRONY"; then
    rsync -a --checksum --delete "$KATALOG_STRONY/" "$poprzednia/" || { blad "nie udało się skopiować obecnej strony do $poprzednia — strona bez zmian"; return 1; }
    cp -f "$KATALOG_ROBOCZY/wdrozony-sha" "$KATALOG_ROBOCZY/poprzednia-sha" 2>/dev/null || true
    zrodlo=$KATALOG_STRONY
  fi
  # Pliki _astro wersji sprzed podmiany (jedno pokolenie wstecz): strona otwarta przed podmianą nie traci stylów.
  if [ -n "$zrodlo" ] && [ -f "$zrodlo/pliki.sha256" ]; then
    (cd "$zrodlo" && sed -n 's#^[0-9a-f]\{64\} [ *]\(\./_astro/[^\\]*\)$#\1#p' pliki.sha256) \
      | while IFS= read -r f; do
          if [ -f "$zrodlo/$f" ] && [ ! -e "$NOWA/$f" ]; then
            mkdir -p "$(dirname "$NOWA/$f")" && cp -p "$zrodlo/$f" "$NOWA/$f"
          fi
        done
  fi
  # --checksum: zmienione pliki rozpoznawane po treści, nie po rozmiarze i czasie (te mogą się zgadzać przy innej treści);
  # niezmienione zostają nietknięte. --delay-updates: nowe pliki wchodzą na miejsce dopiero na końcu, prawie naraz.
  if ! rsync -a --no-links --checksum --delete --delay-updates --chmod=D755,F644 "$NOWA/" "$KATALOG_STRONY/" 2>"$KATALOG_ROBOCZY/rsync.err"; then
    blad "podmiana plików nie powiodła się: $(head -c 500 "$KATALOG_ROBOCZY/rsync.err" | tr '\n' ' ') — przywróć poprzednią wersję: $0 --przywroc"
    return 1
  fi
  rm -f "$KATALOG_ROBOCZY/rsync.err"
  chmod 755 "$KATALOG_STRONY" 2>/dev/null || true
  echo "$sha" > "$KATALOG_ROBOCZY/wdrozony-sha"
  rm -rf "$NOWA"
  loguj "wdrożono wersję $(wartosc "$KATALOG_STRONY/wersja.txt" wersja) (serwer ${sha:0:12}, web-core $(wartosc "$KATALOG_STRONY/wersja.txt" web-core | cut -c1-12)), plików $(wartosc "$KATALOG_STRONY/wersja.txt" pliki), czas $(( $(date +%s) - START )) s"
}

# ---- Pełne porównanie ----

porownaj_strone() { # wypisuje problemy (pusto = strona zgodna z pliki.sha256)
  local ks=$KATALOG_STRONY dozwolone
  if ! wersja_z_systemu "$ks" || [ ! -f "$ks/pliki.sha256" ]; then echo "brak wersja.txt albo pliki.sha256"; return; fi
  (cd "$ks" && sha256sum -c --strict pliki.sha256 2>/dev/null | grep -v ': OK$' | sed 's/^/zła suma albo brak: /' | head -n 20)
  dozwolone=$(mktemp)
  { sed -n 's#^[0-9a-f]\{64\} [ *]\(.*\)$#\1#p' "$ks/pliki.sha256"
    [ -f "$KATALOG_ROBOCZY/poprzednia/pliki.sha256" ] && sed -n 's#^[0-9a-f]\{64\} [ *]\(\./_astro/.*\)$#\1#p' "$KATALOG_ROBOCZY/poprzednia/pliki.sha256"
  } | sort -u > "$dozwolone"
  lista_plikow "$ks" | comm -23 - "$dozwolone" | sed 's/^/nadmiarowy plik: /' | head -n 20
  rm -f "$dozwolone"
}

# ---- Tryby ----

pierwsze_uruchomienie() {
  local cel="$KATALOG_ROBOCZY/przed-pierwszym-uruchomieniem"
  if [ -z "$(find "$KATALOG_STRONY" -mindepth 1 -maxdepth 1 | head -n 1)" ] || wersja_z_systemu "$KATALOG_STRONY"; then
    info "katalog strony pusty albo już z tego systemu — przenoszenie niepotrzebne"; return 0
  fi
  [ -e "$cel" ] && cel="$cel-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$cel" || koniec_bledem "nie można utworzyć $cel"
  find "$KATALOG_STRONY" -mindepth 1 -maxdepth 1 -exec mv -t "$cel" -- {} + \
    || koniec_bledem "nie udało się przenieść zawartości $KATALOG_STRONY do $cel"
  loguj "dotychczasowa zawartość $KATALOG_STRONY przeniesiona do $cel"
}

sprawdz_obcy_katalog() { # B4: niepusty katalog bez wersja.txt z tego systemu = odmowa
  if [ -n "$(find "$KATALOG_STRONY" -mindepth 1 -maxdepth 1 | head -n 1)" ] && ! wersja_z_systemu "$KATALOG_STRONY"; then
    {
      echo "aktualizuj-strone: katalog strony $KATALOG_STRONY nie jest pusty i nie ma wersja.txt tej strony. Leży tam m.in.:"
      find "$KATALOG_STRONY" -mindepth 1 -maxdepth 1 | head -n 10 | sed 's/^/    /'
      echo "Niczego nie zmieniono. Jeśli to stara zawartość do zastąpienia, uruchom raz:"
      echo "    $0 --pierwsze-uruchomienie"
      echo "Przeniesie ją do $KATALOG_ROBOCZY/przed-pierwszym-uruchomieniem/ (nic nie zostanie skasowane)."
    } >&2
    loguj "BŁĄD: odmowa — obcy niepusty katalog strony"
    exit 1
  fi
}

tryb_sprawdz() {
  local sha zdalny wdrozony bledy=0
  echo "Narzędzia: OK"
  echo "Katalog strony: $KATALOG_STRONY (zapis: OK)"
  echo "Katalog roboczy: $KATALOG_ROBOCZY (zapis: OK, wolne: $(df -Pk "$KATALOG_ROBOCZY" | awk 'NR==2{printf "%.1f GB", $4/1048576}'))"
  if sprawdz_siec; then echo "Sieć: OK (github.com, codeload.github.com)"; else bledy=1; fi
  if [ -n "$KLUCZ_PODPISU" ]; then
    echo "Podpis paczki: wymagany ($(printf '%s' "$KLUCZ_PODPISU" | cut -c1-40)…; $(ssh -V 2>&1 | head -n 1))"
  else
    echo "Podpis paczki: nie sprawdzany (KLUCZ_PODPISU puste — INSTRUKCJA, rozdział Podpis paczki)"
  fi
  if wersja_z_systemu "$KATALOG_STRONY"; then
    echo "Wersja wdrożona: $(wartosc "$KATALOG_STRONY/wersja.txt" wersja), zbudowana $(wartosc "$KATALOG_STRONY/wersja.txt" zbudowano), web-core $(wartosc "$KATALOG_STRONY/wersja.txt" web-core | cut -c1-12)"
  elif [ -z "$(find "$KATALOG_STRONY" -mindepth 1 -maxdepth 1 | head -n 1)" ]; then
    echo "Wersja wdrożona: brak (katalog strony pusty — pierwszy zwykły przebieg wdroży stronę)"
  else
    echo "Wersja wdrożona: brak wersja.txt, a katalog nie jest pusty — pierwszy przebieg: --pierwsze-uruchomienie"
  fi
  wdrozony=$(cat "$KATALOG_ROBOCZY/wdrozony-sha" 2>/dev/null || true)
  if zdalny=$(sha_galezi); then
    sha=$zdalny
    if [ "$sha" = "$wdrozony" ]; then
      echo "Wersja na GitHubie (gałąź $GALAZ): ${sha:0:12} — ta sama co wdrożona"
    else
      echo "Wersja na GitHubie (gałąź $GALAZ): ${sha:0:12} — inna niż wdrożona (wdroży ją następny przebieg)"
    fi
  else
    echo "Wersja na GitHubie: nie udało się odczytać (github.com i api.github.com nie odpowiadają)" >&2; bledy=1
  fi
  [ -f "$KATALOG_ROBOCZY/zablokowany-sha" ] && echo "Blokada po --przywroc: wersja $(cut -c1-12 "$KATALOG_ROBOCZY/zablokowany-sha") nie będzie wdrażana (zdjęcie: --odblokuj)"
  [ -d "$KATALOG_ROBOCZY/poprzednia" ] && echo "Poprzednia wersja (do --przywroc): $(wartosc "$KATALOG_ROBOCZY/poprzednia/wersja.txt" wersja)"
  return "$bledy"
}

tryb_przywroc() {
  local poprzednia="$KATALOG_ROBOCZY/poprzednia" obecny
  wersja_z_systemu "$poprzednia" || koniec_bledem "brak poprzedniej wersji w $poprzednia — nie ma czego przywrócić"
  obecny=$(cat "$KATALOG_ROBOCZY/wdrozony-sha" 2>/dev/null || true)
  rsync -a --no-links --checksum --delete --delay-updates --chmod=D755,F644 "$poprzednia/" "$KATALOG_STRONY/" \
    || koniec_bledem "przywracanie nie powiodło się (rsync) — sprawdź $KATALOG_STRONY"
  if [ -n "$obecny" ]; then echo "$obecny" > "$KATALOG_ROBOCZY/zablokowany-sha"; fi
  if [ -f "$KATALOG_ROBOCZY/poprzednia-sha" ]; then cp -f "$KATALOG_ROBOCZY/poprzednia-sha" "$KATALOG_ROBOCZY/wdrozony-sha"; else rm -f "$KATALOG_ROBOCZY/wdrozony-sha"; fi
  loguj "przywrócono poprzednią wersję $(wartosc "$KATALOG_STRONY/wersja.txt" wersja); wersja ${obecny:0:12} zablokowana do pojawienia się nowszej (zdjęcie: --odblokuj)"
}

przebieg() { # zwykły przebieg i --pelna
  local sha wdrozony problemy wymus=0
  sprawdz_obcy_katalog
  sha=$(sha_galezi) || koniec_bledem "nie udało się odczytać wersji gałęzi $GALAZ z GitHuba (github.com ani api.github.com) — strona bez zmian"
  wdrozony=$(cat "$KATALOG_ROBOCZY/wdrozony-sha" 2>/dev/null || true)
  if [ -f "$KATALOG_ROBOCZY/zablokowany-sha" ]; then
    if [ "$sha" = "$(cat "$KATALOG_ROBOCZY/zablokowany-sha")" ]; then
      if [ "$TRYB" = pelna ]; then
        problemy=$(porownaj_strone)
        if [ -n "$problemy" ]; then
          loguj "pełne porównanie (wersja zablokowana po --przywroc): $(echo "$problemy" | head -n 5 | tr '\n' ';') — ponownie przywracam poprzednią"
          tryb_przywroc
        else
          loguj "pełne porównanie: strona zgodna (wersja ${sha:0:12} zablokowana po --przywroc)"
        fi
      else
        loguj "wersja ${sha:0:12} zablokowana po --przywroc — czekam na nowszą"
      fi
      return 0
    fi
    rm -f "$KATALOG_ROBOCZY/zablokowany-sha"
    loguj "na GitHubie jest nowsza wersja niż zablokowana — blokada zdjęta"
  fi
  if [ "$TRYB" = pelna ] && [ "$sha" = "$wdrozony" ]; then
    problemy=$(porownaj_strone)
    if [ -n "$problemy" ]; then
      loguj "pełne porównanie: niezgodności — $(echo "$problemy" | head -n 10 | tr '\n' ';') — wdrażam od nowa"
      wymus=1
    else
      loguj "pełne porównanie: strona zgodna z pliki.sha256 (${sha:0:12})"
      return 0
    fi
  fi
  if [ "$sha" = "$wdrozony" ] && [ "$wymus" = 0 ]; then
    return 0  # bez nowej wersji: żadnego pobierania
  fi
  pobierz_i_sprawdz "$sha" || exit 1
  wdroz "$sha" "$wymus" || exit 1
}

# ---- Start ----

sprawdz_narzedzia || exit 2
sprawdz_katalogi || { echo "aktualizuj-strone: niczego nie zmieniono." >&2; exit 2; }
LOG_GOTOWY=1
rotuj_log

exec 9> "$KATALOG_ROBOCZY/aktualizuj-strone.lock"
if ! flock -n 9; then
  loguj "poprzedni przebieg jeszcze trwa — ten kończy się bez zmian"
  exit 0
fi

case "$TRYB" in
  sprawdz) tryb_sprawdz; exit $? ;;
  odblokuj) rm -f "$KATALOG_ROBOCZY/zablokowany-sha"; loguj "blokada zdjęta ręcznie (--odblokuj)"; exit 0 ;;
esac

sprawdz_siec || { blad "brak połączenia z GitHubem — strona bez zmian"; exit 1; }

case "$TRYB" in
  przywroc) tryb_przywroc ;;
  pierwsze) pierwsze_uruchomienie; przebieg ;;
  wymus) rm -f "$KATALOG_ROBOCZY/zablokowany-sha"; przebieg ;;
  *) przebieg ;;
esac
exit 0

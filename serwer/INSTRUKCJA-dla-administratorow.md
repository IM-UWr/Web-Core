# Strona Instytutu Matematycznego: aktualizacja na serwerze (instrukcja dla administratorów)

## Co robi skrypt

Nowa strona Instytutu to gotowe pliki statyczne (HTML, CSS, JS, zdjęcia, PDF-y; ok. 360 MB, ok. 7700 plików).
Buduje ją GitHub i odkłada na gałąź `serwer` publicznego repozytorium
[IM-UWr/Web-Core](https://github.com/IM-UWr/Web-Core/tree/serwer). Do serwera nikt niczego nie wysyła: serwer sam
pobiera nowe wersje skryptem `aktualizuj-strone.sh`.

Co 10 minut skrypt sprawdza, czy na gałęzi jest nowa wersja (jedno małe zapytanie). Jeśli nie ma, kończy pracę.
Jeśli jest:

1. pobiera całą paczkę `.tar.gz` z `codeload.github.com`;
2. sprawdza jej kompletność (sumy SHA-256 wszystkich plików i ich liczba);
3. dopiero wtedy podmienia pliki w katalogu strony (`rsync --delete --delay-updates`);
4. poprzednią wersję zostawia w katalogu roboczym, więc można ją przywrócić jednym poleceniem.

Gdy cokolwiek się nie zgadza, strona zostaje bez zmian. Nocą (4:00) skrypt porównuje wszystkie pliki strony z listą
sum i naprawia rozbieżności.

**Skrypt nie potrzebuje haseł, kluczy ani dostępu do serwera z zewnątrz.** Repozytorium jest publiczne. Skrypt nie
usuwa niczego poza katalogiem strony i swoim katalogiem roboczym.

## Wymagania

- Linux z `bash`, `curl`, `tar`, `gzip`, `rsync`, `flock` (util-linux), `sha256sum`, `mktemp`, `realpath` (coreutils).
  Brak narzędzia skrypt zgłasza po polsku, np. „brak rsync — zainstaluj pakiet rsync”.
- Wyjście HTTPS (port 443) do `github.com` i `codeload.github.com` (zapasowo `api.github.com`), bezpośrednio albo
  przez proxy (`HTTPS_PROXY` w ustawieniach).
- Ok. 1,5 GB miejsca w katalogu roboczym (poprzednia wersja, rozpakowana nowa i paczka) obok ok. 360 MB strony.
- Użytkownik bez uprawnień roota, który jest właścicielem katalogu strony i katalogu roboczego.

## Instalacja

1. Skopiuj `aktualizuj-strone.sh` do wybranego katalogu, np. `/opt/aktualizuj-strone/`, i nadaj prawo wykonywania
   (`chmod 755`).
2. Obok utwórz plik `aktualizuj-strone.conf` (nowa wersja skryptu go nie nadpisze):

   ```bash
   KATALOG_STRONY=/var/www/dev.math.uni.wroc.pl   # katalog, z którego serwer WWW podaje stronę
   KATALOG_ROBOCZY=/var/lib/aktualizuj-strone     # poza katalogiem strony; skrypt utworzy go, jeśli może
   # HTTPS_PROXY=http://proxy.example:8080        # tylko jeśli serwer wychodzi do internetu przez proxy
   ```

3. Diagnostyka, bez żadnych zmian (narzędzia, katalogi, sieć, wersja na GitHubie):

   ```bash
   /opt/aktualizuj-strone/aktualizuj-strone.sh --sprawdz
   ```

4. Pierwsze wdrożenie: `aktualizuj-strone.sh`. Katalog strony musi być pusty. Jeśli coś w nim leży (np. strona
   testowa), skrypt odmówi i wypisze, co tam jest. Wtedy jednorazowo uruchom
   `aktualizuj-strone.sh --pierwsze-uruchomienie`: dotychczasowa zawartość trafi do
   `KATALOG_ROBOCZY/przed-pierwszym-uruchomieniem/`, nic nie zostanie skasowane.
5. Harmonogram (`crontab -e` użytkownika skryptu):

   ```
   */10 * * * * /opt/aktualizuj-strone/aktualizuj-strone.sh
   0 4 * * *    /opt/aktualizuj-strone/aktualizuj-strone.sh --pelna
   ```

   Przy powodzeniu skrypt nic nie wypisuje, więc cron nie wysyła maili. Błędy idą na stderr (mail z crona) i do logu
   `KATALOG_ROBOCZY/aktualizuj-strone.log` (do ok. 1 MB, potem `.log.1`). Gdy poprzedni przebieg jeszcze trwa,
   następny kończy się bez zmian.

## Przywrócenie poprzedniej wersji

```bash
aktualizuj-strone.sh --przywroc
```

Przywraca wersję sprzed ostatniej podmiany. Zwykłe przebiegi nie wdrożą ponownie wersji, przed którą się cofnięto.
Wdrożą dopiero następną nowszą. Żeby od razu wrócić do najnowszej: `aktualizuj-strone.sh --odblokuj`.

## Serwer WWW

Strona ma własne pliki `.htaccess` (w katalogu głównym i w `_astro/`). Ustawiają:
- kodowanie UTF-8;
- typy MIME (`.js`, `.mjs`, `.woff2`, `.webmanifest`, `.ics`, `.avif`, `.webp`);
- stronę błędu `/404.html` i wyłączone listy plików w katalogach;
- pamięć podręczną: `_astro/` na rok, HTML i pliki wyszukiwarki bez pamiętania.

**Apache:** dla katalogu strony potrzebne jest `AllowOverride FileInfo Options=Indexes` (albo `All`).
Nagłówki pamięci podręcznej działają z włączonym `mod_headers`; bez niego strona też działa. Każda podstrona to katalog
z `index.html`. Adres bez końcowego `/` (np. `/instytut`) przekierowuje `mod_dir` (`DirectorySlash On`, domyślnie).
Za proxy kończącym HTTPS przekierowanie musi zostać na `https://`.

**nginx** (zamiast `.htaccess`, w bloku `server` strony):

```nginx
root /var/www/dev.math.uni.wroc.pl;
index index.html;
charset utf-8;
charset_types text/html text/css text/plain text/xml text/javascript application/javascript application/json
              application/manifest+json image/svg+xml text/calendar;
autoindex off;
error_page 404 /404.html;
# typy MIME: domyślne plus brakujące w starszych mime.types (ostrzeżenie nginx o powtórzonym rozszerzeniu jest niegroźne)
include mime.types;
types { text/javascript mjs; font/woff2 woff2; application/manifest+json webmanifest; text/calendar ics;
        image/avif avif; image/webp webp; }
location / { try_files $uri $uri/ =404; }
location ~* \.(html|txt|sha256|xml|json|ics|webmanifest)$ { add_header Cache-Control "no-cache"; }
location /pagefind/ { add_header Cache-Control "no-cache"; }
location /_astro/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```

Do sprawdzenia po instalacji:

```bash
curl -I https://dev.math.uni.wroc.pl/                       # 200, Content-Type: text/html; charset=utf-8
curl -I https://dev.math.uni.wroc.pl/nie-ma-takiej-strony/  # 404
curl -s https://dev.math.uni.wroc.pl/wersja.txt             # wersja strony i czas budowy
```

Stronę na serwerze sprawdza też codziennie automat na GitHubie. Gdy wersja na serwerze nie nadąża za gałęzią
`serwer` albo serwer źle podaje pliki, właściciel strony dostaje powiadomienie.

## Opcje skryptu

| Opcja | Działanie |
|---|---|
| (bez opcji) | zwykły przebieg: nowa wersja → pobranie, kontrola, podmiana |
| `--pelna` | porównanie plików strony z listą sum; przy rozbieżności ponowne wdrożenie |
| `--sprawdz` | sama diagnostyka, bez zmian |
| `--przywroc` | przywrócenie poprzedniej wersji |
| `--odblokuj` | zdjęcie blokady po `--przywroc` |
| `--pierwsze-uruchomienie` | pierwsze wdrożenie do niepustego katalogu (stara zawartość do katalogu roboczego) |
| `--pomoc` | lista opcji |

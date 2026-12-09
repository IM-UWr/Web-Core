# Strona Instytutu Matematycznego: aktualizacja na serwerze (instrukcja dla administratorów)

## Co robi skrypt

Nowa strona Instytutu to gotowe pliki statyczne (HTML, CSS, JS, zdjęcia, PDF-y; ok. 360 MB, ok. 7700 plików).
Buduje ją GitHub i odkłada na gałąź `serwer` publicznego repozytorium
[IM-UWr/Web-Core](https://github.com/IM-UWr/Web-Core/tree/serwer). Do serwera nikt niczego nie wysyła: serwer sam
pobiera nowe wersje skryptem `aktualizuj-strone.sh`.

Co 10 minut skrypt sprawdza, czy na gałęzi jest nowa wersja (jedno małe zapytanie). Jeśli nie ma, kończy pracę.
Jeśli jest:

1. pobiera całą paczkę `.tar.gz` z `codeload.github.com`;
2. sprawdza jej kompletność (sumy SHA-256 wszystkich plików i ich liczba), podpis (gdy ustawiony `KLUCZ_PODPISU`, niżej)
   i zawartość: paczka z plikami wykonywanymi przez serwer (`.php`, `.cgi`, `.pl`, `.py`, `.sh`, `.shtml` …), plikami ukrytymi
   poza `.htaccess` i `_astro/.htaccess` albo dowiązaniami symbolicznymi jest odrzucana; odrzucana jest też nowa wersja z liczbą
   plików mniejszą o ponad 20 % od wdrożonej (`PROG_SPADKU_PLIKOW`; świadomie: `--wymus`);
3. dopiero wtedy podmienia pliki w katalogu strony (`rsync --delete --delay-updates`, bez dowiązań);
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
   # KLUCZ_PODPISU="ssh-ed25519 AAAA… publikacja" # klucz PUBLICZNY podpisu paczki (rozdział „Podpis paczki”)
   ```

   Skrypt i `aktualizuj-strone.conf` powinny należeć do roota (albo innego użytkownika niż ten, który uruchamia skrypt)
   i nie być zapisywalne dla użytkownika skryptu ani serwera WWW: plik ustawień jest wczytywany jako kod powłoki.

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

**Apache:** dla katalogu strony potrzebne jest `AllowOverride FileInfo Options=Indexes`. **Nie** ustawiaj `All`:
`.htaccess` pochodzi z paczki, a `All` pozwoliłby jej włączać `ExecCGI` i inne opcje. Podkatalogi nie potrzebują
`.htaccess` poza `_astro/`, więc można je zamknąć: `<DirectoryMatch "^/var/www/strona/(?!_astro/?$).+">AllowOverride None</DirectoryMatch>`
(skrypt i tak odrzuca paczkę z `.htaccess` w innym podkatalogu).
Nagłówki pamięci podręcznej i bezpieczeństwa działają z włączonym `mod_headers`; bez niego strona też działa, ale bez nagłówków
bezpieczeństwa — włącz go (`a2enmod headers`). Każda podstrona to katalog
z `index.html`. Adres bez końcowego `/` (np. `/instytut`) przekierowuje `mod_dir` (`DirectorySlash On`, domyślnie).
Za proxy kończącym HTTPS przekierowanie musi zostać na `https://`.

**W konfiguracji serwera (vhost), nie w `.htaccess`** — tego strona sama nie ustawi:

```apache
# 1. Tylko HTTPS i jeden adres (port 80 i druga nazwa: przekierowanie 301)
<VirtualHost *:80>
  ServerName math.uni.wroc.pl
  ServerAlias www.math.uni.wroc.pl
  Redirect permanent / https://math.uni.wroc.pl/
</VirtualHost>
# 2. W vhoście :443 strony
Protocols h2 http/1.1
<Directory /var/www/strona>
  AllowOverride FileInfo Options=Indexes
  Options -ExecCGI -Includes -Indexes
  # strona jest statyczna: żaden plik nie może być wykonany jako program
  <FilesMatch "\.(php\d?|phtml|phar|pht|cgi|pl|py|sh|shtml|asp|aspx|jsp)$">
    Require all denied
  </FilesMatch>
</Directory>
<IfModule mod_php.c>
  <Directory /var/www/strona>
    php_admin_flag engine off
  </Directory>
</IfModule>
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css text/javascript application/json text/calendar application/xml image/svg+xml text/plain
</IfModule>
```

Jeśli PHP działa przez PHP-FPM (`SetHandler "proxy:fcgi://…"` w `<FilesMatch "\.php$">` w konfiguracji globalnej), sprawdź, że ten
`SetHandler` nie obejmuje katalogu strony. Test: wgraj ręcznie do katalogu strony plik `test.php` z treścią `<?php echo 1;`,
otwórz `https://<adres>/test.php` — ma być 403 (nie „1” i nie kod PHP), potem usuń plik.

## Nagłówki

`.htaccess` z budowy ustawia (z `mod_headers`): `Strict-Transport-Security` (rok, bez `includeSubDomains` — dodaj go dopiero,
gdy wszystkie `*.math.uni.wroc.pl` działają po HTTPS), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options:
SAMEORIGIN`, `Permissions-Policy` i `Content-Security-Policy-Report-Only` (na razie tylko zgłasza naruszenia w konsoli
przeglądarki). Pliki `.html`, `.svg`, `.xml` w `/pliki/` dostają `Content-Security-Policy: sandbox`, więc nie uruchomią skryptów.
Sprawdzenie: `curl -sI https://<adres>/ | grep -iE 'strict-transport|content-security|x-content-type|x-frame|referrer|permissions'`.

## Podpis paczki

Paczkę na gałęzi `serwer` podpisuje GitHub kluczem, który zna tylko publikacja z `main` (sekret `PODPIS_STRONY` w środowisku
`serwer` repozytorium Web-Core). Skrypt sprawdza podpis, gdy w `aktualizuj-strone.conf` jest **publiczny** klucz:

```bash
KLUCZ_PODPISU="ssh-ed25519 AAAAC3Nza… publikacja"   # treść pliku podpis-strony.pub od właściciela strony
```

Wtedy paczka bez podpisu albo z innym podpisem nie zostanie wdrożona („podpis paczki nieprawidłowy” w logu i mailu z crona).
Wymaga `ssh-keygen` z OpenSSH ≥ 8.1 (`ssh -V`) i `base64`; `--sprawdz` pokazuje, czy podpis jest wymagany.

Podpis to ostatnia linia `podpis: …` w `wersja.txt` (nie osobny plik). Skrypt bez `KLUCZ_PODPISU`, także każda starsza wersja
skryptu, tę linię pomija, więc sekret można ustawić w dowolnej chwili, a strona aktualizuje się dalej. Kolejność: właściciel
strony ustawia sekret, w `wersja.txt` na gałęzi `serwer` (i na stronie) pojawia się linia `podpis:`, dopiero potem admini
instalują aktualny `aktualizuj-strone.sh` (jeśli mają starszy) i wpisują `KLUCZ_PODPISU`.

**nginx** (zamiast `.htaccess`, w bloku `server` strony):

```nginx
server { listen 80; server_name dev.math.uni.wroc.pl; return 301 https://$host$request_uri; }
# /etc/nginx/snippets/im-naglowki.conf — dołącz w server {} ORAZ w każdym location z add_header (nginx nie dziedziczy add_header):
#   add_header Strict-Transport-Security "max-age=31536000" always;
#   add_header X-Content-Type-Options "nosniff" always;
#   add_header Referrer-Policy "strict-origin-when-cross-origin" always;
#   add_header X-Frame-Options "SAMEORIGIN" always;
#   add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" always;
#   add_header Content-Security-Policy-Report-Only "<ta sama wartość co w .htaccess>" always;
include snippets/im-naglowki.conf;
http2 on;
gzip on; gzip_types text/css text/javascript application/javascript application/json text/calendar application/xml image/svg+xml text/plain;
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
location ~* \.(php\d?|phtml|phar|cgi|pl|py|sh|shtml)$ { return 403; }
location ~* \.(html|txt|sha256|sig|xml|json|ics|webmanifest)$ { include snippets/im-naglowki.conf; add_header Cache-Control "no-cache"; }
location /pagefind/ { include snippets/im-naglowki.conf; add_header Cache-Control "no-cache"; }
location /_astro/ { include snippets/im-naglowki.conf; add_header Cache-Control "public, max-age=31536000, immutable"; }
location ~* ^/pliki/.*\.(html?|xhtml|svg|xml)$ { include snippets/im-naglowki.conf; add_header Content-Security-Policy "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'" always; }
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
| `--wymus` | wdrożenie najnowszej wersji mimo spadku liczby plików ponad `PROG_SPADKU_PLIKOW` (domyślnie 20 %) |
| `--pierwsze-uruchomienie` | pierwsze wdrożenie do niepustego katalogu (stara zawartość do katalogu roboczego) |
| `--pomoc` | lista opcji |

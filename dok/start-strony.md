# Start strony: adres roboczy → właściwy adres

Strona publiczna (Web-Core, tylko wpisy opublikowane) działa na serwerze UWr pod adresem roboczym
`https://dev.math.uni.wroc.pl`, bez indeksowania w wyszukiwarkach. Ten plik opisuje przejście na właściwy adres
(`math.uni.wroc.pl`). Adres strony stoi w jednej zmiennej, więc przejście to zmiana zmiennych i ustawień, nie kodu.
Jak strona trafia na serwer i do lustra: README, „Jak strona trafia na serwer i do lustra”.

Dawna procedura startu z gałęzią `wyglad/zlecenie-16` (listopad 2026) jest nieaktualna; zostaje w historii gita.

## Zanim zaczniesz

- Strona na adresie roboczym działa od jakiegoś czasu bez awarii: strażnik serwera (`STRAZNIK` = `tak`) nie zgłaszał
  „Awaria: strona na serwerze”, a wersja na serwerze nadąża za gałęzią `serwer`.
- Admini wiedzą, w jakim katalogu ma stać strona pod właściwym adresem. Jeśli w innym niż dziś, zmieniają
  `KATALOG_STRONY` w `aktualizuj-strone.conf` i uruchamiają raz `aktualizuj-strone.sh --pierwsze-uruchomienie`
  (dotychczasowa zawartość katalogu, np. stara strona, trafia do katalogu roboczego skryptu, nic nie jest kasowane).
- Stara strona ma nowe miejsce (np. osobny adres archiwum), jeśli ma zostać dostępna.

## Lista kontrolna przejścia

1. **Serwer WWW (admini):** właściwy adres wskazuje katalog strony; HTTPS działa; `.htaccess` jest czytany
   (`serwer/INSTRUKCJA-dla-administratorow.md`, „Serwer WWW”). Adres roboczy może zostać albo przekierowywać na właściwy.
2. **Zmienne w Web-Core** (Settings → Secrets and variables → Actions → Variables):
   - `ADRES_STRONY` = `https://math.uni.wroc.pl` (albo `https://www.math.uni.wroc.pl` — jeden wybrany adres, bez
     ukośnika na końcu; drugi niech przekierowuje na niego);
   - `INDEKSOWANIE` = `tak`.
3. **Przebudowa:** Actions → „Strona na serwer” → Run workflow. Po zielonym przebiegu serwer pobierze nową wersję
   w ciągu 10 minut (gałąź `serwer` dostaje nowy commit, bo zmieniły się adresy w stronach).
4. **`noindex` zniknął:** w źródle strony głównej pod właściwym adresem nie ma `<meta name="robots" content="noindex`,
   `canonical` wskazuje właściwy adres, a `/robots.txt` ma `Allow: /` i linię `Sitemap: <adres>/sitemap.xml`.
   Lustro (`im-uwr.github.io/Web-Core`) dalej ma `noindex` na każdej stronie i `canonical` na właściwy adres.
5. **Sitemap:** `<adres>/sitemap.xml` otwiera się, a adresy w nim zaczynają się od właściwego adresu. Zgłoszenie
   w Google Search Console (własność domeny `math.uni.wroc.pl`) przyspiesza indeksowanie.
6. **Powiadomienia e-mail (Apps Script):** na górze `Code.gs` w projekcie na script.google.com zmień
   `ADRES_STRONY` na właściwy adres, zapisz i **Wdróż → Zarządzaj wdrożeniami → Edytuj → Nowa wersja** (adres `/exec`
   się nie zmienia). README, „Powiadomienia e-mail o referatach”.
7. **Archiwum starej strony:** w Pages CMS, Web-Ustawienia → Ustawienia ogólne → „Adres archiwum starej strony”
   (dziś `https://www.math.uni.wroc.pl/`) — wpisz nowe miejsce starej strony albo zostaw puste, jeśli stara strona
   znika. Link prowadzi tam ze strony 404, z „O stronie” i z list aktualności i obron.
8. **Strażnik:** `STRAZNIK` = `tak` zostaje; ręczne uruchomienie (Actions → „Strażnik serwera” → Run workflow)
   sprawdza od razu nowy adres.
9. **Przekierowania starych adresów (sprawa dla adminów, bez zmian w kodzie strony).** Stare adresy z wyszukiwarek
   i zakładek powinny prowadzić na odpowiednie strony nowej (przekierowanie 301), a nie na 404. Do uzgodnienia:
   - lista najczęściej odwiedzanych starych adresów (logi serwera starej strony) i ich odpowiedniki na nowej;
   - strony osobiste `~login` i czasopisma na serwerze starej strony (np. `math.uni.wroc.pl/~pms`) — zostają pod
     dotychczasowymi adresami, więc przekierowania nie mogą ich obejmować;
   - stare skrypty `planZ.php` / `planL.php` → `/studia/plan-zajec/`.

## Po przejściu

- Strona pod adresem roboczym: wyłączyć albo przekierować na właściwy adres (admini).
- Kontrola na komputerze i telefonie: strona główna, menu, wyszukiwarka, Pracownicy, Kalendarz, jedno seminarium,
  strona główna EN, jeden PDF.
- Po kilku dniach: Google Search Console bez błędów indeksowania, a w wynikach wyszukiwania nie pojawia się lustro
  `im-uwr.github.io/Web-Core`.

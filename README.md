# Strona Instytutu Matematycznego UWr

Nowa strona Instytutu Matematycznego Uniwersytetu Wrocławskiego — kod strony (repozytorium **Web-Core** organizacji [IM-UWr](https://github.com/IM-UWr)). Treści są w osobnych repozytoriach `IM-UWr/Web-*`.

- **Strona na serwerze UWr:** https://dev.math.uni.wroc.pl (adres roboczy, bez indeksowania; przejście na właściwy adres: `dok/start-strony.md`)
- **Lustro** (ta sama strona publiczna, kopia zapasowa, zawsze poza wyszukiwarkami): https://im-uwr.github.io/Web-Core/
- **Podgląd dla redaktorów** (także szkice, z plakietką stanu budowy): https://im-uwr.github.io/Web-Podglad/ (buduje go repozytorium IM-UWr/Web-Podglad)
- **Technologia:** [Astro](https://astro.build) (strona statyczna, jeden plik HTML na podstronę) + komponenty React (tabela pracowników, galeria zdjęć)
- **Treści:** pliki Markdown/YAML w repozytoriach `IM-UWr/Web-*` (lista w `tresci.json`), edytowane w [Pages CMS](https://app.pagescms.org)
- **Wzory:** LaTeX w treściach (`$...$` i `$$...$$`), wyświetlany przez KaTeX
- **Publikacja:** opis niżej, „Jak strona trafia na serwer i do lustra”

## Jak strona trafia na serwer i do lustra

Workflow „Strona na serwer” (`.github/workflows/serwer.yml`) buduje stronę publiczną (tylko wpisy opublikowane) po zmianie
w Web-Core, po zapisie w dowolnym repozytorium treści (sygnał „tresc-zmieniona”, kilka minut), po nowym planie zajęć
i dwa razy dziennie (tuż po północy i w południe: listy z datami). Seria zapisów daje jedną budowę. Budowy są dwie,
równoległe i niezależne:

1. **Serwer UWr.** Gotowa strona (wszystkie pliki, z `wersja.txt` i `pliki.sha256`) trafia na gałąź `serwer` tego
   repozytorium (jeden commit bez historii). Do serwera nic nie wypychamy: serwer co 10 minut sam sprawdza gałąź
   i pobiera nową wersję skryptem `serwer/aktualizuj-strone.sh` (instalują go admini według
   `serwer/INSTRUKCJA-dla-administratorow.md`; żadnych haseł ani kluczy). Gdy pliki strony się nie zmieniły,
   nowego commita nie ma i serwer niczego nie pobiera (porównanie pomija znaczniki czasu budowy i indeks wyszukiwarki,
   który powstaje z tych samych stron: `skrypty/wersja_strony.py`).
2. **Lustro** na GitHub Pages tego repozytorium (Settings → Pages → Source: GitHub Actions). Każda strona ma `noindex`,
   a `canonical` wskazuje adres na serwerze.

Zmienne repozytorium (Settings → Secrets and variables → Actions → Variables):
- `ADRES_STRONY` — adres strony na serwerze bez ukośnika na końcu (dziś `https://dev.math.uni.wroc.pl`);
- `INDEKSOWANIE` — `tak` = strona na serwerze widoczna dla wyszukiwarek (dopiero na właściwym adresie); inaczej `noindex`
  na każdej stronie i `Disallow: /` w `robots.txt`;
- `STRAZNIK` — `tak` = codzienny strażnik (`straznik-serwera.yml`) sprawdza stronę na serwerze: wersję wobec gałęzi
  `serwer`, kodowanie, typy plików i stronę 404. Przy awarii przebieg jest czerwony (mail) i otwiera zgłoszenie
  „Awaria: strona na serwerze”, które zamyka się samo po naprawie. Włączać po instalacji skryptu u adminów.

Kontrola składni (zlecenie 83): przed budową `skrypty/sprawdz_skladnie.mjs --zatrzymaj` sprawdza znaczniki bloków (`:::blok`,
`::wstawka`) we wszystkich treściach w jawnym Markdownie, z regułami wtyczki budowy (`src/plugins/remark-jawne-bloki.mjs`).
Błąd we wpisie opublikowanym zatrzymuje budowę od razu, a adnotacja „Błąd składni” podaje repozytorium, formularz, plik, pole,
linię, fragment tekstu i link do CMS (`skrypty/bledy_budowy.py --skladnia`). Serwer i lustro zostają wtedy przy poprzedniej
wersji, a redaktor widzi błąd na Podglądzie (niżej, „Błąd składni”).

Test skryptu serwera: workflow „Test skryptu serwera” (`test-skryptu-serwera.yml`, przy zmianie `serwer/**` i ręcznie).

## Dla redaktorów (Pages CMS)

Instrukcje w PDF (link otwiera od razu plik; adresy się nie zmieniają, przy każdej aktualizacji podmieniany jest ten sam plik):
- **Mapa CMS** (2 strony: co gdzie jest, jak pisać i dodawać pliki): https://im-uwr.github.io/Web-Podglad/dla-redaktorow/Mapa-CMS-IM-UWr.pdf
- **Ściągawka edytora** (bloki jawnego Markdownu, przykłady, „gdzie co jest”): https://im-uwr.github.io/Web-Podglad/dla-redaktorow/Sciagawka-edytora-IM-UWr.pdf

Źródła: `dok/dla-redaktorow/mapa-cms.html` i `dok/sciagawka-edytora.md`; PDF-y w `public/dla-redaktorow/` robi `node skrypty/pdf-dla-redaktorow.mjs`.

1. Wejdź na https://app.pagescms.org (najlepiej z zakładek). **Redaktor:** „Continue with email” i adres, na który przyszło
   zaproszenie (konto GitHub niepotrzebne). **Administrator:** „Continue with GitHub”. Gdy link do CMS nie działa, wejdź tą drogą.
2. Wybierz repozytorium swojej części strony, np. `IM-UWr/Web-Aktualnosci`, `IM-UWr/Web-Sem-Topologia`, `IM-UWr/Web-Ustawienia`.
   Od Pages CMS 3.0 (grudzień 2026) adres repozytorium w CMS ma postać
   `https://app.pagescms.org/github/IM-UWr/<Repozytorium>/main`, np. https://app.pagescms.org/github/IM-UWr/Web-Aktualnosci/main
   (stare adresy bez `/github/` dają „Page not found”). „Could not start the app” to zwykle stare pliki CMS
   w pamięci przeglądarki: Ctrl+F5 albo okno prywatne.
3. Edytuj treści w sekcjach po lewej.
4. Po zapisaniu strona przebuduje się sama w ok. 2–3 minuty. **Nie ma wersji roboczych:** zapisany wpis od razu trafia na stronę,
   a repozytoria są publiczne (także historia zmian) — nie wgrywaj niczego, co nie może być jawne.

| Repozytorium | Co zawiera |
|---|---|
| Web-Ustawienia | menu, stopka, kafelki „Na skróty”, baner, nagłówki działów, tło i sekcje, deklaracja dostępności, polityka prywatności |
| Web-Aktualnosci | aktualności i obrony doktorskie |
| Web-Pracownicy | pracownicy, doktoranci, administracja |
| Web-Instytut | zakłady, władze, kontakt, infrastruktura informatyczna, „Warto wiedzieć” |
| Web-Nauka | konferencje, projekty i granty, publikacje, sukcesy |
| Web-Studia | kierunki, strony studiów i szkoły doktorskiej, rok akademicki i kolory dni |
| Web-Tutornia | Tutornia: tekst i plan dyżurów (publiczne; edytują studenci-tutorzy) |
| Web-Popularyzacja | popularyzacja |
| Web-Sem-… | po jednym seminarium (opis i referaty) |

Wskazówki:

- **Wydarzenie** — wpis w Aktualnościach z wypełnionym polem *Wydarzenie: początek* trafia do „Najbliższych wydarzeń” i do kalendarza (.ics).
- **Wyróżnij do…** — wpis pokazuje się w żółtym pasku nad nazwą Instytutu na stronie głównej i znika sam po tej dacie.
- **Referaty** — dodawaj w folderze właściwego seminarium. Streszczenia piszemy w Markdown, wzory w `$...$`.
- **Wersja angielska** — pola „EN: …”. Jeśli są puste, angielska wersja strony pokaże tekst polski z odpowiednią informacją.
- **Linki wewnętrzne** zaczynaj od `/`, np. `/studia/matematyka` albo `/pliki/aktualnosci/plakat.pdf`.
- **Pliki (PDF, zdjęcia)** wgrywaj w „Media” swojego repozytorium. Dozwolone typy: PDF, JPG, PNG, WEBP, GIF, dokumenty Office
  i OpenDocument, TXT, CSV, TEX, BIB, ZIP, PS, DJVU, MP3, MP4 (CMS nie przyjmie innych; HTML, SVG i skrypty nie trafią na stronę
  — `skrypty/pobierz_tresci.py` pomija je z ostrzeżeniem „Plik pominięty”). Każde repozytorium ma jedno Media we własnym folderze
  (np. seminarium: `/pliki/seminaria/topologia/`), bo na stronie pliki ze wszystkich repozytoriów są we wspólnym `/pliki`,
  a ten sam plik w dwóch repozytoriach zatrzymuje budowę. Foldery w Media zakładasz sam. Po wgraniu sprawdź nazwę
  w Media: gdy taka już jest, CMS dopisuje `-1`.
  **Zasada linku: wpisz, gdzie plik leży w Media.** Plik w Media: `[Program](program.pdf)`; plik w folderze:
  `[Wykład 1](slajdy/wyklad-1.pdf)` (tyle folderów, ile widać w Media); plik z Media innego repozytorium:
  `[Lista](Web-Nauka/lista.pdf)`. Przy budowie zamienia się to na pełny adres `/pliki/…` (`skrypty/adresy_plikow.py`);
  pełne adresy też działają. Link do pliku, którego nie ma w Media, to ostrzeżenie „Plik w treści” w przebiegu budowy.
- **Błąd składni** (zlecenie 83) — np. samotne `:::` albo blok bez końcowych dwukropków. Podgląd buduje się dalej: w miejscu
  błędu jest czerwona ramka, a u góry każdej strony czerwony pasek „Błąd składni w treści” z wpisem, polem, linią, fragmentem
  i linkiem „Popraw w CMS”. Strona publiczna nie przebuduje się, dopóki błąd jest we wpisie opublikowanym (szkic jej nie wstrzymuje).
- **Obrony doktorskie** — pliki dodawaj w formularzu obrony. Automat przenosi je do `Media → obrony → ImieNazwisko`
  (np. `obrony/MalwinaMrowinska/`), a po usunięciu obrony usuwa ten folder (Web-Aktualnosci,
  `.github/workflows/obrony-pliki.yml`).

### Kontrola CMS (alarm, co tydzień)

Pages CMS zmienia się bez uprzedzenia (wersja 3.0 z grudnia 2026 zmieniła adresy i odrzuca `.pages.yml` z nieznanym
kluczem), więc workflow „Kontrola CMS” (`.github/workflows/kontrola-cms.yml`, poniedziałek 05:23 UTC i ręcznie)
sprawdza, czy redaktorzy dalej mogą edytować:

- **A.** `.pages.yml` z `main` każdego repozytorium treści: oficjalny walidator Pages CMS z najnowszego wydania i z `main`
  projektu (`skrypty/kontrola-cms/walidacja-pages-yml.test.mjs`, uruchamiany ich vitestem w klonie źródła);
- **B.** linki do CMS bez logowania (Playwright): każdy link z mapy CMS i przykłady linków „Popraw w CMS” z Podglądu
  (`formularzWCms()` w `src/lib/podglad.ts`). Dobry link kończy się na stronie logowania `/sign-in?redirect=…`;
- **C.** najnowsze wydanie Pages CMS wobec `dok/pagescms-wersja.txt`: przy różnicy zgłoszenie „Nowa wersja Pages CMS X.Y.Z —
  przejrzyj zmiany” (etykieta `cms-wersja`). Po przeglądzie zmian wpisz nową wersję w ten plik; zgłoszenie zamknie się samo.

Błąd w A albo B: czerwony przebieg (mail z GitHuba) i zgłoszenie „Alarm: Pages CMS” (etykieta `cms-alarm`) z listą
problemów i podpowiedzią, co zrobić. Gdy wszystko wróci do normy, zgłoszenie zamyka się samo. Test: Actions →
Kontrola CMS → Run workflow, pole `pages_yml` (adres pliku do dodatkowego sprawdzenia) i `link` (dodatkowy link).

## Struktura repozytorium

Web-Core zawiera kod; treści z repozytoriów `IM-UWr/Web-*` mają **te same ścieżki** co poniżej i są nakładane na Web-Core
przez `skrypty/pobierz_tresci.py` przed każdym budowaniem (każdy plik może pochodzić tylko z jednego repozytorium).

```
tresci.json                lista repozytoriów treści (nowe seminarium → dopisz repozytorium)
skrypty/pobierz_tresci.py  pobieranie i nakładanie treści (kopie w .tresci/, pomijane przez git)
src/content/…, src/data/…  treści — w repozytoriach Web-* (tu tylko src/data/plan: plan zajęć z USOS)
public/pliki/              zdjęcia i dokumenty — w repozytoriach Web-* (tu tylko logo UWr)
src/styles/global.css      kolory (tokeny na górze pliku), typografia, układ
src/views, src/components  szablony stron
```

Kolory i zaokrąglenia zmienia się w jednym miejscu — w zmiennych na początku `src/styles/global.css` (tryb jasny i ciemny).

## Praca lokalna

Wymagany Node.js 20 lub nowszy.

```bash
npm install
python3 skrypty/pobierz_tresci.py   # treści z repozytoriów IM-UWr/Web-* (powtórz, żeby odświeżyć)
npm run dev        # podgląd na http://localhost:4321/Web-Core/
npm run build      # pełna wersja do katalogu dist/ (z wyszukiwarką)
npm run preview
```

Bez opcji `skrypty/pobierz_tresci.py` bierze treści z gałęzi `main`. Na czas pracy na gałęzi uruchamiaj go z opcją
`--galaz`, bo bez niej nadpisze nakładkę treściami z `main`:

```bash
python3 skrypty/pobierz_tresci.py --galaz wyglad/zlecenie-16
```

Po zmianie wyglądu treści (style w `src/styles/`, komponenty podstron, bloki jawnego Markdownu) sprawdź, czy zasada treści
nie przełączyła stron w węższy układ (bez pola bocznego albo z treścią jak na telefonie, zlecenia 79 i 82). Skrypt otwiera
każdą stronę z `dist/` w Edge przy 1440 i 1100 px. Zapis stanu trzymaj poza repozytorium:

```bash
npm run build && node skrypty/sprawdz-uklad-podstron.mjs --zapisz ../uklad-przed.json    # przed zmianą
npm run build && node skrypty/sprawdz-uklad-podstron.mjs --porownaj ../uklad-przed.json  # po zmianie
```

Kod wyjścia 1: strona w węższym układzie przy 1440 px, poziome przewijanie, strona, która się nie otwiera, albo różnica
względem zapisu. Opcje: `--szerokosci 1440,1100`, `--strony instytut/kontakt,en/instytut/kontakt` (bez ukośnika na początku),
`--kanal chrome`. Cała strona to około 950 podstron przy każdej szerokości, kilka minut.

## Kalendarz

- `/kalendarz/wszystko.ics` — wydarzenia, obrony i referaty
- `/kalendarz/wydarzenia.ics` — bez seminariów
- `/kalendarz/seminarium-<nazwa>.ics` — jedno seminarium

## Kierunki, specjalności i programy studiów — jak edytować

Wszystko jest w Pages CMS, bez zaglądania do kodu. Każda informacja jest wpisana w jednym miejscu.

- **Kierunek** (np. Matematyka, SIAD, ISIM, Szkoła doktorska): sekcja **Kierunki studiów**. Pola są ułożone jak sekcje strony (① nagłówek … ⑦ menu i strona główna). Kierunek sam pojawia się w menu „Studia” i jako kafelek na stronie głównej (pola ⑦: kolejność, krótka nazwa, napis i zdanie na kafelku).
- **Nowy program studiów** (np. od 2027/28): w kierunku, pole ③ *Programy studiów* → dodaj pozycję z „od roku” = 2027 i dokumentami (przycisk *Wgraj plik* albo link do BIP); staremu programowi wpisz „do roku” = 2026. Uaktualnij ③ *Jak wyglądają studia* (semestry, ECTS, terminy) i ③ *Terminy i formularze*.
- **Specjalność**: sekcja **Specjalności** — podstrona i kafelek na stronie kierunku budują się z tego samego wpisu (nazwa, skrót, zdanie pod nazwą, opiekunowie, zakład; na kafelek dodatkowo jedno zdanie „Dla kogo” i „Po studiach”). Specjalność bez podstrony (np. wygaszana): zaznacz *Bez własnej podstrony*.
- **Opiekunowie**: wpisuj imię i nazwisko dokładnie jak w spisie pracowników — tytuł, e-mail i pokój dobiorą się same.
- **Dodatkowe kafelki** na stronie głównej (np. studia podyplomowe): Ustawienia → Ustawienia ogólne → Sekcja „Studiuj matematykę”.

## Powiadomienia e-mail o referatach

Na stronie każdego seminarium jest formularz „Powiadomienia e-mail”. Zapisani dostają elegancką wiadomość po angielsku o każdym nowym referacie, z linkiem do wypisania się. Obsługuje to skrypt Google Apps Script z katalogu `skrypty/powiadomienia/` (lista adresów w arkuszu Google, wysyłka z konta Google, które uruchomi skrypt).

- Zapis z podwójnym potwierdzeniem: adres trafia na listę dopiero po kliknięciu linku w e-mailu (nikt nie zapisze cudzego adresu).
- Ochrona przed nadużyciem: link potwierdzający na ten sam adres najwyżej raz na dobę, najwyżej 60 zapisów na godzinę, zapas
  dziennego limitu wysyłki na powiadomienia o referatach. Funkcja `porzadki` (raz na dobę) usuwa niepotwierdzone zapisy po 7 dniach,
  wypisanych po 30 dniach i dziennik wysyłek po 60 dniach. Po aktualizacji kodu uruchom raz `ustaw`, żeby dodać jej wyzwalacz.
- Duplikaty: wielkość liter jest ignorowana zawsze; kropki i dopiski `+coś` — tylko w adresach Gmaila (`gmail.com`, `googlemail.com`), bo tylko Gmail je ignoruje. Ten sam adres w kilku wersjach dostanie wiadomość raz.
- Wysyłka: skrypt co 10 minut czyta `/seminaria/powiadomienia.json` (generowany przez stronę). Nowy, przyszły i opublikowany referat → wiadomość do zapisanych (po 15 minutach od pojawienia się, żeby zdążyć poprawić literówki). Referaty dodane po fakcie nie są ogłaszane.
- Linki z wiadomości prowadzą na stronę `/en/powiadomienia/` (potwierdzenie zapisu, wypisanie przyciskiem). Dwujęzyczna `/powiadomienia/` zostaje dla linków z wiadomości wysłanych wcześniej.
- Limity Google: konto Gmail ok. 100 odbiorców dziennie, konto Google Workspace ok. 1500. Gdy limit się skończy, skrypt dokończy wysyłkę następnego dnia. Do większych list najlepiej osobne konto Workspace Instytutu (np. seminaria@…).

### Instalacja (jednorazowo, ok. 10 minut)

1. Zaloguj się na konto Google, z którego mają wychodzić wiadomości, i otwórz https://script.google.com → **Nowy projekt** (nazwa np. „Powiadomienia seminaria IM UWr”).
2. Wklej zawartość `skrypty/powiadomienia/Code.gs` zamiast domyślnego kodu. W **Ustawieniach projektu** zaznacz „Pokaż plik manifestu appsscript.json” i wklej do niego `skrypty/powiadomienia/appsscript.json`.
3. Na górze `Code.gs` sprawdź `ADRES_STRONY` (ten sam adres co zmienna `ADRES_STRONY` w Web-Core; z niego `KANAL` = adres + `/seminaria/powiadomienia.json`), a w `KONFIG`: `NADAWCA`, `ODPOWIEDZ_DO` (np. adres sekretariatu).
4. Wybierz funkcję **ustaw** i kliknij **Uruchom** → zezwól na dostęp. Funkcja tworzy arkusz „Powiadomienia seminaria IM UWr” na Dysku, zapamiętuje obecne referaty (żeby nie rozesłać starych) i włącza sprawdzanie co 10 minut.
5. **Wdróż → Nowe wdrożenie → Aplikacja internetowa**: „Wykonaj jako: ja”, „Kto ma dostęp: każdy”. Skopiuj adres kończący się na `/exec`.
6. W Pages CMS: **Ustawienia → Ustawienia ogólne → Powiadomienia e-mail o referatach → Adres automatu** — wklej adres i zapisz. Po przebudowie formularze na stronach seminariów zaczną działać.
7. Test: zapisz się na stronie seminarium, kliknij link w e-mailu. Funkcja **wyslijTest** wysyła podgląd wiadomości o referacie na Twój adres, **podsumowanie** pokazuje liczbę zapisanych.

Po zmianie kodu skryptu: **Wdróż → Zarządzaj wdrożeniami → Edytuj → Nowa wersja** (adres `/exec` się nie zmienia). Po przejściu strony na właściwy adres zmień `ADRES_STRONY` na górze `Code.gs` (lista kontrolna: `dok/start-strony.md`).

## Plan zajęć (automatycznie z USOS)

Strona `/studia/plan-zajec` ma układ dawnego planZ.php / planL.php: alfabetyczna lista przedmiotów w tych samych sekcjach, oba semestry (kotwice `#zimowy`, `#letni`).

- Dane: `src/data/plan/plan.json` — **nie edytuje się ich ręcznie**.
- Workflow „Plan zajęć z USOS” (`.github/workflows/plan-zajec.yml`) uruchamia `skrypty/plan/pobierz_plan.py` 3 razy dziennie (1:47, 9:37, 15:47 UTC) albo ręcznie (Actions → Run workflow). Gdy plan się zmienił, commituje plik i zleca przebudowę strony.
- Źródło: publiczny eksport USOSweb `https://usosweb.uwr.edu.pl/planIM.php?cdyd_kod=<semestr>` (ten sam, z którego korzystał stary plan); zapasowo anonimowe USOS API (bez uwag). Semestry ustalają się same. Przy przerwie technicznej USOS zostają poprzednie dane.
- Bez klucza USOS API. Warto poprosić zespół USOS UWr o utrzymanie eksportu `planIM.php` po wyłączeniu starej strony.
- Jeśli gałąź main dostanie ochronę, trzeba dopuścić commity GitHub Actions.

## Kalendarz zajęć (kolory dni)

Strona `/studia/rok-akademicki` (scalona z dawnym kalendarzem zajęć; stary adres przekierowuje) i kafelek na stronie głównej liczą kolory dni same (reguła sprawdzona na PDF-ach z lat 2021–2027). W CMS: **Kalendarz zajęć (kolory dni)** → semestr → okres zajęć, dni wolne i zamiany dni z zarządzenia o organizacji roku; święta ustawowe dodają się same. Kontrola: na stronie każdy dzień tygodnia powinien wypaść 15 razy. Ogłoszenia o zamianach dni tworzą się same (5 dni roboczych przed, znikają po dniu zamiany); szablon tekstu: ten sam wpis → „Automatyczne ogłoszenia o zamianach dni”. Tekst strony (sesje, terminy): CMS → „Rok akademicki — tekst strony”.

## Repozytoria treści i przebudowa strony

Każde repozytorium treści ma workflow `.github/workflows/powiadom.yml`: po każdej zmianie wysyła do Web-Core zdarzenie
`repository_dispatch` typu `tresc-zmieniona`, które uruchamia budowę strony na serwer i lustra (`serwer.yml`) oraz Podglądu (przez przekaźnik). Klucz to aplikacja GitHub organizacji
„IM-UWr strona powiadomienia” (zainstalowana na Web-Core i Web-Podglad, uprawnienie Contents: read & write; do włączania
harmonogramów także Actions: read & write, patrz niżej) — zmienna `POWIADOM_APP_ID` i sekret `POWIADOM_KLUCZ` ustawione
raz dla organizacji (dla repozytoriów publicznych).

**Nowe repozytorium treści** (np. nowe seminarium): utwórz je w IM-UWr jako publiczne, skopiuj `.pages.yml`,
`README.md` i `.github/workflows/powiadom.yml` z repozytorium tego samego rodzaju (np. innego seminarium), zmień ścieżki
w `.pages.yml`, dodaj plik treści i dopisz nazwę repozytorium w `tresci.json` w Web-Core.

## Harmonogramy GitHub (podtrzymanie)

GitHub wyłącza workflowy z harmonogramem w repozytorium publicznym po 60 dniach bez aktywności, a wyłączony workflow nie
uruchamia się od żadnego zdarzenia. Harmonogramy mają: `plan-zajec.yml`, `serwer.yml`, `straznik-serwera.yml` i `kontrola-cms.yml`
(Web-Core) oraz `podglad.yml` (Web-Podglad). Zabezpieczenia (zlecenie 43, uzupełnione w zleceniach 70 i 72):

1. **Przekaźnik** (`podglad-przekaznik.yml`, uruchamiany zapisem w CMS i pushem na main — takich GitHub nie wyłącza)
   przy każdym przebiegu sprawdza wszystkie pięć i włącza z powrotem wyłączony przez GitHub (ostrzeżenie w logu przekaźnika).
   Wyłączonego ręcznie nie włącza. Ten krok nigdy nie zatrzymuje przekaźnika.
2. **Ostatni zapas, co tydzień w poniedziałek:** zadanie „podtrzymanie” w `plan-zajec.yml` (04:13 UTC) i
   `podtrzymanie.yml` w Web-Podglad (04:43 UTC). Każde wywołuje „enable” dla swoich harmonogramów i sprawdza
   harmonogramy drugiego repozytorium; stan inny niż „active” daje czerwony przebieg z opisem, co zrobić.
   (`serwer.yml`, `straznik-serwera.yml` i `kontrola-cms.yml` podtrzymuje tylko przekaźnik.)

**Jednorazowe ustawienie (właściciel organizacji):** żeby przekaźnik mógł włączać `podglad.yml` w Web-Podglad,
aplikacja „IM-UWr strona powiadomienia” potrzebuje uprawnienia Actions: Read and write. Do tego czasu przekaźnik
przy każdym przebiegu zostawia ostrzeżenie „Harmonogram IM-UWr/Web-Podglad/podglad.yml — nie można włączać”.

1. Otwórz https://github.com/organizations/IM-UWr/settings/apps/im-uwr-strona-powiadomienia/permissions
   (albo: IM-UWr → Settings → Developer settings, na dole lewego menu → GitHub Apps → „IM-UWr strona powiadomienia”
   → Edit → zakładka „Permissions & events”).
2. „Repository permissions” → „Actions” → **Read and write** → na dole strony **Save changes**.
3. Otwórz https://github.com/organizations/IM-UWr/settings/installations/176681935 (IM-UWr → Settings → GitHub Apps
   → „IM-UWr strona powiadomienia” → Configure). Na górze pojawi się prośba o nowe uprawnienia: **Review request** →
   **Accept new permissions** (jeśli jej nie ma, uprawnienie już obowiązuje). Na tej samej stronie, w „Repository
   access”, musi być zaznaczone Web-Podglad.
4. Sprawdzenie: Actions w Web-Core → „Przekaźnik do Web-Podglad” → Run workflow (zleca też zwykłą przebudowę
   Podglądu). W kroku „Harmonogramy” nie ma ostrzeżenia, jest wiersz
   `IM-UWr/Web-Podglad/podglad.yml: active; PUT enable → HTTP/2.0 204 No Content`.

Uprawnienie dotyczy wszystkich repozytoriów, na których aplikacja jest zainstalowana. Pozwala m.in. włączać i wyłączać
workflowy oraz uruchamiać, anulować, ponawiać i usuwać przebiegi; nie pozwala zmieniać plików workflowów. Klucz aplikacji jest sekretem organizacji
dostępnym w publicznych repozytoriach IM-UWr; dziś daje już zapis treści (Contents), więc ryzyko rośnie niewiele.

## Przejście na właściwy adres (math.uni.wroc.pl)

Adres strony stoi w zmiennej `ADRES_STRONY`, więc przejście to zmiana zmiennych, nie kodu. Lista kontrolna:
`dok/start-strony.md`.

## Archiwa

- **Pierwsza wersja strony** (sprzed „Założycieli”, z wariantami Obecna, Zwarta, Portal i Redakcyjna) oraz wszystkie
  raporty zleceń (`RAPORT-*.md`, `PYTANIA.md`) i zrzuty (`raport-zrzuty/`) do 18.11.2026: znacznik
  `archiwum/pierwsza-wersja`. Od zlecenia 38 raporty i zrzuty są tylko lokalne (`.gitignore`). Odwołania do
  `RAPORT-…md` w komentarzach kodu dotyczą tamtej wersji.
- **Stare gałęzie** wszystkich repozytoriów IM-UWr: znaczniki `archiwum/<nazwa gałęzi>` (zlecenie 38;
  skrypt `skrypty/porzadki/galezie.py`). W repozytoriach zostaje tylko `main` (w Web-Podglad także `zbudowana`).

### Archiwum silnika banerów

Stary, nieaktywny silnik animacji został wycofany z `main` 9.11.2026.
[Archiwum, SHA i instrukcja odtworzenia](dok/archiwum-silnika-banerow.md).

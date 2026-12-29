/**
 * Powiadomienia e-mail o referatach seminariów i wydarzeniach - Instytut Matematyczny UWr
 * ======================================================================================
 * Google Apps Script (projekt na script.google.com). Instrukcja instalacji: README.md → „Powiadomienia e-mail”.
 *
 * Jak to działa:
 *  1. Na stronie każdego seminarium jest formularz „Powiadomienia e-mail”. Wysyła on adres do tego skryptu
 *     (doPost, akcja „zapisz”). Skrypt zapisuje adres w arkuszu Google i wysyła link potwierdzający
 *     (podwójne potwierdzenie - nikt nie zapisze cudzego adresu).
 *  2. Link z wiadomości prowadzi na stronę Instytutu /en/powiadomienia?a=potwierdz&t=…, która przekazuje
 *     potwierdzenie do skryptu. Tak samo działa wypisanie (/en/powiadomienia?a=wypisz&t=…).
 *     Programy pocztowe (Gmail, Apple Mail, Outlook) mogą też wypisać jednym kliknięciem (RFC 8058):
 *     wysyłają POST na KONFIG.WEBAPP_URL?akcja=wypisz&t=… (nagłówki List-Unsubscribe i List-Unsubscribe-Post).
 *  3. Co 10 minut skrypt pobiera ze strony plik /seminaria/powiadomienia.json. Gdy pojawi się nowy
 *     (przyszły) referat albo wydarzenie (tablica „wydarzenia”, lista „wydarzenia”), wysyła do zapisanych
 *     elegancki e-mail po angielsku z linkiem do wypisania się. Brak tablicy „wydarzenia” w kanale = tylko referaty.
 *  4. Ten sam adres zapisany kilka razy (np. Jan.Kowalski@gmail.com i jankowalski@gmail.com) dostaje
 *     wiadomość tylko raz - patrz funkcja klucz().
 *  5. Wysyłka: przez Gmail API (usługa zaawansowana „Gmail”, appsscript.json) - pozwala dodać nagłówki
 *     List-Id / List-Unsubscribe / Auto-Submitted, które poprawiają dostarczalność. Bez usługi Gmail: MailApp.
 *
 * Dane: arkusz „Powiadomienia seminaria IM UWr” na Dysku konta, które uruchamia skrypt
 * (zakładki Subskrypcje, Referaty, Wyslane). Arkusz tworzy funkcja ustaw(). Wydarzenia trafiają do tej samej
 * zakładki Referaty (kolumna seminarium = „wydarzenia”, termin = początek wydarzenia).
 */

// ------------------------------------------------------------------ USTAWIENIA
// Adres strony bez ukośnika na końcu - ten sam co zmienna ADRES_STRONY w Web-Core (Settings → Secrets and variables →
// Actions → Variables). Przy przejściu na właściwy adres zmień tylko tę linię (dok/start-strony.md). Póki strona na
// serwerze nie działa, można tu wpisać lustro 'https://im-uwr.github.io/Web-Core' (ta sama strona publiczna).
var ADRES_STRONY = 'https://dev.math.uni.wroc.pl';

var KONFIG = {
  // Plik z danymi seminariów generowany przez stronę (z niego też adres strony w linkach potwierdzenia i wypisania):
  KANAL: ADRES_STRONY + '/seminaria/powiadomienia.json',
  // Adres wdrożenia tego skryptu (Deploy → Web app, kończy się na /exec) - cel wypisania jednym kliknięciem (RFC 8058).
  // Puste = bez nagłówka List-Unsubscribe (link „Unsubscribe” w treści działa zawsze).
  WEBAPP_URL: '',
  // Nazwa nadawcy widoczna w skrzynce (EN i PL):
  NADAWCA: 'Mathematical Institute, University of Wrocław',
  NADAWCA_PL: 'Instytut Matematyczny, Uniwersytet Wrocławski',
  // Adres do odpowiedzi (np. sekretariat albo opiekun seminariów); puste = adres konta uruchamiającego skrypt:
  ODPOWIEDZ_DO: '',
  // Adres pocztowy w stopce wiadomości (EN i PL):
  ADRES_POCZTOWY: 'Mathematical Institute, University of Wrocław · pl. Grunwaldzki 2, 50-384 Wrocław, Poland',
  ADRES_POCZTOWY_PL: 'Instytut Matematyczny, Uniwersytet Wrocławski · pl. Grunwaldzki 2, 50-384 Wrocław',
  // Podwójne potwierdzenie zapisu (zalecane): true = adres trafia na listę dopiero po kliknięciu linku.
  POTWIERDZENIE: true,
  // Referaty starsze niż „teraz” nie są ogłaszane (np. dopisane po fakcie).
  // Ile minut przed wysyłką musi minąć od wykrycia referatu (czas na poprawki literówek po publikacji):
  ZWLOKA_MIN: 15,
  // Przypomnienie przed terminem (0 = wyłączone): 1 mail na 24 h przed startem, tylko jeśli od ogłoszenia minęło >= 48 h:
  PRZYPOMNIENIE_GODZ: 24,
  PRZYPOMNIENIE_MIN_ODSTEP_GODZ: 48,
  // Ochrona przed nadużyciem formularza (audyt 7.12.2026, B3):
  //  - maks. zgłoszeń na godzinę (wszystkie adresy razem):
  LIMIT_ZGLOSZEN_NA_GODZINE: 60,
  //  - ten sam adres i seminarium dostaje link potwierdzający najwyżej raz na tyle godzin:
  PONOWNE_POTWIERDZENIE_GODZ: 24,
  //  - zapis nie wysyła maila, gdy z dziennego limitu konta zostało mniej niż tyle (zapas na powiadomienia o referatach):
  REZERWA_WYSYLEK: 50,
  // Okresy przechowywania (dni), funkcja porzadki() raz na dobę: niepotwierdzone zapisy, wypisani, dziennik wysyłek.
  USUN_NIEPOTWIERDZONE_PO_DNIACH: 7,
  USUN_WYPISANYCH_PO_DNIACH: 30,
  USUN_WYSLANE_PO_DNIACH: 60,
};

// Lista „wydarzenia” (konferencje, obrony doktoratów, wydarzenia Instytutu). Kanał może ją nadpisać polem „lista_wydarzen”.
var LISTA_WYDARZEN = { id: 'wydarzenia', nazwa: 'Wydarzenia Instytutu', nazwa_en: 'Institute events' };

var ARKUSZ_NAZWA = 'Powiadomienia seminaria IM UWr';
var NAGLOWKI = {
  Subskrypcje: ['email', 'klucz', 'seminarium', 'status', 'token', 'zapisano', 'potwierdzono', 'wypisano', 'jezyk'],
  Referaty: ['referat', 'seminarium', 'termin', 'tytul', 'wykryto', 'status'],
  Wyslane: ['referat', 'klucz', 'email', 'wyslano'],
};

// ------------------------------------------------------------------ USTAWIENIE (uruchomić raz ręcznie)
/** Tworzy arkusz, zapamiętuje obecne referaty i wydarzenia jako już ogłoszone i włącza sprawdzanie co 10 minut. */
function ustaw() {
  var arkusz = arkuszDanych_();
  var dane = pobierzKanal_();
  var ref = arkusz.getSheetByName('Referaty');
  var znane = wartosciKolumny_(ref, 1);
  var teraz = new Date();
  pozycjeKanalu(dane).forEach(function (p) {
    if (znane.indexOf(p.id) < 0) ref.appendRow([p.id, p.seminarium, p.termin, p.tytul, teraz, 'pominiety']);
  });
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sprawdzNoweReferaty') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sprawdzNoweReferaty').timeBased().everyMinutes(10).create();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'porzadki') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('porzadki').timeBased().everyDays(1).atHour(3).create();
  Logger.log('Gotowe. Arkusz: ' + arkusz.getUrl());
  Logger.log('Seminaria w kanale: ' + (dane.seminaria || []).map(function (s) { return s.id; }).join(', '));
  Logger.log('Wydarzenia w kanale: ' + (Array.isArray(dane.wydarzenia) ? dane.wydarzenia.length : 'brak (kanał bez wydarzeń)'));
  Logger.log('Wysyłka przez: ' + (gmailDostepny_() ? 'Gmail API (nagłówki List-Unsubscribe)' : 'MailApp'));
  Logger.log('Dzienny limit wysyłki tego konta (pozostało dziś): ' + MailApp.getRemainingDailyQuota());
}

// ------------------------------------------------------------------ STRONA → SKRYPT
function doGet() {
  return json_({ ok: true, serwis: 'powiadomienia IM UWr' });
}

/**
 * Akcje: zapisz (formularz), potwierdz i wypisz (strona /en/powiadomienia). Wypisanie jednym kliknięciem (RFC 8058):
 * program pocztowy wysyła POST na adres z nagłówka List-Unsubscribe (…/exec?akcja=wypisz&t=…) z treścią
 * „List-Unsubscribe=One-Click” - Apps Script łączy parametry adresu i formularza w e.parameter, więc to ta sama ścieżka.
 */
function doPost(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.akcja === 'zapisz') return json_(zapisz_(p));
    if (p.akcja === 'potwierdz') return json_(zmienStatus_(p.t, 'aktywny'));
    if (p.akcja === 'wypisz') return json_(zmienStatus_(p.t, 'wypisany'));
    return json_({ ok: false, blad: 'akcja' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, blad: 'serwer' });
  }
}

function zapisz_(p) {
  // pułapka na boty: ukryte pole „www” musi być puste
  if (p.www) return { ok: true };
  var email = String(p.email || '').trim();
  if (!poprawnyEmail(email)) return { ok: false, blad: 'email' };
  var sem = seminariumZKanalu_(String(p.seminarium || ''));
  if (!sem) return { ok: false, blad: 'seminarium' };
  var k = klucz(email);
  var cache = CacheService.getScriptCache();
  // to samo zgłoszenie w ciągu 10 minut - nie wysyłamy kolejnej wiadomości
  var cKey = 'z:' + sem.id + ':' + Utilities.base64EncodeWebSafe(k).slice(0, 200);
  if (cache.get(cKey)) return { ok: true };
  cache.put(cKey, '1', 600);

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // licznik godzinowy pod blokadą (równoległe zgłoszenia nie przekroczą limitu); okno liczone od pierwszego zgłoszenia
    var licznik = Number(cache.get('z:godzina') || 0);
    if (licznik >= KONFIG.LIMIT_ZGLOSZEN_NA_GODZINE) return { ok: false, blad: 'limit' };
    if (licznik === 0) cache.put('z:godzina-start', String(Date.now()), 3600);
    var pozostalo = Math.max(60, 3600 - Math.floor((Date.now() - Number(cache.get('z:godzina-start') || Date.now())) / 1000));
    cache.put('z:godzina', String(licznik + 1), pozostalo);
    if (MailApp.getRemainingDailyQuota() < KONFIG.REZERWA_WYSYLEK) return { ok: false, blad: 'limit' };
    var sh = arkuszDanych_().getSheetByName('Subskrypcje');
    var w = sh.getDataRange().getValues();
    var teraz = new Date();
    var wiersz = -1;
    for (var i = 1; i < w.length; i++) {
      if (w[i][1] === k && w[i][2] === sem.id) { wiersz = i; break; }
    }
    if (wiersz >= 0 && w[wiersz][3] === 'aktywny') return { ok: true }; // już na liście - nic nie wysyłamy
    // ten sam adres czeka na potwierdzenie: link wysłany niedawno - nie wysyłamy kolejnego (ochrona cudzych skrzynek)
    if (wiersz >= 0 && w[wiersz][3] === 'oczekuje' && w[wiersz][5]
        && Date.now() - new Date(w[wiersz][5]).getTime() < KONFIG.PONOWNE_POTWIERDZENIE_GODZ * 3600000) return { ok: true };
    var nowyStatus = KONFIG.POTWIERDZENIE ? 'oczekuje' : 'aktywny';
    var token = wiersz >= 0 && w[wiersz][3] === 'oczekuje' ? String(w[wiersz][4]) : Utilities.getUuid();
    var jezyk = p.jezyk === 'pl' ? 'pl' : 'en';
    if (wiersz >= 0) {
      sh.getRange(wiersz + 1, 1, 1, 9).setValues([[email, k, sem.id, nowyStatus, token, teraz, nowyStatus === 'aktywny' ? teraz : '', '', jezyk]]);
    } else {
      sh.appendRow([email, k, sem.id, nowyStatus, token, teraz, nowyStatus === 'aktywny' ? teraz : '', '', jezyk]);
    }
    var kanal = pobierzKanal_();
    if (KONFIG.POTWIERDZENIE) wyslijPotwierdzenie_(email, sem, token, kanal.strona, jezyk);
    else wyslijPowitanie_(email, sem, token, kanal.strona, jezyk);
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

function zmienStatus_(token, status) {
  token = String(token || '');
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { ok: false, blad: 'token' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = arkuszDanych_().getSheetByName('Subskrypcje');
    var w = sh.getDataRange().getValues();
    for (var i = 1; i < w.length; i++) {
      if (String(w[i][4]) !== token) continue;
      var sem = seminariumZKanalu_(w[i][2]);
      var nazwa = sem ? sem.nazwa_en : w[i][2];
      if (status === 'aktywny') {
        if (w[i][3] === 'wypisany') return { ok: false, blad: 'wypisany', seminarium: nazwa };
        sh.getRange(i + 1, 4).setValue('aktywny');
        if (!w[i][6]) sh.getRange(i + 1, 7).setValue(new Date());
      } else {
        sh.getRange(i + 1, 4).setValue('wypisany');
        sh.getRange(i + 1, 8).setValue(new Date());
      }
      return { ok: true, seminarium: nazwa, adres: sem ? sem.adres || '' : '' };
    }
    return { ok: false, blad: 'token' };
  } finally {
    lock.releaseLock();
  }
}

// ------------------------------------------------------------------ WYSYŁKA (wyzwalacz co 10 minut)
function sprawdzNoweReferaty() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return; // poprzednie uruchomienie jeszcze trwa
  try {
    var start = Date.now();
    var kanal = pobierzKanal_();
    var arkusz = arkuszDanych_();
    var shRef = arkusz.getSheetByName('Referaty');
    var shWys = arkusz.getSheetByName('Wyslane');
    var teraz = new Date();
    var terazLokalnie = Utilities.formatDate(teraz, 'Europe/Warsaw', "yyyy-MM-dd'T'HH:mm");
    var pozycje = pozycjeKanalu(kanal); // referaty + wydarzenia (jeśli kanał je ma)

    // 1. nowe referaty i wydarzenia z kanału
    var wRef = shRef.getDataRange().getValues();
    var indeks = {};
    for (var i = 1; i < wRef.length; i++) indeks[wRef[i][0]] = i;
    pozycje.forEach(function (p) {
      if (indeks[p.id] !== undefined) return;
      var status = porownajTermin(p.termin, terazLokalnie) > 0 ? 'do wyslania' : 'pominiety';
      shRef.appendRow([p.id, p.seminarium, p.termin, p.tytul, teraz, status]);
      indeks[p.id] = -1;
    });

    // 2. wysyłka dla pozycji „do wyslania”
    wRef = shRef.getDataRange().getValues();
    var poId = {};
    pozycje.forEach(function (p) { poId[p.id] = p; });
    var semPoId = {};
    (kanal.seminaria || []).forEach(function (s) { semPoId[s.id] = s; });
    var listaWyd = listaWydarzen(kanal);
    semPoId[listaWyd.id] = listaWyd;
    var subskrypcje = arkusz.getSheetByName('Subskrypcje').getDataRange().getValues().slice(1);
    var wyslane = shWys.getDataRange().getValues().slice(1);

    var przerwano = false;
    for (var j = 1; j < wRef.length; j++) {
      if (wRef[j][5] !== 'do wyslania') continue;
      var p = poId[wRef[j][0]];
      if (!p) { shRef.getRange(j + 1, 6).setValue('wycofany'); continue; } // zniknął ze strony
      if (porownajTermin(p.termin, terazLokalnie) <= 0) { shRef.getRange(j + 1, 6).setValue('pominiety'); continue; }
      if (teraz - new Date(wRef[j][4]) < KONFIG.ZWLOKA_MIN * 60000) continue; // chwila na poprawki
      var sem = semPoId[p.seminarium];
      var juz = {};
      wyslane.forEach(function (x) { if (x[0] === p.id) juz[x[1]] = true; });
      var odbiorcy = odbiorcyListy(subskrypcje, p.seminarium).filter(function (o) { return !juz[o.klucz]; });
      var dokonczono = true;
      for (var n = 0; n < odbiorcy.length; n++) {
        if (MailApp.getRemainingDailyQuota() < 1 || Date.now() - start > 4.5 * 60000) { dokonczono = false; break; }
        var o = odbiorcy[n];
        var tresc = p.typ === 'wydarzenie'
          ? wiadomoscOWydarzeniu(p.dane, sem, o.token, kanal.strona, KONFIG, o.jezyk, false)
          : wiadomoscOReferacie(p.dane, sem, o.token, kanal.strona, KONFIG, o.jezyk, false);
        wyslijEmail_({
          to: o.email, subject: tresc.temat, text: tresc.tekst, html: tresc.html, jezyk: o.jezyk,
          listId: idListy(p.seminarium, kanal.strona),
          unsubscribeUrl: linkJednymKlikiem(KONFIG.WEBAPP_URL, o.token),
        });
        shWys.appendRow([p.id, o.klucz, o.email, new Date()]);
        wyslane.push([p.id, o.klucz, o.email, new Date()]);
      }
      if (dokonczono) shRef.getRange(j + 1, 6).setValue('wyslany');
      else { przerwano = true; break; } // limit dzienny albo czas - dokończy następne uruchomienie
    }

    // 3. przypomnienie 24 h przed terminem (tylko dla pozycji ze statusem „wyslany” wykrytych >= 48 h temu)
    if (!przerwano && KONFIG.PRZYPOMNIENIE_GODZ > 0) {
      wRef = shRef.getDataRange().getValues();
      for (var k = 1; k < wRef.length; k++) {
        if (wRef[k][5] !== 'wyslany') continue;
        var pr = poId[wRef[k][0]];
        if (!pr) continue;
        if (porownajTermin(pr.termin, terazLokalnie) <= 0) { shRef.getRange(k + 1, 6).setValue('przypomniano'); continue; }
        var hDo = godzinDoTerminu(pr.termin, terazLokalnie);
        if (hDo <= 0 || hDo > KONFIG.PRZYPOMNIENIE_GODZ) continue;
        if (teraz - new Date(wRef[k][4]) < KONFIG.PRZYPOMNIENIE_MIN_ODSTEP_GODZ * 3600000) {
          shRef.getRange(k + 1, 6).setValue('przypomniano'); // ogłoszono < 48 h temu - bez drugiego maila
          continue;
        }
        var semR = semPoId[pr.seminarium];
        var remId = 'rem:' + pr.id;
        var juzR = {};
        wyslane.forEach(function (x) { if (x[0] === remId) juzR[x[1]] = true; });
        var odbiorcyR = odbiorcyListy(subskrypcje, pr.seminarium).filter(function (o) { return !juzR[o.klucz]; });
        var dokR = true;
        for (var m = 0; m < odbiorcyR.length; m++) {
          if (MailApp.getRemainingDailyQuota() < 1 || Date.now() - start > 4.5 * 60000) { dokR = false; break; }
          var or = odbiorcyR[m];
          var trescR = pr.typ === 'wydarzenie'
            ? wiadomoscOWydarzeniu(pr.dane, semR, or.token, kanal.strona, KONFIG, or.jezyk, true)
            : wiadomoscOReferacie(pr.dane, semR, or.token, kanal.strona, KONFIG, or.jezyk, true);
          wyslijEmail_({
            to: or.email, subject: trescR.temat, text: trescR.tekst, html: trescR.html, jezyk: or.jezyk,
            listId: idListy(pr.seminarium, kanal.strona),
            unsubscribeUrl: linkJednymKlikiem(KONFIG.WEBAPP_URL, or.token),
          });
          shWys.appendRow([remId, or.klucz, or.email, new Date()]);
          wyslane.push([remId, or.klucz, or.email, new Date()]);
        }
        if (dokR) shRef.getRange(k + 1, 6).setValue('przypomniano');
        else break;
      }
    }
  } finally {
    lock.releaseLock();
  }
}

/** Podgląd: wysyła na adres konta wiadomość o najnowszym referacie (do sprawdzenia wyglądu). */
function wyslijTest() {
  var adres = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
  var kanal = pobierzKanal_();
  var referaty = kanal.referaty || [];
  var r = referaty[referaty.length - 1];
  if (!r) { Logger.log('Brak referatów w kanale.'); return; }
  var sem = (kanal.seminaria || []).filter(function (s) { return s.id === r.seminarium; })[0];
  var token = '00000000-0000-0000-0000-000000000000';
  var tresc = wiadomoscOReferacie(r, sem, token, kanal.strona, KONFIG);
  var jak = wyslijEmail_({ to: adres, subject: '[TEST] ' + tresc.temat, text: tresc.tekst, html: tresc.html,
    listId: idListy(r.seminarium, kanal.strona), unsubscribeUrl: linkJednymKlikiem(KONFIG.WEBAPP_URL, token) });
  Logger.log('Wysłano podgląd na ' + adres + ' (' + jak + ')');
}

/** Podgląd PL: wysyła na adres konta polską wersję wiadomości o najnowszym referacie. */
function wyslijTestPl() {
  var adres = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
  var kanal = pobierzKanal_();
  var referaty = kanal.referaty || [];
  var r = referaty[referaty.length - 1];
  if (!r) { Logger.log('Brak referatów w kanale.'); return; }
  var sem = (kanal.seminaria || []).filter(function (s) { return s.id === r.seminarium; })[0];
  var token = '00000000-0000-0000-0000-000000000000';
  var tresc = wiadomoscOReferacie(r, sem, token, kanal.strona, KONFIG, 'pl', false);
  var jak = wyslijEmail_({ to: adres, subject: '[TEST PL] ' + tresc.temat, text: tresc.tekst, html: tresc.html, jezyk: 'pl',
    listId: idListy(r.seminarium, kanal.strona), unsubscribeUrl: linkJednymKlikiem(KONFIG.WEBAPP_URL, token) });
  Logger.log('Wysłano podgląd PL na ' + adres + ' (' + jak + ')');
}

/** Podgląd: wysyła na adres konta wiadomość o najnowszym wydarzeniu z kanału (albo przykładowym, gdy kanał go nie ma). */
function wyslijTestWydarzenie() {
  var adres = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
  var kanal = pobierzKanal_();
  var lista = Array.isArray(kanal.wydarzenia) ? kanal.wydarzenia : [];
  var w = lista[lista.length - 1] || {
    uid: 'konf-test', rodzaj: 'konferencja', tytul: 'Wrocław Workshop in Probability (sample)',
    podtytul: 'Sample event - the notifications feed has no events yet', poczatek: '2027-06-14T09:00', koniec: '2027-06-16',
    miejsce: 'Mathematical Institute, pl. Grunwaldzki 2, Wrocław', opis: 'This is a test message.', adres: kanal.strona + '/en/',
  };
  var token = '00000000-0000-0000-0000-000000000000';
  var listaWyd = listaWydarzen(kanal);
  var tresc = wiadomoscOWydarzeniu(w, listaWyd, token, kanal.strona, KONFIG);
  var jak = wyslijEmail_({ to: adres, subject: '[TEST] ' + tresc.temat, text: tresc.tekst, html: tresc.html,
    listId: idListy(listaWyd.id, kanal.strona), unsubscribeUrl: linkJednymKlikiem(KONFIG.WEBAPP_URL, token) });
  Logger.log('Wysłano podgląd wydarzenia na ' + adres + ' (' + jak + ')');
}

/**
 * Porządki (wyzwalacz raz na dobę, ustawia go ustaw()): usuwa niepotwierdzone zapisy, wypisanych i stare wpisy dziennika
 * wysyłek po okresach z KONFIG (polityka prywatności: okres przechowywania). Aktywnych subskrybentów nie rusza.
 */
function porzadki() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var arkusz = arkuszDanych_();
    var dzien = 24 * 3600000, teraz = Date.now();
    var stary = function (data, dni) { return data && teraz - new Date(data).getTime() > dni * dzien; };
    usunWiersze_(arkusz.getSheetByName('Subskrypcje'), function (x) {
      return (x[3] === 'oczekuje' && stary(x[5], KONFIG.USUN_NIEPOTWIERDZONE_PO_DNIACH))
        || (x[3] === 'wypisany' && stary(x[7] || x[5], KONFIG.USUN_WYPISANYCH_PO_DNIACH));
    });
    usunWiersze_(arkusz.getSheetByName('Wyslane'), function (x) { return stary(x[3], KONFIG.USUN_WYSLANE_PO_DNIACH); });
  } finally {
    lock.releaseLock();
  }
}

/** Usuwa wiersze (bez nagłówka), dla których warunek(wiersz) jest prawdziwy; od dołu, żeby nie przesuwać numerów. */
function usunWiersze_(sh, warunek) {
  var w = sh.getDataRange().getValues();
  for (var i = w.length - 1; i >= 1; i--) if (warunek(w[i])) sh.deleteRow(i + 1);
}

/** Liczba aktywnych subskrybentów na seminarium (do dziennika). */
function podsumowanie() {
  var w = arkuszDanych_().getSheetByName('Subskrypcje').getDataRange().getValues().slice(1);
  var ile = {};
  w.forEach(function (x) { if (x[3] === 'aktywny') ile[x[2]] = (ile[x[2]] || 0) + 1; });
  Logger.log(JSON.stringify(ile, null, 1));
  Logger.log('Pozostały dzienny limit wysyłki: ' + MailApp.getRemainingDailyQuota());
}

// ------------------------------------------------------------------ LOGIKA (czyste funkcje, testowalne)
/**
 * Klucz do wykrywania duplikatów. Wielkość liter: wszystkie popularne skrzynki jej nie rozróżniają,
 * więc porównujemy małymi literami. Kropki i dopiski „+coś” ignoruje tylko Gmail (gmail.com /
 * googlemail.com) - w innych domenach (np. uwr.edu.pl, outlook.com) jan.kowalski i jankowalski to
 * mogą być różne skrzynki, więc tam kropek nie usuwamy.
 */
function klucz(email) {
  var s = String(email || '').trim().toLowerCase();
  var at = s.lastIndexOf('@');
  if (at < 1) return s;
  var lokalna = s.slice(0, at);
  var domena = s.slice(at + 1);
  if (domena === 'googlemail.com') domena = 'gmail.com';
  if (domena === 'gmail.com') lokalna = lokalna.split('+')[0].replace(/\./g, '');
  return lokalna + '@' + domena;
}

function poprawnyEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(email);
}

/** Aktywni subskrybenci seminarium, każdy klucz (adres po normalizacji) tylko raz - pierwszy zapisany. */
function odbiorcyListy(wiersze, seminarium) {
  var widziane = {};
  var wynik = [];
  wiersze.forEach(function (x) {
    if (x[2] !== seminarium || x[3] !== 'aktywny') return;
    var k = x[1] || klucz(x[0]);
    if (widziane[k]) return;
    widziane[k] = true;
    wynik.push({ email: String(x[0]), klucz: k, token: String(x[4]), jezyk: x[8] === 'pl' ? 'pl' : 'en' });
  });
  return wynik;
}

/** Porównanie terminów „RRRR-MM-DD[THH:MM]” (czas lokalny Warszawy); data bez godziny = koniec dnia. */
function porownajTermin(a, b) {
  var na = a.length === 10 ? a + 'T23:59' : a.slice(0, 16);
  var nb = b.length === 10 ? b + 'T23:59' : b.slice(0, 16);
  return na < nb ? -1 : na > nb ? 1 : 0;
}

/** Ile godzin pozostało od „terazLokalnie” do „termin” (oba w czasie Warszawy; data bez godziny = 09:00). */
function godzinDoTerminu(termin, terazLokalnie) {
  var parsuj = function (s, domyslnaGodz) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s || '');
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : domyslnaGodz, m[5] ? +m[5] : 0);
  };
  return (parsuj(termin, 9) - parsuj(terazLokalnie, 0)) / 3600000;
}

/** Lista „wydarzenia” (z kanału, gdy ten ją opisuje; inaczej domyślna). */
function listaWydarzen(kanal) {
  var l = (kanal && kanal.lista_wydarzen) || {};
  return {
    id: LISTA_WYDARZEN.id,
    nazwa: l.nazwa || LISTA_WYDARZEN.nazwa,
    nazwa_en: l.nazwa_en || l.nazwa || LISTA_WYDARZEN.nazwa_en,
    adres: l.adres || '',
    adres_pl: l.adres_pl || l.adres || '',
  };
}

/**
 * Referaty i wydarzenia z kanału w jednym formacie: { id, seminarium, termin, tytul, typ, dane }.
 * Wydarzenie: id = uid (akt-…, obr-…, konf-…), seminarium = „wydarzenia”, termin = poczatek.
 * Kanał bez tablicy „wydarzenia” (starsza wersja strony) = tylko referaty.
 */
function pozycjeKanalu(kanal) {
  var wynik = [];
  ((kanal && kanal.referaty) || []).forEach(function (r) {
    if (r && r.id && r.termin) wynik.push({ id: String(r.id), seminarium: r.seminarium, termin: String(r.termin), tytul: r.tytul, typ: 'referat', dane: r });
  });
  var wyd = kanal && Array.isArray(kanal.wydarzenia) ? kanal.wydarzenia : [];
  wyd.forEach(function (w) {
    var id = w && (w.uid || w.id);
    if (!id || !w.poczatek) return;
    wynik.push({ id: String(id), seminarium: LISTA_WYDARZEN.id, termin: String(w.poczatek), tytul: w.tytul, typ: 'wydarzenie', dane: w });
  });
  return wynik;
}

var DNI = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var MIESIACE = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var DNI_PL = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
var MIESIACE_PL = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

/** „2026-10-30T10:15” → „Friday, 30 October 2026, 10:15” (czas lokalny bez przeliczania stref). */
function terminPoAngielsku(termin) {
  var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(termin || '');
  if (!m) return termin;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  var s = DNI[d.getUTCDay()] + ', ' + (+m[3]) + ' ' + MIESIACE[+m[2] - 1] + ' ' + m[1];
  return m[4] ? s + ', ' + m[4] + ':' + m[5] : s;
}

/** „2026-10-30T10:15” → „piątek, 30 października 2026, 10:15”. */
function terminPoPolsku(termin) {
  var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(termin || '');
  if (!m) return termin;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  var s = DNI_PL[d.getUTCDay()] + ', ' + (+m[3]) + ' ' + MIESIACE_PL[+m[2] - 1] + ' ' + m[1];
  return m[4] ? s + ', ' + m[4] + ':' + m[5] : s;
}

function terminWJezyku_(termin, jezyk) {
  return jezyk === 'pl' ? terminPoPolsku(termin) : terminPoAngielsku(termin);
}

/**
 * Termin wydarzenia (EN/PL): pojedynczy, w jednym dniu z godziną końca albo zakres dni.
 */
function zakresTerminow(poczatek, koniec, jezyk) {
  var pl = jezyk === 'pl';
  var mies = pl ? MIESIACE_PL : MIESIACE;
  var a = terminWJezyku_(poczatek, jezyk);
  if (!koniec || koniec === poczatek) return a;
  var re = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;
  var p = re.exec(poczatek || ''), k = re.exec(koniec || '');
  if (!p || !k) return a;
  if (p[1] === k[1] && p[2] === k[2] && p[3] === k[3]) return k[4] && p[4] ? a + '–' + k[4] + ':' + k[5] : a;
  if (!p[4] && !k[4] && p[1] === k[1]) {
    if (p[2] === k[2]) return (+p[3]) + '–' + (+k[3]) + ' ' + mies[+p[2] - 1] + ' ' + p[1];
    return (+p[3]) + ' ' + mies[+p[2] - 1] + ' – ' + (+k[3]) + ' ' + mies[+k[2] - 1] + ' ' + p[1];
  }
  return a + ' – ' + terminWJezyku_(koniec, jezyk);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Tylko http(s) i mailto w linkach (np. „javascript:” z kanału → „#”). */
function bezpiecznyAdres(u) {
  var s = String(u == null ? '' : u).trim();
  return /^(https?:\/\/|mailto:)/i.test(s) ? s : '#';
}

function linkWypisania(strona, token, jezyk) {
  var pref = jezyk === 'pl' ? '/powiadomienia/' : '/en/powiadomienia/';
  return String(strona || '').replace(/\/$/, '') + pref + '?a=wypisz&t=' + encodeURIComponent(token);
}

function linkPotwierdzenia(strona, token, jezyk) {
  var pref = jezyk === 'pl' ? '/powiadomienia/' : '/en/powiadomienia/';
  return String(strona || '').replace(/\/$/, '') + pref + '?a=potwierdz&t=' + encodeURIComponent(token);
}

/** Adres wypisania jednym kliknięciem (RFC 8058) - POST na wdrożenie skryptu; '' gdy WEBAPP_URL nie ustawiono. */
function linkJednymKlikiem(webapp, token) {
  if (!webapp) return '';
  return String(webapp) + (String(webapp).indexOf('?') >= 0 ? '&' : '?') + 'akcja=wypisz&t=' + encodeURIComponent(token);
}

/** Identyfikator listy do nagłówka List-Id (RFC 2919), np. „algebra.powiadomienia.dev.math.uni.wroc.pl”. */
function idListy(id, strona) {
  var host = String(strona || '').replace(/^[a-z]+:\/\//i, '').replace(/[\/:?#].*$/, '').toLowerCase() || 'math.uni.wroc.pl';
  var nazwa = String(id || 'lista').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'lista';
  return nazwa + '.powiadomienia.' + host;
}

// ------------------------------------------------------------------ WYGLĄD (motyw „Założyciele”, dev.math.uni.wroc.pl)
var MOTYW = {
  granat: '#0d1830',     // pasek nagłówka i dolna stopka (.z-pasek, .z-stopka)
  ink: '#131c31',        // nagłówki (--ink)
  body: '#2b3245',       // tekst (--text)
  muted: '#5b6375',      // tekst pomocniczy (--muted)
  paper: '#f4f1ea',      // tło strony (--surface)
  card: '#fcfaf6',       // karta (--bg)
  line: '#e5e0d6',       // cienkie linie (--line)
  nauka: '#03734a',      // Nauka (--nauka-a): seminaria, obrony, konferencje
  instytut: '#845502',   // Instytut (--instytut-a): wydarzenia Instytutu
  instytutLinia: '#e4a550', // jasny bursztyn na granatowym pasku (--instytut-j)
  serif: "Georgia, 'Times New Roman', serif",
  sans: "'Manrope', 'Segoe UI', Helvetica, Arial, sans-serif",
};

/** Sekcja kolorystyczna: 'nauka' (szmaragd) albo 'instytut' (bursztyn). */
function sekcja_(nazwa) {
  return nazwa === 'instytut'
    ? { akcent: MOTYW.instytut, linia: MOTYW.instytutLinia, klasaAkcent: 'txt-inst', przycisk: MOTYW.ink }
    : { akcent: MOTYW.nauka, linia: MOTYW.nauka, klasaAkcent: 'txt-nauka', przycisk: MOTYW.nauka };
}

var STYL_CIEMNY =
  ':root{color-scheme:light dark;supported-color-schemes:light dark;}' +
  'body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}' +
  'table{border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;}img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;}' +
  '@media only screen and (max-width:620px){.px{padding-left:20px !important;padding-right:20px !important;}.h1{font-size:21px !important;}.dt-col{width:54px !important;padding-right:12px !important;}.dt-num{font-size:28px !important;}}' +
  '@media (prefers-color-scheme: dark){' +
  '.bg-page{background:#172032 !important;}' +
  '.bg-card{background:#202a3c !important;border-color:#323b4b !important;}' +
  '.txt-ink{color:#ecf0f7 !important;}' +
  '.txt-body{color:#d1d6df !important;}' +
  '.txt-muted{color:#a5abb7 !important;}' +
  '.txt-nauka{color:#61cb97 !important;}' +
  '.txt-inst{color:#e4a550 !important;}' +
  '.hairline{border-color:#323b4b !important;}' +
  '.lnk{color:#61cb97 !important;}' +
  '}';

var MIESIACE_SKROT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var MIESIACE_SKROT_PL = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

/** Data do lewej kolumny w stylu WierszWydarzenia.astro: { dzien: '22', miesRok: 'Feb 2027' | 'lut 2027' }. */
function dataKolumna_(poczatek, koniec, jezyk) {
  var re = /^(\d{4})-(\d{2})-(\d{2})/;
  var p = re.exec(poczatek || '');
  if (!p) return null;
  var dzien = String(+p[3]);
  var k = re.exec(koniec || '');
  if (k && k[1] === p[1] && k[2] === p[2] && +k[3] !== +p[3]) dzien = (+p[3]) + '-' + (+k[3]);
  var skrot = jezyk === 'pl' ? MIESIACE_SKROT_PL : MIESIACE_SKROT;
  return { dzien: dzien, miesRok: skrot[+p[2] - 1] + ' ' + p[1], szeroki: dzien.length > 2 };
}

/**
 * Wspólny szablon HTML wiadomości w stylu motywu „Założyciele” (dev.math.uni.wroc.pl), PL i EN.
 * Nagłówek: białe logo UWr (cid:uwr-logo, bez tła/ramki) | Instytut / Wydział.
 * Stopka: link wypisania + dolny granatowy pasek jak .z-stopka na stronie.
 */
function szablon_(o, konfig) {
  var pl = o.jezyk === 'pl';
  var linia = o.linia || MOTYW.nauka;
  var maLogo = typeof LOGO_UWR_BIALE_B64 === 'string' && LOGO_UWR_BIALE_B64.length > 0;
  var logoSrc = maLogo ? 'cid:uwr-logo' : (o.strona ? String(o.strona).replace(/\/$/, '') + '/pliki/uwr-logo-biale.png' : '');
  var altLogo = pl ? 'Uniwersytet Wrocławski' : 'University of Wrocław';
  var nazwaInst = pl ? 'Instytut Matematyczny' : 'Mathematical Institute';
  var nazwaWydz = pl ? 'Wydział Matematyki i Informatyki' : 'Faculty of Mathematics and Computer Science';
  var adresStopki = pl ? (konfig.ADRES_POCZTOWY_PL || konfig.ADRES_POCZTOWY) : konfig.ADRES_POCZTOWY;
  var logo = logoSrc
    ? '<td valign="middle" style="padding:0 16px 0 0;"><img src="' + esc(logoSrc) + '" width="118" height="38" alt="' + esc(altLogo) + '" style="display:block;width:118px;height:38px;border:0;outline:none;"></td>' +
      '<td width="1" valign="middle" style="padding:0 16px 0 0;"><div style="width:1px;height:32px;background:#34415a;font-size:0;line-height:0;">&nbsp;</div></td>'
    : '';
  return '<!doctype html><html lang="' + (pl ? 'pl' : 'en') + '" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>' +
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="X-UA-Compatible" content="IE=edge">' +
    '<meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no">' +
    '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">' +
    '<title>' + esc(o.tytulStrony) + '</title>' +
    '<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->' +
    '<style>' + STYL_CIEMNY + '</style></head>' +
    '<body class="bg-page" style="margin:0;padding:0;background:' + MOTYW.paper + ';">' +
    '<div class="preheader" style="display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:' + MOTYW.paper + ';opacity:0;">' + esc(o.zajawka || '') + '</div>' +
    '<table role="presentation" class="bg-page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:' + MOTYW.paper + ';"><tr><td align="center" style="padding:24px 12px;">' +
    '<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->' +
    '<table role="presentation" class="bg-card" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:' + MOTYW.card + ';border:1px solid ' + MOTYW.line + ';font-family:' + MOTYW.sans + ';color:' + MOTYW.body + ';">' +
    // nagłówek: dokładny układ paska z dev.math.uni.wroc.pl (logo UWr | Instytut / Wydział) + cienka linia działu 2 px
    '<tr><td class="px" bgcolor="' + MOTYW.granat + '" style="background:' + MOTYW.granat + ';border-bottom:2px solid ' + linia + ';padding:16px 28px;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' + logo +
    '<td valign="middle"><div style="font-family:' + MOTYW.serif + ';font-size:17px;font-weight:500;line-height:1.2;color:#ffffff;">' + esc(nazwaInst) + '</div>' +
    '<div style="font-family:' + MOTYW.sans + ';font-size:11.5px;line-height:1.35;color:#c9d0de;margin-top:2px;">' + esc(nazwaWydz) + '</div></td>' +
    '</tr></table></td></tr>' +
    // treść
    '<tr><td class="px txt-body" style="padding:30px 28px 22px 28px;font-family:' + MOTYW.sans + ';font-size:15px;line-height:1.65;color:' + MOTYW.body + ';">' + o.tresc + '</td></tr>' +
    // stopka z powodem i linkiem wypisania
    '<tr><td class="px txt-muted hairline" style="padding:18px 28px;font-family:' + MOTYW.sans + ';font-size:12px;line-height:1.6;color:' + MOTYW.muted + ';border-top:1px solid ' + MOTYW.line + ';">' + o.stopka + '</td></tr>' +
    // dolny granatowy pasek jak .z-stopka na stronie
    '<tr><td class="px" bgcolor="' + MOTYW.granat + '" style="background:' + MOTYW.granat + ';padding:11px 28px;font-family:' + MOTYW.sans + ';font-size:11.5px;line-height:1.5;color:#c9d0de;">' + esc(adresStopki) + '</td></tr>' +
    '</table>' +
    '<!--[if mso]></td></tr></table><![endif]-->' +
    '</td></tr></table></body></html>';
}

/** Nagłówek pozycji z lewą kolumną daty (jak .ref w Seminarium.astro i .ww w WierszWydarzenia.astro). */
function blokNaglowkowy_(eyebrow, tytul, podtytulHtml, dataKol, sek) {
  var prawa =
    '<div class="' + sek.klasaAkcent + '" style="font-family:' + MOTYW.sans + ';font-size:12.5px;font-weight:700;line-height:1.4;color:' + sek.akcent + ';">' + esc(eyebrow) + '</div>' +
    '<h1 class="txt-ink h1" style="margin:4px 0 6px 0;font-family:' + MOTYW.serif + ';font-size:24px;font-weight:500;line-height:1.28;letter-spacing:-0.005em;color:' + MOTYW.ink + ';">' + esc(tytul) + '</h1>' +
    (podtytulHtml ? '<div class="txt-body" style="font-family:' + MOTYW.sans + ';font-size:15.5px;line-height:1.45;color:' + MOTYW.body + ';">' + podtytulHtml + '</div>' : '');
  if (!dataKol) return prawa;
  var rozm = dataKol.szeroki ? '24px' : '34px';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td class="dt-col" width="68" valign="top" style="width:68px;padding:2px 18px 0 0;">' +
    '<div class="dt-num ' + sek.klasaAkcent + '" style="font-family:' + MOTYW.serif + ';font-size:' + rozm + ';font-weight:500;line-height:1;color:' + sek.akcent + ';">' + esc(dataKol.dzien) + '</div>' +
    '<div class="txt-muted" style="font-family:' + MOTYW.sans + ';font-size:12px;font-weight:600;line-height:1.3;color:' + MOTYW.muted + ';margin-top:4px;white-space:nowrap;">' + esc(dataKol.miesRok) + '</div>' +
    '</td>' +
    '<td valign="top">' + prawa + '</td>' +
    '</tr></table>';
}

/** Czysta tabela metadanych (When / Where) rozdzielona cienkimi liniami 1 px (bez ciężkich kolorowych ramek). */
function tabelaMeta_(wiersze) {
  var aktywne = wiersze.filter(function (w) { return w[1]; });
  if (!aktywne.length) return '';
  var tr = aktywne.map(function (w, i) {
    var pt = i === 0 ? '0' : '6px';
    return '<tr><td width="66" valign="top" class="txt-muted" style="width:66px;padding:' + pt + ' 12px 0 0;font-family:' + MOTYW.sans + ';font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;line-height:1.65;color:' + MOTYW.muted + ';">' + esc(w[0]) + '</td>' +
      '<td valign="top" class="txt-ink" style="padding:' + pt + ' 0 0 0;font-family:' + MOTYW.sans + ';font-size:14.5px;line-height:1.55;color:' + MOTYW.ink + ';">' + esc(w[1]) + '</td></tr>';
  }).join('');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="hairline" style="margin:22px 0;border-top:1px solid ' + MOTYW.line + ';border-bottom:1px solid ' + MOTYW.line + ';">' +
    '<tr><td style="padding:14px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + tr + '</table></td></tr></table>';
}

/** Przycisk jak .pw-wiersz button w Seminarium.astro: kwadratowy (border-radius: 0), z opcjonalnym linkiem .ics obok. */
function przycisk_(adres, tekst, kolor, icsAdres, icsTekst) {
  var ics = icsAdres
    ? '<td valign="middle" style="padding:0 0 0 18px;"><a class="lnk" href="' + esc(bezpiecznyAdres(icsAdres)) + '" target="_blank" style="font-family:' + MOTYW.sans + ';font-size:13.5px;font-weight:600;color:' + MOTYW.nauka + ';text-decoration:underline;white-space:nowrap;">' + esc(icsTekst || 'Add to calendar (.ics)') + '</a></td>'
    : '';
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 16px 0;"><tr>' +
    '<td align="center" bgcolor="' + kolor + '" style="background:' + kolor + ';mso-padding-alt:10px 20px;">' +
    '<a href="' + esc(bezpiecznyAdres(adres)) + '" target="_blank" style="display:inline-block;padding:10px 20px;font-family:' + MOTYW.sans + ';font-size:14px;font-weight:600;line-height:1.25;color:#ffffff;text-decoration:none;">' + esc(tekst) + '</a>' +
    '</td>' + ics + '</tr></table>';
}

function akapity_(tekst) {
  return '<p class="txt-body" style="margin:0 0 12px 0;font-size:15px;line-height:1.65;color:' + MOTYW.body + ';">' +
    esc(tekst).replace(/\n{2,}/g, '</p><p class="txt-body" style="margin:0 0 12px 0;font-size:15px;line-height:1.65;color:' + MOTYW.body + ';">').replace(/\n/g, '<br>') + '</p>';
}

function podtytulSekcji_(tekst) {
  return '<div class="txt-muted" style="font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:' + MOTYW.muted + ';margin:0 0 8px 0;">' + esc(tekst) + '</div>';
}

/** Stopka: dlaczego adresat dostał wiadomość + wyraźny link wypisania (PL / EN). */
function stopkaWypisania_(powodHtml, wypisz, jezyk) {
  if (jezyk === 'pl') {
    return 'Otrzymujesz tę wiadomość, ponieważ zapisałeś się na ' + powodHtml + ' na stronie Instytutu Matematycznego Uniwersytetu Wrocławskiego. ' +
      'Aby zrezygnować, <a class="lnk" href="' + esc(wypisz) + '" style="color:' + MOTYW.nauka + ';font-weight:600;text-decoration:underline;">wypisz się tutaj</a>.';
  }
  return 'You are receiving this email because you subscribed to ' + powodHtml + ' on the website of the Mathematical Institute, University of Wrocław. ' +
    'To stop receiving these messages, <a class="lnk" href="' + esc(wypisz) + '" style="color:' + MOTYW.nauka + ';font-weight:600;text-decoration:underline;">unsubscribe here</a>.';
}

/** Treść powiadomienia o referacie (PL / EN, opcjonalnie przypomnienie): { temat, html, tekst }. */
function wiadomoscOReferacie(r, sem, token, strona, konfig, jezyk, przypomnienie) {
  var pl = jezyk === 'pl';
  var j = pl ? 'pl' : 'en';
  var sek = sekcja_('nauka');
  var nazwaSem = pl ? ((sem && sem.nazwa) || r.seminarium) : ((sem && sem.nazwa_en) || r.seminarium);
  var kiedy = terminWJezyku_(r.termin, j);
  var salaRaw = pl ? (r.sala_pl || r.sala || '') : (r.sala || '');
  var gdzie = salaRaw ? salaRaw.charAt(0).toUpperCase() + salaRaw.slice(1) : '';
  var gdziePelne = gdzie ? gdzie + (pl ? ', Instytut Matematyczny, pl. Grunwaldzki 2' : ', Mathematical Institute, pl. Grunwaldzki 2') : '';
  var afil = pl ? (r.afiliacja_pl || r.afiliacja || '') : (r.afiliacja || '');
  var prelegentTekst = r.prelegent + (afil ? ' (' + afil + ')' : '');
  var prelegentHtml = '<strong class="txt-ink" style="color:' + MOTYW.ink + ';font-weight:600;">' + esc(r.prelegent) + '</strong>' +
    (afil ? ' <span class="txt-muted" style="color:' + MOTYW.muted + ';">(' + esc(afil) + ')</span>' : '');
  var streszcz = pl ? (r.streszczenie_pl || r.streszczenie || '') : (r.streszczenie || '');
  var adres = pl ? (r.adres_pl || r.adres) : r.adres;
  var wypisz = linkWypisania(strona, token, j);
  var prefTemat = przypomnienie ? (pl ? 'Przypomnienie: ' : 'Reminder: ') : '';
  var prefEyebrow = przypomnienie ? (pl ? 'Przypomnienie · ' : 'Reminder · ') : '';
  var temat = prefTemat + nazwaSem + ': ' + r.prelegent + ' - ' + r.tytul;
  var tresc =
    blokNaglowkowy_(prefEyebrow + (pl ? 'Seminarium · ' : 'Seminar · ') + nazwaSem, r.tytul, prelegentHtml, dataKolumna_(r.termin, '', j), sek) +
    tabelaMeta_([[pl ? 'Kiedy' : 'When', kiedy], [pl ? 'Gdzie' : 'Where', gdziePelne]]) +
    (streszcz ? podtytulSekcji_(pl ? 'Streszczenie' : 'Abstract') + akapity_(streszcz) : '') +
    przycisk_(adres, pl ? 'Szczegóły referatu na stronie →' : 'Talk details on the website →', sek.przycisk, r.ics, pl ? 'Dodaj do kalendarza (.ics)' : 'Add to calendar (.ics)') +
    '<p class="txt-muted" style="margin:0;font-size:14px;color:' + MOTYW.muted + ';">' + (pl ? 'Zapraszamy wszystkich zainteresowanych.' : 'Everyone is welcome.') + '</p>';
  var stopka = stopkaWypisania_(
    pl ? 'powiadomienia o seminarium <strong>' + esc(nazwaSem) + '</strong>' : 'notifications about the <strong>' + esc(nazwaSem) + '</strong> seminar',
    wypisz, j
  );
  var html = szablon_({ tytulStrony: temat, zajawka: kiedy + ' - ' + prelegentTekst, tresc: tresc, stopka: stopka, strona: strona, linia: sek.linia, jezyk: j }, konfig);
  var adresStopki = pl ? (konfig.ADRES_POCZTOWY_PL || konfig.ADRES_POCZTOWY) : konfig.ADRES_POCZTOWY;
  var tekst = (przypomnienie ? (pl ? 'PRZYPOMNIENIE · ' : 'REMINDER · ') : '') + (pl ? 'SEMINARIUM · ' : 'SEMINAR · ') + nazwaSem + '\n\n' +
    r.tytul + '\n' + prelegentTekst + '\n\n' +
    (pl ? 'Kiedy: ' : 'When: ') + kiedy + (gdzie ? '\n' + (pl ? 'Gdzie: ' : 'Where: ') + gdziePelne : '') +
    (streszcz ? '\n\n' + (pl ? 'Streszczenie:\n' : 'Abstract:\n') + streszcz : '') +
    '\n\n' + (pl ? 'Szczegóły: ' : 'Details: ') + adres +
    (r.ics ? '\n' + (pl ? 'Kalendarz (.ics): ' : 'Calendar (.ics): ') + r.ics : '') +
    '\n\n' + (pl ? 'Zapraszamy wszystkich zainteresowanych.' : 'Everyone is welcome.') + '\n\n---\n' +
    (pl ? 'Otrzymujesz tę wiadomość, ponieważ zapisałeś się na powiadomienia o seminarium ' + nazwaSem + '.\nWypisz się: '
      : 'You are receiving this email because you subscribed to notifications about the ' + nazwaSem + ' seminar.\nUnsubscribe: ') +
    wypisz + '\n' + adresStopki;
  return { temat: temat, html: html, tekst: tekst };
}

var RODZAJE_WYDARZEN = {
  konferencja: { etykieta: 'Conference', etykieta_pl: 'Konferencja', sekcja: 'nauka', przycisk: 'Conference details →', przycisk_pl: 'Szczegóły konferencji →' },
  obrona: { etykieta: 'PhD Defence', etykieta_pl: 'Obrona doktorska', sekcja: 'nauka', przycisk: 'Defence details →', przycisk_pl: 'Szczegóły obrony →' },
  wydarzenie: { etykieta: 'Institute Event', etykieta_pl: 'Wydarzenie Instytutu', sekcja: 'instytut', przycisk: 'Event details on the website →', przycisk_pl: 'Szczegóły wydarzenia na stronie →' },
};

/**
 * Treść powiadomienia o wydarzeniu (PL / EN, opcjonalnie przypomnienie): { temat, html, tekst }.
 */
function wiadomoscOWydarzeniu(w, lista, token, strona, konfig, jezyk, przypomnienie) {
  var pl = jezyk === 'pl';
  var j = pl ? 'pl' : 'en';
  var typ = RODZAJE_WYDARZEN[w.rodzaj] || RODZAJE_WYDARZEN.wydarzenie;
  var sek = sekcja_(typ.sekcja);
  var etyk = pl ? typ.etykieta_pl : typ.etykieta;
  var nazwaListy = pl ? ((lista && lista.nazwa) || LISTA_WYDARZEN.nazwa) : ((lista && lista.nazwa_en) || LISTA_WYDARZEN.nazwa_en);
  var tytul = pl ? (w.tytul_pl || w.tytul) : w.tytul;
  var podtytul = pl ? (w.podtytul_pl || w.podtytul || '') : (w.podtytul || '');
  var kiedy = zakresTerminow(w.poczatek, w.koniec, j);
  var gdzie = String(pl ? (w.miejsce_pl || w.miejsce || '') : (w.miejsce || ''));
  var opis = pl ? (w.opis_pl || w.opis || '') : (w.opis || '');
  var adres = pl ? (w.adres_pl || w.adres || '') : (w.adres || '');
  var wypisz = linkWypisania(strona, token, j);
  var prefTemat = przypomnienie ? (pl ? 'Przypomnienie: ' : 'Reminder: ') : '';
  var prefEyebrow = przypomnienie ? (pl ? 'Przypomnienie · ' : 'Reminder · ') : '';
  var temat = prefTemat + etyk + ': ' + tytul;
  var tresc =
    blokNaglowkowy_(prefEyebrow + etyk, tytul, podtytul ? esc(podtytul) : '', dataKolumna_(w.poczatek, w.koniec, j), sek) +
    tabelaMeta_([[pl ? 'Kiedy' : 'When', kiedy], [pl ? 'Gdzie' : 'Where', gdzie]]) +
    (opis ? akapity_(opis) : '') +
    (adres ? przycisk_(adres, pl ? typ.przycisk_pl : typ.przycisk, sek.przycisk, w.ics, pl ? 'Dodaj do kalendarza (.ics)' : 'Add to calendar (.ics)') : '') +
    '<p class="txt-muted" style="margin:0;font-size:14px;color:' + MOTYW.muted + ';">' + (pl ? 'Zapraszamy wszystkich zainteresowanych.' : 'Everyone is welcome.') + '</p>';
  var stopka = stopkaWypisania_(
    pl ? 'powiadomienia z listy <strong>' + esc(nazwaListy) + '</strong>' : '<strong>' + esc(nazwaListy) + '</strong> notifications',
    wypisz, j
  );
  var html = szablon_({ tytulStrony: temat, zajawka: kiedy + (gdzie ? ' - ' + gdzie : ''), tresc: tresc, stopka: stopka, strona: strona, linia: sek.linia, jezyk: j }, konfig);
  var adresStopki = pl ? (konfig.ADRES_POCZTOWY_PL || konfig.ADRES_POCZTOWY) : konfig.ADRES_POCZTOWY;
  var tekst = (przypomnienie ? (pl ? 'PRZYPOMNIENIE · ' : 'REMINDER · ') : '') + etyk.toUpperCase() + '\n\n' +
    tytul + (podtytul ? '\n' + podtytul : '') + '\n\n' +
    (pl ? 'Kiedy: ' : 'When: ') + kiedy + (gdzie ? '\n' + (pl ? 'Gdzie: ' : 'Where: ') + gdzie : '') +
    (opis ? '\n\n' + opis : '') + (adres ? '\n\n' + (pl ? 'Szczegóły: ' : 'Details: ') + adres : '') +
    (w.ics ? '\n' + (pl ? 'Kalendarz (.ics): ' : 'Calendar (.ics): ') + w.ics : '') +
    '\n\n' + (pl ? 'Zapraszamy wszystkich zainteresowanych.' : 'Everyone is welcome.') + '\n\n---\n' +
    (pl ? 'Otrzymujesz tę wiadomość, ponieważ zapisałeś się na powiadomienia z listy ' + nazwaListy + '.\nWypisz się: '
      : 'You are receiving this email because you subscribed to ' + nazwaListy + ' notifications.\nUnsubscribe: ') +
    wypisz + '\n' + adresStopki;
  return { temat: temat, html: html, tekst: tekst };
}

/** Opis subskrypcji do wiadomości potwierdzających: seminarium albo lista wydarzeń (PL / EN). */
function opisSubskrypcji_(sem, html, jezyk) {
  var pl = jezyk === 'pl';
  var nazwa = pl ? ((sem && (sem.nazwa || sem.nazwa_en || sem.id)) || '') : ((sem && (sem.nazwa_en || sem.nazwa || sem.id)) || '');
  var n = html ? '<strong>' + esc(nazwa) + '</strong>' : nazwa;
  if (pl) {
    return sem && sem.id === LISTA_WYDARZEN.id ? 'wiadomości o każdym nowym wydarzeniu z listy ' + n : 'wiadomości o każdym nowym referacie seminarium ' + n;
  }
  return sem && sem.id === LISTA_WYDARZEN.id ? 'an email about every new event in the ' + n + ' list' : 'an email about every new talk in the ' + n + ' seminar';
}

/** Wiadomość z linkiem potwierdzającym zapis (PL / EN): { temat, html, tekst }. Transakcyjna - bez List-Unsubscribe. */
function wiadomoscPotwierdzajaca(sem, token, strona, konfig, jezyk) {
  var pl = jezyk === 'pl';
  var j = pl ? 'pl' : 'en';
  var sek = sekcja_('nauka');
  var link = linkPotwierdzenia(strona, token, j);
  var nazwa = pl ? (sem.nazwa || sem.nazwa_en) : (sem.nazwa_en || sem.nazwa);
  var temat = pl
    ? 'Potwierdź zapis: ' + nazwa + ' - powiadomienia'
    : 'Please confirm: ' + nazwa + (sem.id === LISTA_WYDARZEN.id ? ' notifications' : ' seminar notifications');
  var tresc =
    blokNaglowkowy_(pl ? 'Powiadomienia e-mail' : 'Email notifications', pl ? 'Potwierdź zapis na powiadomienia' : 'Confirm your subscription', '', null, sek) +
    '<p class="txt-body" style="margin:12px 0 0 0;font-size:15px;line-height:1.65;color:' + MOTYW.body + ';">' +
    (pl ? 'Ktoś (mamy nadzieję, że Ty) poprosił o ' + opisSubskrypcji_(sem, true, 'pl') + ' w Instytucie Matematycznym Uniwersytetu Wrocławskiego.'
      : 'Someone (hopefully you) asked to receive ' + opisSubskrypcji_(sem, true, 'en') + ' at the Mathematical Institute, University of Wrocław.') + '</p>' +
    przycisk_(link, pl ? 'Tak, zapisz mnie' : 'Yes, subscribe me', sek.przycisk) +
    '<p class="txt-muted" style="margin:0;font-size:14px;line-height:1.6;color:' + MOTYW.muted + ';">' +
    (pl ? 'Jeśli to nie Ty wysłałeś zgłoszenie, zignoruj tę wiadomość - Twój adres nie zostanie dodany do listy.'
      : 'If you did not ask for this, simply ignore this message - you will not be added to the list.') + '</p>';
  var stopka = pl
    ? 'To jednorazowa wiadomość wysłana po wpisaniu tego adresu w formularzu powiadomień na stronie Instytutu Matematycznego UWr. Bez potwierdzenia nie wyślemy kolejnych wiadomości.'
    : 'This is a one-time message sent because this address was entered in the notification form on the website of the Mathematical Institute, University of Wrocław. No further emails will be sent unless you confirm.';
  var html = szablon_({ tytulStrony: temat, zajawka: pl ? 'Jedno kliknięcie, aby potwierdzić zapis.' : 'One click to confirm your subscription.', tresc: tresc, stopka: stopka, strona: strona, linia: sek.linia, jezyk: j }, konfig);
  var adresStopki = pl ? (konfig.ADRES_POCZTOWY_PL || konfig.ADRES_POCZTOWY) : konfig.ADRES_POCZTOWY;
  var tekst = (pl ? 'Potwierdź zapis na powiadomienia\n\nKtoś (mamy nadzieję, że Ty) poprosił o ' + opisSubskrypcji_(sem, false, 'pl') + ' w Instytucie Matematycznym Uniwersytetu Wrocławskiego.\n\nPotwierdź: ' + link + '\n\nJeśli to nie Ty, zignoruj tę wiadomość.'
    : 'Confirm your subscription\n\nSomeone (hopefully you) asked to receive ' + opisSubskrypcji_(sem, false, 'en') + ' at the Mathematical Institute, University of Wrocław.\n\nConfirm: ' + link + '\n\nIf you did not ask for this, simply ignore this message.') +
    '\n\n' + adresStopki;
  return { temat: temat, html: html, tekst: tekst };
}

/** Powitanie (przy wyłączonym podwójnym potwierdzeniu, PL / EN): { temat, html, tekst }. */
function wiadomoscPowitalna(sem, token, strona, konfig, jezyk) {
  var pl = jezyk === 'pl';
  var j = pl ? 'pl' : 'en';
  var sek = sekcja_('nauka');
  var wypisz = linkWypisania(strona, token, j);
  var nazwa = pl ? (sem.nazwa || sem.nazwa_en) : (sem.nazwa_en || sem.nazwa);
  var adresStrony = pl ? (sem.adres_pl || sem.adres) : sem.adres;
  var temat = pl ? 'Zapisano: ' + nazwa + ' - powiadomienia' : 'Subscribed: ' + nazwa + (sem.id === LISTA_WYDARZEN.id ? ' notifications' : ' seminar notifications');
  var tresc =
    blokNaglowkowy_(pl ? 'Powiadomienia e-mail' : 'Email notifications', pl ? 'Zapis jest aktywny' : 'You are subscribed', '', null, sek) +
    '<p class="txt-body" style="margin:12px 0 0 0;font-size:15px;line-height:1.65;color:' + MOTYW.body + ';">' +
    (pl ? 'Od teraz będziesz otrzymywać ' + opisSubskrypcji_(sem, true, 'pl') + ' w Instytucie Matematycznym Uniwersytetu Wrocławskiego.'
      : 'From now on you will receive ' + opisSubskrypcji_(sem, true, 'en') + ' at the Mathematical Institute, University of Wrocław.') + '</p>' +
    (adresStrony ? przycisk_(adresStrony, pl ? 'Przejdź na stronę →' : 'Visit the page →', sek.przycisk) : '');
  var stopka = stopkaWypisania_(pl ? 'powiadomienia <strong>' + esc(nazwa) + '</strong>' : '<strong>' + esc(nazwa) + '</strong> notifications', wypisz, j);
  var html = szablon_({ tytulStrony: temat, zajawka: pl ? 'Twoja subskrypcja jest aktywna.' : 'Your subscription is active.', tresc: tresc, stopka: stopka, strona: strona, linia: sek.linia, jezyk: j }, konfig);
  var adresStopki = pl ? (konfig.ADRES_POCZTOWY_PL || konfig.ADRES_POCZTOWY) : konfig.ADRES_POCZTOWY;
  var tekst = (pl ? 'Zapis jest aktywny\n\nOd teraz będziesz otrzymywać ' + opisSubskrypcji_(sem, false, 'pl') + ' w Instytucie Matematycznym Uniwersytetu Wrocławskiego.\n\nWypisz się: '
    : 'You are subscribed\n\nFrom now on you will receive ' + opisSubskrypcji_(sem, false, 'en') + ' at the Mathematical Institute, University of Wrocław.\n\nUnsubscribe: ') +
    wypisz + '\n' + adresStopki;
  return { temat: temat, html: html, tekst: tekst };
}

// ------------------------------------------------------------------ MIME (RFC 2822 / 2047 / 2369 / 8058) - czyste funkcje
var BASE64_ZNAKI = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bajtyUtf8_(s) {
  var out = [];
  s = String(s == null ? '' : s);
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      var d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** Base64 (RFC 4648) z tekstu w UTF-8. */
function base64Utf8_(s) {
  var b = bajtyUtf8_(s), n = b.length, out = '';
  for (var i = 0; i < n; i += 3) {
    var v = (b[i] << 16) | ((i + 1 < n ? b[i + 1] : 0) << 8) | (i + 2 < n ? b[i + 2] : 0);
    out += BASE64_ZNAKI.charAt((v >> 18) & 63) + BASE64_ZNAKI.charAt((v >> 12) & 63) +
      (i + 1 < n ? BASE64_ZNAKI.charAt((v >> 6) & 63) : '=') + (i + 2 < n ? BASE64_ZNAKI.charAt(v & 63) : '=');
  }
  return out;
}

/** Nagłówek z polskimi znakami → słowa zakodowane RFC 2047 (=?UTF-8?B?…?=), każde ≤ 75 znaków, bez dzielenia znaków. */
function kodujNaglowek_(s) {
  s = String(s == null ? '' : s);
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  var slowa = [], kawalek = '', bajty = 0;
  Array.from(s).forEach(function (znak) {
    var dl = bajtyUtf8_(znak).length;
    if (bajty + dl > 45 && kawalek) { slowa.push(kawalek); kawalek = ''; bajty = 0; }
    kawalek += znak; bajty += dl;
  });
  if (kawalek) slowa.push(kawalek);
  return slowa.map(function (w) { return '=?UTF-8?B?' + base64Utf8_(w) + '?='; }).join('\r\n ');
}

/** Data w formacie RFC 2822 (UTC), np. „Mon, 28 Dec 2026 09:05:00 +0000”. */
function dataRfc2822_(d) {
  var dni = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var mies = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var dw = function (x) { return (x < 10 ? '0' : '') + x; };
  return dni[d.getUTCDay()] + ', ' + dw(d.getUTCDate()) + ' ' + mies[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ' ' +
    dw(d.getUTCHours()) + ':' + dw(d.getUTCMinutes()) + ':' + dw(d.getUTCSeconds()) + ' +0000';
}

/**
 * Buduje wiadomość RFC 2822 multipart/alternative (text/plain + text/html, UTF-8, base64).
 * opts: { from, fromName?, to, replyTo?, subject, text, html, date?, listId?, unsubscribeUrl?, boundary? }.
 * unsubscribeUrl (…/exec?akcja=wypisz&t=…) dodaje List-Unsubscribe + List-Unsubscribe-Post (RFC 8058, wymóg Gmaila/Yahoo
 * dla wysyłek masowych). Wiadomości transakcyjne (potwierdzenie zapisu) wysyłamy bez unsubscribeUrl.
 */
function zbudujMime_(opts) {
  var czysc = function (s) { return String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim(); }; // ochrona przed wstrzyknięciem nagłówków
  var granica = czysc(opts.boundary) || ('=_IMUWr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12));
  var zawin = function (b64) { return (b64.match(/.{1,76}/g) || ['']).join('\r\n'); };
  var nadawca = czysc(opts.from);
  var replyTo = czysc(opts.replyTo);
  var h = [];
  h.push('From: ' + (opts.fromName ? kodujNaglowek_(czysc(opts.fromName)) + ' <' + nadawca + '>' : nadawca));
  h.push('To: ' + czysc(opts.to));
  if (replyTo) h.push('Reply-To: ' + replyTo);
  h.push('Subject: ' + kodujNaglowek_(czysc(opts.subject)));
  h.push('Date: ' + dataRfc2822_(opts.date || new Date()));
  h.push('MIME-Version: 1.0');
  h.push('Auto-Submitted: auto-generated');
  if (opts.listId || opts.unsubscribeUrl) h.push('Precedence: bulk');
  if (opts.listId) h.push('List-Id: <' + czysc(opts.listId).replace(/[<>\s]/g, '') + '>');
  if (opts.unsubscribeUrl) {
    var lu = '<' + czysc(opts.unsubscribeUrl).replace(/[<>\s]/g, '') + '>';
    if (replyTo) lu += ', <mailto:' + replyTo.replace(/[<>\s]/g, '') + '?subject=unsubscribe>';
    h.push('List-Unsubscribe: ' + lu);
    h.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
  }
  var obrazki = Array.isArray(opts.inlineImages) ? opts.inlineImages : [];
  if (obrazki.length) {
    var rel = '=_IMUWrRel_' + granica.slice(8);
    h.push('Content-Type: multipart/related; type="multipart/alternative"; boundary="' + rel + '"');
    var czesciRel = [
      '',
      'This is a multi-part message in MIME format.',
      '--' + rel,
      'Content-Type: multipart/alternative; boundary="' + granica + '"',
      '',
      '--' + granica,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      zawin(base64Utf8_(opts.text || '')),
      '--' + granica,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      zawin(base64Utf8_(opts.html || '')),
      '--' + granica + '--',
    ];
    obrazki.forEach(function (img) {
      czesciRel.push(
        '--' + rel,
        'Content-Type: ' + czysc(img.mimeType || 'image/png') + '; name="' + czysc(img.filename || 'logo.png') + '"',
        'Content-Transfer-Encoding: base64',
        'Content-ID: <' + czysc(img.cid) + '>',
        'Content-Disposition: inline; filename="' + czysc(img.filename || 'logo.png') + '"',
        '',
        zawin(String(img.base64 || '').replace(/\s+/g, ''))
      );
    });
    czesciRel.push('--' + rel + '--', '');
    return h.concat(czesciRel).join('\r\n');
  }
  h.push('Content-Type: multipart/alternative; boundary="' + granica + '"');
  var czesci = [
    '',
    'This is a multi-part message in MIME format.',
    '--' + granica,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    zawin(base64Utf8_(opts.text || '')),
    '--' + granica,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    zawin(base64Utf8_(opts.html || '')),
    '--' + granica + '--',
    '',
  ];
  return h.concat(czesci).join('\r\n');
}

// ------------------------------------------------------------------ POMOCNICZE (Google)
function gmailDostepny_() {
  return typeof Gmail !== 'undefined' && !!Gmail && !!Gmail.Users && !!Gmail.Users.Messages;
}

/**
 * Wysyła wiadomość. Z usługą zaawansowaną Gmail: surowy MIME (zbudujMime_) z nagłówkami List-Id / List-Unsubscribe /
 * Auto-Submitted przez Gmail.Users.Messages.send. Bez niej (albo przy błędzie Gmail API): MailApp.sendEmail.
 * opts: { to, subject, text, html, replyTo?, listId?, unsubscribeUrl? }. Zwraca 'gmail' albo 'mailapp'.
 */
function wyslijEmail_(opts) {
  var replyTo = opts.replyTo !== undefined ? opts.replyTo : (KONFIG.ODPOWIEDZ_DO || '');
  var nadawca = opts.jezyk === 'pl' ? (KONFIG.NADAWCA_PL || KONFIG.NADAWCA) : KONFIG.NADAWCA;
  var maLogo = typeof LOGO_UWR_BIALE_B64 === 'string' && LOGO_UWR_BIALE_B64.length > 0 && String(opts.html || '').indexOf('cid:uwr-logo') >= 0;
  var inlineList = maLogo ? [{ cid: 'uwr-logo', mimeType: 'image/png', filename: 'uwr-logo.png', base64: LOGO_UWR_BIALE_B64 }] : [];
  if (gmailDostepny_()) {
    try {
      var mime = zbudujMime_({
        from: Session.getEffectiveUser().getEmail(), fromName: nadawca, to: opts.to, replyTo: replyTo,
        subject: opts.subject, text: opts.text, html: opts.html, listId: opts.listId, unsubscribeUrl: opts.unsubscribeUrl,
        inlineImages: inlineList,
      });
      Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(mime) }, 'me');
      return 'gmail';
    } catch (err) {
      console.warn('Gmail API: ' + (err && err.message ? err.message : err) + ' - wysyłka przez MailApp');
    }
  }
  var mailOpts = { to: opts.to, subject: opts.subject, body: opts.text, htmlBody: opts.html, name: nadawca, replyTo: replyTo || undefined };
  if (maLogo) mailOpts.inlineImages = { 'uwr-logo': Utilities.newBlob(Utilities.base64Decode(LOGO_UWR_BIALE_B64), 'image/png', 'uwr-logo.png') };
  MailApp.sendEmail(mailOpts);
  return 'mailapp';
}

function wyslijPotwierdzenie_(email, sem, token, strona, jezyk) {
  // wiadomość transakcyjna (podwójne potwierdzenie) - celowo bez List-Id i List-Unsubscribe
  var t = wiadomoscPotwierdzajaca(sem, token, strona, KONFIG, jezyk);
  wyslijEmail_({ to: email, subject: t.temat, text: t.tekst, html: t.html, jezyk: jezyk });
}

function wyslijPowitanie_(email, sem, token, strona, jezyk) {
  // przy wyłączonym potwierdzaniu: krótka informacja z linkiem do wypisania (HTML + tekst, wspólny szablon)
  var t = wiadomoscPowitalna(sem, token, strona, KONFIG, jezyk);
  wyslijEmail_({ to: email, subject: t.temat, text: t.tekst, html: t.html, jezyk: jezyk,
    listId: idListy(sem.id, strona), unsubscribeUrl: linkJednymKlikiem(KONFIG.WEBAPP_URL, token) });
}

function arkuszDanych_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('ARKUSZ');
  var ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(ARKUSZ_NAZWA);
    props.setProperty('ARKUSZ', ss.getId());
  }
  Object.keys(NAGLOWKI).forEach(function (nazwa) {
    var sh = ss.getSheetByName(nazwa) || ss.insertSheet(nazwa);
    if (sh.getLastRow() === 0) { sh.appendRow(NAGLOWKI[nazwa]); sh.setFrozenRows(1); }
  });
  var domyslny = ss.getSheetByName('Arkusz1') || ss.getSheetByName('Sheet1');
  if (domyslny && ss.getSheets().length > 1) ss.deleteSheet(domyslny);
  return ss;
}

function pobierzKanal_() {
  var odp = UrlFetchApp.fetch(KONFIG.KANAL + '?t=' + Date.now(), { muteHttpExceptions: true });
  if (odp.getResponseCode() !== 200) throw new Error('Nie udało się pobrać ' + KONFIG.KANAL + ': HTTP ' + odp.getResponseCode());
  var dane = JSON.parse(odp.getContentText());
  if (!dane.strona) dane.strona = KONFIG.KANAL.replace(/\/seminaria\/powiadomienia\.json.*$/, '');
  if (!Array.isArray(dane.seminaria)) dane.seminaria = [];
  if (!Array.isArray(dane.referaty)) dane.referaty = [];
  return dane;
}

/** Seminarium (albo lista „wydarzenia”, gdy kanał ma wydarzenia) po identyfikatorze; null gdy nie ma. */
function seminariumZKanalu_(id) {
  var cache = CacheService.getScriptCache();
  var lista = cache.get('seminaria');
  if (!lista) {
    var kanal = pobierzKanal_();
    var listy = (kanal.seminaria || []).slice();
    if (Array.isArray(kanal.wydarzenia)) listy.push(listaWydarzen(kanal));
    lista = JSON.stringify(listy);
    cache.put('seminaria', lista, 600);
  }
  return JSON.parse(lista).filter(function (s) { return s.id === id; })[0] || null;
}

function wartosciKolumny_(sh, kol) {
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, kol, n - 1, 1).getValues().map(function (x) { return x[0]; });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

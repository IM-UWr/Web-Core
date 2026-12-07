// Strona główna: okładka i Szybki dostęp (zlecenie 23, punkt 2 — telefon, tablet i komputer; zastępuje zlecenie 11, zalecenie 20
// oraz zlecenie 21, punkty 3 i 9).
// Dwa stany: okładka (strona się nie przewija) albo Szybki dostęp (okładki nie ma w układzie — html.bez-okladki — zwykłe przewijanie).
// - Dotyk (telefon, tablet): z okładki na Szybki dostęp „na próg” — palec przesuwa okładkę i treść Szybkiego dostępu z oporem
//   (--z-opor; za progiem połowa oporu), strzałka jaśnieje i podjeżdża (--z-postep), za progiem obraca grot w górę. Próg:
//   --z-prog × wysokość okna drogi palca; prędkość się nie liczy. Puszczenie za progiem — odjazd do końca, przed progiem — powrót.
// - Komputer (decyzja 6.11, 17:14): na okładce kółko, gładzik i klawisze przewijania nie robią nic — przejście tylko kliknięciem.
// - Wszędzie od razu: strzałka i liczby nad nią (klik / stuknięcie / Enter), fokus z klawiatury lub czytnika w Szybkim dostępie.
// - Z Szybkiego dostępu na okładkę: tylko link do strony głównej w pasku (telefon: nazwa Instytutu, komputer: znak z nazwą) — strona
//   na górę, okładka zjeżdża. Przewijanie w górę kończy się na górze Szybkiego dostępu; klawisze w górę też nie wracają.
// - Historia: znacznik zBezOkladki w history.state; „wstecz” i odświeżenie wracają tam, skąd się wyszło (skrypt w linii w Okladka.astro
//   chowa okładkę przed pierwszym układem), położenie odtwarza przeglądarka. Nowe wejście — okładka.
// - Przewinięcie „z zewnątrz” na okładce: pasek przewijania myszą — z powrotem na okładkę; szukanie, czytnik ekranu, kotwica —
//   w spoczynku od połowy drogi Szybki dostęp, wcześniej z powrotem na okładkę.
// - Okładka nie mieści się w oknie (bardzo niskie okno, telefon w poziomie): bez progu, zwykłe przewijanie; okładka chowa się dopiero
//   na krawędzi Szybkiego dostępu, w spoczynku.
// - Na okładce touch-action: pinch-zoom (klasa html.z-prog, zalozyciele-strony.css), więc bez JS przewija się zwyczajnie.
//   Nasłuchy dotyku pasywne. Kółko: nasłuch niepasywny tylko na tej stronie (zatrzymuje przewijanie okładki).
// - prefers-reduced-motion: przesunięcie za palcem zostaje, przejścia natychmiastowe.
// Liczby nad strzałką (zalecenie 15): odjazd i krótkie (1,6 s) podświetlenie kolumny.
// Pasek adresu przeglądarki (zlecenie 73, analiza: claude/pasek-adresu-okladka.md). Firefox na Androidzie chowa i wysuwa pasek poza stroną,
// także gestem na okładce mimo touch-action, i nie wysuwa go przy przejeździe skryptem. Dlatego:
// - A: z Szybkiego dostępu przy schowanym pasku link do strony głównej wczytuje stronę zwyczajnie, jak z podstrony (pasek wtedy wyjeżdża);
//   przy wysuniętym pasku zostaje zjazd okładki;
// - B: na telefonie „czy okładka się mieści” liczone z 100dvh (z tej wartości CSS układa okładkę), a nie z window.innerHeight, który Firefox
//   zmienia skokowo w innej chwili; po zmianie wysokości okna i powrocie ze „wstecz” ta sama poprawka położenia co po przewinięciu;
// - D (bez odświeżania gestem na okładce) wycofane decyzją właściciela 7.12: odświeżanie gestem zostaje.
// Zlecenie 74: palec na zdjęciu okładki przewijał w Firefoksie stronę (zdjęcie bez pointer-events, zalozyciele-strony.css), a poprawka położenia
// odpuszczała, gdy trafiła na ciągnięcie albo powrót okładki — teraz ponawia się, aż ruch się skończy.
import { MQ_TELEFON } from '../../lib/media';

const okladka = document.querySelector<HTMLElement>('.z-okladka');
const obszar = document.getElementById('szybki-dostep');

if (okladka && obszar) {
  const html = document.documentElement;
  const BEZ_RUCHU = matchMedia('(prefers-reduced-motion: reduce)');
  const DOTYK = matchMedia('(hover: none) and (pointer: coarse)');
  const ODJAZD = 400; // ms
  const POWROT = 300; // ms
  const naglowek = document.querySelector<HTMLElement>('.hdr'); // telefon: przyklejony nagłówek; komputer: brak (offsetHeight 0)
  const strzalka = okladka.querySelector<HTMLElement>('.z-strzalka');
  const dzialy = okladka.querySelector<HTMLElement>('.z-okl-dzialy');

  let schowana = html.classList.contains('bez-okladki');
  let animacja = false;
  let ciagPx = 0; // bieżące przesunięcie okładki i treści Szybkiego dostępu (transform, nie przewinięcie)
  let ciag: { y0: number; d: number } | null = null; // palec
  let wcisniety = false;
  let zMyszy = false; // przewinięcie paskiem przewijania (przycisk myszy wciśnięty)

  const zmienna = (nazwa: string, domyslna: number) => {
    const v = parseFloat(getComputedStyle(html).getPropertyValue(nazwa));
    return Number.isFinite(v) && v > 0 ? v : domyslna;
  };
  const prog = () => zmienna('--z-prog', 1 / 3) * window.innerHeight;
  // odległość od okładki do Szybkiego dostępu (obszar sam się nie przesuwa, przesuwa się jego treść)
  const y1 = () => Math.max(0, Math.round(obszar.getBoundingClientRect().top + window.scrollY - (naglowek?.offsetHeight || 0)));
  // Wysokości okna z CSS (zlecenie 73): niewidoczne sondy 100dvh (okno teraz; z niej CSS telefonu układa okładkę, --z-nadmiar w zal-telefon.css)
  // i 100svh (okno przy wysuniętym pasku przeglądarki). Przeglądarka bez tych jednostek: brak sondy, jak przed zleceniem 73.
  const TELEFON = matchMedia(MQ_TELEFON);
  const sonda = (wys: string) => {
    if (!CSS.supports('height', wys)) return null;
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:fixed;top:0;left:0;width:0;height:${wys};visibility:hidden;pointer-events:none`;
    document.body.appendChild(el);
    return el;
  };
  const sondaDvh = sonda('100dvh');
  const sondaSvh = sonda('100svh');
  // na komputerze bez zmian: window.innerHeight (tam nie ma chowanego paska, a sonda nie znałaby powiększenia --z-k)
  const wysokoscOkna = () => (TELEFON.matches && sondaDvh?.getBoundingClientRect().height) || window.innerHeight;
  // pasek adresu przeglądarki schowany: okno wyraźnie wyższe niż przy wysuniętym pasku (Firefox i Chrome na Androidzie; na komputerze nigdy)
  const pasekSchowany = () => !!sondaSvh && window.innerHeight - sondaSvh.getBoundingClientRect().height > 20;
  // okładka jest z założenia dłuższa niż okno (punkt 5) — liczy się dół bloku działów na górze strony
  const miesci = () => !dzialy || dzialy.getBoundingClientRect().bottom + ciagPx + window.scrollY <= wysokoscOkna() + 1;
  const naOkladce = () => !schowana && miesci();
  const ustawProg = () => { html.classList.toggle('z-prog', naOkladce()); }; // touch-action działa tylko na dotyk
  // pasek (pasek.ts) przelicza kolor przy przewinięciu; schowanie okładki na górze strony nie przewija, więc dajemy znać osobnym zdarzeniem
  const powiadomPasek = () => window.dispatchEvent(new Event('z-okladka'));
  // otwarty panel menu; klasa html.menu-otwarte jest tylko na telefonie (menu.ts)
  const menuOtwarte = () => !!document.querySelector('.z-menu.otwarte');

  const znacznik = (ustaw: boolean) => {
    const { zBezOkladki: _, ...stan } = history.state ?? {};
    history.replaceState(ustaw ? { ...stan, zBezOkladki: true } : stan, '');
  };
  function schowaj() {
    const d = y1();
    if (d <= 0) return;
    const y = window.scrollY;
    html.classList.add('bez-okladki', 'bez-wejscia'); // bez-wejscia: po przywróceniu z display: none powtórzyłoby się wejście strony (przejscia.css)
    window.scrollTo({ top: Math.max(0, y - d), behavior: 'instant' });
    schowana = true;
    znacznik(true);
    ustawProg();
    powiadomPasek();
  }
  function pokaz() {
    const y = window.scrollY;
    html.classList.remove('bez-okladki');
    window.scrollTo({ top: y + y1(), behavior: 'instant' });
    schowana = false;
    znacznik(false);
    ustawProg();
    powiadomPasek();
  }

  // ---------- przesunięcie okładki (palec, kółko, odjazd, powrót) ----------
  const przesun = (px: number, postep: number) => {
    ciagPx = px;
    html.style.setProperty('--z-ciag', `${px.toFixed(1)}px`);
    html.style.setProperty('--z-postep', Math.min(1, Math.max(0, postep)).toFixed(3));
    strzalka?.classList.toggle('z-za-progiem', postep >= 1);
  };
  const zOporem = (d: number) => {
    const p = prog(), opor = zmienna('--z-opor', 0.55);
    return Math.min(d <= p ? d * opor : p * opor + (d - p) * opor * 0.55, y1());
  };
  const koniecCiagu = () => {
    ciagPx = 0;
    html.classList.remove('z-ciagnie', 'z-jedzie');
    html.style.removeProperty('--z-ciag');
    html.style.removeProperty('--z-postep');
    html.style.removeProperty('--z-czas');
    strzalka?.classList.remove('z-za-progiem');
  };
  // płynne dojście do położenia: przejście CSS na transform (klasa z-jedzie), zapasowo zegar
  const dojedz = (doPx: number, postep: number, czas: number, potem: () => void) => {
    html.classList.add('z-ciagnie');
    if (BEZ_RUCHU.matches || czas <= 0) { przesun(doPx, postep); potem(); return; }
    animacja = true;
    html.style.setProperty('--z-czas', `${czas}ms`);
    void okladka.offsetWidth; // styl bieżącego położenia, zanim zmieni się wartość — przejście rusza stąd
    html.classList.add('z-jedzie');
    przesun(doPx, postep);
    let zrobione = false;
    const koniec = (e: TransitionEvent) => { if (e.target === okladka && e.propertyName === 'transform') skoncz(); };
    const skoncz = () => { if (zrobione) return; zrobione = true; animacja = false; okladka.removeEventListener('transitionend', koniec); potem(); };
    okladka.addEventListener('transitionend', koniec);
    window.setTimeout(skoncz, czas + 120);
  };
  function przejdz(natychmiast = false) {
    if (schowana || animacja) return;
    ciag = null;
    if (window.scrollY > 1) window.scrollTo({ top: 0, behavior: 'instant' });
    // najpierw bez przesunięcia, potem schowanie — w tej samej klatce, więc nic nie skacze
    dojedz(y1(), 1, natychmiast ? 0 : ODJAZD, () => { koniecCiagu(); schowaj(); });
  }
  function wroc() { dojedz(0, 0, POWROT, koniecCiagu); }
  // link do strony głównej w pasku: strona na górę, okładka zjeżdża z góry
  function naOkladke() {
    const plynnie = BEZ_RUCHU.matches ? 'instant' : 'smooth';
    if (!schowana) { window.scrollTo({ top: 0, behavior: plynnie }); return; }
    window.scrollTo({ top: 0, behavior: 'instant' });
    pokaz(); // okładka nad Szybkim dostępem, widok bez zmian
    window.scrollTo({ top: 0, behavior: plynnie });
  }

  // ---------- palec ----------
  window.addEventListener('touchstart', (e) => {
    if (ciag && e.touches.length > 1) { ciag = null; wroc(); return; } // drugi palec: szczypanie
    if (!DOTYK.matches || !html.classList.contains('z-prog') || animacja || menuOtwarte() || e.touches.length !== 1) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t?.closest('.z-okladka, .hdr') || t.closest('.z-menu')) return;
    ciag = { y0: e.touches[0].clientY, d: 0 };
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!ciag) return;
    if (e.touches.length !== 1) { ciag = null; wroc(); return; }
    const d = Math.max(0, ciag.y0 - e.touches[0].clientY);
    ciag.d = d;
    if (d > 2) html.classList.add('z-ciagnie');
    przesun(zOporem(d), d / prog());
  }, { passive: true });
  window.addEventListener('touchend', () => {
    if (!ciag) return;
    const { d } = ciag;
    ciag = null;
    if (d >= prog()) przejdz();
    else if (d > 2) wroc();
    else koniecCiagu();
  }, { passive: true });
  window.addEventListener('touchcancel', () => { if (ciag) { ciag = null; wroc(); } }, { passive: true });

  // ---------- kółko i gładzik ----------
  // czy zdarzenie przewinie najpierw coś wewnątrz (np. długi panel menu)
  function przewijaWewnatrz(el: EventTarget | null, dy: number): boolean {
    for (let n = el instanceof Element ? el : null; n && n !== document.body && n !== html; n = n.parentElement) {
      if (n.scrollHeight <= n.clientHeight + 1) continue;
      const o = getComputedStyle(n).overflowY;
      if (o !== 'auto' && o !== 'scroll') continue;
      if (dy > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) return true;
    }
    return false;
  }
  // na okładce kółko i gładzik nie przewijają (komputer: przejście tylko kliknięciem); panel menu przewija się sam, a na jego końcu ruch nie przechodzi na stronę
  window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.defaultPrevented || !naOkladce()) return; // Ctrl + kółko / szczypanie = powiększanie
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (przewijaWewnatrz(e.target, dy)) return;
    e.preventDefault();
  }, { passive: false });

  // ---------- klawisze na okładce ----------
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !naOkladce()) return;
    const k = e.key;
    const dol = k === 'PageDown' || k === 'ArrowDown' || k === 'End' || (k === ' ' && !e.shiftKey);
    const gora = k === 'PageUp' || k === 'ArrowUp' || k === 'Home' || (k === ' ' && e.shiftKey);
    if (!dol && !gora) return;
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="listbox"], [role="menu"], [role="tablist"]')) return;
    if (k === ' ' && t?.closest('button, summary, [role="button"]')) return; // spacja naciska przycisk
    if (menuOtwarte() && przewijaWewnatrz(t, dol ? 1 : -1)) return; // otwarty panel menu przewija się sam
    e.preventDefault(); // klawisze przewijania na okładce nic nie robią; do Szybkiego dostępu — Tab do strzałki i Enter
  });

  // ---------- kliknięcia ----------
  // strzałka „Szybki dostęp” i liczby nad nią (zalecenie 15)
  okladka.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('.z-strzalka, .z-okl-liczby a') : null;
    if (!a) return;
    e.preventDefault();
    if (miesci()) przejdz();
    else window.scrollTo({ top: y1(), behavior: BEZ_RUCHU.matches ? 'instant' : 'smooth' });
    const key = a.dataset.kol;
    const kol = key ? document.querySelector<HTMLElement>(`.z-kolumna[data-key="${key}"]`) : null;
    // fokus tam, dokąd prowadzi link: nagłówek kolumny albo początek drugiego ekranu
    (kol?.querySelector<HTMLElement>('.z-h h2') ?? obszar).focus({ preventScroll: true });
    if (!kol) return;
    window.setTimeout(() => {
      kol.classList.remove('z-podswietl');
      void kol.offsetWidth; // od nowa, gdy kliknięto drugi raz
      kol.classList.add('z-podswietl');
      window.setTimeout(() => kol.classList.remove('z-podswietl'), 1600);
    }, BEZ_RUCHU.matches ? 0 : 450);
  });
  // link do tej samej strony (bez kotwicy) w pasku — przed innymi nasłuchami kliknięć. Strona się nie przeładowuje, więc otwarty panel menu zamykamy sami
  const bezUkosnika = (s: string) => s.replace(/\/+$/, '');
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!a || (a.target && a.target !== '_self') || a.closest('.z-okladka')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || bezUkosnika(url.pathname) !== bezUkosnika(location.pathname) || url.search !== location.search || url.hash) return;
    // zlecenie 73, A: z Szybkiego dostępu przy schowanym pasku przeglądarki — zwykłe wczytanie strony głównej, jak z podstrony, bo wtedy
    // przeglądarka wysuwa pasek (Firefox przy przejeździe skryptem go nie wysuwał, a na okładce gest go nie przywraca). Bez preventDefault.
    if (schowana && pasekSchowany()) {
      znacznik(false); // nowa strona zaczyna od okładki (skrypt w linii w Okladka.astro)
      // ten sam adres: wpis historii zostaje zastąpiony — bez odtwarzania położenia Szybkiego dostępu na okładce
      if (bezUkosnika(url.href) === bezUkosnika(location.href)) history.scrollRestoration = 'manual';
      return;
    }
    e.preventDefault();
    document.querySelector<HTMLElement>('.z-menu.otwarte [data-z-menu-zamknij]')?.click();
    naOkladke();
  }, true);

  // ---------- dostępność i przewijanie „z zewnątrz” ----------
  // fokus z klawiatury albo czytnika w Szybkim dostępie przy widocznej okładce (fokus z kliknięcia strzałki — już po przejściu)
  // panel menu telefonu stoi w tym obszarze, a otwarty dostaje fokus: to nie jest przejście do Szybkiego dostępu
  obszar.addEventListener('focusin', (e) => {
    if (e.target instanceof Element && e.target.closest('.z-menu')) return;
    if (naOkladce() && !ciag && !animacja) przejdz(true);
  });
  let czasSpokoju = 0;
  const wSpoczynku = () => {
    if (schowana || menuOtwarte()) return;
    // palec na ekranie, powrót okładki w toku albo wciśnięta mysz: sprawdzamy jeszcze raz za chwilę (zlecenie 74). Bez tego strona
    // przewinięta w czasie ciągnięcia (Firefox) zostawała w połowie okładki, bo po końcu ciągnięcia nie było już zdarzenia scroll
    if (ciag || animacja || wcisniety) { spokoj(); return; }
    const y = window.scrollY, Y1 = y1(), mysz = zMyszy;
    zMyszy = false;
    if (y <= 1) return;
    if (!miesci()) { if (y >= Y1 - 1) schowaj(); return; }
    // głębiej niż krawędź (szukanie w stronie, kotwica w Szybkim dostępie) położenie zostaje
    if (!mysz && y >= Y1 / 2) { if (y < Y1) window.scrollTo({ top: Y1, behavior: 'instant' }); schowaj(); }
    else window.scrollTo({ top: 0, behavior: BEZ_RUCHU.matches ? 'instant' : 'smooth' });
  };
  const spokoj = () => { clearTimeout(czasSpokoju); czasSpokoju = window.setTimeout(wSpoczynku, 150); };
  window.addEventListener('scroll', spokoj, { passive: true });
  // zlecenie 73, B: zmiana wysokości okna (pasek przeglądarki wyjeżdża lub się chowa) i powrót ze „wstecz” — ta sama poprawka co po przewinięciu,
  // bo strona mogła stanąć w połowie okładki bez kolejnego zdarzenia scroll. Wspólny zegar: w czasie przewijania czeka na jego koniec
  window.addEventListener('resize', spokoj);
  window.addEventListener('pageshow', spokoj);
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') wcisniety = true; }, { passive: true });
  window.addEventListener('pointerup', () => { if (wcisniety) { wcisniety = false; zMyszy = naOkladce() && window.scrollY > 1; wSpoczynku(); } }, { passive: true });
  window.addEventListener('pointercancel', () => { wcisniety = false; }, { passive: true });

  window.addEventListener('hashchange', () => {
    if (!schowana) return;
    if (location.hash === '#okladka') naOkladke();
    else znacznik(true); // nowy wpis w historii nie ma znacznika
  });
  window.addEventListener('pageshow', () => { schowana = html.classList.contains('bez-okladki'); ustawProg(); });
  window.addEventListener('resize', ustawProg);
  new ResizeObserver(ustawProg).observe(okladka);
  document.fonts?.ready.then(ustawProg);
  document.addEventListener('animationend', (e) => { if (e.animationName === 'wejscie') ustawProg(); }); // przy wejściu strony działy są przesunięte o 12 px (przejscia.css)
  DOTYK.addEventListener('change', ustawProg);
  ustawProg();
}

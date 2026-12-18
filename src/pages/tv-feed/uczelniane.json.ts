// Kanał JSON dla ekranów TV w budynku (TvFeedV1), segment „uczelniane”.
// Slajdy: aktualności z zaznaczonym „Na TV” (na_tv) i slajdy z kolekcji slajdy_tv (Web-Aktualnosci, src/content/slajdy-tv).
// today_panel: surowe pozycje na najbliższe 14 dni — klient TV sam liczy „dziś / jutro” na żywo (plik budowany raz).
// Daty: „RRRR-MM-DD” (cały dzień) albo ISO z przesunięciem strefy Warszawy („2026-12-18T13:00:00+01:00”).
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { aktualnosci, obrony, referaty, seminaria, seminariumReferatu, slugOf, widoczny, bezKomentarzy, sala, salaReferatu, promotorzyNaStronie } from '../../lib/tresci';
import { datyZamian, aktualnoscZamiany, pozycjeZamianDni, opisZamiany } from '../../lib/kolory-dni';
import { today, addDays, hasTime, plusMinutes, time } from '../../lib/daty';
import { absolute } from '../../lib/url';

type Layout = 'karta' | 'plakat' | 'pilne';
type DataTv = string | null; // RRRR-MM-DD albo ISO z przesunięciem

interface TvSlide {
  id: string;
  segment: 'uczelniane';
  layout: Layout;
  urgent: boolean;
  duration_sec: number;
  title: string;
  body: string;
  meta: { date: string | null; time: string | null; place: string | null };
  image_url: string | null;
  qr_url: string | null;
  show_from: DataTv;
  show_until: DataTv;
}

interface TvFeedV1 {
  schema_version: 1;
  generated_at: string;
  segment: 'uczelniane';
  slides: TvSlide[];
  today_panel: {
    range: { from: string; to: string };
    day_swaps: { date: string; weekday: number; plan_day: number | null; color: string | null; title: string; summary: string; label: string; announced: boolean }[];
    seminars: { id: string; seminar_id: string; seminar: string; title: string; speaker: string; affiliation: string | null; start: DataTv; place: string | null }[];
    defenses: { id: string; candidate: string; thesis_title: string; supervisors: string[]; start: DataTv; place: string | null }[];
    upcoming_events: { id: string; title: string; start: DataTv; end: DataTv; place: string | null }[];
  };
}

const SEGMENT = 'uczelniane' as const;
const DNI_PANELU = 14;
const DNI_AKTUALNOSCI = 14;
const CZAS = { zwykly: 10, pilny: 18 };

// Przesunięcie strefy Europe/Warsaw dla lokalnej daty i godziny („+01:00” zimą, „+02:00” latem).
function offsetMinWarszawa(utcMs: number): number {
  const czesci = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Warsaw', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  const wWarszawie = Date.UTC(+czesci.year, +czesci.month - 1, +czesci.day, +czesci.hour, +czesci.minute);
  return Math.round((wWarszawie - utcMs) / 60000);
}

function przesuniecie(lokalnie: string): string {
  const [d, t = '12:00'] = lokalnie.split('T');
  const [y, m, dd] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  const zgadniete = Date.UTC(y, m - 1, dd, hh, mm);
  const min0 = offsetMinWarszawa(zgadniete);
  const min = offsetMinWarszawa(zgadniete - min0 * 60000);
  const z = min >= 0 ? '+' : '-';
  const a = Math.abs(min);
  return `${z}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

/** „RRRR-MM-DD” zostaje; „RRRR-MM-DDTGG:MM” → ISO z sekundami i przesunięciem Warszawy. */
function dataTv(s: string | undefined | null): DataTv {
  if (!s) return null;
  if (!hasTime(s)) return s.slice(0, 10);
  const lok = s.slice(0, 16);
  return `${lok}:00${przesuniecie(lok)}`;
}

const dzien = (s: string) => s.slice(0, 10);

/** Zwykły tekst z Markdownu (bez komentarzy, linków, znaczników, dyrektyw). */
function tekst(md?: string | null): string {
  return bezKomentarzy(md)
    .replace(/^:{3,}.*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Skraca do `max` znaków (z „…”), najlepiej na granicy słowa. */
function skroc(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  const ciecie = t.slice(0, max - 1);
  const spacja = ciecie.lastIndexOf(' ');
  return (spacja > max * 0.6 ? ciecie.slice(0, spacja) : ciecie).replace(/[\s,.;:–-]+$/, '') + '…';
}

/** Tylko pliki strony (/pliki/…) — adres względny; reszta (zewnętrzne, puste) = null. */
const obraz = (s?: string | null): string | null => (s && s.startsWith('/pliki/') ? s : null);

/** Adres QR: musi być bezwzględny http(s); ścieżka strony → pełny adres. */
function qr(s: string | undefined | null, site: URL | undefined): string | null {
  if (!s) return null;
  if (/^https?:\/\//.test(s)) return s;
  if (s.startsWith('/')) return absolute(s, site);
  return null;
}

const wZakresie = (d: string, od: string, doDnia: string) => dzien(d) >= od && dzien(d) <= doDnia;

export const GET: APIRoute = async ({ site }) => {
  const dzis = today();
  const koniecPanelu = addDays(dzis, DNI_PANELU);

  const [akt, slajdy, obr, ref, sem] = await Promise.all([
    aktualnosci(),
    getCollection('slajdy_tv'),
    obrony(),
    referaty(),
    seminaria(),
  ]);

  // ---------- slajdy ----------
  const slides: TvSlide[] = [];

  // Aktualności z „Na TV”. Tylko opublikowane (szkic nie trafia na telewizor także na Podglądzie).
  for (const a of akt) {
    const d = a.data;
    if (!d.na_tv || d.opublikowany === false || d.rodzaj === 'kariera') continue;
    const wydarzenie = d.wydarzenie_poczatek;
    const koniecWyd = d.wydarzenie_koniec || (wydarzenie && hasTime(wydarzenie) ? plusMinutes(wydarzenie, 120) : wydarzenie);
    slides.push({
      id: `akt-${slugOf(a.id)}`,
      segment: SEGMENT,
      layout: 'karta',
      urgent: false,
      duration_sec: CZAS.zwykly,
      title: skroc(d.tytul, 80),
      body: skroc(tekst(d.zajawka) || tekst(a.body), 240),
      meta: {
        date: wydarzenie ? dzien(wydarzenie) : d.data.slice(0, 10),
        time: wydarzenie && hasTime(wydarzenie) ? time(wydarzenie) : null,
        place: d.wydarzenie_miejsce ?? null,
      },
      image_url: obraz(d.zdjecie),
      qr_url: qr(`/aktualnosci/${slugOf(a.id)}`, site),
      show_from: dataTv(d.data),
      // wydarzenie: do końca wydarzenia; zwykła aktualność: 14 dni od publikacji
      show_until: koniecWyd ? dataTv(koniecWyd) : addDays(d.data.slice(0, 10), DNI_AKTUALNOSCI),
    });
  }

  // Slajdy tylko na TV.
  for (const s of slajdy) {
    const d = s.data;
    if (!widoczny(s) || d.opublikowany === false) continue;
    const pilny = d.pilne || d.uklad === 'pilne';
    const od = d.od ?? null;
    slides.push({
      id: `tv-${slugOf(s.id)}`,
      segment: SEGMENT,
      layout: pilny ? 'pilne' : d.uklad,
      urgent: pilny,
      duration_sec: pilny ? CZAS.pilny : CZAS.zwykly,
      title: skroc(d.tytul, 80),
      body: skroc(tekst(d.tresc) || tekst(s.body), 240),
      meta: {
        date: od ? dzien(od) : null,
        time: od && hasTime(od) ? time(od) : null,
        place: null,
      },
      image_url: obraz(d.grafika),
      qr_url: qr(d.qr_url, site),
      show_from: dataTv(od),
      show_until: d.do ? dataTv(d.do) : od ? addDays(dzien(od), DNI_AKTUALNOSCI) : null,
    });
  }

  // pilne najpierw, potem od najnowszego początku wyświetlania; remisy po id (stabilny plik między budowami)
  slides.sort((a, b) =>
    Number(b.urgent) - Number(a.urgent)
    || (b.show_from ?? '').localeCompare(a.show_from ?? '')
    || a.id.localeCompare(b.id));

  // ---------- panel „dziś / jutro” ----------
  // Zamiany dni: te same dane co pozycjeZamianDni (lista aktualności), ale całe okno 14 dni — „announced” = zamiana jest już
  // ogłoszona na liście aktualności (okno widoczności z szablonu).
  const ogloszone = new Set(pozycjeZamianDni('pl', dzis).map((p) => p.wydarzenie));
  const day_swaps = datyZamian()
    .filter((d) => wZakresie(d, dzis, koniecPanelu))
    .map((d) => aktualnoscZamiany(d, 'pl', dzis))
    .filter((z): z is NonNullable<typeof z> => !!z)
    .map((z) => ({
      date: z.data,
      weekday: z.dzien.dzienTygodnia,
      plan_day: z.dzien.plan,
      color: z.dzien.kolor,
      title: skroc(z.tytul, 80),
      summary: skroc(z.zajawka, 240),
      label: z.dzien.plan ? opisZamiany(z.dzien.plan, 'pl') : '',
      announced: ogloszone.has(z.data),
    }));

  const nazwySem = new Map(sem.map((s) => [s.id, s.data.nazwa]));
  const seminars = ref
    .filter((r) => wZakresie(r.data.termin, dzis, koniecPanelu))
    .map((r) => {
      const semId = seminariumReferatu(r);
      return {
        id: `ref-${semId}-${slugOf(r.id)}`,
        seminar_id: semId,
        seminar: nazwySem.get(semId) ?? semId,
        title: r.data.tytul,
        speaker: r.data.prelegent,
        affiliation: r.data.afiliacja ?? null,
        start: dataTv(r.data.termin),
        place: sala(salaReferatu(r.data, 'pl'), 'pl') ?? null,
      };
    })
    .sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.id.localeCompare(b.id));

  const defenses = obr
    .filter((o) => wZakresie(o.data.termin, dzis, koniecPanelu))
    .map((o) => ({
      id: `obr-${slugOf(o.id)}`,
      candidate: o.data.kandydat,
      thesis_title: o.data.tytul_rozprawy,
      supervisors: promotorzyNaStronie(o),
      start: dataTv(o.data.termin),
      place: o.data.miejsce ?? null,
    }))
    .sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.id.localeCompare(b.id));

  // Wydarzenia z aktualności: zaczynają się w oknie albo trwają (wielodniowe zaczęte wcześniej).
  const upcoming_events = akt
    .filter((a) => {
      const p = a.data.wydarzenie_poczatek;
      if (!p) return false;
      const k = a.data.wydarzenie_koniec || p;
      return dzien(p) <= koniecPanelu && dzien(k) >= dzis;
    })
    .map((a) => ({
      id: `akt-${slugOf(a.id)}`,
      title: a.data.tytul,
      start: dataTv(a.data.wydarzenie_poczatek),
      end: dataTv(a.data.wydarzenie_koniec ?? null),
      place: a.data.wydarzenie_miejsce ?? null,
    }))
    .sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.id.localeCompare(b.id));

  const feed: TvFeedV1 = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    segment: SEGMENT,
    slides,
    today_panel: { range: { from: dzis, to: koniecPanelu }, day_swaps, seminars, defenses, upcoming_events },
  };

  return new Response(JSON.stringify(feed, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};

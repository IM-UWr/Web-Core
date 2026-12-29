// Kanał dla automatu powiadomień e-mail o referatach i wydarzeniach (Google Apps Script - skrypty/powiadomienia/Code.gs).
// Automat co kilka minut pobiera ten plik i wysyła wiadomość do zapisanych na listę danego seminarium
// albo listę „wydarzenia”, gdy pojawi się nowy (opublikowany, przyszły) wpis. Adres: /seminaria/powiadomienia.json
import type { APIRoute } from 'astro';
import { referaty, seminaria, seminariumReferatu, slugOf, sala, salaReferatu, afiliacjaReferatu, bezKomentarzy, wszystkieWydarzenia } from '../../lib/tresci';
import { absolute, isExternal } from '../../lib/url';
import { wJezyku } from '../../lib/i18n';
import { addDays, today } from '../../lib/daty';

// Streszczenie jako zwykły tekst (wzory $...$ zostają bez zmian); bez komentarzy HTML (podpowiedzi z szablonu wpisu, zlecenie 40).
const tekst = (md: string | undefined, max = 900) => {
  const t = bezKomentarzy(md)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|\W)[*_](\S[^*_]*?)[*_](?=\W|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t;
};

export const GET: APIRoute = async ({ site }) => {
  const [ref, sem, wyd] = await Promise.all([referaty(), seminaria(), wszystkieWydarzenia('en')]);
  const od = addDays(today(), -60);
  const seminariaJson = sem.map((s) => ({
    id: s.id,
    nazwa: s.data.nazwa,
    nazwa_en: s.data.nazwa_en || s.data.nazwa,
    adres: absolute(`/en/seminaria/${s.id}`, site),
  }));
  const listaWydarzen = {
    id: 'wydarzenia',
    nazwa: 'Wydarzenia Instytutu',
    nazwa_en: 'Institute events',
    adres: absolute('/en/kalendarz', site),
  };
  const znane = new Set(sem.map((s) => s.id));
  const referatyJson = ref
    .filter((r) => znane.has(seminariumReferatu(r)) && r.data.termin.slice(0, 10) >= od)
    .map((r) => {
      const semId = seminariumReferatu(r);
      return {
        id: r.id.replace(/\.(md|ya?ml)$/, ''),
        seminarium: semId,
        tytul: r.data.tytul,
        prelegent: r.data.prelegent,
        afiliacja: afiliacjaReferatu(r.data, 'en') ?? '',
        termin: r.data.termin, // czas lokalny Warszawy: RRRR-MM-DD lub RRRR-MM-DDTGG:MM
        sala: sala(salaReferatu(r.data, 'en'), 'en') ?? '',
        streszczenie: tekst(r.data.tresc_en?.trim() || r.body),
        adres: absolute(`/en/seminaria/${semId}`, site) + '#' + slugOf(r.id),
      };
    });
  const wydarzeniaJson = wyd
    .filter((w) => w.rodzaj !== 'referat' && w.rodzaj !== 'termin' && w.poczatek.slice(0, 10) >= od)
    .map((w) => ({
      uid: w.uid,
      rodzaj: w.rodzaj,
      tytul: w.tytul,
      podtytul: w.podtytul ?? '',
      poczatek: w.poczatek,
      koniec: w.koniec ?? '',
      miejsce: w.miejsce ?? '',
      opis: w.opis ? tekst(w.opis) : '',
      adres: w.href ? (isExternal(w.href) ? w.href : absolute(wJezyku(w.href, 'en'), site)) : '',
    }));
  const body = JSON.stringify({
    wygenerowano: new Date().toISOString(),
    seminaria: seminariaJson,
    referaty: referatyJson,
    lista_wydarzen: listaWydarzen,
    wydarzenia: wydarzeniaJson,
  }, null, 1);
  return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};

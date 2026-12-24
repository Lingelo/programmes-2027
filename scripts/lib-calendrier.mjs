// Calendrier de l'élection. Une seule source : meta.election dans data/candidats.json.
// Aucune date du calendrier ne doit être écrite ailleurs (ni ici, ni dans un commentaire) : les contrôles
// ci-dessous, lancés par check-data, comparent tout à cette source. Ils ne lisent aucun fichier : check-data
// leur passe des textes et des objets, et ils rendent des messages.

import { isDeepStrictEqual } from 'node:util';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DATES = ['convocationAuPlusTard', 'clotureParrainages', 'tour1', 'tour2']; // dans l'ordre du calendrier
const SOURCES = ['source', 'sourceCloture'];
const JOUR = 86400000;

/** '2022-05-01' → '1er mai 2022'. Sans objet Date : le résultat ne dépend pas du fuseau de la machine. */
export function dateFr(iso) {
  const [annee, mois, jour] = iso.split('-').map(Number);
  return `${jour === 1 ? '1er' : jour} ${MOIS[mois - 1]} ${annee}`;
}

/** Copie écrite par le robot dans data/parrainages.json, pour que ce fichier public se lise seul. Le site ne la lit pas. */
export function calendrierParrainages(election) {
  return { convocationAuPlusTard: election.convocationAuPlusTard, cloture: election.clotureParrainages };
}

/** Vrai pour un jour AAAA-MM-JJ qui existe. */
export const isoValide = (d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? '')) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !isNaN(t) && t.toISOString().slice(0, 10) === d; // refuse un 30 février
};
const decaler = (iso, jours) => new Date(Date.parse(`${iso}T00:00:00Z`) + jours * JOUR).toISOString().slice(0, 10);

// ---------- Lecture des dates d'un texte ----------

const RE_DATES = new RegExp([
  String.raw`(?<!\d)(?<ia>\d{4})-(?<im>\d{2})-(?<ij>\d{2})(?!\d)`,
  String.raw`(?<![\d/])(?<nj>\d{1,2})/(?<nm>\d{1,2})/(?<na>\d{4})(?!\d)`,
  // « 3 mai 2022 », « 1er mai », et le premier jour de « les 3 et 17 mai »
  String.raw`(?<![\p{L}\d])(?:(?<tj0>1er|\d{1,2})\s+(?:et|au|ou)\s+(?:le\s+)?)?(?<tj>1er|\d{1,2})\s+(?<tm>${MOIS.join('|')}|fevrier)(?!\p{L})(?:\s+(?<ta>\d{4}))?`,
].join('|'), 'giu');

/** Dates écrites dans un texte ou du HTML : [{ iso, texte }]. Une date sans année prend `annee`. */
function datesDans(texte, annee) {
  const net = texte.replace(/<sup>\s*er\s*<\/sup>/gi, 'er').replace(/&nbsp;|&#160;/g, ' ');
  const iso = (a, m, j) => `${a}-${String(m).padStart(2, '0')}-${String(parseInt(j, 10)).padStart(2, '0')}`;
  return [...net.matchAll(RE_DATES)].flatMap(({ 0: brut, groups: g }) => {
    if (g.ia) return [{ iso: iso(g.ia, g.im, g.ij), texte: brut }];
    if (g.na) return [{ iso: iso(g.na, g.nm, g.nj), texte: brut }];
    const mois = MOIS.indexOf(g.tm.toLowerCase().replace('fevrier', 'février')) + 1;
    return [g.tj0, g.tj].filter(Boolean).map((j) => ({ iso: iso(g.ta || annee, mois, j), texte: brut }));
  });
}

// ---------- Contrôles ----------

/** meta.election : dates réelles, ordre, 14 jours entre les tours (Constitution, article 7), sources précises. */
export function controlerCoherence(election) {
  const e = election || {};
  const erreurs = [], avertissements = [];
  const ou = 'meta.election (data/candidats.json)';
  for (const k of DATES) if (!isoValide(e[k])) erreurs.push(`${ou} : « ${k} » absent ou invalide (« ${e[k] ?? ''} », AAAA-MM-JJ attendu)`);
  for (const k of SOURCES) {
    let precise = false;
    try { precise = new URL(e[k]).pathname.length > 1; } catch { /* absente ou illisible */ }
    if (!precise) erreurs.push(`${ou} : « ${k} » doit être l'adresse d'une page précise`);
  }
  if (DATES.some((k) => !isoValide(e[k]))) return { erreurs, avertissements };
  if (DATES.some((k, i) => i && e[DATES[i - 1]] >= e[k])) erreurs.push(`${ou} : dates dans le désordre (ordre attendu : ${DATES.join(' < ')})`);
  if (decaler(e.tour1, 14) !== e.tour2) erreurs.push(`${ou} : tour2 (${e.tour2}) doit tomber 14 jours après tour1, soit le ${decaler(e.tour1, 14)}`);
  // Règle constatée, non relue dans la loi : un avertissement suffit.
  const veilles = Array.from({ length: 7 }, (_, i) => decaler(e.tour1, -1 - i));
  const sixieme = decaler(veilles.find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 5), -35);
  if (e.clotureParrainages !== sixieme) avertissements.push(`${ou} : la clôture des parrainages (${e.clotureParrainages}) n'est pas le 6e vendredi avant le 1er tour (${sixieme}) : à vérifier dans la source`);
  return { erreurs, avertissements };
}

/** Fichiers écrits par les robots : copie du calendrier, période de recherche de la liste officielle. */
export function controlerCopies({ election, parrainages, listeOfficielle }) {
  const erreurs = [];
  if (parrainages && !isDeepStrictEqual(parrainages.calendrier, calendrierParrainages(election))) {
    erreurs.push('data/parrainages.json : « calendrier » diverge de meta.election (relancer node scripts/sync-parrainages.mjs)');
  }
  const p = listeOfficielle?.periode; // absente une fois la liste publiée
  if (p && !(p.debut <= election.clotureParrainages && p.fin >= election.tour2)) {
    erreurs.push(`data/liste-officielle.json : la période de recherche (${p.debut} → ${p.fin}) ne couvre pas de la clôture des parrainages au 2nd tour de meta.election (corriger PERIODE dans scripts/sync-liste-officielle.mjs)`);
  }
  return { erreurs, avertissements: [] };
}

// Une date n'est contrôlée que si sa ligne parle du calendrier : sinon « mesuré le … » bloquerait commits et robots.
const MOT_CALENDRIER = /(?<!\p{L})tours?(?!\p{L})|cl[oô]ture|parrainage|collecte|convocation|d[ée]cret|scrutin/iu;
const TOUR_ACCOLE = /\p{Ll}Tours?(?!\p{Ll})/u; // « dateTour1 », mais pas « retour » ni « autour »

/** Code et documentation : aucune date du calendrier (janvier à mai de l'année du scrutin) étrangère à meta.election. */
export function controlerSources({ election, fichiers }) {
  const erreurs = [];
  const annee = election.tour1.slice(0, 4);
  const admises = new Set(DATES.map((k) => election[k]));
  for (const { chemin, texte } of fichiers) {
    texte.split('\n').forEach((ligne, i) => {
      if (!MOT_CALENDRIER.test(ligne) && !TOUR_ACCOLE.test(ligne)) return;
      for (const d of datesDans(ligne, annee)) {
        if (d.iso < `${annee}-01-01` || d.iso > `${annee}-05-31` || admises.has(d.iso)) continue;
        erreurs.push(`${chemin}:${i + 1} : « ${d.texte} » n'est pas une date de meta.election (data/candidats.json) : lire cette source au lieu d'écrire la date`);
      }
    });
  }
  return { erreurs, avertissements: [] };
}

/** Données structurées d'une page (liste vide si le bloc est absent ou illisible : la zone manquera, donc erreur). */
function graphe(html) {
  try { return JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'] || []; } catch { return []; }
}
const reponseFaq = (html, debutQuestion) => graphe(html).find((x) => x['@type'] === 'FAQPage')
  ?.mainEntity?.find((q) => q.name?.startsWith(debutQuestion))?.acceptedAnswer?.text;

/**
 * Zones d'une page générée qui affichent le calendrier : [nom, texte lu, dates attendues].
 * Un texte `undefined` = zone obligatoire introuvable. Les zones facultatives disparaissent avec le temps
 * (jalon passé, collecte ouverte) : elles ne figurent dans la liste que si la page les contient.
 */
function zonesDe(chemin, html, e) {
  const zones = [];
  const facultative = (nom, motif, attendues) => { const m = html.match(motif); if (m) zones.push([nom, m[1], attendues]); };

  const bandeau = html.match(/id="ticker"[^>]*>([^<]*)</)?.[1] ?? '';
  for (const [libelle, date] of [['1er tour le', e.tour1], ['2nd tour le', e.tour2]]) {
    const lus = [...bandeau.matchAll(new RegExp(`${libelle} ([^·]*)`, 'g'))].map((m) => m[1]);
    for (const lu of lus.length ? lus : [undefined]) zones.push([`bandeau (${libelle}…)`, lu, [date]]);
  }

  if (chemin === 'index.html') {
    zones.push(['startDate (données structurées)', graphe(html).find((x) => x['@type'] === 'Event')?.startDate, [e.tour1]]);
    facultative('pastille', /<span>1er tour · ([^<]*)</, [e.tour1]);
    const jalons = { 'Clôture des parrainages': e.clotureParrainages, '1er tour': e.tour1, '2nd tour': e.tour2 };
    for (const [, libelle, iso, texte] of html.matchAll(/frise__libelle">([\s\S]*?)<\/b> <time datetime="([^"]*)">([^<]*)</g)) {
      const date = jalons[libelle.replace(/<[^>]*>/g, '')];
      if (date) zones.push([`frise (${libelle.replace(/<[^>]*>/g, '')})`, `${iso} ${texte}`, [date, date]]);
    }
    const cible = html.match(/data-defile="frise" data-cible="([^"]*)"/)?.[1];
    if (cible !== undefined) {
      const visee = cible === e.tour2 ? e.tour2 : e.tour1;
      if (cible) facultative('frise (titre)', /id="titre-frise">([^<]*)</, [visee]);
      if (cible) zones.push(['frise (compte à rebours)', cible, [visee]]);
      facultative('frise (sous le compte à rebours)', /id="titre-frise">[\s\S]*?panneau__sous">(.*?)<\/div>/, cible ? [visee] : [e.tour1, e.tour2]);
    }
  }
  if (chemin === 'candidats/index.html') {
    zones.push(['FAQ (date de l\'élection)', reponseFaq(html, 'Quand a lieu l\'élection'), [e.tour1, e.tour2]]);
    facultative('introduction', /pour l'élection des ([^,<]*)/, [e.tour1, e.tour2]);
  }
  if (chemin === 'signatures/index.html') {
    zones.push(['FAQ (collecte des parrainages)', reponseFaq(html, 'Quand a lieu la collecte'), [e.convocationAuPlusTard, e.clotureParrainages]]);
    facultative('Ouverture', /<span>Ouverture\s*:<\/span> <b>([^<]*)</, [e.convocationAuPlusTard]);
    facultative('Clôture', /<span>Clôture\s*:<\/span> <b>([^<]*)</, [e.clotureParrainages]);
  }
  if (chemin.startsWith('candidat/')) facultative('encart Parrainages', /<b>PARRAINAGES<\/b>[^<]*\(ouverture ([^)<]*)\)/, [e.convocationAuPlusTard]);
  return zones;
}

/**
 * Pages générées : seules les zones du calendrier sont lues, jamais le reste (une mesure peut citer une autre date).
 * Expressions régulières plutôt qu'un DOM : environ 400 pages à lire à chaque commit.
 */
export function controlerPages({ election, pages }) {
  const parConstat = new Map(); // constat → pages : une date périmée partout ne donne qu'une ligne
  for (const { chemin, html } of pages) {
    for (const [zone, texte, attendues] of zonesDe(chemin, html, election)) {
      const lues = datesDans(texte ?? '', attendues[0].slice(0, 4)); // « 3 mai » sans année : celle de la date attendue
      if (isDeepStrictEqual(lues.map((d) => d.iso), attendues)) continue;
      const lu = texte === undefined ? 'zone introuvable' : lues.length ? lues.map((d) => `« ${d.texte} »`).join(', ') : 'aucune date lisible';
      const constat = `${zone} : ${lu}, attendu ${[...new Set(attendues)].map(dateFr).join(' et ')}`;
      if (!parConstat.has(constat)) parConstat.set(constat, new Set());
      parConstat.get(constat).add(chemin);
    }
  }
  const erreurs = [...parConstat].map(([constat, chemins]) => {
    const autres = chemins.size - 1;
    return `${[...chemins][0]}${autres ? ` (et ${autres} autre${autres > 1 ? 's' : ''} page${autres > 1 ? 's' : ''})` : ''} : ${constat} (relancer node scripts/build-site.mjs)`;
  });
  return { erreurs, avertissements: [] };
}

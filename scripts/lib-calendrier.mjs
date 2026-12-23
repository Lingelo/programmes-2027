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

const isoValide = (d) => {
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

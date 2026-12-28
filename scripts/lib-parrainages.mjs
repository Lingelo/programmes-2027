// Parrainages : quelles sources sont officielles, quels fichiers sont lisibles, quel état est cohérent.
// Fonctions pures, partagées par le robot (sync-parrainages) et par check-data : avec deux règles différentes, le robot
// pourrait garder un état que check-data refuse, et toute la synchro quotidienne s'arrêterait.

import { isoValide } from './lib-calendrier.mjs';

/**
 * Le Conseil constitutionnel sur data.gouv.fr. Identifiant lu dans l'API le 28/12/2026
 * (https://www.data.gouv.fr/api/1/organizations/540f9a01a3a72928898af4a3/ : service public certifié).
 * Un nom ou un titre ne prouve rien : n'importe qui peut publier un jeu « parrainages 2027 ».
 */
export const ORGANISATION_CC = '540f9a01a3a72928898af4a3';

/** Nom sans accent, casse ni ponctuation. */
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

/**
 * Vrai si le fichier vient du Conseil constitutionnel : son site, ou data.gouv.fr avec son identifiant de producteur.
 * L'adresse seule ne suffit pas pour data.gouv.fr : static.data.gouv.fr héberge les fichiers de tous les producteurs.
 */
export function sourceOfficielle(url, organisation) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const sur = (domaine) => u.hostname === domaine || u.hostname.endsWith(`.${domaine}`);
  return sur('conseil-constitutionnel.fr') || (sur('data.gouv.fr') && organisation === ORGANISATION_CC);
}

/** Réponse de l'API data.gouv.fr → fichiers « parrainages 2027 » du Conseil : [{ url, organisation }], JSON d'abord. */
export function sourcesDataGouv(reponse) {
  const jeux = Array.isArray(reponse?.data) ? reponse.data : [];
  return jeux
    .filter((ds) => ds?.organization?.id === ORGANISATION_CC && /2027/.test(ds.title) && /parrain/i.test(ds.title))
    .flatMap((ds) => {
      const ressources = (Array.isArray(ds.resources) ? ds.resources : []).filter((r) => sourceOfficielle(r?.url, ORGANISATION_CC));
      // Un seul fichier par format, le premier : en 2022, le Conseil a gardé ses anciens fichiers à la suite du plus récent.
      return [/json/i, /csv/i].map((format) => ressources.find((r) => format.test(r.format))).filter(Boolean);
    })
    .map((r) => ({ url: r.url, organisation: ORGANISATION_CC }));
}

// ---------- Lecture d'un fichier ----------

/** '08/12/2026' ou '2026-12-08T00:00:00' → '2026-12-08'. */
const jour = (s) => String(s ?? '').trim().replace(/^(\d{2})\/(\d{2})\/(\d{4}).*/, '$3-$2-$1').slice(0, 10);

const COLONNES = { candidat: /^candidat$/, 'département': /^departement$/, mandat: /^mandat$/, 'date de publication': /^date ?(de )?publication$/ };
const OBLIGATOIRES = ['candidat', 'département', 'date de publication'];

/** Lignes brutes → { colonnes trouvées, lignes au format du Conseil }. lire(ligne, clé) rend une valeur. */
function structurer(cles, lignes, lire) {
  const cle = Object.fromEntries(Object.entries(COLONNES).map(([nom, motif]) => [nom, cles.find((c) => motif.test(norm(c)))]));
  const valeur = (l, nom) => (cle[nom] === undefined ? undefined : lire(l, cle[nom]));
  return {
    absentes: OBLIGATOIRES.filter((nom) => cle[nom] === undefined),
    lignes: lignes.map((l) => ({
      Candidat: String(valeur(l, 'candidat') ?? '').trim(),
      Departement: valeur(l, 'département'),
      Mandat: valeur(l, 'mandat'),
      DatePublication: jour(valeur(l, 'date de publication')),
    })),
  };
}

function lireCsv(txt) {
  const lignes = txt.split(/\r?\n/).filter((l) => l.trim());
  if (!lignes.length) return structurer([], []);
  const sep = lignes[0].includes(';') ? ';' : ',';
  const decouper = (l) => [...l.matchAll(new RegExp(`("([^"]|"")*"|[^${sep}]*)(${sep}|$)`, 'g'))].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')).slice(0, -1);
  const entetes = decouper(lignes[0]);
  return structurer(entetes, lignes.slice(1).map(decouper), (l, c) => l[entetes.indexOf(c)]);
}

function lireJson(txt) {
  const j = JSON.parse(txt);
  const liste = [j, j.parrainages, j.data].find(Array.isArray) || [];
  // Un élément qui n'est pas un objet devient une ligne vide, donc sans candidat : il fera refuser le fichier.
  const objets = liste.map((p) => (p && typeof p === 'object' ? p : {}));
  // « DatePublication » → « date publication », comme l'en-tête du CSV une fois normalisé.
  const cles = new Map(objets.flatMap(Object.keys).map((c) => [c.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'), c]));
  return structurer([...cles.keys()], objets, (p, c) => p[cles.get(c)]);
}

const compte = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/**
 * Lit une liste de parrainages : { parrainages } ou { refus: raison }. Ne lève jamais d'erreur.
 * Une seule ligne fausse fait refuser tout le fichier : un total amputé serait affiché comme un chiffre officiel, alors
 * qu'un refus garde les derniers chiffres justes. Les raisons ne citent jamais le contenu du fichier (journal du robot).
 */
export function lireParrainages(txt, { aujourdhui, depuis }) {
  let lu;
  try { lu = /^\s*[[{]/.test(txt) ? lireJson(txt) : lireCsv(txt); } catch { return { refus: 'fichier illisible' }; }
  const { absentes, lignes } = lu;
  if (absentes.length) return { refus: `ce n'est pas une liste de parrainages (${compte(absentes.length, 'colonne')} introuvable${absentes.length > 1 ? 's' : ''} : ${absentes.join(', ')})` };
  if (!lignes.length) return { refus: 'aucune ligne' };
  // Un nom sans aucune lettre serait rattaché au premier candidat venu : il vaut un nom absent.
  const sansCandidat = lignes.filter((l) => !norm(l.Candidat)).length;
  if (sansCandidat) return { refus: `${compte(sansCandidat, 'ligne')} sans candidat` };
  const sansDate = lignes.filter((l) => !isoValide(l.DatePublication)).length;
  if (sansDate) return { refus: `${compte(sansDate, 'ligne')} sans date de publication lisible` };
  const futures = lignes.filter((l) => l.DatePublication > aujourdhui).length;
  if (futures) return { refus: `${compte(futures, 'ligne')} avec une date de publication dans le futur` };
  // Seules les signatures publiées pour 2027 comptent (CLAUDE.md, règle 1).
  const parrainages = lignes.filter((l) => l.DatePublication >= depuis);
  if (!parrainages.length) return { refus: `${compte(lignes.length, 'signature')}, toutes antérieures au ${depuis}, élection passée` };
  return { parrainages };
}

// ---------- Cohérence de data/parrainages.json ----------

/** Raisons de ne pas croire cet état, liste vide s'il est sain. */
export function incoherences(etat, aujourdhui) {
  const constats = [];
  const ouverte = ['en-cours', 'cloture'].includes(etat?.statut);
  const nommes = Object.keys(etat?.candidats || {}).length + Object.keys(etat?.nonRattaches || {}).length;
  const publication = etat?.dernierePublication;
  if (!sourceOfficielle(etat?.source, etat?.organisation)) constats.push('la source n\'est pas le Conseil constitutionnel (son site, ou data.gouv.fr avec son identifiant dans « organisation »)');
  if ((ouverte || etat?.total) && !nommes) constats.push(`total de ${etat.total ?? 0} parrainages, mais aucun candidat`);
  if (ouverte && !isoValide(publication)) constats.push('« dernierePublication » absente ou illisible (AAAA-MM-JJ attendu)');
  else if (publication && publication > aujourdhui) constats.push(`« dernierePublication » (${publication}) est dans le futur, nous sommes le ${aujourdhui} à Paris`);
  return constats;
}

/** Contrôle de check-data. Un fichier absent n'est pas une erreur : le site s'en passe. */
export function controlerParrainages(etat, aujourdhui) {
  const erreurs = etat ? incoherences(etat, aujourdhui).map((c) => `data/parrainages.json : ${c} (relancer node scripts/sync-parrainages.mjs)`) : [];
  return { erreurs, avertissements: [] };
}

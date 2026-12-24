// Date de chaque programme : programmeModifieLe et programmeEmpreinte, dans data/candidats.json (voir README,
// « Dater un programme »). C'est la date de NOTRE dernière modification des mesures ou des positions, pas celle d'une
// annonce du candidat.
//
// Une seule définition du changement, empreinte(), partagée par dater-programmes, check-data et refresh-programmes.
// Une empreinte plutôt qu'une comparaison avec git : la CI récupère le dépôt sans historique.
// Fonctions pures : le jour est un paramètre, les fichiers et git sont lus par scripts/dater-programmes.mjs.

import { createHash } from 'node:crypto';
import { isoValide } from './lib-calendrier.mjs';

const COMMANDE = 'node scripts/dater-programmes.mjs';

/** Jour à Paris, AAAA-MM-JJ : en UTC, une date posée à 0 h 30 à Paris serait « dans le futur » pour la CI. */
export function jourParis(instant = new Date()) {
  const parties = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const lire = (type) => parties.find((p) => p.type === type).value;
  return `${lire('year')}-${lire('month')}-${lire('day')}`;
}

/** Texte sans sa mise en forme : Unicode NFC, sans espaces, une seule forme d'apostrophe et de guillemet. */
const normaliser = (texte) => String(texte ?? '').normalize('NFC').replace(/\s/g, '').replace(/[’‘ʼ]/g, '\'').replace(/[«»“”„]/g, '"');

/** Mesures et positions d'un candidat, en lignes. Ne lève jamais d'erreur : check-data signale les données mal formées. */
function contenu(candidat) {
  const mesures = Object.entries(candidat?.propositions || {}).flatMap(([theme, liste]) => (Array.isArray(liste) ? liste : [])
    .map((m) => ['mesure', theme, normaliser(m?.titre), normaliser(m?.detail), String(m?.source ?? '')]));
  const positions = Object.entries(candidat?.positions || {})
    .map(([enjeu, p]) => ['position', enjeu, normaliser(p?.valeur ?? (typeof p === 'string' ? p : '')), String(p?.source ?? '')]);
  return [...mesures, ...positions];
}

/** Empreinte des mesures et des positions : 12 caractères hexadécimaux, indépendants de l'ordre et de la mise en forme. */
export function empreinte(candidat) {
  // Tri par défaut (unités de code), pas localeCompare : le résultat ne doit pas dépendre de la version de Node.
  const lignes = contenu(candidat).map((ligne) => JSON.stringify(ligne)).sort();
  return createHash('sha256').update(JSON.stringify(lignes)).digest('hex').slice(0, 12);
}

/** Écrit les deux champs, juste après « programme » s'ils sont nouveaux (diff lisible). Modifie sur place. */
export function ecrireDate(candidat, date) {
  const champs = { programmeModifieLe: date, programmeEmpreinte: empreinte(candidat) };
  if (!Object.keys(champs).every((k) => k in candidat)) {
    const autres = Object.entries(candidat).filter(([k]) => !(k in champs));
    const rang = autres.findIndex(([k]) => k === 'programme');
    autres.splice(rang < 0 ? autres.length : rang + 1, 0, ...Object.entries(champs));
    for (const k of Object.keys(candidat)) delete candidat[k];
    Object.assign(candidat, Object.fromEntries(autres));
  }
  Object.assign(candidat, champs);
}

/** Date du jour pour les candidats dont le contenu a changé, et eux seuls. Modifie sur place ; rend les ids écrits. */
export function dater(candidats, jour) {
  const ecrits = [];
  for (const c of candidats) {
    if (c.programmeEmpreinte === empreinte(c)) continue;
    const nouveauVide = c.programmeEmpreinte === undefined && !contenu(c).length;
    ecrireDate(c, nouveauVide ? null : jour);
    ecrits.push(c.id);
  }
  return ecrits;
}

/**
 * Dernier changement de contenu d'un candidat dans l'historique, ou null si on ne peut pas savoir.
 * versions : [{ jour, commit, candidat | null }], de la plus ancienne à la plus récente. La première version ne date
 * rien : son contenu peut être plus ancien que le fichier.
 */
export function dateHistorique(versions) {
  let dernier = null;
  versions.forEach(({ jour, commit, candidat }, i) => {
    if (i && empreinte(candidat) !== empreinte(versions[i - 1].candidat)) dernier = { jour, commit };
  });
  return dernier;
}

/** Contrôle de check-data. editionEnCours (hook d'édition) : une empreinte périmée n'est alors qu'un avertissement. */
export function controlerDates(candidats, jour, { editionEnCours = false } = {}) {
  const erreurs = [], avertissements = [];
  for (const c of candidats) {
    const qui = c.id || '(sans id)';
    const { programmeModifieLe: date, programmeEmpreinte: notee } = c;
    const juste = notee === empreinte(c);
    if (notee === undefined) {
      erreurs.push(`${qui} : programme sans date, « programmeEmpreinte » absent (lancer ${COMMANDE})`);
    } else if (!juste) {
      (editionEnCours ? avertissements : erreurs).push(`${qui} : mesures ou positions modifiées sans nouvelle date (lancer ${COMMANDE})`);
    }
    if (date === undefined) {
      // Empreinte juste : le contenu n'a pas changé aujourd'hui, seul l'historique peut dire quand il l'a fait.
      if (notee !== undefined) erreurs.push(`${qui} : « programmeModifieLe » absent (lancer ${COMMANDE}${juste ? ' --depuis-git' : ''})`);
    } else if (date === null) {
      if (juste && contenu(c).length) avertissements.push(`${qui} : date du dernier changement inconnue, la fiche n'en affiche pas`);
    } else if (typeof date !== 'string' || !isoValide(date)) {
      erreurs.push(`${qui} : « programmeModifieLe » illisible (« ${date} », AAAA-MM-JJ ou null attendu) : reprendre la valeur de la branche main`);
    } else if (date > jour) {
      erreurs.push(`${qui} : « programmeModifieLe » (${date}) est dans le futur, nous sommes le ${jour} à Paris : reprendre la valeur de la branche main`);
    }
  }
  return { erreurs, avertissements };
}

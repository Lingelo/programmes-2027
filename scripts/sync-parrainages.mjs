#!/usr/bin/env node
// Suivi des parrainages (« 500 signatures ») à partir des données ouvertes du Conseil constitutionnel.
// Le Conseil publie les parrainages validés au moins deux fois par semaine pendant la collecte
// (du décret de convocation, début 2027, jusqu'au 6e vendredi avant le 1er tour).
//
// Usage : node scripts/sync-parrainages.mjs [--url <fichier json|csv>] [--sortie <chemin>]
// Sans --url, on essaie les adresses officielles prévues pour 2027, puis les jeux du Conseil sur data.gouv.fr. La
// première source qui a la forme d'une liste de parrainages (scripts/lib-parrainages.mjs), et n'est pas plus ancienne que
// les chiffres affichés, est retenue ; les autres sont refusées, avec la raison dans le journal. --url sert aux essais :
// les mêmes contrôles s'appliquent, mais check-data refusera de publier une source non officielle.

import { readFile, writeFile } from 'node:fs/promises';
import { calendrierParrainages } from './lib-calendrier.mjs';
import { jourParis } from './lib-dates.mjs';
import { ORGANISATION_CC, incoherences, lireParrainages, norm, sourcesDataGouv } from './lib-parrainages.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, t) => (a.startsWith('--') ? [...acc, [a.slice(2), t[i + 1]]] : acc), []));
const DATA = new URL('../data/candidats.json', import.meta.url);
const SORTIE = args.sortie ? new URL(args.sortie, `file://${process.cwd()}/`) : new URL('../data/parrainages.json', import.meta.url);
const UA = 'programmes-2027/1.0 (https://github.com/lingelo/programmes-2027)';
const SEUIL = 500;
const MIN_DEPARTEMENTS = 30;
const MAX_PAR_DEPARTEMENT = 50; // 1/10e des 500 signatures
// Garde-fou : la collecte s'ouvre au plus tôt fin 2026, les signatures plus anciennes sont celles d'une élection passée.
const DEBUT_2027 = args.depuis || '2026-12-01';

const SOURCES_OFFICIELLES = [
  'https://presidentielle2027.conseil-constitutionnel.fr/telechargement/parrainagestotal.json',
  'https://presidentielle2027.conseil-constitutionnel.fr/telechargement/parrainagestotal.csv',
];

/** Texte du fichier, ou null s'il n'est pas publié ou si le site ne répond pas. */
async function telecharger(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
  } catch {
    return null;
  }
}

/** Fichiers « parrainages 2027 » du Conseil constitutionnel sur data.gouv.fr (copie officielle). */
async function chercherDataGouv() {
  const txt = await telecharger(`https://www.data.gouv.fr/api/1/datasets/?q=parrainages%20presidentielle%202027&organization=${ORGANISATION_CC}&page_size=10`);
  // Le filtre « organization » de la requête ne suffit pas : sourcesDataGouv relit le producteur de chaque jeu.
  try { return sourcesDataGouv(JSON.parse(txt)); } catch { return []; }
}

/** Dans le journal, et en avertissement sur la page du robot GitHub. */
function signaler(message) {
  console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=Parrainages::' : ''}${message}`);
}

const precedent = JSON.parse(await readFile(SORTIE, 'utf8').catch(() => 'null'));
const data = JSON.parse(await readFile(DATA, 'utf8'));
const aujourdhui = jourParis(); // le Conseil date ses publications à l'heure de Paris

// Recopié de meta.election à chaque écriture, en entier : une date du fichier précédent ne survit jamais.
const calendrier = calendrierParrainages(data.meta.election);

// Les chiffres déjà affichés ne comptent que s'ils sont sains : le statut « en-cours » ne le prouve pas, un fichier
// étranger lu une fois resterait affiché, ou ferait écarter les vrais fichiers.
const ouverte = ['en-cours', 'cloture'].includes(precedent?.statut);
const constats = ouverte ? incoherences(precedent, aujourdhui) : [];
const precedentSain = ouverte && !constats.length;

/** Aucune signature 2027 à lire : on garde les derniers chiffres connus, s'ils sont sains, avec le calendrier à jour. */
async function conserver(message) {
  if (constats.length) signaler(`État précédent abandonné : ${constats.join(' ; ')}`);
  const sortie = precedentSain
    ? { ...precedent, verifieLe: aujourdhui, calendrier, sourceIndisponible: true }
    : {
        statut: 'pas-ouverte',
        verifieLe: aujourdhui,
        regles: { seuil: SEUIL, minDepartements: MIN_DEPARTEMENTS, maxParDepartement: MAX_PAR_DEPARTEMENT },
        calendrier,
        source: 'https://www.conseil-constitutionnel.fr',
        candidats: {},
      };
  await writeFile(SORTIE, JSON.stringify(sortie, null, 2) + '\n');
  console.log(`${message} (statut : ${sortie.statut}).`);
}

// ---------- Récupération ----------
let refusees = 0;
/**
 * Raison d'écarter une liste valable mais en retard sur les chiffres affichés, ou null. La copie de data.gouv.fr peut
 * être en retard sur le site du Conseil. On compare les dates, pas les totaux : un total en baisse peut être une correction.
 */
function retard(dernierePublication) {
  if (!precedentSain || dernierePublication >= precedent.dernierePublication) return null;
  return `dernière publication le ${dernierePublication}, plus ancienne que celle des chiffres affichés (${precedent.dernierePublication})`;
}
/** Première source lisible et à jour : { url, organisation, parrainages, dernierePublication }, ou null. */
async function premiereLisible(sources) {
  for (const { url, organisation } of sources) {
    const txt = await telecharger(url);
    if (txt === null) continue;
    const { refus, parrainages } = lireParrainages(txt, { aujourdhui, depuis: DEBUT_2027 });
    const dernierePublication = parrainages?.map((p) => p.DatePublication).sort().at(-1);
    const raison = refus || retard(dernierePublication);
    if (!raison) return { url, organisation, parrainages, dernierePublication };
    refusees++;
    signaler(`Source refusée : ${url} : ${raison}`);
  }
  return null;
}
const retenue = args.url
  ? await premiereLisible([{ url: args.url }])
  : await premiereLisible(SOURCES_OFFICIELLES.map((url) => ({ url }))) || await premiereLisible(await chercherDataGouv());

if (!retenue) {
  await conserver(refusees ? 'Aucune liste de parrainages lisible et à jour' : 'Aucune publication officielle trouvée');
  process.exit(0);
}
const { parrainages, dernierePublication } = retenue;

// ---------- Agrégation ----------
// Un candidat retiré n'a plus de fiche (js/app.js) : ses parrainages restent dans nonRattaches, sous leur nom officiel.
const index = new Map(data.candidats.filter((c) => c.statut !== 'retiré').map((c) => [norm(`${c.nom} ${c.prenom}`), c.id]));
const trouverId = (nomCC) => {
  const n = norm(nomCC);
  if (index.has(n)) return index.get(n);
  for (const [k, id] of index) if (n.includes(k) || k.includes(n)) return id;
  return null;
};

const parCand = new Map();
for (const p of parrainages) {
  const cle = p.Candidat;
  if (!parCand.has(cle)) parCand.set(cle, { total: 0, deps: new Map(), mandats: new Map(), dates: new Map() });
  const a = parCand.get(cle);
  a.total++;
  a.deps.set(p.Departement, (a.deps.get(p.Departement) || 0) + 1);
  a.mandats.set(p.Mandat, (a.mandats.get(p.Mandat) || 0) + 1);
  a.dates.set(p.DatePublication, (a.dates.get(p.DatePublication) || 0) + 1);
}

const candidats = {};
const nonRattaches = {};
for (const [nomCC, a] of parCand) {
  const deps = [...a.deps.values()];
  // Signatures qui comptent pour le seuil : 50 maximum par département
  const retenues = deps.reduce((s, n) => s + Math.min(n, MAX_PAR_DEPARTEMENT), 0);
  let cumul = 0;
  const historique = [...a.dates.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([date, n]) => ({ date, cumul: (cumul += n) }));
  const fiche = {
    nomOfficiel: nomCC,
    total: a.total,
    departements: a.deps.size,
    retenues,
    seuilAtteint: retenues >= SEUIL && a.deps.size >= MIN_DEPARTEMENTS,
    mandats: Object.fromEntries([...a.mandats.entries()].sort((x, y) => y[1] - x[1])),
    historique,
  };
  const id = trouverId(nomCC);
  if (id) candidats[id] = fiche; else nonRattaches[nomCC] = fiche;
}

const sortie = {
  statut: aujourdhui > calendrier.cloture ? 'cloture' : 'en-cours',
  verifieLe: aujourdhui,
  dernierePublication,
  total: parrainages.length,
  regles: { seuil: SEUIL, minDepartements: MIN_DEPARTEMENTS, maxParDepartement: MAX_PAR_DEPARTEMENT },
  calendrier,
  source: retenue.url,
  organisation: retenue.organisation, // producteur du jeu, seulement si le fichier vient de data.gouv.fr
  candidats,
  nonRattaches,
};
await writeFile(SORTIE, JSON.stringify(sortie, null, 2) + '\n');
console.log(`${parrainages.length} parrainages, ${Object.keys(candidats).length} candidats rattachés, ${Object.keys(nonRattaches).length} non rattachés. Dernière publication : ${sortie.dernierePublication}.`);

// Calendrier de l'élection : une seule source, meta.election dans data/candidats.json (voir SPEC.md).
// Ces tests n'écrivent aucune date réelle du calendrier : ils utilisent des calendriers fictifs, ou lisent
// meta.election. Changer le calendrier ne doit pas obliger à modifier ce fichier.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { controlerCoherence, controlerCopies, controlerSources, dateFr } from '../scripts/lib-calendrier.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const lireJson = (p) => JSON.parse(readFileSync(RACINE + p, 'utf8'));

// Calendrier fictif et lointain : les jalons passés sortent de la frise, des dates proches casseraient ces tests.
const LOINTAIN = {
  tour1: '2042-04-13', tour2: '2042-04-27', convocationAuPlusTard: '2042-02-02', clotureParrainages: '2042-03-07',
  source: 'https://exemple.test/tours', sourceCloture: 'https://exemple.test/cloture',
};
// Copie périmée du robot : le site ne doit jamais la lire.
const PARRAINAGES_PERIMES = {
  statut: 'pas-ouverte', verifieLe: '2026-12-23', regles: { seuil: 500, minDepartements: 30, maxParDepartement: 50 },
  calendrier: { ouverture: 'texte périmé', cloture: '2041-01-15' }, candidats: {},
};

/** Exécute js/app.js avec le calendrier fictif et rend le HTML produit par `expression`. */
function rendre(expression, parrainages = PARRAINAGES_PERIMES) {
  const candidats = lireJson('data/candidats.json');
  candidats.meta.election = LOINTAIN;
  return valeursCalculees({
    donnees: { 'data/candidats.json': candidats, 'data/parrainages.json': parrainages },
    extraction: `JSON.stringify(${expression})`,
  });
}

// ---------- Affichage : tout vient de meta.election ----------

test('dateFr : date longue en français, « 1er » pour le premier du mois', () => {
  assert.equal(dateFr('2042-04-13'), '13 avril 2042');
  assert.equal(dateFr('2042-02-01'), '1er février 2042');
});

test('frise de l’accueil : clôture et tours suivent meta.election', async () => {
  const html = await rendre('blocFrise()');
  for (const iso of [LOINTAIN.clotureParrainages, LOINTAIN.tour1, LOINTAIN.tour2]) {
    assert.ok(html.includes(`<time datetime="${iso}">${dateFr(iso)}</time>`), `jalon ${iso} absent de la frise`);
  }
  assert.ok(!html.includes(PARRAINAGES_PERIMES.calendrier.cloture), 'la frise lit encore data/parrainages.json');
});

test('page Signatures : ouverture et clôture suivent meta.election', async () => {
  const html = await rendre('(vueParrainages(), app.innerHTML)');
  assert.ok(html.includes('<b>le lendemain de la publication du décret de convocation des électeurs, qui doit paraître au plus tard le 2 février 2042</b>'), 'ouverture attendue absente');
  assert.ok(html.includes('<b>7 mars 2042 au plus tard</b>'), 'clôture attendue absente');
  assert.ok(!html.includes('texte périmé'), 'la page lit encore data/parrainages.json');
});

test('page Signatures : le calendrier s’affiche même sans data/parrainages.json', async () => {
  const html = await rendre('(vueParrainages(), app.innerHTML)', null);
  assert.ok(html.includes('<b>7 mars 2042 au plus tard</b>'), 'clôture attendue absente');
});

test('fiche d’un candidat : l’encart Parrainages suit meta.election', async () => {
  const html = await rendre('blocParrainagesFiche(state.data.candidats[0])');
  assert.ok(html.includes('(ouverture le lendemain de la publication du décret de convocation des électeurs, qui doit paraître au plus tard le 2 février 2042)'), 'ouverture attendue absente');
});

// ---------- Robot des parrainages : il recopie meta.election, il n'écrit jamais ses propres dates ----------

const INJOIGNABLE = 'http://127.0.0.1:1/'; // port fermé : aucun réseau externe dans les tests
const CALENDRIER_PERIME = { ouverture: 'texte périmé', cloture: '2041-01-15' };

/** Lance le vrai script vers un fichier temporaire et rend le JSON écrit. */
function synchroniser({ url = INJOIGNABLE, precedent = null }) {
  const dossier = mkdtempSync(join(tmpdir(), 'parrainages-'));
  try {
    const sortie = join(dossier, 'parrainages.json');
    if (precedent) writeFileSync(sortie, JSON.stringify(precedent));
    execFileSync(process.execPath, [`${RACINE}scripts/sync-parrainages.mjs`, '--url', url, '--sortie', sortie], { stdio: 'pipe' });
    return JSON.parse(readFileSync(sortie, 'utf8'));
  } finally { rmSync(dossier, { recursive: true, force: true }); }
}
const fichierParrainages = (date) => `data:application/json,${encodeURIComponent(JSON.stringify([
  { Candidat: 'DUPONT Camille', Departement: 'Ain', Mandat: 'Maire', DatePublication: date },
]))}`;
/** Calendrier attendu dans data/parrainages.json : exactement celui de la source, sans champ hérité. */
function calendrierAttendu() {
  const { convocationAuPlusTard, clotureParrainages } = lireJson('data/candidats.json').meta.election;
  return { convocationAuPlusTard, cloture: clotureParrainages };
}

test('robot, source absente : calendrier de meta.election', () => {
  const s = synchroniser({});
  assert.equal(s.statut, 'pas-ouverte');
  assert.deepEqual(s.calendrier, calendrierAttendu());
});

test('robot, source indisponible pendant la collecte : chiffres conservés, calendrier corrigé', () => {
  const precedent = { statut: 'en-cours', total: 12, dernierePublication: '2027-02-09', calendrier: CALENDRIER_PERIME, candidats: { x: { total: 12 } } };
  const s = synchroniser({ precedent });
  assert.deepEqual(s.calendrier, calendrierAttendu());
  assert.equal(s.statut, 'en-cours');
  assert.equal(s.total, 12);
  assert.deepEqual(s.candidats, precedent.candidats);
  assert.equal(s.sourceIndisponible, true);
});

test('robot, parrainages reçus : calendrier et statut suivent meta.election', () => {
  const s = synchroniser({ url: fichierParrainages('2027-02-09'), precedent: { statut: 'pas-ouverte', calendrier: CALENDRIER_PERIME } });
  assert.equal(s.total, 1);
  assert.deepEqual(s.calendrier, calendrierAttendu());
  assert.equal(s.statut, s.verifieLe > s.calendrier.cloture ? 'cloture' : 'en-cours');
});

test('robot, fichier d’une élection passée : signatures ignorées, calendrier corrigé', () => {
  const s = synchroniser({ url: fichierParrainages('2022-02-01'), precedent: { statut: 'pas-ouverte', calendrier: CALENDRIER_PERIME, candidats: {} } });
  assert.equal(s.statut, 'pas-ouverte');
  assert.deepEqual(s.candidats, {});
  assert.deepEqual(s.calendrier, calendrierAttendu());
});

test('robot, fichier d’une élection passée sans fichier précédent : structure complète', () => {
  const s = synchroniser({ url: fichierParrainages('2022-02-01') });
  assert.equal(s.statut, 'pas-ouverte');
  assert.equal(s.regles.seuil, 500);
  assert.deepEqual(s.calendrier, calendrierAttendu());
});

// ---------- Contrôles de check-data : données et sources ----------

test('cohérence : le vrai calendrier et le calendrier fictif sont valides', () => {
  assert.deepEqual(controlerCoherence(lireJson('data/candidats.json').meta.election).erreurs, []);
  assert.deepEqual(controlerCoherence(LOINTAIN), { erreurs: [], avertissements: [] });
});

for (const [cas, changement, motif] of [
  ['2nd tour à 15 jours', { tour2: '2042-04-28' }, /tour2.*14 jours/],
  ['clôture après le 1er tour', { clotureParrainages: '2042-04-20' }, /ordre/],
  ['décret après la clôture', { convocationAuPlusTard: '2042-03-08' }, /ordre/],
  ['date absente', { clotureParrainages: undefined }, /clotureParrainages/],
  ['date qui n’existe pas', { tour1: '2042-02-30' }, /tour1/],
  ['source absente', { sourceCloture: undefined }, /sourceCloture/],
  ['source réduite à une page d’accueil', { source: 'https://exemple.test/' }, /source/],
]) {
  test(`cohérence : ${cas} = erreur`, () => {
    const { erreurs } = controlerCoherence({ ...LOINTAIN, ...changement });
    assert.ok(erreurs.some((e) => motif.test(e) && e.includes('meta.election')), `erreur attendue ${motif}, reçu : ${erreurs.join(' | ')}`);
  });
}

test('cohérence : bloc meta.election absent = erreur, pas de plantage', () => {
  assert.ok(controlerCoherence(undefined).erreurs.length > 0);
});

test('cohérence : une clôture qui n’est pas le 6e vendredi avant le 1er tour = avertissement seulement', () => {
  const r = controlerCoherence({ ...LOINTAIN, clotureParrainages: '2042-03-06' });
  assert.deepEqual(r.erreurs, []);
  assert.match(r.avertissements.join(), /6e vendredi/);
});

test('copies : data/parrainages.json doit reprendre exactement meta.election', () => {
  const calendrier = { convocationAuPlusTard: LOINTAIN.convocationAuPlusTard, cloture: LOINTAIN.clotureParrainages };
  const verifier = (c) => controlerCopies({ election: LOINTAIN, parrainages: { calendrier: c }, listeOfficielle: null }).erreurs;
  assert.deepEqual(verifier(calendrier), []);
  for (const faux of [undefined, { ...calendrier, cloture: '2042-03-14' }, { ...calendrier, ouverture: 'texte périmé' }]) {
    assert.match(verifier(faux).join(), /data\/parrainages\.json.*sync-parrainages\.mjs/);
  }
});

test('copies : la recherche de la liste officielle couvre de la clôture au 2nd tour', () => {
  const verifier = (listeOfficielle) => controlerCopies({ election: LOINTAIN, parrainages: null, listeOfficielle }).erreurs;
  assert.deepEqual(verifier({ periode: { debut: '2042-02-01', fin: '2042-05-31' } }), []);
  assert.deepEqual(verifier({ statut: 'publiee' }), [], 'liste publiée : plus de période, pas d’erreur');
  assert.match(verifier({ periode: { debut: '2042-03-10', fin: '2042-05-31' } }).join(), /data\/liste-officielle\.json/);
  assert.match(verifier({ periode: { debut: '2042-02-01', fin: '2042-04-20' } }).join(), /data\/liste-officielle\.json/);
});

const sources = (texte, chemin = 'js/app.js') => controlerSources({ election: LOINTAIN, fichiers: [{ chemin, texte }] }).erreurs;

for (const ligne of [
  "const CLOTURE_PARRAINAGES = '2042-03-14';",
  "const tour1 = '2042-04-20';",
  "const dateTour = '2042-04-20';",
  '(1er tour le 20 avril, 2nd tour le 27 avril 2042)',
  'Le premier tour a lieu le 20/04/2042.',
  'au 2nd tour, le 4 mai 2042',
  'Clôture des parrainages : 1er avril',
  '1<sup>er</sup> tour : 1<sup>er</sup>&nbsp;avril 2042',
  'Tours les 20 et 27 avril 2042',
  'Le décret paraît le 9 février',
]) {
  test(`sources : date divergente refusée, avec fichier et ligne — ${ligne}`, () => {
    const erreurs = sources(`première ligne\n${ligne}`);
    assert.equal(erreurs.length, 1, erreurs.join(' | '));
    assert.match(erreurs[0], /^js\/app\.js:2 : .*meta\.election/);
  });
}

for (const ligne of [
  '1er tour le 13 avril 2042, 2nd tour le 27/04/2042', // dates de la source
  '1er tour du 20 avril 2025', // autre année
  'mesuré le 12/01/2042', // aucun mot du calendrier
  "const MENTIONS_MAJ = '2042-02-10';",
  "const PERIODE = { debut: '2042-02-01', fin: '2042-05-31' };",
  'de retour le 12 mars, autour du 14 mars', // « tour » à l'intérieur d'un mot
  'parrainages de 5 maires', // « mai » au début d'un mot
  'collecte de février à mai 2042, liste en mars 2042', // mois sans jour
]) {
  test(`sources : pas de faux positif — ${ligne}`, () => assert.deepEqual(sources(ligne), []));
}

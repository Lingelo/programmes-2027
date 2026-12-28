// Calendrier de l'élection : une seule source, meta.election dans data/candidats.json (voir SPEC.md).
// Ces tests n'écrivent aucune date réelle du calendrier : ils utilisent des calendriers fictifs, ou lisent
// meta.election. Changer le calendrier ne doit pas obliger à modifier ce fichier.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { controlerCoherence, controlerCopies, controlerPages, controlerSources, dateFr } from '../scripts/lib-calendrier.mjs';
import { dater, jourParis } from '../scripts/lib-dates.mjs';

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
const PUBLIE = '2026-12-08'; // acceptée (après le 1er décembre 2026) et déjà passée : une date future est refusée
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
  const precedent = { statut: 'en-cours', total: 12, dernierePublication: PUBLIE, source: 'https://presidentielle2027.conseil-constitutionnel.fr/telechargement/parrainagestotal.json', calendrier: CALENDRIER_PERIME, candidats: { x: { total: 12 } } };
  const s = synchroniser({ precedent });
  assert.deepEqual(s.calendrier, calendrierAttendu());
  assert.equal(s.statut, 'en-cours');
  assert.equal(s.total, 12);
  assert.deepEqual(s.candidats, precedent.candidats);
  assert.equal(s.sourceIndisponible, true);
});

test('robot, parrainages reçus : calendrier et statut suivent meta.election', () => {
  const s = synchroniser({ url: fichierParrainages(PUBLIE), precedent: { statut: 'pas-ouverte', calendrier: CALENDRIER_PERIME } });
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

// ---------- Contrôle de check-data : pages générées ----------

const BANDEAU = (e) => `<div class="ticker__track" id="ticker">J-9 avant le 1er tour · 1er tour le ${dateFr(e.tour1)} · 2nd tour le ${dateFr(e.tour2)} · Mis à jour le 23 décembre 2041 · </div>`;
const LD = (...graphe) => `<script type="application/ld+json">${JSON.stringify({ '@graph': graphe })}</script>`;
const FAQ = (name, text) => LD({ '@type': 'FAQPage', mainEntity: [{ name, acceptedAnswer: { text } }] });
const EVENEMENT = (e) => LD({ '@type': 'Event', startDate: e.tour1 });
const jma = (iso) => iso.split('-').reverse().join('/');

/** Rendu réel de js/app.js (bandeau compris) pour ce calendrier et ces parrainages. */
async function rendu(election, vue, parrainages = PARRAINAGES_PERIMES) {
  const candidats = lireJson('data/candidats.json');
  candidats.meta.election = { ...LOINTAIN, ...election };
  const [bandeau, corps] = await valeursCalculees({
    donnees: { 'data/candidats.json': candidats, 'data/parrainages.json': parrainages },
    extraction: `JSON.stringify([document.getElementById('ticker').textContent, (${vue}, app.innerHTML)])`,
  });
  return `<div id="ticker">${bandeau}</div>${corps}`;
}
const pagesErreurs = (election, ...pages) => controlerPages({ election, pages: pages.map(([chemin, html]) => ({ chemin, html })) }).erreurs;

const COLLECTE_OUVERTE = { ...PARRAINAGES_PERIMES, statut: 'en-cours', dernierePublication: '2042-02-10', total: 0, source: 'https://exemple.test/p' };
const dansNJours = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

for (const [etat, election, parrainages] of [
  ['collecte pas ouverte', LOINTAIN, PARRAINAGES_PERIMES],
  ['collecte ouverte', LOINTAIN, COLLECTE_OUVERTE],
  ['clôture passée', { ...LOINTAIN, convocationAuPlusTard: dansNJours(-60), clotureParrainages: dansNJours(-30), tour1: dansNJours(7), tour2: dansNJours(21) }, { ...COLLECTE_OUVERTE, statut: 'cloture' }],
  ['entre les deux tours', { ...LOINTAIN, convocationAuPlusTard: dansNJours(-77), clotureParrainages: dansNJours(-44), tour1: dansNJours(-7), tour2: dansNJours(7) }, { ...COLLECTE_OUVERTE, statut: 'cloture' }],
  ['après l’élection', { ...LOINTAIN, convocationAuPlusTard: '2020-02-03', clotureParrainages: '2020-03-06', tour1: '2020-04-12', tour2: '2020-04-26' }, { ...COLLECTE_OUVERTE, statut: 'cloture' }],
]) {
  test(`pages, ${etat} : rendu réel accepté, puis refusé si le calendrier change`, async () => {
    const accueil = ['index.html', await rendu(election, 'vueAccueil()', parrainages) + EVENEMENT(election)];
    const candidatures = ['candidats/index.html', await rendu(election, 'vueCandidatures()', parrainages) + FAQ('Quand a lieu l\'élection présidentielle ?', `Le premier tour a lieu le ${jma(election.tour1)} et le second tour le ${jma(election.tour2)}.`)];
    const signatures = ['signatures/index.html', await rendu(election, 'vueParrainages()', parrainages) + FAQ('Quand a lieu la collecte des parrainages ?', `au plus tard le ${dateFr(election.convocationAuPlusTard)}. Elle se termine le ${dateFr(election.clotureParrainages)}.`)];
    const fiche = ['candidat/philippe/index.html', await rendu(election, "vueCandidat('philippe')", parrainages)];
    assert.deepEqual(pagesErreurs(election, accueil, candidatures, signatures, fiche), []);
    const change = { convocationAuPlusTard: '2043-02-02', clotureParrainages: '2043-03-06', tour1: '2043-04-12', tour2: '2043-04-26' };
    for (const page of [accueil, candidatures, signatures, fiche]) {
      assert.ok(pagesErreurs({ ...LOINTAIN, ...change }, page).length > 0, `${page[0]} périmée non détectée`);
    }
  });
}

// Une seule zone périmée à la fois : le message nomme la page, la zone et la commande à lancer.
const PERIME = { ...LOINTAIN, convocationAuPlusTard: '2042-02-09', clotureParrainages: '2042-03-14', tour1: '2042-04-20', tour2: '2042-05-04' };
const jalon = (libelle, iso, texte = dateFr(iso)) => `<b class="frise__libelle">${libelle}</b> <time datetime="${iso}">${texte}</time>`;
for (const [zone, chemin, bon, perime] of [
  ['bandeau', 'methodo/index.html', '', null],
  ['startDate', 'index.html', EVENEMENT(LOINTAIN), EVENEMENT(PERIME)],
  ['pastille', 'index.html', `${EVENEMENT(LOINTAIN)}<span>1er tour · 13 avril</span>`, `${EVENEMENT(LOINTAIN)}<span>1er tour · 20 avril</span>`],
  ['frise', 'index.html', EVENEMENT(LOINTAIN) + jalon('Clôture des parrainages', LOINTAIN.clotureParrainages), EVENEMENT(LOINTAIN) + jalon('Clôture des parrainages', PERIME.clotureParrainages)],
  ['frise', 'index.html', EVENEMENT(LOINTAIN) + jalon('1<sup>er</sup> tour', LOINTAIN.tour1), EVENEMENT(LOINTAIN) + jalon('1<sup>er</sup> tour', LOINTAIN.tour1, dateFr(PERIME.tour1))],
  ['FAQ', 'candidats/index.html', FAQ('Quand a lieu l\'élection ?', '13/04/2042 et 27/04/2042'), FAQ('Quand a lieu l\'élection ?', '13/04/2042 et 04/05/2042')],
  ['FAQ', 'signatures/index.html', FAQ('Quand a lieu la collecte ?', '2 février 2042, 7 mars 2042'), FAQ('Quand a lieu la collecte ?', '2 février 2042, 14 mars 2042')],
]) {
  test(`pages : ${zone} périmé dans ${chemin} = erreur (${perime === null ? 'bandeau' : perime.slice(-60)})`, () => {
    assert.deepEqual(pagesErreurs(LOINTAIN, [chemin, BANDEAU(LOINTAIN) + bon]), []);
    const erreurs = pagesErreurs(LOINTAIN, [chemin, perime === null ? BANDEAU(PERIME) : BANDEAU(LOINTAIN) + perime]);
    assert.ok(erreurs.length > 0, 'aucune erreur');
    for (const e of erreurs) assert.match(e, new RegExp(`^${chemin} : ${zone}.*build-site\\.mjs`));
  });
}

test('pages : une date sans année prend celle de la date attendue', () => {
  const e = { ...LOINTAIN, tour1: '2041-12-22', tour2: '2042-01-05' };
  const frise = '<div class="panneau frise" data-defile="frise" data-cible="2042-01-05"><h2 id="titre-frise">Calendrier jusqu\'au 5 janvier</h2>';
  assert.deepEqual(pagesErreurs(e, ['index.html', BANDEAU(e) + EVENEMENT(e) + frise]), []);
});

test('pages : zone obligatoire introuvable = erreur, jamais un contrôle à vide', () => {
  assert.match(pagesErreurs(LOINTAIN, ['methodo/index.html', '<p>vide</p>']).join(), /bandeau/);
  assert.match(pagesErreurs(LOINTAIN, ['index.html', BANDEAU(LOINTAIN)]).join(), /startDate/);
  assert.match(pagesErreurs(LOINTAIN, ['candidats/index.html', BANDEAU(LOINTAIN)]).join(), /FAQ/);
  assert.match(pagesErreurs(LOINTAIN, ['signatures/index.html', `${BANDEAU(LOINTAIN)}<script type="application/ld+json">{illisible</script>`]).join(), /FAQ/);
});

test('pages : une même erreur sur plusieurs pages tient en une ligne', () => {
  const erreurs = pagesErreurs(LOINTAIN, ...['a', 'b', 'c'].map((x) => [`theme/${x}/index.html`, BANDEAU({ ...LOINTAIN, tour2: '2042-05-04' })]));
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0], /^theme\/a\/index\.html \(et 2 autres pages\) : bandeau/);
});

// ---------- Bout en bout : les vrais scripts, dans une copie temporaire du dépôt ----------

test('un seul endroit à modifier : meta.election, puis synchro et build, et check-data refuse toute divergence', async (t) => {
  const copie = mkdtempSync(join(tmpdir(), 'calendrier-'));
  t.after(() => rmSync(copie, { recursive: true, force: true }));
  const exclus = new Set(['.git', 'node_modules', 'img', 'tests'].map((x) => join(RACINE, x)));
  cpSync(RACINE, copie, { recursive: true, filter: (source) => !exclus.has(source) });
  symlinkSync(join(RACINE, 'node_modules'), join(copie, 'node_modules'));
  const lire = (p) => readFileSync(join(copie, p), 'utf8');
  const ecrire = (p, texte) => writeFileSync(join(copie, p), texte);
  const lancer = (script, ...args) => {
    const r = spawnSync(process.execPath, [`scripts/${script}`, ...args], { cwd: copie, encoding: 'utf8' });
    return { ok: r.status === 0, sortie: r.stdout + r.stderr };
  };
  const refuse = (...motifs) => {
    const r = lancer('check-data.mjs');
    assert.equal(r.ok, false, 'check-data aurait dû échouer');
    for (const m of motifs) assert.match(r.sortie, m);
  };
  const accepte = (quand) => { const r = lancer('check-data.mjs'); assert.ok(r.ok, `${quand} : ${r.sortie}`); };

  // Tout le calendrier glisse d'une semaine. Seuls quelques candidats gardent une page (les autres sont
  // « retirés ») : mêmes scripts, mais quelques secondes de génération au lieu d'une minute.
  const donnees = JSON.parse(lire('data/candidats.json'));
  const e = donnees.meta.election;
  for (const k of ['convocationAuPlusTard', 'clotureParrainages', 'tour1', 'tour2']) {
    e[k] = new Date(Date.parse(`${e[k]}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10);
  }
  donnees.candidats.filter((c) => c.statut !== 'retiré').slice(3).forEach((c) => { c.statut = 'retiré'; });
  ecrire('data/candidats.json', JSON.stringify(donnees, null, 2));
  // État de collecte fixé : le test ne doit pas dépendre de ce que le robot aura écrit au printemps.
  ecrire('data/parrainages.json', JSON.stringify(PARRAINAGES_PERIMES));

  refuse(/^data\/parrainages\.json : /m, /^index\.html .*bandeau/m, /^signatures\/index\.html : FAQ/m, /^candidats\/index\.html : FAQ/m);

  const synchro = lancer('sync-parrainages.mjs', '--url', INJOIGNABLE);
  assert.ok(synchro.ok, synchro.sortie);
  const build = lancer('build-site.mjs');
  assert.ok(build.ok, build.sortie);
  accepte('après synchro et build');
  for (const iso of [e.tour1, e.tour2]) assert.ok(lire('index.html').includes(dateFr(iso)), `${iso} absent de l'accueil`);
  for (const iso of [e.convocationAuPlusTard, e.clotureParrainages]) assert.ok(lire('signatures/index.html').includes(dateFr(iso)), `${iso} absent de la page Signatures`);

  // Une date légitime dans une mesure ou dans du code ne bloque rien.
  const etrangere = new Date(Date.parse(`${e.clotureParrainages}T00:00:00Z`) + 86400000).toISOString().slice(0, 10); // lendemain de la clôture
  const mesure = donnees.candidats.flatMap((c) => Object.values(c.propositions || {}).flat())[0];
  mesure.detail += ` Référendum le ${dateFr(etrangere)}, avant le 1er tour.`;
  dater(donnees.candidats, jourParis()); // une mesure modifiée porte une nouvelle date (tests/dates.test.mjs)
  ecrire('data/candidats.json', JSON.stringify(donnees, null, 2));
  ecrire('scripts/exemple.mjs', "// 1er tour du 18 avril 2025\n// mesuré le 12/01/2027\nexport const MENTIONS_MAJ = '2027-02-10';\n");
  // Un candidat sans page non plus : la CI et le robot lancent check-data avant build-site.
  rmSync(join(copie, 'candidat', donnees.candidats.find((c) => c.statut !== 'retiré').id), { recursive: true });
  accepte('dates légitimes hors calendrier, candidat sans page');

  // Une divergence par fichier : chacune est nommée.
  const originaux = {};
  const modifier = (p, f) => { originaux[p] = lire(p); ecrire(p, f(originaux[p])); };
  modifier('js/app.js', (s) => `${s}\n// 1er tour le ${dateFr(etrangere)}\n`);
  modifier('scripts/og-images.mjs', (s) => `${s}\n// 1er tour · ${etrangere}\n`);
  modifier('README.md', (s) => `${s}\n1er tour le ${dateFr(etrangere).replace(/ \d{4}$/, '')}.\n`);
  modifier('CLAUDE.md', (s) => `${s}\nClôture : ${jma(etrangere)}\n`);
  modifier('signatures/index.html', (s) => s.replaceAll(dateFr(e.clotureParrainages), dateFr(etrangere)));
  modifier('data/parrainages.json', (s) => s.replace(e.clotureParrainages, etrangere));
  refuse(/^js\/app\.js:\d+ : /m, /^scripts\/og-images\.mjs:\d+ : /m, /^README\.md:\d+ : /m, /^CLAUDE\.md:\d+ : /m,
    /^signatures\/index\.html : FAQ/m, /^signatures\/index\.html : Clôture/m, /^data\/parrainages\.json : /m);
  for (const [p, texte] of Object.entries(originaux)) ecrire(p, texte);
  accepte('fichiers restaurés');

  e.tour2 = e.tour1;
  ecrire('data/candidats.json', JSON.stringify(donnees, null, 2));
  refuse(/^meta\.election \(data\/candidats\.json\) : tour2/m);
});

test('pages : une date dans une mesure ou une source de candidat n’est pas contrôlée', () => {
  assert.deepEqual(pagesErreurs(LOINTAIN, ['candidat/x/index.html', `${BANDEAU(LOINTAIN)}<p>Référendum le 20 avril 2042, jour du 1er tour. Source du 14 mars 2042.</p>`]), []);
});

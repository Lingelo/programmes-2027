// Parrainages : provenance et forme des fichiers acceptés par le robot, et contrôle de data/parrainages.json.
// Les tests lancent les vrais scripts, sans réseau : fetch est remplacé avant leur chargement.
// Panne du 25/12/2026 : un calendrier publié par un tiers sur data.gouv.fr a été compté comme 10 parrainages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { jourParis } from '../scripts/lib-dates.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const donnees = JSON.parse(readFileSync(`${RACINE}data/candidats.json`, 'utf8'));
const suivi = donnees.candidats.find((c) => c.statut !== 'retiré');
const nomOfficiel = (c) => `${c.nom.toUpperCase()} ${c.prenom}`;

const CC = '540f9a01a3a72928898af4a3'; // Conseil constitutionnel, lu dans l'API de data.gouv.fr le 28/12/2026
const TIERS = '6ad38bc449b7c72f73427fce'; // Swipe Your President
const SITE_CC = 'https://presidentielle2027.conseil-constitutionnel.fr/telechargement/parrainagestotal';
const API = 'https://www.data.gouv.fr/api/1/datasets/';
const FICHIER = 'https://static.data.gouv.fr/resources/jeu/parrainages';
const PUBLIE = '2026-12-08'; // après le 1er décembre 2026, et déjà passé quand ces tests ont été écrits
const RECENTE = '2026-12-22'; // publication suivante, passée elle aussi
const DEMAIN = jourParis(new Date(Date.now() + 36 * 3600000));

// Même format que les fichiers de 2022 du Conseil constitutionnel (en-têtes, guillemets, dates), noms fictifs.
const jma = (iso) => iso.split('-').reverse().join('/');
const CSV = (lignes) => ['Civilité;Nom;Prénom;Mandat;Circonscription;Département;Candidat;"Date de publication"',
  ...lignes.map(([candidat, date = PUBLIE, dep = 'Aisne']) => `M.;EXEMPLE;Jean-Marie;Maire;"Le Bourg";${dep};${candidat && `"${candidat}"`};${jma(date)}`), ''].join('\r\n');
const JSON_CC = (lignes) => JSON.stringify(lignes.map(([candidat, date = PUBLIE, dep = 'Aisne']) => ({
  Civilite: 'M.', Nom: 'EXEMPLE', Prenom: 'Jean-Marie', Mandat: 'Maire', Circonscription: '', Departement: dep, Candidat: candidat, DatePublication: `${date}T00:00:00`,
})));
const REELLES = [[nomOfficiel(suivi)], [nomOfficiel(suivi), PUBLIE, 'Ain'], ['INCONNUE Zoé']];

const CALENDRIER_TIERS = `identifiant,date,quand,evenement,etat,regle,source,source_url,page_explicative
decret,2027-01-31,Au plus tard le dimanche,Décret de convocation,au plus tard le,r,s,u,p
second-tour,2027-04-25,Dimanche,Second tour,à confirmer par décret,r,s,u,p
`;
const jeu = (organisation, nom, resources, title = 'Parrainages des candidats à l’élection présidentielle française de 2027') =>
  ({ title, organization: { id: organisation, name: nom }, resources });
const EMPOISONNE = {
  statut: 'en-cours', verifieLe: '2026-12-27', dernierePublication: '2027-04-25', total: 10,
  source: `${FICHIER}/calendrier-presidentielle-2027.csv`, candidats: {}, nonRattaches: {},
};
const FICHE = { total: 12, departements: 3, retenues: 12, seuilAtteint: false, mandats: { Maire: 12 }, historique: [{ date: PUBLIE, cumul: 12 }] };
const REEL = { statut: 'en-cours', verifieLe: PUBLIE, dernierePublication: PUBLIE, total: 12, source: `${SITE_CC}.json`, candidats: { [suivi.id]: FICHE }, nonRattaches: {} };

/** Lance le robot. reponses : { début d'adresse: corps }, tout le reste répond 404. Rend le JSON écrit et le journal. */
function robot({ reponses = {}, precedent = null, args = [] }) {
  const dossier = mkdtempSync(join(tmpdir(), 'parrainages-'));
  try {
    const sortie = join(dossier, 'parrainages.json'), faux = join(dossier, 'fetch.mjs');
    if (precedent) writeFileSync(sortie, JSON.stringify(precedent));
    const corps = Object.entries(reponses).map(([u, c]) => [u, Buffer.from(typeof c === 'object' && !Buffer.isBuffer(c) ? JSON.stringify(c) : c).toString('base64')]);
    writeFileSync(faux, `const R = ${JSON.stringify(corps)};
globalThis.fetch = async (u) => { const r = R.find(([d]) => String(u).startsWith(d)); return r ? new Response(Buffer.from(r[1], 'base64')) : new Response('absent', { status: 404 }); };`);
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(faux).href, `${RACINE}scripts/sync-parrainages.mjs`, '--sortie', sortie, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, `le robot a planté : ${r.stderr}`);
    return { ...JSON.parse(readFileSync(sortie, 'utf8')), journal: r.stdout };
  } finally { rmSync(dossier, { recursive: true, force: true }); }
}
function pasOuverte(s) {
  assert.equal(s.statut, 'pas-ouverte');
  assert.deepEqual(s.candidats, {});
  assert.equal(s.total, undefined);
  assert.equal(s.dernierePublication, undefined);
}

// ---------- 1. Provenance ----------

test('data.gouv.fr : le calendrier d’un tiers n’est pas une liste de parrainages', () => {
  const titre = 'Calendrier de l’élection présidentielle 2027 : dates du premier tour, du second tour et parrainages';
  pasOuverte(robot({ reponses: { [API]: { data: [jeu(TIERS, 'Swipe Your President', [{ format: 'csv', url: `${FICHIER}.csv` }], titre)] }, [FICHIER]: CALENDRIER_TIERS } }));
});

for (const [cas, organisation] of [
  ['un autre identifiant', { id: TIERS, name: 'Conseil constitutionnel', slug: 'conseil-constitutionnel' }],
  ['aucune organisation', null],
]) {
  test(`data.gouv.fr : vrai format mais ${cas} = refusé`, () => {
    const ds = { ...jeu(TIERS, '', [{ format: 'json', url: `${FICHIER}.json` }]), organization: organisation };
    pasOuverte(robot({ reponses: { [API]: { data: [ds] }, [FICHIER]: JSON_CC(REELLES) } }));
  });
}

test('data.gouv.fr : jeu du Conseil constitutionnel accepté, même derrière celui d’un tiers, et producteur noté', () => {
  const s = robot({ reponses: {
    [API]: { data: [jeu(TIERS, 'Conseil constitutionnel', [{ format: 'json', url: `${FICHIER}-tiers.json` }]), jeu(CC, 'Conseil constitutionnel', [{ format: 'json', url: `${FICHIER}-cc.json` }])] },
    [`${FICHIER}-tiers`]: JSON_CC([['FAUX Nom']]), [`${FICHIER}-cc`]: JSON_CC(REELLES),
  } });
  assert.equal(s.total, 3);
  assert.equal(s.source, `${FICHIER}-cc.json`);
  assert.equal(s.organisation, CC);
});

for (const [format, ecrire] of [['json', JSON_CC], ['csv', CSV]]) {
  test(`data.gouv.fr : plusieurs fichiers ${format}, le premier est lu (le plus récent, comme en 2022)`, () => {
    const s = robot({ reponses: {
      [API]: { data: [jeu(CC, 'Conseil constitutionnel', ['recent', 'ancien'].map((nom) => ({ format, url: `${FICHIER}-${nom}.${format}` })))] },
      [`${FICHIER}-recent`]: ecrire([...REELLES, ['INCONNUE Zoé', RECENTE]]), [`${FICHIER}-ancien`]: ecrire(REELLES),
    } });
    assert.equal(s.source, `${FICHIER}-recent.${format}`);
    assert.equal(s.total, 4);
  });
}

test('data.gouv.fr : réponse illisible ou sans la forme attendue = pas de plantage', () => {
  for (const reponse of ['<html>panne</html>', 'null', { data: 'x' }, { data: [null, { title: null }, { ...jeu(CC, '', null) }] }]) pasOuverte(robot({ reponses: { [API]: reponse } }));
});

// ---------- 2. Forme du fichier, quelle que soit la source ----------

for (const [cas, corps] of [
  ['page HTML', '<!doctype html><html><body>Bientôt disponible</body></html>'],
  ['fichier vide', ''],
  ['fichier binaire', Buffer.from([0x50, 0x4b, 3, 4, 0, 0xff, 0xfe, 10, 0x81])],
  ['JSON tronqué', '[{"Candidat": "DUP'],
  ['JSON sans liste', '{"parrainages": "bientôt"}'],
  ['JSON, liste vide', '[]'],
  ['JSON, éléments qui ne sont pas des objets', '[null, 3, "x"]'],
  ['CSV réduit à l’en-tête', CSV([])],
  ['calendrier d’un tiers', CALENDRIER_TIERS],
  ['colonne candidat absente', CSV(REELLES).replace('Candidat', 'Élu')],
  ['colonne département absente', CSV(REELLES).replace('Département', 'Lieu')],
  ['colonne date de publication absente', CSV(REELLES).replace('Date de publication', 'Date de naissance')],
  ['JSON sans département', JSON_CC(REELLES).replaceAll('Departement', 'Lieu')],
  ['une ligne sans candidat (CSV)', CSV([...REELLES, ['']])],
  ['une ligne sans candidat (JSON)', JSON_CC([...REELLES, [null]])],
  ['un candidat sans aucune lettre', JSON_CC([...REELLES, ['  - ']])],
  ['une date de publication dans le futur (CSV)', CSV([...REELLES, ['INCONNUE Zoé', DEMAIN]])],
  ['une date de publication dans le futur (JSON)', JSON_CC([...REELLES, ['INCONNUE Zoé', DEMAIN]])],
  ['une date qui n’existe pas', CSV([...REELLES, ['INCONNUE Zoé', '2026-12-32']])],
  ['une ligne sans date', JSON_CC(REELLES).replace(`${PUBLIE}T00:00:00`, '')],
]) {
  test(`source officielle, ${cas} : refusé sans planter, chiffres réels gardés`, () => {
    const reponses = { [SITE_CC]: corps };
    pasOuverte(robot({ reponses }));
    const s = robot({ reponses, precedent: REEL });
    assert.equal(s.statut, 'en-cours');
    assert.equal(s.total, 12);
    assert.deepEqual(s.candidats, REEL.candidats);
    assert.equal(s.dernierePublication, PUBLIE);
    assert.equal(s.sourceIndisponible, true);
  });
}

test('un fichier refusé est nommé dans le journal, avec la raison', () => {
  const { journal } = robot({ reponses: { [`${SITE_CC}.csv`]: CSV([...REELLES, ['']]) } });
  assert.match(journal, /parrainagestotal\.csv.*1 ligne sans candidat/);
});

test('JSON officiel illisible : le CSV officiel est lu à la place', () => {
  const s = robot({ reponses: { [`${SITE_CC}.json`]: '<html>erreur</html>', [`${SITE_CC}.csv`]: CSV(REELLES) } });
  assert.equal(s.total, 3);
  assert.equal(s.source, `${SITE_CC}.csv`);
});

test('publication datée du jour (passage du soir) : lue, puis gardée en cas de panne', () => {
  const jourMeme = jourParis();
  for (const [ext, ecrire] of [['json', JSON_CC], ['csv', CSV]]) {
    const s = robot({ reponses: { [`${SITE_CC}.${ext}`]: ecrire([...REELLES, ['INCONNUE Zoé', jourMeme]]) } });
    assert.equal(s.total, 4);
    assert.equal(s.dernierePublication, jourMeme);
  }
  assert.equal(robot({ precedent: { ...REEL, dernierePublication: jourMeme } }).total, 12);
});

test('--url : même contrôle de forme', () => {
  pasOuverte(robot({ reponses: { 'https://exemple.test/': CALENDRIER_TIERS }, args: ['--url', 'https://exemple.test/x.csv'] }));
});

// ---------- 3. État précédent ----------

test('l’état empoisonné du 25/12/2026 revient à « pas-ouverte », source absente ou refusée', () => {
  pasOuverte(robot({ precedent: EMPOISONNE }));
  pasOuverte(robot({ precedent: EMPOISONNE, reponses: { [SITE_CC]: '<html></html>' } }));
});

test('panne : un état sans source officielle ou sans candidat n’est jamais conservé', () => {
  for (const change of [
    { source: `${FICHIER}.json` }, { source: `${FICHIER}.json`, organisation: TIERS }, { source: undefined }, { source: 'https://conseil-constitutionnel.fr.exemple.test/p.json' },
    { source: 'https://exemple.test/p.json', organisation: CC }, { candidats: {} }, { dernierePublication: DEMAIN }, { dernierePublication: null },
  ]) pasOuverte(robot({ precedent: { ...REEL, ...change } }));
});

test('panne : des chiffres réels sont gardés (site du Conseil, copie sur data.gouv.fr, collecte close, candidats hors du site)', () => {
  for (const change of [{}, { source: `${FICHIER}.json`, organisation: CC }, { statut: 'cloture' }, { candidats: {}, nonRattaches: { 'INCONNUE Zoé': FICHE } }]) {
    const precedent = { ...REEL, ...change };
    const { journal, verifieLe, calendrier, sourceIndisponible, ...garde } = robot({ precedent });
    const { verifieLe: _, ...attendu } = precedent;
    assert.deepEqual(garde, attendu);
    assert.equal(sourceIndisponible, true);
    assert.equal(verifieLe, jourParis());
  }
});

// La copie du Conseil sur data.gouv.fr peut avoir une publication de retard sur son site.
const AVANCE = { ...REEL, dernierePublication: RECENTE, total: 400, candidats: { [suivi.id]: { ...FICHE, total: 400, historique: [{ date: PUBLIE, cumul: 12 }, { date: RECENTE, cumul: 400 }] } } };
const copieDataGouv = (lignes) => ({ [API]: { data: [jeu(CC, 'Conseil constitutionnel', [{ format: 'json', url: `${FICHIER}.json` }])] }, [FICHIER]: JSON_CC(lignes) });

for (const [cas, site, copie] of [
  ['fichier du site refusé', { [`${SITE_CC}.json`]: JSON_CC([[nomOfficiel(suivi), RECENTE], [null, RECENTE]]) }, [[nomOfficiel(suivi)]]],
  ['site en panne', {}, [[nomOfficiel(suivi)], [nomOfficiel(suivi), PUBLIE, 'Ain']]],
]) {
  test(`${cas}, copie data.gouv.fr plus ancienne : écartée avec un message, chiffres récents gardés`, () => {
    const s = robot({ precedent: AVANCE, reponses: { ...site, ...copieDataGouv(copie) } });
    assert.equal(s.total, 400);
    assert.equal(s.dernierePublication, RECENTE);
    assert.deepEqual(s.candidats, AVANCE.candidats);
    assert.equal(s.source, AVANCE.source);
    assert.equal(s.sourceIndisponible, true);
    assert.match(s.journal, /Source refusée : .*parrainages\.json : .*2026-12-08.*plus ancienne.*2026-12-22/);
  });
}

test('source plus ancienne que les chiffres affichés : la suivante est essayée', () => {
  const s = robot({ precedent: AVANCE, reponses: { [`${SITE_CC}.json`]: JSON_CC(REELLES), [`${SITE_CC}.csv`]: CSV([...REELLES, ['INCONNUE Zoé', RECENTE]]) } });
  assert.equal(s.source, `${SITE_CC}.csv`);
  assert.equal(s.total, 4);
  assert.equal(s.sourceIndisponible, undefined);
});

test('même date de publication, total corrigé à la baisse par le Conseil : accepté', () => {
  const s = robot({ precedent: AVANCE, reponses: { [`${SITE_CC}.json`]: JSON_CC([...REELLES, [nomOfficiel(suivi), RECENTE]]) } });
  assert.equal(s.total, 4);
  assert.equal(s.dernierePublication, RECENTE);
  assert.equal(s.sourceIndisponible, undefined);
});

// ---------- 5. Vrais formats de 2022 ----------

for (const [format, corps] of [
  ['CSV', CSV(REELLES)],
  ['CSV en windows-1252', Buffer.from(CSV(REELLES.map(([c, d, dep]) => [c === 'INCONNUE Zoé' ? c : 'MARTIN Paul', d, dep])), 'latin1')],
  ['JSON', JSON_CC(REELLES)],
]) {
  test(`format du Conseil constitutionnel, ${format} : lu, candidat absent du site dans nonRattaches`, () => {
    const s = robot({ reponses: { [`${SITE_CC}.${format === 'JSON' ? 'json' : 'csv'}`]: corps }, precedent: EMPOISONNE });
    assert.notEqual(s.statut, 'pas-ouverte');
    assert.equal(s.total, 3);
    assert.equal(s.dernierePublication, PUBLIE);
    assert.deepEqual(s.nonRattaches['INCONNUE Zoé'].historique, [{ date: PUBLIE, cumul: 1 }]);
    const premier = format.includes('1252') ? s.nonRattaches['MARTIN Paul'] : s.candidats[suivi.id];
    assert.equal(premier.total, 2);
    assert.equal(premier.departements, 2);
    assert.deepEqual(premier.mandats, { Maire: 2 });
    assert.equal(s.sourceIndisponible, undefined);
  });
}

test('extrait daté de 2022 : lu avec --depuis, ignoré sans', () => {
  const reponses = { [SITE_CC]: CSV([['EXEMPLE Anne', '2022-02-01'], ['EXEMPLE Anne', '2022-02-03']]) };
  const s = robot({ reponses, args: ['--depuis', '2022-01-01'] });
  assert.equal(s.total, 2);
  assert.equal(s.dernierePublication, '2022-02-03');
  pasOuverte(robot({ reponses }));
});

const retire = donnees.candidats.find((c) => c.statut === 'retiré');
test('un candidat retiré n’a plus de fiche sur le site : ses parrainages restent dans nonRattaches', { skip: !retire && 'aucun candidat retiré dans les données' }, () => {
  const s = robot({ reponses: { [SITE_CC]: JSON_CC([[nomOfficiel(retire)]]) } });
  assert.deepEqual(s.candidats, {});
  assert.deepEqual(Object.keys(s.nonRattaches), [nomOfficiel(retire)]);
});

// ---------- 4. check-data ----------

test('check-data refuse un data/parrainages.json incohérent, et accepte les états sains', async (t) => {
  const copie = mkdtempSync(join(tmpdir(), 'parrainages-check-'));
  t.after(() => rmSync(copie, { recursive: true, force: true }));
  for (const nom of readdirSync(RACINE)) {
    if (nom === '.git') continue;
    if (['data', 'scripts', 'package.json'].includes(nom)) cpSync(join(RACINE, nom), join(copie, nom), { recursive: true });
    else symlinkSync(join(RACINE, nom), join(copie, nom));
  }
  const { convocationAuPlusTard, clotureParrainages } = donnees.meta.election;
  const calendrier = { convocationAuPlusTard, cloture: clotureParrainages };
  const controler = (p) => {
    writeFileSync(join(copie, 'data/parrainages.json'), JSON.stringify({ ...p, calendrier }));
    const r = spawnSync(process.execPath, ['scripts/check-data.mjs'], { cwd: copie, encoding: 'utf8' });
    return { ok: r.status === 0, sortie: r.stdout + r.stderr };
  };
  const PAS_OUVERTE = { statut: 'pas-ouverte', source: 'https://www.conseil-constitutionnel.fr', candidats: {} };
  for (const p of [PAS_OUVERTE, REEL, { ...REEL, dernierePublication: jourParis() }, { ...REEL, source: `${FICHIER}.json`, organisation: CC }, { ...REEL, candidats: {}, nonRattaches: { 'INCONNUE Zoé': FICHE } }]) {
    const r = controler(p);
    assert.ok(r.ok, r.sortie);
  }
  for (const [p, ...motifs] of [
    [{ ...EMPOISONNE, dernierePublication: DEMAIN }, /aucun candidat/, /futur/, /source/],
    [{ ...REEL, candidats: {} }, /aucun candidat/],
    [{ ...PAS_OUVERTE, total: 10 }, /aucun candidat/],
    [{ ...REEL, dernierePublication: DEMAIN }, /futur/],
    [{ ...REEL, dernierePublication: null }, /dernierePublication/],
    [{ ...REEL, source: `${FICHIER}.json` }, /source/],
    [{ ...REEL, source: undefined }, /source/],
  ]) {
    const r = controler(p);
    assert.equal(r.ok, false, `accepté à tort : ${JSON.stringify(p)}`);
    for (const m of motifs) assert.match(r.sortie.split('\n').filter((l) => l.startsWith('data/parrainages.json : ')).join('\n'), m);
  }
});

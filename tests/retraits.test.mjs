// Anciens prétendants : règle des sources, contrôle des données, affichage (SPEC.md, choix 10 à 16 ; critères C10 à C12).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cp, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { controlerRetraits } from '../scripts/lib-retraits.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const lireJson = (p) => JSON.parse(readFileSync(join(RACINE, p), 'utf8'));
const compact = (s) => s.replace(/\s+/g, ' ').trim();

// ---------- La règle (choix 14) ----------

const JOUR = '2026-12-24';
const CANDIDATS = [
  { id: 'martin', prenom: 'Alix', nom: 'Martin', statut: 'déclaré' },
  { id: 'dupont', prenom: 'Camille', nom: 'Dupont', statut: 'retiré' },
];
const source = (champs = {}) => ({ titre: 'Un titre', editeur: 'Le Quotidien', date: '2026-12-03', url: 'https://exemple.fr/politique/article-1', ...champs });
const entree = (champs = {}) => ({
  nom: 'Camille Dupont', parti: 'Un parti', motif: 'retrait', retrait: '2026-12-03', sources: [source()],
  ralliement: { a: 'Alix Martin', source: source() }, verifieLe: JOUR, ...champs,
});
const sans = (objet, champ) => { const { [champ]: _, ...reste } = objet; return reste; };
const pagePrecise = (u) => { try { return new URL(u).pathname.length > 1; } catch { return false; } };
const controler = (retires, options = {}) => controlerRetraits(retires, { candidats: CANDIDATS, jour: JOUR, pagePrecise, ...options });

test('une entrée complète ne donne ni erreur ni avertissement', () => {
  for (const e of [entree(), entree({ ralliement: null }), entree({ retrait: null }), entree({ motif: 'primaire' }), entree({ motif: 'sans-annonce', retrait: null })]) {
    assert.deepEqual(controler([e]), { erreurs: [], avertissements: [] }, JSON.stringify(e));
  }
});

for (const [cas, e, motif] of [
  ['ralliement sans nom', entree({ ralliement: { source: source() } }), /ralliement sans nom/],
  ['ralliement sans source', entree({ ralliement: { a: 'Alix Martin' } }), /ralliement sans source précise et datée/],
  ['ralliement, source sans titre', entree({ ralliement: { a: 'Alix Martin', source: source({ titre: '' }) } }), /ralliement sans source précise et datée.*titre/],
  ['ralliement, source sans éditeur', entree({ ralliement: { a: 'Alix Martin', source: sans(source(), 'editeur') } }), /ralliement sans source précise et datée.*editeur/],
  ['ralliement, source sans date', entree({ ralliement: { a: 'Alix Martin', source: source({ date: null }) } }), /ralliement sans source précise et datée.*date/],
  ['ralliement, page d’accueil', entree({ ralliement: { a: 'Alix Martin', source: source({ url: 'https://exemple.fr/' }) } }), /ralliement sans source précise et datée.*url/],
  ['ralliement en texte libre', entree({ ralliement: 'soutient Alix Martin' }), /ralliement/],
  ['aucune source', entree({ sources: [] }), /aucune source/],
  ['champ « sources » absent', sans(entree(), 'sources'), /aucune source/],
  ['source du retrait incomplète', entree({ sources: [source(), source({ url: 'https://exemple.fr' })] }), /source 2.*url/],
  ['champ « ralliement » absent', sans(entree(), 'ralliement'), /« ralliement » absent.*null/],
  ['champ « retrait » absent', sans(entree(), 'retrait'), /« retrait » absent.*null/],
  ['motif inconnu', entree({ motif: 'abandon' }), /motif inconnu « abandon »/],
  ['motif absent', sans(entree(), 'motif'), /motif/],
  ['« verifieLe » absent', sans(entree(), 'verifieLe'), /« verifieLe »/],
  ['parti absent', sans(entree(), 'parti'), /« parti »/],
  ['sans-annonce avec un jour de retrait', entree({ motif: 'sans-annonce' }), /sans-annonce.*jour/],
  ['ancienne note libre', entree({ note: 'soutient Alix Martin' }), /champ inconnu « note ».*README/],
  ['jour illisible', entree({ retrait: 'décembre 2026' }), /« retrait ».*décembre 2026/],
  ['jour inexistant', entree({ retrait: '2026-02-30' }), /« retrait ».*2026-02-30/],
  ['jour futur', entree({ retrait: '2026-12-25', ralliement: null }), /« retrait ».*futur/],
  ['recherche future', entree({ verifieLe: '2026-12-25' }), /« verifieLe ».*futur/],
  ['source future', entree({ sources: [source({ date: '2026-12-25' })] }), /futur/],
  ['source inexistante au calendrier', entree({ sources: [source({ date: '2026-11-31' })] }), /2026-11-31/],
  ['source antérieure à 2025', entree({ sources: [source({ date: '2024-12-31' })] }), /antérieure à 2025/],
  ['ralliement antérieur au retrait', entree({ ralliement: { a: 'Alix Martin', source: source({ date: '2026-12-02' }) } }), /avant le retrait/],
]) test(`C11 : ${cas} : erreur qui nomme la personne`, () => {
  const { erreurs } = controler([e]);
  assert.equal(erreurs.length, 1, JSON.stringify(erreurs));
  assert.match(erreurs[0], /^retrait de Camille Dupont : /);
  assert.match(erreurs[0], motif);
});

test('C11 : le message d’un ralliement sans source est celui de la spec', () => {
  const { erreurs } = controler([entree({ ralliement: { a: 'Alix Martin' } })]);
  assert.equal(erreurs[0], 'retrait de Camille Dupont : ralliement sans source précise et datée (voir README, « Documenter un retrait »)');
});

for (const [cas, retires, motif] of [
  ['personne soutenue qui n’est plus candidate', [entree({ ralliement: { a: 'Camille Dupont', source: source() } })], /Camille Dupont.*en lice/],
  ['« aucun ralliement » vérifié il y a plus de 30 jours', [entree({ ralliement: null, verifieLe: '2026-11-23' })], /31 jours/],
  ['candidat retiré absent de la liste', [], /Camille Dupont/],
]) test(`C11 : ${cas} : avertissement, jamais une erreur`, () => {
  const r = controler(retires);
  assert.deepEqual(r.erreurs, []);
  assert.equal(r.avertissements.length, 1, JSON.stringify(r.avertissements));
  assert.match(r.avertissements[0], motif);
});

test('une personne ne peut pas être à la fois en lice et retirée, quelle que soit la graphie du nom', () => {
  for (const nom of ['Alix Martin', 'alix  martin', 'Alix Màrtin']) {
    const { erreurs } = controler([entree({ nom, ralliement: null })]);
    assert.equal(erreurs.length, 1, nom);
    assert.match(erreurs[0], /^retrait d'alix +m[aà]rtin : encore en lice.*statut.*README/i);
  }
  // Le statut « retiré » lève la contradiction
  assert.deepEqual(controler([entree()]).erreurs, []);
});

test('un doublon dans « retires » : une seule erreur, qui nomme la personne', () => {
  for (const nom of ['Camille Dupont', 'camille dupont ']) {
    const { erreurs } = controler([entree(), entree({ nom })]);
    assert.equal(erreurs.length, 1, nom);
    assert.match(erreurs[0], /^retrait de camille dupont ? : déjà dans la liste.*README/i);
  }
  // Deux noms absents ne sont pas un doublon : le champ manquant suffit
  assert.ok(controler([entree({ nom: null }), entree({ nom: null })]).erreurs.every((x) => !/déjà dans la liste/.test(x)));
});

test('données réelles : personne à la fois dans « retires » et dans « pressentis »', () => {
  const { retires, pressentis } = lireJson('data/candidats.json');
  assert.deepEqual(retires.map((r) => r.nom).filter((nom) => pressentis.includes(nom)), []);
});

test('30 jours tout juste, ou un ralliement établi : pas de rappel', () => {
  assert.deepEqual(controler([entree({ ralliement: null, verifieLe: '2026-11-24' })]).avertissements, []);
  assert.deepEqual(controler([entree({ verifieLe: '2026-06-01', retrait: '2026-05-01' })]).avertissements, []);
});

test('données mal formées : une erreur, jamais un plantage', () => {
  for (const retires of [undefined, null, {}, 'x', [null], ['x'], [[]], [{}], [entree({ sources: [null] })], [entree({ sources: 'x' })], [entree({ ralliement: [] })], [entree({ ralliement: { a: 3, source: null } })], [entree({ nom: null })]]) {
    const { erreurs } = controler(retires);
    assert.ok(erreurs.length >= 1, JSON.stringify(retires));
    assert.ok(erreurs.every((x) => !/undefined|\[object/.test(x)), JSON.stringify(erreurs));
  }
});

// ---------- L'affichage (choix 12) ----------

const FICTIFS = [
  entree(),
  entree({ nom: 'Dominique Durand', motif: 'primaire', retrait: '2026-11-01', ralliement: null, verifieLe: '2026-12-20' }),
  entree({ nom: 'Claude Petit', retrait: null, ralliement: null }),
  entree({ nom: 'Sacha Moreau', motif: 'primaire', retrait: null, ralliement: null }),
  entree({ nom: 'Charlie Roux', motif: 'sans-annonce', retrait: null, ralliement: null, sources: [source(), source({ url: 'https://exemple.fr/politique/article-2', editeur: 'La Gazette', date: '2026-12-01' })] }),
];
const AUCUN = 'aucun ralliement annoncé à notre connaissance';

async function rendre(vues, { retires, relus = null } = {}) {
  const donnees = { 'data/liens-relus.json': relus };
  if (retires) donnees['data/candidats.json'] = { ...lireJson('data/candidats.json'), retires };
  const corps = Object.entries(vues).map(([nom, vue]) => `pages[${JSON.stringify(nom)}] = ${vue};`).join('\n');
  const pages = await valeursCalculees({ donnees, extraction: `(() => { const pages = {}; ${corps} return JSON.stringify(pages); })()` });
  return Object.fromEntries(Object.entries(pages).map(([nom, html]) => [nom, new JSDOM(html).window.document]));
}
const lignes = (doc) => [...doc.querySelectorAll('.retires > li')];

test('C10 : même gabarit pour tous, avec les textes exacts de chaque cas', async () => {
  const { bloc } = await rendre({ bloc: 'blocRetires()' }, { retires: FICTIFS });
  assert.equal(compact(bloc.querySelector('h2').textContent), 'Ils ne sont plus en lice');
  const S = '(Le Quotidien, 3 décembre 2026 ↗)';
  assert.deepEqual(lignes(bloc).map((li) => compact(li.textContent)), [
    `Camille Dupont (Un parti) retrait le 3 décembre 2026 ${S} soutient Alix Martin ${S}`,
    `Dominique Durand (Un parti) fin de candidature le 1er novembre 2026, à l'issue d'une primaire ${S} ${AUCUN}`,
    `Sacha Moreau (Un parti) jour du retrait non établi ${S} ${AUCUN}`,
    `Claude Petit (Un parti) jour du retrait non établi ${S} ${AUCUN}`,
    `Charlie Roux (Un parti) aucune annonce de retrait trouvée (Le Quotidien, 3 décembre 2026 ↗ ; La Gazette, 1er décembre 2026 ↗) ${AUCUN}`,
  ]);
  // La plus ancienne des recherches : la seule date vraie pour toute la liste
  assert.match(compact(bloc.body.textContent), /Dernière recherche : 20 décembre 2026/);
  assert.match(bloc.querySelector('.retires__recherche a').getAttribute('href'), /methodo\/#retraits$/);
});

test('C10 : données réelles : une source en lien par personne et un soutien ou la formule, sur l’accueil et sur candidats/', async () => {
  const { retires } = lireJson('data/candidats.json');
  const pages = await rendre({ accueil: '(vueAccueil(), app.innerHTML)', candidats: '(vueCandidatures(), app.innerHTML)' });
  for (const [page, doc] of Object.entries(pages)) {
    const rendues = lignes(doc);
    assert.equal(rendues.length, retires.length, page);
    // Chacun une fois ; l'ordre est contrôlé par tests/ordre.test.mjs
    assert.deepEqual(rendues.map((li) => li.querySelector('strong').textContent).sort(), retires.map((r) => r.nom).sort(), page);
    rendues.forEach((li) => {
      const r = retires.find((x) => x.nom === li.querySelector('strong').textContent), texte = compact(li.textContent);
      assert.ok(texte.startsWith(r.nom), texte);
      const attendues = [...r.sources, ...(r.ralliement ? [r.ralliement.source] : [])].map((s) => s.url);
      assert.deepEqual([...li.querySelectorAll('a')].map((a) => a.getAttribute('href')), attendues, r.nom);
      assert.ok(attendues.length >= 1);
      assert.ok(texte.includes(r.ralliement ? `soutient ${r.ralliement.a}` : AUCUN), texte);
      assert.doesNotMatch(texte, /undefined|null/);
    });
  }
  assert.deepEqual(lignes(pages.accueil).map((x) => x.innerHTML), lignes(pages.candidats).map((x) => x.innerHTML));
});

test('C10 : une source perdue est citée sans lien, et listée dans la Méthodo avec son titre', async () => {
  const relus = { adresses: { [source().url]: { decision: 'perdue', reluLe: JOUR, constat: 'Test.', citation: { editeur: 'Autre', titre: null, date: null } } } };
  const { bloc, methodo } = await rendre({ bloc: 'blocRetires()', methodo: '(vueMethodo(), app.innerHTML)' }, { retires: FICTIFS.slice(0, 1), relus });
  assert.equal(lignes(bloc)[0].querySelector('a'), null);
  assert.match(compact(lignes(bloc)[0].textContent), /« Un titre », Le Quotidien, 3 décembre 2026 — document plus en ligne à cette adresse/);
  const perdus = [...methodo.querySelectorAll('.documents-perdus > li')].map((li) => compact(li.textContent));
  assert.equal(perdus.length, 1);
  assert.match(perdus[0], /« Un titre », Le Quotidien, 3 décembre 2026.*Camille Dupont/);
});

test('sans ancien prétendant : pas de titre vide', async () => {
  const { bloc } = await rendre({ bloc: 'blocRetires()' }, { retires: [] });
  assert.doesNotMatch(bloc.body.textContent, /plus en lice|Dernière recherche/);
});

test('la Méthodo définit le ralliement et dit ce qui n’est pas affiché', async () => {
  const { methodo } = await rendre({ methodo: '(vueMethodo(), app.innerHTML)' });
  let texte = '';
  for (let e = methodo.getElementById('retraits').nextElementSibling; e && e.tagName !== 'H3'; e = e.nextElementSibling) texte += ` ${compact(e.textContent)}`;
  for (const attendu of [/Ils ne sont plus en lice/, /à notre connaissance/, /souhait/, /vote de son parti/, /avant une primaire/, /jour.*n'est pas affiché/,
    /avec la source de sa situation/, /sans que nous ayons trouvé d'annonce de retrait/, /Sans annonce de retrait trouvée, ou si le jour n'est pas établi, la même règle s'applique, sans borne de date/,
    /attente, une exigence ou une critique/, /sans faire dépendre ce soutien d'une condition/]) assert.match(texte, attendu);
  // Une personne sans annonce de retrait n'a pas forcément été « seulement citée » (Bernard Cazeneuve)
  assert.doesNotMatch(texte, /cités? comme candidat|avec la source du retrait/);
  assert.doesNotMatch(compact(methodo.body.textContent), /Ils se sont retirés/);
});

// ---------- De bout en bout : le vrai check-data, dans une copie temporaire du projet ----------

test('C11 : check-data refuse un ralliement sans source, une note libre, une personne en lice et un doublon, en nommant la personne', async (t) => {
  const dossier = await mkdtemp(join(tmpdir(), 'retraits-'));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  for (const nom of await readdir(RACINE)) {
    if (nom === '.git') continue;
    if (['scripts', 'data'].includes(nom)) await cp(join(RACINE, nom), join(dossier, nom), { recursive: true });
    else await symlink(join(RACINE, nom), join(dossier, nom));
  }
  const verifier = async (modifier) => {
    const d = lireJson('data/candidats.json');
    modifier(d.retires, d.candidats);
    await writeFile(join(dossier, 'data/candidats.json'), JSON.stringify(d, null, 2));
    return spawnSync(process.execPath, ['scripts/check-data.mjs'], { cwd: dossier, encoding: 'utf8' });
  };
  const temoin = await verifier(() => {});
  assert.equal(temoin.status, 0, temoin.stderr);
  const { nom } = lireJson('data/candidats.json').retires[0];
  const sansSource = await verifier((l) => { l[0].ralliement = { a: 'Alix Martin' }; });
  assert.equal(sansSource.status, 1);
  assert.match(sansSource.stderr, new RegExp(`${nom} : ralliement sans source précise et datée`));
  const note = await verifier((l) => { l[0].note = 'soutient Alix Martin'; });
  assert.equal(note.status, 1);
  assert.match(note.stderr, new RegExp(`${nom} : champ inconnu « note »`));
  let enLice;
  const deuxListes = await verifier((l, candidats) => {
    const c = candidats.find((x) => x.statut !== 'retiré');
    enLice = `${c.prenom} ${c.nom}`;
    l[0].nom = enLice;
  });
  assert.equal(deuxListes.status, 1);
  assert.match(deuxListes.stderr, new RegExp(`${enLice} : encore en lice`));
  const doublon = await verifier((l) => { l.push(l[0]); });
  assert.equal(doublon.status, 1);
  assert.match(doublon.stderr, new RegExp(`${nom} : déjà dans la liste`));
});

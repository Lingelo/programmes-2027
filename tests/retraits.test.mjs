// Anciens prétendants : règle des sources, contrôle des données, affichage (SPEC.md, choix 10 à 16 ; critères C10 à C12).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controlerRetraits } from '../scripts/lib-retraits.mjs';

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

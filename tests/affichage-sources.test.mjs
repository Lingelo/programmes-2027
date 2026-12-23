// Affichage d'une source dont le document n'est plus en ligne (SPEC.md, choix 6, 7 et 9 ; critères C6, C7, C8, C10).
// js/app.js est exécuté dans un DOM simulé, avec un data/liens-relus.json fictif : les tests n'exigent pas que telle
// adresse réelle soit perdue, la liste évoluera.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { inventaire } from '../scripts/lib-liens.mjs';

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const lireJson = (p) => JSON.parse(lire(p));
const RELUS = 'data/liens-relus.json';
const MENTION = 'document plus en ligne à cette adresse';

const candidats = lireJson('data/candidats.json');
const francevote = lireJson('data/francevote.json');
const complements = lireJson('data/positions-complementaires.json');
const reference = lireJson('data/reference.json');
const actifs = candidats.candidats.filter((c) => c.statut !== 'retiré');
const TOUTES = [...inventaire({ candidats, francevote, complements, reference }).keys()];

const decision = (citation = {}) => ({ decision: 'perdue', reluLe: '2026-12-24', constat: 'Test.', citation: { titre: null, editeur: 'Éditeur fictif', date: null, ...citation } });
const relus = (urls, citation) => ({ adresses: Object.fromEntries(urls.map((u) => [u, decision(citation)])) });

// Tous les types de page qui citent des sources, rendus par les vraies vues
const duel = actifs.filter((c) => francevote.candidats[c.id]).slice(0, 4).map((c) => c.id);
const VUES = {
  accueil: 'vueAccueil()',
  statistiques: 'vueStatistiques()',
  methodo: 'vueMethodo()',
  candidats: 'vueCandidatures()',
  signatures: 'vueParrainages()',
  comparer: `vueComparer(${JSON.stringify(duel.join(','))})`,
  ...Object.fromEntries(actifs.map((c) => [`candidat/${c.id}`, `vueCandidat(${JSON.stringify(c.id)})`])),
  ...Object.fromEntries(candidats.themes.map((t) => [`theme/${t.id}`, `vueTheme(${JSON.stringify(t.id)})`])),
};
async function rendre(fichierRelus, vues = VUES) {
  const donnees = fichierRelus === undefined ? {} : { [RELUS]: fichierRelus };
  const corps = Object.entries(vues).map(([nom, vue]) => `pages[${JSON.stringify(nom)}] = (${vue}, app.innerHTML);`).join('\n');
  const pages = await valeursCalculees({ donnees, extraction: `(() => { const pages = {}; ${corps} return JSON.stringify(pages); })()` });
  return Object.fromEntries(Object.entries(pages).map(([nom, html]) => [nom, new JSDOM(html).window.document]));
}
const liens = (doc) => [...doc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
const compact = (s) => s.replace(/\s+/g, ' ').trim();

const sansFichier = await rendre(null);

test('C6 : toutes les sources perdues, plus aucun lien vers elles, sur aucun type de page', async () => {
  const perdues = new Set(TOUTES);
  const pages = await rendre(relus(TOUTES));
  let avant = 0;
  for (const [nom, doc] of Object.entries(pages)) {
    assert.deepEqual(liens(doc).filter((h) => perdues.has(h)), [], `${nom} : lien vers une adresse perdue`);
    const n = liens(sansFichier[nom]).filter((h) => perdues.has(h)).length;
    avant += n;
    if (n) assert.ok(compact(doc.body.textContent).includes(MENTION), `${nom} : la mention manque`);
    // Les autres liens restent les mêmes, dans le même ordre
    assert.deepEqual(liens(doc), liens(sansFichier[nom]).filter((h) => !perdues.has(h)), `${nom} : un autre lien a changé`);
  }
  assert.ok(avant > 500, `le test ne vérifie rien : ${avant} liens de source sans le fichier`);
});

// Une position France-Vote sourcée, sur l'axe ou dans la liste d'une page thème, avec titre, éditeur et date publiés
const [idFV, pidFV, sourceFV] = actifs.flatMap((c) => Object.entries(francevote.candidats[c.id]?.sources || {})
  .filter(([pid, s]) => s?.titre && s.editeur && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') && typeof francevote.candidats[c.id].positions[pid] === 'number'
    && candidats.themes.some((t) => t.grille?.includes(pid))).map(([pid, s]) => [c.id, pid, s]))[0];
const themeFV = candidats.themes.find((t) => t.grille?.includes(pidFV)).id;
const jourFr = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

test('C6 : fiche, forme complète : titre, éditeur, date de France-Vote et mention, sans lien', async () => {
  const { fiche } = await rendre(relus([sourceFV.url], { titre: 'Autre titre' }), { fiche: `vueCandidat(${JSON.stringify(idFV)})` });
  const ligne = fiche.querySelector(`[data-pos="${pidFV}"]`);
  const texte = compact(ligne.textContent);
  for (const attendu of [sourceFV.titre, sourceFV.editeur, jourFr(sourceFV.date), MENTION]) assert.ok(texte.includes(compact(attendu)), `« ${attendu} » absent de « ${texte} »`);
  assert.ok(!texte.includes('Autre titre'), 'ce que publie France-Vote passe d’abord');
  assert.equal(ligne.querySelectorAll('a').length, 0);
  assert.ok(ligne.querySelector('.niveau'), 'la position reste affichée');
});

test('C6 : source de candidats.json : la citation vient de liens-relus.json, sans rien inventer', async () => {
  const c = actifs.find((x) => Object.values(x.propositions || {}).flat().length);
  const url = Object.values(c.propositions).flat()[0].source;
  const vues = { fiche: `vueCandidat(${JSON.stringify(c.id)})` };
  const lireSource = async (citation) => {
    const { fiche } = await rendre(relus([url], citation), vues);
    return compact(fiche.querySelector('.prop .source-perdue').textContent);
  };
  const complet = await lireSource({ titre: 'Mon programme', editeur: 'Le Quotidien', date: '2026-05-04' });
  assert.equal(complet, `source : « Mon programme », Le Quotidien, 4 mai 2026 — ${MENTION}`);
  assert.equal(await lireSource({ editeur: 'Le Quotidien' }), `source : Le Quotidien — ${MENTION}`);
  assert.equal(await lireSource({ titre: '« Abolir » la loi', editeur: 'Le Quotidien' }), `source : « Abolir » la loi, Le Quotidien — ${MENTION}`);
  assert.doesNotMatch(await lireSource({ titre: '<img src=x>', editeur: 'A & B' }), /&amp;|null|undefined/);
});

test('C6 : comparateur, forme compacte : mention et numéro dans la case, citation une fois sous le tableau', async () => {
  const autre = duel.find((id) => id !== idFV);
  const { comparer } = await rendre(relus([sourceFV.url]), { comparer: `vueComparer(${JSON.stringify(`${idFV},${autre}`)})` });
  const ligne = comparer.querySelector(`.matrice--pos tr[data-prop="${pidFV}"]`);
  const caseSource = [...ligne.querySelectorAll('td')].find((td) => td.textContent.includes(MENTION));
  assert.ok(caseSource, 'mention absente de la case (jamais seulement une infobulle)');
  assert.ok(!caseSource.textContent.includes(sourceFV.editeur), 'la citation complète n’est pas répétée dans la case');
  assert.match(compact(caseSource.textContent), /1$/);
  const notes = ligne.closest('.section').querySelectorAll('.notes-perdues > li');
  assert.equal(notes.length, 1, 'une note par document, même cité plusieurs fois');
  for (const attendu of [sourceFV.titre, sourceFV.editeur, MENTION]) assert.ok(compact(notes[0].textContent).includes(compact(attendu)));
});

test('C6 : « Qui pense quoi » : le visage n’est plus un lien, numéro seul dessous, citation sous la question', async () => {
  const { theme } = await rendre(relus([sourceFV.url]), { theme: `vueTheme(${JSON.stringify(themeFV)})` });
  const question = theme.querySelector(`.qpq [data-prop="${pidFV}"]`);
  const visages = [...question.querySelectorAll('.qpq__item')].filter((x) => x.querySelector('.appel-note'));
  assert.ok(visages.length >= 1, 'aucun visage avec un numéro');
  for (const v of visages) {
    assert.equal(v.tagName, 'SPAN');
    const visible = v.cloneNode(true);
    visible.querySelectorAll('.vh').forEach((e) => e.remove());
    assert.match(compact(visible.textContent), /[^\d]1$/, 'numéro seul sous le visage');
    assert.ok(!visible.textContent.includes(MENTION));
  }
  const notes = question.querySelectorAll('.notes-perdues > li');
  assert.equal(notes.length, 1);
  assert.ok(compact(notes[0].textContent).includes(MENTION) && compact(notes[0].textContent).includes(sourceFV.editeur));
});

test('C6 : « Qui pense quoi », scène animée : citation complète dans le panneau, sans lien vers le document', async () => {
  // Le DOM simulé n'a ni matchMedia ni ResizeObserver : bouchons, sinon la scène n'est jamais construite.
  // Les adresses des visages présents dans la scène sont toutes déclarées perdues, puis chaque visage est choisi.
  const bouchons = `globalThis.matchMedia = (q) => ({ matches: /no-preference/.test(q) });
    globalThis.ResizeObserver = class { observe() {} disconnect() {} };\n`;
  const theme = candidats.themes.find((t) => t.id === 'europe') || candidats.themes[0];
  const extraction = `(() => { vueTheme(${JSON.stringify(theme.id)});
    const infos = [...app.querySelectorAll('.qpq__piste .qpq__v:not(.qpq__v--sans)')].map((b) => { b.click(); return app.querySelector('.qpq__info').innerHTML; });
    return JSON.stringify(infos); })()`;
  const panneaux = async (fichier) => (await valeursCalculees({ donnees: { [RELUS]: fichier }, code: bouchons + lire('js/app.js'), extraction })).map((h) => new JSDOM(h).window.document);
  const avant = await panneaux(null), apres = await panneaux(relus(TOUTES));
  assert.ok(avant.length > 2 && avant.every((d) => d.querySelector('a.source')), 'la scène n’est pas rendue : le test ne vérifie rien');
  for (const d of apres) {
    assert.equal(d.querySelector('a.source'), null);
    assert.ok(compact(d.body.textContent).includes(MENTION));
  }
});

test('C10 : la Méthodo donne la règle, ses limites et la liste des documents perdus', async () => {
  const lireSection = async (fichier) => (await rendre(fichier, { methodo: 'vueMethodo()' })).methodo.querySelector('#sources');
  const vide = compact((await lireSection(null)).textContent);
  assert.doesNotMatch(vide, /ne vérifie pas automatiquement/);
  assert.match(vide, /Chaque lundi, un robot/);
  assert.match(vide, /même pour tous les candidats/);
  assert.match(vide, /refusent les robots/);
  assert.match(vide, /Aucun document perdu/);
  const section = await lireSection(relus([sourceFV.url]));
  const items = section.querySelectorAll('.documents-perdus > li');
  assert.equal(items.length, 1);
  const texte = compact(items[0].textContent), c = actifs.find((x) => x.id === idFV);
  // Le titre publié par France-Vote passe avant la citation de liens-relus.json, comme partout ailleurs
  for (const attendu of [sourceFV.titre, sourceFV.editeur, sourceFV.url, `${c.prenom} ${c.nom}`]) assert.ok(texte.includes(compact(attendu)), `« ${attendu} » absent de « ${texte} »`);
  assert.equal(items[0].querySelector('a'), null);
});

test('C7 : sans fichier, illisible ou mal formé, le site s’affiche comme avant', async () => {
  // Une page de chaque type suffit : toutes passent par les mêmes fonctions d'affichage
  const noms = ['statistiques', 'methodo', 'comparer', `candidat/${idFV}`, `theme/${themeFV}`];
  const vues = Object.fromEntries(noms.map((n) => [n, VUES[n]]));
  const brut = (contenu) => valeursCalculees({ donnees: { [RELUS]: contenu }, extraction: `JSON.stringify([${Object.values(vues).map((v) => `(${v}, app.innerHTML)`).join(', ')}])` });
  const attendu = await brut(null);
  for (const [cas, contenu] of [['vide', {}], ['liste', []], ['adresses invalides', { adresses: 'x' }], ['décision vide', { adresses: { [sourceFV.url]: null } }], ['adresse vérifiée', { adresses: { [sourceFV.url]: { decision: 'verifiee', reluLe: '2026-12-24' } } }]]) {
    assert.deepEqual(await brut(contenu), attendu, cas);
  }
});

test('C8 : boussole, proximités, statistiques et répartition identiques avec et sans sources perdues', async () => {
  assert.deepEqual(await valeursCalculees({ donnees: { [RELUS]: relus(TOUTES) } }), await valeursCalculees({ donnees: { [RELUS]: null } }));
});

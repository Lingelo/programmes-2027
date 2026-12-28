// Ordre d'affichage des candidats (SPEC.md, choix 10 à 15 ; critères C7 à C9).
// Une seule règle : bord politique, puis nom affiché, puis prénom. Elle ne dépend jamais de l'ordre du fichier.
// Aucun test ne fige un nombre de candidats ni un nom réel : ils changent chaque semaine.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const lire = (p) => readFileSync(join(RACINE, p), 'utf8');
const CANDIDATS = 'data/candidats.json', PARRAINAGES = 'data/parrainages.json';
const donneesReelles = JSON.parse(lire(CANDIDATS));
const compact = (s) => s.replace(/\s+/g, ' ').trim();
const enLice = (d) => d.candidats.filter((c) => c.statut !== 'retiré');
const nbMesures = (c) => Object.values(c.propositions || {}).flat().length;

/** Copie des données réelles, modifiée par « modifier ». */
const donnees = (modifier) => { const d = structuredClone(donneesReelles); modifier(d); return d; };
/** Mélange reproductible (pas de hasard : un échec se rejoue). */
const melanger = (liste, pas = 7) => {
  const reste = [...liste], sortie = [];
  for (let i = 0; reste.length; i = (i + pas) % Math.max(1, reste.length)) sortie.push(...reste.splice(i % reste.length, 1));
  return sortie;
};
const melangees = donnees((d) => { d.candidats = melanger(d.candidats); });

/** Rend les vues demandées ; { nom: html }. */
const rendre = (vues, fichiers = {}) => valeursCalculees({
  donnees: fichiers,
  extraction: `(() => { const pages = {}; ${Object.entries(vues).map(([nom, vue]) => `pages[${JSON.stringify(nom)}] = ${vue};`).join('\n')} return JSON.stringify(pages); })()`,
});
const document = (html) => new JSDOM(html).window.document;
const page = (vue) => `(${vue}, app.innerHTML)`;

// ---------- La règle ----------

/** Noms rangés par la règle du site, pour des candidats fictifs [bord, prénom, nom, id] donnés dans le désordre. */
async function ranger(fictifs) {
  const d = donnees((x) => {
    const modele = { ...enLice(x)[0], positions: {}, propositions: {}, phares: [], biographie: null };
    x.candidats = fictifs.map(([bord, prenom, nom, id]) => ({ ...modele, id: id || `${prenom}-${nom}`, prenom, nom, bord }));
  });
  const ranges = (liste) => valeursCalculees({ donnees: { [CANDIDATS]: { ...d, candidats: liste } }, extraction: 'JSON.stringify(candidatsTries().map((c) => c.id))' });
  const ordre = await ranges(d.candidats);
  assert.deepEqual(await ranges([...d.candidats].reverse()), ordre, 'l’ordre du fichier change le résultat');
  return ordre;
}

test('C7 : le bord d’abord, de la gauche vers la droite, puis le nom', async () => {
  const [un, deux] = donneesReelles.bords.map((b) => b.id);
  assert.deepEqual(await ranger([[deux, 'A', 'Abel', '3'], [un, 'Z', 'Zola', '2'], [un, 'B', 'Martin', '1']]), ['1', '2', '3']);
});

test('C7 : accents, majuscules, trait d’union, particule, homonymes', async () => {
  const b = donneesReelles.bords[0].id;
  const cas = {
    accents: [[b, 'A', 'Zola', '3'], [b, 'A', 'Écu', '2'], [b, 'A', 'Eau', '1']],
    majuscules: [[b, 'A', 'dupond', '1'], [b, 'A', 'DUPONT', '2'], [b, 'A', 'Durand', '3']],
    'trait d’union, comme une espace': [[b, 'A', 'Dupontel', '3'], [b, 'A', 'Dupont-Aignan', '2'], [b, 'A', 'Dupont', '1']],
    'particule comptée telle qu’elle se lit': [[b, 'A', 'Le Pen', '3'], [b, 'A', 'Durand', '2'], [b, 'A', 'de Villepin', '1']],
    apostrophe: [[b, 'A', 'd’Arc', '2'], [b, 'Z', 'd\'Arbois', '1'], [b, 'A', 'Dac', '3']],
    'homonymes : le prénom': [[b, 'Zoé', 'Martin', '3'], [b, 'Émile', 'Martin', '2'], [b, 'Anne', 'Martin', '1']],
    'mêmes nom et prénom : résultat stable': [[b, 'Anne', 'Martin', '2'], [b, 'Anne', 'Martin', '1']],
  };
  for (const [nom, fictifs] of Object.entries(cas)) assert.deepEqual(await ranger(fictifs), fictifs.map((c) => c[3]).sort(), nom);
  // Identifiants dans l'ordre inverse des prénoms : eux seuls ne donneraient pas ce résultat
  assert.deepEqual(await ranger([[b, 'Anne', 'Martin', '3'], [b, 'Zoé', 'Martin', '1'], [b, 'Émile', 'Martin', '2']]), ['3', '2', '1'], 'homonymes : le prénom, pas l’identifiant');
});

test('C7 : les candidats réels suivent la règle, relue ici sans js/app.js', async () => {
  const cle = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[-'’\s]+/g, ' ');
  const ordre = await valeursCalculees({ extraction: 'JSON.stringify(candidatsTries().map((c) => [c.bord, c.nom, c.prenom]))' });
  assert.equal(ordre.length, enLice(donneesReelles).length);
  const rang = (bord) => donneesReelles.bords.findIndex((b) => b.id === bord);
  for (let i = 1; i < ordre.length; i++) {
    const [a, b] = [ordre[i - 1], ordre[i]];
    assert.ok(rang(a[0]) < rang(b[0]) || (a[0] === b[0] && `${cle(a[1])}|${cle(a[2])}` <= `${cle(b[1])}|${cle(b[2])}`), `${a} avant ${b}`);
  }
});

// ---------- Partout ----------

const actifs = enLice(donneesReelles);
const quatre = melanger(actifs.filter((c) => nbMesures(c) >= 3)).slice(0, 4).map((c) => c.id);
const VUES = {
  accueil: page('vueAccueil()'),
  candidats: page('vueCandidatures()'),
  statistiques: page('vueStatistiques()'),
  methodo: page('vueMethodo()'),
  signatures: page('vueParrainages()'),
  comparer: page(`vueComparer(${JSON.stringify(quatre.join(','))})`),
  ...Object.fromEntries(actifs.map((c) => [`candidat/${c.id}`, page(`vueCandidat(${JSON.stringify(c.id)})`)])),
  ...Object.fromEntries(donneesReelles.themes.map((t) => [`theme/${t.id}`, page(`vueTheme(${JSON.stringify(t.id)})`)])),
};
// Couleur d'un bord : celle de son premier candidat dans le fichier (hors périmètre de la spec). Le reste doit être identique.
const sansCouleurs = (html) => html.replace(/#[0-9a-f]{6}\b/gi, '#');

/** Parrainages fictifs : tous à égalité, sauf trois candidats sans aucun parrainage, et deux noms non suivis. */
const parrainagesEgaux = (ids) => ({
  ...JSON.parse(lire(PARRAINAGES)), statut: 'en-cours', dernierePublication: '2027-02-12', total: 100,
  candidats: Object.fromEntries(ids.slice(3).map((id) => [id, { total: 60, departements: 12, seuilAtteint: false, mandats: {}, historique: [] }])),
  nonRattaches: { 'ZOLA Émile': { total: 60, departements: 3 }, 'ABEL Anne': { total: 60, departements: 3 } },
});

test('C7 : fichier mélangé : mêmes pages, au caractère près', async () => {
  const avant = await rendre(VUES), apres = await rendre(VUES, { [CANDIDATS]: melangees });
  assert.notDeepEqual(melangees.candidats.map((c) => c.id), donneesReelles.candidats.map((c) => c.id), 'le mélange ne change rien');
  for (const nom of Object.keys(VUES)) assert.ok(sansCouleurs(apres[nom]) === sansCouleurs(avant[nom]), `${nom} : la page dépend de l'ordre du fichier`);
});

test('C7 : égalités : dates d’annonce et parrainages identiques, dans l’ordre du site', async () => {
  const memeDate = structuredClone(melangees);
  for (const c of memeDate.candidats) c.declaration = '2026-09-01';
  const { ordre, candidats, signatures } = await rendre({ ordre: 'candidatsTries().map((c) => [c.id, c.nom])', candidats: VUES.candidats, signatures: VUES.signatures }, {
    [CANDIDATS]: memeDate,
    [PARRAINAGES]: parrainagesEgaux(actifs.map((c) => c.id)),
  });
  const ids = (doc, selecteur) => [...doc.querySelectorAll(selecteur)].map((a) => a.getAttribute('href').match(/candidat\/(.+)\/$/)[1]);
  assert.deepEqual(ids(document(candidats), '.candidatures tbody th a'), ordre.map(([id]) => id));
  const sans = new Set(actifs.slice(0, 3).map((c) => c.id));
  const doc = document(signatures);
  assert.deepEqual(ids(doc, 'a.ligne-cand__nom'), ordre.map(([id]) => id).filter((id) => !sans.has(id)));
  const noms = [...doc.querySelectorAll('span.ligne-cand__nom')].map((e) => e.textContent);
  assert.deepEqual(noms, ['ABEL Anne', 'ZOLA Émile'], 'non suivis : par ordre alphabétique, après les candidats du site');
  const phrase = [...doc.querySelectorAll('p')].map((p) => compact(p.textContent)).find((t) => t.startsWith('Aucun parrainage publié'));
  assert.equal(phrase, `Aucun parrainage publié : ${ordre.filter(([id]) => sans.has(id)).map(([, nom]) => nom).join(', ')}.`);
});

test('C7 : anciens prétendants et noms pressentis : par ordre alphabétique du nom, sans dépendre du fichier', async () => {
  const d = donnees((x) => { x.retires.reverse(); x.pressentis = ['Paul Zed', 'Anne de Brou', 'Jean-Luc Écu', 'Zoé Abel']; });
  const { bloc } = await rendre({ bloc: 'blocRetires()' }, { [CANDIDATS]: d });
  const doc = document(bloc);
  assert.match(compact(doc.body.textContent), /Zoé Abel · Anne de Brou · Jean-Luc Écu · Paul Zed/);
  const cle = (n) => n.slice(n.indexOf(' ') + 1).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const noms = [...doc.querySelectorAll('.retires strong')].map((e) => e.textContent);
  assert.equal(noms.length, d.retires.length);
  assert.deepEqual(noms, [...noms].sort((a, b) => (cle(a) < cle(b) ? -1 : 1)));
});

// ---------- La phrase ----------

const REGLE = 'De la gauche vers la droite ; dans un même bord, par ordre alphabétique du nom.';

test('C8 : la règle est écrite à chaque endroit où l’ordre se voit', async () => {
  const pages = await rendre(VUES);
  const theme = `theme/${donneesReelles.themes[0].id}`;
  const ENDROITS = [
    ['accueil', '.blocs'], ['accueil', '#candidats'], ['accueil', '.bq__liste'], ['candidats', '.bq__liste'], ['statistiques', '.bq__liste'],
    [theme, '.theme-entete'], ['statistiques', '#tableau'], ['comparer', '#choix-candidats'], ['methodo', '#neutralite'],
  ];
  for (const [nom, selecteur] of ENDROITS) {
    const bloc = document(pages[nom]).querySelector(selecteur);
    assert.ok(bloc, `${nom} : ${selecteur} introuvable`);
    assert.ok(compact(bloc.textContent).includes(REGLE), `${nom}, ${selecteur} : la règle n'est pas écrite`);
  }
  for (const [nom, html] of Object.entries(pages)) assert.doesNotMatch(compact(document(html).body.textContent), /ordre (est celui )?du fichier/i, nom);
});

test('C8 : la phrase n’a qu’une définition', () => {
  assert.equal(lire('js/app.js').split('par ordre alphabétique du nom.').length - 1, 1);
});

test('C8 : liste officielle publiée : l’accueil dit que ses candidats passent d’abord', async () => {
  const liste = { statut: 'publiee', date: '2027-03-12', url: 'https://exemple.test/decision', candidats: quatre.map((id, i) => ({ id, ordre: i + 1, prenom: 'X', nom: 'Y' })) };
  const { accueil } = await rendre({ accueil: VUES.accueil }, { 'data/liste-officielle.json': liste });
  assert.match(compact(document(accueil).querySelector('#candidats').textContent), /Les candidats de la liste officielle d'abord\. De la gauche vers la droite ; dans un même bord/);
});

// ---------- Les pages écrites par build-site ----------

/** Génère le site dans une copie temporaire, avec quelques candidats seulement (rapide). */
function generer(t, modifier) {
  const copie = mkdtempSync(join(tmpdir(), 'ordre-'));
  t.after(() => rmSync(copie, { recursive: true, force: true }));
  for (const nom of ['scripts', 'data', 'js', 'css', 'templates', 'package.json']) cpSync(join(RACINE, nom), join(copie, nom), { recursive: true });
  for (const nom of ['node_modules', 'img']) symlinkSync(join(RACINE, nom), join(copie, nom));
  const d = donnees(modifier);
  writeFileSync(join(copie, CANDIDATS), JSON.stringify(d));
  const r = spawnSync(process.execPath, ['scripts/build-site.mjs'], { cwd: copie, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { lire: (p) => readFileSync(join(copie, p), 'utf8'), existe: (p) => existsSync(join(copie, p)), duels: readdirSync(join(copie, 'comparer')).filter((x) => x.includes('-vs-')) };
}
// Au moins deux candidats d'un même bord, avec une page de duel : c'est là que l'ordre du fichier jouait
const duBord = donneesReelles.bords.map((b) => actifs.filter((c) => c.bord === b.id && nbMesures(c) >= 3)).sort((a, b) => b.length - a.length);
const gardes = new Set([...duBord[0].slice(0, 3), ...duBord[1].slice(0, 2)].map((c) => c.id));
const quelques = (d) => { for (const c of d.candidats) { if (!gardes.has(c.id)) c.statut = 'retiré'; else c.declaration = '2026-09-01'; } };

test('C7 : données structurées, pied de page, thèmes et plan du site : même ordre avec un fichier mélangé', (t) => {
  const avant = generer(t, quelques), apres = generer(t, (d) => { quelques(d); d.candidats.reverse(); });
  for (const p of ['index.html', 'candidats/index.html', `theme/${donneesReelles.themes[0].id}/index.html`, 'sitemap.xml']) {
    assert.ok(sansCouleurs(avant.lire(p)) === sansCouleurs(apres.lire(p)), `${p} dépend de l'ordre du fichier`);
  }
  assert.deepEqual(avant.duels, apres.duels);
});

test('C9 : deux candidats d’un même bord : la page existe aux deux adresses, avec le même contenu et la même adresse canonique', (t) => {
  const site = generer(t, quelques);
  const plan = [...site.lire('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(plan).size, plan.length, 'adresse en double dans le plan du site');
  const ids = [...gardes], bord = (id) => actifs.find((c) => c.id === id).bord;
  let memeBord = 0;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const adresses = [`${ids[i]}-vs-${ids[j]}`, `${ids[j]}-vs-${ids[i]}`];
    const ecrites = adresses.filter((a) => site.duels.includes(a));
    const auPlan = adresses.filter((a) => plan.some((u) => u.endsWith(`/comparer/${a}/`)));
    assert.equal(auPlan.length, 1, `${adresses} : une seule adresse dans le plan du site`);
    if (bord(ids[i]) !== bord(ids[j])) { assert.deepEqual(ecrites, auPlan); continue; }
    memeBord++;
    assert.equal(ecrites.length, 2, `${adresses} : une adresse a disparu`);
    const [un, deux] = adresses.map((a) => site.lire(`comparer/${a}/index.html`));
    assert.ok(un === deux, `${adresses} : contenus différents`);
    assert.ok(un.match(/<link rel="canonical" href="([^"]+)"/)[1].endsWith(`/comparer/${auPlan[0]}/`));
  }
  assert.ok(memeBord >= 2, 'aucun duel dans un même bord : le test ne vérifie rien');
});

// ---------- Le comparateur ----------

test('C7 : un même choix donne la même page, quel que soit l’ordre des clics ou de l’adresse', async () => {
  const demande = (ids) => `(vueComparer(${JSON.stringify(ids.join(','))}), app.innerHTML)`;
  const { ordre, a, b, panier, ajout } = await rendre({
    ordre: `candidatsTries().map((c) => c.id).filter((id) => ${JSON.stringify(quatre)}.includes(id))`,
    a: demande(quatre), b: demande([...quatre].reverse()),
    panier: '(history.replaceState(null, "", URLS.accueil()), majTray(), document.getElementById("tray").innerHTML)',
    ajout: '(vueComparer(), app.querySelectorAll("[data-sel][aria-pressed=true]")[0].click(), location.search)',
  });
  assert.ok(a === b, 'la page dépend de l’ordre de l’adresse');
  const doc = document(a);
  assert.deepEqual([...doc.querySelectorAll('#compare-cols .col__tete a')].map((x) => x.getAttribute('href').match(/candidat\/(.+)\/$/)[1]), ordre);
  for (const table of doc.querySelectorAll('table.matrice')) if (table.querySelector('.th-cand')) {
    // Le nom seul : sans photo, l'avatar contient aussi les initiales
    assert.deepEqual([...table.querySelectorAll('thead .th-cand > span:not(.avatar)')].map((x) => compact(x.textContent)), ordre.map((id) => actifs.find((c) => c.id === id).nom));
  }
  assert.match(panier, new RegExp(`comparer/\\?c=${ordre.join(',')}"`));
  assert.equal(ajout, `?c=${ordre.slice(1).join(',')}`, 'adresse après un clic');
});

test('comparateur plein : le premier choisi laisse sa place, et non le premier affiché', async () => {
  const cinquieme = actifs.find((c) => !quatre.includes(c.id)).id;
  const choix = await valeursCalculees({ extraction: `(${JSON.stringify([...quatre, cinquieme])}.forEach(basculerCompare), JSON.stringify(state.compare))` });
  assert.deepEqual(choix, [...quatre.slice(1), cinquieme]);
});

test('C7 : le lien partagé et son titre suivent l’ordre du site', async () => {
  const { partage, ordre } = await rendre({
    ordre: `candidatsTries().filter((c) => ${JSON.stringify(quatre)}.includes(c.id)).map((c) => [c.id, c.nom])`,
    partage: `(() => { let recu; navigator.share = (x) => { recu = x; }; state.compare = ${JSON.stringify([...quatre].reverse())}; partager(); return recu; })()`,
  });
  assert.equal(partage.title, `${ordre.map(([, nom]) => nom).join(' vs ')} — Programmes 2027`);
  assert.ok(partage.url.endsWith(`?c=${ordre.map(([id]) => id).join(',')}`));
});

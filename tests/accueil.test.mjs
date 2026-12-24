// Accueil : duels du jour et nombre de candidats en lice (SPEC.md, choix 1 à 9 ; critères C1 à C9).
// La rotation testée est celle de js/app.js, exécuté dans un DOM simulé : il n'en existe pas de copie.
// Aucun test ne fige un nombre de candidats ni un nom : ils changent chaque semaine.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { jourParis } from '../scripts/lib-dates.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const lireJson = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const CANDIDATS = 'data/candidats.json';
const donneesReelles = lireJson(CANDIDATS);
const compact = (s) => s.replace(/\s+/g, ' ').trim();
const nbMesures = (c) => Object.values(c.propositions || {}).flat().length;
const enLice = (d) => d.candidats.filter((c) => c.statut !== 'retiré');
const avecDuel = (d) => enLice(d).filter((c) => nbMesures(c) >= 3);

/** Copie des données réelles, modifiée par « modifier ». */
const donnees = (modifier = () => {}) => { const d = structuredClone(donneesReelles); modifier(d); return d; };
/** Garde n personnes ayant une page de duel (et toutes les autres personnes). */
const garderDuels = (n) => donnees((d) => {
  const retirer = new Set(avecDuel(d).slice(n).map((c) => c.id));
  d.candidats = d.candidats.filter((c) => !retirer.has(c.id));
});
const JOUR = 86400000;
const jourPlus = (jour, n) => new Date(Date.parse(`${jour}T00:00:00Z`) + n * JOUR).toISOString().slice(0, 10);
const cleDuel = (paire) => [...paire].sort().join(' ');
const compter = (liste) => liste.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());

/** Rend les vues demandées ; { nom: document }. */
async function rendre(vues, { fichiers = {} } = {}) {
  const corps = Object.entries(vues).map(([nom, vue]) => `pages[${JSON.stringify(nom)}] = ${vue};`).join('\n');
  const pages = await valeursCalculees({ donnees: fichiers, extraction: `(() => { const pages = {}; ${corps} return JSON.stringify(pages); })()` });
  return Object.fromEntries(Object.entries(pages).map(([nom, html]) => [nom, new JSDOM(html).window.document]));
}
const bloc = async (jour, d = donneesReelles) => (await rendre({ duels: `blocDuelsDuJour(${JSON.stringify(jour)})` }, { fichiers: { [CANDIDATS]: d } })).duels;

// ---------- La rotation ----------

// Un cycle complet pour chaque effectif de 2 à 31 : (N - 1) × N jours, N = effectif, arrondi au pair supérieur
const cycles = await valeursCalculees({ extraction: `JSON.stringify(Array.from({ length: 30 }, (_, k) => {
  const ids = Array.from({ length: k + 2 }, (_, i) => 'p' + String(i).padStart(2, '0'));
  const N = ids.length + ids.length % 2;
  const debut = Date.parse('2026-12-24T00:00:00Z');
  return { ids, jours: Array.from({ length: N * (N - 1) }, (_, d) => duelsDuJour(ids, new Date(debut + d * ${JOUR}).toISOString().slice(0, 10))) };
}))` });

test('C1 : un même jour, personne deux fois ; tout le monde est là, sauf une personne si le nombre est impair', () => {
  assert.equal(cycles.length, 30);
  for (const { ids, jours } of cycles) for (const duels of jours) {
    const noms = duels.flat();
    assert.equal(new Set(noms).size, noms.length, `${ids.length} personnes : doublon`);
    assert.equal(noms.length, ids.length - ids.length % 2, `${ids.length} personnes : il manque quelqu'un`);
    assert.ok(noms.every((x) => ids.includes(x)) && duels.every((p) => p.length === 2));
  }
});

test('C2 : sur un cycle complet, chacun passe autant de fois, chaque duel aussi, chaque place aussi', () => {
  for (const { ids, jours } of cycles) {
    const n = ids.length;
    const egal = (compte, attendus, quoi) => {
      assert.equal(compte.size, attendus, `${n} personnes, ${quoi} : ${compte.size} au lieu de ${attendus}`);
      assert.equal(new Set(compte.values()).size, 1, `${n} personnes, ${quoi} : répartition inégale ${JSON.stringify([...compte])}`);
    };
    egal(compter(jours.flat(2)), n, 'passages');
    egal(compter(jours.flat().map(cleDuel)), n * (n - 1) / 2, 'duels');
    egal(compter(jours.flatMap((duels) => duels.flatMap((p, place) => p.map((x) => `${x} ${place}`)))), n * Math.floor(n / 2), 'places');
  }
});

test('C2 : tous les duels passent avant qu’un seul ne revienne', () => {
  for (const { ids, jours } of cycles) {
    const tour = ids.length + ids.length % 2 - 1;
    const vus = jours.slice(0, tour).flat().map(cleDuel);
    assert.equal(new Set(vus).size, ids.length * (ids.length - 1) / 2);
    assert.equal(new Set(vus).size, vus.length);
  }
});

test('zéro ou une personne : aucun duel, aucune erreur', async () => {
  assert.deepEqual(await valeursCalculees({ extraction: `JSON.stringify([duelsDuJour([], '2026-12-24'), duelsDuJour(['a'], '2026-12-24')])` }), [[], []]);
});

test('C3 : ni l’ordre du fichier, ni le bord, ni le nombre de mesures au-delà du seuil ne changent les duels', async () => {
  const duels = async (d) => [...(await bloc('2026-12-24', d)).querySelectorAll('.duel')].map((a) => a.getAttribute('href').match(/comparer\/(.+)\/$/)[1].split('-vs-').sort().join(' '));
  const attendu = await duels(donneesReelles);
  assert.equal(attendu.length, Math.floor(avecDuel(donneesReelles).length / 2));
  assert.deepEqual(await duels(donnees((d) => { d.candidats.reverse(); })), attendu, 'ordre du fichier');
  assert.deepEqual(await duels(donnees((d) => { const b = d.bords.map((x) => x.id); d.candidats.forEach((c, i) => { c.bord = b[i % b.length]; }); })), attendu, 'bords');
  assert.deepEqual(await duels(donnees((d) => {
    for (const c of avecDuel(d)) { const [theme, liste] = Object.entries(c.propositions).find(([, l]) => l.length); c.propositions = { [theme]: [0, 1, 2].map(() => liste[0]) }; }
  })), attendu, 'nombre de mesures');
});

// ---------- Le jour ----------

const INSTANTS = {
  // Hiver : minuit à Paris = 23 h UTC. Été : 22 h UTC.
  '2026-12-24T22:59:59Z': '2026-12-24', '2026-12-24T23:00:00Z': '2026-12-25',
  '2027-06-30T21:59:59Z': '2027-06-30', '2027-06-30T22:00:00Z': '2027-07-01',
  // Jours de changement d'heure
  '2026-10-24T21:59:59Z': '2026-10-24', '2026-10-24T22:00:00Z': '2026-10-25', '2026-10-25T22:59:59Z': '2026-10-25', '2026-10-25T23:00:00Z': '2026-10-26',
  '2027-03-27T22:59:59Z': '2027-03-27', '2027-03-27T23:00:00Z': '2027-03-28', '2027-03-28T21:59:59Z': '2027-03-28', '2027-03-28T22:00:00Z': '2027-03-29',
  '2026-12-31T23:00:00Z': '2027-01-01',
};

test('C4 : le jour est celui de Paris, dans tous les fuseaux, et comme dans scripts/lib-dates.mjs', () => {
  const script = `import { valeursCalculees } from './scripts/lib-calculs.mjs';
    const v = await valeursCalculees({ extraction: \`JSON.stringify(${JSON.stringify(Object.keys(INSTANTS))}.map((i) => { const j = jourParis(new Date(i)); return [j, duelsDuJour(['a','b','c','d','e'], j)]; }))\` });
    console.log(JSON.stringify({ decalage: new Date('2026-12-24T12:00:00Z').getTimezoneOffset(), v }));`;
  const parFuseau = ['UTC', 'Pacific/Noumea', 'America/Los_Angeles'].map((TZ) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: RACINE, env: { ...process.env, TZ }, encoding: 'utf8' })));
  assert.deepEqual(parFuseau.map((x) => x.decalage), [0, -660, 480], 'le fuseau demandé n’est pas appliqué : le test ne vérifie rien');
  for (const { v } of parFuseau) {
    assert.deepEqual(v.map(([jour]) => jour), Object.values(INSTANTS));
    assert.deepEqual(v, parFuseau[0].v);
  }
  for (const [instant, jour] of Object.entries(INSTANTS)) assert.equal(jourParis(new Date(instant)), jour);
});

test('C4 : les duels changent d’un jour à l’autre, changements d’heure et d’année compris', async () => {
  const jours = ['2026-10-24', '2026-10-25', '2026-10-26', '2026-12-31', '2027-01-01', '2027-03-27', '2027-03-28', '2027-03-29'];
  const rendus = await valeursCalculees({ extraction: `JSON.stringify(${JSON.stringify(jours)}.map((j) => duelsDuJour(['a','b','c','d','e','f'], j)))` });
  for (let i = 1; i < jours.length; i++) if (jours[i] === jourPlus(jours[i - 1], 1)) assert.notDeepEqual(rendus[i].map(cleDuel).sort(), rendus[i - 1].map(cleDuel).sort(), jours[i]);
});

// ---------- La rubrique ----------

test('C1, C7 : la rubrique montre chaque personne une fois, avec la règle et la date', async () => {
  const attendus = avecDuel(donneesReelles);
  const pair = garderDuels(attendus.length - attendus.length % 2);
  const n = avecDuel(pair).length;
  const doc = await bloc('2026-12-24', pair);
  assert.equal(doc.querySelector('[data-jour]').dataset.jour, '2026-12-24');
  const vus = [...doc.querySelectorAll('.duel')].flatMap((a) => a.getAttribute('href').match(/comparer\/(.+)\/$/)[1].split('-vs-'));
  assert.deepEqual(vus.sort(), avecDuel(pair).map((c) => c.id).sort());
  assert.equal(compact(doc.querySelector('.duels__regle').textContent), `Duels du 24 décembre 2026. Chacune des ${n} personnes qui ont au moins trois mesures sourcées y figure une fois ; les paires et leur ordre changent chaque jour, selon la date seule. Comment ça marche ?`);
  assert.match(doc.querySelector('.duels__regle a').getAttribute('href'), /methodo\/#duels$/);
});

test('C7 : nombre impair : la phrase dit qu’une personne se repose', async () => {
  const total = avecDuel(donneesReelles).length;
  const impair = garderDuels(total - (total + 1) % 2);
  const n = avecDuel(impair).length;
  assert.equal(n % 2, 1);
  const doc = await bloc('2027-01-01', impair);
  assert.equal(doc.querySelectorAll('.duel').length, (n - 1) / 2);
  assert.equal(compact(doc.querySelector('.duels__regle').textContent), `Duels du 1er janvier 2027. Sur les ${n} personnes qui ont au moins trois mesures sourcées, ${n - 1} y figurent une fois et une se repose, à tour de rôle ; les paires et leur ordre changent chaque jour, selon la date seule. Comment ça marche ?`);
});

test('C6 : le bouton mène au comparateur, avec ou sans duels, par un simple lien', async () => {
  for (const d of [donneesReelles, garderDuels(1), garderDuels(0)]) {
    const doc = await bloc('2026-12-24', d);
    const bouton = [...doc.querySelectorAll('a')].find((a) => compact(a.textContent) === 'Choisir moi-même deux noms');
    assert.match(bouton.getAttribute('href'), /\/comparer\/$/);
    if (avecDuel(d).length >= 2) continue;
    assert.equal(doc.querySelectorAll('.duel').length, 0);
    assert.equal(doc.querySelector('.duels__regle'), null, 'pas de règle pour une liste vide');
  }
});

test('l’accueil utilise les duels du jour, et eux seuls', async () => {
  const { accueil, seul } = await rendre({ accueil: '(vueAccueil(), app.innerHTML)', seul: 'blocDuelsDuJour()' });
  const liens = (doc) => [...doc.querySelectorAll('.duel')].map((a) => a.getAttribute('href'));
  assert.deepEqual(liens(accueil), liens(seul));
  assert.ok(liens(seul).length > 0);
});

test('C7 : la Méthodo donne la même règle, à l’ancre « duels »', async () => {
  const { methodo } = await rendre({ methodo: '(vueMethodo(), app.innerHTML)' });
  const titre = methodo.getElementById('duels');
  assert.equal(compact(titre.textContent), 'Les pages de duel');
  let texte = '';
  for (let e = titre.nextElementSibling; e && e.tagName !== 'H3'; e = e.nextElementSibling) texte += ` ${compact(e.textContent)}`;
  for (const attendu of [/au moins trois mesures sourcées/, /selon la date seule/, /minuit, heure de Paris/, /se repose/, /comparateur/, /Dans une carte, les deux noms suivent l'ordre du site, de la gauche vers la droite/]) assert.match(texte, attendu);
  assert.doesNotMatch(compact(methodo.body.textContent), /huit paires|réunissent le plus de mesures/);
});

// ---------- Le nombre en lice ----------

const LISTE = 'data/liste-officielle.json';
/** Liste officielle fictive : les n premiers candidats, plus un nom sans fiche. */
const listePubliee = (n) => ({
  statut: 'publiee', date: '2027-03-12', decision: 'Décision fictive', url: 'https://exemple.test/decision',
  candidats: [...enLice(donneesReelles).slice(0, n).map((c, i) => ({ id: c.id, ordre: i + 1, prenom: c.prenom, nom: c.nom })), { id: null, ordre: n + 1, prenom: 'Sans', nom: 'FICHE' }],
});
/** Accueil complet, avec l'en-tête et le bandeau (écrits par enTete). */
async function lireAccueil(fichiers) {
  const { page } = await rendre({ page: '(vueAccueil(), document.body.innerHTML)' }, { fichiers });
  const intro = page.querySelector('.hero .chapo');
  return { intro, nombre: intro.querySelector('[data-en-lice]'), entete: compact(page.getElementById('countdown').textContent), bandeau: compact(page.getElementById('ticker').textContent) };
}

test('C8 : le nombre en lice est du texte fixe dans l’introduction, lu par tous', async () => {
  const { intro, nombre } = await lireAccueil({});
  const n = enLice(donneesReelles).length;
  assert.equal(compact(nombre.textContent), `${n} candidats en lice`);
  const debut = `Les programmes des ${n} candidats en lice pour l'élection présidentielle 2027, mesure par mesure, avec les sources.`;
  assert.ok(compact(intro.textContent).startsWith(debut), compact(intro.textContent));
  assert.equal(nombre.closest('[aria-hidden], [hidden], #ticker'), null);
  assert.match(nombre.textContent, /^\d+\u00a0candidats/, 'le nombre ne se sépare pas de son mot en fin de ligne');
});

test('C8 : le nombre suit les données : un retrait le fait baisser, dans l’introduction et l’en-tête', async () => {
  const { nombre, entete } = await lireAccueil({ [CANDIDATS]: donnees((d) => { enLice(d)[0].statut = 'retiré'; }) });
  const n = enLice(donneesReelles).length - 1;
  assert.equal(compact(nombre.textContent), `${n} candidats en lice`);
  assert.ok(entete.startsWith(`${n} candidats en lice`), entete);
});

test('C8 : liste officielle publiée : son effectif fait foi, même avec un officiel sans fiche ; le bandeau garde les déclarés', async () => {
  const { nombre, entete, bandeau } = await lireAccueil({ [LISTE]: listePubliee(10) });
  assert.equal(compact(nombre.textContent), '11 candidats en lice');
  assert.ok(entete.startsWith('11 candidats en lice'), entete);
  assert.ok(bandeau.includes(`${enLice(donneesReelles).length} candidats déclarés`), bandeau);
  assert.ok(bandeau.includes('Liste officielle : 11 candidats'), bandeau);
});

// ---------- Contrôle de rendu (scripts/verifier-rendu.mjs) ----------
// Le vrai navigateur ne tourne qu'en CI. Ici : la fonction de mesure du script, sur l'accueil réel, avec des positions
// fournies par le test (le DOM simulé n'en calcule pas), et la présence du contrôle dans le script.

const rendu = readFileSync(new URL('../scripts/verifier-rendu.mjs', import.meta.url), 'utf8');
const mesure = rendu.match(/function etatPremierEcran\(\) \{[\s\S]*?\n\}/)[0];

test('C9 : la mesure voit un nombre lisible, absent, masqué, coupé ou recouvert', async () => {
  const { html } = await valeursCalculees({ extraction: "JSON.stringify({ html: (vueAccueil(), document.body.innerHTML) })" });
  const mesurer = ({ haut = 400, bas = 425, droite = 300, largeur = 280, modifier = () => {}, dessus = null } = {}) => {
    const w = new JSDOM(html, { runScripts: 'outside-only' }).window;
    w.innerWidth = 375; w.innerHeight = 667;
    const r = { top: haut, bottom: bas, left: 20, right: droite, width: largeur, height: bas - haut };
    w.Element.prototype.getBoundingClientRect = () => r;
    w.Element.prototype.getClientRects = () => [r];
    let cible = null;
    const chercher = w.document.querySelector.bind(w.document);
    w.document.querySelector = (s) => { cible = chercher(s); return cible; };
    w.document.elementFromPoint = () => dessus || cible;
    modifier(w.document);
    return w.eval(`(${mesure})()`);
  };
  assert.equal(mesurer().nombre, null);
  assert.equal(mesurer({ modifier: (d) => d.querySelector('[data-en-lice]').remove() }).nombre, 'absent');
  assert.equal(mesurer({ modifier: (d) => { d.querySelector('[data-en-lice]').style.visibility = 'hidden'; } }).nombre, 'invisible');
  assert.equal(mesurer({ largeur: 0 }).nombre, 'invisible');
  assert.match(mesurer({ haut: 650, bas: 675 }).nombre, /hors du premier écran \(de 650 à 675 px sur 667\)/);
  assert.match(mesurer({ droite: 380 }).nombre, /hors du premier écran/);
  assert.equal(mesurer({ dessus: new JSDOM('').window.document.body }).nombre, 'recouvert');
  const { jour, duels } = mesurer();
  assert.equal(jour, jourParis());
  assert.equal(duels.length, Math.floor(avecDuel(donneesReelles).length / 2));
});

test('C5, C9 : le contrôle est branché, bloquant, et passe aussi en mode --rapide', () => {
  const debut = rendu.indexOf('const PETIT_TELEPHONE');
  const controle = rendu.slice(debut, rendu.indexOf('// Page thème sans animation', debut));
  assert.match(controle, /width: 375, height: 667/);
  assert.match(controle, /reducedMotion: 'reduce'/);
  assert.match(controle, /javaScriptEnabled: false/);
  assert.match(controle, /page\.evaluate\(etatPremierEcran\)/);
  assert.match(controle, /if \(etat\.nombre\) problemes\.push/);
  assert.match(controle, /avec\.jour === sans\.jour && .*problemes\.push/);
  assert.doesNotMatch(controle, /rapide/);
});

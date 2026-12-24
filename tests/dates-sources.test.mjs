// De quand datent les sources : texte de la Méthodo, contrôle dans check-data, année visible près de chaque position
// (SPEC.md, choix 16 à 20 ; critères C10 à C12). Aucun test ne fige un nombre de positions : France-Vote les met à jour.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { compterPeriodes, controlerPeriodes } from '../scripts/lib-periodes.mjs';
import { PREMIER_JOUR } from '../scripts/lib-retraits.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const lire = (p) => readFileSync(join(RACINE, p), 'utf8');
const FV = 'data/francevote.json', CANDIDATS = 'data/candidats.json', COMP = 'data/positions-complementaires.json';
const reelles = Object.fromEntries([FV, CANDIDATS, COMP].map((p) => [p, JSON.parse(lire(p))]));
const compact = (s) => s.replace(/\s+/g, ' ').trim();
const actifs = reelles[CANDIDATS].candidats.filter((c) => c.statut !== 'retiré');

/** Données réelles, modifiées par « modifier » ({ fv, candidats, comp }). */
function donnees(modifier = () => {}) {
  const d = structuredClone(reelles);
  modifier({ fv: d[FV], candidats: d[CANDIDATS], comp: d[COMP] });
  return d;
}
const methodo = (d) => valeursCalculees({ donnees: d, extraction: 'JSON.stringify((vueMethodo(), app.innerHTML))' });
const verifier = (html, d) => controlerPeriodes({ html, candidats: d[CANDIDATS], francevote: d[FV], complements: d[COMP] });
const rubrique = (html, provenance) => new JSDOM(html).window.document.querySelector(`#sources [data-periode="${provenance}"]`);
const texte = (html, provenance) => compact(rubrique(html, provenance).textContent);
/** Positions de France-Vote qui comptent, candidats en lice seulement : [candidat, proposition, source]. */
const sourceesFV = (fv) => actifs.flatMap((c) => Object.entries(fv.candidats[c.id]?.positions || {})
  .filter(([p, v]) => typeof v === 'number' && fv.candidats[c.id].sources?.[p]).map(([p]) => [c.id, p, fv.candidats[c.id].sources[p]]));
const ancienne = (s) => /^\d{4}/.test(s.date || '') && s.date < PREMIER_JOUR.slice(0, 4);

const html = await methodo(reelles);

// ---------- Le texte ----------

test('C10 : les nombres de la Méthodo sont ceux des données, candidats retirés exclus', () => {
  const s = sourceesFV(reelles[FV]);
  const vieilles = s.filter(([, , x]) => ancienne(x));
  const sansDate = s.filter(([, , x]) => !x.date).length;
  const t = texte(html, 'francevote');
  assert.ok(vieilles.length > 1 && s.length > vieilles.length, 'le test ne vérifie rien');
  assert.ok(t.includes(`Sur ${s.length} positions sourcées, ${s.length - vieilles.length - sansDate} ont une source datée de 2025 ou après, ${vieilles.length} une source antérieure, la plus ancienne de ${vieilles.map(([, , x]) => x.date.slice(0, 4)).sort()[0]}`), t);
  assert.match(t, /Le site les reprend telles quelles, et elles comptent dans les calculs\. Une source ancienne montre ce qui était défendu à sa date ; elle ne prouve pas que le candidat le propose pour 2027\./);
  const r = compterPeriodes({ candidats: reelles[CANDIDATS], francevote: reelles[FV], complements: reelles[COMP] }).relevees;
  assert.ok(texte(html, 'relevees').startsWith(`Positions relevées par le site : ${r.total}, dont ${r.recentes} avec une source datée de 2025 ou après`), texte(html, 'relevees'));
  assert.match(texte(html, 'mesures'), /publiée depuis 2025, ou page de son programme 2027 sans date de publication\. .*le site n'enregistre que l'adresse/);
});

test('C10 : un candidat retiré ne compte plus', async () => {
  const cible = sourceesFV(reelles[FV])[0][0];
  const d = donnees(({ candidats }) => { candidats.candidats.find((c) => c.id === cible).statut = 'retiré'; });
  const attendu = sourceesFV(reelles[FV]).filter(([id]) => id !== cible).length;
  assert.ok(texte(await methodo(d), 'francevote').includes(`Sur ${attendu} positions sourcées`));
});

const dater = (fv, f) => sourceesFV(fv).forEach(([, , s], i) => { s.date = f(i, s.date); });
test('C10 : le texte reste juste sans source ancienne, avec une seule, et sans date', async () => {
  const cas = {
    aucune: [(i) => '2026-05-04', /Sur \d+ positions sourcées, \d+ ont une source datée de 2025 ou après\. /, /ancienne|antérieure/],
    une: [(i) => (i ? '2026-05-04' : '1998'), / ont une source datée de 2025 ou après, 1 une source antérieure, de 1998\. /, /la plus ancienne/],
    'sans date': [(i) => (i ? '2026-05-04' : null), / ont une source datée de 2025 ou après, 1 une source sans date\. /, /antérieure/],
  };
  for (const [nom, [f, attendu, interdit]] of Object.entries(cas)) {
    const d = donnees(({ fv }) => dater(fv, f));
    const page = await methodo(d), t = texte(page, 'francevote');
    assert.match(t, attendu, nom);
    assert.doesNotMatch(t, interdit, nom);
    assert.deepEqual(verifier(page, d), { erreurs: [], avertissements: [] }, nom);
  }
});

test('choix 17 : les phrases que les données contredisent ont disparu', () => {
  const t = compact(new JSDOM(html).window.document.body.textContent);
  assert.doesNotMatch(t, /2025-2026|2025 ou 2026|Une source sans date n'est pas acceptée|avec une source datée qui correspond/);
  assert.match(t, /Il ne porte pas sur les sources choisies par France-Vote/, 'refus des adresses d’élections passées');
  // Vrai pour les positions sourcées seulement : une lecture indicative n'a pas de source, et la scène animée n'écrit pas tout
  assert.match(t, /à côté de chaque position sourcée, .*Dans la version animée .* nomme les sources les plus anciennes et celles sans date/);
  assert.match(t, /Une lecture indicative n'a pas d'année/);
  assert.match(t, /remplacé par la position correspondante de la grille, de France-Vote ou relevée par le site ; sa source peut être plus ancienne, ou ne pas être publiée/);
  assert.match(t, /c'est la date que France-Vote publie, sans correction/);
  assert.match(t, /Pour ce que relève le site, une page sans date n'est acceptée que si elle présente le programme 2027 du candidat/);
});

test('l’année de début de campagne est la même partout', async () => {
  assert.equal(await valeursCalculees({ extraction: 'JSON.stringify(ANNEE_CAMPAGNE)' }), Number(PREMIER_JOUR.slice(0, 4)));
});

// ---------- Le contrôle ----------

test('C11 : les données et le texte actuels sont d’accord', () => {
  assert.deepEqual(verifier(html, reelles), { erreurs: [], avertissements: [] });
});

test('C11 : un nombre ou une année qui diffère du recomptage : erreur qui donne les deux valeurs', () => {
  const doc = new JSDOM(html).window.document;
  const faits = [...doc.querySelectorAll('#sources [data-fait]')];
  assert.ok(faits.length >= 7, `${faits.length} nombres repérés`);
  for (const e of faits) {
    const avant = e.textContent;
    e.textContent = String(Number(avant) + 1);
    const { erreurs } = verifier(doc.body.innerHTML, reelles);
    assert.equal(erreurs.length, 1, e.dataset.fait);
    assert.match(erreurs[0], new RegExp(`Méthodo.*« ${Number(avant) + 1} ».*${avant} dans les données.*De quand datent les sources`));
    e.textContent = avant;
  }
});

test('C11 : un nombre écrit à la main, un fait retiré ou une provenance absente : erreur', () => {
  const modifier = (f) => { const doc = new JSDOM(html).window.document; f(doc); return verifier(doc.body.innerHTML, reelles).erreurs; };
  assert.match(modifier((d) => { d.querySelector('[data-periode="francevote"]').append(' Dont 12 positions récentes.'); }).join(), /« 12 ».*écrit à la main/);
  assert.match(modifier((d) => { d.querySelector('[data-fait="francevote.anciennes"]').removeAttribute('data-fait'); }).join(), /francevote\.anciennes.*absent/);
  assert.match(modifier((d) => { d.querySelector('[data-periode="mesures"]').remove(); }).join(), /« mesures ».*absent/);
  assert.match(modifier((d) => { d.querySelector('[data-periode="mesures"]').append(' Sources datées de 2025 ou 2026.'); }).join(), /« 2026 »/);
});

test('C11 : une période de sources écrite hors d’une provenance : erreur, avec la phrase', () => {
  const ajouter = (phrase, attributs = '') => verifier(`${html}<p${attributs}>Avant. ${phrase} Après.</p>`, reelles).erreurs;
  for (const phrase of [
    'Seules les mesures et positions attribuées au candidat pour la campagne 2027 (sources datées de 2025-2026) figurent sur le site.',
    'Les sources sont de 2025 ou 2026.', 'Toutes nos sources ont été publiées depuis 2025.', 'Chaque source est datée de 2026.',
    'Aucune source n\'est antérieure à 2025.', 'Les positions reposent sur des sources de 2025 et après.', 'Aucune source d\'avant 2025 n\'est utilisée.',
    'Des sources publiées entre 2025 et 2026.', 'Des articles parus à partir de janvier 2025.', 'Source datée\u00a0de\u00a02025\u00a0–\u00a02026.',
  ]) {
    const erreurs = ajouter(phrase);
    assert.equal(erreurs.length, 1, `non détectée : ${phrase}`);
    assert.ok(erreurs[0].includes(compact(phrase)), erreurs[0]);
    assert.deepEqual(ajouter(phrase, ' data-externe'), [], `texte recopié : ${phrase}`);
  }
  for (const phrase of ['Le premier tour a lieu en 2027.', 'Données du 23 décembre 2026.', 'Une position défendue en 2017 ou en 2022 ne suffit pas.', 'Élections passées (2012, 2017, 2022).']) assert.deepEqual(ajouter(phrase), [], phrase);
});

test('C11 : ce que France-Vote écrit ne bloque jamais : avertissement, échelle, licence, titres de documents perdus', async () => {
  const piege = 'Sources datées de 2025 ou 2026, publiées depuis 2025.';
  const perdue = sourceesFV(reelles[FV])[0];
  const d = donnees(({ fv }) => { fv.avertissement = piege; fv.licence = piege; fv.echelle['0'] = piege; fv.candidats[perdue[0]].sources[perdue[1]].titre = piege; });
  d['data/liens-relus.json'] = { adresses: { [perdue[2].url]: { decision: 'perdue', reluLe: '2026-12-24', constat: 'Test.', citation: { titre: null, editeur: 'X', date: null } } } };
  const page = await methodo(d);
  assert.ok(page.split(piege).length > 4, 'le test ne vérifie rien');
  assert.deepEqual(verifier(page, d).erreurs, []);
});

test('C11 : position relevée par le site avec une source d’avant 2025 : erreur qui nomme le candidat et la proposition', async () => {
  const [id, c] = Object.entries(reelles[COMP].candidats).find(([x]) => actifs.some((a) => a.id === x));
  const pid = Object.keys(c.positions)[0];
  const d = donnees(({ comp }) => { comp.candidats[id].sources[pid].date = '2022-03-01'; });
  const { erreurs } = verifier(await methodo(d), d);
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0], new RegExp(`${id}.*${pid}.*2022-03-01`));
});

test('C11 : France-Vote : nouvelle source ancienne, sans date : aucune erreur ; date illisible : avertissement seulement', async () => {
  const [id, pid] = sourceesFV(reelles[FV]).find(([, , s]) => !ancienne(s));
  for (const [date, avertis] of [['1981', 0], ['2024-12', 0], [null, 0], [undefined, 0], ['printemps 2026', 1], ['2026-13', 1], [2026, 0], ['', 0]]) {
    const d = donnees(({ fv }) => { fv.candidats[id].sources[pid].date = date; });
    const r = verifier(await methodo(d), d);
    assert.deepEqual(r.erreurs, [], String(date));
    assert.equal(r.avertissements.length, avertis, String(date));
    if (avertis) assert.match(r.avertissements[0], new RegExp(`${id}.*${pid}.*${date}`));
  }
});

test('C11 : sans données France-Vote, ou sans position relevée : ni plantage, ni erreur', async () => {
  for (const d of [donnees(({ comp }) => { comp.candidats = {}; }), { ...donnees(), [FV]: null }, donnees(({ fv }) => { fv.candidats = {}; })]) {
    const page = await methodo(d);
    assert.deepEqual(verifier(page, d).erreurs, []);
    assert.doesNotMatch(page, /undefined|NaN/);
  }
});

// ---------- De bout en bout : le vrai check-data, dans une copie temporaire du projet ----------

test('C11 : check-data refuse l’ancienne règle et un nombre faussé ; il accepte de nouvelles données sans régénérer les pages', (t) => {
  const copie = mkdtempSync(join(tmpdir(), 'periodes-'));
  t.after(() => rmSync(copie, { recursive: true, force: true }));
  for (const nom of readdirSync(RACINE)) {
    if (nom === '.git') continue;
    if (['scripts', 'data', 'js'].includes(nom)) cpSync(join(RACINE, nom), join(copie, nom), { recursive: true });
    else symlinkSync(join(RACINE, nom), join(copie, nom));
  }
  const lancer = () => { const r = spawnSync(process.execPath, ['scripts/check-data.mjs'], { cwd: copie, encoding: 'utf8' }); return { ok: r.status === 0, sortie: r.stdout + r.stderr }; };
  const essayer = (p, f) => { const avant = lire(p), apres = f(avant); assert.notEqual(apres, avant, `${p} : rien n'a changé`); writeFileSync(join(copie, p), apres); const r = lancer(); writeFileSync(join(copie, p), avant); return r; };
  assert.equal(lancer().ok, true);

  const regle = essayer(CANDIDATS, (s) => { const d = JSON.parse(s); d.meta.regle = 'Seules les mesures et positions attribuées au candidat pour la campagne 2027 (sources datées de 2025-2026) figurent sur le site.'; return JSON.stringify(d, null, 2); });
  assert.equal(regle.ok, false);
  assert.match(regle.sortie, /Méthodo.*sources datées de 2025-2026/);

  const nombre = essayer('js/app.js', (s) => s.replace('const ANNEE_CAMPAGNE = 2025;', 'const ANNEE_CAMPAGNE = 2023;'));
  assert.equal(nombre.ok, false);
  assert.match(nombre.sortie, /Méthodo.*dans les données/);

  const robot = essayer(FV, (s) => { const d = JSON.parse(s); dater(d, (i, date) => (i % 3 ? date : i % 2 ? '1975' : null)); return JSON.stringify(d); });
  assert.equal(robot.ok, true, robot.sortie);
});

// ---------- L'année près de chaque position (choix 19) ----------

const RELUS = 'data/liens-relus.json';
/** Texte lisible sans survol : ni attribut title, ni texte réservé aux lecteurs d'écran. */
const visible = (el) => { const x = el.cloneNode(true); x.querySelectorAll('.vh').forEach((e) => e.remove()); return compact(x.textContent); };
async function pages(d, vues) {
  const corps = Object.entries(vues).map(([nom, vue]) => `r[${JSON.stringify(nom)}] = (${vue}, app.innerHTML);`).join(' ');
  const r = await valeursCalculees({ donnees: d, extraction: `(() => { const r = {}; ${corps} return JSON.stringify(r); })()` });
  return Object.fromEntries(Object.entries(r).map(([nom, h]) => [nom, new JSDOM(h).window.document]));
}
/** Toutes les positions sourcées : [id, proposition, source], France-Vote et relevées. */
const toutes = (d) => actifs.flatMap(({ id }) => {
  const f = d[FV].candidats[id] || d[COMP].candidats[id];
  return Object.entries(f?.positions || {}).filter(([p, v]) => typeof v === 'number' && f.sources?.[p]).map(([p]) => [id, p, f.sources[p]]);
});
const anneeAttendue = (s) => s.date?.slice(0, 4) || 'sans date';
const themes = reelles[CANDIDATS].themes;
const ids = actifs.map((c) => c.id);
const groupes = Array.from({ length: Math.ceil(ids.length / 4) }, (_, i) => ids.slice(i * 4, i * 4 + 4));
const VUES = {
  ...Object.fromEntries(ids.map((id) => [id, `vueCandidat(${JSON.stringify(id)})`])),
  ...Object.fromEntries(groupes.map((g, i) => [`duel${i}`, `vueComparer(${JSON.stringify(g.join(','))})`])),
  ...Object.fromEntries(themes.map((t) => [`theme/${t.id}`, `vueTheme(${JSON.stringify(t.id)})`])),
};
const nomDe = (id) => actifs.find((c) => c.id === id);
/** Premier élément pour chaque valeur d'un attribut : une seule recherche par page (elles sont grandes). */
const index = new Map();
function parAttribut(doc, selecteur, attribut) {
  const cle = index.get(doc) || index.set(doc, {}).get(doc);
  return cle[selecteur] ||= new Map([...doc.querySelectorAll(selecteur)].map((e) => [e.getAttribute(attribut), e]));
}
/** Texte de chaque endroit où cette position est écrite : fiche, comparateur, page thème (si une page cite la question). */
function endroits(rendu, id, pid) {
  const out = { fiche: visible(parAttribut(rendu[id], '[data-pos]', 'data-pos').get(pid)) };
  const i = groupes.findIndex((g) => g.includes(id));
  const ligne = parAttribut(rendu[`duel${i}`], '.matrice--pos tr[data-prop]', 'data-prop').get(pid), table = ligne.closest('table');
  const colonne = [...table.querySelectorAll('thead th')].findIndex((th) => th.querySelector('.th-cand')?.textContent.trim().endsWith(nomDe(id).nom));
  out.comparateur = visible(ligne.children[colonne]);
  for (const t of themes) {
    const question = parAttribut(rendu[`theme/${t.id}`], '.qpq [data-prop]', 'data-prop').get(pid);
    const item = question && [...question.querySelectorAll('.qpq__item')].filter((x) => !x.closest('.qpq__sans')).find((x) => visible(x).includes(nomDe(id).nom));
    if (item) out[t.id] = visible(item);
  }
  return out;
}

test('C12 : l’année de la source est écrite près de chaque position, sur la fiche, le comparateur et les pages thème', async () => {
  const rendu = await pages({}, VUES);
  let enTheme = 0;
  for (const [id, pid, s] of toutes(reelles)) {
    const e = endroits(rendu, id, pid);
    for (const [lieu, t] of Object.entries(e)) assert.ok(t.includes(anneeAttendue(s)), `${id}/${pid}, ${lieu} : « ${anneeAttendue(s)} » absent de « ${t} »`);
    if (Object.keys(e).length > 2) enTheme++;
  }
  assert.ok(enTheme > 50, `${enTheme} positions trouvées sur une page thème`);
});

test('C12 : source perdue : l’année reste ; sans date : « sans date » partout', async () => {
  const s = sourceesFV(reelles[FV]).find(([id, p]) => themes.some((t) => t.grille?.includes(p)) && ids.includes(id));
  const [id, pid] = s;
  const relus = { adresses: { [s[2].url]: { decision: 'perdue', reluLe: '2026-12-24', constat: 'Test.', citation: { titre: null, editeur: 'X', date: null } } } };
  // Seulement les pages de ce candidat et de cette question
  const vues = Object.fromEntries(Object.entries(VUES).filter(([n]) => n === id || n === `duel${groupes.findIndex((g) => g.includes(id))}` || n.startsWith('theme/')));
  for (const date of ['2019-03-02', null, 'printemps 2026']) for (const perdue of [true, false]) {
    const d = donnees(({ fv }) => { fv.candidats[id].sources[pid] = { ...s[2], date }; });
    if (perdue) d[RELUS] = relus;
    const attendu = date === '2019-03-02' ? '2019' : 'sans date';
    for (const [lieu, t] of Object.entries(endroits(await pages(d, vues), id, pid))) assert.ok(t.includes(attendu), `${date}, perdue : ${perdue}, ${lieu} : « ${t} »`);
  }
});

test('C12 : « En un coup d’œil » : année pour une position de France-Vote, rien d’ajouté pour un résumé du site', async () => {
  const rendu = await pages({}, Object.fromEntries(Object.entries(VUES).filter(([n]) => n.startsWith('duel'))));
  let resumes = 0, reprises = 0;
  Object.values(rendu).forEach((doc, i) => {
    const lignes = [...doc.querySelector('table.matrice').querySelectorAll('tbody tr')];
    reelles[CANDIDATS].enjeux.forEach((e, j) => groupes[i].forEach((id) => {
      const noms = [...doc.querySelectorAll('table.matrice thead')][0].querySelectorAll('.th-cand');
      const k = [...noms].findIndex((x) => x.textContent.trim().endsWith(nomDe(id).nom));
      const td = lignes[j].querySelectorAll('td')[k], resume = nomDe(id).positions?.[e.id];
      if (resume) { resumes++; assert.equal(visible(td), compact(`${resume.valeur} ↗`)); }
      else if (td.querySelector('a')) { reprises++; assert.match(visible(td), /source ((19|20)\d\d|sans date)\)$/); }
    }));
  });
  assert.ok(resumes > 10 && reprises > 5, `${resumes} résumés, ${reprises} positions reprises`);
});

test('C12 : même présentation quel que soit l’âge de la source', async () => {
  const sansAnnee = async (date) => (await valeursCalculees({
    donnees: donnees(({ fv }) => dater(fv, () => date)), extraction: `JSON.stringify(${JSON.stringify(Object.values(VUES).filter((v) => /vueComparer|vueTheme/.test(v)))}.map((v) => (eval(v), app.innerHTML)))`,
  })).map((h) => h.replace(/\d{4}/g, 'AAAA'));
  assert.deepEqual(await sansAnnee('2001'), await sansAnnee('2026'));
});

// Scène animée : le DOM simulé n'a ni mise en page ni défilement. La position de la piste et la hauteur d'un texte
// (ici : son nombre de caractères) sont donc simulées.
const BOUCHONS = `globalThis.matchMedia = (q) => ({ matches: /no-preference/.test(q) });
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = (f) => { f(); return 0; };
  globalThis.__y = 0;
  Element.prototype.getBoundingClientRect = () => ({ top: -globalThis.__y });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { get() { return this.textContent.trim().length; } });\n`;
const scenes = (d) => valeursCalculees({ donnees: d, code: BOUCHONS + lire('js/app.js'), extraction: `JSON.stringify(state.data.themes.map((t) => {
  globalThis.__y = 0; vueTheme(t.id);
  const piste = app.querySelector('.qpq__piste'), vus = {};
  for (; piste && __y < 6000; __y += 50) {
    dispatchEvent(new Event('scroll'));
    const l = piste.querySelector('.qpq__anciennes');
    vus[questionsQpq(t).axe[piste.dataset.etape].p.id] = { texte: l?.textContent, min: l?.style.minHeight };
  }
  return vus; }))` });

test('C12 : scène animée : la ligne sous les visages nomme chaque source d’avant 2025 de la question, et seulement elles', async () => {
  const d = donnees(({ fv }) => { fv.candidats[sourceesFV(fv)[0][0]].sources[sourceesFV(fv)[0][1]].date = null; });
  const parQuestion = Object.assign({}, ...await scenes(d));
  assert.ok(Object.keys(parQuestion).length > 10, 'la scène n’est pas rendue');
  let citees = 0;
  for (const [pid, { texte: t }] of Object.entries(parQuestion)) {
    const [avant, sansDate = ''] = compact(t).split('Sans date : ');
    const positions = toutes(d).filter(([, p]) => p === pid);
    const vieilles = positions.filter(([, , s]) => ancienne(s));
    for (const [id, , s] of positions) {
      const attendu = `${nomDe(id).nom} ${anneeAttendue(s)}`;
      assert.equal(avant.includes(attendu), ancienne(s), `${pid} : « ${attendu} » dans « ${t} »`);
      assert.equal(sansDate.includes(nomDe(id).nom), !s.date, `${pid} : ${id}, « ${t} »`);
    }
    if (vieilles.length) assert.match(avant, /^Sources d'avant 2025 : /); else assert.match(avant, /^Aucune source datée d'avant 2025\./);
    citees += vieilles.length;
  }
  assert.ok(citees > 20, `${citees} sources anciennes citées`);
});

test('scène animée : la hauteur de cette ligne est réservée pour la question la plus chargée', async () => {
  for (const vus of await scenes({})) {
    const lignes = Object.values(vus);
    const plusHaute = Math.max(...lignes.map((l) => l.texte.trim().length));
    for (const l of lignes) assert.equal(l.min, `${plusHaute}px`);
  }
});

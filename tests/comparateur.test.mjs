// Comparateur : la même largeur de colonne pour chaque candidat (SPEC.md, choix 7 à 9 ; critères C5 et C6).
// Les largeurs réelles sont mesurées dans un navigateur par scripts/verifier-rendu.mjs. Ici : la structure et les styles qui
// les garantissent, et la preuve que cette mesure détecte des colonnes inégales.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { mesurerColonnes } from '../scripts/lib-rendu.mjs';

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = lire('css/style.css');
const { candidats, themes } = JSON.parse(lire('data/candidats.json'));
const fv = JSON.parse(lire('data/francevote.json'));
const actifs = candidats.filter((c) => c.statut !== 'retiré');
// Contenus inégaux : des candidats couverts par France-Vote et d'autres sans aucune position
const couverts = actifs.filter((c) => fv.candidats[c.id]), autres = actifs.filter((c) => !fv.candidats[c.id]);
const choix = (n) => [couverts[0], autres[0], couverts[1], autres[1]].slice(0, n).map((c) => c.id);

const rendre = async (vue) => new JSDOM(`<style>${css}</style><main id="app">${await valeursCalculees({ extraction: `JSON.stringify((${vue}, app.innerHTML))` })}</main>`, { pretendToBeVisual: true }).window;
const comparer = (n) => rendre(`vueComparer(${JSON.stringify(choix(n).join(','))})`);
const compares = (w) => [...w.document.querySelectorAll('table')].filter((t) => t.querySelector('.th-cand'));

for (const n of [2, 3, 4]) test(`C6 : ${n} candidats : disposition fixe, aucune largeur propre à un candidat`, async () => {
  const w = await comparer(n);
  const tables = compares(w);
  assert.ok(tables.length >= 3, `${tables.length} tableaux`);
  assert.ok(tables.some((t) => t.closest('details')), 'le bloc replié compte aussi');
  for (const t of tables) {
    const st = w.getComputedStyle(t);
    assert.equal(st.tableLayout, 'fixed');
    assert.equal(t.style.getPropertyValue('--n'), String(n), 'la largeur minimale dépend du nombre de candidats');
    assert.equal(st.width, '100%');
    const [libelle, ...cols] = t.querySelectorAll('colgroup > col');
    assert.match(w.getComputedStyle(libelle).width, /--libelle/);
    assert.equal(cols.length, n);
    assert.equal(t.querySelectorAll('thead th').length, n + 1);
    // En disposition fixe, une largeur sur une colonne ou sur la première ligne romprait l'égalité
    for (const e of [...cols, ...[...t.querySelectorAll('thead th')].slice(1)]) {
      assert.ok(['', 'auto'].includes(w.getComputedStyle(e).width), `largeur propre : ${e.outerHTML.slice(0, 80)}`);
      assert.equal(e.getAttribute('style') || e.getAttribute('width'), null);
    }
  }
});

test('C5 : l’invitation à faire glisser apparaît quand le tableau dépasse son cadre, d’après les mêmes largeurs', () => {
  const valeur = (bloc, nom) => +bloc.match(new RegExp(`--${nom}: (\\d+)px`))[1];
  const grand = css.match(/\.matrice--egale \{[^}]*\}/)[0], petit = css.match(/@media \(max-width: 719px\) \{ \.matrice--egale \{[^}]*\}/)[0];
  const zone = css.slice(css.indexOf('.glisser span'), css.indexOf('@supports not (container-type'));
  const [, telephone, ordinateur] = zone.split('@media');
  for (const [regles, largeurs] of [[telephone, petit], [ordinateur, grand]]) for (const n of [2, 3, 4]) {
    const seuil = +regles.match(new RegExp(`max-width: ([\\d.]+)px\\) \\{ \\.glisser--${n} `))[1];
    assert.equal(Math.ceil(seuil), valeur(largeurs, 'libelle') + n * valeur(largeurs, 'mini') + 6, `${n} candidats`);
  }
});

test('C6 : les autres tableaux du site ne changent pas', async () => {
  for (const vue of ['vueStatistiques()', 'vueCandidatures()', `vueCandidat(${JSON.stringify(couverts[0].id)})`, `vueTheme(${JSON.stringify(themes[0].id)})`]) {
    const w = await rendre(vue);
    assert.equal(w.document.querySelectorAll('.matrice--egale').length, 0, vue);
    for (const t of w.document.querySelectorAll('table')) assert.notEqual(w.getComputedStyle(t).tableLayout, 'fixed', vue);
  }
});

test('C5 : la mesure du navigateur détecte des colonnes inégales, une colonne absente et un contenu hors de sa case', async () => {
  // Le DOM simulé ne calcule aucune largeur : elles sont fournies ici
  const mesurer = async (preparer) => {
    const w = await comparer(3);
    const taille = new w.Map(), deborde = new w.Set();
    preparer({ taille, deborde, doc: w.document });
    w.Element.prototype.getBoundingClientRect = function () { const l = taille.get(this) ?? 200; return { left: 0, right: l, width: l }; };
    w.document.createRange = () => ({ selectNodeContents(e) { this.e = e; }, getBoundingClientRect() { const l = deborde.has(this.e) ? 260 : 100; return { left: 0, right: l, width: l }; } });
    globalThis.document = w.document;
    try { return mesurerColonnes(3); } finally { delete globalThis.document; }
  };
  assert.deepEqual(await mesurer(() => {}), []);
  assert.deepEqual(await mesurer(({ taille, doc }) => taille.set(doc.querySelectorAll('thead th')[2], 201)), [], '1 px d’écart est toléré');
  assert.match((await mesurer(({ taille, doc }) => taille.set(doc.querySelectorAll('thead th')[2], 512))).join(), /tableau 1 .*largeurs différentes \(200, 512, 200 px\)/);
  assert.match((await mesurer(({ taille, doc }) => taille.set(doc.querySelector('details thead').rows[0].cells[3], 300))).join(), /largeurs différentes/, 'bloc replié');
  assert.match((await mesurer(({ taille, doc }) => taille.set(doc.querySelector('#compare-cols .col'), 300))).join(), /Thème par thème.*largeurs différentes/);
  assert.match((await mesurer(({ doc }) => doc.querySelector('thead th:last-child').remove())).join(), /2 colonnes de candidats au lieu de 3/);
  assert.match((await mesurer(({ deborde, doc }) => deborde.add([...doc.querySelectorAll('td')].find((td) => td.firstChild.nodeType === 3 && td.textContent.trim()).firstChild))).join(), /sort de sa case de 60 px/);
  const cache = ({ deborde, doc }) => { const v = doc.querySelector('table .vh'); assert.ok(v); deborde.add(v.firstChild); };
  assert.deepEqual(await mesurer(cache), [], 'texte réservé aux lecteurs d’écran : jamais affiché');
});

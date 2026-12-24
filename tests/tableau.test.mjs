// Tableau des coordonnées sous la boussole (SPEC.md, choix 15 et 16).
// La mise en page réelle est mesurée par scripts/verifier-rendu.mjs (navigateur) : ici, seulement ce qui se lit sans
// navigateur (cadre atteignable au clavier, colonne bornée dans le CSS, contrôle de rendu bien branché).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('le cadre du tableau est atteignable au clavier et nommé', async () => {
  const html = await valeursCalculees({ extraction: '(vueStatistiques(), JSON.stringify(app.innerHTML))' });
  const doc = new JSDOM(html).window.document;
  const cadre = doc.querySelector('.bq__table .matrice-wrap');
  assert.ok(cadre, 'tableau des coordonnées absent de la page Statistiques');
  assert.equal(cadre.getAttribute('tabindex'), '0');
  assert.equal(cadre.getAttribute('role'), 'region');
  assert.match(cadre.getAttribute('aria-label') || '', /coordonnées/i);
});

test('la colonne de la boussole est bornée par son conteneur, à toutes les largeurs', () => {
  const css = lire('css/style.css');
  for (const classe of ['bq', 'boussole-bloc']) {
    const regle = css.match(new RegExp(`^\\.${classe} \\{([^}]*)\\}`, 'm'));
    assert.ok(regle, `règle .${classe} introuvable`);
    assert.match(regle[1], /grid-template-columns:\s*minmax\(0, 1fr\)/, `.${classe} : une colonne implicite s'élargit avec le tableau`);
    assert.doesNotMatch(regle[1], /overflow/, `.${classe} : masquer le débordement cacherait la partie droite`);
  }
});

test('verifier-rendu ouvre le tableau à 320, 375, 768 et 1280 px', () => {
  const source = lire('scripts/verifier-rendu.mjs');
  assert.match(source, /LARGEURS_TABLEAU = \[320, 375, 768, 1280\]/);
  assert.match(source, /\.bq__table/);
});

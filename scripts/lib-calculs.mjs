// Exécute js/app.js dans un DOM simulé (jsdom) pour lire les valeurs que le site CALCULE et affiche :
// boussole, proximités, statistiques, répartition des propositions. Il n'existe qu'une implémentation
// de ces calculs (js/app.js) : les scripts Node (check-data, build-site) la lisent ici au lieu de la recopier.
//
//   const v = await valeursCalculees({ donnees: { 'data/francevote.json': objet } });
//   v.seuilBoussole, v.candidats[id].boussole, v.candidats[id].proches, v.repartition…
//
// « donnees » remplace des fichiers de data/ (objets JS) : sert au contrôle « aucun calcul n'utilise
// une position non sourcée » de scripts/check-data.mjs (on modifie les positions non sourcées, rien ne doit bouger).

import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

const RACINE = new URL('../', import.meta.url);
const lire = (p) => readFile(new URL(p, RACINE), 'utf8');
const BASE = '/programmes-2027/';

// Expression évaluée dans la page : uniquement des fonctions de js/app.js
const EXTRACTION = `JSON.stringify({
  seuilBoussole: SEUIL_BOUSSOLE,
  minCommunes: MIN_COMMUNES,
  candidats: Object.fromEntries(candidatsTries().map((c) => {
    const s = statsCandidat(c);
    return [c.id, {
      nbSourcees: s.grille ? s.grille.sourcees : 0,
      boussole: s.boussole ? { eco: s.boussole.eco, soc: s.boussole.soc } : null,
      grille: s.grille,
      proches: parProximite(c).map((o) => [o.x.id, o.p]),
      plusProche: s.plusProche ? [s.plusProche.x.id, s.plusProche.p] : null,
      desaccords: s.desaccords ? s.desaccords.map((d) => d.p.id) : null,
    }];
  })),
  repartition: repartitionPropositions().map((r) => ({ id: r.p.id, n: r.n, pour: r.pour, contre: r.contre, nuance: r.nuance })),
  seuilQpq: SEUIL_QPQ,
  qpq: state.data.themes.map((t) => {
    const q = questionsQpq(t);
    return { id: t.id, axe: q.axe.map((r) => [r.p.id, r.nb]), ecartees: q.ecartees.map((r) => [r.p.id, r.nb]), repli: q.repli };
  }),
})`;

export async function valeursCalculees({ donnees = {}, code = null, extraction = EXTRACTION } = {}) {
  const js = code ?? await lire('js/app.js');
  const html = `<!doctype html><html lang="fr"><head><meta name="site-base" content="${BASE}"></head><body>
    <div id="ticker"></div><div id="countdown"></div><main id="app"></main><div id="tray" hidden></div><p id="footer-update"></p></body></html>`;
  const erreurs = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => erreurs.push(e.message));
  virtualConsole.on('error', (...a) => erreurs.push(a.map(String).join(' ')));
  // Page « 404 » : la plus légère à rendre ; les données sont chargées comme sur toute page.
  const dom = new JSDOM(html, { url: `https://exemple.test${BASE}page-de-controle/`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const w = dom.window;
  w.scrollTo = () => {};
  w.fetch = async (u) => {
    const url = new URL(u, w.location.href);
    const rel = url.pathname.slice(BASE.length);
    if (Object.hasOwn(donnees, rel)) {
      const txt = JSON.stringify(donnees[rel]);
      return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
    }
    try {
      const txt = await lire(rel);
      return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
    } catch { return { ok: false, status: 404, json: async () => null }; }
  };
  // Les « const » de haut niveau d'un eval restent internes à cet eval : la fonction d'extraction est donc
  // déclarée dans le même eval que js/app.js, et appelée une fois le rendu terminé.
  w.eval(`${js}\n;globalThis.__valeursCalculees = () => ${extraction};`);
  for (let i = 0; i < 300 && !w.document.documentElement.dataset.rendu; i++) await new Promise((r) => setTimeout(r, 10));
  if (!w.document.documentElement.dataset.rendu) {
    w.close();
    throw new Error(`js/app.js ne s'exécute pas dans le DOM simulé${erreurs.length ? ` : ${erreurs.join(' ; ')}` : ''}`);
  }
  try { return JSON.parse(w.__valeursCalculees()); } finally { w.close(); }
}

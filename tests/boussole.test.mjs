// Boussole : tous les noms, ou aucun (SPEC.md, choix 1 à 6 ; critères C1 à C4).
// Ici : le calcul du placement, vérifié par une géométrie écrite à part, et ce que le dessin contient. Les tailles et les
// chevauchements réels sont mesurés dans un navigateur par scripts/verifier-rendu.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { mesurerNoms } from '../scripts/lib-rendu.mjs';

const calculer = (extraction) => valeursCalculees({ extraction: `JSON.stringify(${extraction})` });
const dom = (html) => JSDOM.fragment(html); // sans monter une page par dessin : dix fois plus rapide

// ---------- Géométrie de contrôle ----------
const CADRE = { l: 26, r: 274, t: 30, b: 278 };
const boite = (n, taille) => {
  const larg = n.nom.length * 0.62 * taille; // un peu moins que l'estimation du site, un peu plus que le texte réel
  const l = { start: n.x, middle: n.x - larg / 2, end: n.x - larg }[n.ancre];
  return { l, r: l + larg, t: n.y - 0.98 * taille, b: n.y + 0.29 * taille };
};
const touchent = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const croisent = (a, b) => {
  const cote = (p, q, x, y) => Math.sign((q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x));
  const [p, q, u, v] = [{ x: a.x1, y: a.y1 }, { x: a.x2, y: a.y2 }, { x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }];
  return cote(p, q, u.x, u.y) !== cote(p, q, v.x, v.y) && cote(u, v, p.x, p.y) !== cote(u, v, q.x, q.y);
};
const traverse = (t, z) => [[z.l, z.t, z.r, z.b], [z.l, z.b, z.r, z.t]].some(([x1, y1, x2, y2]) => croisent(t, { x1, y1, x2, y2 }))
  || (t.x2 > z.l && t.x2 < z.r && t.y2 > z.t && t.y2 < z.b);
const distance = (t, p) => {
  const dx = t.x2 - t.x1, dy = t.y2 - t.y1, k = Math.max(0, Math.min(1, ((p.x - t.x1) * dx + (p.y - t.y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(t.x1 + k * dx - p.x, t.y1 + k * dy - p.y);
};
/** Défauts d'un placement : [] si aucun texte ni trait n'en touche un autre. */
function defauts(points, noms, taille) {
  const out = [], z = noms.map((n) => boite(n, taille));
  noms.forEach((n, i) => {
    if (z[i].l < CADRE.l || z[i].r > CADRE.r || z[i].t < CADRE.t || z[i].b > CADRE.b) out.push(`${n.nom} sort du cadre`);
    for (const p of points) if (touchent(z[i], { l: p.x - p.r, r: p.x + p.r, t: p.y - p.r, b: p.y + p.r })) out.push(`${n.nom} touche le point ${p.nom}`);
    if (n.trait) for (const p of points) if (p.id !== n.id && distance(n.trait, p) < p.r) out.push(`le trait de ${n.nom} passe sur le point ${p.nom}`);
    noms.forEach((m, j) => {
      if (j > i && touchent(z[i], z[j])) out.push(`${n.nom} touche ${m.nom}`);
      if (j !== i && n.trait && traverse(n.trait, z[j])) out.push(`le trait de ${n.nom} traverse ${m.nom}`);
      if (j > i && n.trait && m.trait && croisent(n.trait, m.trait)) out.push(`les traits de ${n.nom} et ${m.nom} se croisent`);
    });
  });
  return out;
}

// ---------- Le calcul ----------
/** Suite de nombres fixe : les mêmes populations fictives à chaque exécution. */
function hasard(graine) { let s = graine; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const NOMS = ['Le Pen', 'Dupont-Aignan', 'Roussel', 'de Villepin', 'Attal', 'Mélenchon', 'Glucksmann', 'Philippe'];
function population(n, graine, serre = false) {
  const h = hasard(graine), centre = [60 + 180 * h(), 60 + 180 * h()];
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`, nom: NOMS[i % NOMS.length], r: 6,
    tx: serre ? centre[0] + 40 * (h() - 0.5) : 39 + 222 * h(), ty: serre ? centre[1] + 40 * (h() - 0.5) : 43 + 222 * h(),
  }));
}
const placer = (cas) => calculer(`${JSON.stringify(cas)}.map(({ pts, taille, nommes }) => { const p = etalerPoints(pts); return { p, noms: placerNoms(p, { taille, nommes: nommes || p.map((x) => x.id) }) }; })`);

test('C2 : de 1 à 31 candidats, tous les noms ou aucun, sans rien qui se touche ; deux calculs identiques', async () => {
  const cas = [];
  for (let n = 1; n <= 31; n++) for (const [graine, serre] of [[n * 7 + 1, false], [n * 13 + 5, false], [n * 3 + 2, true]]) cas.push({ pts: population(n, graine, serre), taille: 8.4 });
  const resultats = await placer(cas);
  const bilan = { tous: 0, aucun: 0 };
  resultats.forEach(({ p, noms }, i) => {
    const attendus = cas[i].pts.map((x) => x.id);
    if (!noms.length) { bilan.aucun++; return; }
    bilan.tous++;
    assert.deepEqual(noms.map((x) => x.id).sort(), attendus.sort(), `cas ${i} : une partie seulement`);
    assert.deepEqual(defauts(p, noms.map((x) => ({ ...x, nom: cas[i].pts.find((y) => y.id === x.id).nom })), 8.4), [], `cas ${i} (${attendus.length} candidats)`);
  });
  assert.ok(bilan.tous > 30 && bilan.aucun > 5, `le test doit couvrir les deux issues : ${JSON.stringify(bilan)}`);
  assert.deepEqual(await placer(cas), resultats);
});

test('C2 : aucun candidat à nommer, ou un seul parmi d’autres points', async () => {
  const pts = population(14, 3);
  const [aucun, un] = await placer([{ pts, taille: 8.4, nommes: [] }, { pts, taille: 14.6, nommes: ['c1'] }]);
  assert.deepEqual(aucun.noms, []);
  assert.deepEqual(un.noms.map((x) => x.id), ['c1']);
  assert.deepEqual(defauts(un.p, un.noms.map((x) => ({ ...x, nom: 'Dupont-Aignan' })), 14.6), []);
});

test('C2 : dessin trop dense : la recherche s’arrête, sans nom', async () => {
  const debut = Date.now();
  const [r] = await placer([{ pts: population(31, 9, true), taille: 14.6 }]);
  assert.deepEqual(r.noms, []);
  assert.ok(Date.now() - debut < 5000);
});

// ---------- Le dessin, avec les données actuelles ----------
const placesActuels = await calculer('avecBoussole().map((c) => ({ id: c.id, nom: c.nom, couleur: c.couleur }))');
const TAILLES = { tous: 8.4, avant: 14.6 };
function lireDessin(doc) {
  const nombre = (e, a) => +e.getAttribute(a);
  const points = [...doc.querySelectorAll('[data-bp]')].map((a) => { const c = a.querySelector('.bp__point'); return { id: a.dataset.bp, nom: a.dataset.bp, x: nombre(c, 'cx'), y: nombre(c, 'cy'), r: nombre(c, 'r') }; });
  const groupe = (nom) => [...doc.querySelectorAll(`.bp__noms--${nom} [data-bp-nom]`)].map((g) => {
    const t = g.querySelector('text'), l = g.querySelector('line');
    return { id: g.dataset.bpNom, nom: t.textContent, x: nombre(t, 'x'), y: nombre(t, 'y'), ancre: t.getAttribute('text-anchor'), trait: l && { x1: nombre(l, 'x1'), y1: nombre(l, 'y1'), x2: nombre(l, 'x2'), y2: nombre(l, 'y2') } };
  });
  return { points, tous: groupe('tous'), avant: groupe('avant') };
}
const sansDefaut = (d, quoi) => { for (const g of ['tous', 'avant']) assert.deepEqual(defauts(d.points, d[g], TAILLES[g]), [], `${quoi}, noms « ${g} »`); };

test('C3 : accueil, candidats et statistiques : tous les candidats placés ont leur nom pour un grand dessin', async () => {
  const pages = await calculer(`['vueAccueil', 'vueCandidatures', 'vueStatistiques'].map((v) => { eval(v)(); return app.querySelector('.bq__dessin').outerHTML; })`);
  for (const [i, html] of pages.entries()) {
    const doc = dom(html), d = lireDessin(doc);
    assert.deepEqual(d.points.map((p) => p.id).sort(), placesActuels.map((c) => c.id).sort());
    assert.deepEqual(d.tous.map((x) => x.nom).sort(), placesActuels.map((c) => c.nom).sort());
    assert.deepEqual(d.avant, [], 'sans action, personne n’est mis en avant');
    sansDefaut(d, 'vue entière');
    const phrase = doc.querySelector('.bq__sans-noms').textContent.replace(/\s+/g, ' ').trim();
    assert.equal(phrase, `Noms masqués pour tous, faute de place. Touchez un point, ou ${i === 2 ? 'un nom dans' : 'ouvrez'} la liste des ${placesActuels.length} candidats placés.`, 'la liste est déjà ouverte sur la page Statistiques');
  }
});

test('choix 4 : choisir un candidat ne déplace ni un point ni un nom, et le nomme dans le dessin', async () => {
  const [avant, ...apres] = await calculer(`(() => {
    vueAccueil();
    const lire = () => app.querySelector('.bq__dessin').outerHTML;
    return [lire(), ...${JSON.stringify(placesActuels.map((c) => c.id))}.map((id) => { app.querySelector('.bq__liste [data-bq-sel="' + id + '"]').click(); return [id, lire()]; })];
  })()`);
  const base = lireDessin(dom(avant)), trier = (ps) => [...ps].sort((a, b) => a.id.localeCompare(b.id));
  assert.equal(apres.length, placesActuels.length);
  for (const [id, html] of apres) {
    const doc = dom(html), d = lireDessin(doc);
    assert.deepEqual(trier(d.points), trier(base.points), id);
    assert.deepEqual(trier(d.tous), trier(base.tous), id);
    assert.deepEqual(d.avant.map((x) => x.id), [id]);
    assert.ok(doc.querySelector(`[data-bp="${id}"].bp--focus`), `${id} : point sans contour`);
    assert.equal(doc.querySelectorAll('.bp__nom--estompe').length, 0, 'les noms ne s’estompent pas');
    sansDefaut(d, id);
  }
});

test('choix 4 : la loupe nomme tous les candidats qu’elle montre', async () => {
  const vues = await calculer(`(() => {
    vueAccueil();
    return zonesDenses().map((z, i) => {
      app.querySelector('[data-bq-loupe="zone:' + i + '"]').click();
      const r = { zone: z, html: app.querySelector('.bq__dessin').outerHTML, outils: app.querySelector('.bq__outils').textContent };
      app.querySelector('[data-bq-loupe="sortir"]').click();
      return r;
    });
  })()`);
  assert.ok(vues.length > 0);
  for (const { zone, html, outils } of vues) {
    const d = lireDessin(dom(html));
    for (const id of zone) assert.ok(d.points.some((p) => p.id === id));
    assert.deepEqual(d.avant.map((x) => x.id).sort(), d.points.map((p) => p.id).sort(), 'tous les points de la fenêtre');
    assert.deepEqual(d.tous, []);
    assert.match(outils, /Loupe ×\d/);
    sansDefaut(d, `loupe ${zone}`);
  }
});

/** Chaque candidat mis en avant (contour) est nommé dans le dessin, ou la phrase dit que son nom manque. */
function phraseJuste(doc, d, quoi) {
  const absents = [...doc.querySelectorAll('[data-bp].bp--focus')].map((a) => a.dataset.bp).filter((id) => !d.avant.some((x) => x.id === id));
  const phrase = doc.querySelector('.bq__sans-noms');
  if (!absents.length) { assert.equal(phrase, null, `${quoi} : phrase alors que rien ne manque`); return 0; }
  assert.ok(phrase, `${quoi} : ${absents} sans nom, et rien ne le dit`);
  assert.deepEqual(phrase.dataset.sansNom.split(' ').sort(), absents.sort(), quoi);
  for (const id of absents) assert.ok(phrase.textContent.includes(placesActuels.find((c) => c.id === id).nom), `${quoi} : ${id} absent de la phrase`);
  return absents.length;
}

test('choix 6 : une fiche nomme toujours son candidat, même quand le lecteur en choisit un autre', async () => {
  const fiches = await calculer(`${JSON.stringify(placesActuels.map((c) => c.id))}.map((id) => {
    const cfg = { focus: [id], etiquettes: false, loupe: null };
    return [id, dessinBoussole(cfg), ...avecBoussole().filter((c) => c.id !== id).map((c) => dessinBoussole({ ...cfg, sel: c.id }))];
  })`);
  for (const [id, seul, ...choix] of fiches) {
    assert.deepEqual(lireDessin(dom(seul)).avant.map((x) => x.id), [id]);
    sansDefaut(lireDessin(dom(seul)), id);
    assert.equal(dom(seul).querySelector('.bq__sans-noms'), null, 'rien n’est masqué : seul le candidat de la fiche est annoncé');
    const [base] = lireDessin(dom(seul)).avant;
    for (const h of choix) {
      const d = lireDessin(dom(h));
      assert.deepEqual(d.avant.find((x) => x.id === id), base, `${id} : le nom de la fiche a bougé ou disparu`);
      sansDefaut(d, id);
      phraseJuste(dom(h), d, id);
    }
  }
});

test('choix 6 : comparateur : les noms des candidats comparés tous dans le dessin, ou aucun, et toujours listés avec leur couleur', async () => {
  const ids = placesActuels.map((c) => c.id), groupes = [];
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b, j) => { groupes.push([a, b]); if (j % 3 === 0) groupes.push([a, b, ids[(i + 7) % ids.length], ids[(i + j + 9) % ids.length]].filter((x, k, t) => t.indexOf(x) === k)); }));
  const dessins = await calculer(`${JSON.stringify(groupes)}.map((focus) => dessinBoussole({ focus, etiquettes: false, loupe: null }))`);
  let complets = 0;
  dessins.forEach((h, i) => {
    const doc = dom(h), d = lireDessin(doc);
    if (d.avant.length) { complets++; assert.deepEqual(d.avant.map((x) => x.id).sort(), [...groupes[i]].sort()); }
    sansDefaut(d, groupes[i].join());
    const legende = [...doc.querySelectorAll('.bq__legende li')].map((li) => [li.textContent.trim(), li.querySelector('.pastille').getAttribute('style')]).sort();
    assert.deepEqual(legende, groupes[i].map((id) => placesActuels.find((c) => c.id === id)).map((c) => [c.nom, `background:${c.couleur}`]).sort());
  });
  assert.ok(complets > dessins.length * 0.7, `${complets} dessins nommés sur ${dessins.length}`);
});

test('choix 4 et 6 : comparateur : choisir un candidat n’enlève ni ne déplace aucun nom comparé, et la page dit quel nom manque', async () => {
  const ids = placesActuels.map((c) => c.id), groupes = [];
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => groupes.push([a, b])));
  for (let i = 0; i < ids.length; i++) groupes.push([0, 3, 7].map((k) => ids[(i + k) % ids.length]), [0, 1, 2, 3].map((k) => ids[(i + k) % ids.length]));
  const dessins = await calculer(`${JSON.stringify(groupes)}.map((focus) => [null, ...avecBoussole().map((c) => c.id)].map((sel) => [sel, dessinBoussole({ focus, sel, etiquettes: false, loupe: null })]))`);
  const bilan = { choisiNomme: 0, choisiAbsent: 0, pageMasquee: 0 };
  dessins.forEach(([[, seul], ...choix], i) => {
    const groupe = groupes[i], base = lireDessin(dom(seul)), trier = (xs) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
    phraseJuste(dom(seul), base, groupe.join());
    if (!base.avant.length) bilan.pageMasquee++;
    for (const [sel, h] of choix) {
      const doc = dom(h), d = lireDessin(doc), quoi = `${groupe} + ${sel}`;
      assert.deepEqual(trier(d.points), trier(base.points), quoi);
      const page = d.avant.filter((x) => groupe.includes(x.id));
      if (base.avant.length) assert.deepEqual(trier(page), trier(base.avant), `${quoi} : un nom comparé a bougé ou disparu`);
      else assert.ok(d.avant.some((x) => x.id === sel), `${quoi} : la place est libre, le candidat choisi doit être nommé`);
      sansDefaut(d, quoi);
      const absents = phraseJuste(doc, d, quoi);
      if (!groupe.includes(sel)) bilan[d.avant.some((x) => x.id === sel) ? 'choisiNomme' : 'choisiAbsent']++;
      if (base.avant.length) assert.ok(absents <= 1, quoi);
    }
  });
  assert.ok(bilan.choisiAbsent && bilan.pageMasquee && bilan.choisiNomme > 4 * bilan.choisiAbsent, `le test doit couvrir tous les cas : ${JSON.stringify(bilan)}`);
});

test('choix 4 : comparateur, vrai clic dans la liste : les deux noms comparés restent, même quand celui du candidat choisi ne tient pas', async () => {
  // Trouvé en revue avec Mélenchon et Philippe comparés, puis Philippot choisi. Les cas sont cherchés dans les données du moment
  const cas = await calculer(`(() => {
    const ids = avecBoussole().map((c) => c.id), serres = [];
    ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => ids.forEach((sel) => {
      if (sel !== a && sel !== b && dessinBoussole({ focus: [a, b], sel, etiquettes: false, loupe: null }).includes('data-sans-nom')) serres.push([a, b, sel]);
    })));
    return serres.filter((_, i) => i % Math.ceil(serres.length / 16) === 0).map(([a, b, sel]) => {
      vueComparer(a + ',' + b);
      const lire = () => app.querySelector('.bq__dessin').outerHTML, avant = lire();
      app.querySelector('.bq__liste [data-bq-sel="' + sel + '"]').click();
      return { a, b, sel, avant, apres: lire() };
    });
  })()`);
  assert.ok(cas.length >= 8, `${cas.length} cas serrés : le test ne prouve plus rien`);
  for (const { a, b, sel, avant, apres } of cas) {
    const quoi = `${a}, ${b} + ${sel}`, d = lireDessin(dom(apres));
    assert.deepEqual(d.avant, lireDessin(dom(avant)).avant, quoi);
    assert.equal(phraseJuste(dom(apres), d, quoi), 1);
  }
});

// ---------- Le seuil et la mesure dans le navigateur ----------

test('choix 1 : sans @container, aucun nom ; le seuil de 430 px donne des noms de 12 px au moins', () => {
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  const horsContainer = css.replace(/@container[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  assert.match(horsContainer, /\.bp__noms--tous \{ display: none; \}/);
  assert.doesNotMatch(horsContainer, /\.bp__noms--tous \{ display: inline/);
  const seuil = +css.match(/@container \(min-width: (\d+)px\) \{[^@]*\.bp__noms--tous \{ display: inline/)[1];
  const taille = +css.match(/\.bp__noms--tous \.bp__nom \{ font-size: ([\d.]+)px/)[1];
  assert.equal(taille, TAILLES.tous, 'même taille que dans le calcul du placement');
  assert.equal(+css.match(/\.bp__nom \{[^}]*font-size: ([\d.]+)px/)[1], TAILLES.avant);
  assert.ok((taille * seuil) / 300 >= 12, `${(taille * seuil) / 300} px à ${seuil} px`);
});

test('C1, C4 : la mesure du navigateur détecte un nom manquant, une phrase absente, un texte trop petit ou superposé', async () => {
  const html = await calculer("(vueAccueil(), app.querySelector('.bq__dessin').outerHTML)");
  // Comparateur : deux candidats comparés, un troisième choisi : une fois nommé, une fois sans place pour son nom
  const [nomme, absent] = await calculer(`(() => {
    const ids = avecBoussole().map((c) => c.id), vus = {};
    for (const a of ids) for (const b of ids) for (const sel of ids) {
      if (new Set([a, b, sel]).size < 3 || (vus.nomme && vus.absent)) continue;
      const cas = { sel, html: '<div class="bq__dessin">' + dessinBoussole({ focus: [a, b], sel, etiquettes: false, loupe: null }) + '</div>' };
      vus[cas.html.includes('data-sans-nom') ? 'absent' : 'nomme'] ??= cas;
    }
    return [vus.nomme, vus.absent];
  })()`);
  const n = placesActuels.length;
  // Largeurs et styles fournis ici : le DOM simulé ne met rien en page
  const mesurer = ({ visibles = () => true, phrase = false, echelle = 1.5, options = { attendu: 'tous-ou-aucun' }, deplacer = () => null, dessin = html }) => {
    const w = new JSDOM(dessin, { pretendToBeVisual: true }).window, doc = w.document, noms = [...doc.querySelectorAll('.bp__noms--tous .bp__nom, svg:not(:has(.bp__noms--tous)) .bp__nom')];
    const place = new w.Map([...doc.querySelectorAll('svg *')].map((e, i) => [e, { left: 10 + i * 20, top: 10, width: 15, height: 15 }]));
    const svg = doc.querySelector('svg.boussole');
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1e5, bottom: 1e5, width: 300 * echelle, height: 1e5 });
    Object.defineProperty(svg, 'viewBox', { value: { baseVal: { width: 300 } } });
    w.Element.prototype.getBoundingClientRect = function () {
      const rendu = this.matches('.bp__nom') ? visibles(noms.indexOf(this)) : this.matches('.bq__sans-noms') ? phrase : true;
      const r = rendu ? deplacer(this, noms) || place.get(this) || { left: 0, top: 500, width: 9, height: 9 } : { left: 0, top: 0, width: 0, height: 0 };
      return { ...r, right: r.left + r.width, bottom: r.top + r.height };
    };
    globalThis.document = doc;
    globalThis.getComputedStyle = (e) => ({ fontSize: e.matches('.bp__nom') ? '8.4px' : '10px' });
    try { return mesurerNoms(options); } finally { delete globalThis.document; delete globalThis.getComputedStyle; }
  };
  assert.deepEqual(mesurer({}), { visibles: n, places: n, problemes: [] });
  assert.deepEqual(mesurer({ visibles: () => false, phrase: true }), { visibles: 0, places: n, problemes: [] });
  assert.match(mesurer({ visibles: (i) => i > 0, phrase: true }).problemes.join(), new RegExp(`une partie seulement des noms est visible \\(${n - 1} sur ${n}`));
  assert.match(mesurer({ visibles: () => false }).problemes.join(), /rien ne le dit/);
  assert.match(mesurer({ phrase: true }).problemes.join(), /alors que tous les noms sont visibles/);
  assert.match(mesurer({ echelle: 1.2 }).problemes.join(), /en 10\.1 px \(12 px au moins\)/);
  assert.match(mesurer({ echelle: 1 }).problemes.join(), /Libérale → » en 10\.0 px \(11 px au moins\)/);
  assert.match(mesurer({ deplacer: (e, noms) => (e === noms[1] ? noms[0].getBoundingClientRect() : null) }).problemes.join(), /chevauche/);
  assert.match(mesurer({ visibles: () => false, phrase: true, options: { attendu: 'choisi', id: placesActuels[0].id } }).problemes.join(), /choisi mais pas nommé/);
  const page = (cas, reste) => mesurer({ dessin: cas.html, options: { attendu: 'page', id: cas.sel }, ...reste }).problemes;
  assert.deepEqual(page(nomme, {}), []);
  assert.deepEqual(page(absent, { phrase: true }), [], 'le nom manque, et la page le dit');
  assert.match(page(absent, { phrase: false }).join(), new RegExp(`« ${absent.sel} » mis en avant sans nom, et rien ne le dit`));
  assert.match(page(nomme, { visibles: (i) => i !== 0 }).join(), /une partie seulement des candidats comparés/);
  assert.match(page(nomme, { visibles: (i) => i === 2 }).join(), /mis en avant sans nom, et rien ne le dit/, 'le défaut trouvé en revue : seul le candidat choisi reste nommé');
});

test('la Méthodo dit la règle des noms : pour tous, ou pour aucun', async () => {
  const texte = (await calculer("(vueMethodo(), app.querySelector('#grille').textContent)")).replace(/\s+/g, ' ');
  assert.match(texte, /pour tous les candidats placés, ou pour aucun/);
  assert.match(texte, /masqués pour tous, la page le dit/);
});

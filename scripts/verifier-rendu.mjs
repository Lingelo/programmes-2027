#!/usr/bin/env node
// Contrôle automatique du rendu, dans un vrai navigateur (Playwright / Chromium).
// Mesure la position réelle des éléments et signale :
//  - les pages qui ne s'affichent pas (erreur JavaScript, rendu jamais terminé) ;
//  - les débordements horizontaux (page plus large que l'écran) ;
//  - les chevauchements dans la boussole (nom sur un autre nom ou sur un point, nom coupé) ;
//  - les éléments qui sortent de l'écran ou dont le texte est tronqué ;
//  - les pastilles de position qui passent sur deux lignes ;
//  - le tableau des coordonnées qui, une fois ouvert, élargit la page ou garde sa dernière colonne cachée ;
//  - à 375 px, le nombre de candidats en lice hors du premier écran de l'accueil ;
//  - des duels du jour différents entre la page générée et le navigateur ;
//  - « Qui pense quoi » : une source ancienne que la scène animée ne nomme pas, ou une scène qui saute d'une question à l'autre ;
//  - comparateur : des colonnes de candidats de largeurs différentes, ou un contenu hors de sa case ;
//  - boussole : une partie seulement des noms visible, un nom de moins de 12 px, un libellé d'axe de moins de 11 px.
//
// Usage :
//   node scripts/verifier-rendu.mjs            (toutes les fiches, un duel sur six, pages principales, 4 largeurs)
//   node scripts/verifier-rendu.mjs --rapide   (pages principales seulement, 2 largeurs)
// Prérequis : avoir généré le site (node scripts/build-site.mjs). Code de sortie 1 si un problème est trouvé.

import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mesurerColonnes, mesurerInvitation, mesurerNoms } from './lib-rendu.mjs';
import { PREMIER_JOUR } from './lib-retraits.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const rapide = process.argv.includes('--rapide');
const data = JSON.parse(await readFile(join(RACINE, 'data/candidats.json'), 'utf8'));
data.candidats = data.candidats.filter((c) => c.statut !== 'retiré'); // comme js/app.js : pas de page
const BASE = new URL(data.meta.site).pathname; // ex. /programmes-2027/

// Playwright : dépendance du projet si installée, sinon installation globale de la machine
async function chargerPlaywright() {
  try { return await import('playwright'); } catch { /* repli */ }
  const req = createRequire(import.meta.url);
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { return req(p); } catch { /* suivant */ } }
  console.error('Playwright introuvable : npm install --no-save playwright');
  process.exit(2);
}

// Petit serveur statique qui sert le dépôt sous le chemin de base du site (comme GitHub Pages)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };
const serveur = createServer(async (req, res) => {
  const chemin = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!chemin.startsWith(BASE)) { res.writeHead(404).end(); return; }
  // (normalize('') vaut « . » : la racine du site servait 404.html, rattrapé ensuite par le JavaScript)
  let rel = chemin.slice(BASE.length);
  rel = rel ? normalize(rel).replace(/^(\.\.[/\\])+/, '') : '';
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  try {
    const contenu = await readFile(join(RACINE, rel));
    res.writeHead(200, { 'Content-Type': TYPES[extname(rel)] || 'application/octet-stream' }).end(contenu);
  } catch {
    const p404 = await readFile(join(RACINE, '404.html')).catch(() => '');
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(p404);
  }
});
await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
const ORIGINE = `http://127.0.0.1:${serveur.address().port}${BASE}`;

const principales = ['', 'candidats/', 'themes/', 'theme/travail/', 'theme/ecologie/', 'theme/europe/', 'signatures/', 'statistiques/', 'methodo/', 'mentions-legales/', 'comparer/', 'comparer/?c=zemmour,polony,becht,mikolajczak', 'comparer/?c=arthaud,kazib,melenchon,labib'];
let pages = principales;
if (!rapide) {
  const duels = (await readdir(join(RACINE, 'comparer')).catch(() => [])).filter((d) => d.includes('-vs-')).filter((_, i) => i % 6 === 0);
  pages = [...principales, ...data.candidats.map((c) => `candidat/${c.id}/`), ...duels.map((d) => `comparer/${d}/`)];
}
const largeurs = rapide ? [390, 1280] : [360, 390, 768, 1280];

// ---------- Accueil : moment de défilement (frise jusqu'au 1er tour, candidats par bord) ----------
// La home s'ouvre sur la liste des candidats : le moment au-dessus doit rester court et la liste atteignable d'emblée.
// Longueur du moment = du haut de la frise au bas des blocs, en hauteurs d'écran (900 px). On ne mesure pas la distance
// jusqu'à la liste : la liste officielle et la veille, affichées seulement quand elles existent, s'intercalent avant.
// Mesuré le 13/12/2026 (v3, hauteur 900) : voir la PR. Au-delà du seuil « alerte » : avertissement, sans échec (le
// robot quotidien ne doit pas bloquer la publication pour quelques pixels, par exemple après l'arrivée d'un
// candidat) ; échec seulement au-delà du seuil « echec », signe d'une vraie régression de mise en page.
const MAX_ECRANS_MOMENT = { ordinateur: { alerte: 1.25, echec: 1.6 }, telephone: { alerte: 1.7, echec: 1.7 } };
const ALERTE = 'ALERTE : ';
const avertissements = [];
// Pied de page sur téléphone (≤ 480 px), panier du comparateur masqué : avertissement au-delà (mesuré : 423 px à 390 px,
// 16/12/2026, contre 898 px avant le pied compact ; marge pour 360 px et l'arrivée de candidats)
const MAX_PIED_TELEPHONE = 520;

// Exécutée dans la page : la frise est entièrement dessinée, les pastilles rassemblées et les compteurs à leur valeur.
function etatFinalAccueil() {
  const out = [];
  const matrice = (el) => {
    const t = getComputedStyle(el).transform;
    const m = t.match(/matrix\(([^)]+)\)/);
    return m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];
  };
  const echelle = (el) => { const [a, , , d] = matrice(el); return Math.min(a, d); };
  const troncons = [...document.querySelectorAll('.frise__troncon')];
  if (!document.querySelector('.frise')) out.push(`frise absente (« ${document.title} »)`);
  const partiels = troncons.filter((t) => echelle(t) < 0.99).length;
  if (partiels) out.push(`frise : ${partiels} tronçon(s) non dessiné(s)`);
  const cachees = [...document.querySelectorAll('.bloc__pastilles .pastille')].filter((p) => { const [a, , , d, e, f] = matrice(p); return Math.min(a, d) < 0.99 || Math.abs(e) > 0.5 || Math.abs(f) > 0.5; }).length;
  if (cachees) out.push(`blocs : ${cachees} pastille(s) pas en place`);
  // Compteurs : animation terminée (la surimpression disparaît) ou jamais lancée (pas d'animation)
  const enCours = [...document.querySelectorAll('.anime .compte:not(.compte--fini)')].map((c) => c.textContent.trim());
  if (enCours.length) out.push(`compteurs pas à leur valeur finale : ${enCours.join(', ')}`);
  return out;
}

// Exécutée dans la page : contraste du texte du moment dans le pire cas. Les cartes du moment peuvent être des voiles
// translucides au-dessus du fond WebGL : chaque texte est composé sur ses fonds (jusqu'au premier fond opaque) posés
// sur chacune des couleurs extrêmes du fond (data-extremes, publiées par js/fond.js ; sinon celles du repli CSS).
// Seuils WCAG : 4,5:1, ou 3:1 pour le gros texte (24 px, ou 18,66 px en gras).
function contrasteAccueil() {
  const out = [];
  const moment = document.querySelector('.moment');
  if (!moment) return out;
  const fond = moment.querySelector('.moment__fond');
  const hex = (h) => { const n = parseInt(h.trim().replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255, 1]; };
  const couleur = (s) => {
    let m = s.match(/^rgba?\(([^)]+)\)/);
    if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
    m = s.match(/^color\(srgb ([^)]+)\)/);
    if (m) { const v = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; }
    return null;
  };
  const sur = (haut, bas) => [0, 1, 2].map((i) => haut[i] * haut[3] + bas[i] * (1 - haut[3])).concat(1);
  const lum = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const rapport = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const css = getComputedStyle(document.documentElement);
  let extremes = null;
  try { extremes = JSON.parse(fond?.dataset.extremes || 'null'); } catch { extremes = null; }
  // Repli CSS : jaune de la page, halos crème, trame de points (noir à 13 %)
  if (!extremes) { const j = hex(css.getPropertyValue('--jaune')); extremes = [css.getPropertyValue('--creme'), css.getPropertyValue('--jaune')].map(hex).concat([[j[0] * 0.87, j[1] * 0.87, j[2] * 0.87, 1]]); }
  else extremes = extremes.map(hex);
  const vus = new Set();
  for (const el of moment.querySelectorAll('*')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const st = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || st.visibility !== 'visible' || st.display === 'none') continue;
    let texte = couleur(st.color);
    if (texte && texte[3] === 0) { const apres = getComputedStyle(el, '::after'); texte = apres.content !== 'none' ? couleur(apres.color) : null; }
    if (!texte || texte[3] === 0) continue;
    const couches = [];
    let opaque = null;
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const bg = couleur(getComputedStyle(a).backgroundColor);
      if (bg && bg[3] > 0) { if (bg[3] >= 1) { opaque = bg; break; } couches.push(bg); }
      if (a === moment) break;
    }
    const pire = Math.min(...(opaque ? [opaque] : extremes).map((base) => {
      const f = couches.reduceRight((acc, c) => sur(c, acc), base);
      return rapport(sur(texte, f), f);
    }));
    const gros = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && +st.fontWeight >= 700);
    const min = gros ? 3 : 4.5;
    const cle = `${el.className}|${el.textContent.trim().slice(0, 20)}`;
    if (pire < min && !vus.has(cle)) { vus.add(cle); out.push(`contraste ${pire.toFixed(2)}:1 < ${min}:1 : « ${el.textContent.trim().slice(0, 30)} » (${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''})`); }
  }
  return out;
}

// Attendre la fin des animations et transitions finies (pas celles qui tournent sans fin, comme le bandeau défilant)
const attendreAnimations = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 6000 }).catch(() => {});

async function controlerAccueil(page, w) {
  // js/fond.js est importé à la demande : sur une machine lente, son état peut arriver après le rendu
  await page.waitForFunction(() => !document.querySelector('.moment__fond') || document.querySelector('.moment__fond').dataset.fond, null, { timeout: 5000 }).catch(() => {});
  const out = await page.evaluate(({ max, w, tour1, alerte_ }) => {
    const res = [];
    const inter = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    // 1. Lien « Aller aux candidats » visible dès l'arrivée, liste présente, moment court
    const aller = document.querySelector('a.hero__aller[href="#candidats"]');
    if (!aller) res.push('lien « Aller aux candidats » absent');
    else if (aller.getBoundingClientRect().bottom > innerHeight) res.push('lien « Aller aux candidats » hors du premier écran');
    if (!document.getElementById('candidats')) res.push('liste des candidats (#candidats) absente');
    const debut = document.querySelector('.moment'), fin = document.querySelector('.blocs');
    if (debut && fin) {
      const ecrans = (fin.getBoundingClientRect().bottom - debut.getBoundingClientRect().top) / innerHeight;
      const { alerte, echec } = w >= 720 ? max.ordinateur : max.telephone;
      if (ecrans > echec) res.push(`moment de défilement long de ${ecrans.toFixed(2)} écrans (max ${echec})`);
      else if (ecrans > alerte) res.push(`${alerte_}moment de défilement long de ${ecrans.toFixed(2)} écrans (au-delà de ${alerte}, échec au-delà de ${echec})`);
    }
    // 2. Frise : étiquettes sans chevauchement, dans le panneau ; J-N identique à celui de l'en-tête
    const frise = document.querySelector('.frise');
    if (frise) {
      const cadre = frise.getBoundingClientRect();
      const textes = [...frise.querySelectorAll('.frise__texte')].map((t) => ({ t: t.textContent.trim().replace(/\s+/g, ' '), r: t.getBoundingClientRect() }));
      for (let i = 0; i < textes.length; i++) for (let j = i + 1; j < textes.length; j++)
        if (inter(textes[i].r, textes[j].r)) res.push(`frise : « ${textes[i].t} » chevauche « ${textes[j].t} »`);
      textes.forEach(({ t, r }) => { if (r.left < cadre.left || r.right > cadre.right) res.push(`frise : « ${t} » sort du panneau`); });
      // (seulement quand les deux visent le 1er tour : entre les deux tours, la frise compte vers le 2nd)
      const jFrise = frise.querySelector('.panneau__gros')?.textContent.match(/J-(\d+)/)?.[1];
      const jEntete = document.querySelector('#countdown b')?.textContent.match(/\d+/)?.[0];
      if (frise.dataset.cible === tour1 && jFrise && jEntete && jFrise !== jEntete) res.push(`frise J-${jFrise} ≠ en-tête ${jEntete} jours`);
    }
    // 2 bis. Fond du moment : état connu, résolution plafonnée (1,5 pixel de tampon par px CSS au plus).
    // (Contraste du texte sur les voiles : contrasteAccueil, à part.)
    const moment = document.querySelector('.moment');
    if (moment) {
      const fond = moment.querySelector('.moment__fond');
      if (!fond) res.push('fond du moment absent');
      else {
        if (!['actif', 'pause', 'repli'].includes(fond.dataset.fond)) res.push(`fond : état inattendu « ${fond.dataset.fond} »`);
        const c = fond.querySelector('canvas');
        if (c && c.width / Math.max(1, c.getBoundingClientRect().width) > 1.51) res.push(`fond : densité ${(c.width / c.getBoundingClientRect().width).toFixed(2)} > 1,5`);
      }
    }
    // 3. Blocs : chaque candidat de la liste compté une fois (hors liste officielle, qui restreint les blocs)
    const blocs = document.querySelector('.blocs');
    if (blocs && !/officiels/.test(blocs.querySelector('h2')?.textContent || '')) {
      const somme = [...blocs.querySelectorAll('.bloc__nb b')].reduce((n, b) => n + +b.textContent, 0);
      const noms = blocs.querySelectorAll('.bloc__cands li').length;
      const cartes = document.querySelectorAll('#grille .cand').length;
      if (somme !== noms || somme !== cartes) res.push(`blocs : ${somme} comptés, ${noms} noms, ${cartes} cartes dans la liste`);
    }
    return res;
  }, { max: MAX_ECRANS_MOMENT, w, tour1: data.meta.election.tour1, alerte_: ALERTE });
  // 3 bis. Contraste du texte du moment, dans le pire cas, à l'arrivée puis au milieu du moment
  out.push(...await page.evaluate(contrasteAccueil));
  // 4. Après défilement jusqu'à la liste, la frise est entièrement dessinée et les blocs en place. Pendant le
  // défilement (et à l'arrivée) : aucun compteur pas encore lancé (qui afficherait 0) n'est visible à l'écran.
  const zeros = await page.evaluate(async () => {
    const vus = new Set();
    const relever = () => document.querySelectorAll('.anime .compte:not(.compte--parti)').forEach((c) => { const r = c.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) vus.add(`${c.textContent.trim()} (défilement ${Math.round(scrollY)} px)`); });
    // Relevé après la fin d'une image (setTimeout après requestAnimationFrame) : on lit l'état tel qu'il est peint,
    // pas un état intermédiaire de l'image en cours. Défilement instantané (sans le défilement doux du site).
    const image = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    await image(); await image();
    relever();
    const cible = document.getElementById('candidats').getBoundingClientRect().top + scrollY;
    // Pas de 50 px : la zone où un compteur mal déclenché serait visible ne fait que quelques dizaines de pixels
    for (let y = 0; y <= cible + 50; y += 50) { scrollTo({ top: Math.min(y, cible), behavior: 'instant' }); await image(); await image(); relever(); }
    return [...vus];
  });
  if (zeros.length) out.push(`compteurs visibles à 0 avant leur animation : ${zeros.join(', ')}`);
  await page.waitForTimeout(300); // dernier pas de défilement : laisser partir les transitions
  await attendreAnimations(page);
  out.push(...(await page.evaluate(etatFinalAccueil)).map((x) => `après défilement : ${x}`));
  out.push(...(await page.evaluate(contrasteAccueil)).map((x) => `après défilement : ${x}`));
  // 5. Le fond s'arrête quand la zone n'est plus visible (bas de page)
  // (attente d'un état, 5 s au plus : en rendu logiciel lent, l'observateur peut être livré tard)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const arrete = await page.waitForFunction(() => document.querySelector('.moment__fond')?.dataset.fond !== 'actif', null, { timeout: 5000 }).then(() => true, () => false);
  if (!arrete) out.push('fond : toujours actif hors écran');
  await page.evaluate(() => scrollTo(0, 0));
  return out;
}

// ---------- Page thème : « Qui pense quoi » ----------
// Scène animée (mouvement permis) : à chaque question, tous les visages sont posés, aucun ne recouvre un autre ni ne
// sort du plateau, chaque groupe est dans sa colonne. Axe statique (sans animation, sans JavaScript) : aucun visage
// sur un autre. Longueurs (scène plus haute que l'écran, page très longue) : avertissements seulement.
const MAX_ECRANS_THEME = 9; // hauteur de page, en écrans, au-delà de laquelle on avertit (mesuré : 7,4 au plus, déc. 2026)
function etatQpq(annee) {
  const out = [];
  const inter = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const piste = document.querySelector('.qpq__piste');
  const plateau = piste?.querySelector('.qpq__plateau');
  if (!piste || !plateau) return ['scène absente'];
  const cadre = plateau.getBoundingClientRect();
  // Visages sans position sourcée : effacés (ils sont dans le compteur repliable), donc hors des contrôles de place
  const tous = [...plateau.querySelectorAll('.qpq__v')].map((b) => ({ id: b.dataset.id, b, r: b.getBoundingClientRect(), sans: b.classList.contains('qpq__v--sans') }));
  tous.filter((f) => f.sans && (getComputedStyle(f.b).visibility !== 'hidden' || !f.b.inert)).forEach((f) => out.push(`ALERTE : visage « ${f.id} » sans position sourcée encore visible ou atteignable au clavier`));
  const faces = tous.filter((f) => !f.sans);
  const nbSans = tous.length - faces.length;
  const compteur = piste.querySelector('.qpq__sans');
  if (nbSans && (!compteur || compteur.hidden || !compteur.querySelector('summary').textContent.startsWith(`${nbSans} candidat`))) out.push(`ALERTE : compteur « sans position sourcée » absent ou faux (${nbSans} attendus)`);
  // Lisibilité (design : avertissements) : en-têtes de 12 px au moins, sans débordement ; visages de 32 px au moins.
  // Mêmes en-têtes et même taille de visage pour toutes les questions d'un thème : contrôlés à la première seulement.
  if (piste.dataset.etape === '0') piste.querySelectorAll('.qpq__entete').forEach((e) => {
    const vis = [...e.children].find((x) => x.getClientRects().length) || e;
    if (parseFloat(getComputedStyle(vis).fontSize) < 12) out.push(`ALERTE : en-tête « ${vis.textContent} » en ${getComputedStyle(vis).fontSize}`);
    if (e.scrollWidth > e.clientWidth + 1) out.push(`ALERTE : en-tête « ${vis.textContent} » plus large que sa colonne`);
  });
  if (piste.dataset.etape === '0' && faces.length && faces[0].r.width < 31.5) out.push(`ALERTE : visages de ${Math.round(faces[0].r.width)} px (32 px au moins)`);
  for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length; j++)
    if (inter(faces[i].r, faces[j].r)) out.push(`visages « ${faces[i].id} » et « ${faces[j].id} » superposés`);
  faces.forEach((f) => { if (f.r.left < cadre.left - 1 || f.r.right > cadre.right + 1 || f.r.top < cadre.top - 1 || f.r.bottom > cadre.bottom + 1) out.push(`visage « ${f.id} » hors du plateau`); });
  // Chaque visage placé est dans la colonne de son niveau (ordre : soutien net → opposition nette)
  const colonnes = [...plateau.querySelectorAll('.qpq__colonne')].map((c) => c.getBoundingClientRect());
  const niveaux = ['Soutien net', 'Plutôt favorable', 'Nuancé', 'Plutôt opposé', 'Opposition nette'];
  faces.forEach((f) => {
    const lib = plateau.querySelector(`[data-id="${f.id}"]`).getAttribute('aria-label').split(' : ').pop();
    const col = colonnes[niveaux.indexOf(lib)];
    const cx = (f.r.left + f.r.right) / 2;
    if (!col || cx < col.left || cx > col.right) out.push(`visage « ${f.id} » (${lib}) hors de sa colonne`);
  });
  // Sources anciennes : la ligne sous les visages nomme les mêmes que l'axe statique (masqué, mais présent dans la page)
  const ligne = piste.querySelector('.qpq__anciennes');
  const lue = ligne?.textContent.replace(/\s+/g, ' ') || '';
  if (!ligne?.getBoundingClientRect().height || !lue) out.push('ligne des sources anciennes absente ou invisible');
  else for (const x of document.querySelectorAll('.qpq__etapes > .qpq__etape')[+piste.dataset.etape].querySelectorAll('.qpq__niveaux .qpq__item')) {
    const nom = x.querySelector('.qpq__nom').textContent, a = x.querySelector('.annee').textContent;
    if (Number(a) < annee && !lue.includes(`${nom} ${a}`)) out.push(`source ancienne non nommée : « ${nom} ${a} »`);
  }
  // Sur un petit écran, la scène peut dépasser : la ligne passe après le panneau (nom, position, source), sans le pousser
  if (ligne && ligne.getBoundingClientRect().top < piste.querySelector('.qpq__info').getBoundingClientRect().bottom - 1) out.push('la ligne des sources anciennes pousse le panneau d\'information vers le bas');
  const scene = piste.querySelector('.qpq__scene').getBoundingClientRect();
  if (scene.height > innerHeight + 1) out.push(`ALERTE : scène plus haute que l'écran (${Math.round(scene.height)} px)`);
  return out;
}
function axeStatique() {
  const out = [];
  if (document.querySelector('.qpq__piste')) out.push('scène animée présente sans animation');
  const etapes = [...document.querySelectorAll('.qpq__etape')];
  if (!etapes.length) out.push('axe statique absent');
  etapes.forEach((e, k) => {
    if (!e.getBoundingClientRect().height) out.push(`question ${k + 1} masquée`);
    const items = [...e.querySelectorAll('.qpq__item')].map((x) => x.getBoundingClientRect());
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const [a, b] = [items[i], items[j]];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) { out.push(`question ${k + 1} : deux visages superposés`); return; }
    }
  });
  return out;
}
async function controlerTheme(page) {
  const out = [];
  const ecrans = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
  if (ecrans > MAX_ECRANS_THEME) out.push(`${ALERTE}page thème longue de ${ecrans.toFixed(1)} écrans (au-delà de ${MAX_ECRANS_THEME})`);
  const n = await page.evaluate(() => +(document.querySelector('.qpq__piste')?.dataset.n || 0));
  if (!n) return out;
  const hauteurs = new Set(); // de la ligne des sources anciennes : réservée, donc la même à chaque question
  for (let i = 0; i < n; i++) {
    // Défilement jusqu'au milieu de l'étape i, puis attente de la fin du glissement
    await page.evaluate((k) => {
      const piste = document.querySelector('.qpq__piste');
      const haut = parseFloat(getComputedStyle(piste.querySelector('.qpq__scene')).top) || 0;
      const pas = (piste.offsetHeight - piste.querySelector('.qpq__scene').offsetHeight) / Math.max(1, +piste.dataset.n - 1);
      scrollTo({ top: Math.round(scrollY + piste.getBoundingClientRect().top - haut + k * pas), behavior: 'instant' });
    }, i);
    await page.waitForTimeout(120);
    await attendreAnimations(page);
    const etape = await page.evaluate(() => +document.querySelector('.qpq__piste').dataset.etape);
    if (etape !== i) out.push(`qui pense quoi : étape ${etape + 1} affichée au lieu de ${i + 1}`);
    out.push(...(await page.evaluate(etatQpq, +PREMIER_JOUR.slice(0, 4))).map((x) => (x.startsWith(ALERTE) ? x.replace(ALERTE, `${ALERTE}qui pense quoi, question ${i + 1} : `) : `qui pense quoi, question ${i + 1} : ${x}`)));
    hauteurs.add(await page.evaluate(() => document.querySelector('.qpq__anciennes')?.offsetHeight));
  }
  if (hauteurs.size > 1) out.push(`qui pense quoi : la ligne des sources anciennes change de hauteur (${[...hauteurs].join(', ')} px)`);
  await page.evaluate(() => scrollTo(0, 0));
  return out;
}

const { chromium } = await chargerPlaywright();
const navigateur = await chromium.launch();
const problemes = [];
for (const w of largeurs) {
  const page = await navigateur.newPage({ viewport: { width: w, height: 900 } });
  await page.addInitScript(() => { try { localStorage.clear(); } catch { /* ignore */ } });
  let erreursJs = [];
  page.on('pageerror', (e) => erreursJs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erreursJs.push(m.text()); });
  for (const u of pages) {
    erreursJs = [];
    await page.goto(ORIGINE + u, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.documentElement.dataset.rendu, null, { timeout: 5000 }).catch(() => erreursJs.push('rendu jamais terminé'));
    // Mesurer avec les vraies polices (sinon une police de repli plus étroite masque des chevauchements)
    await page.evaluate(() => document.fonts.ready);
    const trouves = await page.evaluate(() => {
      const out = [];
      const inter = (a, b, marge = 0.5) => a.left < b.right - marge && b.left < a.right - marge && a.top < b.bottom - marge && b.top < a.bottom - marge;
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page plus large que l'écran (${document.documentElement.scrollWidth}px)`);
      // Menu : aucune rubrique ne doit être cachée hors de l'écran ou dans un défilement horizontal
      const nav = document.querySelector('.topnav');
      if (nav) {
        const bord = nav.getBoundingClientRect().right;
        const cachees = [...nav.querySelectorAll('a')].filter((a) => a.getBoundingClientRect().right > Math.min(bord, innerWidth) + 1).map((a) => a.textContent.trim());
        if (nav.scrollWidth > nav.clientWidth + 1 || cachees.length) out.push(`menu : rubrique(s) cachée(s) : ${cachees.join(', ') || '(défilement)'}`);
      }
      document.querySelectorAll('svg.boussole').forEach((svg, k) => {
        const textes = [...svg.querySelectorAll('text')].map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() }))
          .filter(({ r }) => r.width); // noms masqués par le CSS : comptés à part (mesurerNoms)
        const points = [...svg.querySelectorAll('.bp__point')].map((c) => c.getBoundingClientRect());
        for (let i = 0; i < textes.length; i++) for (let j = i + 1; j < textes.length; j++)
          if (inter(textes[i].r, textes[j].r)) out.push(`boussole ${k} : « ${textes[i].t} » chevauche « ${textes[j].t} »`);
        textes.forEach(({ t, r }) => points.forEach((pt) => { if (inter(r, pt, 1)) out.push(`boussole ${k} : « ${t} » sur un point`); }));
        // Points superposés : deux points dessinés ne doivent jamais se recouvrir (ils sont écartés, avec un trait de rappel)
        const disques = [...svg.querySelectorAll('.bp__point')].map((c) => ({ id: c.closest('[data-bp]')?.dataset.bp, x: +c.getAttribute('cx'), y: +c.getAttribute('cy'), r: +c.getAttribute('r') }));
        for (let i = 0; i < disques.length; i++) for (let j = i + 1; j < disques.length; j++) {
          const a = disques[i], b = disques[j];
          if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) out.push(`boussole ${k} : les points « ${a.id} » et « ${b.id} » se recouvrent`);
        }
        const vb = svg.getBoundingClientRect();
        textes.forEach(({ t, r }) => { if (r.left < vb.left - 1 || r.right > vb.right + 1) out.push(`boussole ${k} : « ${t} » coupé au bord`); });
      });
      const defile = (el) => { for (let e = el.parentElement; e; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowX)) return true; return false; };
      document.querySelectorAll('.niveau, .tag, .parti, .btn, .pill, .cand, .carte, .proche, .duel, .etape, h1, h2').forEach((el) => {
        if (defile(el)) return;
        const r = el.getBoundingClientRect(); if (!r.width) return;
        if (r.right > innerWidth + 1 || r.left < -1) out.push(`${el.className || el.tagName} dépasse l'écran : « ${el.textContent.trim().slice(0, 40)} »`);
        if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') out.push(`${el.className} texte tronqué : « ${el.textContent.trim().slice(0, 40)} »`);
      });
      document.querySelectorAll('.niveau').forEach((el) => { if (el.getBoundingClientRect().height > 26) out.push(`pastille sur 2 lignes : « ${el.textContent} »`); });
      return out;
    });
    if (u === '') trouves.push(...await controlerAccueil(page, w));
    if (u.startsWith('theme/')) trouves.push(...await controlerTheme(page));
    if (w <= 480) {
      const hPied = await page.evaluate(() => (document.getElementById('tray')?.hidden === false ? 0 : document.querySelector('.footer')?.getBoundingClientRect().height || 0));
      if (hPied > MAX_PIED_TELEPHONE) trouves.push(`${ALERTE}pied de page haut de ${Math.round(hPied)} px (au-delà de ${MAX_PIED_TELEPHONE})`);
    }
    for (const x of [...new Set([...erreursJs.map((e) => `erreur JS : ${e}`), ...trouves])]) {
      const ligne = `${String(w).padEnd(5)} /${u.padEnd(44)} ${x.replace(ALERTE, '')}`;
      (x.startsWith(ALERTE) ? avertissements : problemes).push(ligne);
    }
  }
  await page.close();
}

// Tableau des coordonnées ouvert : page Statistiques et deux fiches avec boussole, y compris en mode --rapide.
// body masque les débordements : on mesure donc les bords des blocs, du cadre du tableau jusqu'à la page.
const LARGEURS_TABLEAU = [320, 375, 768, 1280];
function etatTableau() {
  const out = [];
  const details = document.querySelector('.bq__table');
  const cadre = details?.querySelector('.matrice-wrap');
  if (!cadre) return ['tableau des coordonnées introuvable'];
  details.open = true;
  const nom = (e) => (e.classList[0] ? `.${e.classList[0]}` : e.tagName.toLowerCase());
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`tableau ouvert : page plus large que l'écran (${document.documentElement.scrollWidth} px)`);
  for (let e = cadre; e && e !== document.body; e = e.parentElement) {
    const r = e.getBoundingClientRect();
    if (r.right > innerWidth + 1 || r.left < -1) out.push(`tableau ouvert : ${nom(e)} dépasse l'écran (de ${Math.round(r.left)} à ${Math.round(r.right)} px)`);
  }
  // Fiche sur ordinateur : la boussole est dans une colonne, le tableau ne doit pas recouvrir la colonne voisine
  const voisin = details.closest('.boussole-bloc')?.lastElementChild;
  const rc = cadre.getBoundingClientRect(), rv = voisin?.getBoundingClientRect();
  if (rv && !voisin.contains(cadre) && rc.right > rv.left + 1 && rc.left < rv.right - 1 && rc.bottom > rv.top + 1 && rc.top < rv.bottom - 1) out.push('tableau ouvert : recouvre la colonne voisine');
  // Dernière colonne lisible une fois le cadre défilé, et hors de la colonne collante des noms
  cadre.scrollLeft = cadre.scrollWidth;
  for (const tr of cadre.querySelectorAll('thead tr, tbody tr:first-child')) {
    const der = tr.lastElementChild.getBoundingClientRect(), noms = tr.firstElementChild.getBoundingClientRect();
    if (der.right > Math.min(rc.right, innerWidth) + 1) out.push('tableau ouvert : dernière colonne inaccessible');
    if (der.left < noms.right - 1) out.push('tableau ouvert : dernière colonne recouverte par la colonne des noms');
  }
  return out;
}
const fichesTableau = [];
for (const c of data.candidats) {
  if (fichesTableau.length === 2) break;
  const html = await readFile(join(RACINE, `candidat/${c.id}/index.html`), 'utf8').catch(() => '');
  if (html.includes('class="bq__table"')) fichesTableau.push(`candidat/${c.id}/`);
}
if (fichesTableau.length < 2) problemes.push('tableau des coordonnées : moins de deux fiches avec boussole, contrôle incomplet');
for (const w of LARGEURS_TABLEAU) {
  const page = await navigateur.newPage({ viewport: { width: w, height: 900 } });
  for (const u of ['statistiques/', ...fichesTableau]) {
    const etiquette = `${String(w).padEnd(5)} /${u} :`;
    await page.goto(ORIGINE + u, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.documentElement.dataset.rendu, null, { timeout: 5000 }).catch(() => problemes.push(`${etiquette} rendu jamais terminé`));
    await page.evaluate(() => document.fonts.ready);
    for (const x of new Set(await page.evaluate(etatTableau))) problemes.push(`${etiquette} ${x}`);
  }
  await page.close();
}

// Boussole : tous les noms ou aucun, aussi en mode --rapide. Sans action du lecteur, avec et sans JavaScript ; puis chaque
// candidat choisi et chaque loupe ouverte, au plus petit et au plus grand écran ; enfin deux fiches et deux comparateurs, où
// choisir un candidat ne doit retirer aucun nom déjà écrit.
const LARGEURS_NOMS = [320, 375, 768, 1280];
const fichesNoms = fichesTableau.map((f) => f.split('/')[1]);
// Cas trouvé en revue : choisir Philippot effaçait les deux noms. Écarté si l'un des deux n'est plus candidat
const pairesNoms = [fichesNoms, ['melenchon', 'philippe']].filter((p) => p.every((id) => data.candidats.some((c) => c.id === id)));
for (const w of LARGEURS_NOMS) {
  for (const js of [true, false]) {
    const ctx = await navigateur.newContext({ viewport: { width: w, height: 900 }, javaScriptEnabled: js });
    const page = await ctx.newPage();
    const ouvrir = async (u) => {
      await page.goto(ORIGINE + u, { waitUntil: js ? 'networkidle' : 'load' });
      if (js) await page.waitForFunction(() => document.documentElement.dataset.rendu, null, { timeout: 5000 }).catch(() => problemes.push(`${w} /${u} rendu jamais terminé`));
      await page.evaluate(() => document.fonts.ready);
    };
    const cliquer = (selecteur) => page.evaluate((s) => document.querySelector(s).click(), selecteur);
    const noter = (u, quoi, r) => { for (const x of new Set(r.problemes)) problemes.push(`${String(w).padEnd(5)} /${u} boussole${js ? '' : ' sans JavaScript'}${quoi} : ${x}`); };
    for (const u of ['', 'candidats/', 'statistiques/']) {
      await ouvrir(u);
      const r = await page.evaluate(mesurerNoms, { attendu: 'tous-ou-aucun' });
      noter(u, '', r);
      if (w >= 768 && !r.visibles) avertissements.push(`${String(w).padEnd(5)} /${u} boussole : plus aucun nom sur grand écran (${r.places} candidats placés, dessin trop dense ?)`);
      if (u || !js || ![320, 1280].includes(w)) continue;
      for (const id of await page.evaluate(() => [...document.querySelectorAll('.bq__liste [data-bq-sel]')].map((b) => b.dataset.bqSel))) {
        await cliquer(`.bq__liste [data-bq-sel="${id}"]`);
        noter(u, `, « ${id} » choisi`, await page.evaluate(mesurerNoms, { attendu: 'choisi', id }));
        await cliquer(`.bq__liste [data-bq-sel="${id}"]`); // second clic : désélection
      }
      for (const z of await page.evaluate(() => [...document.querySelectorAll('.bq__zones [data-bq-loupe]')].map((b) => b.dataset.bqLoupe))) {
        await cliquer(`[data-bq-loupe="${z}"]`);
        noter(u, `, loupe ${z}`, await page.evaluate(mesurerNoms, { attendu: 'tous-ou-aucun' }));
        await cliquer('[data-bq-loupe="sortir"]');
      }
    }
    if (js) for (const u of [...fichesTableau, ...pairesNoms.map((p) => `comparer/?c=${p.join(',')}`)]) {
      await ouvrir(u);
      const seul = await page.evaluate(mesurerNoms, { attendu: 'page' });
      noter(u, '', seul);
      if (!seul.visibles) avertissements.push(`${String(w).padEnd(5)} /${u} boussole : les candidats de la page ne sont pas nommés dans le dessin, faute de place (la page le dit)`);
      if (![320, 1280].includes(w)) continue;
      const autres = await page.evaluate(() => [...document.querySelectorAll('.bq__liste [data-bq-sel]')].map((b) => b.dataset.bqSel).filter((id) => !document.querySelector(`[data-bp="${id}"].bp--focus`)));
      for (const id of autres) {
        await cliquer(`.bq__liste [data-bq-sel="${id}"]`);
        const r = await page.evaluate(mesurerNoms, { attendu: 'page', id });
        if (r.visibles < seul.visibles) r.problemes.push(`${seul.visibles} noms avant le choix, ${r.visibles} après`);
        noter(u, `, « ${id} » choisi`, r);
        await cliquer(`.bq__liste [data-bq-sel="${id}"]`);
      }
    }
    await ctx.close();
  }
}

// Comparateur : colonnes égales à 2, 3 et 4 candidats, aussi en mode --rapide. Contenus inégaux exprès : les noms les plus
// longs parmi les candidats couverts par France-Vote, et des candidats sans aucune position.
// 600, 700 et 900 px : là où le tableau défile ou non selon le nombre de candidats.
const LARGEURS_COMPARATEUR = [320, 375, 600, 700, 768, 900, 1280];
{
  const couvertsFV = JSON.parse(await readFile(join(RACINE, 'data/francevote.json'), 'utf8')).candidats;
  const longs = data.candidats.filter((c) => couvertsFV[c.id]).sort((a, b) => b.nom.length - a.nom.length);
  const vides = data.candidats.filter((c) => !couvertsFV[c.id]).sort((a, b) => b.nom.length - a.nom.length);
  const choix = [longs[0], vides[0], longs[1], vides[1]].filter(Boolean).map((c) => c.id);
  if (choix.length < 4) problemes.push('comparateur : moins de quatre candidats à comparer, contrôle incomplet');
  for (const w of LARGEURS_COMPARATEUR) {
    const page = await navigateur.newPage({ viewport: { width: w, height: 900 } });
    for (const n of [2, 3, 4]) {
      const u = `comparer/?c=${choix.slice(0, n).join(',')}`;
      const etiquette = `${String(w).padEnd(5)} /${u} :`;
      await page.goto(ORIGINE + u, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => document.documentElement.dataset.rendu, null, { timeout: 5000 }).catch(() => problemes.push(`${etiquette} rendu jamais terminé`));
      await page.evaluate(() => document.fonts.ready);
      for (const x of new Set(await page.evaluate(mesurerColonnes, n))) problemes.push(`${etiquette} ${x}`);
      for (const x of new Set(await page.evaluate(mesurerInvitation))) problemes.push(`${etiquette} ${x}`);
    }
    await page.close();
  }
}

// Accueil sans animation (prefers-reduced-motion) et sans JavaScript : la frise doit être entièrement dessinée
// et les blocs en place dès l'arrivée, sans défiler. Sans WebGL (ou reduced-motion) : fond CSS statique, sans erreur.
const sansWebgl = () => { const orig = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...r) { return /webgl/.test(t) ? null : orig.call(this, t, ...r); }; };
for (const w of [390, 1280]) {
  for (const [mode, options] of [['reduced-motion', { reducedMotion: 'reduce' }], ['sans JavaScript', { javaScriptEnabled: false }], ['sans WebGL', { init: sansWebgl }]]) {
    const { init, ...opts } = options;
    const ctx = await navigateur.newContext({ viewport: { width: w, height: 900 }, ...opts });
    const page = await ctx.newPage();
    if (init) await page.addInitScript(init);
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
    await page.goto(ORIGINE, { waitUntil: 'load' });
    const etiquette = `${String(w).padEnd(5)} /  ${mode} :`;
    if (opts.javaScriptEnabled !== false) {
      await page.waitForFunction(() => document.documentElement.dataset.rendu, null, { timeout: 5000 }).catch(() => problemes.push(`${etiquette} rendu jamais terminé`));
      // chargement de js/fond.js (import dynamique) : attendre un état plutôt qu'une durée fixe
      await page.waitForFunction(() => document.querySelector('.moment__fond')?.dataset.fond, null, { timeout: 5000 }).catch(() => {});
      const fond = await page.evaluate(() => { const f = document.querySelector('.moment__fond'); return f && { etat: f.dataset.fond, canevas: !!f.querySelector('canvas'), image: getComputedStyle(f).backgroundImage }; });
      if (!fond) problemes.push(`${etiquette} fond du moment absent`);
      else if (fond.etat !== 'repli' || fond.canevas || fond.image === 'none') problemes.push(`${etiquette} fond attendu en repli CSS (état ${fond.etat}, canevas ${fond.canevas})`);
    }
    if (mode !== 'sans WebGL') for (const x of await page.evaluate(etatFinalAccueil)) problemes.push(`${etiquette} ${x}`);
    if (opts.javaScriptEnabled !== false) for (const x of await page.evaluate(contrasteAccueil)) problemes.push(`${etiquette} ${x}`);
    for (const e of erreurs) problemes.push(`${etiquette} erreur JS : ${e}`);
    await ctx.close();
  }
}
// Accueil sur un petit téléphone, animations désactivées : le nombre de candidats en lice se lit en entier sans défiler.
// Et la page générée montre les mêmes duels que le navigateur. Les duels changent chaque jour à minuit, à Paris : une page
// générée la veille est normale, on ne compare donc que deux listes du même jour (data-jour).
const PETIT_TELEPHONE = { width: 375, height: 667 };
function etatPremierEcran() {
  const lire = (selecteur) => {
    const el = document.querySelector(selecteur);
    if (!el) return 'absent';
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility !== 'visible') return 'invisible';
    if (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) return `hors du premier écran (de ${Math.round(r.top)} à ${Math.round(r.bottom)} px sur ${innerHeight})`;
    // Rien par-dessus, sur aucune de ses lignes
    for (const l of el.getClientRects()) if (!el.contains(document.elementFromPoint((l.left + l.right) / 2, (l.top + l.bottom) / 2))) return 'recouvert';
    return null;
  };
  const rubrique = document.querySelector('#duels-du-jour');
  return {
    nombre: lire('.hero [data-en-lice]'), aller: lire('.hero__aller'),
    jour: rubrique?.dataset.jour, duels: [...rubrique?.querySelectorAll('.duel') || []].map((a) => a.getAttribute('href')),
  };
}
{
  const etats = {};
  for (const [mode, opts] of [['sans animation', { reducedMotion: 'reduce' }], ['sans JavaScript', { reducedMotion: 'reduce', javaScriptEnabled: false }]]) {
    const ctx = await navigateur.newContext({ viewport: PETIT_TELEPHONE, ...opts });
    const page = await ctx.newPage();
    const etiquette = `${String(PETIT_TELEPHONE.width).padEnd(5)} /  ${mode} :`;
    await page.goto(ORIGINE, { waitUntil: 'networkidle' });
    if (opts.javaScriptEnabled !== false) {
      await page.waitForFunction(() => document.documentElement.dataset.rendu, null, { timeout: 5000 }).catch(() => problemes.push(`${etiquette} rendu jamais terminé`));
      await page.evaluate(() => document.fonts.ready);
    }
    const etat = etats[mode] = await page.evaluate(etatPremierEcran);
    if (etat.nombre) problemes.push(`${etiquette} nombre de candidats en lice ${etat.nombre}`);
    if (etat.aller) avertissements.push(`${etiquette} lien « Aller aux candidats » ${etat.aller}`);
    if (!etat.jour) problemes.push(`${etiquette} rubrique des duels du jour absente ou sans date`);
    await ctx.close();
  }
  const { 'sans animation': avec, 'sans JavaScript': sans } = etats;
  if (avec.jour === sans.jour && JSON.stringify(avec.duels) !== JSON.stringify(sans.duels)) problemes.push(`375   /  duels du ${avec.jour} : la page générée et le navigateur n'affichent pas la même liste`);
}
// Page thème sans animation (prefers-reduced-motion) et sans JavaScript : axe statique par question, lisible ;
// filtre des mesures masqué sans JavaScript (il ne fonctionnerait pas).
for (const w of [390, 1280]) {
  for (const [mode, opts] of [['reduced-motion', { reducedMotion: 'reduce' }], ['sans JavaScript', { javaScriptEnabled: false }]]) {
    const ctx = await navigateur.newContext({ viewport: { width: w, height: 900 }, ...opts });
    const page = await ctx.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    for (const u of ['theme/ecologie/', 'theme/europe/']) {
      await page.goto(ORIGINE + u, { waitUntil: 'load' });
      if (opts.javaScriptEnabled !== false) await page.waitForFunction(() => document.documentElement.dataset.rendu, null, { timeout: 5000 }).catch(() => erreurs.push('rendu jamais terminé'));
      const etiquette = `${String(w).padEnd(5)} /${u} ${mode} :`;
      for (const x of await page.evaluate(axeStatique)) problemes.push(`${etiquette} ${x}`);
      if (opts.javaScriptEnabled === false && await page.evaluate(() => !!document.querySelector('.mesures__filtres:not([hidden])'))) problemes.push(`${etiquette} filtre des mesures visible sans JavaScript`);
    }
    for (const e of erreurs) problemes.push(`${String(w).padEnd(5)} /theme/ ${mode} : erreur JS : ${e}`);
    await ctx.close();
  }
}
await navigateur.close();
serveur.close();

console.log(`${pages.length} pages × ${largeurs.length} largeurs (${largeurs.join(', ')} px) contrôlées ; tableau des coordonnées ouvert sur ${1 + fichesTableau.length} pages (${LARGEURS_TABLEAU.join(', ')} px).`);
if (avertissements.length) {
  console.log(`${avertissements.length} avertissement(s), sans échec :\n${avertissements.join('\n')}`);
  // Annotation visible dans l'onglet du robot GitHub, sans le faire échouer
  if (process.env.GITHUB_ACTIONS) for (const a of avertissements) console.log(`::warning title=Contrôle de rendu::${a}`);
}
if (problemes.length) {
  console.log(`${problemes.length} problème(s) :\n${problemes.join('\n')}`);
  process.exit(1);
}
console.log('Aucun chevauchement, débordement ni erreur JavaScript.');

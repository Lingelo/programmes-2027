#!/usr/bin/env node
// Contrôle automatique du rendu, dans un vrai navigateur (Playwright / Chromium).
// Mesure la position réelle des éléments et signale :
//  - les pages qui ne s'affichent pas (erreur JavaScript, rendu jamais terminé) ;
//  - les débordements horizontaux (page plus large que l'écran) ;
//  - les chevauchements dans la boussole (nom sur un autre nom ou sur un point, nom coupé) ;
//  - les éléments qui sortent de l'écran ou dont le texte est tronqué ;
//  - les pastilles de position qui passent sur deux lignes.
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

const principales = ['', 'candidats/', 'themes/', 'theme/travail/', 'signatures/', 'statistiques/', 'methodo/', 'comparer/', 'comparer/?c=zemmour,polony,becht,egger', 'comparer/?c=arthaud,kazib,melenchon,labib'];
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
// Mesuré le 13/12/2026 : 0,89 écran à 1440 px, 1,4 à 375 px. Marge pour les variations de données (nouveaux candidats).
const MAX_ECRANS_MOMENT = { ordinateur: 1.25, telephone: 1.7 };

// Exécutée dans la page : la frise est entièrement dessinée et les pastilles en place (état final).
function etatFinalAccueil() {
  const out = [];
  const echelle = (el) => {
    const t = getComputedStyle(el).transform;
    if (t === 'none') return 1;
    const m = t.match(/matrix\(([^)]+)\)/);
    if (!m) return 1;
    const [a, , , d] = m[1].split(',').map(Number);
    return Math.min(a, d);
  };
  const troncons = [...document.querySelectorAll('.frise__troncon')];
  if (!document.querySelector('.frise')) out.push(`frise absente (« ${document.title} »)`);
  const partiels = troncons.filter((t) => echelle(t) < 0.99).length;
  if (partiels) out.push(`frise : ${partiels} tronçon(s) non dessiné(s)`);
  const cachees = [...document.querySelectorAll('.bloc__pastilles .pastille')].filter((p) => echelle(p) < 0.99).length;
  if (cachees) out.push(`blocs : ${cachees} pastille(s) pas en place`);
  return out;
}

async function controlerAccueil(page, w) {
  // js/fond.js est importé à la demande : sur une machine lente, son état peut arriver après le rendu
  await page.waitForFunction(() => !document.querySelector('.moment__fond') || document.querySelector('.moment__fond').dataset.fond, null, { timeout: 5000 }).catch(() => {});
  const out = await page.evaluate(({ max, w, tour1 }) => {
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
      const plafond = w >= 720 ? max.ordinateur : max.telephone;
      if (ecrans > plafond) res.push(`moment de défilement long de ${ecrans.toFixed(2)} écrans (max ${plafond})`);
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
    // 2 bis. Fond du moment : aucun texte posé directement dessus (tout le texte est sur une carte opaque),
    // état connu, résolution plafonnée (1,5 pixel de tampon par px CSS au plus)
    const moment = document.querySelector('.moment');
    if (moment) {
      const nus = [...moment.querySelectorAll('*')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !el.closest('.panneau, .carte'));
      if (nus.length) res.push(`fond : texte posé directement sur le fond (« ${nus[0].textContent.trim().slice(0, 30)} »)`);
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
  }, { max: MAX_ECRANS_MOMENT, w, tour1: data.meta.election.tour1 });
  // 4. Après défilement jusqu'à la liste, la frise est entièrement dessinée et les blocs en place
  await page.evaluate(async () => {
    const cible = document.getElementById('candidats').getBoundingClientRect().top + scrollY;
    for (let y = 0; y <= cible; y += innerHeight / 3) { scrollTo(0, y); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
  });
  await page.waitForTimeout(800); // transitions CSS (0,5 s)
  out.push(...(await page.evaluate(etatFinalAccueil)).map((x) => `après défilement : ${x}`));
  // 5. Le fond s'arrête quand la zone n'est plus visible (bas de page)
  const etatBas = await page.evaluate(async () => { scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 300)); return document.querySelector('.moment__fond')?.dataset.fond; });
  if (etatBas === 'actif') out.push('fond : toujours actif hors écran');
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
        const textes = [...svg.querySelectorAll('text')].map((t) => ({ t: t.textContent, r: t.getBoundingClientRect() }));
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
    for (const x of [...new Set([...erreursJs.map((e) => `erreur JS : ${e}`), ...trouves])]) problemes.push(`${String(w).padEnd(5)} /${u.padEnd(44)} ${x}`);
  }
  await page.close();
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
    for (const e of erreurs) problemes.push(`${etiquette} erreur JS : ${e}`);
    await ctx.close();
  }
}
await navigateur.close();
serveur.close();

console.log(`${pages.length} pages × ${largeurs.length} largeurs (${largeurs.join(', ')} px) contrôlées.`);
if (problemes.length) {
  console.log(`${problemes.length} problème(s) :\n${problemes.join('\n')}`);
  process.exit(1);
}
console.log('Aucun chevauchement, débordement ni erreur JavaScript.');

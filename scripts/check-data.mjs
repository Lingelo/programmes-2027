#!/usr/bin/env node
// Vérifie la cohérence de data/candidats.json (lancé en CI avant chaque déploiement).
import { readFile, readdir } from 'node:fs/promises';
import { estNoteWikipedia } from './lib-bio.mjs';
import { controlerCoherence,controlerCopies, controlerPages, controlerSources } from './lib-calendrier.mjs';
import { controlerDates, jourParis } from './lib-dates.mjs';
import { controlerRelus, inventaire } from './lib-liens.mjs';
import { controlerParrainages } from './lib-parrainages.mjs';
import { controlerPeriodes } from './lib-periodes.mjs';
import { controlerRetraits } from './lib-retraits.mjs';

/** Chemins (relatifs à la racine) des fichiers dont le nom correspond au motif, dans ces dossiers et leurs sous-dossiers. */
const fichiersSous = async (dossiers, motif) => (await Promise.all(dossiers.map(async (dossier) =>
  (await readdir(new URL(`../${dossier}/`, import.meta.url), { recursive: true })).filter((f) => motif.test(f)).map((f) => `${dossier}/${f}`)))).flat();

const d = JSON.parse(await readFile(new URL('../data/candidats.json', import.meta.url), 'utf8'));
const erreurs = [];
const avertissements = []; // non bloquants : affichés, mais n'empêchent ni le commit ni le déploiement
const STATUTS_PROGRAMME = ['non publié', 'partiel', 'complet'];
const MAX_PHARES = 3;

// Correspondance phare ↔ mesure (heuristique, donc seulement un avertissement) :
// un phare doit reprendre le titre d'une mesure, ou au moins 60 % de ses mots significatifs
// doivent figurer dans le titre et le détail d'une même mesure.
const MOTS_VIDES = new Set('les des une dans pour par sur aux avec sans que qui est son ses leur plus moins tous toutes tout entre dont etre faire ans'.split(' '));
const normaliser = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^a-z0-9%€ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const motsSignificatifs = (s) => normaliser(s).split(' ').filter((m) => (m.length >= 3 || /\d/.test(m)) && !MOTS_VIDES.has(m));
const pharePresent = (phare, mesures) => {
  const p = normaliser(phare);
  const mots = motsSignificatifs(phare);
  return mesures.some((m) => {
    const titre = normaliser(m.titre);
    if (titre && (p.includes(titre) || titre.includes(p))) return true;
    const texte = new Set(motsSignificatifs(`${m.titre} ${m.detail}`));
    return mots.length > 0 && mots.filter((x) => texte.has(x)).length / mots.length >= 0.6;
  });
};
const bords = new Set(d.bords.map((b) => b.id));
const themes = new Set(d.themes.map((t) => t.id));
const enjeux = new Set(d.enjeux.map((e) => e.id));
const ids = new Set();
// Une source doit pointer vers une page précise (article, fiche), pas vers la page d'accueil d'un site.
const sourceValide = (u) => {
  try {
    const x = new URL(u);
    if (x.pathname.length <= 1) return false;                       // page d'accueil
    if (/20(12|17|22)/.test(x.href) && !/2027/.test(x.href)) return false; // élection passée
    return true;
  } catch { return false; }
};

for (const c of d.candidats) {
  const qui = c.id || '(sans id)';
  if (!c.id || ids.has(c.id)) erreurs.push(`${qui} : id manquant ou en double`);
  ids.add(c.id);
  for (const k of ['prenom', 'nom', 'parti', 'partiCourt', 'bord', 'couleur', 'statut', 'programme']) if (!c[k]) erreurs.push(`${qui} : champ « ${k} » manquant`);
  if (!bords.has(c.bord)) erreurs.push(`${qui} : bord inconnu « ${c.bord} »`);
  if (!/^#[0-9a-f]{6}$/i.test(c.couleur)) erreurs.push(`${qui} : couleur invalide`);
  for (const [k, v] of Object.entries(c.positions || {})) {
    if (!enjeux.has(k)) erreurs.push(`${qui} : enjeu inconnu « ${k} »`);
    if (!v?.valeur || !sourceValide(v.source)) erreurs.push(`${qui} : position « ${k} » sans source précise`);
  }
  for (const [t, liste] of Object.entries(c.propositions || {})) {
    if (!themes.has(t)) erreurs.push(`${qui} : thème inconnu « ${t} »`);
    for (const p of liste) {
      if (!p.titre || !p.detail) erreurs.push(`${qui}/${t} : proposition incomplète`);
      if (!sourceValide(p.source)) erreurs.push(`${qui}/${t} : source invalide ou trop vague (page d'accueil) pour « ${p.titre} »`);
    }
  }
  if (c.programme && !STATUTS_PROGRAMME.includes(c.programme)) erreurs.push(`${qui} : statut de programme inconnu « ${c.programme} » (attendu : ${STATUTS_PROGRAMME.join(' / ')})`);
  if (c.phares !== undefined && !Array.isArray(c.phares)) erreurs.push(`${qui} : « phares » doit être une liste`);
  // Même filtre que la synchro (scripts/lib-bio.mjs), qui l'applique avant ce contrôle : le robot ne peut pas se bloquer.
  for (const p of c.biographie?.paragraphes || []) {
    if (estNoteWikipedia(p)) erreurs.push(`${qui} : la biographie contient une note interne de Wikipédia : « ${p.slice(0, 80)}… » (retirer ce paragraphe de « biographie.paragraphes »)`);
  }

  // Règles d'harmonisation des fiches (candidats actifs seulement ; un candidat retiré garde son historique)
  if (c.statut === 'retiré') continue;
  const mesures = Object.values(c.propositions || {}).flat();
  const phares = Array.isArray(c.phares) ? c.phares : [];
  if (phares.length > MAX_PHARES) erreurs.push(`${qui} : ${phares.length} mesures phares (${MAX_PHARES} au maximum)`);
  if (mesures.length && !phares.length) erreurs.push(`${qui} : ${mesures.length} mesure(s) mais aucune mesure phare (en choisir 1 à ${MAX_PHARES} parmi les mesures)`);
  if (!mesures.length && phares.length) erreurs.push(`${qui} : mesures phares sans aucune mesure dans « propositions »`);
  if (c.programme === 'non publié' && mesures.length) erreurs.push(`${qui} : programme « non publié » incompatible avec ${mesures.length} mesure(s) (passer en « partiel » ou « complet »)`);
  if (c.programme !== 'non publié' && !mesures.length) avertissements.push(`${qui} : programme « ${c.programme} » mais aucune mesure`);
  for (const p of phares) {
    if (typeof p !== 'string' || !p.trim()) { erreurs.push(`${qui} : mesure phare vide`); continue; }
    if (mesures.length && !pharePresent(p, mesures)) avertissements.push(`${qui} : le phare « ${p} » ne correspond à aucune mesure (reprendre le titre d'une mesure existante)`);
  }
  if (new Set(phares).size !== phares.length) erreurs.push(`${qui} : mesure phare en double`);
  for (const [k, v] of Object.entries(c.positions || {})) {
    if (v?.valeur && v.valeur.replace(/(\d) (?=\d{3}\b)/g, '$1').split(/\s+/).filter((m) => /[\p{L}\d]/u.test(m)).length > 6) avertissements.push(`${qui} : position « ${k} » trop longue (1 à 5 mots attendus) : « ${v.valeur} »`);
  }
  for (const [t, liste] of Object.entries(c.propositions || {})) for (const p of liste) {
    if (p.detail && p.detail.length < 40) avertissements.push(`${qui}/${t} : détail très court pour « ${p.titre} » (${p.detail.length} caractères)`);
  }
  const textes = [...phares, ...Object.values(c.positions || {}).map((v) => v?.valeur), ...mesures.flatMap((p) => [p.titre, p.detail])];
  for (const s of textes) {
    if (typeof s !== 'string') continue;
    if (s.includes('"')) avertissements.push(`${qui} : guillemets droits (utiliser « ») dans « ${s.slice(0, 60)}… »`);
    if (/[^\s  (\d][:?!](\s|$)/.test(s)) avertissements.push(`${qui} : espace manquante avant « : », « ? » ou « ! » dans « ${s.slice(0, 60)}… »`);
  }
}

// Date de chaque programme (scripts/lib-dates.mjs) : une mesure ou une position ne change pas sans elle, et elle
// n'est jamais dans le futur. Candidats retirés compris.
// --edition-en-cours (hook d'édition seulement) : la date en attente n'est qu'un avertissement, sinon il faudrait
// relancer dater-programmes après chaque mesure. Le hook de commit et la CI n'utilisent pas cette option.
{
  const r = controlerDates(d.candidats, jourParis(), { editionEnCours: process.argv.includes('--edition-en-cours') });
  erreurs.push(...r.erreurs); avertissements.push(...r.avertissements);
}

// Anciens prétendants (scripts/lib-retraits.mjs) : pas de retrait ni de ralliement sans source datée
{
  const r = controlerRetraits(d.retires, { candidats: d.candidats, jour: jourParis(), pagePrecise: sourceValide });
  erreurs.push(...r.erreurs); avertissements.push(...r.avertissements);
}

// Thèmes : couleur (code le thème, jamais un parti) et questions de la grille rattachées.
// Couleur : #rrggbb, texte encre (#121212) lisible dessus (WCAG AA, 4,5:1) — erreur, seul un humain modifie les thèmes.
// Rattachements à data/francevote.json et proximité avec la couleur d'un candidat : avertissements, car le fichier
// France-Vote est synchronisé automatiquement et le robot quotidien ne doit jamais échouer pour une question de design.
{
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const lum = (h) => rgb(h).reduce((s, v, i) => s + lin(v) * [0.2126, 0.7152, 0.0722][i], 0);
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // Écart perceptuel approximatif (« redmean ») : en dessous de 60, deux couleurs se confondent à l'œil
  const ecart = (a, b) => { const [x, y] = [rgb(a), rgb(b)]; const rm = (x[0] + y[0]) / 2; return Math.sqrt((2 + rm / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - rm) / 256) * (x[2] - y[2]) ** 2); };
  const fv = JSON.parse(await readFile(new URL('../data/francevote.json', import.meta.url), 'utf8').catch(() => 'null'));
  const propsFV = new Set((fv?.propositions || []).map((p) => p.id));
  const rattachees = new Set();
  for (const t of d.themes) {
    if (!/^[a-z0-9-]+$/.test(t.id || '')) erreurs.push(`thème « ${t.id} » : identifiant invalide (minuscules, chiffres, tirets)`);
    if (!/^#[0-9a-f]{6}$/i.test(t.couleur || '')) { erreurs.push(`thème « ${t.id} » : couleur manquante ou invalide (#rrggbb attendu)`); continue; }
    const r = contraste(t.couleur, '#121212');
    if (r < 4.5) erreurs.push(`thème « ${t.id} » : texte encre peu lisible sur ${t.couleur} (${r.toFixed(2)}:1, 4,5:1 au moins)`);
    for (const c of d.candidats) {
      if (c.statut !== 'retiré' && /^#[0-9a-f]{6}$/i.test(c.couleur) && ecart(t.couleur, c.couleur) < 60) avertissements.push(`thème « ${t.id} » : couleur ${t.couleur} proche de celle de ${c.id} (${c.couleur}) ; la couleur d'un thème ne doit pas évoquer un parti`);
    }
    if (t.grille !== undefined && !Array.isArray(t.grille)) erreurs.push(`thème « ${t.id} » : « grille » doit être une liste d'identifiants de propositions`);
    for (const pid of Array.isArray(t.grille) ? t.grille : []) {
      rattachees.add(pid);
      if (propsFV.size && !propsFV.has(pid)) avertissements.push(`thème « ${t.id} » : proposition « ${pid} » absente de data/francevote.json (ignorée sur la page du thème)`);
    }
  }
  for (const pid of propsFV) if (!rattachees.has(pid)) avertissements.push(`proposition « ${pid} » de la grille rattachée à aucun thème (themes[].grille) : absente des pages thème`);
}

// Positions complémentaires (40 propositions) : candidats et propositions existants, sources précises
try {
  const comp = JSON.parse(await readFile(new URL('../data/positions-complementaires.json', import.meta.url), 'utf8'));
  const fv = JSON.parse(await readFile(new URL('../data/francevote.json', import.meta.url), 'utf8').catch(() => 'null'));
  const propsFV = new Set((fv?.propositions || []).map((p) => p.id));
  for (const [id, c] of Object.entries(comp.candidats || {})) {
    if (!ids.has(id)) erreurs.push(`positions complémentaires : candidat inconnu « ${id} »`);
    if (fv?.candidats?.[id]) erreurs.push(`positions complémentaires : « ${id} » est déjà évalué par France-Vote`);
    for (const [k, v] of Object.entries(c.positions || {})) {
      if (propsFV.size && !propsFV.has(k)) erreurs.push(`positions complémentaires ${id} : proposition inconnue « ${k} »`);
      if (![-2, -1, 0, 1, 2].includes(v)) erreurs.push(`positions complémentaires ${id}/${k} : valeur ${v} hors échelle`);
      if (!sourceValide(c.sources?.[k]?.url)) erreurs.push(`positions complémentaires ${id}/${k} : source manquante ou trop vague`);
    }
  }
} catch (e) { if (e.code !== 'ENOENT') erreurs.push(`positions complémentaires illisibles : ${e.message}`); }

// Données France-Vote : la boussole et les statistiques du site (page Statistiques, « En chiffres »)
// sont calculées à partir de ces positions. On vérifie qu'elles sont cohérentes avant de les afficher.
try {
  const fv = JSON.parse(await readFile(new URL('../data/francevote.json', import.meta.url), 'utf8'));
  const propsFV = new Map((fv.propositions || []).map((p) => [p.id, p]));
  const themesFV = new Set(Object.keys(fv.themes || {}));
  for (const p of propsFV.values()) if (!themesFV.has(p.theme)) erreurs.push(`France-Vote : proposition « ${p.id} » de thème inconnu « ${p.theme} »`);
  // Même formule que scripts/sync-francevote.mjs : 100 × somme(position × poids) ÷ somme(2 × |poids|)
  const axe = (positions, a) => {
    let num = 0, den = 0;
    for (const [id, v] of Object.entries(positions)) {
      const w = propsFV.get(id)?.axes?.[a];
      if (w == null || typeof v !== 'number') continue;
      num += v * w; den += 2 * Math.abs(w);
    }
    return den ? Math.round((100 * num) / den) : null;
  };
  for (const [id, c] of Object.entries(fv.candidats || {})) {
    if (!ids.has(id)) erreurs.push(`France-Vote : candidat « ${id} » absent de data/candidats.json`);
    for (const [k, v] of Object.entries(c.positions || {})) {
      if (!propsFV.has(k)) erreurs.push(`France-Vote ${id} : proposition inconnue « ${k} »`);
      if (v !== null && ![-2, -1, 0, 1, 2].includes(v)) erreurs.push(`France-Vote ${id}/${k} : valeur ${v} hors échelle`);
    }
    for (const a of ['eco', 'soc']) {
      const attendu = axe(c.positions || {}, a);
      if ((c.boussole?.[a] ?? null) !== attendu) erreurs.push(`France-Vote ${id} : boussole « ${a} » = ${c.boussole?.[a]}, recalculée ${attendu} (relancer scripts/sync-francevote.mjs)`);
      if (attendu != null && Math.abs(attendu) > 100) erreurs.push(`France-Vote ${id} : boussole « ${a} » hors de −100…+100`);
    }
  }
} catch (e) { if (e.code !== 'ENOENT') erreurs.push(`données France-Vote illisibles : ${e.message}`); }

// Calculs sur les seules positions SOURCÉES (décision du propriétaire, 8 décembre 2026 ; voir fvDe dans js/app.js).
// Les valeurs contrôlées sont celles que le site calcule et affiche : js/app.js est exécuté dans un DOM simulé
// (scripts/lib-calculs.mjs), comme lors de la génération des pages.
//  1) recalcul indépendant : boussole (seuil compris) et proximité de chaque paire, à partir des seules positions sourcées ;
//  2) contre-épreuve : on change TOUTES les positions France-Vote non sourcées (et la boussole stockée dans
//     francevote.json) ; aucun calcul du site (boussole, proximités, statistiques, répartition) ne doit bouger.
try {
  const lireJson = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), 'utf8').catch(() => 'null'));
  const fv = await lireJson('data/francevote.json');
  const comp = await lireJson('data/positions-complementaires.json');
  if (fv) {
    const { valeursCalculees } = await import('./lib-calculs.mjs');
    const reel = await valeursCalculees();
    const SEUIL = reel.seuilBoussole, MIN = reel.minCommunes;
    if (!Number.isInteger(SEUIL) || SEUIL < 1 || SEUIL > fv.propositions.length) erreurs.push(`js/app.js : SEUIL_BOUSSOLE invalide (${SEUIL})`);
    const propsFV = new Map(fv.propositions.map((p) => [p.id, p]));
    // Positions sourcées, recalculées ici indépendamment de js/app.js
    const sourcees = (id) => {
      const src = fv.candidats[id] || comp?.candidats?.[id];
      if (!src) return null;
      return Object.fromEntries(Object.entries(src.positions || {}).filter(([k, v]) => propsFV.has(k) && typeof v === 'number' && src.sources?.[k]));
    };
    const axe = (pos, a) => {
      let num = 0, den = 0;
      for (const [k, v] of Object.entries(pos)) { const w = propsFV.get(k)?.axes?.[a]; if (w == null) continue; num += v * w; den += 2 * Math.abs(w); }
      return den ? Math.round((100 * num) / den) : null;
    };
    const proxi = (a, b) => {
      const pa = sourcees(a), pb = sourcees(b);
      if (!pa || !pb) return null;
      const ks = Object.keys(pa).filter((k) => k in pb && !(pa[k] === 0 && pb[k] === 0));
      return ks.length < MIN ? null : Math.round(100 - (ks.reduce((s, k) => s + Math.abs(pa[k] - pb[k]), 0) / ks.length) * 25);
    };
    const ids = Object.keys(reel.candidats);
    for (const id of ids) {
      const r = reel.candidats[id], pos = sourcees(id) || {};
      const n = Object.keys(pos).length;
      if (r.nbSourcees !== n) erreurs.push(`calculs ${id} : ${r.nbSourcees} positions sourcées comptées par le site, ${n} attendues`);
      const e = axe(pos, 'eco'), s = axe(pos, 'soc');
      const attendu = n >= SEUIL && e != null && s != null ? { eco: e, soc: s } : null;
      if (JSON.stringify(r.boussole) !== JSON.stringify(attendu)) erreurs.push(`calculs ${id} : boussole ${JSON.stringify(r.boussole)}, attendue ${JSON.stringify(attendu)} (${n} positions sourcées, seuil ${SEUIL})`);
      const proches = new Map(r.proches);
      for (const autre of ids) {
        if (autre === id) continue;
        const p = proxi(id, autre);
        if ((proches.get(autre) ?? null) !== p) erreurs.push(`calculs ${id}–${autre} : proximité ${proches.get(autre) ?? 'absente'}, attendue ${p ?? 'non calculée'} (positions sourcées)`);
      }
    }
    // « Qui pense quoi » des pages thème (design : avertissements seulement, jamais bloquant) : seuil valide, nombre
    // de positions sourcées par question recalculé ici, thèmes où aucune question n'atteint le seuil (repli affiché)
    const SQ = reel.seuilQpq;
    if (!Number.isInteger(SQ) || SQ < 1) avertissements.push(`js/app.js : SEUIL_QPQ invalide (${SQ})`);
    for (const q of reel.qpq || []) {
      for (const [pid, nb] of [...q.axe, ...q.ecartees]) {
        const attendu = ids.filter((id) => pid in (sourcees(id) || {})).length;
        if (nb !== attendu) avertissements.push(`thème « ${q.id} », question ${pid} : ${nb} positions sourcées comptées par « Qui pense quoi », ${attendu} attendues`);
      }
      if (q.repli && q.axe.length) avertissements.push(`thème « ${q.id} » : aucune question n'a ${SQ} positions sourcées ; « Qui pense quoi » montre les ${q.axe.length} plus renseignées, avec une mention`);
    }
    // Contre-épreuve : positions non sourcées toutes changées (0 → +2, sinon signe inversé), boussole stockée faussée
    const fausse = structuredClone(fv);
    let changees = 0;
    for (const c of Object.values(fausse.candidats)) {
      for (const [k, v] of Object.entries(c.positions || {})) if (typeof v === 'number' && !c.sources?.[k]) { c.positions[k] = v === 0 ? 2 : -v; changees++; }
      c.boussole = { eco: 100, soc: -100 };
    }
    const apres = await valeursCalculees({ donnees: { 'data/francevote.json': fausse } });
    if (JSON.stringify(apres) !== JSON.stringify(reel)) {
      const diff = ids.filter((id) => JSON.stringify(apres.candidats[id]) !== JSON.stringify(reel.candidats[id]));
      erreurs.push(`calculs : un calcul du site utilise des positions non sourcées (${changees} modifiées pour le test) : ${diff.length ? `candidats touchés : ${diff.join(', ')}` : 'répartition des propositions ou « Qui pense quoi » modifiés'}`);
    }
  }
} catch (e) { erreurs.push(`calculs du site (js/app.js) impossibles à contrôler : ${e.message}`); }

// De quand datent les sources : la Méthodo, rendue avec les données du moment, comparée à un recomptage indépendant
// (scripts/lib-periodes.mjs). Une mise à jour de France-Vote change le texte, jamais le résultat de ce contrôle.
try {
  const lireJson = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), 'utf8').catch(() => 'null'));
  const { valeursCalculees } = await import('./lib-calculs.mjs');
  const r = controlerPeriodes({
    html: await valeursCalculees({ extraction: 'JSON.stringify((vueMethodo(), app.innerHTML))' }),
    candidats: d, francevote: await lireJson('data/francevote.json'), complements: await lireJson('data/positions-complementaires.json'),
  });
  erreurs.push(...r.erreurs); avertissements.push(...r.avertissements);
} catch (e) { erreurs.push(`dates des sources (Méthodo) impossibles à contrôler : ${e.message}`); }

// Chiffres de référence (data/reference.json) : schéma, sources, rattachements, fraîcheur.
// Les URL officielles contiennent parfois « 2012 », « 2017 » ou « 2022 » (identifiants de séries, de textes) :
// on n'y applique pas le filtre « élection passée » de sourceValide, seulement le refus des pages d'accueil.
try {
  const ref = JSON.parse(await readFile(new URL('../data/reference.json', import.meta.url), 'utf8'));
  const pageAccueil = (u) => { try { return new URL(u).pathname.length <= 1; } catch { return true; } };
  const NATURES = ['legal', 'stock', 'flux'];
  const PERIODE = /^\d{4}(-Q[1-4]|-\d{2}|-\d{2}-\d{2})?$/;
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const FOURNISSEURS = ['insee-bdm', 'eurostat'];
  const idsRef = new Set();
  // Fin de la période couverte par une donnée (« 2026-Q2 » → 30 juin 2026, « 2025 » → 31 décembre 2025)
  const finPeriode = (p) => {
    if (/^\d{4}$/.test(p)) return new Date(Date.UTC(+p, 11, 31));
    const q = p.match(/^(\d{4})-Q([1-4])$/);
    if (q) return new Date(Date.UTC(+q[1], +q[2] * 3, 0));
    const m = p.match(/^(\d{4})-(\d{2})$/);
    if (m) return new Date(Date.UTC(+m[1], +m[2], 0));
    return new Date(p + 'T00:00:00Z');
  };
  const MAX_AGE_MOIS = 18;
  const moisDepuis = (d) => (Date.now() - d.getTime()) / (30.44 * 86400000);
  for (const i of ref.indicateurs || []) {
    const qui = `référence ${i.id || '(sans id)'}`;
    if (!i.id || idsRef.has(i.id)) erreurs.push(`${qui} : id manquant ou en double`);
    idsRef.add(i.id);
    for (const k of ['libelle', 'precision', 'nature', 'periode', 'verifieLe', 'recupereLe']) if (!i[k]) erreurs.push(`${qui} : champ « ${k} » manquant`);
    if (!NATURES.includes(i.nature)) erreurs.push(`${qui} : nature « ${i.nature} » inconnue (${NATURES.join(' / ')})`);
    if (typeof i.valeur === 'number') {
      if (!Number.isFinite(i.valeur) || !i.unite) erreurs.push(`${qui} : valeur numérique sans unité`);
      if (!Number.isInteger(i.decimales ?? 0) || (i.decimales ?? 0) < 0 || i.decimales > 3) erreurs.push(`${qui} : « decimales » invalide`);
    } else if (typeof i.valeur !== 'string' || !i.valeur.trim()) erreurs.push(`${qui} : valeur manquante`);
    if (i.periode && !PERIODE.test(i.periode)) erreurs.push(`${qui} : période « ${i.periode} » invalide (AAAA, AAAA-Qn, AAAA-MM ou AAAA-MM-JJ)`);
    for (const k of ['verifieLe', 'recupereLe', 'dateEffet']) if (i[k] && !DATE.test(i[k])) erreurs.push(`${qui} : date « ${k} » invalide`);
    if (i.nature === 'legal' && !i.dateEffet && !i.periodeLibelle) erreurs.push(`${qui} : valeur légale sans date d'effet ni libellé de période`);
    const s = i.source || {};
    for (const k of ['editeur', 'titre', 'url', 'licence']) if (!s[k]) erreurs.push(`${qui} : source sans « ${k} »`);
    if (s.url && pageAccueil(s.url)) erreurs.push(`${qui} : la source doit être une page précise, pas une page d'accueil`);
    for (const a of i.autresSources || []) if (!a.url || pageAccueil(a.url) || !a.titre) erreurs.push(`${qui} : source complémentaire incomplète ou trop vague`);
    for (const cle of ['auto', 'controle']) {
      const cfg = i[cle];
      if (!cfg) continue;
      if (!FOURNISSEURS.includes(cfg.fournisseur)) erreurs.push(`${qui} : « ${cle} » : fournisseur inconnu « ${cfg.fournisseur} »`);
      if (cfg.fournisseur === 'insee-bdm' && !/^\d{9}$/.test(cfg.serie || '')) erreurs.push(`${qui} : « ${cle} » : identifiant de série INSEE invalide`);
      if (cfg.fournisseur === 'eurostat' && (!cfg.jeu || !cfg.filtres)) erreurs.push(`${qui} : « ${cle} » : jeu ou filtres Eurostat manquants`);
    }
    if (i.auto && i.nature === 'legal') erreurs.push(`${qui} : une valeur légale n'est jamais mise à jour automatiquement (utiliser « controle »)`);
    if (i.auto && typeof i.valeur !== 'number') erreurs.push(`${qui} : « auto » exige une valeur numérique`);
    // Fraîcheur : fin de la période pour une statistique, date de vérification pour une valeur légale (toujours en vigueur)
    const date = i.nature === 'legal' ? (i.verifieLe && new Date(i.verifieLe + 'T00:00:00Z')) : (PERIODE.test(i.periode || '') && finPeriode(i.periode));
    if (date && !isNaN(date) && moisDepuis(date) > MAX_AGE_MOIS) avertissements.push(`${qui} : donnée de plus de ${MAX_AGE_MOIS} mois (${i.nature === 'legal' ? `vérifiée le ${i.verifieLe}` : `période ${i.periode}`}) : chercher une publication plus récente`);
  }
  for (const [e, liste] of Object.entries(ref.enjeux || {})) {
    if (!enjeux.has(e)) erreurs.push(`référence : enjeu inconnu « ${e} »`);
    for (const id of liste) if (!idsRef.has(id)) erreurs.push(`référence : enjeu « ${e} » → indicateur inconnu « ${id} »`);
  }
  // Rattachements : candidat, enjeu et indicateurs doivent exister. Une mesure dont le titre a changé
  // (tâche du lundi) n'est plus reconnue : avertissement, la ligne « Aujourd'hui » disparaît simplement.
  for (const [cid, r] of Object.entries(ref.rattachements || {})) {
    const c = d.candidats.find((x) => x.id === cid);
    if (!c) { erreurs.push(`référence : rattachement à un candidat inconnu « ${cid} »`); continue; }
    const titres = Object.values(c.propositions || {}).flat().map((p) => p.titre);
    const verifierIds = (ou, liste) => {
      if (!Array.isArray(liste) || !liste.length) erreurs.push(`référence ${cid} : ${ou} sans indicateur`);
      for (const id of liste || []) if (!idsRef.has(id)) erreurs.push(`référence ${cid} : ${ou} → indicateur inconnu « ${id} »`);
    };
    for (const [e, liste] of Object.entries(r.positions || {})) {
      if (!enjeux.has(e)) erreurs.push(`référence ${cid} : enjeu inconnu « ${e} »`);
      else if (!c.positions?.[e]) avertissements.push(`référence ${cid} : rattachement de l'enjeu « ${e} », mais le candidat n'a plus de résumé pour cet enjeu`);
      verifierIds(`enjeu « ${e} »`, liste);
    }
    for (const [titre, liste] of Object.entries(r.mesures || {})) {
      const n = titres.filter((t) => t === titre).length;
      if (!n) avertissements.push(`référence ${cid} : la mesure « ${titre} » n'existe plus (titre modifié ?) : mettre à jour data/reference.json`);
      if (n > 1) avertissements.push(`référence ${cid} : plusieurs mesures s'appellent « ${titre} » : le rattachement s'applique à toutes`);
      verifierIds(`mesure « ${titre} »`, liste);
    }
  }
} catch (e) { if (e.code !== 'ENOENT') erreurs.push(`data/reference.json illisible : ${e.message}`); }

// Pages présentes sur le disque, sans déduire leur liste des candidats : la CI et le robot lancent check-data
// avant build-site, quand un nouveau candidat n'a pas encore de page.
const lire = (chemin) => readFile(new URL(`../${chemin}`, import.meta.url), 'utf8');
const cheminsPages = ['index.html', '404.html', ...await fichiersSous(['candidat', 'candidats', 'theme', 'themes', 'comparer', 'signatures', 'statistiques', 'methodo', 'mentions-legales'], /(^|[\\/])index\.html$/)];
const pages = await Promise.all(cheminsPages.map(async (chemin) => ({ chemin, html: await lire(chemin) })));

// Adresses de sources : décisions de relecture (data/liens-relus.json) et constats du robot (scripts/lib-liens.mjs)
try {
  const lireJson = async (p) => { try { return JSON.parse(await lire(p)); } catch { return null; } };
  const r = controlerRelus({
    relus: await lireJson('data/liens-relus.json'),
    controle: await lireJson('data/liens-controle.json'),
    inventaire: inventaire({ candidats: d, francevote: await lireJson('data/francevote.json'), complements: await lireJson('data/positions-complementaires.json'), reference: await lireJson('data/reference.json') }),
    pages,
  });
  erreurs.push(...r.erreurs); avertissements.push(...r.avertissements);
} catch (e) { erreurs.push(`adresses de sources impossibles à contrôler : ${e.message}`); }

// Calendrier de l'élection : meta.election est la seule source (scripts/lib-calendrier.mjs). Les copies des robots,
// le code, la documentation et les pages générées ne doivent pas en diverger.
try {
  const lireJson = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), 'utf8').catch(() => 'null'));
  const election = d.meta?.election;
  const noter = (r) => { erreurs.push(...r.erreurs); avertissements.push(...r.avertissements); };
  const coherence = controlerCoherence(election);
  noter(coherence);
  // Source elle-même fausse : inutile de lui comparer le reste, les messages se noieraient.
  if (!coherence.erreurs.length) {
    noter(controlerCopies({ election, parrainages: await lireJson('data/parrainages.json'), listeOfficielle: await lireJson('data/liste-officielle.json') }));
    const textes = [...await fichiersSous(['js', 'scripts', 'templates', '.claude/skills', '.claude/agents'], /\.(js|mjs|html|md|json)$/), 'README.md', 'CLAUDE.md'];
    noter(controlerSources({ election, fichiers: await Promise.all(textes.map(async (chemin) => ({ chemin, texte: await lire(chemin) }))) }));
    noter(controlerPages({ election, pages }));
  }
} catch (e) { erreurs.push(`calendrier de l'élection impossible à contrôler : ${e.message}`); }

// Parrainages : source officielle, au moins un candidat, aucune date future (mêmes règles que le robot,
// scripts/lib-parrainages.mjs).
try {
  const etat = JSON.parse(await readFile(new URL('../data/parrainages.json', import.meta.url), 'utf8').catch(() => 'null'));
  erreurs.push(...controlerParrainages(etat, jourParis()).erreurs);
} catch (e) { erreurs.push(`data/parrainages.json impossible à contrôler : ${e.message}`); }

if (avertissements.length) console.log(`Avertissements (non bloquants) :\n- ${avertissements.join('\n- ')}\n`);
if (erreurs.length) { console.error(erreurs.join('\n')); process.exit(1); }
console.log(`OK — ${d.candidats.length} candidats, ${d.candidats.reduce((n, c) => n + Object.values(c.propositions || {}).flat().length, 0)} propositions.`);

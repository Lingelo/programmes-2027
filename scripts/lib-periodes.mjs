// De quand datent les sources : le texte de la Méthodo doit dire ce que contiennent les données.
// Fonctions pures, appelées par scripts/check-data.mjs avec la Méthodo rendue à partir des données du moment.
//
// Le recomptage est indépendant de js/app.js : c'est ce qui permet de détecter une erreur dans le texte ou dans le calcul
// du site. La page générée sur le disque n'est jamais lue : elle date de la génération précédente, et chaque mise à jour
// de France-Vote bloquerait le robot.
//
// Repères lus dans la page :
//   data-periode="mesures|francevote|relevees|demande" : passage qui parle de la date des sources d'une provenance ;
//   data-fait="francevote.anciennes" : nombre ou année tiré des données ;
//   data-externe : texte recopié (France-Vote, titres de documents) : ce n'est pas le nôtre, il n'est pas contrôlé.

import { JSDOM } from 'jsdom';
import { PREMIER_JOUR } from './lib-retraits.mjs';

const ANNEE_DEBUT = PREMIER_JOUR.slice(0, 4);
const ANNEE_CAMPAGNE = '2027';
const RUBRIQUE = 'rubrique « De quand datent les sources »';
const compact = (s) => String(s).replace(/\s+/g, ' ').trim();

/** Année d'une date « AAAA », « AAAA-MM » ou « AAAA-MM-JJ » ; null si la date manque ou ne se lit pas. */
const anneeLisible = (date) => /^((?:19|20)\d{2})(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.exec(String(date ?? ''))?.[1] ?? null;

/** Positions sourcées des candidats en lice : [{ origine, id, pid, date }]. Mêmes conditions que positionsDe (js/app.js). */
function positionsSourcees({ candidats, francevote, complements }) {
  const grille = new Set((francevote?.propositions || []).map((p) => p.id));
  return candidats.candidats.filter((c) => c.statut !== 'retiré').flatMap(({ id }) => {
    const fv = francevote?.candidats?.[id];
    const fiche = fv || complements?.candidats?.[id]; // couvert par France-Vote : ses données remplacent celles du site
    return Object.entries(fiche?.positions || {})
      .filter(([pid, v]) => typeof v === 'number' && fiche.sources?.[pid] && (!grille.size || grille.has(pid)))
      .map(([pid]) => ({ origine: fv ? 'francevote' : 'relevees', id, pid, date: fiche.sources[pid].date }));
  });
}

/** Pour chaque provenance : { total, recentes, anciennes, sansDate, plusAncienne } (année, ou null). */
export function compterPeriodes(donnees) {
  const positions = positionsSourcees(donnees);
  return Object.fromEntries(['francevote', 'relevees'].map((origine) => {
    const annees = positions.filter((p) => p.origine === origine).map((p) => anneeLisible(p.date));
    const anciennes = annees.filter((a) => a && a < ANNEE_DEBUT).sort();
    const sansDate = annees.filter((a) => !a).length;
    return [origine, { total: annees.length, recentes: annees.length - anciennes.length - sansDate, anciennes: anciennes.length, sansDate, plusAncienne: anciennes[0] ?? null }];
  }));
}

// Formules qui affirment une période de sources : « 2025-2026 », « 2025 ou 2026 », « entre 2025 et 2026 », « depuis 2025 »,
// « à partir de janvier 2025 », « antérieure à 2025 », « avant 2025 », « datées de 2026 », « 2025 ou après »…
const AN = '(?:19|20)\\d{2}\\b';
const MOIS = '(?:(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) )?';
const FORMULES = new RegExp([
  `\\b${AN} ?(?:-|–|—|/|à|ou|et) ?${AN}`,
  `(?:depuis|dès|après|avant|(?:à partir|datée?s?|publiée?s?|parue?s?) (?:de |d'|en )|(?:antérieure?s?|postérieure?s?) à) ?${MOIS}${AN}`,
  `\\b${AN} (?:ou|et) (?:après|avant|plus tard|au-delà)`,
].join('|'), 'i');

/** Phrases d'un élément, sans les passages repérés ni les textes recopiés. */
function phrasesLibres(racine) {
  const copie = racine.cloneNode(true);
  copie.querySelectorAll('[data-periode], [data-externe]').forEach((e) => e.remove());
  // Un bloc = un texte : deux paragraphes voisins ne forment pas une phrase
  copie.querySelectorAll('p, li, h1, h2, h3, h4, dt, dd, td, th, div, section, br').forEach((e) => e.after('\n'));
  return copie.textContent.split('\n').flatMap((bloc) => compact(bloc).split(/(?<=[.!?…]) (?=\p{Lu}|«)/u)).filter(Boolean);
}

/** Compare le texte de la Méthodo (html rendu avec ces données) aux données. */
export function controlerPeriodes({ html, candidats, francevote, complements }) {
  const erreurs = [], avertissements = [];
  const donnees = { candidats, francevote, complements };
  const doc = new JSDOM(html).window.document;

  // 1. Les trois provenances, avec exactement les nombres du recomptage
  for (const provenance of ['mesures', 'francevote', 'relevees']) {
    if (!doc.querySelector(`#sources [data-periode="${provenance}"]`)) erreurs.push(`Méthodo : passage « ${provenance} » absent (${RUBRIQUE})`);
  }
  for (const [origine, r] of Object.entries(compterPeriodes(donnees))) {
    if (!doc.querySelector(`#sources [data-periode="${origine}"]`)) continue;
    const attendus = { total: r.total, recentes: r.recentes, anciennes: r.anciennes, sansDate: r.sansDate, plusAncienne: r.plusAncienne };
    for (const [nom, valeur] of Object.entries(attendus)) {
      const fait = `${origine}.${nom}`;
      const affiches = [...doc.querySelectorAll(`[data-fait="${fait}"]`)].map((e) => compact(e.textContent));
      // Un fait nul peut ne pas être écrit (« aucune source antérieure » : la phrase disparaît)
      if (!affiches.length && valeur) erreurs.push(`Méthodo : le nombre « ${fait} » est absent, ${valeur} dans les données (${RUBRIQUE})`);
      for (const a of affiches) if (a !== String(valeur)) erreurs.push(`Méthodo : « ${a} » affiché pour « ${fait} », ${valeur ?? 'rien'} dans les données (${RUBRIQUE})`);
    }
  }

  // 2. Dans un passage repéré : aucun autre nombre que les faits, l'année de début et celle de l'élection
  for (const passage of doc.querySelectorAll('[data-periode]')) {
    const copie = passage.cloneNode(true);
    copie.querySelectorAll('[data-fait], [data-externe]').forEach((e) => e.remove());
    for (const n of compact(copie.textContent).match(/\d+/g) || []) {
      if (n !== ANNEE_DEBUT && n !== ANNEE_CAMPAGNE) erreurs.push(`Méthodo : « ${n} » écrit à la main dans le passage « ${passage.dataset.periode} » : l'afficher depuis les données (data-fait) ou le retirer`);
    }
  }

  // 3. Ailleurs : aucune période de sources, puisqu'elle ne vaudrait pas pour toutes les provenances
  for (const phrase of phrasesLibres(doc.body)) {
    if (FORMULES.test(phrase)) erreurs.push(`Méthodo : période de sources écrite sans dire pour quelle provenance : « ${phrase} » (la rattacher avec data-periode, ou renvoyer à la ${RUBRIQUE})`);
  }

  // 4. Le site ne relève rien d'une source antérieure à la campagne ; France-Vote choisit les siennes
  for (const [id, c] of Object.entries(complements?.candidats || {})) for (const [pid, s] of Object.entries(c.sources || {})) {
    const annee = anneeLisible(s?.date);
    if (annee && annee < ANNEE_DEBUT) erreurs.push(`positions complémentaires ${id}/${pid} : source du ${s.date}, antérieure à ${ANNEE_DEBUT} (CLAUDE.md, règle 1)`);
  }
  for (const p of positionsSourcees(donnees)) {
    if (p.date != null && p.date !== '' && !anneeLisible(p.date)) avertissements.push(`${p.origine === 'francevote' ? 'France-Vote' : 'positions complémentaires'} ${p.id}/${p.pid} : date de source illisible « ${p.date} », affichée « sans date »`);
  }
  return { erreurs, avertissements };
}

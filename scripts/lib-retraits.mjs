// Anciens prétendants : liste « retires » de data/candidats.json (voir README, « Documenter un retrait »).
// Un soutien ou un retrait ne s'affiche qu'avec une source datée ; ce qui n'est pas établi vaut null, jamais une supposition.
// Fonctions pures. Les erreurs ne dépendent que de cette liste et du « statut » des candidats, qu'aucun robot quotidien
// n'écrit : il ne peut pas se bloquer tout seul. Ce que le temps ou les autres données font changer n'est qu'un avertissement.

import { isoValide } from './lib-calendrier.mjs';

const AIDE = '(voir README, « Documenter un retrait »)';
// retrait : annoncé ; primaire : candidature arrêtée par le résultat ; sans-annonce : aucune annonce de retrait trouvée
const MOTIFS = ['retrait', 'primaire', 'sans-annonce'];
const CHAMPS = ['nom', 'parti', 'motif', 'retrait', 'sources', 'ralliement', 'verifieLe'];
export const PREMIER_JOUR = '2025-01-01'; // campagne 2027 : sources de 2025 au plus tôt (CLAUDE.md, règle 1)
const RAPPEL = 30; // jours au-delà desquels « aucun ralliement » est à revérifier

const objet = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
const texte = (x) => typeof x === 'string' && x.trim() !== '';
const de = (nom) => (/^[aeiouyàâäéèêëîïôöùûü]/i.test(nom) ? `d'${nom}` : `de ${nom}`);
// Deux graphies d'un même nom (accents, casse, espaces) ne doivent pas échapper au contrôle des doublons
const cle = (nom) => nom.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const joursEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Ce qui ne va pas dans une date, ou null. */
function defautDate(date, jour) {
  if (!isoValide(date)) return `« ${typeof date === 'string' ? date : ''} » n'est pas un jour AAAA-MM-JJ`;
  return date > jour ? `${date} est dans le futur` : null;
}

/** Ce qui manque à une source { titre, editeur, date, url } : liste de champs, ou défaut de sa date. */
function defautSource(source, { jour, pagePrecise }) {
  const s = objet(source);
  if (!s) return { absente: true };
  const manque = ['titre', 'editeur'].filter((k) => !texte(s[k]));
  if (!s.date) manque.push('date');
  if (!texte(s.url) || !/^https?:/.test(s.url) || !pagePrecise(s.url)) manque.push('url d\'une page précise');
  if (manque.length) return { manque };
  const date = defautDate(s.date, jour) || (s.date < PREMIER_JOUR ? `${s.date} est antérieure à 2025` : null);
  return date ? { date } : null;
}

/**
 * Contrôle de check-data : { erreurs, avertissements }.
 * jour : AAAA-MM-JJ, à Paris ; pagePrecise(url) : faux pour une page d'accueil (règle commune à toutes les sources).
 */
export function controlerRetraits(retires, { candidats, jour, pagePrecise }) {
  const erreurs = [], avertissements = [];
  if (!Array.isArray(retires)) return { erreurs: [`data/candidats.json : liste « retires » absente ou illisible ${AIDE}`], avertissements };
  const nomComplet = (c) => `${c.prenom} ${c.nom}`;
  const enLice = new Set(candidats.filter((c) => c.statut !== 'retiré').map(nomComplet));
  const clesEnLice = new Set([...enLice].map(cle)), dejaVus = new Set();

  retires.forEach((r, i) => {
    const nomme = texte(r?.nom);
    const qui = `retrait ${nomme ? de(r.nom) : `n° ${i + 1} de la liste`}`;
    const erreur = (message) => erreurs.push(`${qui} : ${message} ${AIDE}`);
    if (!objet(r)) return erreur('entrée illisible');
    for (const k of Object.keys(r)) if (!CHAMPS.includes(k)) erreur(`champ inconnu « ${k} », attendu : ${CHAMPS.join(', ')}`);
    for (const k of ['nom', 'parti']) if (!texte(r[k])) erreur(`champ « ${k} » manquant`);
    if (nomme) {
      const k = cle(r.nom);
      if (clesEnLice.has(k)) erreur('encore en lice dans « candidats » : passer son statut à « retiré », ou l\'enlever de « retires »');
      if (dejaVus.has(k)) erreur('déjà dans la liste « retires » : garder une seule entrée');
      dejaVus.add(k);
    }
    if (!MOTIFS.includes(r.motif)) erreur(`motif ${texte(r.motif) ? `inconnu « ${r.motif} »` : 'absent'}, attendu : ${MOTIFS.join(' / ')}`);

    let jourRetrait = null;
    if (r.retrait === undefined) erreur('champ « retrait » absent : le jour, ou null s\'il n\'est pas établi');
    else if (r.retrait !== null) {
      const defaut = defautDate(r.retrait, jour);
      if (defaut) erreur(`« retrait » : ${defaut}`);
      else if (r.motif === 'sans-annonce') erreur('motif « sans-annonce » incompatible avec un jour de retrait (mettre null)');
      else jourRetrait = r.retrait;
    }

    const defautVerif = r.verifieLe ? defautDate(r.verifieLe, jour) : 'jour de la dernière recherche manquant';
    if (defautVerif) erreur(`« verifieLe » : ${defautVerif}`);

    if (!Array.isArray(r.sources) || !r.sources.length) erreur('aucune source');
    else r.sources.forEach((s, k) => {
      const d = defautSource(s, { jour, pagePrecise });
      if (d) erreur(`source ${k + 1} : ${d.absente ? 'illisible' : d.date || `il manque ${d.manque.join(', ')}`}`);
    });

    if (r.ralliement === undefined) erreur('champ « ralliement » absent : le soutien annoncé, ou null si la recherche n\'a rien donné');
    else if (r.ralliement !== null && !objet(r.ralliement)) erreur('ralliement illisible : { a, source } ou null attendu');
    else if (r.ralliement !== null) {
      const { a, source } = r.ralliement;
      const d = defautSource(source, { jour, pagePrecise });
      if (!texte(a)) erreur('ralliement sans nom (« a » : la personne soutenue)');
      if (d) erreur(d.date ? `source du ralliement : ${d.date}` : `ralliement sans source précise et datée${d.manque ? `, il manque ${d.manque.join(', ')}` : ''}`);
      else if (jourRetrait && source.date < jourRetrait) erreur(`source du ralliement (${source.date}) publiée avant le retrait (${jourRetrait}) : un soutien antérieur n'est pas un ralliement`);
      if (texte(a) && !enLice.has(a)) avertissements.push(`${qui} : ${a}, la personne soutenue, n'est pas ou plus en lice`);
    } else if (!defautVerif && joursEntre(r.verifieLe, jour) > RAPPEL) {
      avertissements.push(`${qui} : « aucun ralliement » vérifié il y a ${joursEntre(r.verifieLe, jour)} jours, à rechercher de nouveau`);
    }
  });

  const listes = new Set(retires.map((r) => r?.nom));
  for (const c of candidats) if (c.statut === 'retiré' && !listes.has(nomComplet(c))) avertissements.push(`${c.id} : statut « retiré », mais ${nomComplet(c)} manque dans la liste « retires » ${AIDE}`);
  return { erreurs, avertissements };
}

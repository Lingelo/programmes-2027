// Calendrier de l'élection. Une seule source : meta.election dans data/candidats.json.
// Aucune date du calendrier ne doit être écrite ailleurs (ni ici, ni dans un commentaire).

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** '2022-05-01' → '1er mai 2022'. Sans objet Date : le résultat ne dépend pas du fuseau de la machine. */
export function dateFr(iso) {
  const [annee, mois, jour] = iso.split('-').map(Number);
  return `${jour === 1 ? '1er' : jour} ${MOIS[mois - 1]} ${annee}`;
}

/** Copie écrite par le robot dans data/parrainages.json, pour que ce fichier public se lise seul. Le site ne la lit pas. */
export function calendrierParrainages(election) {
  return { convocationAuPlusTard: election.convocationAuPlusTard, cloture: election.clotureParrainages };
}

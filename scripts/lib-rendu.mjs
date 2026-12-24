// Mesures faites dans la page par scripts/verifier-rendu.mjs. Chaque fonction est envoyée telle quelle au navigateur :
// elle ne peut utiliser que ses arguments et le DOM. À part, pour que les tests montrent qu'elle détecte un défaut.

/**
 * Comparateur : colonnes de candidats de même largeur (à 1 px près) dans chaque tableau et dans les cartes par thème,
 * bloc replié compris ; aucun contenu hors de sa case. n : nombre de candidats comparés.
 */
export function mesurerColonnes(n) {
  const out = [];
  const largeur = (e) => e.getBoundingClientRect().width;
  const comparer = (nom, colonnes) => {
    if (colonnes.length !== n) { out.push(`${nom} : ${colonnes.length} colonnes de candidats au lieu de ${n}`); return; }
    const l = colonnes.map(largeur);
    if (!Math.min(...l)) out.push(`${nom} : colonne sans largeur (tableau masqué ?)`);
    else if (Math.max(...l) - Math.min(...l) > 1) out.push(`${nom} : colonnes de largeurs différentes (${l.map((x) => Math.round(x)).join(', ')} px)`);
  };
  // Un tableau dans un bloc replié n'a pas de largeur : l'ouvrir avant de mesurer
  document.querySelectorAll('#app details').forEach((d) => { if (d.querySelector('table')) d.open = true; });
  const tables = [...document.querySelectorAll('#app table')].filter((t) => t.querySelector('.th-cand'));
  if (tables.length < 3) out.push(`${tables.length} tableaux de comparaison au lieu de 3 au moins`);
  tables.forEach((t, k) => {
    const nom = `tableau ${k + 1} (${t.querySelector('thead th').textContent.trim()})`;
    comparer(nom, [...t.querySelectorAll('thead th')].slice(1));
    for (const c of t.querySelectorAll('th, td')) {
      const bord = c.getBoundingClientRect();
      const verifier = (texte, r) => { if (r.width && (r.right > bord.right + 1 || r.left < bord.left - 1)) out.push(`${nom} : « ${texte.replace(/\s+/g, ' ').trim().slice(0, 40)} » sort de sa case de ${Math.round(Math.max(r.right - bord.right, bord.left - r.left))} px`); };
      const textes = document.createTreeWalker(c, 4); // 4 : textes seulement
      for (let x = textes.nextNode(); x; x = textes.nextNode()) {
        if (!x.data.trim() || x.parentElement.closest('.vh')) continue; // .vh : pour les lecteurs d'écran, jamais affiché
        const r = document.createRange();
        r.selectNodeContents(x);
        verifier(x.data, r.getBoundingClientRect());
      }
      c.querySelectorAll('.niveau, .tag, .avatar, .aide').forEach((e) => verifier(e.textContent, e.getBoundingClientRect()));
    }
  });
  const cartes = [...document.querySelectorAll('#compare-cols > .col')];
  if (cartes.length) comparer('cartes « Thème par thème »', cartes);
  return out;
}

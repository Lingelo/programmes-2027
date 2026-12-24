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

/** Comparateur : « faites glisser » est affiché au-dessus d'un tableau si, et seulement si, ce tableau défile. */
export function mesurerInvitation() {
  const out = [];
  document.querySelectorAll('#app details').forEach((d) => { if (d.querySelector('table')) d.open = true; });
  document.querySelectorAll('.glisser').forEach((p, k) => {
    const cadre = p.nextElementSibling, defile = cadre.scrollWidth > cadre.clientWidth + 1, invite = p.getBoundingClientRect().height > 0;
    if (defile !== invite) out.push(`tableau ${k + 1} : ${defile ? 'défile sans que rien ne le dise' : 'invitation à faire glisser alors que tout est visible'} (${cadre.scrollWidth} px pour ${cadre.clientWidth})`);
  });
  return out;
}

/**
 * Boussole : noms visibles, tailles à l'écran, chevauchements. Seuls les textes rendus comptent : un nom masqué par le CSS
 * n'a pas de taille. Rend { visibles, places, problemes }.
 *   attendu : 'tous-ou-aucun' (accueil, candidats, statistiques, sans action du lecteur ; aussi la loupe) ;
 *             'choisi' (le candidat choisi par le lecteur est nommé, les autres tous ou aucun ; id : le candidat) ;
 *             'page' (fiche, comparateur : les candidats de la page, tous ou aucun, et listés dessous s'ils sont plusieurs ;
 *             id : le candidat choisi en plus par le lecteur, s'il y en a un).
 * Un candidat mis en avant peut manquer dans le dessin, à condition que la phrase le nomme (data-sans-nom).
 */
export function mesurerNoms({ attendu, id = null, nomMin = 12, axeMin = 11 }) {
  const problemes = [];
  const svg = document.querySelector('.bq__dessin svg.boussole');
  if (!svg) return { visibles: 0, places: 0, problemes: ['boussole absente'] };
  const rect = (e) => e.getBoundingClientRect();
  const rendu = (e) => { const r = rect(e); return r.width > 0 && r.height > 0; };
  const cadre = rect(svg), echelle = cadre.width / svg.viewBox.baseVal.width;
  const noms = [...svg.querySelectorAll('.bp__nom')].filter(rendu).map((e) => ({ e, t: e.textContent, id: e.closest('[data-bp-nom]').dataset.bpNom, r: rect(e) }));
  const axes = [...svg.querySelectorAll('.boussole__lib')].filter(rendu).map((e) => ({ e, t: e.textContent, r: rect(e) }));
  const points = [...svg.querySelectorAll('[data-bp]')].map((a) => ({ id: a.dataset.bp, avant: a.classList.contains('bp--focus'), r: rect(a.querySelector('.bp__point')) }));

  // 1. Qui est nommé
  const nommes = new Set(noms.map((n) => n.id)), manquants = points.filter((p) => !nommes.has(p.id)).map((p) => p.id);
  if (nommes.size !== noms.length) problemes.push('un candidat est nommé deux fois');
  const phrase = document.querySelector('.bq__sans-noms'), phraseVisible = !!phrase && rendu(phrase);
  const annonces = new Set(phraseVisible ? (phrase.dataset.sansNom || '').split(' ') : []);
  if (attendu === 'page') {
    const avant = points.filter((p) => p.avant && p.id !== id), absents = avant.filter((p) => !nommes.has(p.id));
    const muets = points.filter((p) => p.avant && !nommes.has(p.id) && !annonces.has(p.id));
    muets.forEach((p) => problemes.push(`« ${p.id} » mis en avant sans nom, et rien ne le dit`));
    if (phraseVisible && points.every((p) => !p.avant || nommes.has(p.id))) problemes.push('« pas écrit dans le dessin » affiché alors que tous les noms y sont');
    if (absents.length && absents.length < avant.length) problemes.push(`une partie seulement des candidats comparés est nommée (sans nom : ${absents.map((p) => p.id).join(', ')})`);
    if (avant.length > 1 && [...document.querySelectorAll('.bq__legende li')].filter(rendu).length !== avant.length) problemes.push('liste des candidats comparés absente ou incomplète sous le dessin');
  } else {
    if (attendu === 'choisi' && !nommes.has(id) && !annonces.has(id)) problemes.push(`« ${id} » choisi mais pas nommé dans le dessin`);
    const seul = attendu === 'choisi' && nommes.size === 1;
    if (nommes.size && manquants.length && !seul) problemes.push(`une partie seulement des noms est visible (${nommes.size} sur ${points.length} ; sans nom : ${manquants.join(', ')})`);
    if (manquants.length && !phraseVisible) problemes.push('des noms sont masqués et rien ne le dit');
    if (!manquants.length && phraseVisible) problemes.push('« Noms masqués » affiché alors que tous les noms sont visibles');
  }

  // 2. Lisibles : taille réelle à l'écran
  const taille = (x) => parseFloat(getComputedStyle(x.e).fontSize) * echelle;
  for (const [liste, min] of [[noms, nomMin], [axes, axeMin]]) for (const x of liste) if (taille(x) < min - 0.05) problemes.push(`« ${x.t} » en ${taille(x).toFixed(1)} px (${min} px au moins)`);
  if (axes.length !== 4) problemes.push(`${axes.length} libellés d'axe visibles au lieu de 4`);

  // 3. Ni superposés, ni coupés
  const inter = (a, b, m) => a.left < b.right - m && b.left < a.right - m && a.top < b.bottom - m && b.top < a.bottom - m;
  const textes = [...noms, ...axes];
  textes.forEach((a, i) => {
    textes.slice(i + 1).forEach((b) => { if (inter(a.r, b.r, 0.5)) problemes.push(`« ${a.t} » chevauche « ${b.t} »`); });
    points.forEach((p) => { if (inter(a.r, p.r, 1)) problemes.push(`« ${a.t} » sur le point « ${p.id} »`); });
    if (a.r.left < cadre.left - 1 || a.r.right > cadre.right + 1 || a.r.top < cadre.top - 1 || a.r.bottom > cadre.bottom + 1) problemes.push(`« ${a.t} » coupé au bord`);
  });
  return { visibles: noms.length, places: points.length, problemes };
}

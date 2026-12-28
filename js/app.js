// Programmes 2027 — application (vanilla JS, routeur par hash, mobile first)

const app = document.getElementById('app');
// Chemin de base du site (ex. « /programmes-2027/ »), défini dans <meta name="site-base">
const BASE = document.querySelector('meta[name="site-base"]')?.content || '/';
const lien = (chemin = '') => BASE + chemin;
const URLS = {
  accueil: () => lien(''),
  candidat: (id) => lien(`candidat/${id}/`),
  themes: () => lien('themes/'),
  theme: (id) => lien(`theme/${id}/`),
  comparer: (ids = []) => lien('comparer/') + (ids.length ? `?c=${ids.join(',')}` : ''),
  duel: (a, b) => lien(`comparer/${a}-vs-${b}/`),
  signatures: () => lien('signatures/'),
  methodo: () => lien('methodo/'),
  candidats: () => lien('candidats/'),
  statistiques: () => lien('statistiques/'),
  mentions: () => lien('mentions-legales/'),
};
const MAX_COMPARE = 4;

const state = {
  data: null,
  veille: null,
  parrainages: null,
  listeOfficielle: null,
  fv: null,
  complements: null,
  reference: null,
  liensRelus: null,
  filtreBord: null,
  recherche: '',
  avecProgramme: false,
  compare: lireCompare(),
  themeCompare: null,
};

// ---------- Utilitaires ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plur = (n, s, p = s + 's') => `${n} ${n > 1 ? p : s}`;

function couleurTexte(hex) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.36 ? '#121212' : '#ffffff';
}
const styleCouleur = (c) => `--c:${c.couleur};--ct:${couleurTexte(c.couleur)}`;

function dateFr(iso, opts = { day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!iso) return '';
  // Date partielle d'une source (« 2026 », « 2026-03 ») : on n'invente ni jour ni mois.
  if (/^\d{4}$/.test(iso)) return iso;
  if (/^\d{4}-\d{2}$/.test(iso)) {
    const m = new Date(iso + '-15T12:00:00');
    return isNaN(m) ? '' : m.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  }
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', opts);
}
// Jour complet et réel, sinon rien : « 1er décembre 2026 ». Une date partielle ou inexistante n'est pas affichée.
function jourFr(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso ?? '')) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  if (isNaN(d) || d.toISOString().slice(0, 10) !== iso) return ''; // 30 février
  return dateFr(iso).replace(/^1 /, '1er ');
}
// Jour à Paris, AAAA-MM-JJ, quel que soit le fuseau du visiteur (ou du robot, en UTC). Même résultat que jourParis de
// scripts/lib-dates.mjs, que ce fichier, chargé seul par le navigateur, ne peut pas importer : un test les compare.
function jourParis(instant = new Date()) {
  const parties = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const lire = (type) => parties.find((p) => p.type === type).value;
  return `${lire('year')}-${lire('month')}-${lire('day')}`;
}
function age(iso) {
  if (!iso || iso.length < 10) return null;
  const n = new Date(iso + 'T12:00:00'), a = new Date();
  return a.getFullYear() - n.getFullYear() - (a < new Date(a.getFullYear(), n.getMonth(), n.getDate()) ? 1 : 0);
}
const annee = (iso) => (iso ? iso.slice(0, 4) : '');
function periode(f) {
  if (f.debut && !f.fin) return `${annee(f.debut)} –`; // date de fin parfois absente de Wikidata : on ne présume pas « en cours »
  if (f.debut && f.fin) return annee(f.debut) === annee(f.fin) ? annee(f.debut) : `${annee(f.debut)} – ${annee(f.fin)}`;
  if (f.fin) return `jusqu'en ${annee(f.fin)}`;
  return '';
}
function joursAvant(iso) {
  const d = new Date(iso + 'T08:00:00+02:00');
  return Math.max(0, Math.ceil((d - Date.now()) / 86400000));
}

function lireCompare() {
  try { return JSON.parse(localStorage.getItem('compare') || '[]').slice(0, MAX_COMPARE); } catch { return []; }
}
function ecrireCompare() {
  try { localStorage.setItem('compare', JSON.stringify(state.compare)); } catch { /* navigation privée */ }
  majTray();
}
function basculerCompare(id) {
  const i = state.compare.indexOf(id);
  if (i >= 0) state.compare.splice(i, 1);
  else {
    if (state.compare.length >= MAX_COMPARE) state.compare.shift();
    state.compare.push(id);
  }
  ecrireCompare();
  document.querySelectorAll(`[data-compare="${id}"]`).forEach((b) => {
    const on = state.compare.includes(id);
    b.setAttribute('aria-pressed', on);
    if (b.dataset.libelle !== undefined) b.innerHTML = libelleCompare(on, b.dataset.libelle === 'grand');
  });
}
const libelleCompare = (on, grand) => grand
  ? (on ? '✓ Dans le comparateur<small>toucher pour retirer</small>' : 'COMPARER !<small>+1 candidat dans le match</small>')
  : (on ? '✓ Ajouté' : '+ Comparer');

const parId = (id) => state.data.candidats.find((c) => c.id === id);
const bordDe = (c) => state.data.bords.find((b) => b.id === c.bord);
// Élision : « d'Édouard Philippe », « de Marine Le Pen »
const de = (n) => (/^[aeiouyàâäéèêëîïôöùûü]/i.test(n) ? `d'${n}` : `de ${n}`);
const nbProps = (c) => Object.values(c.propositions || {}).reduce((n, l) => n + l.length, 0);
const ordreBord = (c) => state.data.bords.findIndex((b) => b.id === c.bord);
// Candidats « principaux » : ceux qui ont au moins 3 mesures sourcées (pages duel générées pour eux)
const estPrincipal = (c) => nbProps(c) >= 3;
const principaux = () => candidatsTries().filter(estPrincipal);
// Ordre du site : une seule règle, pour tous et partout. L'ordre du fichier de données n'intervient jamais, égalités
// comprises. scripts/build-site.mjs lit cet ordre ici (scripts/lib-calculs.mjs), il n'en garde pas de copie.
const REGLE_ORDRE = 'De la gauche vers la droite\u00a0; dans un même bord, par ordre alphabétique du nom.';
// Le nom tel qu'il s'affiche, particule comprise (« de … » est à D, « Le … » à L), sans accents ni majuscules ; trait
// d'union et apostrophe valent une espace. Comparaison par unités de code : le résultat ne dépend pas du navigateur.
const cleNom = (s) => norm(s).replace(/[-'’\s]+/g, ' ');
const comparerTextes = (a, b) => { const [x, y] = [cleNom(a), cleNom(b)]; return x < y ? -1 : x > y ? 1 : 0; };
const comparerCandidats = (a, b) => ordreBord(a) - ordreBord(b) || comparerTextes(a.nom, b.nom) || comparerTextes(a.prenom, b.prenom) || (a.id < b.id ? -1 : 1);
// Trié une fois par chargement (presque toutes les vues et tous les calculs partent d'ici) ; chacun reçoit sa copie.
let tri = { source: null, liste: [] };
function candidatsTries() {
  const source = state.data.candidats;
  if (tri.source !== source) tri = { source, liste: [...source].sort(comparerCandidats) };
  return [...tri.liste];
}
// Personnes sans fiche (anciens prétendants, pressentis) : un seul champ « Prénom Nom », même ordre alphabétique du nom
const comparerNomsComplets = (a, b) => { const nom = (s) => s.slice(s.indexOf(' ') + 1); return comparerTextes(nom(a), nom(b)) || comparerTextes(a, b); };
// Ordre canonique d'un duel : l'ordre du site
const duelIds = (a, b) => [a, b].sort(comparerCandidats).map((c) => c.id);
const lienDuel = (a, b) => URLS.duel(...duelIds(a, b));
// Candidats du comparateur, dans l'ordre du site : un même choix donne la même page à tout le monde. state.compare garde
// l'ordre des clics, qui ne sert qu'à basculerCompare (quand le comparateur est plein, le premier choisi sort).
const choisisTries = () => state.compare.map(parId).filter(Boolean).sort(comparerCandidats);
const lienChoisis = () => URLS.comparer(choisisTries().map((c) => c.id));

// ---------- Photos (Wikipédia / Wikimedia Commons) ----------
const PHOTO_TTL = 7 * 86400000;
const enCours = new Map();
function photoCache(wiki) {
  try {
    const v = JSON.parse(localStorage.getItem('photo:' + wiki) || 'null');
    if (v && Date.now() - v.t < PHOTO_TTL) return v.u;
  } catch { /* ignore */ }
  return undefined;
}
async function photoWiki(wiki) {
  const cache = photoCache(wiki);
  if (cache !== undefined) return cache;
  if (enCours.has(wiki)) return enCours.get(wiki);
  const p = fetch(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wiki)}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((j) => {
      const u = j?.thumbnail?.source ? j.thumbnail.source.replace(/\/\d+px-/, '/400px-') : null;
      // On ne met en cache que les réponses valides (pas les erreurs réseau / 429)
      try { localStorage.setItem('photo:' + wiki, JSON.stringify({ u, t: Date.now() })); } catch { /* ignore */ }
      return u;
    })
    .catch(() => null);
  enCours.set(wiki, p);
  return p;
}
function hydraterPhotos(root = document) {
  root.querySelectorAll('.avatar[data-wiki]:not([data-ok])').forEach(async (el) => {
    el.dataset.ok = '1';
    const url = await photoWiki(el.dataset.wiki);
    if (!url) return;
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { el.querySelector('.avatar__init')?.remove(); el.prepend(img); };
    img.src = url;
  });
}

function avatar(c, taille = '') {
  const init = (c.prenom[0] + c.nom.replace(/^(Le |La |De )/i, '')[0]).toUpperCase();
  const img = c.photo
    ? `<img src="${esc(lien(c.photo))}" alt="${esc(`${c.prenom} ${c.nom}`)}" width="${taille === 'xl' ? 128 : taille === 'sm' ? 44 : 76}" height="${taille === 'xl' ? 128 : taille === 'sm' ? 44 : 76}" loading="${taille === 'xl' ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">`
    : `<svg class="avatar__silhouette" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="38" r="19"/><path d="M14 100c2-24 17-36 36-36s34 12 36 36z"/></svg><span class="avatar__init avatar__init--petit">${esc(init)}</span>`;
  const wiki = !c.photo && c.wiki ? ` data-wiki="${esc(c.wiki)}"` : '';
  return `<span class="avatar ${taille ? 'avatar--' + taille : ''}" style="${styleCouleur(c)}"${wiki} role="img" aria-label="Photo de ${esc(c.prenom + ' ' + c.nom)}">${img}</span>`;
}

// ---------- Thèmes : une couleur et un pictogramme par thème ----------
// La couleur code le THÈME, jamais un parti. Seule définition : data/candidats.json (themes[].couleur), publiée en
// variables CSS --t-<id> dans <style id="couleurs-themes"> (écrit dans chaque page générée, réécrit au chargement).
// scripts/check-data.mjs vérifie le format et le contraste du texte encre (#121212) : 4,5:1 au moins.
const COULEUR_THEME_REPLI = '#FFFFFF';
const couleurValide = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
function publierCouleursThemes() {
  const css = `:root{${state.data.themes.filter((t) => /^[a-z0-9-]+$/.test(t.id))
    .map((t) => `--t-${t.id}:${couleurValide(t.couleur) ? t.couleur : COULEUR_THEME_REPLI}`).join(';')}}`;
  let el = document.getElementById('couleurs-themes');
  if (!el) {
    el = document.createElement('style');
    el.id = 'couleurs-themes';
    document.head.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;
}
const styleTheme = (t) => (t ? `--t:var(--t-${t.id}, ${COULEUR_THEME_REPLI})` : '');
// Pictogrammes maison (trait encre épais, comme le reste du site), à la place des emoji, mal affichés sur certains
// navigateurs. Grille 24 × 24 ; « f » : forme remplie de blanc. Un thème sans pictogramme reçoit un rond neutre.
const PICTOS = {
  economie: '<circle class="f" cx="12" cy="12" r="9"/><path d="M15.4 8.4a4.4 4.4 0 1 0 0 7.2"/><path d="M7 10.6h6.2M7 13.4h6.2"/>',
  travail: '<rect class="f" x="3" y="7.5" width="18" height="12.5" rx="2"/><path d="M9 7.5V5.6C9 4.7 9.7 4 10.6 4h2.8c.9 0 1.6.7 1.6 1.6v1.9"/><path d="M3 12.8h18"/><path d="M12 11.6v2.4"/>',
  'pouvoir-achat': '<path class="f" d="M6.2 7h14.3l-2 7.5H8z"/><path d="M2.5 4h3l2.6 11.2"/><circle cx="9.5" cy="19.2" r="1.7"/><circle cx="17" cy="19.2" r="1.7"/>',
  ecologie: '<path class="f" d="M5 19.5C4.3 11 9.5 4.8 20 4.2c.3 10.3-5.3 15.6-15 15.3z"/><path d="M5 19.5c3.2-4.6 6.6-7.6 10.4-9.6"/>',
  immigration: '<rect class="f" x="5" y="2.8" width="14" height="18.4" rx="2"/><circle cx="12" cy="10.2" r="3.6"/><path d="M8.4 10.2h7.2"/><path d="M8.5 17.2h7"/>',
  securite: '<path class="f" d="M12 2.8l7.6 3v5.6c0 4.7-3.2 8.4-7.6 9.8-4.4-1.4-7.6-5.1-7.6-9.8V5.8z"/><path d="M8.6 12.2l2.4 2.4 4.4-4.6"/>',
  sante: '<rect class="f" x="3.2" y="3.2" width="17.6" height="17.6" rx="4.5"/><path d="M12 7.6v8.8M7.6 12h8.8"/>',
  education: '<path class="f" d="M2.2 9.4L12 4.8l9.8 4.6L12 14z"/><path d="M6.4 11.4v4.8c3.2 2.4 8 2.4 11.2 0v-4.8"/><path d="M21.8 9.4v5.4"/>',
  europe: '<circle class="f" cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9s1.3-6.4 3.9-9z"/>',
  institutions: '<path class="f" d="M2.8 9.2L12 3.8l9.2 5.4z"/><path d="M5.6 10.6v7M10 10.6v7M14 10.6v7M18.4 10.6v7"/><path d="M3 20.2h18"/>',
};
const PICTO_REPLI = '<circle class="f" cx="12" cy="12" r="7.5"/>';
const picto = (t, classe = '') => `<svg class="picto${classe ? ` ${classe}` : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PICTOS[t?.id] || PICTO_REPLI}</svg>`;
// Pastille de thème : pictogramme et libellé sur la couleur du thème (lien vers la page du thème par défaut)
function pastilleTheme(t, { lien = true, libelle = t.label, classe = '' } = {}) {
  const corps = `${picto(t)}<span>${esc(libelle)}</span>`;
  const cl = `theme-pastille${classe ? ` ${classe}` : ''}`;
  return lien ? `<a class="${cl}" href="${URLS.theme(t.id)}" style="${styleTheme(t)}">${corps}</a>` : `<span class="${cl}" style="${styleTheme(t)}">${corps}</span>`;
}
// Questions de la grille (data/francevote.json) rattachées aux thèmes du site : table explicite themes[].grille de
// data/candidats.json (une proposition peut servir à plusieurs thèmes). Un identifiant inconnu est ignoré.
const themeDeProposition = (pid) => state.data.themes.find((t) => t.grille?.includes(pid)) || null;
// Groupe de la grille (thème France-Vote, ex. « social ») : couleur du thème du site de sa première proposition
const themeDeGroupeGrille = (tid) => themeDeProposition(FV()?.propositions?.find((p) => p.theme === tid)?.id);
const themeDEnjeu = (eid) => themeDeProposition(ENJEU_VERS_PROP[eid]);
const questionsDuTheme = (t) => {
  const props = new Map((FV()?.propositions || []).map((p) => [p.id, p]));
  return (t.grille || []).map((id) => props.get(id)).filter(Boolean);
};

const tagProgramme = (c) => ({
  complet: '<span class="tag tag--complet">Programme publié</span>',
  partiel: '<span class="tag tag--partiel">Programme partiel</span>',
}[c.programme] || '<span class="tag tag--non">Programme à venir</span>');
const pastilleParti = (c) => `<span class="parti" style="${styleCouleur(c)}">${esc(c.partiCourt)}</span>`;
// Lien contextuel vers la Méthodo. Compact : un « ? » visible ; le texte complet est lu par les
// lecteurs d'écran et affiché au survol (le « ? » visible fait partie du nom du lien).
const lienMethodo = (ancre) => `${URLS.methodo()}#${ancre}`;
const aide = (ancre, texte) => `<a class="aide" href="${lienMethodo(ancre)}" title="${esc(texte)}"><span class="vh">${esc(texte.replace(/\s*\?$/, ''))}</span> ?</a>`;
const aideTexte = (ancre, texte = 'Comment c\'est calculé ?') => `<a class="aide-texte" href="${lienMethodo(ancre)}">${esc(texte)}</a>`;

// ---------- Sources : lien, ou citation sans lien quand le document n'est plus en ligne ----------
// data/liens-relus.json est écrit à la main, après relecture. Seule cette décision change l'affichage : un constat
// du robot (data/liens-controle.json) ne retire jamais un lien. Même règle pour tous les candidats. La position
// reste, et les calculs ne bougent pas : estSourcee() ne regarde pas ce fichier.
const MENTION_PERDUE = 'document plus en ligne à cette adresse';
const relu = (url) => state.liensRelus?.adresses?.[url] || null;
const estPerdue = (url) => relu(url)?.decision === 'perdue';
// « Titre », éditeur, date. Ce que publie la source elle-même (France-Vote, position relevée, chiffre de référence)
// passe d'abord ; sinon la citation relevée à la relecture. Un titre ou une date inconnus ne sont pas affichés.
function citation(url, src) {
  const c = relu(url)?.citation || {};
  const titre = src?.titre || c.titre, date = src?.date || c.date;
  let editeur = src?.editeur || c.editeur;
  if (!editeur) try { editeur = new URL(url).hostname.replace(/^www\./, ''); } catch { /* adresse invalide : rien */ }
  return [titre && (/«/.test(titre) ? titre : `«\u00a0${titre}\u00a0»`), editeur, date && dateFr(String(date))].filter(Boolean).join(', ');
}
// Tout lien vers une source passe par ici.
//   src : { titre, editeur, date } si la source les publie ; attrs : attributs du lien ;
//   notes : forme compacte (case de tableau), la citation est reportée sous le bloc.
function sourceHtml(url, contenu, { src = null, classe = 'source', attrs = '', prefixe = 'source&nbsp;: ', notes = null } = {}) {
  if (!estPerdue(url)) return `<a${classe ? ` class="${classe}"` : ''} href="${esc(url)}" target="_blank" rel="noopener"${attrs}>${contenu}</a>`;
  if (notes) return `<span class="source-perdue">${MENTION_PERDUE}</span>${notes.appel(url, src)}`;
  return `<span class="source-perdue">${prefixe}${esc(citation(url, src))} — ${MENTION_PERDUE}</span>`;
}
// Notes d'un tableau ou d'une question : un numéro par document, cité une seule fois dessous.
// bloc() s'écrit après les cases, qui attribuent les numéros.
function notesPerdues() {
  const docs = new Map();
  return {
    appel(url, src) {
      if (!docs.has(url)) docs.set(url, src);
      return `<sup class="appel-note"><span class="vh"> note </span>${[...docs.keys()].indexOf(url) + 1}</sup>`;
    },
    bloc: () => (docs.size ? `<ol class="notes-perdues">${[...docs].map(([url, src]) => `<li>${sourceHtml(url, '', { src })}</li>`).join('')}</ol>` : ''),
  };
}

// Méthodo : tous les documents perdus, avec l'adresse en texte et les fiches qui les citent
function documentsPerdus() {
  const docs = Object.keys(state.liensRelus?.adresses || {}).filter(estPerdue).map((url) => {
    let src = null;
    const cites = candidatsTries().filter((c) => {
      const publiees = Object.values(fvDe(c)?.sources || {}).filter((s) => s?.url === url);
      src ||= publiees[0];
      return publiees.length || [...(c.sources || []), ...Object.values(c.positions || {}).map((p) => p?.source), ...Object.values(c.propositions || {}).flat().map((p) => p.source)].includes(url);
    });
    const anciens = (state.data.retires || []).filter((r) => {
      const s = [...r.sources, r.ralliement?.source].find((x) => x?.url === url);
      src ||= s;
      return s;
    }).map((r) => r.nom);
    return { url, texte: citation(url, src), cites, anciens };
  }).sort((a, b) => a.texte.localeCompare(b.texte, 'fr'));
  if (!docs.length) return '<p>Aucun document perdu à ce jour.</p>';
  return `<p>${docs.length > 1 ? `Les ${docs.length} documents concernés` : 'Le document concerné'} à ce jour&nbsp;:</p>
      <ul class="documents-perdus">${docs.map((x) => `<li>${esc(x.texte)}${x.cites.length ? ` (fiche${x.cites.length > 1 ? 's' : ''} ${x.cites.map((c) => esc(de(`${c.prenom} ${c.nom}`))).join(', ')})` : ''}${x.anciens.length ? ` (rubrique « Ils ne sont plus en lice » : ${x.anciens.map(esc).join(', ')})` : ''}<br><code>${esc(x.url)}</code></li>`).join('')}</ul>`;
}

// ---------- Chiffres de référence (data/reference.json) ----------
// « Aujourd'hui : … » : la situation actuelle, tirée d'une source officielle, à côté des mesures qui portent
// sur le même objet. Le rattachement est explicite (table « rattachements » du fichier, revue à la main) :
// aucune détection de mots. Même présentation pour tous les candidats : valeur, date, source, rien d'autre.
const REF = () => state.reference;
const indicateurRef = (id) => REF()?.indicateurs?.find((i) => i.id === id) || null;
const nombreFr = (v, dec = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const valeurRef = (i) => (typeof i.valeur === 'number' ? `${nombreFr(i.valeur, i.decimales ?? 0)}${i.unite ? ` ${i.unite}` : ''}` : String(i.valeur));
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
// Date de la donnée, lisible : « depuis le 1er décembre 2026 », « fin du 2e trimestre 2026 », « en 2025 », « fin 2024 »
function quandRef(i) {
  if (i.periodeLibelle) return i.periodeLibelle;
  if (i.nature === 'legal') return i.dateEffet ? `depuis le ${dateFr(i.dateEffet).replace(/^1 /, '1er ')}` : '';
  const p = String(i.periode || '');
  const fin = i.nature === 'stock';
  let m;
  if ((m = p.match(/^(\d{4})-Q([1-4])$/))) return `${fin ? 'fin du' : 'au'} ${m[2] === '1' ? '1er' : `${m[2]}e`} trimestre ${m[1]}`;
  if ((m = p.match(/^(\d{4})-(\d{2})$/))) return `${fin ? 'fin' : 'en'} ${MOIS_FR[+m[2] - 1]} ${m[1]}`;
  if (/^\d{4}$/.test(p)) return `${fin ? 'fin' : 'en'} ${p}`;
  return dateFr(p);
}
const sourceRefCourte = (i) => i.source.editeur.replace(/\s*\(.*\)$/, '').replace(/\.gouv\.fr$/, '');
const infobulleRef = (i) => `${i.libelle} : ${valeurRef(i)}${i.complement ? ` (${i.complement})` : ''}, ${quandRef(i)}${i.provisoire ? ', donnée provisoire' : ''}. ${i.precision} Source : ${i.source.editeur}, « ${i.source.titre} », licence ${i.source.licence}.`;
const lienSourceRef = (i) => sourceHtml(i.source.url, `${esc(sourceRefCourte(i))} ↗`, { src: i.source, classe: 'ref__source', attrs: ` title="${esc(infobulleRef(i))}"` });
// Une ligne « Aujourd'hui : … » pour une liste d'indicateurs (ids inconnus ignorés). sombre : sur fond noir.
function ligneRef(ids, { sombre = false } = {}) {
  const inds = [...new Set(ids || [])].map(indicateurRef).filter(Boolean);
  if (!inds.length) return '';
  const item = (i) => `<span class="ref__item">${esc(i.libelle)}&nbsp;: <b>${esc(valeurRef(i))}</b>${i.complement ? ` <span class="ref__compl">(${esc(i.complement)})</span>` : ''}, <span class="ref__quand">${esc(quandRef(i))}${i.provisoire ? ', provisoire' : ''}</span> · ${lienSourceRef(i)}</span>`;
  return `<p class="ref${inds.length === 1 ? ' ref--un' : ''}${sombre ? ' ref--sombre' : ''}"><span class="ref__tete">Aujourd'hui&nbsp;: ${aide('chiffres-reference', 'D\'où viennent les chiffres « Aujourd\'hui » ?')}</span> ${inds.map(item).join(' ')}</p>`;
}
// Méthodo : sources regroupées par éditeur, et indicateurs selon leur mode de mise à jour
function refSources() {
  const groupes = new Map();
  for (const i of REF()?.indicateurs || []) {
    const cle = `${i.source.editeur}|${i.source.licence}`;
    if (!groupes.has(cle)) groupes.set(cle, { editeur: i.source.editeur, licence: i.source.licence, items: [] });
    groupes.get(cle).items.push(i);
  }
  return [...groupes.values()];
}
const refParType = (type) => (REF()?.indicateurs || []).filter((i) => (
  type === 'auto' ? i.auto : type === 'legal' ? i.nature === 'legal' : type === 'controle' ? i.controle : !i.auto && i.nature !== 'legal'
)).map((i) => i.libelle[0].toLowerCase() + i.libelle.slice(1).replace(/^smic/i, 'SMIC'));
const refsMesure = (c, p) => (c && p ? REF()?.rattachements?.[c.id]?.mesures?.[p.titre] : null) || [];
const refsPosition = (c, enjeu) => REF()?.rattachements?.[c.id]?.positions?.[enjeu] || [];
// En-tête de ligne du comparateur : la valeur de référence de l'enjeu (même pour tous les candidats de la ligne)
function refEnTete(enjeu) {
  const inds = (REF()?.enjeux?.[enjeu] || []).map(indicateurRef).filter(Boolean);
  if (!inds.length) return '';
  return `<span class="ref-ligne"><span class="ref__tete">Aujourd'hui&nbsp;:</span> ${inds.map((i) => `<span class="ref-ligne__item"><b>${esc(valeurRef(i))}</b>${i.complement ? ` <span class="ref__compl">(${esc(i.complement)})</span>` : ''} ${lienSourceRef(i)}</span>`).join(' ')} ${aide('chiffres-reference', 'D\'où viennent les chiffres « Aujourd\'hui » ?')}</span>`;
}

// ---------- Vues ----------
function vueAccueil() {
  const d = state.data;
  const cands = d.candidats;
  const bq = blocBoussole('accueil', { etiquettes: true, table: false, large: true });
  const nonPlaces = sansBoussole();
  // Ordre de la page : la home s'ouvre sur la liste des candidats. Au-dessus, un moment de défilement court
  // (frise jusqu'au 1er tour, puis les candidats par bord), rendu en HTML complet à la génération.
  app.innerHTML = `
    <section class="hero">
      <span class="pill"><span class="dot-live"></span><span>1er tour · ${esc(dateFr(d.meta.election.tour1, { day: 'numeric', month: 'long' }))}</span></span>
      <h1>Alors comme ça, vous savez <span class="surligne-rose">pour qui voter</span>&nbsp;? <span class="surligne-noir">Comparons.</span></h1>
      <p class="chapo">Les programmes des <strong data-en-lice>${plur(nbEnLice(), 'candidat').replace(' ', '&nbsp;')} en lice</strong> pour l'élection présidentielle 2027, mesure par mesure, <strong>avec les sources</strong>. Choisissez <span class="chip-inline">2 à 4 candidats</span> et mettez-les face à face.</p>
      <p class="hero__raccourcis"><a class="hero__aller" href="#candidats">Aller aux candidats ↓</a>${bq ? ' <a href="#boussole-accueil">La boussole ↓</a>' : ''}</p>
    </section>

    <div class="moment">
      <div class="moment__fond" aria-hidden="true"></div>
      ${blocFrise()}
      ${blocBlocs()}
    </div>

    ${blocListeOfficielle()}

    ${blocVeille()}

    <section class="section" id="candidats" data-defile="entete">
      <h2 class="section-titre">Les candidats (${cands.length}) · <a href="${URLS.candidats()}">la liste complète des candidatures →</a></h2>
      <div class="spectre" aria-hidden="true">
        <div class="spectre__barre"></div>
        <div class="spectre__labels"><span>Gauche</span><span>Centre</span><span>Droite</span></div>
      </div>
      <p class="small regle-ordre">${LO() ? 'Les candidats de la liste officielle d\'abord. ' : ''}${REGLE_ORDRE}</p>
      <div class="filtres" role="group" aria-label="Filtrer par bord politique" id="filtres"></div>
      <div class="recherche">
        <input type="search" id="q" placeholder="Nom, parti…" aria-label="Rechercher un candidat" value="${esc(state.recherche)}">
        <div class="toggle" role="group" aria-label="Afficher">
          <button type="button" data-prog="0" aria-pressed="${!state.avecProgramme}">Tous</button>
          <button type="button" data-prog="1" aria-pressed="${state.avecProgramme}">Détaillés</button>
        </div>
      </div>
      <div class="grille" id="grille"></div>
    </section>
    <section class="section" aria-labelledby="titre-themes-accueil">
      <h2 class="section-titre" id="titre-themes-accueil">Thème par thème · <a href="${URLS.themes()}">tous les thèmes →</a></h2>
      <div class="themes-pastilles">${d.themes.map((t) => pastilleTheme(t)).join('')}</div>
    </section>
    ${bq ? `
    <section class="section carte" id="boussole-accueil" aria-labelledby="titre-bq-accueil">
      <h2 class="section-titre" id="titre-bq-accueil">La boussole des candidats ${aide('grille', 'Comment est calculée la boussole ?')}</h2>
      ${bq}
      <p class="mono small credit">Positions sourcées uniquement. ${nonPlaces.length ? `${plur(nonPlaces.length, 'candidat')} sans boussole, faute de ${SEUIL_BOUSSOLE} positions sourcées sur ${nbPropsGrille()}. ` : ''}<a href="${URLS.statistiques()}">Coordonnées et statistiques →</a> · ${aideTexte('grille')}</p>
    </section>` : ''}
    ${blocDuelsDuJour()}

    <section class="section carte">
      <h2 class="section-titre">En trois lignes</h2>
      <div class="etapes">
        <div class="etape"><span class="etape__num">1</span><div>Parcourez les candidats, classés de la <strong>gauche à la droite</strong>, avec la couleur de leur parti.</div></div>
        <div class="etape"><span class="etape__num">2</span><div>Ouvrez une fiche pour lire le <strong>programme détaillé</strong>, thème par thème, chaque mesure avec sa source.</div></div>
        <div class="etape"><span class="etape__num">3</span><div>Ajoutez-en jusqu'à 4 au comparateur et voyez <strong>qui propose quoi</strong>, côte à côte.</div></div>
      </div>
    </section>
    ${blocRetires()}`;

  renderFiltres();
  renderGrille();
  app.querySelector('#q').addEventListener('input', (e) => { state.recherche = e.target.value; renderGrille(); });
  app.querySelectorAll('[data-prog]').forEach((b) => b.addEventListener('click', () => {
    state.avecProgramme = b.dataset.prog === '1';
    app.querySelectorAll('[data-prog]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    renderGrille();
  }));
  activerBoussoles(app);
  activerDefilement();
  activerFond();
}

// ---------- Accueil : la frise jusqu'au 1er tour ----------
// Jalons : uniquement des dates officielles, toutes lues dans meta.election (data/candidats.json), seule source
// du calendrier : n'écrire aucune de ces dates dans ce fichier (check-data le refuse).
// Aucun événement de parti. Les jalons passés sortent de la frise, qui part toujours d'aujourd'hui.
const isoLocal = (dt = new Date()) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const joursEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

function jalonsFrise(auj = isoLocal()) {
  const e = state.data.meta.election;
  const officiels = [
    { id: 'cloture', date: e.clotureParrainages, libelle: 'Clôture des parrainages' },
    { id: 'tour1', date: e.tour1, libelle: '1<sup>er</sup> tour' },
    { id: 'tour2', date: e.tour2, libelle: '2<sup>nd</sup> tour' },
  ].filter((j) => /^\d{4}-\d{2}-\d{2}$/.test(j.date || '')).sort((a, b) => a.date.localeCompare(b.date));
  const avenir = officiels.filter((j) => j.date >= auj);
  // Après le 2nd tour : la frise montre les deux tours, passés.
  if (!avenir.length) return officiels.filter((j) => j.id !== 'cloture').map((j) => ({ ...j, passe: true }));
  const jalons = avenir[0].date === auj
    ? avenir.map((j, i) => (i ? j : { ...j, aujourdhui: true }))
    : [{ id: 'aujourdhui', date: auj, libelle: 'Aujourd\'hui', aujourdhui: true }, ...avenir];
  // Jour du 2nd tour : un seul jalon restant, on garde le précédent (passé) pour qu'il y ait un tracé
  const precedent = officiels.filter((j) => j.date < auj).pop();
  return jalons.length < 2 && precedent ? [{ ...precedent, passe: true }, ...jalons] : jalons;
}

function blocFrise() {
  const d = state.data;
  const e = d.meta.election;
  const cands = d.candidats;
  const auj = isoLocal();
  const jalons = jalonsFrise(auj);
  const debut = jalons[0].date;
  const total = Math.max(1, joursEntre(debut, jalons[jalons.length - 1].date));
  const pos = jalons.map((j) => +(joursEntre(debut, j.date) / total * 100).toFixed(2));
  // Date visée par le grand compte à rebours (lue par le contrôle de rendu, qui le compare à l'en-tête)
  const cible = auj < e.tour1 ? e.tour1 : auj <= e.tour2 ? e.tour2 : '';
  // J-N : le texte reste la vraie valeur (lecteurs d'écran, contrôles) ; l'animation 0 → N est une surimpression CSS
  const compte = (n) => `<span class="compte" data-n="${n}" data-prefixe="J-">J-${n}</span>`;
  const enTete = auj < e.tour1 ? `<div class="panneau__gros">${compte(joursAvant(e.tour1))}</div><div class="panneau__sous">avant le 1<sup>er</sup> tour · ${esc(dateFr(e.tour1))}</div>`
    : auj === e.tour1 ? `<div class="panneau__gros">Jour J</div><div class="panneau__sous">1<sup>er</sup> tour aujourd'hui · ${esc(dateFr(e.tour1))}</div>`
    : auj < e.tour2 ? `<div class="panneau__gros">${compte(joursAvant(e.tour2))}</div><div class="panneau__sous">avant le 2<sup>nd</sup> tour · ${esc(dateFr(e.tour2))}</div>`
    : auj === e.tour2 ? `<div class="panneau__gros">Jour J</div><div class="panneau__sous">2<sup>nd</sup> tour aujourd'hui · ${esc(dateFr(e.tour2))}</div>`
    : `<div class="panneau__gros">2027</div><div class="panneau__sous">L'élection présidentielle a eu lieu les ${esc(dateFr(e.tour1, { day: 'numeric', month: 'long' }))} et ${esc(dateFr(e.tour2))}.</div>`;
  const items = jalons.map((j, i) => {
    const classes = ['frise__jalon', j.aujourdhui && 'frise__jalon--auj', j.passe && 'frise__jalon--passe', i % 2 && 'frise__jalon--bas',
      pos[i] < 12 && 'frise__jalon--debut', pos[i] > 88 && 'frise__jalon--fin'].filter(Boolean).join(' ');
    const l = i < jalons.length - 1 ? +(pos[i + 1] - pos[i]).toFixed(2) : 0;
    const quand = j.aujourdhui ? (j.id === 'aujourdhui' ? '' : 'Aujourd\'hui') : j.passe ? '' : `J-${joursAvant(j.date)}`;
    return `<li class="${classes}" style="--x:${pos[i]};--l:${l}" data-x="${pos[i]}" data-l="${l}">
        ${l ? '<span class="frise__fantome" aria-hidden="true"></span><span class="frise__troncon" aria-hidden="true"></span>' : ''}
        <span class="frise__point" aria-hidden="true"></span>
        <span class="frise__texte"><b class="frise__libelle">${j.libelle}</b> <time datetime="${j.date}">${esc(dateFr(j.date))}</time>${quand ? ` <span class="frise__j">${quand}</span>` : ''}</span>
      </li>`;
  }).join('');
  return `
    <section class="section" aria-labelledby="titre-frise">
      <div class="panneau frise" data-defile="frise" data-cible="${cible}">
        <div class="panneau__titre"><h2 class="frise__titre" id="titre-frise">${cible ? `Calendrier jusqu'au ${esc(dateFr(cible, { day: 'numeric', month: 'long' }))}` : 'Calendrier de l\'élection'}</h2><span class="live" aria-hidden="true">● LIVE</span></div>
        ${enTete}
        <div class="frise__axe">
          <ol class="frise__jalons">${items}</ol>
          <span class="frise__curseur" aria-hidden="true"></span>
        </div>
        <p class="frise__sources">Sources&nbsp;: <a href="${esc(e.source)}" target="_blank" rel="noopener">service-public.gouv.fr ↗</a> (tours), <a href="${URLS.signatures()}">page Signatures</a> (parrainages)</p>
        <hr>
        <p class="frise__chiffres"><span><b>${cands.length}</b> candidats</span> <span><b>${cands.filter((c) => nbProps(c) > 0).length}</b> avec propositions</span> <span><b>${cands.reduce((n, c) => n + nbProps(c), 0)}</b> mesures sourcées</span> <span><b>${d.themes.length}</b> thèmes</span> <a class="panneau__lien" href="${URLS.statistiques()}">Les candidats en chiffres →</a></p>
      </div>
    </section>`;
}

// ---------- Accueil : les candidats par bord politique ----------
// Neutralité : un candidat = une pastille de même taille, aucun sondage ni classement, ordre des bords
// tel que défini dans data/candidats.json (gauche → droite). « Hors clivage / divers » est rangé à part,
// hors de l'axe. Noms en texte simple (pas de lien) : la liste juste en dessous reste à une tabulation.
const BORD_HORS_AXE = 'autre';
// Couleur d'un bord : celle de son premier candidat dans l'ordre du fichier (data/candidats.json ne donne pas de
// couleur aux bords). Seule définition, utilisée par les filtres, les blocs, le survol des cartes et le fond WebGL
// (qui la lit dans --cb) : une même couleur partout, même après la publication de la liste officielle.
const couleurBord = (id) => state.data.candidats.find((c) => c.bord === id)?.couleur || '#cccccc';
// Pastilles des blocs : chacune arrive d'une direction différente (angle d'or), toutes de la même distance
// et au même rythme. Le mouvement ne dépend ni du bord, ni du rang, ni du nombre de candidats.
const RAYON_RASSEMBLEMENT = 46; // px
function blocBlocs() {
  const actifs = LO() ? candidatsTries().filter(officiel) : candidatsTries();
  const groupes = state.data.bords.map((b) => ({ b, cs: actifs.filter((c) => c.bord === b.id) })).filter((g) => g.cs.length);
  const axe = groupes.filter((g) => g.b.id !== BORD_HORS_AXE);
  const hors = groupes.filter((g) => g.b.id === BORD_HORS_AXE);
  let g = 0;
  const depart = () => { const a = g++ * 2.399963; return `--dx:${(Math.cos(a) * RAYON_RASSEMBLEMENT).toFixed(1)}px;--dy:${(Math.sin(a) * RAYON_RASSEMBLEMENT).toFixed(1)}px`; };
  const bloc = ({ b, cs }, classe = '') => `<li class="bloc${classe}" style="--cb:${esc(couleurBord(b.id))}">
      <span class="bloc__bande" aria-hidden="true"></span>
      <h3 class="bloc__nom">${esc(b.label)}</h3>
      <p class="bloc__nb"><b class="compte" data-n="${cs.length}">${cs.length}</b> <span class="bloc__unite">${cs.length > 1 ? 'candidats' : 'candidat'}</span></p>
      <span class="bloc__pastilles" aria-hidden="true">${cs.map((c) => `<span class="pastille" style="background:${esc(c.couleur)};${depart()}"></span>`).join('')}</span>
      <ul class="bloc__cands">${cs.map((c) => `<li>${esc(c.nom)}</li>`).join('')}</ul>
    </li>`;
  return `
    <section class="section carte blocs" aria-labelledby="titre-blocs" data-defile="blocs">
      <h2 class="section-titre" id="titre-blocs">Les ${plur(actifs.length, 'candidat')}${LO() ? ' officiels' : ''} par bord politique</h2>
      <p class="blocs__sens mono" aria-hidden="true"><span>← Gauche</span><span>Droite →</span></p>
      <ol class="blocs__axe" style="--nb:${axe.length}">${axe.map((g) => bloc(g)).join('')}</ol>
      ${hors.length ? `<ul class="blocs__hors">${hors.map((g) => bloc(g, ' bloc--hors')).join('')}</ul>` : ''}
      <p class="mono small credit">${REGLE_ORDRE} Ni sondage ni classement&nbsp;: un candidat, une pastille. ${aideTexte('neutralite', 'Pourquoi cet ordre ?')}</p>
    </section>`;
}

// ---------- Accueil : le défilement ----------
// Porté de la trajectoire de SELENE (Scrolltide, motif « drawn path ») : la frise se dessine tronçon par
// tronçon avec la progression du défilement, un repère sur la tête du trait, puis les blocs se mettent en place.
// Différences avec le modèle : pas de Lenis (aucune dépendance), pas d'épinglage (la liste des candidats suit
// sans scène à traverser), une seule boucle déclenchée par le défilement (lecture des positions, puis écriture
// de variables CSS). Le HTML généré est l'état final : sans JavaScript ou avec prefers-reduced-motion,
// tout est dessiné et à sa place (voir css/style.css, classe « js » posée par templates/page.html).
// Fenêtres : haut de l'élément en fraction de la hauteur d'écran au début et à la fin du mouvement.
const FENETRES = { frise: [0.62, 0.12], blocs: [0.95, 0.4], entete: [1, 0.55] };
const DUREE_COMPTE = 900; // ms
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const mouvementPermis = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: no-preference)').matches;
let ecouteDefilement = false;
let demandeDefilement = 0;

function dessinerFrise(el, p) {
  const jalons = [...el.querySelectorAll('.frise__jalon')];
  const n = jalons.length - 1;
  const u = p * Math.max(1, n);
  let tete = 0, rang = 0;
  jalons.forEach((li, i) => {
    // Un jalon s'allume quand le tracé l'atteint à l'écran (98 % du tronçon qui y mène, après lissage)
    li.classList.toggle('atteint', i === 0 || easeOutCubic(clamp01(u - (i - 1))) >= 0.98);
    if (i >= n) return;
    const k = easeOutCubic(clamp01(u - i));
    li.style.setProperty('--k', k.toFixed(4));
    if (u >= i) { tete = +li.dataset.x + +li.dataset.l * k; rang = i + k; }
  });
  // --tete : position à l'échelle du temps (frise horizontale) ; --rang : position par jalon (frise verticale du
  // téléphone, où les jalons sont à intervalles réguliers), en fraction de la hauteur de la liste des jalons.
  el.style.setProperty('--tete', tete.toFixed(2));
  el.style.setProperty('--rang', (rang / (n + 1)).toFixed(4));
}

function majDefilement() {
  demandeDefilement = 0;
  const vh = window.innerHeight || 1;
  const els = [...document.querySelectorAll('.anime[data-defile]')];
  const hauts = els.map((el) => el.getBoundingClientRect().top); // toutes les lectures, puis toutes les écritures
  // Compteurs : départ dès que le plus haut des compteurs pas encore lancés entre dans l'écran (compter() lance tous
  // ceux de l'élément) : aucun compteur à 0 n'est jamais visible à l'arrêt. (Le plus haut n'est pas toujours le
  // premier : un nom de bord sur deux lignes descend le chiffre de son bloc.)
  const comptes = els.map((el) => Math.min(Infinity, ...[...el.querySelectorAll('.compte:not(.compte--parti)')].map((c) => c.getBoundingClientRect().top)));
  els.forEach((el, i) => {
    if (comptes[i] < vh) compter(el);
    const [debut, fin] = FENETRES[el.dataset.defile] || FENETRES.blocs;
    const p = clamp01((debut * vh - hauts[i]) / ((debut - fin) * vh));
    if (el.dataset.p === p.toFixed(3)) return;
    el.dataset.p = p.toFixed(3);
    if (el.dataset.defile === 'frise') dessinerFrise(el, p);
    else if (el.dataset.defile === 'entete') el.style.setProperty('--pe', easeOutCubic(p).toFixed(4));
    else placerBlocs(el, p);
  });
}

// Blocs : même mouvement, au même moment, pour tous les blocs (pas de décalage : l'ordre gauche → droite ne doit
// pas devenir un ordre d'apparition). Les pastilles se rassemblent dans leur bloc (css/style.css, --dx/--dy).
function placerBlocs(el, p) {
  const k = easeOutCubic(p).toFixed(4);
  el.querySelectorAll('.bloc').forEach((b) => b.style.setProperty('--kb', k));
}

// Compteurs (J-N de la frise, nombre de candidats par bloc) : 0 → N une seule fois, en moins d'une seconde, à
// l'entrée dans l'écran. Pas piloté par le défilement : un défilement arrêté à mi-course n'affiche jamais un
// nombre faux. Le texte du DOM garde la vraie valeur ; seule une surimpression CSS (--nv) est animée.
function compter(el, { immediat = false } = {}) {
  const cs = [...el.querySelectorAll('.compte:not(.compte--parti)')];
  if (!cs.length) return;
  cs.forEach((c) => c.classList.add('compte--parti'));
  const fin = () => cs.forEach((c) => { c.classList.add('compte--fini'); c.style.removeProperty('--nv'); });
  if (immediat) return fin();
  const t0 = performance.now();
  const pas = (t) => {
    const k = easeOutCubic(clamp01((t - t0) / DUREE_COMPTE));
    cs.forEach((c) => c.style.setProperty('--nv', Math.round(+c.dataset.n * k)));
    if (k < 1) requestAnimationFrame(pas); else fin();
  };
  requestAnimationFrame(pas);
}

// Arrivée de la liste : les cartes visibles entrent en cascade légère, par rangée (pas par candidat), une seule
// fois par visite, en 400 ms au plus. Par défaut les cartes sont visibles : rien n'attend l'observateur.
let cascadeFaite = false;
let ioCascade = null;
let ioCompteurs = null;
const PAS_CASCADE = 45; // ms entre deux rangées
const RANGEES_CASCADE = 3;
function activerCascade() {
  const grille = document.getElementById('grille');
  if (cascadeFaite || !grille || typeof IntersectionObserver !== 'function') return;
  ioCascade?.disconnect(); // la home peut être re-rendue (réhydratation) : un seul observateur, sur la grille actuelle
  const io = ioCascade = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    cascadeFaite = true;
    const vh = innerHeight;
    const cartes = [...grille.querySelectorAll('.cand')].map((c) => ({ c, r: c.getBoundingClientRect() })).filter(({ r }) => r.top < vh && r.bottom > 0);
    const rangees = [...new Set(cartes.map(({ r }) => Math.round(r.top)))].sort((a, b) => a - b);
    cartes.forEach(({ c, r }) => {
      const n = rangees.indexOf(Math.round(r.top));
      if (n >= RANGEES_CASCADE) return;
      c.style.setProperty('--retard', `${n * PAS_CASCADE}ms`);
      c.classList.add('cand--entree');
      c.addEventListener('animationend', () => { c.classList.remove('cand--entree'); c.style.removeProperty('--retard'); }, { once: true });
    });
  }, { rootMargin: '0px 0px -12% 0px' });
  io.observe(grille);
}

// Fond WebGL du moment (js/fond.js) : chargé à la demande, seulement sur la home, si le mouvement est permis.
// Sans WebGL, appareil lent ou erreur : le fond CSS statique de .moment__fond reste en place.
let arretFond = null;
function activerFond() {
  const cadre = document.querySelector('.moment__fond');
  if (!cadre || typeof matchMedia !== 'function') return; // (DOM simulé de la génération : rien)
  const raison = !mouvementPermis() ? 'mouvement-reduit' : typeof IntersectionObserver !== 'function' || typeof ResizeObserver !== 'function' ? 'navigateur' : '';
  if (raison) { cadre.dataset.fond = 'repli'; cadre.dataset.raison = raison; return; }
  const version = document.querySelector('script[src*="js/app.js"]')?.src.match(/[?&]v=([\w-]+)/)?.[1] || '';
  import(lien(`js/fond.js${version ? `?v=${version}` : ''}`))
    .then((m) => { arretFond?.(); arretFond = m.demarrer(cadre); })
    .catch(() => { cadre.dataset.fond = 'repli'; cadre.dataset.raison = 'chargement'; });
}

function activerDefilement() {
  const els = document.querySelectorAll('[data-defile]');
  if (!els.length || !mouvementPermis()) return;
  // Première pose sans transition (sinon le trait repartirait de zéro après la réhydratation de la page).
  // Un élément déjà dépassé à l'arrivée (lien direct vers #candidats, rechargement) affiche ses compteurs finaux.
  els.forEach((el) => {
    el.classList.add('anime', 'anime--pose');
    if (el.getBoundingClientRect().bottom < 0) compter(el, { immediat: true });
  });
  majDefilement();
  requestAnimationFrame(() => requestAnimationFrame(() => els.forEach((el) => el.classList.remove('anime--pose'))));
  // Filet de sécurité des compteurs : un décalage de mise en page (polices, photos) peut amener un compteur dans
  // l'écran sans événement de défilement. L'observateur le voit et lance le comptage.
  if (typeof IntersectionObserver === 'function') {
    ioCompteurs?.disconnect();
    ioCompteurs = new IntersectionObserver((entrees) => entrees.forEach((e) => {
      if (!e.isIntersecting) return;
      const el = e.target.closest('[data-defile]');
      if (!el) return;
      el.querySelectorAll('.compte').forEach((c) => ioCompteurs.unobserve(c));
      compter(el);
    }));
    els.forEach((el) => el.querySelectorAll('.compte:not(.compte--parti)').forEach((c) => ioCompteurs.observe(c)));
  }
  activerCascade();
  // « Aller aux candidats » pulse 3 fois au plus (moins de 5 s) et s'arrête au premier défilement
  const aller = document.querySelector('.hero__aller');
  aller?.classList.add('appel');
  if (ecouteDefilement) return;
  ecouteDefilement = true;
  const planifier = () => {
    document.querySelector('.hero__aller.appel')?.classList.remove('appel');
    if (!demandeDefilement) demandeDefilement = requestAnimationFrame(majDefilement);
  };
  addEventListener('scroll', planifier, { passive: true });
  addEventListener('resize', planifier);
}

function blocVeille() {
  const v = state.veille;
  if (!v?.nouveaux?.length) return '';
  return `<section class="section alerte" role="status">
    <b>VEILLE AUTO</b> — ${plur(v.nouveaux.length, 'nouvelle candidature détectée', 'nouvelles candidatures détectées')}, en cours de vérification :
    ${(v.details || v.nouveaux.map((nom) => ({ nom, sources: ['Wikipédia'] }))).map((d) => `${esc(d.nom)} <span class="small">(${esc(d.sources.join(', '))})</span>`).join(', ')}.</section>`;
}

function renderFiltres() {
  const el = document.getElementById('filtres');
  const presents = new Set(state.data.candidats.map((c) => c.bord));
  const bords = state.data.bords.filter((b) => presents.has(b.id));
  el.innerHTML = `<button class="filtre" type="button" data-bord="" aria-pressed="${!state.filtreBord}">Tous</button>` +
    bords.map((b) => `<button class="filtre" type="button" data-bord="${b.id}" aria-pressed="${state.filtreBord === b.id}"><span class="pastille" style="background:${esc(couleurBord(b.id))}"></span>${esc(b.label)}</button>`).join('');
  el.querySelectorAll('[data-bord]').forEach((btn) => btn.addEventListener('click', () => {
    state.filtreBord = btn.dataset.bord || null;
    el.querySelectorAll('[data-bord]').forEach((x) => x.setAttribute('aria-pressed', x === btn));
    renderGrille();
  }));
}

function renderGrille() {
  const q = norm(state.recherche);
  const liste = candidatsTries().sort((a, b) => (LO() ? (officiel(a) ? 0 : 1) - (officiel(b) ? 0 : 1) : 0)).filter((c) =>
    (!state.filtreBord || c.bord === state.filtreBord) &&
    (!state.avecProgramme || nbProps(c) > 0) &&
    (!q || norm(`${c.prenom} ${c.nom} ${c.parti} ${c.partiCourt}`).includes(q)));
  const el = document.getElementById('grille');
  el.innerHTML = liste.length ? liste.map(carteCandidat).join('') : '<p class="vide">Aucun candidat ne correspond.</p>';
  el.querySelectorAll('[data-compare]').forEach((b) => b.addEventListener('click', (e) => {
    basculerCompare(b.dataset.compare);
  }));
  hydraterPhotos(el);
}

function carteCandidat(c) {
  const on = state.compare.includes(c.id);
  const n = nbProps(c);
  return `<article class="cand" style="${styleCouleur(c)};--cb:${esc(couleurBord(c.bord))}">
    <div class="cand__bande"></div>
    <div class="cand__corps">
      ${avatar(c)}
      <div class="cand__infos">
        <a class="cand__nom" href="${URLS.candidat(c.id)}"><span class="cand__prenom">${esc(c.prenom)}</span>${esc(c.nom)}</a>
        <div class="meta-ligne">${pastilleParti(c)}<span class="tag">${esc(bordDe(c)?.label)}</span>${age(c.biographie?.naissance) ? `<span class="tag">${age(c.biographie.naissance)} ans</span>` : ''}</div>
      </div>
    </div>
    ${c.slogan ? `<p class="cand__slogan">« ${esc(c.slogan)} »</p>` : ''}
    ${collecteOuverte() ? `<div class="cand__parr">${barreParrainages(c.id, true)}</div>` : ''}
    <div class="cand__pied">
      ${tagOfficiel(c)}
      ${tagProgramme(c)}
      ${n ? `<span class="tag">${plur(n, 'mesure')}</span>` : ''}
      <button type="button" class="cand__ajout" data-compare="${c.id}" data-libelle="" aria-pressed="${on}" aria-label="Ajouter ${esc(c.nom)} au comparateur">${libelleCompare(on, false)}</button>
    </div>
  </article>`;
}

// Date de notre dernière modification des mesures ou des positions (scripts/lib-dates.mjs). Même phrase pour tous, sans
// couleur ni alerte d'ancienneté : ce serait un jugement. Date inconnue : aucune ligne, plutôt qu'une date supposée.
function ligneDateProgramme(c) {
  const jour = jourFr(c.programmeModifieLe);
  if (!jour) return '';
  return `<p class="small programme-date">Dernière modification de ce programme sur notre site&nbsp;: <time datetime="${esc(c.programmeModifieLe)}">${jour}</time>. Ce n'est pas la date des annonces de campagne. ${aideTexte('date-programme', 'Que veut dire cette date\u00a0?')}</p>`;
}

function vueCandidat(id) {
  const c = parId(id);
  if (!c) return vue404();
  const d = state.data;
  const on = state.compare.includes(c.id);
  const themes = d.themes.filter((t) => c.propositions?.[t.id]?.length);
  const positions = d.enjeux.filter((e) => c.positions?.[e.id]);

  app.innerHTML = `
    <a class="lien-retour" href="${URLS.accueil()}">← Tous les candidats</a>
    <article>
      <section class="carte fiche__tete" style="${styleCouleur(c)}">
        <div class="fiche__fond"></div>
        <div class="fiche__id">
          ${avatar(c, 'xl')}
          <h1>${esc(c.prenom)} ${esc(c.nom)}</h1>
          <div class="meta-ligne">
            <span class="parti" style="${styleCouleur(c)}">${esc(c.parti)}</span>
            <span class="tag">${esc(bordDe(c)?.label)}</span>
            ${tagOfficiel(c)}
            ${tagProgramme(c)}${aide('statut-programme', 'Que veut dire « programme publié, partiel ou à venir » ?')}
          </div>
          ${c.slogan ? `<p class="fiche__slogan">« ${esc(c.slogan)} »</p>` : ''}
          <p class="fiche__bio">${esc(c.bio)}</p>
          ${c.photoCredit ? `<p class="mono small">Photo : <a href="${esc(c.photoCredit)}" target="_blank" rel="noopener">Wikimedia Commons ↗</a></p>` : '<p class="mono small">Pas encore de photo libre de droits : elle sera ajoutée automatiquement dès qu\'elle existera.</p>'}
          <p class="mono small">${esc(c.statut[0].toUpperCase() + c.statut.slice(1))}${c.declaration ? ` le ${esc(dateFr(c.declaration))}` : ''}${c.site ? ` · ${sourceHtml(c.site, 'site officiel ↗', { classe: '', prefixe: 'site officiel&nbsp;: ' })}` : ''}</p>
          <div class="actions">
            <button type="button" class="btn btn--rouge" data-compare="${c.id}" data-libelle="grand" aria-pressed="${on}">${libelleCompare(on, true)}</button>
            <a class="btn" href="${URLS.comparer()}">Voir le comparateur →</a>
          </div>
        </div>
      </section>

      ${blocParrainagesFiche(c)}

      ${c.phares?.length ? `
      <section class="section carte">
        <h2 class="section-titre">Les mesures phares ${aide('phares', 'Comment sont choisies les mesures phares ?')}</h2>
        <div class="etapes">${c.phares.map((p, i) => `<div class="etape"><span class="etape__num">${i + 1}</span><div><strong>${esc(p)}</strong></div></div>`).join('')}</div>
      </section>` : ''}

      ${positions.length ? `
      <section class="section">
        <div class="panneau">
          <div class="panneau__titre"><span>EN UN COUP D'ŒIL ${aide('coup-d-oeil', 'D\'où viennent les résumés « en un coup d\'œil » ?')}</span></div>
          <hr>
          <div class="panneau__stats" style="grid-template-columns:1fr">
            ${positions.map((e) => `<div><span>${esc(e.label)} :</span> <b>${esc(c.positions[e.id].valeur)}</b> ${sourceHtml(c.positions[e.id].source, 'source ↗', { classe: 'source source--sombre' })}${ligneRef(refsPosition(c, e.id), { sombre: true })}</div>`).join('')}
          </div>
        </div>
      </section>` : ''}

      ${blocChiffresFiche(c)}

      ${blocBoussoleFiche(c)}

      <section class="section">
        <h2 class="section-titre">Le programme 2027 ${esc(de(`${c.prenom} ${c.nom}`))} ${aide('sources', 'D\'où viennent les mesures ?')}</h2>
        ${ligneDateProgramme(c)}
        ${themes.length ? themes.map((t, i) => `
          <details class="theme-bloc theme-bloc--couleur" style="${styleTheme(t)}" ${i < 2 ? 'open' : ''}>
            <summary>${picto(t)}${esc(t.label)} <span class="compte">${c.propositions[t.id].length}</span></summary>
            ${c.propositions[t.id].map((p) => prop(p, c)).join('')}
            <p class="theme-bloc__suite"><a href="${URLS.theme(t.id)}">${esc(t.label)}&nbsp;: tous les candidats →</a></p>
          </details>`).join('') : `
          <div class="alerte">Ce candidat n'a pas encore publié de programme détaillé. La fiche sera complétée automatiquement dès que des propositions seront annoncées.</div>`}
      </section>

      ${blocPositionsFiche(c)}

      ${blocDuels(c)}

      ${blocBio(c)}

      <section class="section alerte small">
        <b>SOURCES</b> — ${(c.sources || []).map((s) => sourceHtml(s, esc(new URL(s).hostname), { prefixe: '' })).join(' · ')}
        <br>${esc(d.meta.avertissement)}
      </section>
    </article>`;

  app.querySelectorAll('[data-compare]').forEach((b) => b.addEventListener('click', () => basculerCompare(b.dataset.compare)));
  activerBoussoles(app);
  hydraterPhotos(app);
}

// « En chiffres » sur la fiche : les statistiques de statsCandidat(), chacune avec sa définition.
function blocChiffresFiche(c) {
  const s = statsCandidat(c);
  const nom = `${c.prenom} ${c.nom}`;
  const tuile = (titre, ancre, question, valeur, detail = '') =>
    `<div class="chiffre"><dt>${titre} ${aide(ancre, question)}</dt><dd><b>${valeur}</b>${detail ? ` <span class="small">${detail}</span>` : ''}</dd></div>`;
  const g = s.grille;
  const nbG = g?.total || nbPropsGrille();
  const grille = !g || !g.sourcees ? ['Aucune', `aucune position sourcée sur ${nbG}${g?.indicatives ? ` (${plur(g.indicatives, 'lecture indicative', 'lectures indicatives')} de France-Vote, sans source, non comptée${g.indicatives > 1 ? 's' : ''})` : ''}`]
    : [`${g.sourcees}/${nbG}`, `positions sourcées : ${g.pourContre} pour ou contre, ${g.nuance} « nuancée, non tranchée ou absente »${g.indicatives ? ` ; ${plur(g.indicatives, 'lecture indicative', 'lectures indicatives')} de France-Vote, sans source, non comptée${g.indicatives > 1 ? 's' : ''}` : ''}`];
  const bq = s.boussole ? [`${coord(s.boussole.eco)} · ${coord(s.boussole.soc)}`, `économie · société, sur ${texteSourcees(g.sourcees)}, <a href="#boussole">voir la boussole ↓</a>`]
    : ['Non placé', esc(raisonSansBoussole(c))];
  const sansProche = `aucun candidat avec ${MIN_COMMUNES} positions sourcées en commun`;
  const proche = s.plusProche ? [`${esc(s.plusProche.x.nom)} · ${s.plusProche.p}&nbsp;%`, 'de proximité, sur leurs positions sourcées communes'] : ['—', sansProche];
  const d = s.desaccords;
  const desacc = d == null ? ['—', `il faut ${NB_VOISINS + 3} proximités calculables (${MIN_COMMUNES} positions sourcées en commun avec chaque candidat)`] : [d.length ? plur(d.length, 'proposition') : 'Aucune', `à l'inverse d'au moins 3 de ses ${NB_VOISINS} plus proches (positions sourcées)`];
  return `
      <section class="section carte" id="chiffres">
        <h2 class="section-titre">En chiffres ${aide('statistiques', 'Comment sont calculées ces statistiques ?')}</h2>
        <dl class="chiffres">
          ${tuile('Mesures relevées', 'stat-mesures', 'Que comptent les mesures relevées ?', s.mesures, `${s.mesures > 1 ? 'mesures sourcées' : 'mesure sourcée'} sur ce site, ${plur(s.themes, 'thème')} sur ${s.nbThemes}`)}
          ${tuile('Programme', 'statut-programme', 'Que veut dire le statut du programme ?', tagProgramme(c))}
          ${tuile(`Positions sourcées (grille des ${nbG})`, 'stat-grille', 'D\'où viennent les positions de la grille ?', ...grille)}
          ${tuile('Boussole', 'grille', 'Comment est calculée la boussole ?', ...bq)}
          ${tuile('Le plus proche', 'proximite', 'Comment est calculée la proximité ?', ...proche)}
          ${tuile('Désaccords avec ses plus proches', 'stat-desaccords', 'Que sont les désaccords avec ses plus proches ?', ...desacc)}
        </dl>
        ${d?.length ? `
        <details class="suite">
          <summary>Voir ${d.length > 1 ? `les ${d.length} propositions` : 'la proposition'}</summary>
          <ul class="liste-simple">${d.map(({ p, v, contre }) => `<li><strong>${esc(p.court)}</strong> : ${esc(nom)} ${chip(v)}, à l'inverse de ${contre.map((x) => esc(x.nom)).join(', ')}.</li>`).join('')}</ul>
        </details>` : ''}
        <p class="mono small credit">Des chiffres qui décrivent les données du site, pas une note du programme. Grille, boussole et proximités : positions sourcées uniquement. <a href="${URLS.statistiques()}">Tous les candidats en chiffres →</a></p>
      </section>`;
}

function blocBoussoleFiche(c) {
  if (!FV()) return '';
  const f = fvDe(c);
  const nom = `${c.prenom} ${c.nom}`;
  // Proximités : indépendantes de la boussole (au moins MIN_COMMUNES positions sourcées en commun).
  // Les plus éloignés ne reprennent jamais un des plus proches (liste courte quand peu de proximités sont calculables).
  const autres = f ? parProximite(c) : [];
  const lienAvec = (x) => (estPrincipal(c) && estPrincipal(x) ? lienDuel(c, x) : URLS.comparer(duelIds(c, x)));
  const ligneProche = ({ x, p }) => `<a class="proche" href="${lienAvec(x)}" style="${styleCouleur(x)}" data-proche="${x.id}" data-p="${p}">${avatar(x, 'sm')}<span>${esc(x.prenom)} ${esc(x.nom)}</span><b>${p}&nbsp;%</b></a>`;
  const eloignes = autres.slice(Math.max(NB_VOISINS, autres.length - 3)).reverse();
  // Peu de proximités calculables (moins de 4 + 3) : « les plus proches » serait trompeur (un candidat à 30 % y figurerait).
  // On montre alors toutes les proximités calculées, de la plus forte à la plus faible.
  const peu = autres.length < NB_VOISINS + 3;
  const proches = autres.length && peu ? `
            <h3 class="sous-titre" style="margin-top:0">${autres.length > 1 ? `Les ${autres.length} proximités calculables` : 'La seule proximité calculable'} ${aide('proximite', 'Comment est calculée la proximité ?')}</h3>
            <div class="proches">${autres.map(ligneProche).join('')}</div>
            <p class="small" style="margin:8px 0 0">De la plus forte à la plus faible. Une proximité n'est calculée qu'avec un candidat qui a au moins ${MIN_COMMUNES} positions sourcées en commun&nbsp;: les autres ne sont pas comparables.</p>`
    : autres.length ? `
            <h3 class="sous-titre" style="margin-top:0">Les plus proches ${aide('proximite', 'Comment est calculée la proximité ?')}</h3>
            <div class="proches">${autres.slice(0, NB_VOISINS).map(ligneProche).join('')}</div>
            ${eloignes.length ? `<h3 class="sous-titre">Les plus éloignés</h3>
            <div class="proches">${eloignes.map(ligneProche).join('')}</div>` : ''}
            <p class="small" style="margin:8px 0 0">Sur les positions sourcées des deux candidats (au moins ${MIN_COMMUNES} en commun).</p>` : '';
  if (!f?.boussole) {
    const message = `<b>Pas encore de boussole&nbsp;:</b> ${esc(raisonSansBoussole(c))}. ${aideTexte('grille', 'Pourquoi ?')}`;
    if (!proches) return `<section class="section alerte" id="boussole" data-sourcees="${f?.nbSourcees || 0}">${message}</section>`;
    return `
      <section class="section carte" id="boussole" style="${styleCouleur(c)}" data-sourcees="${f.nbSourcees}">
        <h2 class="section-titre">Sa boussole politique ${aide('grille', 'Comment est calculée la boussole ?')}</h2>
        <p style="margin:0 0 14px">${message}</p>
        ${proches}
        ${creditFV()}
      </section>`;
  }
  const b = f.boussole;
  return `
      <section class="section carte" id="boussole" style="${styleCouleur(c)}" data-sourcees="${f.nbSourcees}">
        <h2 class="section-titre">Sa boussole politique ${aide('grille', 'Comment est calculée la boussole ?')}</h2>
        <div class="boussole-bloc">
          ${blocBoussole('fiche', { focus: [c.id], contexte: c.id })}
          <div>
            <div class="coords" role="group" aria-label="Coordonnées de ${esc(nom)}">
              <div><span>Économie</span><b>${coord(b.eco)}</b><small>${sens(b.eco, 'interventionniste', 'libérale', 'au centre')}</small></div>
              <div><span>Société</span><b>${coord(b.soc)}</b><small>${sens(b.soc, 'progressiste', 'conservatrice', 'modérée')}</small></div>
            </div>
            <p class="small" style="margin:8px 0 12px">De −100 à +100. Calculée sur <b>${texteSourcees(f.nbSourcees)}</b> (${f.axes.nEco} pour l'économie, ${f.axes.nSoc} pour la société). ${aideTexte('grille')}</p>
            ${f.famille ? `<p class="small" style="margin:0 0 12px">Famille politique (France-Vote) : <b>${esc(f.famille)}</b></p>` : ''}
            ${proches}
          </div>
        </div>
        ${creditFV()}
      </section>`;
}

function blocBio(c) {
  const b = c.biographie;
  if (!b) return '';
  const a = age(b.naissance);
  const faits = [
    b.naissance && ['Naissance', `${b.naissance.length === 10 ? dateFr(b.naissance) : annee(b.naissance)}${b.lieuNaissance ? ` à ${b.lieuNaissance}` : ''}${a ? ` (${a} ans)` : ''}`],
    b.formation?.length && ['Formation', b.formation.join(' · ')],
    b.professions?.length && ['Métiers', b.professions.join(' · ')],
  ].filter(Boolean);
  const [premier, ...suite] = b.paragraphes || [];
  return `
      <section class="section carte" style="${styleCouleur(c)}">
        <h2 class="section-titre">Qui est-ce ? · Le parcours avant 2027</h2>
        ${faits.length ? `<dl class="faits">${faits.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
        ${b.fonctions?.length ? `
        <h3 class="sous-titre">Parcours</h3>
        <ol class="parcours">${b.fonctions.map((f) => `<li><span class="parcours__date">${esc(periode(f))}</span><span>${esc(f.label[0].toUpperCase() + f.label.slice(1))}</span></li>`).join('')}</ol>` : ''}
        ${premier ? `
        <h3 class="sous-titre">Biographie</h3>
        <div class="bio-texte">
          <p>${esc(premier)}</p>
          ${suite.length ? `<details class="suite"><summary>Lire la suite</summary>${suite.map((p) => `<p>${esc(p)}</p>`).join('')}</details>` : ''}
        </div>` : ''}
        <p class="mono small credit">Source : <a href="${esc(b.wikipedia)}" target="_blank" rel="noopener">Wikipédia</a> (texte sous licence CC BY-SA 4.0)${b.wikidata ? ` et <a href="https://www.wikidata.org/wiki/${esc(b.wikidata)}" target="_blank" rel="noopener">Wikidata</a>` : ''}${b.majLe ? `, mis à jour le ${esc(dateFr(b.majLe))}` : ''}.</p>
      </section>`;
}

// ---------- Positions sur 40 propositions (données ouvertes France-Vote, CC BY 4.0) ----------
const FV = () => state.fv;
// Enjeux du tableau « en un coup d'œil » -> proposition équivalente parmi les 40
const ENJEU_VERS_PROP = { retraite: 'soc1', smic: 'soc2', fortune: 'eco1', nucleaire: 'env1', immigration: 'imm1', europe: 'eur1' };
function celluleEnjeu(c, e, notes) {
  const p = c.positions?.[e.id];
  if (p) return `${esc(p.valeur)} ${sourceHtml(p.source, '↗', { attrs: ' aria-label="source"', notes })}`;
  const f = fvDe(c), pid = ENJEU_VERS_PROP[e.id], v = f?.brutes?.[pid];
  const prop = FV()?.propositions.find((x) => x.id === pid);
  if (typeof v !== 'number' || !prop) return '<span class="inconnu">non précisé</span>';
  const src = f.sources?.[pid];
  // Lecture indicative de France-Vote (sans source publiée) : affichée telle quelle, mais grisée et nommée comme telle
  if (!estSourcee(f, pid)) return `<span class="indicatif">${chip(v)}<br><span class="small" title="${esc(prop.texte)}">${esc(prop.court)}</span> <span class="mono small">(France-Vote, lecture indicative sans source)</span></span>`;
  return `${chip(v)}<br><span class="small" title="${esc(prop.texte)}">${esc(prop.court)}</span> <span class="mono small">(${f.origine === 'francevote' ? 'France-Vote' : 'relevé'}, ${sourceEtAnnee(src, 'source', { notes })})</span>`;
}

// ---------- Positions sourcées : la seule base des calculs ----------
// Règle du site (décision du propriétaire, 8 décembre 2026) : la boussole, les proximités et toutes les
// statistiques (fiche, comparateur, page Stats) sont calculées sur les seules positions SOURCÉES :
//  - position France-Vote dont France-Vote publie la source (sources[proposition] non nul) ;
//  - position « relevée » par le site (data/positions-complementaires.json), toujours sourcée.
// Les autres positions de France-Vote (« lectures indicatives, sans source publiée ») restent affichées,
// sans aucune modification, mais à part et grisées : elles n'entrent dans AUCUN calcul.
// scripts/check-data.mjs le vérifie : il modifie toutes les positions non sourcées et exige des calculs identiques.
//
// SEUIL_BOUSSOLE : nombre minimal de positions sourcées (sur les 40) pour placer un candidat sur la boussole.
// Valeur unique pour tout le site : les scripts Node la lisent ici (scripts/lib-calculs.mjs), la Méthodo l'affiche.
const SEUIL_BOUSSOLE = 15;
const MIN_COMMUNES = 10; // propositions comparées (sourcées des deux côtés) pour afficher une proximité
// SEUIL_QPQ : nombre minimal de candidats avec une position sourcée pour qu'une question de la grille figure sur
// l'axe « Qui pense quoi » d'une page thème (en dessous, l'axe est presque vide et la rangée des candidats sans
// position domine). Les questions sous le seuil restent listées, avec toutes leurs positions sourcées, en bas de la
// section. Si aucune question du thème ne l'atteint : les QPQ_REPLI questions les plus renseignées, avec une mention.
// Valeur unique : la Méthodo l'affiche, scripts/check-data.mjs la lit ici (scripts/lib-calculs.mjs).
const SEUIL_QPQ = 8;
const QPQ_REPLI = 2;
// Une position compte-t-elle dans les calculs ? (f : résultat de fvDe)
const estSourcee = (f, pid) => typeof f?.brutes?.[pid] === 'number' && !!f.sources?.[pid];
// Boussole, méthode de France-Vote (comme scripts/sync-francevote.mjs) : par axe,
// 100 × somme(position × poids) ÷ somme(2 × |poids|), sur les positions données. n : propositions qui comptent sur l'axe.
function boussoleDe(positions) {
  const props = new Map((FV()?.propositions || []).map((p) => [p.id, p]));
  const axe = (a) => {
    let num = 0, den = 0, n = 0;
    for (const [id, v] of Object.entries(positions)) {
      const w = props.get(id)?.axes?.[a];
      if (w == null || typeof v !== 'number') continue;
      num += v * w; den += 2 * Math.abs(w); n++;
    }
    return { v: den ? Math.round((100 * num) / den) : null, n };
  };
  const e = axe('eco'), s = axe('soc');
  return { eco: e.v, soc: s.v, nEco: e.n, nSoc: s.n };
}
// Positions d'un candidat sur les propositions de la grille :
//   brutes   : toutes les valeurs publiées, sans modification (affichage seulement) ;
//   positions: les seules positions sourcées (TOUS les calculs) ; nbSourcees : leur nombre ;
//   axes     : la boussole calculée sur ces positions, avec le nombre de propositions par axe ;
//   boussole : { eco, soc } si au moins SEUIL_BOUSSOLE positions sourcées et les deux axes calculables, sinon null.
const CACHE_FV = new Map(); // les données ne changent pas après le chargement
function fvDe(c) {
  if (!c?.id) return null;
  if (!CACHE_FV.has(c.id)) CACHE_FV.set(c.id, positionsDe(c));
  return CACHE_FV.get(c.id);
}
function positionsDe(c) {
  const f = FV()?.candidats?.[c.id];
  const comp = state.complements?.candidats?.[c.id];
  let base = null;
  if (f) base = { brutes: f.positions || {}, sources: f.sources || {}, famille: f.famille || null, origine: 'francevote', url: f.url };
  else if (comp && Object.keys(comp.positions || {}).length) base = { brutes: comp.positions, sources: comp.sources || {}, famille: null, origine: 'site' };
  if (!base) return null;
  const ids = new Set((FV()?.propositions || []).map((p) => p.id));
  const positions = Object.fromEntries(Object.entries(base.brutes).filter(([k]) => (!ids.size || ids.has(k)) && estSourcee(base, k)));
  const nbSourcees = Object.keys(positions).length;
  const axes = boussoleDe(positions);
  const boussole = nbSourcees >= SEUIL_BOUSSOLE && axes.eco != null && axes.soc != null ? { eco: axes.eco, soc: axes.soc } : null;
  return { ...base, positions, nbSourcees, axes, boussole };
}
// Âge des sources. ANNEE_CAMPAGNE : première année des sources de la campagne 2027 (même année que PREMIER_JOUR dans
// scripts/lib-retraits.mjs : un test les compare). France-Vote choisit ses sources, dont certaines sont plus anciennes.
const ANNEE_CAMPAGNE = 2025;
// Année de la source d'une position : « 2022 », ou « sans date » si elle manque ou ne se lit pas. À ne pas appeler pour un
// résumé ou une mesure du site : seule l'adresse y est enregistrée, la source a peut-être une date.
const SANS_DATE = 'sans date';
const anneeSource = (src) => /^((?:19|20)\d{2})(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.exec(String(src?.date ?? ''))?.[1] ?? SANS_DATE;
const estAncienne = (src) => Number(anneeSource(src)) < ANNEE_CAMPAGNE; // « sans date » : faux
// Date complète, ou « sans date » : une date illisible n'est pas recopiée
const dateSource = (src) => (anneeSource(src) === SANS_DATE ? SANS_DATE : dateFr(String(src.date)));
// Case d'un tableau : le lien et l'année de la source, avec la même présentation quel que soit son âge. L'année est hors
// du lien : elle reste quand le document est perdu, avant la mention, qui se termine par le numéro de la note.
function sourceEtAnnee(src, contenu, options) {
  const annee = `<span class="annee">${anneeSource(src)}</span>`, source = sourceHtml(src.url, contenu, { ...options, src });
  return estPerdue(src.url) ? `${annee} ${source}` : `<span class="source-annee">${source} ${annee}</span>`;
}
// Positions sourcées des candidats en lice, par provenance et par âge de source. Affichées dans la Méthodo, et recomptées
// à part par scripts/lib-periodes.mjs (check-data).
function periodesSources() {
  const vide = () => ({ total: 0, recentes: 0, anciennes: 0, sansDate: 0, plusAncienne: null });
  const r = { francevote: vide(), relevees: vide() };
  for (const c of state.data.candidats) {
    const f = fvDe(c);
    for (const pid of Object.keys(f?.positions || {})) {
      const k = f.origine === 'francevote' ? r.francevote : r.relevees, a = anneeSource(f.sources[pid]);
      k.total++;
      if (a === SANS_DATE) k.sansDate++;
      else if (estAncienne(f.sources[pid])) { k.anciennes++; if (!k.plusAncienne || a < k.plusAncienne) k.plusAncienne = a; }
      else k.recentes++;
    }
  }
  return r;
}
const nbPropsGrille = () => FV()?.propositions?.length || 40;
// « 14 positions sourcées sur 40 », « 1 position sourcée sur 40 »
const texteSourcees = (n) => `${n} position${n > 1 ? 's' : ''} sourcée${n > 1 ? 's' : ''} sur ${nbPropsGrille()}`;
const nbSourceesDe = (c) => fvDe(c)?.nbSourcees || 0;
// Pourquoi un candidat n'est pas sur la boussole (texte court, sans point final)
function raisonSansBoussole(c) {
  const f = fvDe(c);
  const n = f?.nbSourcees || 0;
  if (n < SEUIL_BOUSSOLE) return `${texteSourcees(n)} (il en faut ${SEUIL_BOUSSOLE})`;
  const manque = f.axes.eco == null ? 'l\'économie' : 'la société';
  return `${texteSourcees(n)}, mais aucune sur l'axe de ${manque}`;
}
const NIVEAUX = { '-2': 'Opposition nette', '-1': 'Plutôt opposé', 0: 'Nuancé', 1: 'Plutôt favorable', 2: 'Soutien net' };
const chip = (v) => (typeof v === 'number' ? `<span class="niveau niveau--${v < 0 ? 'm' + -v : v}">${NIVEAUX[v]}</span>` : '<span class="niveau niveau--ne">Non évalué</span>');
const sens = (v, neg, pos, centre) => (v == null ? '—' : v <= -15 ? neg : v >= 15 ? pos : centre);
const lireBoussole = (b) => `Économie <b>${sens(b.eco, 'interventionniste', 'libérale', 'au centre')}</b> (${coord(b.eco)}) · société <b>${sens(b.soc, 'progressiste', 'conservatrice', 'modérée')}</b> (${coord(b.soc)})`;
// Légende de l'échelle de la grille, avec le lien vers sa définition
const legendeNiveaux = () => `<p class="legende small"><span>Échelle :</span> ${[-2, -1, 0, 1, 2].map(chip).join(' ')} ${chip(undefined)} ${aide('echelle', 'Que veulent dire ces niveaux ?')}</p>`;

// Proximité : 100 % = mêmes positions sur toutes les propositions comparées.
// Une proposition est comparée si les deux candidats y ont une position SOURCÉE, SAUF si tous deux sont au
// niveau 0 (« nuancée, non tranchée ou absente » pour France-Vote) : deux absences ne font pas un accord.
// Le seuil MIN_COMMUNES s'applique aux propositions comparées (décision du propriétaire, décembre 2026).
function proximiteDetail(a, b) {
  const pa = fvDe(a)?.positions, pb = fvDe(b)?.positions;
  if (!pa || !pb) return { p: null, n: 0 };
  const ids = Object.keys(pa).filter((k) => typeof pa[k] === 'number' && typeof pb[k] === 'number' && !(pa[k] === 0 && pb[k] === 0));
  if (ids.length < MIN_COMMUNES) return { p: null, n: ids.length };
  return { p: Math.round(100 - (ids.reduce((s, k) => s + Math.abs(pa[k] - pb[k]), 0) / ids.length) * 25), n: ids.length };
}
const proximite = (a, b) => proximiteDetail(a, b).p;
// Les autres candidats, du plus proche au plus éloigné (à égalité : ordre du site). Même liste que sur la fiche.
const parProximite = (c) => candidatsTries().filter((x) => x.id !== c.id && fvDe(x))
  .map((x) => ({ x, p: proximite(c, x) })).filter((o) => o.p != null).sort((a, b) => b.p - a.p);

// ---------- Statistiques descriptives ----------
// Toutes les statistiques du site sont calculées ici, une seule fois, à partir des données publiées
// (candidats.json, francevote.json, positions-complementaires.json). Les définitions de la Méthodo
// (#statistiques) décrivent exactement ces formules : modifier l'une impose de modifier l'autre.
// Grille des propositions : uniquement les positions sourcées (fvDe(c).positions), voir plus haut.
const NB_VOISINS = 4; // « ses plus proches » : les 4 premiers de parProximite (comme sur la fiche)
const signe = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
// Population des comparaisons globales : tous les candidats qui ont au moins une position sourcée
// (France-Vote ou relevée par le site). Chaque proposition compte les seuls candidats qui y ont une position sourcée.
const populationSourcee = () => candidatsTries().filter((c) => fvDe(c)?.nbSourcees > 0);

function statsCandidat(c) {
  const f = fvDe(c);
  const props = FV()?.propositions || [];
  const connues = f ? props.filter((p) => typeof f.positions[p.id] === 'number') : [];
  const toutes = f ? parProximite(c) : [];
  const voisins = toutes.slice(0, NB_VOISINS);
  // « Ses plus proches » n'a de sens que s'il reste des candidats plus éloignés : comme sur la fiche,
  // il faut au moins NB_VOISINS + 3 proximités calculables (sinon les 4 premiers peuvent être à 30 %).
  const prochesSignificatifs = toutes.length >= NB_VOISINS + 3;
  // Désaccords avec ses plus proches : propositions où le candidat est pour (ou contre) et où au moins
  // 3 de ses 4 plus proches sont dans le sens inverse. « Nuancé » (0) ne compte ni pour ni contre.
  // Positions sourcées des deux côtés uniquement : une position non sourcée ne compte ni pour ni contre.
  const desaccords = prochesSignificatifs ? props.filter((p) => {
    const s = signe(f.positions[p.id]);
    return s !== 0 && voisins.filter((o) => signe(fvDe(o.x).positions[p.id]) === -s).length >= 3;
  }).map((p) => ({ p, v: f.positions[p.id], contre: voisins.filter((o) => signe(fvDe(o.x).positions[p.id]) === -signe(f.positions[p.id])).map((o) => o.x) })) : null;
  return {
    mesures: nbProps(c),
    themes: state.data.themes.filter((t) => c.propositions?.[t.id]?.length).length,
    nbThemes: state.data.themes.length,
    programme: c.programme,
    // Sur les positions sourcées. « pourContre » : positions de soutien ou d'opposition. Le niveau 0 de
    // France-Vote veut dire « nuancée, non tranchée ou absente » : il est compté à part, jamais comme pour ou contre.
    // « indicatives » : lectures de France-Vote sans source publiée, comptées pour information, jamais utilisées.
    grille: f ? {
      origine: f.origine, total: props.length, sourcees: connues.length,
      pourContre: connues.filter((p) => signe(f.positions[p.id]) !== 0).length,
      nuance: connues.filter((p) => f.positions[p.id] === 0).length,
      indicatives: props.filter((p) => typeof f.brutes[p.id] === 'number' && !estSourcee(f, p.id)).length,
    } : null,
    boussole: f?.boussole || null,
    plusProche: voisins[0] || null,
    voisins,
    desaccords,
  };
}

// Pour chaque proposition : combien de candidats sont pour, contre, ou « nuancé », parmi ceux qui y ont une position sourcée.
function repartitionPropositions() {
  const pop = populationSourcee();
  return (FV()?.propositions || []).map((p) => {
    const v = pop.map((c) => fvDe(c).positions[p.id]).filter((x) => typeof x === 'number');
    const pour = v.filter((x) => x > 0).length, contre = v.filter((x) => x < 0).length;
    return { p, n: v.length, pour, contre, nuance: v.length - pour - contre, memeSens: Math.max(pour, contre), partage: Math.min(pour, contre) };
  });
}
// Rassemblent : le plus de candidats dans le même sens (à égalité, le moins dans l'autre sens).
const lesPlusRassembleuses = (rep, n = 5) => [...rep].sort((a, b) => b.memeSens - a.memeSens || a.partage - b.partage).slice(0, n);
// Divisent : le plus de candidats dans le sens minoritaire (pour et contre les plus équilibrés).
const lesPlusDivisees = (rep, n = 5) => [...rep].sort((a, b) => b.partage - a.partage || Math.abs(a.pour - a.contre) - Math.abs(b.pour - b.contre)).slice(0, n);

// ---------- Boussole (composant partagé : accueil, fiche, comparateur, candidatures, statistiques) ----------
// Géométrie en unités du viewBox (300 × 342). Quand des points se chevauchent, leur DESSIN est
// légèrement écarté (calcul déterministe, identique à la génération et dans le navigateur), avec un
// trait vers la vraie position. Tout ce qui se lit (infobulle, panneau, liste, tableau) donne la vraie coordonnée.
const BQ = { W: 300, H: 342, M: 26, HAUT: 30, P: 13 };
BQ.L = BQ.W - 2 * BQ.M;
const avecBoussole = () => candidatsTries().filter((c) => fvDe(c)?.boussole?.eco != null);
const sansBoussole = () => candidatsTries().filter((c) => fvDe(c)?.boussole?.eco == null);
// « −96 » avec un vrai signe moins, « +12 », « 0 »
const coord = (n) => (n == null ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`);
const ECART_MIN = 3; // espace minimal entre deux points dessinés (unités du viewBox)

function etalerPoints(pts) {
  const lim = { l: BQ.M + 2, r: BQ.W - BQ.M - 2, t: BQ.HAUT + 2, b: BQ.HAUT + BQ.L - 2 };
  const p = pts.map((o) => ({ ...o, x: o.tx, y: o.ty }));
  const borner = (o) => {
    o.x = Math.min(lim.r - o.r, Math.max(lim.l + o.r, o.x));
    o.y = Math.min(lim.b - o.r, Math.max(lim.t + o.r, o.y));
  };
  // 1) on écarte les points qui se touchent, avec un léger rappel vers la vraie position ;
  // 2) puis, sans rappel, jusqu'à ce qu'aucun point n'en chevauche un autre.
  for (let tour = 0; tour < 400; tour++) {
    let chevauche = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        const a = p[i], b = p[j], min = a.r + b.r + ECART_MIN;
        const vx = b.x - a.x, vy = b.y - a.y, d = Math.hypot(vx, vy);
        if (d >= min) continue;
        chevauche = true;
        // Points confondus : direction fixe tirée des indices (pas de hasard → même dessin partout)
        const [ux, uy] = d < 0.01 ? [Math.cos((i + j) * 2.39996), Math.sin((i + j) * 2.39996)] : [vx / d, vy / d];
        const pousse = (min - d) / 2 + 0.01;
        a.x -= ux * pousse; a.y -= uy * pousse;
        b.x += ux * pousse; b.y += uy * pousse;
      }
    }
    if (tour < 120) for (const o of p) { o.x += (o.tx - o.x) * 0.05; o.y += (o.ty - o.y) * 0.05; }
    p.forEach(borner);
    if (!chevauche && tour >= 120) break;
  }
  return p;
}

// ---------- Noms sur la boussole : tous, ou aucun ----------
// Afficher une partie des noms favoriserait ceux qui restent. Le calcul rend donc un emplacement pour CHAQUE candidat
// demandé, ou une liste vide. Il est limité par un nombre d'essais, pas par une durée : la page générée et le navigateur
// donnent le même dessin.
// Tailles en unités du viewBox (300 de large) : « tous » fait 12 px sur un dessin de 430 px, « avant » 12 px sur 246 px
// (téléphone de 320 px). Mêmes valeurs dans style.css.
const TAILLE_NOM = { tous: 8.4, avant: 14.6 };
const DISTANCES_NOM = [0, 6, 12, 20, 32, 46, 64, 86]; // du bord du point au nom ; au-delà de 0, un trait les relie
const ESSAIS_NOMS = 3000;
// fixes : noms déjà placés (rendus par un appel précédent sur les mêmes points), que rien ne déplace ; le résultat les contient.
function placerNoms(points, { nommes, taille, fixes = [], essaisMax = ESSAIS_NOMS }) {
  const ids = new Set(nommes);
  const cadre = { l: BQ.M + 2, r: BQ.W - BQ.M - 2, t: BQ.HAUT + 2, b: BQ.HAUT + BQ.L - 2 };
  const autour = (x, y, m) => ({ l: x - m, r: x + m, t: y - m, b: y + m });
  const touche = (a, b, m = 0) => a.l < b.r + m && b.l < a.r + m && a.t < b.b + m && b.t < a.b + m;
  // Segments : se croisent, traversent un rectangle, passent près d'un point
  const cote = (s, x, y) => (s.x2 - s.x1) * (y - s.y1) - (s.y2 - s.y1) * (x - s.x1);
  const croise = (a, b) => cote(a, b.x1, b.y1) * cote(a, b.x2, b.y2) <= 0 && cote(b, a.x1, a.y1) * cote(b, a.x2, a.y2) <= 0;
  const traverse = (s, z) => touche({ l: Math.min(s.x1, s.x2), r: Math.max(s.x1, s.x2), t: Math.min(s.y1, s.y2), b: Math.max(s.y1, s.y2) }, z)
    && (croise(s, { x1: z.l, y1: z.t, x2: z.r, y2: z.b }) || croise(s, { x1: z.l, y1: z.b, x2: z.r, y2: z.t }) || (s.x1 > z.l && s.x1 < z.r && s.y1 > z.t && s.y1 < z.b));
  const distance = (s, x, y) => {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1, k = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(s.x1 + k * dx - x, s.y1 + k * dy - y);
  };
  const r1 = (n) => Math.round(n * 10) / 10;
  // Traits des points écartés vers leur vraie position : aucun nom dessus
  const rappels = points.filter((o) => Math.hypot(o.x - o.tx, o.y - o.ty) > 1.5).map((o) => ({ x1: o.x, y1: o.y, x2: o.tx, y2: o.ty }));

  function emplacements(o) {
    const larg = o.nom.length * taille * 0.68, haut = taille * 1.3; // largeur prudente : le texte réel est plus court
    const out = [];
    for (const d of DISTANCES_NOM) for (let k = 0; k < 16; k++) {
      const cos = Math.cos((k * Math.PI) / 8), sin = Math.sin((k * Math.PI) / 8), e = o.r + 4 + d;
      const ancre = cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle';
      const x = o.x + cos * e, l = ancre === 'start' ? x : ancre === 'end' ? x - larg : x - larg / 2;
      const t = o.y + sin * e - haut / 2 + (sin * haut) / 2;
      const z = { l, r: l + larg, t, b: t + haut };
      if (z.l < cadre.l || z.r > cadre.r || z.t < cadre.t || z.b > cadre.b) continue;
      // Hors de tout point. Plus près d'un autre point que du sien, un nom sans trait serait trompeur : marge de 5
      if (points.some((p) => touche(z, autour(p.x, p.y, p.r + (p === o ? 1.5 : d ? 2.5 : 5))))) continue;
      if (rappels.some((s) => traverse(s, z) || touche(z, autour(s.x2, s.y2, 2.5)))) continue;
      let trait = null;
      if (d) {
        const cx = Math.max(z.l, Math.min(o.x, z.r)), cy = Math.max(z.t, Math.min(o.y, z.b)), h = Math.hypot(cx - o.x, cy - o.y);
        trait = { x1: r1(o.x + ((cx - o.x) / h) * o.r), y1: r1(o.y + ((cy - o.y) / h) * o.r), x2: r1(cx), y2: r1(cy) };
        if (points.some((p) => p !== o && distance(trait, p.x, p.y) < p.r + 2)) continue;
      }
      out.push({ id: o.id, x: r1(x), y: r1(t + taille * 1.0), ancre, trait, z });
    }
    return out; // du plus proche au plus éloigné
  }
  const incompatibles = (a, b) => touche(a.z, b.z, 1.5) || (a.trait && traverse(a.trait, b.z)) || (b.trait && traverse(b.trait, a.z)) || (a.trait && b.trait && croise(a.trait, b.trait));

  const listes = points.filter((o) => ids.has(o.id)).map(emplacements).sort((a, b) => a.length - b.length);
  if (!listes.length || !listes[0].length) return [];
  // Le candidat qui a le moins d'emplacements d'abord ; impasse : retour au précédent
  const choix = [];
  const libres = listes.map((l) => l.filter((e) => !fixes.some((f) => incompatibles(f, e))));
  let essais = 0;
  const chercher = (i) => {
    if (i === libres.length) return true;
    for (const e of libres[i]) {
      if (choix.some((c) => incompatibles(c, e))) continue;
      if (++essais > essaisMax) return false;
      choix.push(e);
      if (chercher(i + 1)) return true;
      choix.pop();
      if (essais > essaisMax) return false;
    }
    return false;
  };
  if (!chercher(0)) return [];
  // Une place s'est peut-être libérée plus près : deux passes suffisent
  for (let passe = 0; passe < 2; passe++) libres.forEach((l, i) => { choix[i] = l.find((e) => e === choix[i] || !choix.some((c, j) => j !== i && incompatibles(c, e))); });
  return [...fixes, ...choix];
}

// Loupe : une fenêtre carrée de la boussole { e0, s0, cote } (en unités −100…+100) agrandie à la taille du cadre.
const VUE_ENTIERE = { e0: -100, s0: -100, cote: 200 };
// focus : candidats dont parle la page (points plus grands) ; choisi : celui que le lecteur a touché. Le choisir ne change
// qu'un contour : aucun point ni aucun nom ne se déplace.
function svgBoussole({ focus = [], choisi = null, etiquettes = false, fenetre = null } = {}, sortie = {}) {
  const { W, H, M, HAUT, L, P } = BQ;
  const f0 = fenetre || VUE_ENTIERE;
  const X = (v) => M + P + ((v - f0.e0) / f0.cote) * (L - 2 * P);
  const Y = (v) => HAUT + P + ((f0.s0 + f0.cote - v) / f0.cote) * (L - 2 * P);
  const visible = (b) => b.eco >= f0.e0 - 1 && b.eco <= f0.e0 + f0.cote + 1 && b.soc >= f0.s0 - 1 && b.soc <= f0.s0 + f0.cote + 1;
  const enAvant = new Set([...focus, choisi].filter((id) => fvDe(parId(id) || {})?.boussole?.eco != null));
  const estFocus = (c) => enAvant.has(c.id);
  const estomper = enAvant.size > 0 && !fenetre;
  const rayon = (c) => (focus.includes(c.id) ? (focus.length === 1 ? 10 : 8) : 6);
  const pts = etalerPoints(avecBoussole().filter((c) => visible(fvDe(c).boussole)).map((c) => {
    const b = fvDe(c).boussole;
    return { c, id: c.id, nom: c.nom, tx: X(b.eco), ty: Y(b.soc), r: rayon(c) };
  }));
  sortie.pts = pts;
  const ou = new Map(pts.map((o) => [o.c.id, o]));

  // Noms : deux dessins possibles, le CSS choisit selon la largeur réelle (style.css, .bp__noms)
  //  - « tous » : chaque candidat, à une taille lisible sur un grand dessin seulement ;
  //  - « avant » : les candidats de la page et celui que le lecteur a choisi, ou toute la fenêtre de la loupe, à une taille
  //    lisible dès 320 px.
  const nommer = (ids, taille) => placerNoms(pts, { nommes: ids, taille });
  const tous = etiquettes && !fenetre ? nommer(pts.map((o) => o.id), TAILLE_NOM.tous) : [];
  const voulus = fenetre ? pts.map((o) => o.id) : [...enAvant];
  // Les candidats de la page d'abord (dans la loupe : tous ceux qu'elle montre), tous ou aucun ; puis le candidat choisi, là où il reste de la place. Le choisir n'enlève
  // et ne déplace donc aucun nom déjà écrit. S'il ne tient pas, la page le dit (phraseNoms).
  const page = focus.filter((id) => ou.has(id));
  let avant = nommer(fenetre ? voulus : page, TAILLE_NOM.avant);
  if (fenetre && !avant.length) avant = nommer(page, TAILLE_NOM.avant);
  if (ou.has(choisi) && !avant.some((n) => n.id === choisi)) {
    const avecChoisi = placerNoms(pts, { nommes: [choisi], taille: TAILLE_NOM.avant, fixes: avant });
    if (avecChoisi.length) avant = avecChoisi;
  }
  Object.assign(sortie, { tous: tous.length > 0, nommes: avant.length, absents: voulus.filter((id) => !avant.some((n) => n.id === id)) });
  const groupe = (nom, places) => (places.length ? `<g class="bp__noms bp__noms--${nom}" aria-hidden="true">${places.map((n) => `<g data-bp-nom="${n.id}">${n.trait ? `<line x1="${n.trait.x1}" y1="${n.trait.y1}" x2="${n.trait.x2}" y2="${n.trait.y2}" class="bp__trait"/>` : ''}<text x="${n.x}" y="${n.y}" text-anchor="${n.ancre}" class="bp__nom${n.id === choisi ? ' bp__nom--choisi' : ''}">${esc(ou.get(n.id).c.nom)}</text></g>`).join('')}</g>` : '');
  const lesFocus = pts.filter((o) => estFocus(o.c)).map((o) => o.c);

  const r2 = (n) => Math.round(n * 10) / 10;
  const classe = (c) => `${estFocus(c) ? ' bp--focus' : ''}${estomper && !estFocus(c) ? ' bp--estompe' : ''}`;
  // Trait de rappel : relie le point dessiné à sa vraie position (petit point noir) quand il a été écarté
  const liens = pts.filter((o) => Math.hypot(o.x - o.tx, o.y - o.ty) > 1.5).map((o) =>
    `<g class="bp__rappel${classe(o.c)}" data-bp-rappel="${o.c.id}"><line x1="${r2(o.tx)}" y1="${r2(o.ty)}" x2="${r2(o.x)}" y2="${r2(o.y)}"/><circle cx="${r2(o.tx)}" cy="${r2(o.ty)}" r="1.8"/></g>`).join('');
  // Les points ne sont pas dans l'ordre de tabulation : au clavier, on passe par la liste des noms
  // (un seul chemin, pas 22 liens dans le dessin). Sans JavaScript, chaque point reste un lien vers la fiche.
  const point = (o) => {
    const c = o.c, b = fvDe(c).boussole;
    return `<a href="${URLS.candidat(c.id)}" class="bp${classe(c)}" data-bp="${c.id}" tabindex="-1"><title>${esc(c.prenom)} ${esc(c.nom)} : économie ${coord(b.eco)}, société ${coord(b.soc)} (${texteSourcees(nbSourceesDe(c))})</title>
      <circle cx="${r2(o.x)}" cy="${r2(o.y)}" r="${o.r + 5}" class="bp__cible"/>
      <circle cx="${r2(o.x)}" cy="${r2(o.y)}" r="${o.r}" fill="${c.couleur}" class="bp__point"/></a>`;
  };
  // Les candidats mis en avant sont dessinés en dernier (au-dessus des autres points), les noms tout en haut
  const ordre = [...pts.filter((o) => !estFocus(o.c)), ...pts.filter((o) => estFocus(o.c))];
  const bas = HAUT + L;
  // Axes (valeur 0) : seulement s'ils passent dans la fenêtre affichée
  const ax = X(0), ay = Y(0);
  const axes = `${ax >= M && ax <= W - M ? `<line x1="${r2(ax)}" x2="${r2(ax)}" y1="${HAUT}" y2="${bas}" class="boussole__axe"/>` : ''}${ay >= HAUT && ay <= bas ? `<line y1="${r2(ay)}" y2="${r2(ay)}" x1="${M}" x2="${W - M}" class="boussole__axe"/>` : ''}`;
  const vueLoupe = fenetre ? `. Vue agrandie : économie de ${coord(f0.e0)} à ${coord(f0.e0 + f0.cote)}, société de ${coord(f0.s0)} à ${coord(f0.s0 + f0.cote)}` : '';
  return `<svg class="boussole${fenetre ? ' boussole--loupe' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Boussole politique : économie de gauche (interventionniste) à droite (libérale), société de bas (progressiste) en haut (conservatrice)${vueLoupe}${lesFocus.length ? `. En évidence : ${esc(lesFocus.map((c) => `${c.prenom} ${c.nom} (économie ${coord(fvDe(c).boussole.eco)}, société ${coord(fvDe(c).boussole.soc)})`).join(', '))}` : ''}">
    <rect x="${M}" y="${HAUT}" width="${L}" height="${L}" class="boussole__fond"/>
    ${axes}
    <text x="${W / 2}" y="${HAUT - 10}" text-anchor="middle" class="boussole__lib">↑ Société conservatrice</text>
    <text x="6" y="${bas + 18}" class="boussole__lib">← Interventionniste</text>
    <text x="${W - 6}" y="${bas + 18}" text-anchor="end" class="boussole__lib">Libérale →</text>
    <text x="${W / 2}" y="${bas + 41}" text-anchor="middle" class="boussole__lib">↓ Société progressiste</text>
    <g class="bp__rappels" aria-hidden="true">${liens}</g>
    ${ordre.map(point).join('')}
    ${groupe('tous', tous)}${groupe('avant', avant)}
    <g class="bp__bulle" aria-hidden="true"></g>
  </svg>`;
}

// ---------- Boussole interactive : dessin + panneau + liste des noms + tableau ----------
// Une boussole = un conteneur [data-bq] et sa configuration dans BOUSSOLES. activerBoussoles()
// branche les événements après chaque rendu (les vues réécrivent app.innerHTML).
const BOUSSOLES = new Map();
// Zones serrées : candidats reliés de proche en proche par un écart de 16 au plus (vraies coordonnées).
const SEUIL_ZONE = 16;
function zonesDenses() {
  const pts = avecBoussole();
  const dist = (a, b) => Math.hypot(fvDe(a).boussole.eco - fvDe(b).boussole.eco, fvDe(a).boussole.soc - fvDe(b).boussole.soc);
  const vus = new Set(), zones = [];
  for (const c of pts) {
    if (vus.has(c.id)) continue;
    const zone = [c]; vus.add(c.id);
    for (let i = 0; i < zone.length; i++) for (const x of pts) if (!vus.has(x.id) && dist(zone[i], x) <= SEUIL_ZONE) { zone.push(x); vus.add(x.id); }
    if (zone.length > 1) zones.push(pts.filter((x) => zone.includes(x)).map((x) => x.id)); // ordre du site
  }
  return zones;
}
const zoneDe = (id) => zonesDenses().find((z) => z.includes(id)) || null;
// Fenêtre carrée qui contient ces candidats, avec une marge, sans sortir de −100…+100
function fenetreAutour(ids) {
  const bs = ids.map((id) => fvDe(parId(id)).boussole);
  const e = bs.map((b) => b.eco), so = bs.map((b) => b.soc);
  const cote = Math.min(200, Math.max(36, Math.max(Math.max(...e) - Math.min(...e), Math.max(...so) - Math.min(...so)) + 16));
  const borne = (v) => Math.max(-100, Math.min(100 - cote, v));
  return { e0: borne((Math.max(...e) + Math.min(...e)) / 2 - cote / 2), s0: borne((Math.max(...so) + Math.min(...so)) / 2 - cote / 2), cote };
}
const VOISINAGE = 12; // « tout près » : écart de 12 au plus sur la vraie position (unités de la boussole)
const AIDE_BQ = 'Touchez un point ou un nom pour le détail. Touchez une zone serrée pour l\'agrandir à la loupe. Des points trop proches sont un peu écartés : un trait les relie à leur vraie position.';

function blocBoussole(id, { focus = [], contexte = null, etiquettes = false, liste = 'repliee', table = true, large = false } = {}) {
  if (!FV() || !avecBoussole().length) return '';
  const cfg = { id, focus, contexte, etiquettes, liste, table, large, sel: null, grappe: null, loupe: null, pts: [] };
  BOUSSOLES.set(id, cfg);
  const places = avecBoussole();
  return `<div class="bq${large ? ' bq--large' : ''}" data-bq="${esc(id)}">
    <div class="bq__gauche">
      <div class="bq__outils">${outilsBoussole(cfg)}</div>
      <div class="bq__dessin">${dessinBoussole(cfg)}</div>
      <div class="bq__zones">${zonesBoussole(cfg)}</div>
    </div>
    <div class="bq__cote">
      <div class="bq__info" aria-live="polite">${infoBoussole(cfg)}</div>
      ${liste !== 'aucune' ? `
      <details class="bq__liste"${liste === 'ouverte' ? ' open' : ''}>
        <summary>Les ${places.length} candidats placés <span class="small">(économie · société · positions sourcées)</span></summary>
        <p class="small regle-ordre">${REGLE_ORDRE}</p>
        <ul>${places.map((c) => { const b = fvDe(c).boussole; return `<li><button type="button" data-bq-sel="${c.id}" aria-pressed="false"><span class="pastille" style="background:${c.couleur}"></span><span class="bq__nom">${esc(c.prenom)} ${esc(c.nom)}</span><span class="mono small" title="${esc(texteSourcees(nbSourceesDe(c)))}">${coord(b.eco)} · ${coord(b.soc)} <span class="bq__nb">${nbSourceesDe(c)}/${nbPropsGrille()}</span></span></button></li>`; }).join('')}</ul>
      </details>` : ''}
    </div>
    ${table ? `
    <details class="bq__table">
      <summary>Tableau des coordonnées</summary>
      <div class="matrice-wrap" tabindex="0" role="region" aria-label="Tableau des coordonnées, défilable"><table class="matrice">
        <caption class="vh">Coordonnées sur la boussole, de −100 à +100, et nombre de positions sourcées sur lesquelles elles sont calculées</caption>
        <thead><tr><th scope="col">Candidat</th><th scope="col">Économie</th><th scope="col">Société</th><th scope="col">Positions sourcées</th></tr></thead>
        <tbody>${places.map((c) => { const b = fvDe(c).boussole; return `<tr><th scope="row"><a href="${URLS.candidat(c.id)}">${esc(c.prenom)} ${esc(c.nom)}</a></th><td class="mono">${coord(b.eco)} <span class="small">${sens(b.eco, 'interventionniste', 'libérale', 'au centre')}</span></td><td class="mono">${coord(b.soc)} <span class="small">${sens(b.soc, 'progressiste', 'conservatrice', 'modérée')}</span></td><td class="mono">${nbSourceesDe(c)}<span class="small">/${nbPropsGrille()}</span></td></tr>`; }).join('')}</tbody>
      </table></div>
    </details>` : ''}
  </div>`;
}

// Des noms manquent dans le dessin : le dire, juste dessous. data-sans-nom : candidats mis en avant mais pas nommés
function phraseNoms(cfg, { absents, nommes }) {
  const paragraphe = (texte, ids = []) => `<p class="small bq__sans-noms"${ids.length ? ` data-sans-nom="${esc(ids.join(' '))}"` : ''}>${texte}</p>`;
  const avant = cfg.loupe ? absents.filter((id) => id === cfg.sel || cfg.focus.includes(id)) : absents;
  // « Faute de place, le nom de Philippot n'est pas écrit dans le dessin : son point est entouré. »
  const noms = avant.map((id) => esc(de(parId(id).nom)));
  const pasEcrits = noms.length > 1
    ? `Faute de place, les noms ${noms.slice(0, -1).join(', ')} et ${noms.at(-1)} ne sont pas écrits dans le dessin&nbsp;: leurs points sont entourés.`
    : noms.length ? `Faute de place, le nom ${noms[0]} n'est pas écrit dans le dessin&nbsp;: son point est entouré.` : '';
  // Fiche, comparateur : seuls les candidats mis en avant sont annoncés
  if (!cfg.loupe && !cfg.etiquettes) return avant.length ? paragraphe(pasEcrits, avant) : '';
  if (cfg.loupe && !absents.length) return '';
  // Tous les candidats : la phrase n'apparaît que si le dessin est trop petit pour leurs noms (style.css)
  const suite = cfg.loupe || cfg.liste === 'aucune' ? 'Touchez un point.' : `Touchez un point, ou ${cfg.liste === 'ouverte' ? 'un nom dans' : 'ouvrez'} la liste des ${avecBoussole().length} candidats placés.`;
  return paragraphe(`${nommes ? 'Autres noms masqués' : 'Noms masqués pour tous'}, faute de place. ${suite}${pasEcrits && ` ${pasEcrits}`}`, avant);
}

function dessinBoussole(cfg) {
  const sortie = {};
  const svg = svgBoussole({ focus: cfg.focus, choisi: cfg.sel, etiquettes: cfg.etiquettes, fenetre: cfg.loupe?.fenetre || null }, sortie);
  cfg.pts = sortie.pts;
  const phrase = phraseNoms(cfg, sortie);
  // Comparateur : les noms, avec la couleur du point, même quand le dessin n'a pas la place de les écrire
  const compares = cfg.focus.length > 1 ? `<ul class="bq__legende">${cfg.focus.map(parId).map((c) => `<li><span class="pastille" style="background:${c.couleur}"></span>${esc(c.nom)}</li>`).join('')}</ul>` : '';
  return `<div class="bq__cadre${sortie.tous ? ' bq__cadre--noms' : ''}">${svg}${phrase}${compares}</div>`;
}

// Barre de la loupe : boutons des zones serrées (accès clavier), ou retour à la vue entière
function outilsBoussole(cfg) {
  if (cfg.loupe) {
    const f = cfg.loupe.fenetre;
    return `<button type="button" class="bq__retour" data-bq-loupe="sortir">← Revenir à la boussole entière</button>
      <span class="mono small">Loupe ×${String(Math.round((200 / f.cote) * 10) / 10).replace('.', ',')} · économie ${coord(Math.round(f.e0))} à ${coord(Math.round(f.e0 + f.cote))} · société ${coord(Math.round(f.s0))} à ${coord(Math.round(f.s0 + f.cote))}</span>`;
  }
  return '';
}
// Sous le dessin : un bouton par zone serrée (« Arthaud +4 »). Le nom accessible reprend le texte visible
// puis la liste complète ; le survol l'affiche aussi.
const ICONE_LOUPE = '<svg class="icone-loupe" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="6.5" cy="6.5" r="4.5"/><line x1="10" y1="10" x2="14.5" y2="14.5"/></svg>';
function zonesBoussole(cfg) {
  const zones = zonesDenses();
  if (cfg.loupe || !zones.length) return '';
  return `<span class="small">Loupe sur les points serrés :</span> ${zones.map((z, i) => {
    const [premier, ...autres] = z.map((id) => parId(id).nom);
    return `<button type="button" class="bq__zone" data-bq-loupe="zone:${i}" title="${esc(z.map((id) => parId(id).nom).join(', '))}">${ICONE_LOUPE}<span>${esc(premier)} +${autres.length}</span><span class="vh"> : ${esc(autres.join(', '))}</span></button>`;
  }).join(' ')}`;
}

const boutonBq = (c) => `<button type="button" class="bq__choix" data-bq-sel="${c.id}"><span class="pastille" style="background:${c.couleur}"></span>${esc(c.prenom)} ${esc(c.nom)}</button>`;

function infoBoussole(cfg) {
  if (cfg.grappe?.length > 1) {
    return `<p class="bq__titre">${cfg.grappe.length} candidats ${cfg.loupe ? 'dans cette zone' : 'à cet endroit'} :</p><div class="bq__choix-liste">${cfg.grappe.map((id) => boutonBq(parId(id))).join('')}</div>`;
  }
  const c = cfg.sel && parId(cfg.sel);
  if (!c) return `<p class="small bq__aide">${AIDE_BQ}</p>`;
  const b = fvDe(c).boussole;
  const voisins = avecBoussole().filter((x) => x.id !== c.id && Math.hypot(fvDe(x).boussole.eco - b.eco, fvDe(x).boussole.soc - b.soc) <= VOISINAGE);
  const ctx = cfg.contexte && cfg.contexte !== c.id ? parId(cfg.contexte) : null;
  const px = ctx ? proximite(ctx, c) : null;
  const lienCmp = ctx && (estPrincipal(ctx) && estPrincipal(c) ? lienDuel(ctx, c) : URLS.comparer(duelIds(ctx, c)));
  return `<p class="bq__titre"><span class="pastille" style="background:${c.couleur}"></span><b>${esc(c.prenom)} ${esc(c.nom)}</b> ${pastilleParti(c)}</p>
    <p class="small">${lireBoussole(b)}</p>
    <p class="small">Calculée sur ${texteSourcees(nbSourceesDe(c))}.</p>
    ${voisins.length ? `<p class="small">Tout près sur la boussole : </p><div class="bq__choix-liste">${voisins.map(boutonBq).join('')}</div>` : ''}
    ${!cfg.loupe && zoneDe(c.id) ? `<p><button type="button" class="bq__zone" data-bq-loupe="cand:${c.id}">${ICONE_LOUPE}<span>Agrandir autour ${esc(de(c.nom))}</span></button></p>` : ''}
    ${px != null ? `<p class="small">Proximité avec ${esc(ctx.nom)}, sur leurs positions sourcées communes : <b>${px}&nbsp;%</b> ${aide('proximite', 'Comment est calculée la proximité ?')}</p>` : ''}
    <p class="bq__liens"><a href="${URLS.candidat(c.id)}">Voir la fiche →</a>${lienCmp ? ` <a href="${lienCmp}">Comparer avec ${esc(ctx.nom)} →</a>` : ''}</p>`;
}

function majBoussole(el, cfg) {
  el.querySelector('.bq__outils').innerHTML = outilsBoussole(cfg);
  el.querySelector('.bq__zones').innerHTML = zonesBoussole(cfg);
  el.querySelector('.bq__dessin').innerHTML = dessinBoussole(cfg);
  el.querySelector('.bq__info').innerHTML = infoBoussole(cfg);
  el.querySelectorAll('.bq__liste [data-bq-sel]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.bqSel === cfg.sel));
}

function activerBoussoles(root = app) {
  root.querySelectorAll('[data-bq]').forEach((el) => {
    const cfg = BOUSSOLES.get(el.dataset.bq);
    if (!cfg) return;
    const choisir = (id) => {
      cfg.sel = cfg.sel === id && !cfg.grappe ? null : id;
      cfg.grappe = null;
      // Un candidat hors de la zone agrandie : on revient à la vue entière
      const f = cfg.loupe?.fenetre, b = cfg.sel && fvDe(parId(cfg.sel)).boussole;
      if (f && b && (b.eco < f.e0 || b.eco > f.e0 + f.cote || b.soc < f.s0 || b.soc > f.s0 + f.cote)) cfg.loupe = null;
      majBoussole(el, cfg);
    };
    const ouvrirLoupe = (ids, garderSel = false) => {
      cfg.loupe = { ids, fenetre: fenetreAutour(ids) };
      cfg.grappe = garderSel ? null : ids;
      if (!garderSel) cfg.sel = null;
      majBoussole(el, cfg);
    };
    const fermerLoupe = () => { cfg.loupe = null; cfg.grappe = null; majBoussole(el, cfg); };
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && cfg.loupe) { fermerLoupe(); el.querySelector('.bq__zone')?.focus(); }
    });
    el.addEventListener('click', (e) => {
      const lp = e.target.closest('[data-bq-loupe]');
      if (lp) {
        const v = lp.dataset.bqLoupe;
        if (v === 'sortir') { fermerLoupe(); el.querySelector('.bq__zone')?.focus(); return; }
        if (v.startsWith('zone:')) ouvrirLoupe(zonesDenses()[+v.slice(5)] || []);
        else if (v.startsWith('cand:')) ouvrirLoupe(zoneDe(v.slice(5)) || [v.slice(5)], true);
        el.querySelector('.bq__retour')?.focus();
        return;
      }
      const btn = e.target.closest('[data-bq-sel]');
      if (btn) { choisir(btn.dataset.bqSel); return; }
      const svg = e.target.closest('svg.boussole');
      if (!svg || typeof svg.getScreenCTM !== 'function') return;
      e.preventDefault(); // un point est un lien (sans JavaScript) : ici, on affiche le détail à la place
      const m = svg.getScreenCTM();
      if (!m) return;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      const direct = e.target.closest('[data-bp]')?.dataset.bp;
      // Toucher : le doigt est plus large qu'un point, on regarde tous les points à sa portée.
      const souris = e.pointerType === 'mouse';
      const portee = (tol) => cfg.pts.filter((o) => Math.hypot(o.x - pt.x, o.y - pt.y) <= o.r + 5 + tol)
        .sort((a, b) => Math.hypot(a.x - pt.x, a.y - pt.y) - Math.hypot(b.x - pt.x, b.y - pt.y)).map((o) => o.c.id);
      if (cfg.loupe) {
        // Dans la loupe, les points sont espacés : on prend le plus proche du doigt ou de la souris
        const ici = direct || portee(souris ? 0 : 10)[0];
        if (ici) choisir(ici);
        return;
      }
      const aPortee = portee(souris ? 3 : 14);
      const vise = souris ? direct : (aPortee.length === 1 ? aPortee[0] : null);
      // Zone serrée : on l'agrandit à la loupe. Si un point précis est visé (clic de souris, ou toucher sans
      // ambiguïté), il est aussi sélectionné ; sinon le panneau liste les candidats de la zone.
      const zone = [...new Set(aPortee.flatMap((id) => zoneDe(id) || (aPortee.length > 1 ? [id] : [])))];
      if (zone.length > 1) {
        if (vise) cfg.sel = vise;
        ouvrirLoupe(zone, !!vise);
        return;
      }
      if (direct || aPortee.length === 1) return choisir(direct || aPortee[0]);
      if (cfg.sel || cfg.grappe) { cfg.sel = null; cfg.grappe = null; majBoussole(el, cfg); }
    });
    // Survol (souris) ou focus (clavier) d'un nom ou d'un point : on fait ressortir le point et son nom
    const surligner = (id) => {
      el.querySelectorAll('.bp--survol, .bq__liste .survol').forEach((x) => x.classList.remove('bp--survol', 'survol'));
      const bulle = el.querySelector('.bp__bulle');
      if (bulle) bulle.innerHTML = '';
      if (!id) return;
      el.querySelector(`[data-bp="${id}"]`)?.classList.add('bp--survol');
      el.querySelector(`[data-bp-rappel="${id}"]`)?.classList.add('bp--survol');
      el.querySelector(`.bq__liste [data-bq-sel="${id}"]`)?.classList.add('survol');
      const o = cfg.pts.find((p) => p.c.id === id);
      if (!o || !bulle) return;
      const b = fvDe(o.c).boussole;
      bulle.innerHTML = `<rect class="bp__bulle-fond" rx="5" height="18"/><text class="bp__bulle-texte">${esc(o.c.nom)} ${coord(b.eco)} · ${coord(b.soc)} · ${nbSourceesDe(o.c)}/${nbPropsGrille()}</text>`;
      const t = bulle.querySelector('text'), rect = bulle.querySelector('rect');
      const larg = (typeof t.getComputedTextLength === 'function' ? t.getComputedTextLength() : 80) + 10;
      // À droite du point, sinon à gauche, sinon au-dessus ou en dessous : jamais coupée ni sur le point
      const droite = o.x + o.r + 6, aGauche = droite - 2 * o.r - 12 - larg;
      const aCote = droite + larg <= BQ.W - 2 ? droite : aGauche >= 2 ? aGauche : null;
      const gauche = aCote ?? Math.max(2, Math.min(BQ.W - 2 - larg, o.x - larg / 2));
      const haut = aCote != null ? Math.max(2, o.y - 9) : o.y - o.r - 24 > 2 ? o.y - o.r - 24 : o.y + o.r + 6;
      rect.setAttribute('x', gauche); rect.setAttribute('y', haut); rect.setAttribute('width', larg);
      t.setAttribute('x', gauche + 5); t.setAttribute('y', haut + 13);
    };
    el.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const id = e.target.closest('[data-bp]')?.dataset.bp || e.target.closest('.bq__liste [data-bq-sel]')?.dataset.bqSel;
      surligner(id || null);
    });
    el.addEventListener('pointerleave', () => surligner(null));
    el.addEventListener('focusin', (e) => { const id = e.target.closest('.bq__liste [data-bq-sel]')?.dataset.bqSel; if (id) surligner(id); });
    el.addEventListener('focusout', () => surligner(null));
  });
}

const creditFV = (avecSite = false) => FV() ? `<p class="mono small credit">Positions : <a href="${esc(FV().page)}" target="_blank" rel="noopener">France-Vote</a>, lecture éditoriale indicative, licence ${esc(FV().licence)} — données du ${esc(dateFr(FV().recupereLe))}. Boussole, proximités et statistiques calculées par Programmes 2027 sur les seules positions dont la source est publiée ; les lectures indicatives, sans source, ne comptent pas.${avecSite ? ' Pour les candidats que France-Vote n\'évalue pas, positions relevées par Programmes 2027, uniquement quand une prise de position sourcée existe.' : ''}</p>` : '';

// Une ligne de la grille sur la fiche. Lecture indicative (sans source publiée) : même valeur, présentée à part et grisée.
function lignePosition(p, f) {
  const v = f.brutes[p.id], src = f.sources?.[p.id];
  const sourcee = estSourcee(f, p.id);
  return `<div class="pos${sourcee ? '' : ' pos--indicatif'}" data-pos="${p.id}"${sourcee ? '' : ' data-indicatif=""'}>
    <div class="pos__texte"><strong>${esc(p.court)}</strong><span>${esc(p.texte)}</span>
      ${sourcee ? sourceHtml(src.url, `source : ${esc(src.editeur || new URL(src.url).hostname)}, ${esc(dateSource(src))} ↗`, { src }) + (estPerdue(src.url) && dateSource(src) === SANS_DATE ? ` <span class="annee">(${SANS_DATE})</span>` : '') : '<span class="pos__indicatif">lecture indicative, sans source publiée</span>'}</div>
    ${chip(v)}
  </div>`;
}
// Bloc replié des lectures indicatives de France-Vote (fiche et comparateur) : valeurs inchangées, hors calculs.
const titreIndicatives = (n) => `Lectures indicatives de France-Vote, sans source publiée (${n})`;
const noteIndicatives = () => `<p class="small bloc-indicatif__note">Reprises telles quelles de France-Vote, qui ne publie pas de source pour ces positions. Elles n'entrent dans aucun calcul du site&nbsp;: ni boussole, ni proximité, ni statistique. ${aideTexte('lectures-indicatives', 'Pourquoi ?')}</p>`;

function blocPositionsFiche(c) {
  if (!FV()) return '';
  const f = fvDe(c);
  const nbProp = FV().propositions.length;
  if (!f) return `<section class="section alerte"><b>${nbProp} PROPOSITIONS</b> — Aucune prise de position ${esc(de(`${c.prenom} ${c.nom}`))} n'a encore été relevée sur les ${nbProp} propositions du comparateur (retraites, SMIC, immigration, nucléaire, Europe…). Elles apparaîtront ici dès qu'une position sourcée sera publiée. ${aideTexte('grille', 'Comment sont relevées les positions ?')}</section>`;
  const props = FV().propositions;
  const sourcees = props.filter((p) => estSourcee(f, p.id));
  const indicatives = props.filter((p) => typeof f.brutes[p.id] === 'number' && !estSourcee(f, p.id));
  const nonEval = nbProp - sourcees.length - indicatives.length;
  const resume = [
    `<strong>${texteSourcees(sourcees.length)}</strong>`,
    indicatives.length ? `${plur(indicatives.length, 'lecture indicative', 'lectures indicatives')} de France-Vote, sans source` : '',
    nonEval ? `${nonEval} non évaluée${nonEval > 1 ? 's' : ''}, faute de prise de position publique sourcée` : '',
  ].filter(Boolean).join(' · ');
  // Positions sourcées : par thème quand elles sont nombreuses, sinon en une seule liste
  const themes = Object.entries(FV().themes).map(([tid, tlib]) => [tid, tlib, sourcees.filter((p) => p.theme === tid)]).filter(([, , ps]) => ps.length);
  const blocSourcees = !sourcees.length ? '<p class="small">Aucune position sourcée pour l\'instant.</p>'
    : sourcees.length <= 10 ? `<div class="theme-bloc">${sourcees.map((p) => lignePosition(p, f)).join('')}</div>`
      : themes.map(([tid, tlib, ps], i) => {
        const t = themeDeGroupeGrille(tid);
        return `<details class="theme-bloc${t ? ' theme-bloc--couleur' : ''}" style="${styleTheme(t)}" ${i === 0 ? 'open' : ''}><summary>${t ? picto(t) : ''}${esc(tlib)} <span class="compte">${ps.length}</span></summary>${ps.map((p) => lignePosition(p, f)).join('')}</details>`;
      }).join('');
  return `
      <section class="section carte" style="${styleCouleur(c)}" id="positions">
        <h2 class="section-titre">Ses positions sur ${nbProp} propositions ${aide('grille', 'D\'où viennent ces positions ?')}</h2>
        <p style="margin:0 0 12px">${resume}. Seules les positions sourcées comptent pour la boussole, les proximités et les statistiques.</p>
        ${legendeNiveaux()}
        ${blocSourcees}
        ${indicatives.length ? `
        <details class="theme-bloc bloc-indicatif">
          <summary>${titreIndicatives(indicatives.length)}</summary>
          ${noteIndicatives()}
          ${indicatives.map((p) => lignePosition(p, f)).join('')}
        </details>` : ''}
        ${creditFV(f.origine === 'site')}
      </section>`;
}

function blocPositionsComparees(choisis) {
  if (!FV()) return '';
  const avec = choisis.filter(fvDe);
  const nb = FV().propositions.length;
  if (!avec.length) return `<section class="section alerte"><b>${nb} PROPOSITIONS</b> — Aucun des candidats choisis n'a encore de position relevée sur les ${nb} propositions.</section>`;
  const proxi = choisis.length === 2 ? proximiteDetail(choisis[0], choisis[1]) : null;
  const avecSite = choisis.some((c) => fvDe(c)?.origine === 'site');
  const notes = notesPerdues();
  // Une case : position sourcée (lien vers la source), lecture indicative (grisée, en pointillés, hors calculs) ou non évaluée
  const cellule = (c, p) => {
    const f = fvDe(c), v = f?.brutes?.[p.id];
    if (typeof v !== 'number') return `<td>${chip(undefined)}</td>`;
    if (!estSourcee(f, p.id)) return `<td class="case-indicative" data-indicatif=""><span class="indicatif" title="Lecture indicative de France-Vote, sans source publiée : hors calculs">${chip(v)}</span><span class="vh"> (lecture indicative, sans source)</span></td>`;
    return `<td>${chip(v)} ${sourceEtAnnee(f.sources[p.id], '↗', { attrs: ' aria-label="source"', notes })}</td>`;
  };
  // Les propositions où au moins un des candidats choisis a une position sourcée d'abord ;
  // celles où aucun n'en a sont regroupées dans un bloc replié (lectures indicatives seulement, ou rien).
  const auMoinsUne = (p) => choisis.some((c) => estSourcee(fvDe(c), p.id));
  const tableau = () => debutTableau(choisis, 'Proposition', { classe: 'matrice--pos', sous: (c) => `<span class="th-nb small">${nbSourceesDe(c)}/${nb} sourcées</span>` });
  const corps = (filtre) => Object.entries(FV().themes).map(([tid, tlib]) => {
    const ps = FV().propositions.filter((p) => p.theme === tid && filtre(p));
    if (!ps.length) return '';
    const t = themeDeGroupeGrille(tid);
    return `
            <tr class="ligne-theme${t ? ' ligne-theme--couleur' : ''}" style="${styleTheme(t)}"><th scope="rowgroup" colspan="${choisis.length + 1}">${t ? picto(t) : ''}${esc(tlib)}</th></tr>
            ${ps.map((p) => `<tr data-prop="${p.id}"><th scope="row" title="${esc(p.texte)}">${esc(p.court)}</th>${choisis.map((c) => cellule(c, p)).join('')}</tr>`).join('')}`;
  }).join('');
  const nbPrincipal = FV().propositions.filter(auMoinsUne).length;
  const nbReste = nb - nbPrincipal;
  const resteIndicatif = FV().propositions.filter((p) => !auMoinsUne(p) && choisis.some((c) => typeof fvDe(c)?.brutes?.[p.id] === 'number')).length;
  return `
    <section class="section">
      <h2 class="section-titre">Les ${nb} propositions face à face ${aide('grille', 'D\'où viennent ces positions ?')}${proxi?.p != null ? ` · proximité ${proxi.p}&nbsp;% ${aide('proximite', 'Comment est calculée la proximité ?')}` : ''}</h2>
      ${legendeNiveaux()}
      <p class="small" style="margin:0 0 10px">Positions sourcées en clair, avec leur source (↗) et l'année de cette source. <span class="indicatif-cle">Grisé, en pointillés</span>&nbsp;: lecture indicative de France-Vote, sans source publiée, qui n'entre dans aucun calcul. ${choisis.length === 2 ? (proxi.p != null ? `Proximité calculée sur ${plur(proxi.n, 'proposition')} où les deux ont une position sourcée.` : `Proximité non calculée&nbsp;: ${plur(proxi.n, 'proposition')} avec une position sourcée des deux côtés (il en faut ${MIN_COMMUNES}).`) : ''}</p>
      ${nbPrincipal ? `
      ${glisser(choisis.length)}<div class="matrice-wrap">
        ${tableau()}
          <tbody>${corps(auMoinsUne)}
          </tbody>
        </table>
      </div>${notes.bloc()}` : `<p class="small">Aucune position sourcée pour ces candidats sur les ${nb} propositions.</p>`}
      ${nbReste ? `
      <details class="theme-bloc bloc-indicatif">
        <summary>${resteIndicatif ? titreIndicatives(nbReste) : `Propositions sans position sourcée (${nbReste})`}</summary>
        ${resteIndicatif ? noteIndicatives() : ''}
        ${glisser(choisis.length)}<div class="matrice-wrap">
          ${tableau()}
            <tbody>${corps((p) => !auMoinsUne(p))}
            </tbody>
          </table>
        </div>
      </details>` : ''}
      ${creditFV(avecSite)}
    </section>`;
}

// ---------- Liste officielle (Conseil constitutionnel, mars 2027) ----------
const LO = () => state.listeOfficielle;
// Nombre affiché avec « en lice » (introduction de l'accueil et en-tête) : une fois publiée, la liste officielle fait
// foi, y compris pour un candidat qui n'a pas encore de fiche ici. « Candidats déclarés » (bandeau) est un autre nombre.
const nbEnLice = () => (LO() ? LO().candidats : state.data.candidats).length;
// « LE PEN » -> « Le Pen », « DUPONT-AIGNAN » -> « Dupont-Aignan »
const casseNom = (s) => String(s).toLocaleLowerCase('fr').replace(/(^|[\s'’-])(\p{L})/gu, (m, sep, l) => sep + l.toLocaleUpperCase('fr'));
const officiel = (c) => LO()?.candidats.find((x) => x.id === c.id) || null;
const tagOfficiel = (c) => !LO() ? '' : officiel(c)
  ? `<span class="tag tag--complet">✓ Candidat${c.prenom && /e$/.test(c.statut) ? 'e' : ''} officiel${/e$/.test(c.statut) ? 'le' : ''} · n° ${officiel(c).ordre}</span>`
  : '<span class="tag tag--non">Non retenu</span>';

function blocListeOfficielle() {
  const l = LO();
  if (!l) return '';
  return `
    <section class="section carte" style="border-color:var(--encre)">
      <h2 class="section-titre">✓ La liste officielle des candidats</h2>
      <p style="margin:0 0 12px">Arrêtée par le Conseil constitutionnel${l.date ? ` le ${esc(dateFr(l.date))}` : ''} : <strong>${plur(l.candidats.length, 'candidat')}</strong>, dans l'ordre du tirage au sort (ordre des panneaux et des bulletins).</p>
      <ol class="liste-officielle">${l.candidats.map((x) => {
        const c = x.id ? parId(x.id) : null;
        return `<li>${c ? `<a href="${URLS.candidat(c.id)}" style="${styleCouleur(c)}">${avatar(c, 'sm')}<span><b>${x.ordre}.</b> ${esc(c.prenom)} ${esc(c.nom)}</span></a>` : `<span class="lo-sans"><b>${x.ordre}.</b> ${esc(x.prenom)} ${esc(casseNom(x.nom))}</span>`}</li>`;
      }).join('')}</ol>
      <p class="mono small credit">Source : <a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.decision || 'décision du Conseil constitutionnel')}</a></p>
    </section>`;
}

// ---------- Parrainages ----------
const P = () => state.parrainages;
const collecteOuverte = () => ['en-cours', 'cloture'].includes(P()?.statut);
const seuil = () => P()?.regles?.seuil || 500;
// La date limite est celle du décret, pas de la collecte, qui ouvre le lendemain de sa publication.
// (Même phrase dans la FAQ de la page Signatures, scripts/build-site.mjs.)
const ouvertureCollecte = () => `le lendemain de la publication du décret de convocation des électeurs, qui doit paraître au plus tard le ${dateFr(state.data.meta.election.convocationAuPlusTard)}`;

function texteParrainagesTicker() {
  if (!collecteOuverte()) return 'Parrainages : 500 signatures d\'élus nécessaires, collecte début 2027';
  const q = Object.values(P().candidats).filter((x) => x.seuilAtteint).length;
  return `Parrainages : ${plur(q, 'candidat qualifié', 'candidats qualifiés')} au ${dateFr(P().dernierePublication)}`;
}

function barreParrainages(id, compact = false) {
  const f = P()?.candidats?.[id];
  const n = f?.total || 0;
  const pct = Math.min(100, (n / seuil()) * 100);
  const ok = f?.seuilAtteint;
  return `<div class="jauge ${ok ? 'jauge--ok' : ''}" role="img" aria-label="${n} parrainages sur ${seuil()}">
      <div class="jauge__barre"><span style="width:${pct}%"></span></div>
      <div class="jauge__texte mono"><b>${n}</b>/${seuil()} signatures${ok ? ' · ✓ qualifié' : ''}${!compact && f ? ` · ${f.departements} départements` : ''}</div>
    </div>`;
}

function sparkline(hist) {
  if (!hist?.length || hist.length < 2) return '';
  const w = 300, h = 70, max = Math.max(seuil(), hist.at(-1).cumul);
  const x = (i) => (i / (hist.length - 1)) * w;
  const y = (v) => h - (v / max) * h;
  const pts = hist.map((p, i) => `${x(i).toFixed(1)},${y(p.cumul).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 -4 ${w} ${h + 8}" preserveAspectRatio="none" role="img" aria-label="Évolution des parrainages">
    <line x1="0" x2="${w}" y1="${y(seuil())}" y2="${y(seuil())}" class="spark__seuil"/>
    <polyline points="${pts}" class="spark__ligne"/>
  </svg>`;
}

function blocParrainagesFiche(c) {
  const p = P();
  if (!p) return '';
  if (!collecteOuverte()) {
    return `<section class="section alerte"><b>PARRAINAGES</b> — La collecte des 500 signatures d'élus n'a pas encore commencé (ouverture ${esc(ouvertureCollecte())}). Le compteur s'affichera ici automatiquement. <a href="${URLS.signatures()}">En savoir plus</a></section>`;
  }
  const f = p.candidats[c.id];
  return `
      <section class="section carte" style="${styleCouleur(c)}">
        <h2 class="section-titre">Parrainages</h2>
        ${barreParrainages(c.id)}
        ${f ? `${sparkline(f.historique)}
        <p class="small" style="margin:8px 0 0">${Object.entries(f.mandats).slice(0, 4).map(([m, n]) => `${esc(m)} : <b>${n}</b>`).join(' · ')}</p>` : '<p class="small">Aucun parrainage validé publié pour l\'instant.</p>'}
        <p class="mono small credit">Source : Conseil constitutionnel · publication du ${esc(dateFr(p.dernierePublication))}</p>
      </section>`;
}

function vueParrainages() {
  const p = P();
  const d = state.data;
  const regles = p?.regles || { seuil: 500, minDepartements: 30, maxParDepartement: 50 };
  const intro = `
    <section class="hero">
      <span class="pill"><span class="dot-live"></span><span>${collecteOuverte() ? `Publication du ${esc(dateFr(p.dernierePublication, { day: 'numeric', month: 'long' }))}` : 'Collecte pas encore ouverte'}</span></span>
      <h1>Les <span class="surligne-rose">500 signatures</span>, <span class="surligne-noir">le compteur.</span></h1>
      <p class="chapo">Pour être candidat, il faut le parrainage d'au moins ${regles.seuil} élus. Le Conseil constitutionnel publie les signatures validées au moins deux fois par semaine : ce compteur se met à jour tout seul.</p>
    </section>
    <section class="section carte">
      <h2 class="section-titre">Les règles en trois lignes</h2>
      <div class="etapes">
        <div class="etape"><span class="etape__num">1</span><div><strong>${regles.seuil} signatures</strong> d'élus (maires, parlementaires, conseillers départementaux et régionaux…).</div></div>
        <div class="etape"><span class="etape__num">2</span><div>Venant d'au moins <strong>${regles.minDepartements} départements</strong> ou collectivités d'outre-mer.</div></div>
        <div class="etape"><span class="etape__num">3</span><div>Pas plus de <strong>${regles.maxParDepartement} signatures</strong> comptées par département (un dixième).</div></div>
      </div>
    </section>`;

  if (!collecteOuverte()) {
    app.innerHTML = intro + `
    <section class="section">
      <div class="panneau">
        <div class="panneau__titre"><span>CALENDRIER</span><span class="live">● EN ATTENTE</span></div>
        <hr>
        <div class="panneau__stats" style="grid-template-columns:1fr">
          <div><span>Ouverture :</span> <b>${esc(ouvertureCollecte())}</b></div>
          <div><span>Clôture :</span> <b>${esc(dateFr(d.meta.election.clotureParrainages))} au plus tard</b></div>
          <div><span>Dernière vérification :</span> <b>${esc(dateFr(p?.verifieLe))}</b></div>
        </div>
      </div>
    </section>
    <section class="section alerte">La <strong>liste officielle des candidats</strong> sera arrêtée par le Conseil constitutionnel à l'issue de la collecte (mars 2027). Elle s'affichera automatiquement sur ce site.</section>
    <section class="section alerte">Aucun parrainage n'est encore publié. Dès la première publication officielle, le classement de tous les candidats apparaîtra ici, ainsi qu'une jauge sur chaque fiche.</section>`;
    return;
  }

  const lignes = Object.entries(p.candidats).map(([id, f]) => ({ c: parId(id), f }))
    .concat(Object.entries(p.nonRattaches || {}).map(([nom, f]) => ({ c: null, nom, f })))
    .sort((a, b) => b.f.total - a.f.total || (a.c && b.c ? comparerCandidats(a.c, b.c) : (a.c ? 0 : 1) - (b.c ? 0 : 1) || comparerTextes(a.nom, b.nom)));
  const qualifies = lignes.filter((l) => l.f.seuilAtteint).length;
  // Les candidats suivis par le site restent toujours dans la liste principale
  const principales = lignes.filter((l) => l.c || l.f.total >= 50);
  const petites = lignes.filter((l) => !l.c && l.f.total < 50);
  const sansParrain = candidatsTries().filter((c) => !p.candidats[c.id]);

  app.innerHTML = intro + `
    <section class="section">
      <div class="panneau">
        <div class="panneau__titre"><span>LE TABLEAU DE BORD</span><span class="live">● ${p.statut === 'cloture' ? 'CLOS' : 'LIVE'}</span></div>
        <div class="panneau__gros">${p.total.toLocaleString('fr-FR')}</div><div class="panneau__sous">parrainages validés au ${esc(dateFr(p.dernierePublication))}</div>
        <hr>
        <div class="panneau__stats">
          <div><b>${qualifies}</b> <span>qualifiés</span></div>
          <div><b>${lignes.length}</b> <span>personnes parrainées</span></div>
        </div>
      </div>
    </section>
    <section class="section carte" style="padding:0;overflow:hidden">
      ${principales.map(ligneParrainage).join('')}
    </section>
    ${petites.length ? `
    <details class="section theme-bloc">
      <summary>Autres personnes parrainées (moins de 50 signatures) <span class="compte">${petites.length}</span></summary>
      ${petites.map(ligneParrainage).join('')}
    </details>` : ''}
    ${sansParrain.length ? `<p class="small mono">Aucun parrainage publié : ${sansParrain.map((c) => esc(c.nom)).join(', ')}.</p>` : ''}
    <p class="small mono">Source : <a href="${esc(p.source)}" target="_blank" rel="noopener">données ouvertes du Conseil constitutionnel</a> · vérifié le ${esc(dateFr(p.verifieLe))}.</p>`;
  hydraterPhotos(app);
}

function ligneParrainage({ c, nom, f }) {
  return `
        <div class="ligne-cand" ${c ? `style="${styleCouleur(c)}"` : ''}>
          ${c ? avatar(c, 'sm') : '<span class="avatar avatar--sm" style="--c:#ddd"><span class="avatar__init">?</span></span>'}
          <div class="ligne-cand__corps">
            ${c ? `<a class="ligne-cand__nom" href="${URLS.candidat(c.id)}">${esc(c.prenom)} ${esc(c.nom)}</a> ${pastilleParti(c)}` : `<span class="ligne-cand__nom">${esc(nom)}</span>`}
            ${c ? barreParrainages(c.id) : `<div class="jauge ${f.seuilAtteint ? 'jauge--ok' : ''}"><div class="jauge__barre"><span style="width:${Math.min(100, f.total / seuil() * 100)}%"></span></div><div class="jauge__texte mono"><b>${f.total}</b>/${seuil()}${f.seuilAtteint ? ' · ✓ qualifié' : ''} · ${f.departements} départements</div></div>`}
          </div>
        </div>`;
}

function blocDuels(c) {
  if (!estPrincipal(c)) return '';
  const autres = principaux().filter((x) => x.id !== c.id);
  if (!autres.length) return '';
  return `
      <section class="section">
        <h2 class="section-titre">Comparer ${esc(c.prenom)} ${esc(c.nom)} avec…</h2>
        <div class="duels">${autres.map((x) => `<a class="duel" href="${lienDuel(c, x)}" style="${styleCouleur(x)}">${avatar(x, 'sm')}<span>${esc(c.nom)} <b>ou</b> ${esc(x.nom)}</span></a>`).join('')}</div>
      </section>`;
}

// Duels de l'accueil : une rotation selon la date, pour que personne n'ait plus de place qu'un autre.
// Aucun critère politique, de popularité ou de volume. Une seule implémentation : la génération des pages et le
// navigateur exécutent cette fonction, avec le jour de Paris (jourParis).
//
// Tournoi toutes rondes, méthode du cercle : chacun une fois par jour, et tous les duels avant une répétition.
//   ids  : tous ceux qui ont une page de duel. Leur ordre est sans effet : ils sont triés par identifiant.
//   jour : AAAA-MM-JJ. Le même jour donne toujours la même liste [[idA, idB], …].
// « 2 × jour » et non « jour » : sinon la personne qui ouvre la liste aurait toujours la même adversaire.
function duelsDuJour(ids, jour) {
  if (ids.length < 2) return [];
  const l = [...ids].sort(); // unités de code : ne dépend pas de la langue du navigateur
  if (l.length % 2) l.push(null); // nombre impair : qui tombe sur null se repose ce jour-là
  const n = l.length;
  const j = Date.parse(`${jour}T00:00:00Z`) / 86400000;
  const r = (2 * j) % (n - 1);
  const paires = [[l[r], l[n - 1]]];
  for (let i = 1; i < n / 2; i++) paires.push([l[(r + i) % (n - 1)], l[(r - i + n - 1) % (n - 1)]]);
  // Chacun ouvre la liste à son tour
  const premier = paires.findIndex((p) => p.includes(l[j % n]));
  return [...paires.slice(premier), ...paires.slice(0, premier)].filter((p) => !p.includes(null));
}

function blocDuelsDuJour(jour = jourParis()) {
  const ids = principaux().map((c) => c.id);
  const duels = duelsDuJour(ids, jour).map(([a, b]) => duelIds(parId(a), parId(b)).map(parId));
  const n = ids.length;
  const presence = n % 2
    ? `Sur les ${n} personnes qui ont au moins trois mesures sourcées, ${n - 1} y figurent une fois et une se repose, à tour de rôle`
    : `Chacune des ${n} personnes qui ont au moins trois mesures sourcées y figure une fois`;
  return `
    <section class="section" id="duels-du-jour" data-jour="${esc(jour)}" aria-labelledby="titre-duels">
      <h2 class="section-titre" id="titre-duels">Les duels</h2>
      ${duels.length ? `<p class="duels__regle">Duels du ${esc(jourFr(jour))}. ${presence}&nbsp;; les paires et leur ordre changent chaque jour, selon la date seule. ${aideTexte('duels', 'Comment ça marche ?')}</p>` : ''}
      <p class="duels__choisir"><a class="btn btn--noir" href="${URLS.comparer()}">Choisir moi-même deux noms</a></p>
      ${duels.length ? `<div class="duels">${duels.map(([a, b]) => `<a class="duel" href="${lienDuel(a, b)}"><span class="duel__avatars">${avatar(a, 'sm')}${avatar(b, 'sm')}</span><span>${esc(a.nom)} <b>ou</b> ${esc(b.nom)}</span></a>`).join('')}</div>` : ''}
    </section>`;
}

// Anciens prétendants : le même gabarit pour tous. Un fait s'affiche avec sa source ; un jour ou un soutien non établi
// (null dans data/candidats.json, contrôlé par scripts/lib-retraits.mjs) est dit tel quel, sans rien supposer.
function finDeCandidature(r) {
  if (r.motif === 'sans-annonce') return 'aucune annonce de retrait trouvée';
  const jour = esc(jourFr(r.retrait));
  if (!jour) return 'jour du retrait non établi';
  return r.motif === 'primaire' ? `fin de candidature le ${jour}, à l'issue d'une primaire` : `retrait le ${jour}`;
}
const sourcesRetrait = (sources) => `(${sources.map((s) => sourceHtml(s.url, `${esc(s.editeur)}, ${esc(jourFr(s.date))}&nbsp;↗`, { src: s, attrs: ` title="${esc(s.titre)}"` })).join('&nbsp;; ')})`;

function blocRetires() {
  const d = state.data;
  if (!d.retires?.length && !d.pressentis?.length) return '';
  return `
    <section class="section carte carte--creme">
      ${d.retires?.length ? `
      <h2 class="section-titre">Ils ne sont plus en lice</h2>
      <ul class="liste-simple retires">${[...d.retires].sort((a, b) => comparerNomsComplets(a.nom, b.nom)).map((r) => `<li><strong>${esc(r.nom)}</strong> <span class="small">(${esc(r.parti)})</span>
        <span class="retires__fait">${finDeCandidature(r)} ${sourcesRetrait(r.sources)}</span>
        <span class="retires__fait">${r.ralliement ? `soutient ${esc(r.ralliement.a)} ${sourcesRetrait([r.ralliement.source])}` : 'aucun ralliement annoncé à notre connaissance'}</span></li>`).join('')}</ul>
      <p class="small retires__recherche">Par ordre alphabétique du nom. Dernière recherche&nbsp;: ${esc(jourFr(d.retires.map((r) => r.verifieLe).sort()[0]))}. ${aideTexte('retraits', 'Ce qui compte comme un ralliement')}</p>` : ''}
      ${d.pressentis?.length ? `
      <h2 class="section-titre" style="margin-top:18px">Pourraient se déclarer</h2>
      <p class="small" style="margin:0">${[...d.pressentis].sort(comparerNomsComplets).map(esc).join(' · ')}</p>` : ''}
    </section>`;
}

// Une mesure ; c (le candidat) sert à retrouver ses chiffres de référence rattachés
function prop(p, c = null) {
  let host = '';
  try { host = p.source ? new URL(p.source).hostname.replace(/^www\./, '') : ''; } catch { /* ignore */ }
  return `<div class="prop">
    <h4>${esc(p.titre)}</h4>
    <p>${esc(p.detail)}</p>
    ${p.source ? sourceHtml(p.source, `source : ${esc(host)} ↗`) : ''}
    ${ligneRef(refsMesure(c, p))}
  </div>`;
}

// Téléphone : une seule colonne tient à côté des libellés, rien ne montrerait qu'il y en a d'autres
// Affichée seulement si le tableau de n candidats est plus large que son cadre (style.css, .glisser)
const glisser = (n) => `<p class="mono small glisser glisser--${n}"><span>← faites glisser pour voir tous les candidats →</span></p>`;
// Début d'un tableau du comparateur : la même largeur pour chaque candidat, quel que soit son contenu. Seule la colonne
// des libellés a une largeur (css, .matrice--egale) ; les autres se partagent le reste. À fermer par </table>.
const debutTableau = (choisis, coin, { classe = '', sous = () => '' } = {}) => `<table class="matrice matrice--egale${classe && ` ${classe}`}" style="--n:${choisis.length}">
          <colgroup><col class="col-libelle">${'<col>'.repeat(choisis.length)}</colgroup>
          <thead><tr><th scope="col">${coin}</th>${choisis.map((c) => `<th scope="col"><span class="th-cand">${avatar(c, 'sm')}<span>${esc(c.nom)}</span></span>${sous(c)}</th>`).join('')}</tr></thead>`;

function vueComparer(param) {
  const d = state.data;
  if (param) {
    const ids = param.split(',').filter(parId).slice(0, MAX_COMPARE);
    if (ids.length) { state.compare = ids; ecrireCompare(); }
  }
  const choisis = choisisTries();
  const themesDispo = d.themes.filter((t) => choisis.some((c) => c.propositions?.[t.id]?.length));
  if (!themesDispo.find((t) => t.id === state.themeCompare)) state.themeCompare = themesDispo[0]?.id || null;
  const notes = notesPerdues();

  app.innerHTML = `
    <section class="hero">
      <span class="pill">Le match · ${choisis.length}/${MAX_COMPARE}</span>
      ${choisis.length === 2
        ? `<h1>${esc(choisis[0].nom)} ou ${esc(choisis[1].nom)}&nbsp;: <span class="surligne-rose">les programmes 2027</span> face à face</h1>`
        : '<h1>Qui propose <span class="surligne-rose">quoi</span>&nbsp;?</h1>'}
      <p class="chapo">Touchez les visages pour ajouter ou retirer des candidats (4 maximum).</p>
    </section>

    <section class="section" id="choix-candidats">
      <p class="small regle-ordre">${REGLE_ORDRE}</p>
      <div class="selecteur" role="group" aria-label="Choisir les candidats">
        ${candidatsTries().map((c) => `
          <button type="button" class="sel" data-sel="${c.id}" aria-pressed="${state.compare.includes(c.id)}">
            ${avatar(c, 'sm')}<span>${esc(c.nom)}</span>
          </button>`).join('')}
      </div>
    </section>

    ${choisis.length < 2 ? `
      <section class="section carte carte--creme"><p style="margin:0"><strong>Choisissez au moins 2 candidats</strong> pour lancer le match. Astuce : ceux qui ont le badge <span class="tag tag--complet">Programme publié</span> ou <span class="tag tag--partiel">Programme partiel</span> ont le plus de contenu.</p></section>` : `

    <section class="section">
      <h2 class="section-titre">En un coup d'œil ${aide('coup-d-oeil', 'D\'où viennent les résumés « en un coup d\'œil » ?')}</h2>
      ${glisser(choisis.length)}<div class="matrice-wrap">
        ${debutTableau(choisis, 'Enjeu')}
          <tbody>
            ${d.enjeux.map((e) => { const t = themeDEnjeu(e.id); return `<tr><th scope="row"${t ? ` class="th-theme" style="${styleTheme(t)}"` : ''}>${t ? picto(t) : ''}${esc(e.label)}${refEnTete(e.id)}</th>${choisis.map((c) => `<td>${celluleEnjeu(c, e, notes)}</td>`).join('')}</tr>`; }).join('')}
          </tbody>
        </table>
      </div>${notes.bloc()}
    </section>

    ${blocChiffresCompare(choisis)}

    <section class="section">
      <h2 class="section-titre">Thème par thème ${aide('sources', 'D\'où viennent les mesures ?')}</h2>
      ${themesDispo.length ? `
      <div class="onglets filtres" role="tablist">
        ${themesDispo.map((t) => `<button type="button" role="tab" class="filtre filtre--theme" style="${styleTheme(t)}" data-theme="${t.id}" aria-pressed="${t.id === state.themeCompare}" aria-selected="${t.id === state.themeCompare}">${picto(t)}${esc(t.label)}</button>`).join('')}
      </div>
      <div class="compare-scroll"><div class="compare" id="compare-cols"></div></div>
      <p class="mono small">← faites glisser pour voir tous les candidats →</p>` : '<div class="alerte">Aucune proposition publiée pour ces candidats pour l\'instant.</div>'}
    </section>

    ${blocPositionsComparees(choisis)}

    <section class="section">
      <button type="button" class="btn" id="partager">Partager ce match ↗</button>
    </section>`}`;

  app.querySelectorAll('[data-sel]').forEach((b) => b.addEventListener('click', () => {
    basculerCompare(b.dataset.sel);
    history.replaceState(null, '', lienChoisis());
    vueComparer();
  }));
  app.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => {
    state.themeCompare = b.dataset.theme;
    app.querySelectorAll('[data-theme]').forEach((x) => { x.setAttribute('aria-pressed', x === b); x.setAttribute('aria-selected', x === b); });
    renderColonnes(choisis);
  }));
  app.querySelector('#partager')?.addEventListener('click', partager);
  if (choisis.length >= 2 && themesDispo.length) renderColonnes(choisis);
  activerBoussoles(app);
  hydraterPhotos(app);
}

// Comparateur : les mêmes statistiques que sur la fiche, côte à côte, et la boussole des candidats choisis.
function blocChiffresCompare(choisis) {
  const st = choisis.map(statsCandidat);
  const ligne = (titre, ancre, question, cellule) => `<tr><th scope="row">${titre} ${aide(ancre, question)}</th>${st.map((s, i) => `<td>${cellule(s, choisis[i])}</td>`).join('')}</tr>`;
  const non = (t = '—') => `<span class="inconnu">${t}</span>`;
  const paires = [];
  for (let i = 0; i < choisis.length; i++) for (let j = i + 1; j < choisis.length; j++) paires.push([choisis[i], choisis[j], proximite(choisis[i], choisis[j])]);
  const places = choisis.filter((c) => fvDe(c)?.boussole?.eco != null);
  const nonPlaces = choisis.filter((c) => !places.includes(c));
  return `
    <section class="section">
      <h2 class="section-titre">En chiffres ${aide('statistiques', 'Comment sont calculées ces statistiques ?')}</h2>
      ${glisser(choisis.length)}<div class="matrice-wrap">
        ${debutTableau(choisis, 'Statistique', { classe: 'matrice--chiffres' })}
          <tbody>
            ${ligne('Programme', 'statut-programme', 'Que veut dire le statut du programme ?', (s, c) => tagProgramme(c))}
            ${ligne('Mesures relevées', 'stat-mesures', 'Que comptent les mesures relevées ?', (s) => `<b>${s.mesures}</b> <span class="small">sur ${plur(s.themes, 'thème')}</span>`)}
            ${ligne('Positions sourcées', 'stat-grille', 'D\'où viennent les positions de la grille ?', (s) => !s.grille?.sourcees ? non(`0/${nbPropsGrille()}`) : `<b>${s.grille.sourcees}/${s.grille.total}</b> <span class="small">dont ${s.grille.pourContre} pour ou contre, ${s.grille.nuance} « nuancée, non tranchée ou absente »${s.grille.indicatives ? ` ; ${plur(s.grille.indicatives, 'lecture indicative', 'lectures indicatives')} sans source, non comptée${s.grille.indicatives > 1 ? 's' : ''}` : ''}</span>`)}
            ${ligne('Boussole (sur le sourcé)', 'grille', 'Comment est calculée la boussole ?', (s, c) => s.boussole ? `<span class="mono">${coord(s.boussole.eco)} · ${coord(s.boussole.soc)}</span><br><span class="small">économie · société, sur ${texteSourcees(s.grille.sourcees)}</span>` : `${non('non placé')}<br><span class="small">${esc(raisonSansBoussole(c))}</span>`)}
            ${ligne('Le plus proche (sur le sourcé)', 'proximite', 'Comment est calculée la proximité ?', (s) => s.plusProche ? `${esc(s.plusProche.x.nom)} <b>${s.plusProche.p}&nbsp;%</b>` : non())}
            ${ligne('Désaccords avec ses plus proches (sur le sourcé)', 'stat-desaccords', 'Que sont les désaccords avec ses plus proches ?', (s) => s.desaccords == null ? non() : s.desaccords.length ? `<b>${s.desaccords.length}</b> <span class="small">${s.desaccords.map((x) => esc(x.p.court)).join(', ')}</span>` : 'Aucune')}
          </tbody>
        </table>
      </div>
      ${paires.length > 1 ? `<p class="small" style="margin:10px 0 0">Proximité deux à deux, sur les positions sourcées ${aide('proximite', 'Comment est calculée la proximité ?')} : ${paires.map(([a, b, p]) => `${esc(a.nom)}–${esc(b.nom)} <b>${p != null ? `${p}&nbsp;%` : 'non calculée'}</b>`).join(' · ')}</p>` : ''}
    </section>
    ${FV() && avecBoussole().length ? `
    <section class="section carte">
      <h2 class="section-titre">Sur la boussole ${aide('grille', 'Comment est calculée la boussole ?')}</h2>
      ${places.length ? blocBoussole('comparer', { focus: places.map((c) => c.id), large: true, table: false }) : ''}
      ${places.length ? `<p class="small" style="margin:12px 0 0">${places.map((c) => `${esc(c.nom)}&nbsp;: ${esc(texteSourcees(nbSourceesDe(c)))}`).join(' · ')}.</p>` : ''}
      ${nonPlaces.length ? `<p class="small" style="margin:12px 0 0">Pas encore de boussole&nbsp;: ${nonPlaces.map((c) => `${esc(`${c.prenom} ${c.nom}`)} (${esc(raisonSansBoussole(c))})`).join(', ')}. ${aideTexte('grille', 'Pourquoi ?')}</p>` : ''}
    </section>` : ''}`;
}

function renderColonnes(choisis) {
  const el = document.getElementById('compare-cols');
  if (!el) return;
  const t = state.themeCompare;
  el.innerHTML = choisis.map((c) => `
    <div class="col" style="${styleCouleur(c)}">
      <div class="col__tete">${avatar(c, 'sm')}<a href="${URLS.candidat(c.id)}">${esc(c.prenom)} ${esc(c.nom)}<br><small class="mono">${esc(c.partiCourt)}</small></a></div>
      <div class="col__corps">${c.propositions?.[t]?.length ? c.propositions[t].map((p) => prop(p, c)).join('') : '<p class="vide">Pas de proposition publiée sur ce thème.</p>'}</div>
    </div>`).join('');
  hydraterPhotos(el);
}

async function partager() {
  const url = new URL(lienChoisis(), location.origin).href;
  const noms = choisisTries().map((c) => c.nom).join(' vs ');
  try {
    if (navigator.share) await navigator.share({ title: `${noms} — Programmes 2027`, url });
    else { await navigator.clipboard.writeText(url); alert('Lien copié !'); }
  } catch { /* annulé */ }
}

function vueThemes() {
  const d = state.data;
  app.innerHTML = `
    <section class="hero">
      <span class="pill">Par thème</span>
      <h1>Un sujet, <span class="surligne-noir">tous les candidats.</span></h1>
    </section>
    <section class="section themes-grille">
      ${d.themes.map((t) => {
        const n = d.candidats.filter((c) => c.propositions?.[t.id]?.length).length;
        const q = questionsDuTheme(t).length;
        return `<a class="theme-tuile" href="${URLS.theme(t.id)}" style="${styleTheme(t)}"><span class="theme-tuile__picto">${picto(t)}</span>${esc(t.label)}<small>${plur(n, 'candidat')}${q ? ` · ${plur(q, 'question')}` : ''}</small></a>`;
      }).join('')}
    </section>`;
}

function vueTheme(id) {
  const d = state.data;
  const t = d.themes.find((x) => x.id === id);
  if (!t) return vue404();
  const avec = candidatsTries().filter((c) => c.propositions?.[t.id]?.length);
  const sans = candidatsTries().filter((c) => !c.propositions?.[t.id]?.length);
  const nbMesures = avec.reduce((n, c) => n + c.propositions[t.id].length, 0);
  const bords = state.data.bords.filter((b) => avec.some((c) => c.bord === b.id));
  const qpq = blocQuiPenseQuoi(t);
  app.innerHTML = `
    <a class="lien-retour" href="${URLS.themes()}">← Tous les thèmes</a>
    <section class="hero theme-entete" style="${styleTheme(t)}">
      <span class="theme-entete__picto">${picto(t)}</span>
      <span class="pill">Thème</span>
      <h1>${esc(t.label)}</h1>
      <p class="chapo">Que proposent les candidats à la présidentielle 2027 sur ce sujet&nbsp;? Chaque mesure avec sa source. ${REGLE_ORDRE}</p>
      <p class="theme-entete__raccourcis">${qpq ? '<a href="#qui-pense-quoi">Qui pense quoi ↓</a> ' : ''}<a href="#mesures">Les mesures ↓</a></p>
    </section>

    ${qpq}

    <section class="section" id="mesures" aria-labelledby="titre-mesures">
      <h2 class="section-titre" id="titre-mesures">Les mesures, candidat par candidat ${aide('sources', 'D\'où viennent les mesures ?')}</h2>
      ${avec.length ? `
      <div class="filtres mesures__filtres" role="group" aria-label="Filtrer par bord politique" data-js-seulement hidden>
        <button class="filtre" type="button" data-bord-mesures="" aria-pressed="true">Tous</button>${bords.map((b) => `<button class="filtre" type="button" data-bord-mesures="${b.id}" aria-pressed="false"><span class="pastille" style="background:${esc(couleurBord(b.id))}"></span>${esc(b.label)}</button>`).join('')}
      </div>
      <div class="mesures__ligne">
        <p class="mesures__compte" aria-live="polite" data-total-cands="${avec.length}"><b>${plur(avec.length, 'candidat')}</b> · ${plur(nbMesures, 'mesure')}, chacune avec sa source</p>
        <button type="button" class="lien-bouton mesures__tout" aria-pressed="false" data-js-seulement hidden>Tout ouvrir</button>
      </div>
      <div class="cartes-mesures">
        ${avec.map((c) => carteMesures(c, t)).join('')}
      </div>` : '<p class="vide">Aucune proposition publiée pour l\'instant.</p>'}
    </section>
    ${sans.length ? `<p class="small mono">Rien de publié sur ce thème : ${sans.map((c) => esc(c.nom)).join(', ')}.</p>` : ''}`;
  hydraterPhotos(app);
  activerMesures();
  activerQuiPenseQuoi();
}

// Carte repliable des mesures d'un candidat sur un thème. Fermée dans le HTML (la page s'ouvre courte), mais tout le
// texte y est : lisible sans JavaScript (<details> natif), indexable, et retrouvé par la recherche du navigateur.
function carteMesures(c, t) {
  const ps = c.propositions[t.id];
  return `
        <details class="carte-mesures" data-bord="${esc(c.bord)}" style="${styleCouleur(c)}">
          <summary>
            ${avatar(c, 'sm')}
            <span class="carte-mesures__qui"><span class="carte-mesures__nom">${esc(c.prenom)} ${esc(c.nom)}</span><span class="carte-mesures__meta">${pastilleParti(c)}<span class="carte-mesures__nb">${plur(ps.length, 'mesure')}</span></span></span>
          </summary>
          <div class="carte-mesures__corps">
            ${ps.map((p) => prop(p, c)).join('')}
            <p class="carte-mesures__fiche"><a href="${URLS.candidat(c.id)}">Tout le programme ${esc(de(`${c.prenom} ${c.nom}`))} →</a></p>
          </div>
        </details>`;
}

// Filtre par bord, « tout ouvrir » et compteur (JavaScript seulement : générés masqués, voir data-js-seulement)
function activerMesures() {
  const sec = document.getElementById('mesures');
  const outils = sec?.querySelector('.mesures__filtres');
  const tout = sec?.querySelector('.mesures__tout');
  if (!outils || !tout) return;
  outils.hidden = false;
  tout.hidden = false;
  const cartes = [...sec.querySelectorAll('.carte-mesures')];
  const compte = sec.querySelector('.mesures__compte');
  const maj = (bord) => {
    let nc = 0, nm = 0;
    cartes.forEach((d) => {
      const vis = !bord || d.dataset.bord === bord;
      d.hidden = !vis;
      if (vis) { nc++; nm += d.querySelectorAll('.prop').length; }
    });
    const tc = +compte.dataset.totalCands;
    compte.innerHTML = `<b>${plur(nc, 'candidat')}</b>${bord ? ` sur ${tc}` : ''} · ${plur(nm, 'mesure')}, chacune avec sa source`;
  };
  outils.querySelectorAll('[data-bord-mesures]').forEach((b) => b.addEventListener('click', () => {
    outils.querySelectorAll('[data-bord-mesures]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    maj(b.dataset.bordMesures || null);
  }));
  tout.addEventListener('click', () => {
    const ouvrir = tout.getAttribute('aria-pressed') !== 'true';
    cartes.forEach((d) => { if (!d.hidden) d.open = ouvrir; });
    tout.setAttribute('aria-pressed', ouvrir);
    tout.textContent = ouvrir ? 'Tout fermer' : 'Tout ouvrir';
  });
}

// ---------- Page thème : « Qui pense quoi » ----------
// Pour chaque question de la grille rattachée au thème (themes[].grille), les visages de tous les candidats sur un axe
// « pour ← → contre », d'après leurs seules positions SOURCÉES (fvDe(c).positions : mêmes règles que la boussole et
// les statistiques). Sans position sourcée : un compteur repliable (<details>), visages en gris dedans. Neutralité : un
// visage par candidat, même taille pour tous, ordre du site (gauche → droite) dans chaque groupe ; aucun classement.
// Seules les questions où au moins SEUIL_QPQ candidats ont une position sourcée sont sur l'axe (questionsQpq) ; les
// autres sont listées en bas de section, avec leurs positions sourcées (rien n'est retiré de la page).
// Le HTML généré est un axe statique par question (lecture sans JavaScript, prefers-reduced-motion, moteurs de
// recherche). Avec JavaScript et mouvement permis, il devient une scène collante : au défilement, on passe d'une
// question à la suivante et les visages glissent (transform) vers leur nouvelle place.
const AXE_NIVEAUX = [2, 1, 0, -1, -2]; // de gauche (pour) à droite (contre)
// En-têtes de colonne de la scène sur téléphone (colonnes d'environ 65 px) : libellés courts, le libellé complet
// (NIVEAUX) reste en title, dans l'aria-label de chaque visage et dans l'encadré d'information.
const NIVEAUX_COURTS = { 2: 'Pour', 1: 'Plutôt pour', 0: 'Nuancé', '-1': 'Plutôt contre', '-2': 'Contre' };
const classeNiveau = (v) => (v < 0 ? `m${-v}` : String(v));
const initiales = (c) => (c.prenom[0] + c.nom.replace(/^(Le |La |De )/i, '')[0]).toUpperCase();
const visage = (c) => `<span class="visage" style="${styleCouleur(c)}">${c.photo
  ? `<img src="${esc(lien(c.photo))}" alt="" width="48" height="48" loading="lazy" decoding="async">`
  : `<span class="visage__init">${esc(initiales(c))}</span>`}</span>`;
const sourcePosition = (c, pid) => { const f = fvDe(c); return estSourcee(f, pid) ? f.sources[pid] : null; };
function libelleSource(s) {
  let hote = '';
  try { hote = new URL(s.url).hostname.replace(/^www\./, ''); } catch { /* adresse invalide : rien */ }
  return `${s.editeur || hote}, ${dateSource(s)}`;
}
function repartitionQuestion(p, cands) {
  const v = (c) => fvDe(c)?.positions?.[p.id];
  const groupes = AXE_NIVEAUX.map((n) => ({ v: n, cs: cands.filter((c) => v(c) === n && sourcePosition(c, p.id)) }));
  const places = new Set(groupes.flatMap((g) => g.cs));
  return { p, groupes, nb: places.size, sans: cands.filter((c) => !places.has(c)) };
}

// Questions du thème réparties entre l'axe (au moins SEUIL_QPQ positions sourcées) et la liste « autres questions ».
// Repli si aucune n'atteint le seuil : les QPQ_REPLI plus renseignées (au moins une position sourcée), à égalité dans
// l'ordre de la grille, puis affichées dans l'ordre de la grille. Une seule fonction pour l'axe statique, la scène
// animée et check-data (même traitement partout).
function questionsQpq(t) {
  const cands = candidatsTries();
  const reps = questionsDuTheme(t).map((p) => repartitionQuestion(p, cands));
  let axe = reps.filter((r) => r.nb >= SEUIL_QPQ);
  const repli = !axe.length;
  if (repli) {
    const garder = new Set(reps.filter((r) => r.nb).sort((a, b) => b.nb - a.nb).slice(0, QPQ_REPLI));
    axe = reps.filter((r) => garder.has(r));
  }
  return { axe, ecartees: reps.filter((r) => !axe.includes(r)), repli };
}
const texteSansPosition = (k) => `${plur(k, 'candidat')} sans position sourcée sur cette question`;
const texteNbSourcees = (k) => plur(k, 'position sourcée', 'positions sourcées');
// Compteur repliable des candidats sans position sourcée (visages gris dedans) : fermé, il tient sur une ligne
const blocSansPosition = (sans) => (sans.length ? `<details class="qpq__sans"><summary>${texteSansPosition(sans.length)}</summary><ul class="qpq__visages qpq__visages--gris">${sans.map((c) => `<li><span class="qpq__item">${visage(c)}<span class="qpq__nom">${esc(c.nom)}</span></span></li>`).join('')}</ul></details>` : '');

function blocQuiPenseQuoi(t) {
  if (!FV()) return '';
  const { axe, ecartees, repli } = questionsQpq(t);
  if (!axe.length) return ''; // aucune position sourcée sur aucune question du thème
  const cands = candidatsTries();
  const n = axe.length;
  // Document plus en ligne : le visage n'est plus un lien, son numéro renvoie à la citation sous la question
  const lienSource = (c, p, v, contenu, notes) => {
    const s = sourcePosition(c, p.id);
    if (estPerdue(s.url)) return `<span class="qpq__item" title="${esc(`${c.prenom} ${c.nom} : ${NIVEAUX[v]}. Source : ${citation(s.url, s)} — ${MENTION_PERDUE}`)}">${contenu}${notes.appel(s.url, s)}</span>`;
    return `<a class="qpq__item" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(`${c.prenom} ${c.nom} : ${NIVEAUX[v]}. Source : ${libelleSource(s)}`)}">${contenu}<span class="vh"> (source : ${esc(libelleSource(s))})</span></a>`;
  };
  const place = (c, p, v, notes) => `<li>${lienSource(c, p, v, `${visage(c)}<span class="qpq__nom">${esc(c.nom)}</span> <span class="annee">${anneeSource(sourcePosition(c, p.id))}</span> `, notes)}</li>`;
  const etape = (r, i, _, notes = notesPerdues()) => `
        <li class="qpq__etape" data-prop="${r.p.id}">
          <p class="qpq__num">${n > 1 ? `Question ${i + 1} sur ${n} · ` : ''}${esc(r.p.court)} · ${texteNbSourcees(r.nb)}</p>
          <h3 class="qpq__question">${esc(r.p.texte)}</h3>
          <p class="qpq__sens" aria-hidden="true"><span>← Pour</span><span>Contre →</span></p>
          <ol class="qpq__niveaux">${r.groupes.map((g) => `
            <li class="qpq__niveau qpq__niveau--${classeNiveau(g.v)}">${chip(g.v)}${g.cs.length ? `<ul class="qpq__visages">${g.cs.map((c) => place(c, r.p, g.v, notes)).join('')}</ul>` : '<span class="qpq__vide">personne</span>'}</li>`).join('')}
          </ol>
          ${notes.bloc()}${blocSansPosition(r.sans)}
        </li>`;
  // Questions sous le seuil : texte, nombre de positions et chaque position sourcée (nom + lien vers la source)
  const autre = (r, i, _, notes = notesPerdues()) => `
          <li class="qpq__autre" data-prop="${r.p.id}">
            <p class="qpq__autre-q"><strong>${esc(r.p.court)}</strong> · ${esc(r.p.texte)} <span class="qpq__autre-nb">(${texteNbSourcees(r.nb)})</span></p>
            ${r.nb ? `<ul class="qpq__autre-pos">${r.groupes.filter((g) => g.cs.length).map((g) => `<li>${chip(g.v)} ${g.cs.map((c) => lienSource(c, r.p, g.v, `${esc(`${c.prenom} ${c.nom}`)} <span class="annee">(${anneeSource(sourcePosition(c, r.p.id))})</span>`, notes)).join(', ')}</li>`).join('')}</ul>${notes.bloc()}` : ''}
          </li>`;
  const intro = repli
    ? `<strong>Peu de positions sourcées sur ce thème</strong>&nbsp;: aucune question n'en réunit ${SEUIL_QPQ}. ${n > 1 ? `Voici les ${n} questions les plus renseignées` : 'Voici la question la plus renseignée'} de la grille des ${nbPropsGrille()} propositions&nbsp;: une lecture très partielle (nombre de positions sourcées indiqué pour chaque question).`
    : `${n > 1 ? `${n} questions` : 'Une question'} de la grille des ${nbPropsGrille()} propositions, ${n > 1 ? 'celles' : 'celle'} où au moins ${SEUIL_QPQ} candidats ont une position sourcée.`;
  return `
    <section class="section carte qpq" id="qui-pense-quoi" style="${styleTheme(t)}" data-theme="${t.id}" data-repli="${repli}" aria-labelledby="titre-qpq">
      <h2 class="section-titre" id="titre-qpq">${picto(t)}Qui pense quoi ${aide('grille', 'D\'où viennent ces positions ?')}</h2>
      <p class="qpq__intro">${intro} Chaque visage suit la position <strong>sourcée</strong> du candidat. Un visage par candidat, même taille pour tous, sans classement. ${aideTexte('qui-pense-quoi', 'Pourquoi ces questions ?')}</p>
      <p class="small qpq__cle-annee">Sous chaque nom&nbsp;: l'année de la source.</p>
      <ol class="qpq__etapes">${axe.map(etape).join('')}</ol>
      ${ecartees.length ? `
      <details class="qpq__autres">
        <summary>${ecartees.length > 1 ? `${ecartees.length} autres questions du thème` : 'Une autre question du thème'}, moins de ${SEUIL_QPQ} positions sourcées</summary>
        <ul class="qpq__autres-liste">${ecartees.map(autre).join('')}
        </ul>
        <p class="small">Toutes les propositions, candidat par candidat&nbsp;: <a href="${URLS.statistiques()}">Statistiques</a> et <a href="${URLS.comparer()}">Comparer</a>.</p>
      </details>` : ''}
      <p class="mono small credit">Positions&nbsp;: <a href="${esc(FV().page)}" target="_blank" rel="noopener">France-Vote</a>, licence ${esc(FV().licence)}, données du ${esc(dateFr(FV().recupereLe))}${cands.some((c) => fvDe(c)?.origine === 'site') ? ', et positions relevées par Programmes 2027 pour les candidats que France-Vote n\'évalue pas' : ''}. Seules les positions dont la source est publiée sont placées.</p>
    </section>`;
}

// Scène animée. Une seule à la fois (une page thème) : arrêter() retire les écouteurs d'une scène précédente.
let scene = null;
// Visages : 32 px au moins (reconnaissables sur téléphone) ; FACE_PLANCHER seulement si la scène ne tiendrait pas à
// l'écran (voir disposer). Écart entre deux visages d'une même file : ECART_FACE, réduit à ECART_SERRE dans les colonnes
// étroites (téléphone) pour y tenir deux visages de 32 px côte à côte.
const FACE_MIN = 32, FACE_PLANCHER = 28, FACE_MAX = 48, ECART_FACE = 5, ECART_SERRE = 2, ECART_VERTICAL = 4; // px
function activerQuiPenseQuoi() {
  scene?.arreter();
  scene = null;
  const sec = document.getElementById('qui-pense-quoi');
  if (!sec || !mouvementPermis() || typeof ResizeObserver !== 'function') return;
  const t = state.data.themes.find((x) => x.id === sec.dataset.theme);
  const reps = t ? questionsQpq(t).axe : []; // mêmes questions que l'axe statique
  if (reps.length < 2) return; // une seule question : l'axe statique suffit
  const cands = candidatsTries();
  const n = reps.length;
  const statique = sec.querySelector('.qpq__etapes');
  const piste = document.createElement('div');
  piste.className = 'qpq__piste';
  piste.dataset.n = n;
  piste.innerHTML = `
      <div class="qpq__scene">
        <div class="qpq__haut">
          <p class="qpq__num qpq__compteur"></p>
          <div class="qpq__nav">
            <button type="button" class="qpq__pas" data-pas="-1" aria-label="Question précédente">←</button>
            ${reps.map((r, i) => `<button type="button" class="qpq__point" data-aller="${i}" aria-label="Question ${i + 1} : ${esc(r.p.court)}"></button>`).join('')}
            <button type="button" class="qpq__pas" data-pas="1" aria-label="Question suivante">→</button>
          </div>
        </div>
        <h3 class="qpq__question" aria-live="polite"></h3>
        <p class="qpq__sens" aria-hidden="true"><span>← Pour</span><span>Contre →</span></p>
        <div class="qpq__plateau">
          <div class="qpq__colonnes" aria-hidden="true">${AXE_NIVEAUX.map((v) => `<div class="qpq__colonne qpq__colonne--${classeNiveau(v)}"><span class="qpq__entete" title="${NIVEAUX[v]}"><span class="qpq__entete-long">${NIVEAUX[v]}</span><span class="qpq__entete-court">${NIVEAUX_COURTS[v]}</span></span></div>`).join('')}</div>
          ${cands.map((c) => `<button type="button" class="qpq__v" data-id="${c.id}">${visage(c)}</button>`).join('')}
        </div>
        <details class="qpq__sans"><summary></summary><ul class="qpq__visages qpq__visages--gris"></ul></details>
        <div class="qpq__info" aria-live="polite"></div>
        <p class="qpq__anciennes"></p>
      </div>`;
  statique.hidden = true;
  statique.after(piste);
  sec.classList.add('qpq--anime');
  const el = (s) => piste.querySelector(s);
  const sceneEl = el('.qpq__scene'), plateau = el('.qpq__plateau'), question = el('.qpq__question'), info = el('.qpq__info');
  const sansEl = el('.qpq__sans'), anciennes = el('.qpq__anciennes');
  const faces = new Map([...piste.querySelectorAll('.qpq__v')].map((b) => [b.dataset.id, b]));
  const etat = { i: -1, sel: null, pas: 300, pos: [], taille: '' };
  const aideInfo = '<p class="qpq__aide">Touchez ou survolez un visage&nbsp;: nom, position et source.</p>';
  info.innerHTML = aideInfo;

  // Pas de place pour une année sous chaque visage : une ligne nomme les sources anciennes, même règle pour tous
  function texteAnciennes(r) {
    const cs = r.groupes.flatMap((g) => g.cs).map((c) => ({ nom: c.nom, src: sourcePosition(c, r.p.id) }));
    const vieilles = cs.filter((x) => estAncienne(x.src)), sansDate = cs.filter((x) => anneeSource(x.src) === SANS_DATE);
    return `${vieilles.length ? `Sources d'avant ${ANNEE_CAMPAGNE}\u00a0: ${vieilles.map((x) => `${x.nom}\u00a0${anneeSource(x.src)}`).join(', ')}.` : `Aucune source datée d'avant ${ANNEE_CAMPAGNE}.`}${sansDate.length ? ` Sans date\u00a0: ${sansDate.map((x) => x.nom).join(', ')}.` : ''}`;
  }
  // Hauteur d'un texte réservée pour la plus longue des questions : la scène ne saute pas de l'une à l'autre
  function reserver(e, texteDe) {
    e.style.minHeight = '';
    const avant = e.textContent;
    let h = 0;
    for (const r of reps) { e.textContent = texteDe(r); h = Math.max(h, e.offsetHeight); }
    e.textContent = avant;
    e.style.minHeight = `${h}px`;
  }

  // Mise en page : taille des visages (une seule pour tout le thème, d'après le groupe le plus chargé de toutes ses
  // questions), places de chaque visage pour chaque question, hauteur de la piste. Lectures d'abord, écritures ensuite.
  function disposer() {
    const W = plateau.clientWidth;
    const vh = innerHeight;
    const tray = document.getElementById('tray');
    const bas = tray && !tray.hidden ? tray.offsetHeight + 16 : 0;
    const haut = parseFloat(getComputedStyle(sceneEl).top) || 0;
    // Avant de mesurer la place prise hors du plateau (horsPlateau)
    reserver(question, (r) => r.p.texte);
    reserver(anciennes, texteAnciennes);
    const entete = Math.max(...[...piste.querySelectorAll('.qpq__entete')].map((e) => e.offsetHeight)) + 8;
    // Hors plateau : tout le reste de la scène, compteur des candidats sans position compté fermé (l'ouvrir ne doit
    // pas rapetisser les visages)
    const horsPlateau = sceneEl.offsetHeight - plateau.offsetHeight - (sansEl.offsetHeight - sansEl.querySelector('summary').offsetHeight);
    // Place du plateau : ce qui reste de l'écran, plafonné à 45 % de sa hauteur (sinon de grands visages sur une seule
    // file allongent l'axe pour toutes les questions : mieux vaut des visages un peu plus petits, sur deux files)
    const ecran = vh - haut - bas - horsPlateau - 12; // tout ce qui reste à l'écran
    const dispo = Math.min(ecran, vh * 0.45);
    // Colonnes à l'intérieur de la bordure du plateau (.qpq__colonnes : 2 px) : aucun visage ne mord dessus
    const BORD = 2;
    const colW = (W - 2 * BORD) / AXE_NIVEAUX.length;
    const calcul = (F) => {
      // Écart serré si c'est ce qui permet deux visages par file (colonnes de téléphone)
      const ecart = Math.floor((colW - 2 + ECART_FACE) / (F + ECART_FACE)) < 2 ? ECART_SERRE : ECART_FACE;
      const pasF = F + ecart;
      const k = Math.max(1, Math.floor((colW - 2 + ecart) / pasF));
      const lignesAxe = Math.max(1, ...reps.flatMap((r) => r.groupes.map((g) => Math.ceil(g.cs.length / k))));
      const hAxe = entete + lignesAxe * (F + ECART_VERTICAL) + 2;
      return { F, ecart, pasF, k, lignesAxe, hAxe, h: hAxe };
    };
    // Taille des visages, par ordre de priorité :
    //  1. le plus grand (≥ FACE_MIN) qui tient dans « dispo » sans ajouter plus d'une file au plateau le plus compact
    //     (sur téléphone, 32 px à deux par file plutôt que 42 px à un par file : axe deux fois moins haut) ;
    //  2. sinon, ≥ FACE_MIN et toute la scène à l'écran : le plateau le moins haut ;
    //  3. sinon (téléphones de 360 à 375 px, peu hauts), jusqu'à FACE_PLANCHER : le moins de files, puis le plus grand ;
    //  4. sinon, le plateau le moins haut (la scène dépasse : verifier-rendu avertit).
    const essais = [];
    for (let F = FACE_MAX; F >= FACE_PLANCHER; F -= 2) essais.push(calcul(F));
    const normaux = essais.filter((x) => x.F >= FACE_MIN);
    const lignesMin = Math.min(...normaux.map((x) => x.lignesAxe));
    const plusBas = (xs) => xs.reduce((a, b) => (b.h < a.h ? b : a), xs[0]);
    const tiennent = essais.filter((x) => x.h <= ecran);
    const lignesTiennent = Math.min(...tiennent.map((x) => x.lignesAxe));
    const g = normaux.find((x) => x.h <= dispo && x.lignesAxe <= lignesMin + 1)
      || (normaux.some((x) => x.h <= ecran) ? plusBas(normaux) : null)
      || tiennent.find((x) => x.lignesAxe === lignesTiennent)
      || plusBas(essais);
    etat.pos = reps.map((r) => {
      const m = new Map();
      r.groupes.forEach((grp, j) => grp.cs.forEach((c, i) => {
        const ligne = Math.floor(i / g.k);
        const dansLigne = Math.min(g.k, grp.cs.length - ligne * g.k);
        const x0 = BORD + j * colW + (colW - (dansLigne * g.pasF - g.ecart)) / 2;
        m.set(c.id, { x: x0 + (i % g.k) * g.pasF, y: entete + ligne * (g.F + ECART_VERTICAL), v: grp.v });
      }));
      // Sans position sourcée : le visage s'efface vers le compteur, sous le centre du plateau
      r.sans.forEach((c) => m.set(c.id, { x: (W - g.F) / 2, y: g.hAxe - g.F / 2, v: null }));
      return m;
    });
    // Distance de défilement par question : un geste court sur téléphone, sans rallonger la page plus que nécessaire
    etat.pas = Math.round(Math.min(300, Math.max(200, vh * 0.28)));
    plateau.style.setProperty('--f', `${g.F}px`);
    plateau.style.setProperty('--h-axe', `${g.hAxe}px`);
    plateau.style.height = `${g.h}px`;
    ajusterPiste();
    etat.taille = `${W}x${vh}`;
  }
  // Hauteur de la piste : la scène (qui grandit quand on ouvre le compteur) plus une étape de défilement par question
  function ajusterPiste() { piste.style.height = `${sceneEl.offsetHeight + (n - 1) * etat.pas}px`; }

  function texteInfo(c) {
    const p = reps[etat.i].p;
    const v = fvDe(c)?.positions?.[p.id];
    const s = sourcePosition(c, p.id);
    return `<p class="qpq__info-tete">${visage(c)}<a href="${URLS.candidat(c.id)}">${esc(c.prenom)} ${esc(c.nom)}</a>${pastilleParti(c)}</p>
          <p class="qpq__info-pos">${typeof v === 'number' && s
    ? `${chip(v)} ${sourceHtml(s.url, `source&nbsp;: ${esc(libelleSource(s))} ↗`, { src: s })}`
    : 'Pas de position sourcée sur cette question.'}</p>`;
  }
  function choisir(id, { garder = true } = {}) {
    const c = id && parId(id);
    if (garder) etat.sel = c ? id : null;
    faces.forEach((b, k) => b.classList.toggle('qpq__v--choisi', k === (c ? id : etat.sel)));
    info.innerHTML = c ? texteInfo(c) : (etat.sel ? texteInfo(parId(etat.sel)) : aideInfo);
  }

  function montrer(i, { immediat = false } = {}) {
    if (i === etat.i && !immediat) return;
    const change = i !== etat.i;
    etat.i = i;
    const r = reps[i];
    if (immediat) piste.classList.add('qpq--pose');
    faces.forEach((b, id) => {
      const p = etat.pos[i].get(id);
      const c = parId(id);
      // Sans position sourcée : effacé (visibility, inert), hors de l'ordre de tabulation ; il est dans le compteur
      b.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)${p.v == null ? ' scale(.4)' : ''}`;
      b.classList.toggle('qpq__v--sans', p.v == null);
      b.inert = p.v == null;
      b.setAttribute('aria-label', `${c.prenom} ${c.nom} : ${p.v == null ? 'pas de position sourcée' : NIVEAUX[p.v]}`);
    });
    el('.qpq__compteur').textContent = `Question ${i + 1} sur ${n}`;
    sansEl.hidden = !r.sans.length;
    sansEl.querySelector('summary').textContent = texteSansPosition(r.sans.length);
    sansEl.querySelector('ul').innerHTML = r.sans.map((c) => `<li><span class="qpq__item">${visage(c)}<span class="qpq__nom">${esc(c.nom)}</span></span></li>`).join('');
    if (sansEl.open) ajusterPiste();
    question.textContent = r.p.texte;
    anciennes.textContent = texteAnciennes(r);
    if (change && !immediat) { question.classList.remove('qpq__question--entre'); void question.offsetWidth; question.classList.add('qpq__question--entre'); }
    piste.querySelectorAll('.qpq__point').forEach((b, k) => b.setAttribute('aria-current', k === i ? 'step' : 'false'));
    piste.querySelector('[data-pas="-1"]').disabled = i === 0;
    piste.querySelector('[data-pas="1"]').disabled = i === n - 1;
    piste.dataset.etape = i;
    if (etat.sel) choisir(etat.sel);
    if (immediat) requestAnimationFrame(() => requestAnimationFrame(() => piste.classList.remove('qpq--pose')));
  }

  // Défilement : l'étape suit la distance parcourue depuis que la scène est collée (une étape tous les etat.pas px)
  let demande = 0;
  const etapeCourante = () => {
    const haut = parseFloat(getComputedStyle(sceneEl).top) || 0;
    const parcouru = haut - piste.getBoundingClientRect().top;
    return Math.min(n - 1, Math.max(0, Math.round(parcouru / etat.pas)));
  };
  const surDefilement = () => { demande = 0; montrer(etapeCourante()); };
  const planifier = () => { if (!demande) demande = requestAnimationFrame(surDefilement); };
  const aller = (i) => {
    const haut = parseFloat(getComputedStyle(sceneEl).top) || 0;
    const cible = scrollY + piste.getBoundingClientRect().top - haut + i * etat.pas;
    scrollTo({ top: Math.round(cible), behavior: 'smooth' });
  };
  piste.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.aller) aller(+b.dataset.aller);
    else if (b.dataset.pas) aller(Math.min(n - 1, Math.max(0, etat.i + +b.dataset.pas)));
    else if (b.classList.contains('qpq__v')) choisir(etat.sel === b.dataset.id ? null : b.dataset.id);
  });
  plateau.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') { const b = e.target.closest('.qpq__v'); if (b) choisir(b.dataset.id, { garder: false }); } });
  plateau.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') choisir(etat.sel, { garder: false }); });
  plateau.addEventListener('focusin', (e) => { const b = e.target.closest('.qpq__v'); if (b) choisir(b.dataset.id, { garder: false }); });

  // Ouvrir ou fermer le compteur change la hauteur de la scène (pas celle de l'écran) : la piste suit
  sansEl.addEventListener('toggle', () => { if (sec.isConnected) ajusterPiste(); });

  const relayout = () => { if (!sec.isConnected) return; disposer(); montrer(etapeCourante(), { immediat: true }); };
  let attente = 0;
  const surTaille = () => { cancelAnimationFrame(attente); attente = requestAnimationFrame(() => { if (`${plateau.clientWidth}x${innerHeight}` !== etat.taille) relayout(); }); };
  const ro = new ResizeObserver(surTaille);
  ro.observe(sec);
  addEventListener('scroll', planifier, { passive: true });
  addEventListener('resize', surTaille);
  document.fonts?.ready?.then(() => { if (sec.isConnected) relayout(); });
  relayout();
  scene = {
    arreter() { ro.disconnect(); removeEventListener('scroll', planifier); removeEventListener('resize', surTaille); cancelAnimationFrame(demande); },
  };
}

function vueCandidatures() {
  const d = state.data;
  const parDate = candidatsTries().sort((a, b) => (b.declaration || '0').localeCompare(a.declaration || '0'));
  const lo = LO();
  app.innerHTML = `
    <section class="hero">
      <span class="pill"><span class="dot-live"></span><span>Mis à jour le ${esc(dateFr(state.veille?.checkedAt || d.meta.contenuMisAJour))}</span></span>
      <h1>Candidats à la présidentielle 2027&nbsp;: <span class="surligne-rose">la liste complète</span></h1>
      <p class="chapo"><strong>${plur(d.candidats.length, 'candidature déclarée', 'candidatures déclarées')}</strong> pour l'élection des ${esc(dateFr(d.meta.election.tour1, { day: 'numeric', month: 'long' }))} et ${esc(dateFr(d.meta.election.tour2))}, de la plus récente à la plus ancienne. ${lo ? `La liste officielle arrêtée par le Conseil constitutionnel compte ${plur(lo.candidats.length, 'candidat')}.` : 'La liste officielle sera arrêtée par le Conseil constitutionnel en mars 2027, après la collecte des 500 parrainages.'}</p>
    </section>

    ${blocListeOfficielle()}

    ${FV() ? `<section class="section carte">
      <h2 class="section-titre">La boussole des candidats ${aide('grille', 'Comment est calculée la boussole ?')}</h2>
      <p class="small" style="margin:0 0 12px">Chaque point est un candidat, calculé à partir de ses seules positions sourcées sur ${FV().propositions.length} propositions (au moins ${SEUIL_BOUSSOLE}) : à gauche une économie plus interventionniste, à droite plus libérale ; en haut des positions de société plus conservatrices, en bas plus progressistes. Les coordonnées figurent aussi dans le tableau ci-dessous.</p>
      ${blocBoussole('candidats', { etiquettes: true, table: false, large: true })}
      ${creditFV()}
    </section>` : ''}

    <section class="section">
      <h2 class="section-titre">Toutes les candidatures déclarées</h2>
      <div class="matrice-wrap">
        <table class="matrice candidatures">
          <thead><tr><th scope="col">Candidat</th><th scope="col">Parti</th><th scope="col">Bord</th><th scope="col">Annonce</th><th scope="col">Programme</th>${FV() ? '<th scope="col">Boussole (éco · société) et positions sourcées</th>' : ''}</tr></thead>
          <tbody>${parDate.map((c) => `<tr style="${styleCouleur(c)}">
            <th scope="row"><a class="th-cand" href="${URLS.candidat(c.id)}">${avatar(c, 'sm')}<span>${esc(c.prenom)} ${esc(c.nom)}</span></a></th>
            <td>${pastilleParti(c)}<br><span class="small">${esc(c.parti)}</span></td>
            <td>${esc(bordDe(c)?.label)}</td>
            <td>${c.declaration ? esc(dateFr(c.declaration)) : '<span class="inconnu">—</span>'}<br><span class="small">${esc(c.statut)}</span></td>
            <td>${tagProgramme(c)}${tagOfficiel(c) ? '<br>' + tagOfficiel(c) : ''}</td>
            ${FV() ? `<td class="mono">${fvDe(c)?.boussole ? `${coord(fvDe(c).boussole.eco)} · ${coord(fvDe(c).boussole.soc)}` : '<span class="inconnu">—</span>'}<br><span class="small">${nbSourceesDe(c)}/${nbPropsGrille()} sourcées</span></td>` : ''}
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </section>

    ${blocRetires()}

    <section class="section carte">
      <h2 class="section-titre">Comment devient-on candidat&nbsp;?</h2>
      <div class="etapes">
        <div class="etape"><span class="etape__num">1</span><div>Être de <strong>nationalité française</strong>, avoir <strong>au moins 18 ans</strong> et ne pas être privé de ses droits civiques ni frappé d'inéligibilité.</div></div>
        <div class="etape"><span class="etape__num">2</span><div>Réunir <strong>500 parrainages</strong> d'élus d'au moins 30 départements, pas plus de 50 par département. <a href="${URLS.signatures()}">Voir le compteur →</a></div></div>
        <div class="etape"><span class="etape__num">3</span><div>Déposer une <strong>déclaration de situation patrimoniale</strong> et respecter les règles de financement de campagne (mandataire, plafond de dépenses).</div></div>
        <div class="etape"><span class="etape__num">4</span><div>Le <strong>Conseil constitutionnel</strong> vérifie les dossiers et arrête la liste officielle, dans l'ordre d'un tirage au sort.</div></div>
      </div>
      <p class="mono small credit">Sources : <a href="https://www.conseil-constitutionnel.fr" target="_blank" rel="noopener">Conseil constitutionnel</a> · <a href="https://www.vie-publique.fr" target="_blank" rel="noopener">vie-publique.fr</a></p>
    </section>`;
  activerBoussoles(app);
  hydraterPhotos(app);
}

// ---------- Statistiques ----------
// Ordre par défaut : celui du site (gauche → droite). Seul un clic du visiteur sur une colonne trie.
const COLONNES_STATS = [
  { id: 'mesures', lib: 'Mesures relevées', ancre: 'stat-mesures', q: 'Que comptent les mesures relevées ?', val: (s) => s.mesures },
  { id: 'themes', lib: 'Thèmes couverts', ancre: 'stat-mesures', q: 'Que comptent les thèmes couverts ?', val: (s) => s.themes },
  // Grille des propositions : tout est compté sur les seules positions sourcées (voir fvDe)
  { id: 'sourcees', lib: 'Positions sourcées', ancre: 'stat-grille', q: 'Que compte « positions sourcées » ?', val: (s) => s.grille?.sourcees ?? 0 },
  { id: 'grille', lib: 'Pour ou contre (sourcées)', ancre: 'stat-grille', q: 'Que compte « pour ou contre » ?', val: (s) => (s.grille?.sourcees ? s.grille.pourContre : null) },
  { id: 'nuance', lib: 'Nuancées, non tranchées ou absentes (sourcées)', ancre: 'stat-grille', q: 'Que veut dire « nuancée, non tranchée ou absente » ?', val: (s) => (s.grille?.sourcees ? s.grille.nuance : null) },
  { id: 'eco', lib: 'Économie (sur le sourcé)', ancre: 'grille', q: 'Comment est calculée la boussole ?', val: (s) => s.boussole?.eco ?? null },
  { id: 'soc', lib: 'Société (sur le sourcé)', ancre: 'grille', q: 'Comment est calculée la boussole ?', val: (s) => s.boussole?.soc ?? null },
  { id: 'proche', lib: 'Le plus proche (sur le sourcé)', ancre: 'proximite', q: 'Comment est calculée la proximité ?', val: (s) => s.plusProche?.p ?? null },
  { id: 'desaccords', lib: 'Désaccords avec ses plus proches (sur le sourcé)', ancre: 'stat-desaccords', q: 'Que sont les désaccords avec ses plus proches ?', val: (s) => s.desaccords?.length ?? null },
];
const triStats = { col: null, sens: -1 };

function vueStatistiques() {
  const d = state.data;
  const fv = FV();
  const rep = fv ? repartitionPropositions() : [];
  const nbPop = populationSourcee().length;
  const barre = (r) => {
    const pc = (n) => (r.n ? (100 * n) / r.n : 0);
    return `<span class="repartition" role="img" aria-label="${r.pour} pour, ${r.nuance} nuancé ou sans position tranchée, ${r.contre} contre, sur ${r.n} positions sourcées"><span class="rep--pour" style="width:${pc(r.pour)}%"></span><span class="rep--nuance" style="width:${pc(r.nuance)}%"></span><span class="rep--contre" style="width:${pc(r.contre)}%"></span></span>`;
  };
  const lignePropo = (r) => `<li data-prop="${r.p.id}" data-pour="${r.pour}" data-contre="${r.contre}" data-nuance="${r.nuance}"><div class="rep__tete"><strong title="${esc(r.p.texte)}">${esc(r.p.court)}</strong><span class="mono small">${r.pour} pour · ${r.contre} contre · ${r.nuance} nuancé${r.nuance > 1 ? 's' : ''} <span class="rep__n">(${r.n} sourcée${r.n > 1 ? 's' : ''})</span></span></div>${barre(r)}</li>`;

  app.innerHTML = `
    <section class="hero">
      <span class="pill">Statistiques</span>
      <h1>Les candidats <span class="surligne-rose">en chiffres</span>.</h1>
      <p class="chapo">Des chiffres qui décrivent les données publiées sur ce site. Ils ne notent pas les programmes et ne les classent pas. Aucun sondage, aucun chiffrage. ${aideTexte('statistiques', 'Définitions et limites')}</p>
    </section>

    ${fv && avecBoussole().length ? `
    <section class="section carte" id="boussole">
      <h2 class="section-titre">La boussole, sur les positions sourcées ${aide('grille', 'Comment est calculée la boussole ?')}</h2>
      <p class="small" style="margin:0 0 12px">Un candidat est placé à partir de ${SEUIL_BOUSSOLE} positions sourcées sur ${nbPropsGrille()}. Les lectures indicatives de France-Vote, sans source publiée, ne comptent pas.</p>
      ${blocBoussole('stats', { etiquettes: true, liste: 'ouverte', large: true })}
      ${sansBoussole().length ? `<p class="small" style="margin:12px 0 0">Pas encore de boussole&nbsp;: ${sansBoussole().map((c) => `<a href="${URLS.candidat(c.id)}">${esc(c.prenom)} ${esc(c.nom)}</a> <span class="mono">(${nbSourceesDe(c)}/${nbPropsGrille()})</span>`).join(', ')}. ${aideTexte('grille', 'Pourquoi ?')}</p>` : ''}
      ${creditFV()}
    </section>` : ''}

    <section class="section" id="tableau">
      <h2 class="section-titre">Candidat par candidat ${aide('statistiques', 'Comment sont calculées ces statistiques ?')}</h2>
      <p class="small" style="margin:0 0 10px">${REGLE_ORDRE} C'est l'ordre de tout le site. Grille, boussole, proximités et désaccords&nbsp;: positions sourcées uniquement. Touchez un titre de colonne pour trier vous-même. <button type="button" class="lien-bouton" id="tri-reset"${triStats.col ? '' : ' hidden'}>Revenir à l'ordre du site</button></p>
      <div class="matrice-wrap">
        <table class="matrice matrice--stats">
          <caption class="vh">Statistiques descriptives par candidat</caption>
          <thead><tr>
            <th scope="col">Candidat</th>
            <th scope="col">Programme ${aide('statut-programme', 'Que veut dire le statut du programme ?')}</th>
            ${COLONNES_STATS.map((col) => `<th scope="col" data-col="${col.id}"><button type="button" class="tri" data-tri="${col.id}">${esc(col.lib)}<span class="tri__fleche" aria-hidden="true"></span></button> ${aide(col.ancre, col.q)}</th>`).join('')}
          </tr></thead>
          <tbody id="stats-corps"></tbody>
        </table>
      </div>
      <p class="mono small credit">« — » : pas de donnée, ou statistique non calculable pour ce candidat (moins de ${SEUIL_BOUSSOLE} positions sourcées pour la boussole, moins de ${MIN_COMMUNES} en commun pour une proximité : voir la Méthodo).</p>
    </section>

    ${fv ? `
    <section class="section carte" id="consensus">
      <h2 class="section-titre">Ce qui rassemble, ce qui divise, sur les positions sourcées ${aide('stat-consensus', 'Comment sont choisies ces propositions ?')}</h2>
      <p class="small" style="margin:0 0 12px">Pour chaque proposition, les candidats qui y ont une position sourcée (${plur(nbPop, 'candidat')} en ont au moins une)&nbsp;: leur nombre varie d'une proposition à l'autre et figure entre parenthèses. Ces chiffres comptent des candidats, pas des électeurs : ils ne disent rien de l'opinion publique ni de la valeur d'une proposition.</p>
      <div class="consensus">
        <div><h3 class="sous-titre">Le plus de candidats dans le même sens</h3><ol class="rep-liste">${lesPlusRassembleuses(rep).map(lignePropo).join('')}</ol></div>
        <div><h3 class="sous-titre">Les plus partagées entre pour et contre</h3><ol class="rep-liste">${lesPlusDivisees(rep).map(lignePropo).join('')}</ol></div>
      </div>
      <p class="legende small"><span class="rep-cle rep--pour"></span> pour (soutien net ou plutôt favorable) <span class="rep-cle rep--nuance"></span> nuancé, non tranché ou absent <span class="rep-cle rep--contre"></span> contre (opposition nette ou plutôt opposé)</p>
      <details class="theme-bloc">
        <summary>Les ${fv.propositions.length} propositions <span class="compte">${fv.propositions.length}</span></summary>
        ${Object.entries(fv.themes).map(([tid, tlib]) => { const t = themeDeGroupeGrille(tid); return `<h3 class="rep__theme">${t ? pastilleTheme(t, { lien: false, libelle: tlib }) : esc(tlib)}</h3><ul class="rep-liste">${rep.filter((r) => r.p.theme === tid).map(lignePropo).join('')}</ul>`; }).join('')}
      </details>
      ${creditFV()}
    </section>` : ''}

    ${blocChiffresReference()}

    <section class="section alerte">
      <b>CE QUE CES CHIFFRES NE DISENT PAS</b> — Une mesure de plus ne fait pas un meilleur programme : le site relève ce qui est annoncé et sourcé, et certains candidats publient plus tôt ou plus en détail que d'autres. La boussole et la grille reposent sur la lecture éditoriale de France-Vote, limitée aux positions dont elle publie la source&nbsp;: un candidat peu documenté a peu de positions comptées. ${aideTexte('stat-limites', 'Toutes les limites')}
    </section>`;

  renderTableauStats();
  app.querySelectorAll('[data-tri]').forEach((b) => b.addEventListener('click', () => {
    triStats.sens = triStats.col === b.dataset.tri ? -triStats.sens : -1;
    triStats.col = b.dataset.tri;
    renderTableauStats();
  }));
  app.querySelector('#tri-reset')?.addEventListener('click', () => { triStats.col = null; triStats.sens = -1; renderTableauStats(); });
  activerBoussoles(app);
  hydraterPhotos(app);
}

// Page Statistiques : tous les chiffres de référence, avec le nombre de mesures et de résumés qui y renvoient.
function blocChiffresReference() {
  const r = REF();
  if (!r?.indicateurs?.length) return '';
  const actifs = new Set(state.data.candidats.map((c) => c.id));
  const nb = (id) => Object.entries(r.rattachements || {}).filter(([cid]) => actifs.has(cid))
    .reduce((n, [, x]) => n + [...Object.values(x.positions || {}), ...Object.values(x.mesures || {})].filter((l) => l.includes(id)).length, 0);
  return `
    <section class="section" id="chiffres-reference">
      <h2 class="section-titre">Chiffres de référence ${aide('chiffres-reference', 'D\'où viennent les chiffres de référence ?')}</h2>
      <p class="small" style="margin:0 0 10px">La situation actuelle, affichée sous les mesures qui portent sur le même sujet (« Aujourd'hui&nbsp;: … »). Sources officielles en données ouvertes. Ces chiffres ne jugent aucune mesure.</p>
      <div class="matrice-wrap">
        <table class="matrice matrice--ref">
          <caption class="vh">Chiffres de référence : valeur actuelle, date et source</caption>
          <thead><tr><th scope="col">Indicateur</th><th scope="col">Valeur</th><th scope="col">Date</th><th scope="col">Source</th><th scope="col">Rattachés</th></tr></thead>
          <tbody>${r.indicateurs.map((i) => `<tr>
            <th scope="row">${esc(i.libelle)}</th>
            <td><b>${esc(valeurRef(i))}</b>${i.complement ? `<br><span class="small">${esc(i.complement)}</span>` : ''}<br><span class="small">${esc(i.precision)}</span></td>
            <td>${esc(quandRef(i))}${i.provisoire ? '<br><span class="small">provisoire</span>' : ''}<br><span class="small">${i.auto ? 'mise à jour automatique' : 'vérifié'} le ${esc(dateFr(i.auto ? i.recupereLe : i.verifieLe))}</span></td>
            <td>${sourceHtml(i.source.url, `${esc(i.source.editeur)} ↗`, { src: i.source, classe: '', prefixe: '' })}<br><span class="small">${estPerdue(i.source.url) ? '' : `${esc(i.source.titre)} · `}${esc(i.source.licence)}</span></td>
            <td class="mono">${nb(i.id)}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>
      <p class="mono small credit">« Rattachés » : nombre de mesures et de résumés « en un coup d'œil » qui affichent ce chiffre. ${aideTexte('chiffres-reference', 'Règle de rattachement et limites')}</p>
    </section>`;
}

function renderTableauStats() {
  const corps = document.getElementById('stats-corps');
  if (!corps) return;
  const lignes = candidatsTries().map((c) => ({ c, s: statsCandidat(c) }));
  const col = COLONNES_STATS.find((x) => x.id === triStats.col);
  // Tri du visiteur : les « — » restent toujours en bas ; à égalité, ordre du site (tri stable)
  if (col) lignes.sort((a, b) => { const va = col.val(a.s), vb = col.val(b.s); return va == null ? (vb == null ? 0 : 1) : vb == null ? -1 : (va - vb) * triStats.sens; });
  const non = '<span class="inconnu">—</span>';
  const n = (v) => (v == null ? non : `<b>${v}</b>`);
  const nbG = nbPropsGrille();
  corps.innerHTML = lignes.map(({ c, s }) => `<tr style="${styleCouleur(c)}" data-cand="${c.id}" data-sourcees="${s.grille?.sourcees || 0}" data-eco="${s.boussole?.eco ?? ''}" data-soc="${s.boussole?.soc ?? ''}" data-proche="${s.plusProche ? `${s.plusProche.x.id}:${s.plusProche.p}` : ''}">
    <th scope="row"><a class="th-cand" href="${URLS.candidat(c.id)}">${avatar(c, 'sm')}<span>${esc(c.prenom)} ${esc(c.nom)}</span></a></th>
    <td>${tagProgramme(c)}</td>
    <td>${n(s.mesures)}</td>
    <td>${n(s.themes)}<span class="small">/${s.nbThemes}</span></td>
    <td${s.grille?.indicatives ? ` title="${s.grille.indicatives} lecture${s.grille.indicatives > 1 ? 's' : ''} indicative${s.grille.indicatives > 1 ? 's' : ''} de France-Vote, sans source, non comptée${s.grille.indicatives > 1 ? 's' : ''}"` : ''}>${n(s.grille?.sourcees || 0)}<span class="small">/${nbG}</span></td>
    <td>${s.grille?.sourcees ? n(s.grille.pourContre) : non}</td>
    <td>${s.grille?.sourcees ? n(s.grille.nuance) : non}</td>
    <td class="mono">${s.boussole ? coord(s.boussole.eco) : non}</td>
    <td class="mono">${s.boussole ? coord(s.boussole.soc) : non}</td>
    <td>${s.plusProche ? `${esc(s.plusProche.x.nom)} <b>${s.plusProche.p}&nbsp;%</b>` : non}</td>
    <td>${s.desaccords == null ? non : s.desaccords.length ? `<a href="${URLS.candidat(c.id)}#chiffres" title="${esc(s.desaccords.map((x) => x.p.court).join(', '))}"><b>${s.desaccords.length}</b></a>` : '0'}</td>
  </tr>`).join('');
  document.querySelectorAll('.matrice--stats th[data-col]').forEach((th) => {
    const actif = th.dataset.col === triStats.col;
    if (actif) th.setAttribute('aria-sort', triStats.sens < 0 ? 'descending' : 'ascending'); else th.removeAttribute('aria-sort');
    th.querySelector('.tri__fleche').textContent = actif ? (triStats.sens < 0 ? ' ↓' : ' ↑') : '';
  });
  const reset = document.getElementById('tri-reset');
  if (reset) reset.hidden = !triStats.col;
  hydraterPhotos(corps);
}

// ---------- Méthodo ----------
// Cette page sert de réponse aux campagnes (demande d'ajout, contestation, correction) : on y
// renvoie par lien direct, par exemple …/methodo/#corrections.
// ⚠ ANCRES STABLES — les id des sections (inclusion, sources, campagne-2027, fiche, grille,
// mise-a-jour, corrections, neutralite, avertissement, statistiques) et des sous-parties citées par les
// liens « ? » du site (phares, coup-d-oeil, statut-programme, echelle, boussole, proximite, stat-mesures,
// stat-grille, stat-desaccords, stat-consensus, stat-limites, chiffres-reference, lectures-indicatives, date-programme, duels, retraits, dates-sources) ne doivent JAMAIS changer ni disparaître :
// des liens envoyés aux campagnes et les liens contextuels du site en dépendent. On peut en ajouter, pas en renommer.
// scripts/build-site.mjs échoue si l'une d'elles manque dans la page générée.
// Date des sources : elle dépend de la provenance. Toute phrase qui en parle porte data-periode, chaque nombre data-fait,
// et tout texte recopié (France-Vote, titres de documents) data-externe : scripts/lib-periodes.mjs les vérifie.
// Chaque affirmation de cette page décrit le fonctionnement réel du code (scripts/, .github/workflows/) :
// si ce fonctionnement change, mettre la page à jour dans la même pull request.
const DEPOT = 'https://github.com/Lingelo/programmes-2027';
const FORMULAIRE = 'https://docs.google.com/forms/d/e/1FAIpQLScPNl-BrR1nj4qtd5pKM5rjnaGY_tOYxxa1SCponge3mYFX0Q/viewform';
const PAGE_WIKI_CANDIDATURES = 'https://fr.wikipedia.org/wiki/Candidatures_%C3%A0_l%27%C3%A9lection_pr%C3%A9sidentielle_fran%C3%A7aise_de_2027';
const SOMMAIRE_METHODO = [
  ['inclusion', 'Qui a une fiche ?'],
  ['sources', 'D\'où viennent les mesures ?'],
  ['fiche', 'Comment lire une fiche'],
  ['grille', 'Les propositions et la boussole'],
  ['statistiques', 'Les statistiques'],
  ['chiffres-reference', 'Les chiffres de référence'],
  ['mise-a-jour', 'Les mises à jour'],
  ['corrections', 'Signaler une erreur ou contester'],
  ['neutralite', 'Neutralité'],
];

function vueMethodo() {
  const d = state.data;
  const fv = FV();
  const p = P();
  const nbProp = fv?.propositions?.length || 40;
  const regles = p?.regles || { seuil: 500, minDepartements: 30, maxParDepartement: 50 };
  const nbComplements = Object.keys(state.complements?.candidats || {}).length;
  // Nombre de lectures indicatives (sans source) par candidat couvert par France-Vote
  const nbIndic = candidatsTries().map(fvDe).filter((f) => f?.origine === 'francevote')
    .map((f) => (fv?.propositions || []).filter((q) => typeof f.brutes[q.id] === 'number' && !estSourcee(f, q.id)).length);
  const ext = (url, texte) => `<a href="${esc(url)}" target="_blank" rel="noopener">${texte}</a>`;
  const g = (s) => `«&nbsp;${s}&nbsp;»`;
  const titre = (id, texte) => `<h2 id="titre-${id}">${texte}</h2>`;
  const section = (id, contenu) => `<section class="section carte prose methodo-bloc" id="${id}" aria-labelledby="titre-${id}">${contenu}</section>`;
  // Texte recopié de France-Vote : le robot peut le changer, le contrôle du texte de la page l'ignore
  const externe = (s) => `<span data-externe>${esc(s)}</span>`;
  const ages = periodesSources();
  const fait = (nom) => { const [origine, cle] = nom.split('.'); return `<span data-fait="${nom}">${ages[origine][cle]}</span>`; };
  const { francevote: af, relevees: ar } = ages;
  const agesFV = !af.total ? `${fait('francevote.total')} position sourcée aujourd'hui.`
    : `${af.anciennes ? 'France-Vote choisit ses sources, et certaines sont plus anciennes.' : 'France-Vote choisit ses sources.'} Sur ${fait('francevote.total')} position${af.total > 1 ? 's' : ''} sourcée${af.total > 1 ? 's' : ''}, ${[
      `${fait('francevote.recentes')} ${af.recentes > 1 ? 'ont' : 'a'} une source datée de ${ANNEE_CAMPAGNE} ou après`,
      af.anciennes ? `${fait('francevote.anciennes')} une source antérieure, ${af.anciennes > 1 ? 'la plus ancienne ' : ''}de ${fait('francevote.plusAncienne')}` : '',
      af.sansDate ? `${fait('francevote.sansDate')} une source sans date` : '',
    ].filter(Boolean).join(', ')}. Le site les reprend telles quelles, et elles comptent dans les calculs.${af.anciennes ? ' Une source ancienne montre ce qui était défendu à sa date\u00a0; elle ne prouve pas que le candidat le propose pour 2027.' : ''}`;
  const agesReleves = !ar.total ? `${fait('relevees.total')} aujourd'hui.`
    : `${fait('relevees.total')}, dont ${[
      `${fait('relevees.recentes')} avec une source datée de ${ANNEE_CAMPAGNE} ou après`,
      ar.anciennes ? `${fait('relevees.anciennes')} avec une source antérieure (de ${fait('relevees.plusAncienne')} au plus tôt)` : '',
      ar.sansDate ? `${fait('relevees.sansDate')} tirée${ar.sansDate > 1 ? 's' : ''} d'une page de programme sans date de publication` : '',
    ].filter(Boolean).join(' et ')}.`;

  app.innerHTML = `
    <section class="hero">
      <span class="pill">Méthodo</span>
      <h1>Comment c'est <span class="surligne-rose">fabriqué</span>.</h1>
      <p class="chapo">Qui a une fiche, d'où viennent les mesures, comment tout est calculé et mis à jour, et comment demander une correction.</p>
    </section>

    <nav class="section carte sommaire" aria-labelledby="titre-sommaire">
      <h2 class="section-titre" id="titre-sommaire">Sommaire</h2>
      <ol>${SOMMAIRE_METHODO.map(([id, lib]) => `<li><a href="#${id}">${esc(lib)}</a></li>`).join('')}</ol>
    </nav>

    ${section('avertissement', `
      ${titre('avertissement', 'Des programmes encore en construction')}
      <p>${esc(d.meta.avertissement)}</p>`)}

    ${section('inclusion', `
      ${titre('inclusion', 'Qui a une fiche&nbsp;?')}
      <p>Un candidat a une fiche s'il figure dans l'une de ces deux listes publiques&nbsp;:</p>
      <ul>
        <li>les candidats déclarés (ou désignés) de la page Wikipédia ${sourceHtml(PAGE_WIKI_CANDIDATURES, g('Candidatures à l\'élection présidentielle française de 2027'), { src: { titre: 'Candidatures à l\'élection présidentielle française de 2027' }, classe: '', prefixe: '' })}&nbsp;;</li>
        <li>les candidatures déclarées de ${ext('https://www.france-vote.fr/candidats', 'France-Vote')}.</li>
      </ul>
      <p>Le site ne juge pas lui-même si une candidature est sérieuse. Il suit ces deux listes.</p>
      <p>Une personne qui ne figure plus sur aucune des deux listes n'a plus de fiche. Cela ne veut pas dire qu'elle renonce à sa candidature&nbsp;: les retraits suivent <a href="#retraits">une autre règle</a>. Si elle figure de nouveau sur l'une des deux listes, sa fiche revient. Dans les deux cas, le changement est fait lors d'une mise à jour relue par un humain. La règle est la même pour tous.</p>
      <h3>Votre candidature n'apparaît pas&nbsp;?</h3>
      <p>Elle doit d'abord figurer sur l'une des deux listes. Sur Wikipédia, une candidature doit être appuyée par des sources secondaires, c'est-à-dire des articles de presse qui l'annoncent. Pour France-Vote, la demande se fait auprès de France-Vote (${ext('https://www.france-vote.fr/contact', 'page contact')}). Ce site n'intervient dans aucune des deux listes.</p>
      <h3>Combien de temps avant que la fiche apparaisse&nbsp;?</h3>
      <ul>
        <li>Un robot lit les deux listes <strong>deux fois par jour</strong>, le matin et le soir. Il peut avoir quelques heures de retard.</li>
        <li>Un nouveau nom est d'abord signalé sur la page d'accueil, dans l'encadré ${g('Veille auto')}, avec la mention ${g('en cours de vérification')}.</li>
        <li>La fiche est ensuite créée lors d'une mise à jour relue par un humain, après lecture d'une source datée qui annonce la candidature pour 2027 (presse ou site de campagne). Cette étape n'a pas de délai garanti.</li>
        <li>La photo et la biographie s'ajoutent ensuite automatiquement (voir <a href="#fiche">Comment lire une fiche</a>).</li>
      </ul>
      <h3 id="retraits">Un candidat se retire</h3>
      <p>Le robot quotidien ne détecte pas les retraits. Un retrait est enregistré lors de la mise à jour hebdomadaire ou d'une correction, toujours relue par un humain. La fiche et les comparaisons du candidat ne sont alors plus publiées (son ancienne adresse affiche ${g('page introuvable')}). Ses données restent dans l'historique public du site.</p>
      <p>Son nom figure dans la rubrique ${g('Ils ne sont plus en lice')}, avec la source de sa situation. Elle réunit ceux qui ont annoncé leur retrait, ceux dont une primaire a arrêté la candidature, et ceux qui ne se présentent plus sans que nous ayons trouvé d'annonce de retrait. Un jour incertain n'est pas affiché.</p>
      <p>La même règle décide pour tous de ce qui est un ralliement. À partir de son retrait ou du résultat de la primaire, la personne annonce elle-même qu'elle soutient une candidature, ou votera pour elle, sans faire dépendre ce soutien d'une condition et sans se limiter au second tour&nbsp;; ou elle exerce une fonction nommée dans cette campagne (porte-parole, comité politique…). Sans annonce de retrait trouvée, ou si le jour n'est pas établi, la même règle s'applique, sans borne de date. Une attente, une exigence ou une critique exprimée à côté du soutien ne l'annule pas. Ne comptent pas&nbsp;: le vote de son parti, un engagement pris avant une primaire, un rapprochement prêté par la presse, un simple souhait de victoire.</p>
      <p>${g('Aucun ralliement annoncé à notre connaissance')} veut dire que nous avons cherché, à la date indiquée sous la liste, sans trouver de source publique. Cela ne dit rien des intentions de la personne, et nous n'en déduisons rien. Si une annonce nous a échappé, <a href="#corrections">signalez-la</a>.</p>`)}

    ${section('sources', `
      ${titre('sources', 'D\'où viennent les mesures&nbsp;?')}
      <p>Chaque mesure vient d'une source publique, dans cet ordre de préférence&nbsp;:</p>
      <ol>
        <li>le site de campagne du candidat&nbsp;;</li>
        <li>la presse, nationale en priorité (Le Monde, Le Figaro, Libération, franceinfo, AFP, Les Échos…)&nbsp;;</li>
        <li>en dernier recours, des sites de synthèse.</li>
      </ol>
      <h3>Une mesure, une source</h3>
      <p>Chaque mesure porte un lien ${g('source')} vers la page précise qui l'annonce&nbsp;: un article, une fiche, une page du programme. Jamais la page d'accueil d'un site. Pour les mesures, les résumés et les positions relevées par le site, un contrôle automatique refuse les pages d'accueil et les adresses liées à une élection passée (2012, 2017, 2022). Il ne porte pas sur les sources choisies par France-Vote. Avant publication, chaque source choisie par le site est ouverte et lue, pas seulement résumée par un moteur de recherche.</p>
      <h3 id="campagne-2027">Uniquement la campagne 2027</h3>
      <p>${esc(d.meta.regle || '')} Une mesure défendue en 2017 ou en 2022, ou dans le programme du Nouveau Front populaire de 2024, n'est reprise que si une source de la campagne 2027 la confirme. Les positions reprises de France-Vote ne suivent pas cette règle&nbsp;: voir ci-dessous.</p>
      <h3 id="dates-sources">De quand datent les sources</h3>
      <p>Cela dépend de qui les a choisies&nbsp;:</p>
      <ul>
        <li data-periode="mesures"><strong>Mesures et résumés ${g('en un coup d\'œil')}</strong>&nbsp;: relevés par le site, d'après une source qui les attribue au candidat pour 2027&nbsp;: publiée depuis ${ANNEE_CAMPAGNE}, ou page de son programme 2027 sans date de publication. Ce point est vérifié à la lecture&nbsp;; le site n'enregistre que l'adresse. Dans le comparateur, un résumé manquant est remplacé par la position correspondante de la grille, de France-Vote ou relevée par le site&nbsp;; sa source peut être plus ancienne, ou ne pas être publiée.</li>
        <li data-periode="francevote"><strong>Positions reprises de France-Vote</strong>&nbsp;: ${agesFV}</li>
        <li data-periode="relevees"><strong>Positions relevées par le site</strong>&nbsp;: ${agesReleves}</li>
      </ul>
      <p>L'année de la source est écrite à côté de chaque position sourcée, sur les fiches, dans le comparateur et sur les pages thème. Dans la version animée de ${g('Qui pense quoi')}, une ligne sous les visages nomme les sources les plus anciennes et celles sans date&nbsp;; les autres dates s'affichent quand on touche un visage. Une lecture indicative n'a pas d'année, puisque sa source n'est pas publiée. Pour France-Vote, c'est la date que France-Vote publie, sans correction. ${g('Sans date')} veut dire qu'aucune date n'est connue. Un résumé du site n'a pas d'année, puisque sa date n'est pas enregistrée.</p>
      <h3>Source sans date, ou document plus en ligne</h3>
      <p>Pour ce que relève le site, une page sans date n'est acceptée que si elle présente le programme 2027 du candidat.</p>
      <p>Chaque lundi, un robot demande toutes les adresses citées, celles de France-Vote comme celles du site. Il relève celles qui répondent par une erreur ou qui mènent à une autre page. Chaque cas est ensuite relu&nbsp;; en attendant, le lien reste. Le robot ne retire jamais un lien lui-même.</p>
      <p>Quand le document n'est plus à l'adresse citée, la source reste citée avec son titre, son éditeur et sa date s'ils sont connus. La mention ${g(MENTION_PERDUE)} remplace le lien, qui mènerait ailleurs. La position reste affichée et compte toujours dans les calculs. La règle est la même pour tous les candidats et ne dit rien des raisons de la disparition.</p>
      <p>Ce contrôle a des limites. Certains sites refusent les robots&nbsp;: leurs liens sont gardés, sans vérification automatique. Une page dont le contenu a été remplacé à la même adresse n'est pas repérée. Si un lien ne mène pas au bon document, <a href="#corrections">signalez-le</a>.</p>
      <div data-externe>${documentsPerdus()}</div>
      <h3>${g('Non précisé')} et ${g('non évalué')}</h3>
      <p>${g('Non précisé')} signifie qu'aucune source 2027 n'a encore été trouvée sur ce sujet. Cela ne veut pas dire que le candidat n'a pas d'avis. ${g('Non évalué')} a le même sens dans la grille des ${nbProp} propositions. Le site ne déduit jamais une position de l'histoire d'un parti.</p>`)}

    ${section('fiche', `
      ${titre('fiche', 'Comment lire une fiche')}
      <h3 id="phares">Les mesures phares</h3>
      <p>Une à trois mesures, choisies parmi celles que le candidat met lui-même le plus en avant. Chacune reprend une mesure du programme détaillé de la fiche, avec sa source. Sans mesure sourcée, pas de mesure phare. Un contrôle automatique signale tout écart avant publication.</p>
      <h3 id="coup-d-oeil">${g('En un coup d\'œil')}</h3>
      <p>Quelques mots par enjeu (${d.enjeux.map((e) => esc(/^\p{Lu}\p{Ll}/u.test(e.label) ? e.label[0].toLowerCase() + e.label.slice(1) : e.label)).join(', ')}). Chaque résumé vient d'une mesure sourcée qui tranche la question, avec un lien vers sa source. Il n'est jamais déduit de la ligne du parti.</p>
      <p>Dans le comparateur, quand ce résumé manque pour un candidat, la case affiche sa position sur la proposition équivalente de la <a href="#grille">grille des ${nbProp} propositions</a>, avec la mention ${g('France-Vote')} ou ${g('relevé')}. Une <a href="#lectures-indicatives">lecture indicative</a>, sans source publiée, y est grisée et nommée comme telle. Sinon, la case affiche ${g('non précisé')}.</p>
      <h3 id="statut-programme">Programme publié, partiel ou à venir</h3>
      <ul>
        <li>${tagProgramme({ programme: 'complet' })}&nbsp;: le candidat a présenté un document comme son programme.</li>
        <li>${tagProgramme({ programme: 'partiel' })}&nbsp;: le candidat annonce ses mesures par étapes.</li>
        <li>${tagProgramme({ programme: 'non publié' })}&nbsp;: aucune mesure sourcée pour l'instant.</li>
      </ul>
      <h3 id="date-programme">La date du programme</h3>
      <p>Sous le titre du programme, la fiche donne la date de <strong>notre</strong> dernière modification des mesures ou du résumé ${g('En un coup d\'œil')} de ce candidat&nbsp;: ajout, retrait, texte corrigé ou source remplacée. Ce n'est pas la date d'une annonce du candidat. Même règle et même présentation pour tous.</p>
      <p>Une date ancienne veut dire que nous n'avons rien modifié depuis, pas que le candidat n'a rien annoncé.</p>
      <p>Cette date ne tient pas compte de la biographie, de la photo, du choix des mesures phares ni de la <a href="#grille">grille des ${nbProp} propositions</a>, tenue par France-Vote pour la plupart des candidats. La fiche n'affiche pas de date quand elle n'a jamais eu ni mesure ni résumé, ou quand l'historique du site ne permet pas de connaître cette date.</p>
      <p>Trois dates du site ne disent donc pas la même chose&nbsp;:</p>
      <ul>
        <li><strong>sur une fiche</strong>, sous le titre du programme&nbsp;: nous avons modifié les mesures ou le résumé de ce candidat&nbsp;;</li>
        <li><strong>${g('Dernière recherche de nouvelles annonces')}</strong>, dans <a href="#mise-a-jour">Les mises à jour</a>&nbsp;: dernier passage de la mise à jour hebdomadaire des programmes, tous candidats confondus&nbsp;;</li>
        <li><strong>en haut et en bas de chaque page</strong>&nbsp;: veille quotidienne du robot. Il relit la liste des candidats, il ne modifie jamais les programmes.</li>
      </ul>
      <p>Une fiche peut porter une date plus récente que la dernière recherche&nbsp;: la relecture et la mise en ligne prennent parfois quelques jours.</p>
      <h3>Parrainages</h3>
      <p>Les chiffres viennent des données ouvertes du Conseil constitutionnel (ou de leur copie sur data.gouv.fr). Pendant la collecte, le Conseil publie les parrainages validés au moins deux fois par semaine. Le robot les relit deux fois par jour. Seules les signatures publiées à partir du 1<sup>er</sup>&nbsp;décembre 2026 sont comptées.${collecteOuverte() ? '' : ' La collecte n\'est pas encore ouverte.'}</p>
      <p>La mention ${g('qualifié')} est calculée par le site&nbsp;: au moins ${regles.seuil} signatures venant d'au moins ${regles.minDepartements} départements, en comptant au plus ${regles.maxParDepartement} signatures par département. Elle est indicative&nbsp;: seule la liste officielle arrêtée par le Conseil constitutionnel fait foi.</p>
      <h3>Photo et biographie</h3>
      <p>Les photos viennent de Wikimedia Commons, sous licence libre, avec un lien vers le fichier d'origine. Le robot prend la photo de l'article Wikipédia du candidat. Sans article, il cherche sur Commons un portrait dont le nom de fichier contient le nom exact du candidat. Une photo en place n'est jamais remplacée automatiquement. En attendant, le navigateur affiche l'image de l'article Wikipédia s'il y en a une, sinon une silhouette.</p>
      <p>La partie ${g('Qui est-ce ?')} reprend l'introduction de l'article Wikipédia en français (licence CC BY-SA 4.0) et des faits de Wikidata&nbsp;: naissance, formation, métiers, fonctions. Le robot la met à jour chaque jour et retire les notes que Wikipédia adresse à ses contributeurs ou à ses lecteurs (bandeaux de maintenance, notes ${g('… redirige ici')}), pour tous les candidats. Elle décrit le parcours, pas le programme.</p>`)}

    ${section('grille', `
      ${titre('grille', `Les ${nbProp} propositions et la boussole`)}
      <h3>D'où viennent les positions</h3>
      <p>Pour les candidats qu'il couvre, le site reprend les ${ext('https://www.france-vote.fr/donnees', 'données ouvertes de France-Vote')}, publiées sous licence ${externe(fv?.licence || 'CC BY 4.0')}. Elles sont <strong>copiées sans modification</strong>&nbsp;: le site ne change aucune position.${fv?.avertissement ? ` France-Vote précise&nbsp;: ${g(externe(fv.avertissement))}` : ''} Leurs sources n'ont pas toutes le même âge&nbsp;: voir <a href="#dates-sources">de quand elles datent</a>. Quand France-Vote ne publie pas de source pour une position, le site l'indique&nbsp;: ${g('lecture indicative, sans source publiée')}.</p>
      <h3 id="lectures-indicatives">Seules les positions sourcées comptent</h3>
      <p>La boussole, les proximités et toutes les statistiques sont calculées sur les seules <strong>positions sourcées</strong>&nbsp;:</p>
      <ul>
        <li>une position de France-Vote pour laquelle France-Vote publie une source&nbsp;;</li>
        <li>une position ${g('relevée')} par le site (voir plus bas), qui a toujours sa source.</li>
      </ul>
      <p>Les autres positions de France-Vote sont des <strong>lectures indicatives</strong>&nbsp;: France-Vote les note sans publier de source. ${nbIndic.length ? `Aujourd'hui, selon les candidats, elles vont de ${Math.min(...nbIndic)} à ${Math.max(...nbIndic)} positions sur ${nbProp}.` : ''} Le site les affiche telles quelles, sans en changer la valeur, mais à part&nbsp;: sur une fiche, dans un bloc replié et grisé, ${g('Lectures indicatives de France-Vote, sans source publiée')}&nbsp;; dans le comparateur, grisées et en pointillés. Elles n'entrent dans <strong>aucun calcul</strong>.</p>
      <p>Pourquoi&nbsp;? Les règles du site sont ${g('une mesure, une source')} et ${g('jamais déduit de la ligne du parti')}. Une lecture sans source peut refléter l'histoire d'un mouvement plutôt qu'une prise de position pour 2027&nbsp;: la faire entrer dans un calcul reviendrait à placer un candidat sur ce que le site ne peut pas vérifier. Un contrôle automatique vérifie, avant chaque publication, que modifier toutes les lectures indicatives ne change aucun calcul.</p>
      <h3 id="echelle">L'échelle</h3>
      <ul class="echelle">
        ${[-2, -1, 0, 1, 2].map((v) => `<li>${chip(v)}${v === 0 ? `<span class="small">${externe(fv?.echelle?.['0'] || 'Position nuancée, non tranchée ou absente')} (définition de France-Vote)</span>` : ''}</li>`).join('')}
        <li>${chip(undefined)}<span class="small">aucune position connue</span></li>
      </ul>
      <h3>Candidats que France-Vote ne couvre pas</h3>
      <p>Pour eux${nbComplements ? ` (${plur(nbComplements, 'candidat')} aujourd'hui)` : ''}, le site relève lui-même des positions sur les mêmes propositions, lors des mises à jour des programmes. Une position n'est notée que si le candidat a pris publiquement position pour 2027, dans une source qui correspond clairement au texte de la proposition&nbsp;: un document daté, ou la page de son programme 2027. Les autres propositions restent ${g('non évaluées')}. Ces positions portent la mention ${g('relevé')} et chacune a sa source. Elles suivent les mêmes règles de calcul que les positions sourcées de France-Vote&nbsp;: boussole à partir de ${SEUIL_BOUSSOLE} positions, proximités, statistiques. Dès que France-Vote couvre un candidat, ses données remplacent celles du site.</p>
      <h3 id="boussole">La boussole</h3>
      <p>Deux axes, de −100 à +100&nbsp;: l'économie (de interventionniste à libérale) et la société (de progressiste à conservatrice). Pour chaque proposition, France-Vote indique combien elle compte sur chaque axe et dans quel sens&nbsp;: c'est son ${g('poids')}. Le site calcule la position de chaque candidat avec la méthode de France-Vote, sur ses seules positions sourcées&nbsp;:</p>
      <p class="formule">score d'un axe = 100 × somme(position × poids) ÷ somme(2 × poids sans signe), sur les positions sourcées</p>
      <p>Seules les propositions où le candidat a une position sourcée comptent (le niveau 0 compris). Entre −15 et +15, le site écrit ${g('au centre')} (économie) ou ${g('modérée')} (société).</p>
      <p><strong>Seuil&nbsp;: ${SEUIL_BOUSSOLE} positions sourcées sur ${nbProp}.</strong> En dessous, le candidat n'a pas de point sur la boussole&nbsp;: sa fiche indique ${g(`Pas encore de boussole : X positions sourcées sur ${nbProp} (il en faut ${SEUIL_BOUSSOLE})`)}. Avec trop peu de positions, un score bascule à −100 ou +100 sur une ou deux propositions. Il faut aussi au moins une position sourcée sur chacun des deux axes. Le nombre de positions sourcées est affiché à côté de chaque boussole (fiche, comparateur, liste des noms, tableau des coordonnées, page Statistiques). Ce seuil ne garantit pas que chaque axe repose sur beaucoup de propositions&nbsp;: la fiche donne le détail par axe.</p>
      <p>Quand des points se touchent sur le dessin, ils sont un peu écartés les uns des autres, avec un trait vers leur vraie position (petit point noir). Ce déplacement est seulement visuel&nbsp;: l'infobulle, le panneau de détail, la liste des noms et le tableau des coordonnées donnent toujours la vraie position. Toucher ou cliquer une zone serrée l'agrandit à la loupe, avec le nom de chaque candidat qui s'y trouve. Sous la boussole, un bouton par zone serrée ouvre la même loupe, y compris au clavier. Dans la loupe aussi, les coordonnées lues sont les vraies.</p>
      <p>Les noms sont écrits sur le dessin pour tous les candidats placés, ou pour aucun&nbsp;: en montrer une partie favoriserait ceux qui restent. Sur un petit écran, ils ne tiennent pas à une taille lisible. Ils sont alors masqués pour tous, la page le dit, et la liste des noms reste sous le dessin. Une fiche nomme son candidat, le comparateur ceux que vous comparez.</p>
      <h3 id="proximite">La proximité entre deux candidats</h3>
      <p>Le pourcentage compare deux candidats proposition par proposition, sur les seules propositions où les deux ont une position <strong>sourcée</strong>. Une proposition n'est pas comparée quand les deux candidats y sont au niveau 0&nbsp;: France-Vote définit ce niveau comme ${g('nuancée, non tranchée ou absente')}, et deux absences ne font pas un accord. Quand un seul des deux est au niveau 0, la proposition est comparée. L'écart entre deux positions va de 0 à 4 crans sur l'échelle ci-dessus.</p>
      <p class="formule">propositions comparées = propositions où les deux ont une position sourcée, sauf celles où les deux sont au niveau 0<br>proximité = 100 − (écart moyen sur les propositions comparées × 25)</p>
      <ul>
        <li>Mêmes positions partout&nbsp;: 100&nbsp;%.</li>
        <li>Un cran d'écart en moyenne&nbsp;: 75&nbsp;%.</li>
        <li>Toujours opposés (soutien net contre opposition nette)&nbsp;: 0&nbsp;%.</li>
      </ul>
      <p>Aucun pourcentage n'est affiché en dessous de ${MIN_COMMUNES} propositions comparées. La proximité ne dépend pas de la boussole&nbsp;: un candidat sans boussole peut avoir des candidats proches. Sur une fiche, le site affiche les quatre candidats les plus proches et les trois plus éloignés. Quand moins de sept proximités sont calculables, il les affiche toutes, de la plus forte à la plus faible, sans parler de ${g('plus proches')}. Dans le comparateur, avec deux candidats, le pourcentage apparaît dans le titre de la grille&nbsp;; avec trois ou quatre, la proximité de chaque paire apparaît sous ${g('En chiffres')}.</p>
      <h3 id="qui-pense-quoi">${g('Qui pense quoi')} sur les pages thème</h3>
      <p>Chaque page thème place les candidats, un visage chacun et de même taille, sur un axe allant du soutien net à l'opposition nette, pour les propositions rattachées au thème. Seules les positions sourcées sont placées. Une proposition n'est sur l'axe que si <strong>au moins ${SEUIL_QPQ} candidats</strong> y ont une position sourcée&nbsp;: en dessous, l'axe serait presque vide. Les autres propositions du thème sont listées sous l'axe, avec chacune de leurs positions sourcées. Si aucune proposition du thème n'atteint ce seuil, les ${QPQ_REPLI} plus renseignées sont affichées, avec une mention. Les candidats sans position sourcée sur une proposition sont comptés à part, dans une liste repliable.</p>`)}

    ${section('statistiques', `
      ${titre('statistiques', 'Les statistiques')}
      <p>La page <a href="${URLS.statistiques()}">Statistiques</a>, le bloc ${g('En chiffres')} des fiches et celui du comparateur affichent les mêmes chiffres. Le site les calcule à partir des données qu'il publie déjà&nbsp;: les mesures de chaque fiche et la grille des ${nbProp} propositions, dont il ne retient que les <a href="#lectures-indicatives">positions sourcées</a>. Ils décrivent ces données. Ils ne notent pas les programmes et ne les classent pas. Le site n'utilise ni sondage ni chiffrage financier.</p>
      <h3 id="stat-mesures">Mesures relevées et thèmes couverts</h3>
      <p class="formule">mesures relevées = nombre de mesures sourcées de la fiche<br>thèmes couverts = nombre de thèmes (sur ${d.themes.length}) avec au moins une mesure</p>
      <p>C'est ce que le site a relevé, pas la taille ni la qualité d'un programme. Un candidat qui publie tôt, ou en détail, a plus de mesures. Une annonce peut donner une ou plusieurs mesures selon sa forme.</p>
      <h3 id="stat-grille">Positions sourcées, pour ou contre, nuancé</h3>
      <p class="formule">positions sourcées = positions avec une source publiée (sur ${nbProp})<br>pour ou contre = positions sourcées notées soutien net, plutôt favorable, plutôt opposé ou opposition nette<br>nuancée, non tranchée ou absente = positions sourcées notées au niveau 0</p>
      <ul>
        <li>Le niveau 0 de France-Vote veut dire ${g('nuancée, non tranchée ou absente')}&nbsp;: le site ne peut pas distinguer une position nuancée d'une absence de position, il le compte donc à part et ne le présente pas comme pour ou contre.</li>
        <li>Les <a href="#lectures-indicatives">lectures indicatives</a> de France-Vote (sans source publiée) sont affichées à côté, pour information, et ne sont comptées nulle part. Leur nombre décrit la documentation de France-Vote, pas le candidat.</li>
        <li>Positions ${g('relevées')} par le site&nbsp;: une position n'est notée qu'avec sa source. Elles sont donc toutes sourcées.</li>
      </ul>
      <h3 id="stat-proche">Le plus proche</h3>
      <p>Le candidat avec la plus forte <a href="#proximite">proximité</a>, la première de la liste de la fiche. À égalité, l'<a href="#neutralite">ordre du site</a> départage. Comme pour la proximité, seules les positions sourcées comptent, et les propositions où les deux candidats sont au niveau 0 ne sont pas comparées.</p>
      <h3 id="stat-desaccords">Désaccords avec ses plus proches</h3>
      <p>Les propositions où le candidat est pour (ou contre), alors qu'au moins 3 de ses 4 candidats les plus proches sont dans le sens inverse.</p>
      <p class="formule">pour = soutien net ou plutôt favorable&nbsp;; contre = opposition nette ou plutôt opposé<br>désaccord = le candidat est pour (ou contre) et au moins 3 de ses 4 plus proches sont contre (ou pour)</p>
      <p>${g('Nuancé')} ne compte ni pour ni contre. Seules les positions sourcées comptent, celles du candidat comme celles de ses plus proches&nbsp;: une proposition où un proche n'a pas de position sourcée ne le compte pas dans le sens inverse. Calculé seulement pour les candidats qui ont au moins ${NB_VOISINS + 3} proximités calculables (${MIN_COMMUNES} positions sourcées en commun avec chaque candidat)&nbsp;: en dessous, les quatre premiers ne sont pas forcément proches, et la fiche affiche toutes les proximités calculées sans parler de ${g('plus proches')}.</p>
      <h3 id="stat-consensus">Ce qui rassemble, ce qui divise</h3>
      <p>Pour chaque proposition, le site compte les candidats qui y ont une position sourcée et qui sont pour, contre, ou ${g('nuancé')} (France-Vote&nbsp;: ${g('nuancée, non tranchée ou absente')}). Les positions ${g('relevées')} par le site comptent comme celles de France-Vote. Le nombre de candidats comptés varie donc d'une proposition à l'autre&nbsp;: il est affiché entre parenthèses.</p>
      <p class="formule">le plus de candidats dans le même sens = le plus grand max(pour, contre)&nbsp;; à égalité, le moins de candidats dans l'autre sens<br>les plus partagées = le plus grand min(pour, contre)&nbsp;; à égalité, le plus petit écart entre pour et contre</p>
      <p>La page montre les cinq premières propositions de chaque liste, puis la répartition des ${nbProp} propositions. Une proposition sur laquelle peu de candidats ont une position sourcée a moins de chances d'apparaître en tête. Ces chiffres comptent des candidats, pas des électeurs.</p>
      <h3 id="stat-limites">Limites et choix</h3>
      <ul>
        <li>Le site n'enregistre pas la date de chaque mesure. Il ne mesure donc pas la fraîcheur d'un programme. Une fiche indique seulement, quand elle est connue, la <a href="#date-programme">date de notre dernière modification</a>.</li>
        <li>Pas de score global ni de classement. Les tableaux suivent l'ordre du site&nbsp;; vous pouvez les trier vous-même, colonne par colonne.</li>
        <li>La boussole, les proximités, les désaccords et la répartition des propositions reposent sur la grille de France-Vote, une lecture éditoriale, limitée aux positions dont elle publie la source (et aux positions relevées par le site). Un candidat peu documenté a peu de positions comptées, voire pas de boussole&nbsp;: cela décrit la documentation disponible, pas le candidat.</li>
        <li>Les chiffres changent à chaque mise à jour des données.</li>
      </ul>`)}

    ${section('chiffres-reference', `
      ${titre('chiffres-reference', 'Les chiffres de référence')}
      <p>Sous certaines mesures, et dans ${g('En un coup d\'œil')}, une ligne ${g('Aujourd\'hui')} donne la situation actuelle&nbsp;: le SMIC en vigueur sous une proposition de SMIC, l'âge légal de départ sous une proposition d'âge de départ, le déficit public sous un objectif de déficit. Elle sert à mesurer l'ampleur du changement proposé. Elle ne dit pas si la mesure est bonne, chiffrée ou réalisable.</p>
      <h3>D'où viennent les chiffres</h3>
      <p>Uniquement de sources officielles, en données ouvertes, citées avec leur date, leur lien et leur licence&nbsp;:</p>
      <ul>${refSources().map((s) => `<li>${esc(s.editeur)} — ${esc(s.licence)}&nbsp;: ${s.items.map((i) => sourceHtml(i.source.url, esc(i.libelle), { src: i.source, classe: '', prefixe: `${esc(i.libelle)}&nbsp;: ` })).join(', ')}.</li>`).join('') || '<li>aucun chiffre de référence publié pour l\'instant.</li>'}</ul>
      <p>Les valeurs saisies à la main ont été vérifiées en ouvrant leur source. Les valeurs mises à jour automatiquement sont lues dans les données ouvertes de l'INSEE ou d'Eurostat, sans retouche. La page <a href="${URLS.statistiques()}#chiffres-reference">Statistiques</a> les liste toutes, avec leur périmètre exact (net ou brut, France entière ou métropolitaine, génération concernée…). Sur ordinateur, le survol du lien de la source donne aussi cette précision.</p>
      <h3>Quelles mesures ont une ligne ${g('Aujourd\'hui')}&nbsp;?</h3>
      <p>Une mesure ou un résumé est relié à un chiffre quand il porte sur le même objet, avec le même périmètre, qu'il soit chiffré ou non. Une proposition de SMIC <em>net</em> est reliée au SMIC net, une proposition de SMIC <em>brut</em> au SMIC brut. Une proposition sur l'âge de départ est reliée à l'âge légal&nbsp;; une proposition sur la durée de cotisation, à la durée d'assurance pour le taux plein. La règle est la même pour tous les candidats.</p>
      <p>Ce lien est écrit à la main dans le fichier ${ext(`${DEPOT}/blob/main/data/reference.json`, '<code>data/reference.json</code>')} et relu avant publication. Il n'est jamais deviné à partir des mots de la mesure. En cas de doute sur le périmètre (une notion différente de l'âge légal, un revenu qui n'est pas le SMIC, une partie seulement de la dette), la mesure n'a pas de ligne ${g('Aujourd\'hui')}.</p>
      <p>Dans le <a href="${URLS.comparer()}">comparateur</a>, une ligne du tableau ${g('En un coup d\'œil')} qui porte sur un seul sujet chiffré (SMIC, âge de départ) affiche le chiffre actuel dans son titre, le même pour tous les candidats.</p>
      <h3>Fraîcheur</h3>
      <ul>
        ${refParType('auto').length ? `<li>Relus <strong>chaque jour</strong> par le robot dans les données ouvertes de l'INSEE et d'Eurostat&nbsp;: ${esc(refParType('auto').join(', '))}. Si la source ne répond pas, l'ancienne valeur reste affichée.</li>` : ''}
        ${refParType('legal').length ? `<li>Valeurs fixées par la loi, vérifiées à la main dans le texte officiel ou sur service-public.gouv.fr, avec leur date d'effet&nbsp;: ${esc(refParType('legal').join(', '))}.${refParType('controle').length ? ` Pour ${esc(refParType('controle').join(' et '))}, le robot compare chaque jour la valeur affichée à la série de l'INSEE et signale tout écart, par exemple après une revalorisation.` : ''}</li>` : ''}
        ${refParType('manuel').length ? `<li>Mises à jour à la main, à chaque nouvelle publication&nbsp;: ${esc(refParType('manuel').join(', '))}.</li>` : ''}
        <li>Un contrôle automatique signale toute statistique dont la période a plus de 18 mois. Certaines sources publient avec ce délai&nbsp;: le seuil de pauvreté d'une année paraît en juillet de l'année N+2.</li>
      </ul>
      <h3>Ce que ces chiffres ne disent pas</h3>
      <ul>
        <li>Pas de coût, pas de chiffrage, pas d'écart calculé entre la mesure et la situation actuelle&nbsp;: le site affiche le chiffre, sa date et sa source, rien d'autre.</li>
        <li>Une mesure peut viser une autre date (2030, fin du quinquennat), un autre champ ou une autre définition que le chiffre affiché. La précision du périmètre est donnée sur la page Statistiques (et, sur ordinateur, au survol de la source).</li>
        <li>Les données récentes sont souvent provisoires et peuvent être révisées (mention ${g('provisoire')}).</li>
        <li>L'absence de ligne ${g('Aujourd\'hui')} ne veut rien dire sur la mesure&nbsp;: aucun chiffre officiel ne correspond exactement, ou il n'a pas encore été relevé.</li>
      </ul>`)}

    ${section('mise-a-jour', `
      ${titre('mise-a-jour', 'Les mises à jour')}
      <h3>Tous les jours, un robot</h3>
      <p>Deux fois par jour, le matin et le soir, un robot (GitHub Actions)&nbsp;:</p>
      <ul>
        <li>lit les listes de candidats de Wikipédia et de France-Vote, et signale les nouveaux noms&nbsp;;</li>
        <li>ajoute les photos manquantes et met à jour les biographies (Wikipédia, Wikidata)&nbsp;;</li>
        <li>relit les parrainages publiés par le Conseil constitutionnel&nbsp;;</li>
        <li>récupère les données ouvertes de France-Vote (${nbProp} propositions)&nbsp;;</li>
        <li>de février à mai 2027, cherche la liste officielle des candidats arrêtée par le Conseil constitutionnel&nbsp;;</li>
        <li>relit les <a href="#chiffres-reference">chiffres de référence</a> publiés par l'INSEE et Eurostat (un échec ne bloque pas le reste)&nbsp;;</li>
        <li>le lundi matin, contrôle les <a href="#sources">adresses des sources</a>&nbsp;;</li>
        <li>vérifie les données, régénère les pages et les publie.</li>
      </ul>
      <p>Ce robot ne modifie jamais les programmes.</p>
      <h3>Chaque semaine, les programmes, avec une IA</h3>
      <p>Chaque lundi, les programmes sont mis à jour avec l'aide d'une intelligence artificielle, <strong>Claude</strong> (Anthropic). Elle cherche les nouvelles annonces de campagne et prépare une proposition de modification, avec la source de chaque mesure. <strong>Rien n'est publié directement</strong>&nbsp;: un humain ouvre et vérifie chaque source avant de publier. Ces propositions de modification sont publiques sur ${ext(`${DEPOT}/pulls?q=is%3Apr`, 'GitHub')}.</p>
      <h3>Dernière vérification</h3>
      <ul>
        <li>Dernière recherche de nouvelles annonces&nbsp;: ${esc(dateFr(d.meta.contenuMisAJour))}. Quand elle est connue, la date de chaque programme est sur sa fiche (<a href="#date-programme">ce qu'elle veut dire</a>).</li>
        ${state.veille?.checkedAt ? `<li>Liste des candidats vérifiée sur Wikipédia et France-Vote le ${esc(dateFr(state.veille.checkedAt))}.</li>` : ''}
        ${fv?.recupereLe ? `<li>Données France-Vote du ${esc(dateFr(fv.recupereLe))}.</li>` : ''}
        ${p?.verifieLe ? `<li>Parrainages vérifiés le ${esc(dateFr(p.verifieLe))}.</li>` : ''}
      </ul>`)}

    ${section('corrections', `
      ${titre('corrections', 'Signaler une erreur ou contester')}
      <h3>Une mesure, une fiche, un résumé ${g('en un coup d\'œil')}</h3>
      <p>Le plus simple&nbsp;: remplir le ${ext(FORMULAIRE, 'formulaire de signalement')} (sans compte). Chaque demande est lue, puis traitée selon les règles ci-dessous.</p>
      <p>Si vous avez un compte GitHub (gratuit), vous pouvez aussi, en public&nbsp;:</p>
      <ul>
        <li>${ext(`${DEPOT}/issues/new`, 'ouvrir un ticket')} pour décrire l'erreur&nbsp;;</li>
        <li>ou proposer directement la modification du fichier ${ext(`${DEPOT}/blob/main/data/candidats.json`, '<code>data/candidats.json</code>')}&nbsp;: GitHub crée alors une demande de modification (${g('pull request')}), relue avant publication.</li>
      </ul>
      <h3>Une position de la grille des ${nbProp} propositions</h3>
      <p>Si le candidat est couvert par France-Vote, la position vient de France-Vote&nbsp;: le site la reprend telle quelle et ne peut pas la modifier. Adressez-vous à France-Vote, par son formulaire ${ext('https://www.france-vote.fr/contact?motif=erreur', g('Signaler une erreur'))}, en indiquant la proposition concernée et une source. Dès que France-Vote corrige ses données, le site se met à jour tout seul, au passage suivant du robot.</p>
      <p>Relèvent en revanche du site, et donc de GitHub&nbsp;: les positions marquées ${g('relevé')} (fichier ${ext(`${DEPOT}/blob/main/data/positions-complementaires.json`, '<code>data/positions-complementaires.json</code>')}), le calcul de la boussole et des proximités, le bord politique et la couleur d'un candidat.</p>
      <h3>Ce que doit contenir une demande</h3>
      <ul>
        <li>le nom du candidat et l'élément concerné (l'adresse de la page du site)&nbsp;;</li>
        <li>ce qui est faux ou manquant&nbsp;;</li>
        <li data-periode="demande"><strong>un lien vers une source publique</strong> qui attribue la mesure ou la position au candidat pour 2027&nbsp;: publiée depuis ${ANNEE_CAMPAGNE}, ou page de son programme 2027 si elle n'a pas de date. Pour une nouvelle candidature ou un retrait, la source qui l'annonce.</li>
      </ul>
      <p>Une demande sans source publique ne peut pas être prise en compte. Les mêmes règles s'appliquent à toutes les campagnes.</p>`)}

    ${section('neutralite', `
      ${titre('neutralite', 'Neutralité')}
      <h3>L'ordre d'affichage</h3>
      <p>${REGLE_ORDRE} Les bords se suivent ainsi&nbsp;: ${d.bords.map((b) => esc(b.label)).join(', ')}. Le site n'utilise aucun sondage.</p>
      <p>Le nom est pris tel qu'il s'affiche, sans tenir compte des accents ni des majuscules. La particule compte&nbsp;: un nom qui commence par ${g('de')} est à la lettre D, un nom qui commence par ${g('Le')} à la lettre L. À nom égal, le prénom départage. La règle est la même pour tous et partout&nbsp;: listes, tableaux, comparateur, pages de duel.</p>
      <p>Autres classements, tous automatiques. À égalité, l'ordre ci-dessus départage&nbsp;:</p>
      <ul>
        <li>la <a href="${URLS.candidats()}">liste complète des candidatures</a> est classée par date d'annonce, de la plus récente à la plus ancienne&nbsp;;</li>
        <li>le <a href="${URLS.signatures()}">compteur des parrainages</a> est classé par nombre de signatures&nbsp;;</li>
        <li>une fois la liste officielle publiée par le Conseil constitutionnel, ses candidats passent en tête de la page d'accueil, et elle s'affiche dans l'ordre de son tirage au sort&nbsp;;</li>
        <li>sur la page <a href="${URLS.statistiques()}">Statistiques</a>, le tableau suit l'ordre du site, sauf si vous triez une colonne&nbsp;; les listes ${g('ce qui rassemble, ce qui divise')} sont classées par nombre de candidats (voir <a href="#stat-consensus">leur définition</a>)&nbsp;;</li>
        <li>sur une fiche, ${g('les plus proches')} et ${g('les plus éloignés')} sont classés par <a href="#proximite">proximité</a>.</li>
      </ul>
      <h3 id="duels">Les pages de duel</h3>
      <p>Une page de duel (${g('X ou Y')}) existe pour chaque paire de candidats ayant au moins trois mesures sourcées chacun. Tous les candidats, y compris ceux qui n'ont pas de page de duel, restent comparables entre eux dans le <a href="${URLS.comparer()}">comparateur</a>.</p>
      <p>La rubrique ${g('Les duels')} de la page d'accueil donne la même place à chaque personne qui a une page de duel&nbsp;: elle y figure une fois par jour, une seule. Si leur nombre est impair, une personne se repose, à tour de rôle. Les paires et leur ordre changent chaque jour à minuit, heure de Paris, selon la date seule&nbsp;: ni le bord politique, ni la notoriété, ni le nombre de mesures n'interviennent. Tous les duels passent avant que l'un d'eux ne revienne, et chacun ouvre la liste à son tour. Dans une carte, les deux noms suivent l'ordre du site, de la gauche vers la droite, comme sur la page de duel. Le résultat est le même pour tous les visiteurs. Quand une fiche est ajoutée ou n'est plus publiée, la rotation reprend avec la nouvelle liste.</p>
      <h3>Bords politiques et couleurs</h3>
      <p>Le bord politique suit le classement d'une source&nbsp;: la ${g('famille')} indiquée par France-Vote, ou l'usage de la presse et de Wikipédia. À défaut, le candidat est classé ${g(esc(d.bords.find((b) => b.id === 'autre')?.label || 'Hors clivage / divers'))}. C'est une simplification&nbsp;: un candidat peut être plus à gauche sur un sujet et plus à droite sur un autre. La couleur est celle du parti du candidat. Elle sert à le repérer, pas à le juger.</p>
      <h3>Les mots du candidat</h3>
      <p>Les mesures reprennent les mots du candidat, sans adjectif pour les juger.</p>
      <h3>Un site indépendant</h3>
      <p>Programmes 2027 est un site indépendant et non partisan. Il n'est pas financé et n'affiche aucune publicité.</p>
      <p>Le code et les données sont publics et consultables sur ${ext(DEPOT, 'GitHub')}, avec tout leur historique. Le code du site est sous licence MIT. Les données reprises gardent leur licence&nbsp;: France-Vote (CC BY 4.0), textes de Wikipédia (CC BY-SA 4.0), photos (licence indiquée sur chaque fichier de Wikimedia Commons), chiffres de référence (Licence Ouverte 2.0 pour les sources françaises, CC BY 4.0 pour Eurostat).</p>`)}`;

  // Arrivée par un lien direct (…/methodo/#corrections) : la page vient d'être réécrite, on
  // ramène la section visée à l'écran. Saut immédiat (sans le défilement doux du CSS), refait une fois
  // les polices chargées car elles changent la hauteur des paragraphes.
  // (scrollIntoView n'existe pas dans le DOM simulé de la génération : d'où le test.)
  const cible = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (cible && typeof cible.scrollIntoView === 'function') {
    const aller = () => {
      const racine = document.documentElement;
      racine.style.scrollBehavior = 'auto';
      cible.scrollIntoView({ block: 'start' });
      racine.style.scrollBehavior = '';
    };
    aller();
    document.fonts?.ready?.then(aller);
  }
}

// ---------- Mentions légales ----------
// Chaque phrase sur les données décrit le code réel : stockage local (lireCompare / photoCache), polices Google Fonts
// (templates/page.html), photo Wikipédia de repli (photoWiki). Si l'un change, mettre cette page à jour dans la même PR,
// ainsi que MENTIONS_MAJ (date affichée et <lastmod> du plan du site, lu par scripts/build-site.mjs).
const MENTIONS_MAJ = '2026-12-16';
function vueMentions() {
  const ext = (url, texte) => `<a href="${esc(url)}" target="_blank" rel="noopener">${texte}</a>`;
  const g = (s) => `«&nbsp;${s}&nbsp;»`;
  const titre = (id, texte) => `<h2 id="titre-${id}">${texte}</h2>`;
  const section = (id, contenu) => `<section class="section carte prose methodo-bloc" id="${id}" aria-labelledby="titre-${id}">${contenu}</section>`;
  app.innerHTML = `
    <section class="hero">
      <span class="pill">Mentions légales</span>
      <h1>Mentions <span class="surligne-rose">légales</span></h1>
      <p class="chapo">Qui publie ce site, qui l'héberge, et ce qu'il fait de vos données.</p>
    </section>

    ${section('editeur', `
      ${titre('editeur', 'Éditeur')}
      <p>Ce site est édité par <strong>Angelo Lima</strong>, à titre personnel. C'est un site non commercial, réalisé bénévolement, sans lien avec un parti, un candidat ou un média.</p>
      <p>Directeur de la publication&nbsp;: Angelo Lima.</p>
      <p>Contact&nbsp;: par un ticket (${g('issue')}) sur ${ext(`${DEPOT}/issues`, 'le dépôt GitHub public du site')}. Les tickets sont publics et demandent un compte GitHub (gratuit).</p>`)}

    ${section('hebergeur', `
      ${titre('hebergeur', 'Hébergeur')}
      <p>GitHub, Inc. (service GitHub Pages)<br>88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis<br>${ext('https://github.com', 'github.com')}</p>`)}

    ${section('donnees', `
      ${titre('donnees', 'Données personnelles et cookies')}
      <p>Le site est fait de pages fixes, sans compte ni inscription. Il ne dépose <strong>aucun cookie</strong>, n'utilise <strong>aucune mesure d'audience</strong> et n'affiche aucune publicité. Le site n'envoie aucune donnée à un serveur de l'éditeur, sauf ce que vous écrivez vous-même dans le formulaire de signalement (voir plus bas).</p>
      <h3>Ce que garde votre navigateur</h3>
      <p>Deux informations peuvent être enregistrées dans le stockage local de votre navigateur (${g('localStorage')}). Elles ne quittent pas votre appareil&nbsp;:</p>
      <ul>
        <li>les candidats que vous ajoutez au comparateur (${MAX_COMPARE} au plus), pour les retrouver d'une page à l'autre&nbsp;;</li>
        <li>quand un candidat n'a pas encore de photo sur le site, l'adresse de l'image de son article Wikipédia, gardée ${PHOTO_TTL / 86400000}&nbsp;jours.</li>
      </ul>
      <p>Vous pouvez les effacer à tout moment en supprimant les données du site dans les réglages de votre navigateur.</p>
      <h3>Ce qui passe par d'autres services</h3>
      <ul>
        <li><strong>GitHub</strong>, l'hébergeur, enregistre l'adresse IP des visiteurs du site pour des raisons de sécurité (${ext('https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages', 'documentation de GitHub Pages')}, rubrique ${g('Data collection')}). Voir la ${ext('https://docs.github.com/fr/site-policy/privacy-policies/github-general-privacy-statement', 'déclaration de confidentialité de GitHub')}.</li>
        <li><strong>Google Fonts</strong>&nbsp;: les polices de caractères du site sont chargées depuis les serveurs de Google (fonts.googleapis.com et fonts.gstatic.com). Votre navigateur s'y connecte lors de vos visites, et Google reçoit donc votre adresse IP. Voir les ${ext('https://policies.google.com/privacy?hl=fr', 'règles de confidentialité de Google')}.</li>
        <li><strong>Wikipédia</strong>&nbsp;: les photos des candidats sont servies par le site lui-même. Seulement quand un candidat n'en a pas encore, votre navigateur demande l'image de son article à Wikipédia, puis la charge depuis les serveurs de la Fondation Wikimédia, qui reçoit alors votre adresse IP. Voir la ${ext('https://foundation.wikimedia.org/wiki/Policy:Privacy_policy/fr', 'politique de confidentialité de la Fondation Wikimédia')}.</li>
      </ul>
      <p>Les liens vers d'autres sites (sources des mesures, France-Vote, GitHub…) ne chargent rien tant que vous ne les ouvrez pas. Le formulaire de signalement proposé sur la page Méthodo est un formulaire Google Forms&nbsp;: ce que vous y écrivez est transmis à Google et à l'éditeur.</p>`)}

    ${section('contenus', `
      ${titre('contenus', 'Contenus et licences')}
      <p>D'où viennent les mesures et les positions (sites de campagne, presse, Wikipédia, France-Vote), le rôle de l'intelligence artificielle Claude (Anthropic) dans les mises à jour, toujours relues par un humain, et les règles de neutralité&nbsp;: tout est expliqué sur la page <a href="${URLS.methodo()}">Méthodo</a> (<a href="${URLS.methodo()}#sources">sources</a>, <a href="${URLS.methodo()}#mise-a-jour">mises à jour</a>, <a href="${URLS.methodo()}#neutralite">neutralité</a>).</p>
      <h3>Corrections et droit de réponse</h3>
      <p>Une erreur, une mesure contestée, une demande de réponse&nbsp;: voir <a href="${URLS.methodo()}#corrections">${g('Signaler une erreur ou contester')}</a>, par ${ext(`${DEPOT}/issues`, 'ticket GitHub')} ou par le formulaire de signalement. Les mêmes règles s'appliquent à toutes les campagnes.</p>
      <h3>Licences</h3>
      <p>Le code du site est sous licence MIT (${ext(`${DEPOT}/blob/main/LICENSE`, 'fichier <code>LICENSE</code>')}). Les données reprises gardent leur licence&nbsp;: France-Vote (CC BY 4.0), textes de Wikipédia (CC BY-SA 4.0), chiffres de référence (Licence Ouverte 2.0 pour les sources françaises, CC BY 4.0 pour Eurostat).</p>
      <h3>Photos des candidats</h3>
      <p>Les photos viennent de Wikimedia Commons, sous licence libre. Chaque fiche avec photo renvoie au fichier d'origine sur Commons&nbsp;: la licence est indiquée sur chaque fichier.</p>`)}

    <p class="mono small credit">Dernière mise à jour des mentions légales&nbsp;: <time id="mentions-maj" datetime="${MENTIONS_MAJ}">${esc(dateFr(MENTIONS_MAJ))}</time></p>`;
}

function vue404() {
  app.innerHTML = `<section class="hero"><h1>Oups, <span class="surligne-rose">page introuvable</span>.</h1><p class="chapo"><a href="${URLS.accueil()}">Retour aux candidats</a></p></section>`;
}

// ---------- Panier collant ----------
function majTray() {
  const tray = document.getElementById('tray');
  const route = routeCourante().route;
  const choisis = choisisTries();
  if (!choisis.length || route === 'comparer') { tray.hidden = true; return; }
  tray.hidden = false;
  tray.innerHTML = `<a class="btn btn--rouge" href="${lienChoisis()}">
    <span class="tray__avatars">${choisis.map((c) => avatar(c, 'sm')).join('')}</span>
    <span>COMPARER ! <small>${choisis.length}/${MAX_COMPARE}</small></span>
  </a>`;
  hydraterPhotos(tray);
}

// ---------- Routeur ----------
// Le site est fait de vraies pages (une adresse par contenu, générées à l'avance pour
// les moteurs de recherche) ; le script les « hydrate » avec les données à jour.
function routeCourante() {
  const chemin = decodeURIComponent(location.pathname).slice(BASE.length - 1).replace(/^\/|\/$/g, '');
  const [route = '', param = ''] = chemin.split('/');
  return { route, param };
}

function router() {
  const { route, param } = routeCourante();
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('actif',
    (a.dataset.nav === 'home' && (route === '' || route === 'candidat' || route === 'candidats')) ||
    (a.dataset.nav === 'themes' && (route === 'themes' || route === 'theme')) ||
    (a.dataset.nav === 'compare' && route === 'comparer') ||
    (a.dataset.nav === 'parrainages' && route === 'signatures') ||
    (a.dataset.nav === 'stats' && route === 'statistiques') ||
    (a.dataset.nav === 'methodo' && route === 'methodo')));
  switch (route) {
    case '': vueAccueil(); break;
    case 'candidat': vueCandidat(param); break;
    case 'comparer': {
      const duel = param.match(/^(.+)-vs-(.+)$/);
      vueComparer(duel ? `${duel[1]},${duel[2]}` : new URLSearchParams(location.search).get('c') || '');
      break;
    }
    case 'themes': vueThemes(); break;
    case 'theme': vueTheme(param); break;
    case 'methodo': vueMethodo(); break;
    case 'candidats': vueCandidatures(); break;
    case 'signatures': vueParrainages(); break;
    case 'statistiques': vueStatistiques(); break;
    case 'mentions-legales': vueMentions(); break;
    default: vue404();
  }
  majTray();
  document.documentElement.dataset.rendu = route || 'accueil';
}

// Anciennes adresses en « #/… » : redirection vers la vraie page
function redirigerAncienneAdresse() {
  const h = location.hash;
  if (!h.startsWith('#/')) return false;
  const [, route = '', param = ''] = h.split('/');
  const cible = {
    '': URLS.accueil(), candidat: URLS.candidat(param), themes: URLS.themes(), theme: URLS.theme(param),
    comparer: URLS.comparer(param ? param.split(',') : []), parrainages: URLS.signatures(), methodo: URLS.methodo(), statistiques: URLS.statistiques(),
  }[route];
  if (cible) { location.replace(cible); return true; }
  return false;
}

function enTete() {
  const d = state.data;
  const n = d.candidats.length;
  const j = joursAvant(d.meta.election.tour1);
  const maj = state.veille?.checkedAt || d.meta.contenuMisAJour;
  const morceaux = [
    `J-${j} avant le 1er tour`,
    `${n} candidats déclarés`,
    `1er tour le ${dateFr(d.meta.election.tour1)}`,
    `2nd tour le ${dateFr(d.meta.election.tour2)}`,
    LO() ? `Liste officielle : ${LO().candidats.length} candidats` : texteParrainagesTicker(),
    `Mis à jour le ${dateFr(maj)}`,
  ];
  document.getElementById('ticker').textContent = (morceaux.join(' · ') + ' · ').repeat(2);
  document.getElementById('countdown').innerHTML = `<span class="dot-live"></span>${plur(nbEnLice(), 'candidat')} en lice<br>1<sup>er</sup> tour dans <b>${j} jours</b>`;
  document.getElementById('footer-update').textContent = `Dernière mise à jour : ${dateFr(maj)}`;
  // Pied de page : la liste des candidats est repliée dans le HTML (téléphone) ; sur ordinateur, la place ne manque pas.
  // (DOM simulé de la génération : pas de matchMedia, le HTML généré reste replié.)
  const piedCandidats = document.getElementById('footer-candidats');
  if (piedCandidats && typeof matchMedia === 'function' && matchMedia('(min-width: 720px)').matches) piedCandidats.open = true;
}

// La barre du haut est collante à partir de 720 px, et sa hauteur varie (rubriques sur une ou deux lignes,
// compte à rebours) : --barre suit sa hauteur réelle quand elle est collante, et vaut 0 sinon (mobile),
// pour que les onglets collants et les ancres ne passent pas dessous.
// (Absent du DOM simulé de la génération : la valeur par défaut du CSS s'applique.)
function suivreHauteurBarre() {
  const barre = document.querySelector('.topbar');
  if (!barre || typeof ResizeObserver !== 'function') return;
  const maj = () => {
    const collante = getComputedStyle(barre).position === 'sticky';
    document.documentElement.style.setProperty('--barre', `${collante ? Math.ceil(barre.getBoundingClientRect().height) : 0}px`);
  };
  new ResizeObserver(maj).observe(barre);
  addEventListener('resize', maj);
}

async function init() {
  if (redirigerAncienneAdresse()) return;
  if (!app.children.length) app.innerHTML = '<p class="chargement">Chargement des programmes…</p>';
  try {
    const optionnel = (u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [data, veille, parrainages, listeOfficielle, fv, complements, reference, liensRelus] = await Promise.all([
      fetch(lien('data/candidats.json'), { cache: 'no-cache' }).then((r) => r.json()),
      optionnel(lien('data/veille.json')),
      optionnel(lien('data/parrainages.json')),
      optionnel(lien('data/liste-officielle.json')),
      optionnel(lien('data/francevote.json')),
      optionnel(lien('data/positions-complementaires.json')),
      optionnel(lien('data/reference.json')),
      optionnel(lien('data/liens-relus.json')),
    ]);
    state.liensRelus = liensRelus;
    state.fv = fv;
    state.reference = Array.isArray(reference?.indicateurs) ? reference : null;
    state.complements = complements;
    state.listeOfficielle = listeOfficielle?.statut === 'publiee' ? listeOfficielle : null;
    // Un candidat « retiré » reste dans les données (historique) mais n'apparaît plus que dans « Ils ne sont plus en lice ».
    state.data = { ...data, candidats: data.candidats.filter((c) => c.statut !== 'retiré') };
    state.veille = veille;
    state.parrainages = parrainages;
    state.compare = state.compare.filter(parId);
    publierCouleursThemes();
    enTete();
    suivreHauteurBarre();
    router();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<p class="chargement">Impossible de charger les données. ${esc(e.message)}</p>`;
  }
}

// Accueil : la frise générée se dessine dès le premier défilement, sans attendre le chargement des données.
activerDefilement();
init();

#!/usr/bin/env node
// Génère le site statique (une vraie page HTML par contenu) pour le référencement :
//  - exécute js/app.js dans un DOM simulé (jsdom) pour chaque adresse, comme un navigateur ;
//  - ajoute titre, description, adresse canonique, Open Graph, Twitter et données structurées ;
//  - écrit index.html, candidat/<id>/, theme/<id>/, comparer/<a>-vs-<b>/, sitemap.xml, robots.txt…
// Le navigateur réexécute ensuite app.js pour rendre la page interactive avec les données à jour.
//
// Usage : node scripts/build-site.mjs

import { readFile, writeFile, mkdir, access, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { valeursCalculees } from './lib-calculs.mjs';
import { dateFr } from './lib-calendrier.mjs';

const RACINE = new URL('../', import.meta.url);
const fichier = (p) => new URL(p, RACINE);
const lire = (p) => readFile(fichier(p), 'utf8');
const existe = (p) => access(fichier(p)).then(() => true, () => false);

const data = JSON.parse(await lire('data/candidats.json'));
// Mêmes règles que js/app.js : un candidat « retiré » n'a plus de page ni de duel.
data.candidats = data.candidats.filter((c) => c.statut !== 'retiré');
const parrainages = JSON.parse(await lire('data/parrainages.json').catch(() => 'null'));
const francevote = JSON.parse(await lire('data/francevote.json').catch(() => 'null'));
// Boussole et positions sourcées telles que js/app.js les calcule (une seule implémentation, voir lib-calculs.mjs)
const calculs = await valeursCalculees();
const SITE = (data.meta.site || 'https://lingelo.github.io/programmes-2027/').replace(/\/?$/, '/');
const BASE = new URL(SITE).pathname;
const absolu = (chemin = '') => SITE + chemin.replace(/^\//, '');
const gabarit = await lire('templates/page.html');
const code = await lire('js/app.js');
// js/fond.js (fond WebGL de la home) est chargé par app.js avec le même numéro de version
const VERSION = createHash('sha1').update(code + await lire('css/style.css') + await lire('js/fond.js')).digest('hex').slice(0, 8);
const aujourdhui = new Date().toISOString().slice(0, 10);

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const couper = (s, n) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)).replace(/[,;:.\s]+$/, '') + '…');
const nbProps = (c) => Object.values(c.propositions || {}).reduce((n, l) => n + l.length, 0);
const bordDe = (c) => data.bords.find((b) => b.id === c.bord);
// Ordre du site : celui de js/app.js (candidatsTries), lu dans ses calculs. Aucune copie de la règle ici.
const parId = new Map(data.candidats.map((c) => [c.id, c]));
const tries = Object.keys(calculs.candidats).map((id) => parId.get(id));
const principaux = tries.filter((c) => nbProps(c) >= 3);
const nomComplet = (c) => `${c.prenom} ${c.nom}`;
// Élision : « d'Édouard Philippe », « de Marine Le Pen »
const de = (n) => (/^[aeiouyàâäéèêëîïôöùûü]/i.test(n) ? `d'${n}` : `de ${n}`);

// ---------- Description des pages ----------
const SITE_NOM = 'Programmes 2027';
const pages = [];
const ajouter = (p) => pages.push(p);

const fil = (...etapes) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: 'Accueil', chemin: '' }, ...etapes].map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: e.name, item: absolu(e.chemin) })),
});

const election = {
  '@type': 'Event',
  name: 'Élection présidentielle française de 2027 — premier tour',
  startDate: data.meta.election.tour1,
  eventStatus: 'https://schema.org/EventScheduled',
  eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
  location: { '@type': 'Country', name: 'France' },
  organizer: { '@type': 'GovernmentOrganization', name: 'République française', url: 'https://www.service-public.gouv.fr' },
};

ajouter({
  chemin: '',
  titre: 'Programmes présidentielle 2027 : le comparatif des candidats',
  description: `Comparez les programmes des ${data.candidats.length} candidats à l'élection présidentielle 2027 : retraites, SMIC, impôts, nucléaire, immigration, Europe. Mesures sourcées, mises à jour chaque semaine.`,
  priorite: '1.0', frequence: 'daily',
  jsonld: [election, {
    '@type': 'ItemList', name: 'Candidats à l\'élection présidentielle 2027',
    itemListElement: tries.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: nomComplet(c), url: absolu(`candidat/${c.id}/`) })),
  }],
});

for (const c of tries) {
  const b = c.biographie || {};
  const phares = (c.phares || []).join(' ; ');
  const n = nbProps(c);
  ajouter({
    chemin: `candidat/${c.id}/`,
    titre: `${nomComplet(c)} : programme présidentielle 2027 (${c.partiCourt})`,
    description: couper(n
      ? `Programme 2027 ${de(nomComplet(c))} (${c.parti}) : ${phares || 'les mesures'}. ${n} mesures sourcées${calculs.candidats[c.id]?.boussole ? ', boussole politique' : ''}${calculs.candidats[c.id]?.nbSourcees ? `, positions sourcées sur ${francevote?.propositions?.length || 40} propositions` : ''}, comparaison, parcours.`
      : `${nomComplet(c)}, candidat${c.statut.endsWith('e') ? 'e' : ''} ${c.parti} à la présidentielle 2027${c.slogan ? ` (« ${c.slogan} »)` : ''} : programme, parcours, parrainages.`, 158),
    image: (await existe(`img/og/${c.id}.png`)) ? `img/og/${c.id}.png` : null,
    type: 'profile',
    priorite: n ? '0.9' : '0.6', frequence: 'weekly',
    jsonld: [
      {
        '@type': 'ProfilePage',
        dateModified: data.meta.contenuMisAJour,
        mainEntity: {
          '@type': 'Person',
          name: nomComplet(c), givenName: c.prenom, familyName: c.nom,
          description: c.bio,
          ...(c.photo ? { image: absolu(c.photo) } : {}),
          ...(b.naissance ? { birthDate: b.naissance } : {}),
          ...(b.lieuNaissance ? { birthPlace: { '@type': 'Place', name: b.lieuNaissance } } : {}),
          affiliation: { '@type': 'Organization', name: c.parti },
          sameAs: [b.wikipedia, b.wikidata && `https://www.wikidata.org/wiki/${b.wikidata}`, c.site].filter(Boolean),
        },
      },
      fil({ name: 'Candidats', chemin: '' }, { name: nomComplet(c), chemin: `candidat/${c.id}/` }),
    ],
  });
}

ajouter({
  chemin: 'candidats/',
  titre: `Candidats présidentielle 2027 : la liste complète des ${data.candidats.length} candidatures`,
  description: `Qui est candidat à la présidentielle 2027 ? Les ${data.candidats.length} candidatures déclarées (date d'annonce, parti, bord politique), les retraits, les candidatures possibles et les conditions pour être candidat.`,
  priorite: '0.9', frequence: 'daily',
  jsonld: [
    {
      '@type': 'ItemList', name: 'Candidatures à l\'élection présidentielle 2027', numberOfItems: data.candidats.length,
      itemListElement: [...tries].sort((a, b) => (b.declaration || '0').localeCompare(a.declaration || '0'))
        .map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: nomComplet(c), url: absolu(`candidat/${c.id}/`) })),
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        ['Combien de candidats à la présidentielle 2027 ?', `${data.candidats.length} candidatures sont déclarées à ce jour. La liste officielle sera arrêtée par le Conseil constitutionnel en mars 2027, après la collecte des parrainages.`],
        ['Quelles sont les conditions pour être candidat à la présidentielle ?', 'Être de nationalité française, avoir au moins 18 ans, ne pas être privé de ses droits civiques ni inéligible, réunir 500 parrainages d\'élus d\'au moins 30 départements, déposer une déclaration de situation patrimoniale et respecter les règles de financement de campagne.'],
        ['Quand a lieu l\'élection présidentielle 2027 ?', `Le premier tour a lieu le ${data.meta.election.tour1.split('-').reverse().join('/')} et le second tour le ${data.meta.election.tour2.split('-').reverse().join('/')}.`],
      ].map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })),
    },
    fil({ name: 'Candidatures', chemin: 'candidats/' }),
  ],
});

ajouter({
  chemin: 'themes/',
  titre: 'Les programmes 2027 thème par thème | Programmes 2027',
  description: 'Retraites, salaires, impôts, écologie, immigration, sécurité, santé, éducation, Europe, institutions : ce que proposent tous les candidats à la présidentielle 2027, thème par thème.',
  priorite: '0.8', frequence: 'weekly',
  jsonld: [fil({ name: 'Thèmes', chemin: 'themes/' })],
});

for (const t of data.themes) {
  const qui = tries.filter((c) => c.propositions?.[t.id]?.length);
  ajouter({
    chemin: `theme/${t.id}/`,
    titre: `${t.label} : que proposent les candidats à la présidentielle 2027 ?`,
    description: couper(`${t.label} : les propositions des candidats à la présidentielle 2027${qui.length ? ` (${qui.slice(0, 6).map((c) => c.nom).join(', ')}${qui.length > 6 ? '…' : ''})` : ''}, classées de la gauche vers la droite, avec leurs sources.`, 158),
    priorite: '0.8', frequence: 'weekly',
    jsonld: [fil({ name: 'Thèmes', chemin: 'themes/' }, { name: t.label, chemin: `theme/${t.id}/` })],
  });
}

ajouter({
  chemin: 'comparer/',
  titre: 'Comparateur des programmes 2027 : jusqu\'à 4 candidats face à face',
  description: 'Choisissez de 2 à 4 candidats à la présidentielle 2027 et comparez leurs programmes : retraite, SMIC, impôts, nucléaire, immigration, Europe, thème par thème.',
  priorite: '0.8', frequence: 'weekly',
  jsonld: [fil({ name: 'Comparateur', chemin: 'comparer/' })],
});

for (let i = 0; i < principaux.length; i++) {
  for (let j = i + 1; j < principaux.length; j++) {
    const [a, b] = [principaux[i], principaux[j]];
    ajouter({
      chemin: `comparer/${a.id}-vs-${b.id}/`,
      // Même bord : l'ordre des deux noms suivait l'ancien ordre du fichier. L'adresse inversée reste valable, avec la même
      // page (donc le même « canonical ») ; elle n'est pas dans le plan du site.
      alias: a.bord === b.bord ? `comparer/${b.id}-vs-${a.id}/` : null,
      titre: `${a.nom} ou ${b.nom} : comparatif des programmes 2027`,
      description: couper(`${nomComplet(a)} (${a.partiCourt}) ou ${nomComplet(b)} (${b.partiCourt}) : retraite, SMIC, impôts, nucléaire, immigration, Europe. Les programmes pour la présidentielle 2027 face à face, avec les sources.`, 158),
      priorite: '0.7', frequence: 'weekly',
      jsonld: [fil({ name: 'Comparateur', chemin: 'comparer/' }, { name: `${a.nom} ou ${b.nom}`, chemin: `comparer/${a.id}-vs-${b.id}/` })],
    });
  }
}

const reglesP = parrainages?.regles || { seuil: 500, minDepartements: 30, maxParDepartement: 50 };
ajouter({
  chemin: 'signatures/',
  titre: 'Parrainages présidentielle 2027 : le compteur des 500 signatures',
  description: 'Combien de parrainages pour chaque candidat à la présidentielle 2027 ? Compteur mis à jour automatiquement à partir des publications du Conseil constitutionnel, règles et calendrier.',
  priorite: '0.8', frequence: 'daily',
  jsonld: [
    {
      '@type': 'FAQPage',
      mainEntity: [
        ['Combien de parrainages faut-il pour être candidat à la présidentielle 2027 ?', `Il faut au moins ${reglesP.seuil} parrainages d'élus (maires, parlementaires, conseillers départementaux et régionaux…), venant d'au moins ${reglesP.minDepartements} départements ou collectivités d'outre-mer, sans que plus d'un dixième (${reglesP.maxParDepartement}) ne provienne du même département.`],
        ['Quand a lieu la collecte des parrainages pour 2027 ?', `La collecte s'ouvre le lendemain de la publication du décret de convocation des électeurs, qui doit paraître au plus tard le ${dateFr(data.meta.election.convocationAuPlusTard)}. Elle se termine au plus tard le ${dateFr(data.meta.election.clotureParrainages)}.`],
        ['Qui publie les parrainages ?', 'Le Conseil constitutionnel publie les parrainages validés au moins deux fois par semaine pendant la collecte.'],
      ].map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })),
    },
    fil({ name: 'Signatures', chemin: 'signatures/' }),
  ],
});

ajouter({
  chemin: 'statistiques/',
  titre: 'Les candidats à la présidentielle 2027 en chiffres | Programmes 2027',
  description: 'Boussole politique, mesures relevées, positions sur 40 propositions, proximités, ce qui rassemble et ce qui divise les candidats à la présidentielle 2027 : des statistiques descriptives, sans sondage ni classement.',
  priorite: '0.7', frequence: 'weekly',
  jsonld: [fil({ name: 'Statistiques', chemin: 'statistiques/' })],
});

ajouter({
  chemin: 'methodo/',
  titre: 'Méthodologie et sources | Programmes 2027',
  description: 'Qui a une fiche, d\'où viennent les mesures, calcul de la boussole, mises à jour (robots et IA relue par un humain), corrections et neutralité du comparatif des programmes 2027.',
  priorite: '0.4', frequence: 'monthly',
  jsonld: [fil({ name: 'Méthodo', chemin: 'methodo/' })],
});

// Date de mise à jour (<lastmod>) : celle affichée par la page (MENTIONS_MAJ dans js/app.js), lue après le rendu.
ajouter({
  chemin: 'mentions-legales/',
  titre: 'Mentions légales | Programmes 2027',
  description: 'Mentions légales du comparatif des programmes 2027 : éditeur, hébergeur, données personnelles et cookies, sources et licences.',
  priorite: '0.2', frequence: 'yearly',
  lastmodDepuisPage: /<time id="mentions-maj" datetime="(\d{4}-\d{2}-\d{2})"/,
  jsonld: [fil({ name: 'Mentions légales', chemin: 'mentions-legales/' })],
});

// ---------- En-tête <head> d'une page ----------
const siteJsonld = { '@type': 'WebSite', name: SITE_NOM, url: SITE, inLanguage: 'fr-FR', description: 'Comparatif non partisan des programmes de l\'élection présidentielle 2027.' };

function head(p) {
  const url = absolu(p.chemin);
  const image = absolu(p.image || 'img/og/accueil.png');
  const ld = { '@context': 'https://schema.org', '@graph': [siteJsonld, ...(p.jsonld || [])] };
  return [
    `  <title>${esc(p.titre)}</title>`,
    `  <meta name="description" content="${esc(p.description)}">`,
    `  <link rel="canonical" href="${url}">`,
    `  <meta name="robots" content="${p.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1'}">`,
    `  <meta property="og:site_name" content="${SITE_NOM}">`,
    `  <meta property="og:locale" content="fr_FR">`,
    `  <meta property="og:type" content="${p.type || 'website'}">`,
    `  <meta property="og:title" content="${esc(p.titre)}">`,
    `  <meta property="og:description" content="${esc(p.description)}">`,
    `  <meta property="og:url" content="${url}">`,
    `  <meta property="og:image" content="${image}">`,
    `  <meta property="og:image:width" content="1200">`,
    `  <meta property="og:image:height" content="630">`,
    `  <meta name="twitter:card" content="summary_large_image">`,
    `  <meta name="twitter:title" content="${esc(p.titre)}">`,
    `  <meta name="twitter:description" content="${esc(p.description)}">`,
    `  <meta name="twitter:image" content="${image}">`,
    `  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');
}

// Pied de page compact : les fiches des candidats dans un bloc repliable (fermé sur téléphone, ouvert par js/app.js à
// partir de 720 px), les thèmes en ligne. Tous les liens restent dans le HTML (navigation, moteurs de recherche).
const footerLiens = `    <div class="footer__nav">
      <details class="footer-bloc" id="footer-candidats">
        <summary><h2>Les ${tries.length} candidats</h2></summary>
        <ul class="footer-liens">${tries.map((c) => `<li><a href="${BASE}candidat/${c.id}/">${esc(nomComplet(c))}</a></li>`).join('')}</ul>
        <p class="small"><a href="${BASE}candidats/">Liste complète des candidatures</a></p>
      </details>
      <div class="footer-bloc">
        <h2>Les thèmes</h2>
        <ul class="footer-liens footer-liens--ligne">${data.themes.map((t) => `<li><a href="${BASE}theme/${t.id}/">${esc(t.label)}</a></li>`).join('')}</ul>
      </div>
    </div>`;

const remplir = (p) => gabarit
  .replaceAll('{{BASE}}', BASE)
  .replaceAll('{{VERSION}}', VERSION)
  .replace('{{HEAD}}', head(p))
  .replace('{{FOOTER_LIENS}}', footerLiens);

// ---------- Rendu d'une page dans un DOM simulé ----------
async function rendre(p) {
  const html = remplir(p);
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => console.warn(`  [${p.chemin || '/'}] ${e.message}`));
  const dom = new JSDOM(html, { url: absolu(p.chemin), runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const w = dom.window;
  w.scrollTo = () => {};
  w.fetch = async (u) => {
    const url = new URL(u, w.location.href);
    if (url.origin !== new URL(SITE).origin || !url.pathname.startsWith(BASE)) return { ok: false, status: 404, json: async () => null };
    try {
      const txt = await lire(url.pathname.slice(BASE.length));
      return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
    } catch { return { ok: false, status: 404, json: async () => null }; }
  };
  w.eval(code);
  for (let i = 0; i < 200 && !w.document.documentElement.dataset.rendu; i++) await new Promise((r) => setTimeout(r, 10));
  if (!w.document.documentElement.dataset.rendu) throw new Error(`rendu impossible pour /${p.chemin}`);
  const doc = w.document;
  delete doc.documentElement.dataset.rendu;
  doc.querySelectorAll('[data-ok]').forEach((e) => e.removeAttribute('data-ok'));
  // Accueil : la page générée doit être l'état final du défilement (frise dessinée, blocs en place),
  // pour la lecture sans JavaScript et prefers-reduced-motion. Le DOM simulé n'anime rien (pas de matchMedia),
  // mais on retire par sécurité tout état d'animation qui s'y serait glissé.
  doc.querySelectorAll('[data-defile]').forEach((e) => {
    e.classList.remove('anime', 'anime--pose');
    e.removeAttribute('data-p');
    for (const v of ['--k', '--tete', '--rang', '--pe']) e.style.removeProperty(v);
    if (!e.getAttribute('style')) e.removeAttribute('style');
    e.querySelectorAll('.frise__jalon').forEach((li) => { li.classList.remove('atteint'); li.style.removeProperty('--k'); });
    e.querySelectorAll('.bloc').forEach((b) => b.style.removeProperty('--kb'));
    e.querySelectorAll('.compte').forEach((c) => { c.classList.remove('compte--parti', 'compte--fini'); c.style.removeProperty('--nv'); if (!c.getAttribute('style')) c.removeAttribute('style'); });
    e.querySelectorAll('.cand--entree').forEach((c) => { c.classList.remove('cand--entree'); c.style.removeProperty('--retard'); });
  });
  // Commandes qui ne fonctionnent qu'avec JavaScript (filtre des mesures d'une page thème…) : masquées dans la page
  // générée, affichées par js/app.js. Scène animée du « qui pense quoi » : jamais dans la page générée (axe statique).
  doc.querySelectorAll('[data-js-seulement]').forEach((e) => e.setAttribute('hidden', ''));
  doc.querySelectorAll('.qpq__piste').forEach((e) => e.remove());
  doc.querySelectorAll('.qpq').forEach((e) => { e.classList.remove('qpq--anime'); e.querySelector('.qpq__etapes')?.removeAttribute('hidden'); });
  doc.querySelectorAll('.hero__aller').forEach((a) => a.classList.remove('appel'));
  doc.querySelectorAll('.moment').forEach((m) => m.classList.remove('moment--gl'));
  doc.querySelectorAll('.moment__fond').forEach((f) => { f.replaceChildren(); f.className = 'moment__fond'; for (const k of ['fond', 'raison', 'intervalle', 'palier', 'extremes']) delete f.dataset[k]; });
  const sortie = '<!doctype html>\n' + doc.documentElement.outerHTML + '\n';
  w.close();
  return sortie;
}

// ---------- Écriture ----------
// Nettoyage des anciennes pages générées (candidats ou duels disparus)
for (const dossier of ['candidat', 'candidats', 'theme', 'comparer']) await rm(fichier(dossier), { recursive: true, force: true });

// Ancres de la page Méthodo citées par lien direct dans les réponses aux campagnes :
// elles ne doivent jamais disparaître (voir le commentaire de vueMethodo dans js/app.js).
const ANCRES_METHODO = ['inclusion', 'sources', 'campagne-2027', 'fiche', 'grille', 'mise-a-jour', 'corrections', 'neutralite', 'avertissement',
  // Ajoutées avec la page Statistiques et les liens « ? » du site (fiche, comparateur, boussole) :
  'statistiques', 'phares', 'coup-d-oeil', 'statut-programme', 'echelle', 'boussole', 'proximite',
  'stat-mesures', 'stat-grille', 'stat-proche', 'stat-desaccords', 'stat-consensus', 'stat-limites',
  // Ajoutée avec les chiffres de référence (lignes « Aujourd'hui : … ») :
  'chiffres-reference',
  // Ajoutée avec la règle « calculs sur les seules positions sourcées » (lectures indicatives de France-Vote) :
  'lectures-indicatives',
  // Ajoutée avec la date de chaque programme (ligne sous le titre du programme, sur les fiches) :
  'date-programme',
  // Ajoutée avec les duels du jour de l'accueil (lien « Comment ça marche ? ») :
  'duels',
  // Ajoutée avec les retraits sourcés (lien sous « Ils ne sont plus en lice ») :
  'retraits',
  // Ajoutée avec l'âge des sources (règle vérifiée par scripts/lib-periodes.mjs) :
  'dates-sources'];

for (const p of pages) {
  const html = await rendre(p);
  if (p.chemin === 'methodo/') {
    const manquantes = ANCRES_METHODO.filter((a) => !html.includes(`id="${a}"`));
    if (manquantes.length) throw new Error(`Méthodo : ancre(s) stable(s) disparue(s) : ${manquantes.join(', ')}`);
  }
  if (p.lastmodDepuisPage) {
    p.lastmod = html.match(p.lastmodDepuisPage)?.[1];
    if (!p.lastmod) throw new Error(`/${p.chemin} : date de mise à jour introuvable dans la page générée (route absente de js/app.js ?)`);
  }
  for (const chemin of [p.chemin, p.alias].filter((x) => x != null)) {
    const dest = `${chemin}index.html`;
    await mkdir(new URL('.', fichier(dest)), { recursive: true });
    await writeFile(fichier(dest), html);
  }
}

// Page 404 (GitHub Pages la sert pour toute adresse inconnue)
await writeFile(fichier('404.html'), await rendre({ chemin: '404/', titre: 'Page introuvable | Programmes 2027', description: 'Cette page n\'existe pas.', noindex: true }));

// Plan du site
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${absolu(p.chemin)}</loc><lastmod>${p.lastmod || (p.chemin.startsWith('signatures') ? (parrainages?.verifieLe || aujourdhui) : data.meta.contenuMisAJour)}</lastmod><changefreq>${p.frequence}</changefreq><priority>${p.priorite}</priority></url>`).join('\n')}
</urlset>
`;
await writeFile(fichier('sitemap.xml'), sitemap);
await writeFile(fichier('robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${absolu('sitemap.xml')}\n`);
await writeFile(fichier('manifest.webmanifest'), JSON.stringify({
  name: 'Programmes 2027 — le comparatif', short_name: 'Programmes 2027', lang: 'fr',
  start_url: BASE, scope: BASE, display: 'standalone', background_color: '#FFD23F', theme_color: '#FFD23F',
  icons: [{ src: `${BASE}img/icone-192.png`, sizes: '192x192', type: 'image/png' }, { src: `${BASE}img/icone-512.png`, sizes: '512x512', type: 'image/png' }],
}, null, 2) + '\n');

console.log(`${pages.length} pages générées (dont ${principaux.length * (principaux.length - 1) / 2} duels) et ${pages.filter((p) => p.alias).length} aux anciennes adresses de duel, sitemap.xml, robots.txt, 404.html.`);

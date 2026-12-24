// Adresses des sources : inventaire, contrôle réseau, classement des réponses (SPEC.md, choix 1 à 5 et 10).
// Le robot CONSTATE (data/liens-controle.json), un humain DÉCIDE (data/liens-relus.json) : rien ici ne change
// l'affichage du site. Seule controler() accède au réseau ; les autres fonctions sont pures.

export const AGENT = 'programmes-2027/1.0 (+https://github.com/lingelo/programmes-2027)';
const MAX_REDIRECTIONS = 5;

const enUrl = (u, base) => { try { return new URL(u, base); } catch { return null; } };
const estHttp = (u) => /^https?:$/.test(enUrl(u)?.protocol || '');
/** Le site d'une adresse : domaine (et port), sans « www. ». */
const siteDe = (u) => enUrl(u)?.host.toLowerCase().replace(/^www\./, '') ?? '';
const decoder = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// ---------- Inventaire ----------
/** Toutes les adresses citées comme source : Map<adresse, [où elle est citée]>. Candidats retirés compris. */
export function inventaire({ candidats, francevote, complements, reference } = {}) {
  const inv = new Map();
  const noter = (url, ou) => {
    if (typeof url !== 'string' || !estHttp(url)) return;
    const emplois = inv.get(url) || [];
    if (!emplois.includes(ou)) emplois.push(ou);
    inv.set(url, emplois);
  };
  for (const c of candidats?.candidats || []) {
    for (const [theme, mesures] of Object.entries(c.propositions || {})) for (const m of mesures) noter(m.source, `${c.id}/mesures/${theme}`);
    for (const [enjeu, p] of Object.entries(c.positions || {})) noter(p?.source, `${c.id}/coup-d-oeil/${enjeu}`);
    for (const s of c.sources || []) noter(s, `${c.id}/sources`);
  }
  // Liste écrite à la main : mal formée, c'est à check-data (lib-retraits) de le dire, pas à l'inventaire de planter
  for (const r of Array.isArray(candidats?.retires) ? candidats.retires : []) {
    for (const s of Array.isArray(r?.sources) ? r.sources : []) noter(s?.url, `retrait/${r.nom}`);
    noter(r?.ralliement?.source?.url, `ralliement/${r?.nom}`);
  }
  for (const donnees of [francevote, complements]) {
    for (const [id, c] of Object.entries(donnees?.candidats || {})) for (const [pid, s] of Object.entries(c?.sources || {})) noter(s?.url, `${id}/${pid}`);
  }
  for (const i of reference?.indicateurs || []) for (const s of [i.source, ...(i.autresSources || [])]) noter(s?.url, `reference/${i.id}`);
  return inv;
}

// ---------- Classement ----------
/** Même document, à http/https, « www. », « / » final, ancre et encodage près. */
export function memeDocument(a, b) {
  const cle = (u) => { const x = enUrl(u); return x && `${siteDe(u)}${decoder(x.pathname).replace(/\/+$/, '')}${decoder(x.search)}`; };
  return cle(a) !== null && cle(a) === cle(b);
}
const estAccueil = (u) => { const x = enUrl(u); return /^\/((index|accueil|home)(\.\w+)?\/?)?$/i.test(x.pathname) && !x.search; };

/**
 * Constat sur une réponse, ou null s'il n'y a rien à signaler.
 * vers : dernière adresse atteinte ; erreur : « boucle » (trop de redirections) ou cause de la panne.
 */
export function classer({ url, code = null, vers = null, type = '', erreur = null }) {
  const ailleurs = vers && !memeDocument(url, vers) ? vers : null;
  const rendre = (constat) => ({ constat, code, vers: ailleurs });
  if (erreur === 'boucle') return rendre('erreur');
  if (erreur || !code) return { constat: 'injoignable', code: null, vers: null };
  // « Non vérifiable par un robot » ne veut pas dire « perdue »
  if ([401, 402, 403, 429].includes(code)) return rendre('non-verifiable');
  if (code >= 300 && code < 400) return rendre('redirection-illisible');
  if (code >= 400) return rendre('erreur');
  // L'extension de l'adresse finale : un .pdf qui redirige vers une page ordinaire a pu devenir une page web
  if (/\.pdf$/i.test(enUrl(ailleurs || url).pathname) && /^text\/html\b/i.test(type || '')) return rendre('autre-format');
  if (ailleurs) {
    if (siteDe(url) !== siteDe(ailleurs)) return rendre('autre-domaine');
    return rendre(estAccueil(ailleurs) ? 'accueil' : 'autre-page');
  }
  return null;
}

// ---------- Contrôle réseau ----------
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Demande chaque adresse et rend les constats [{ url, constat, code, vers }], triés par adresse.
 * Politesse : « pause » ms au moins entre deux requêtes au même site (redirections et seconds essais compris),
 * « parallele » sites à la fois, « delai » ms par requête, corps des réponses non téléchargé.
 */
export async function controler(adresses, { pause = 1000, delai = 15000, parallele = 10, agent = AGENT } = {}) {
  // Prochain créneau libre de chaque site. Réservé avant d'attendre : pas de verrou, donc pas d'interblocage quand
  // deux sites redirigent l'un vers l'autre.
  const prochain = new Map();
  const creneau = async (site) => {
    const t = Math.max(Date.now(), prochain.get(site) || 0);
    prochain.set(site, t + pause);
    while (Date.now() < t) await attendre(t - Date.now());
  };

  async function demander(url) {
    let ici = url;
    for (let n = 0; ; n++) {
      await creneau(siteDe(ici));
      let r;
      try {
        r = await fetch(ici, { redirect: 'manual', signal: AbortSignal.timeout(delai), headers: { 'User-Agent': agent, Accept: '*/*', 'Accept-Language': 'fr' } });
        await r.body?.cancel();
      } catch (e) { return { url, erreur: e.cause?.code || e.name || 'panne' }; }
      // La pause court depuis la fin de la requête : sinon, une requête arrivée en retard serait suivie de trop près
      finally { prochain.set(siteDe(ici), Math.max(prochain.get(siteDe(ici)), Date.now() + pause)); }
      const cible = [301, 302, 303, 307, 308].includes(r.status) && r.headers.get('location');
      const suite = cible ? enUrl(cible, ici)?.href : null;
      if (!suite || !estHttp(suite)) return { url, code: r.status, vers: ici, type: r.headers.get('content-type') || '' };
      if (n >= MAX_REDIRECTIONS) return { url, code: r.status, vers: ici, erreur: 'boucle' };
      ici = suite;
    }
  }

  async function passage(liste) {
    const parSite = new Map();
    for (const u of liste) parSite.set(siteDe(u), [...(parSite.get(siteDe(u)) || []), u]);
    const files = [...parSite.values()].sort((a, b) => b.length - a.length); // les plus longues d'abord
    const reponses = [];
    await Promise.all(Array.from({ length: parallele }, async () => {
      for (let file; (file = files.shift());) for (const u of file) reponses.push(await demander(u));
    }));
    return reponses;
  }

  const reponses = new Map((await passage([...new Set(adresses)].filter(estHttp))).map((r) => [r.url, r]));
  // Second essai, une fois tout le reste passé : une panne ou une erreur de serveur est souvent passagère
  const aRefaire = [...reponses.values()].filter((r) => (r.erreur && r.erreur !== 'boucle') || r.code >= 500).map((r) => r.url);
  for (const r of await passage(aRefaire)) reponses.set(r.url, r);
  return [...reponses.values()].map((r) => ({ url: r.url, c: classer(r) })).filter((x) => x.c)
    .map(({ url, c }) => ({ url, ...c })).sort((a, b) => (a.url < b.url ? -1 : 1));
}

// ---------- Fichier des constats (data/liens-controle.json) ----------
const SANS_REPONSE_MAX = 1 / 4; // au-delà, c'est le réseau du robot qui est en cause, pas les sites
export const reseauEnCause = (constats, total) => constats.filter((c) => c.constat === 'injoignable').length > total * SANS_REPONSE_MAX;

const liste = (x) => (Array.isArray(x) ? x.filter((e) => e && typeof e.url === 'string') : []);

/** Contenu du fichier. « depuis » suit le constat ; rend « precedent » tel quel si rien n'a changé (pas de commit pour rien). */
export function construireControle({ constats, inventaire: inv, precedent, date }) {
  const avant = new Map([...liste(precedent?.aVerifier), ...liste(precedent?.nonVerifiables)].map((e) => [e.url, e]));
  const entree = (c, champs) => {
    const a = avant.get(c.url);
    const inchange = a?.depuis && Object.keys(champs).every((k) => a[k] === champs[k]);
    return { url: c.url, ...champs, depuis: inchange ? a.depuis : date };
  };
  const aVerifier = constats.filter((c) => c.constat !== 'non-verifiable')
    .map((c) => ({ ...entree(c, { constat: c.constat, code: c.code, vers: c.vers }), citePar: [...(inv.get(c.url) || [])].sort() }));
  const nonVerifiables = constats.filter((c) => c.constat === 'non-verifiable').map((c) => entree(c, { code: c.code }));
  const inchange = precedent && JSON.stringify([aVerifier, nonVerifiables]) === JSON.stringify([precedent.aVerifier, precedent.nonVerifiables]);
  return inchange ? precedent : { modifieLe: date, aVerifier, nonVerifiables };
}

// ---------- Relecture humaine (data/liens-relus.json) ----------
// Constats où la redirection aboutit à une page qui répond. Tout autre constat, même ajouté plus tard, est à signaler.
const PAGE_ATTEINTE = new Set(['accueil', 'autre-page', 'autre-domaine']);

/** Adresses à vérifier qui attendent une décision humaine : [{ url, raison }]. */
export function aRelire(controle, relus) {
  const out = [];
  for (const { url, constat, code, vers, depuis } of liste(controle?.aVerifier)) {
    const d = relus?.adresses?.[url];
    const quoi = `${constat}${code ? ` (${code})` : ''}${vers ? ` vers ${vers}` : ''}`;
    if (!d) out.push({ url, raison: `${quoi}, sans décision` });
    else if (d.decision !== 'verifiee') continue;
    else if (vers && !d.vers) out.push({ url, raison: `${quoi}, alors que la décision « verifiee » n'a pas de « vers »` });
    else if (vers && !memeDocument(vers, d.vers)) out.push({ url, raison: `${quoi} : la destination a changé depuis la relecture (${d.vers})` });
    // La destination relue peut mourir sans changer d'adresse : un constat plus récent que la relecture n'a pas été vu
    else if (!PAGE_ATTEINTE.has(constat) && depuis > d.reluLe)out.push({ url, raison: `${quoi}, constaté le ${depuis}, après la relecture du ${d.reluLe}` });
  }
  return out;
}

const dateValide = (s) => { const x = new Date(`${s}T00:00:00Z`); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(x) && x.toISOString().startsWith(s); };
const dateCitation = (s) => /^\d{4}$/.test(s) || dateValide(/^\d{4}-\d{2}$/.test(s) ? `${s}-01` : s);
const CODES = { amp: '&', '#39': "'", quot: '"', lt: '<', gt: '>' };
const decoderAttribut = (s) => s.replace(/&(amp|#39|quot|lt|gt);/g, (_, c) => CODES[c]);

/**
 * Contrôle de check-data : { erreurs, avertissements }. Les erreurs ne dépendent que du fichier humain et des pages
 * générées : le robot écrit liens-controle.json juste avant check-data, une erreur arrêterait toute la synchro.
 * relus et controle : null si absents ou illisibles ; pages : [{ chemin, html }].
 */
export function controlerRelus({ relus, controle, inventaire: inv, pages }) {
  const erreurs = [], avertissements = [];
  const adresses = relus?.adresses;
  if (!adresses || typeof adresses !== 'object' || Array.isArray(adresses)) {
    erreurs.push('data/liens-relus.json : fichier absent, illisible ou sans objet « adresses » (voir README, « Relire les adresses de sources »)');
    return { erreurs, avertissements };
  }
  const constats = Array.isArray(controle?.aVerifier) ? new Set([...liste(controle.aVerifier), ...liste(controle.nonVerifiables)].map((e) => e.url)) : null;
  const perdues = new Set();
  for (const [url, d] of Object.entries(adresses)) {
    const qui = `source relue ${url}`;
    if (!['perdue', 'verifiee'].includes(d?.decision)) { erreurs.push(`${qui} : décision ${d?.decision ? `inconnue « ${d.decision} »` : 'absente'} (attendu : perdue / verifiee)`); continue; }
    if (!dateValide(d.reluLe)) erreurs.push(`${qui} : « reluLe » absent ou invalide (AAAA-MM-JJ)`);
    if (!inv.has(url)) avertissements.push(`${qui} : adresse qui n'est plus citée, décision à retirer de data/liens-relus.json`);
    if (d.decision !== 'perdue') continue;
    perdues.add(url);
    const c = d.citation || {};
    if (typeof c.editeur !== 'string' || !c.editeur.trim()) erreurs.push(`${qui} : « citation.editeur » obligatoire pour un document perdu`);
    if (c.date && !dateCitation(c.date)) erreurs.push(`${qui} : « citation.date » invalide (AAAA, AAAA-MM ou AAAA-MM-JJ, ou null)`);
    const manque = d.citation ? ['titre', 'date'].filter((k) => !c[k]) : [];
    if (manque.length) avertissements.push(`${qui} : ${manque.join(' et ')} du document perdu à compléter si on les retrouve`);
    // Le robot ne demande que les adresses citées : pour les autres, l'absence de constat ne dit rien
    if (constats && inv.has(url) && !constats.has(url)) avertissements.push(`${qui} : « perdue », mais l'adresse répond à nouveau : la rouvrir et revoir la décision`);
  }

  // Une page générée avant la décision garde le lien trompeur
  const liens = new Map();
  for (const { chemin, html } of perdues.size ? pages : []) {
    for (const [, href] of html.matchAll(/\shref="([^"]*)"/g)) {
      const url = decoderAttribut(href);
      if (perdues.has(url)) liens.set(url, (liens.get(url) || new Set()).add(chemin));
    }
  }
  for (const [url, ou] of liens) erreurs.push(`source perdue encore en lien sur ${ou.size} page(s), dont ${[...ou][0]} : ${url} (relancer node scripts/build-site.mjs)`);

  if (!constats) avertissements.push('data/liens-controle.json absent ou illisible : lancer node scripts/controler-liens.mjs');
  else for (const { url, raison } of aRelire(controle, relus)) avertissements.push(`source ${url} à relire : ${raison}`);
  return { erreurs, avertissements };
}

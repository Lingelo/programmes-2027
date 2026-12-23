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
  if (ailleurs) {
    if (siteDe(url) !== siteDe(ailleurs)) return rendre('autre-domaine');
    return rendre(estAccueil(ailleurs) ? 'accueil' : 'autre-page');
  }
  if (/\.pdf$/i.test(enUrl(url).pathname) && /^text\/html\b/i.test(type || '')) return rendre('autre-format');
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

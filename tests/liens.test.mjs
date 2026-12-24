// Contrôle des adresses de sources (SPEC.md, choix 1 à 5 et 10). Aucun accès au réseau extérieur : serveurs locaux.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT, aRelire, classer, construireControle, controler, controlerRelus, inventaire, memeDocument, reseauEnCause } from '../scripts/lib-liens.mjs';

const lireJson = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));

// ── Classement des réponses (C1) : une ligne du tableau du choix 2 par cas ─────────────────────

const U = 'https://www.exemple.fr/actualites/mesure-1';
const HTML = 'text/html; charset=utf-8';
for (const [cas, reponse, attendu] of [
  ['200, même adresse', { code: 200, vers: U, type: HTML }, null],
  ['200, à http/https, www. et / final près', { code: 200, vers: 'http://exemple.fr/actualites/mesure-1/', type: HTML }, null],
  ['accueil du même site', { code: 200, vers: 'https://exemple.fr/', type: HTML }, 'accueil'],
  ['accueil du même site, avec index', { code: 200, vers: 'https://exemple.fr/index.html', type: HTML }, 'accueil'],
  ['autre domaine', { code: 200, vers: 'https://autre.fr/actualites/mesure-1', type: HTML }, 'autre-domaine'],
  ['accueil d’un autre domaine', { code: 200, vers: 'https://autre.fr/', type: HTML }, 'autre-domaine'],
  ['autre sous-domaine', { code: 200, vers: 'https://archives.exemple.fr/actualites/mesure-1', type: HTML }, 'autre-domaine'],
  ['autre page du même site', { code: 200, vers: 'https://www.exemple.fr/actualites/mesure-2', type: HTML }, 'autre-page'],
  ['autre page : la requête compte', { code: 200, vers: `${U}?erreur=1`, type: HTML }, 'autre-page'],
  ['404', { code: 404, vers: U, type: HTML }, 'erreur'],
  ['410', { code: 410, vers: U, type: HTML }, 'erreur'],
  ['418', { code: 418, vers: U, type: HTML }, 'erreur'],
  ['500', { code: 500, vers: U, type: HTML }, 'erreur'],
  ['boucle de redirections', { code: 302, vers: U, erreur: 'boucle' }, 'erreur'],
  ['panne réseau', { erreur: 'ENOTFOUND' }, 'injoignable'],
  ['307 sans destination (cas du RN)', { code: 307, vers: U, type: HTML }, 'redirection-illisible'],
  ['302 sans destination', { code: 302, vers: U }, 'redirection-illisible'],
  ['401', { code: 401, vers: U, type: HTML }, 'non-verifiable'],
  ['402', { code: 402, vers: U, type: HTML }, 'non-verifiable'],
  ['403', { code: 403, vers: U, type: HTML }, 'non-verifiable'],
  ['403 après redirection', { code: 403, vers: 'https://autre.fr/', type: HTML }, 'non-verifiable'],
  ['429', { code: 429, vers: U, type: HTML }, 'non-verifiable'],
]) test(`C1 : ${cas} → ${attendu ?? 'rien à signaler'}`, () => assert.equal(classer({ url: U, ...reponse })?.constat ?? null, attendu));

test('C1 : un .pdf qui rend une page HTML = autre-format ; un vrai PDF ne donne rien', () => {
  const url = 'https://exemple.fr/programme.pdf';
  assert.equal(classer({ url, code: 200, vers: url, type: HTML }).constat, 'autre-format');
  assert.equal(classer({ url, code: 200, vers: url, type: 'application/pdf' }), null);
  assert.equal(classer({ url, code: 200, vers: url, type: '' }), null);
});

test('après une redirection, c’est l’extension de l’adresse finale qui dit si un PDF est devenu une page', () => {
  const ancien = 'https://exemple.fr/programme.pdf';
  for (const url of [U, ancien]) for (const vers of ['https://exemple.fr/docs/programme-2027.PDF', 'https://autre.fr/programme-2027.pdf?v=2']) {
    const normal = vers.includes('autre.fr') ? 'autre-domaine' : 'autre-page';
    assert.deepEqual(classer({ url, code: 200, vers, type: HTML }), { constat: 'autre-format', code: 200, vers });
    for (const type of ['application/pdf', '']) assert.equal(classer({ url, code: 200, vers, type }).constat, normal, `${vers}, type « ${type} »`);
    assert.equal(classer({ url, code: 404, vers, type: HTML }).constat, 'erreur', 'une page d’erreur reste une erreur');
  }
  // Un PDF devenu légitimement une page web : le constat ne change pas
  for (const [vers, attendu] of [['https://exemple.fr/programme', 'autre-page'], ['https://autre.fr/programme', 'autre-domaine'], ['https://exemple.fr/', 'accueil']]) {
    assert.equal(classer({ url: ancien, code: 200, vers, type: HTML }).constat, attendu);
  }
});

test('la destination n’est notée que si elle diffère de l’adresse demandée', () => {
  assert.deepEqual(classer({ url: U, code: 404, vers: U }), { constat: 'erreur', code: 404, vers: null });
  assert.deepEqual(classer({ url: U, code: 200, vers: 'https://exemple.fr/' }), { constat: 'accueil', code: 200, vers: 'https://exemple.fr/' });
  assert.deepEqual(classer({ url: U, erreur: 'délai' }), { constat: 'injoignable', code: null, vers: null });
});

test('memeDocument : encodage, casse du domaine et ancre ignorés, chemin respecté', () => {
  assert.ok(memeDocument('https://x.fr/pr%C3%A9sident%28e%29', 'http://WWW.x.fr/président(e)/#haut'));
  assert.ok(memeDocument('https://x.fr', 'https://x.fr/'));
  assert.ok(!memeDocument('https://x.fr/a', 'https://x.fr/A'));
  assert.ok(!memeDocument('https://x.fr/a?p=1', 'https://x.fr/a?p=2'));
  assert.ok(!memeDocument('https://x.fr/a', null));
  assert.ok(memeDocument('https://x.fr/100%', 'https://x.fr/100%'), 'encodage invalide : pas de plantage');
});

// ── Inventaire (C2) ───────────────────────────────────────────────────────────────────────────

test('C2 : l’inventaire réunit toutes les sources, sans doublon, avec leurs emplois', () => {
  const inv = inventaire({
    candidats: { candidats: [
      { id: 'a', propositions: { travail: [{ titre: 'T', source: 'https://x.fr/1' }] }, positions: { smic: { valeur: 'v', source: 'https://x.fr/1' } }, sources: ['https://x.fr/2'] },
      { id: 'b', statut: 'retiré', sources: ['https://x.fr/3'] },
    ] },
    francevote: { candidats: { a: { sources: { imm1: { url: 'https://x.fr/4' }, imm2: null } } } },
    complements: { candidats: { c: { sources: { eco1: { url: 'https://x.fr/5' } } } } },
    reference: { indicateurs: [{ id: 'smic', source: { url: 'https://x.fr/6' }, autresSources: [{ url: 'https://x.fr/7' }] }] },
  });
  assert.deepEqual([...inv.keys()].sort(), [1, 2, 3, 4, 5, 6, 7].map((n) => `https://x.fr/${n}`));
  assert.equal(inv.get('https://x.fr/1').length, 2);
  assert.deepEqual(inv.get('https://x.fr/4'), ['a/imm1']);
});

test('les sources des anciens prétendants (retrait et ralliement) sont dans l’inventaire', () => {
  const inv = inventaire({ candidats: { candidats: [], retires: [
    { nom: 'Camille Dupont', sources: [{ url: 'https://x.fr/1' }, { url: 'https://x.fr/2' }], ralliement: { a: 'Alix Martin', source: { url: 'https://x.fr/2' } } },
    { nom: 'Dominique Durand', sources: [{ url: 'https://x.fr/3' }], ralliement: null },
  ] } });
  assert.deepEqual([...inv], [['https://x.fr/1', ['retrait/Camille Dupont']], ['https://x.fr/2', ['retrait/Camille Dupont', 'ralliement/Camille Dupont']], ['https://x.fr/3', ['retrait/Dominique Durand']]]);
  for (const retires of [null, 'x', [null], [{ nom: 'X', sources: 'x' }], [{ nom: 'X', sources: [null] }]]) assert.equal(inventaire({ candidats: { candidats: [], retires } }).size, 0, JSON.stringify(retires));
});

test('C2 : fichiers absents ou adresses non http(s) : pas de plantage, rien d’inventé', () => {
  assert.equal(inventaire({}).size, 0);
  assert.equal(inventaire({ candidats: { candidats: [{ id: 'a', sources: ['ftp://x.fr/1', 'javascript:alert(1)', '', null] }] } }).size, 0);
});

test('C2 : chaque source des données réelles est dans l’inventaire', () => {
  const donnees = { candidats: lireJson('data/candidats.json'), francevote: lireJson('data/francevote.json'), complements: lireJson('data/positions-complementaires.json'), reference: lireJson('data/reference.json') };
  const inv = inventaire(donnees);
  // Toute adresse rangée sous une clé « source », « sources » ou « url » d'une source, retrouvée sans passer par inventaire()
  const trouvees = new Set();
  const parcourir = (o, dansSource) => {
    if (typeof o === 'string') { if (dansSource && /^https?:/.test(o)) trouvees.add(o); return; }
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (k !== 'biographie') parcourir(v, dansSource || /^(source|sources|autresSources)$/.test(k));
  };
  parcourir(donnees.candidats.candidats, false);
  parcourir(donnees.candidats.retires, false);
  parcourir(donnees.francevote.candidats, false);
  parcourir(donnees.complements.candidats, false);
  parcourir(donnees.reference.indicateurs, false);
  assert.ok(trouvees.size > 500);
  assert.deepEqual([...trouvees].filter((u) => !inv.has(u)), []);
  assert.equal(inv.size, trouvees.size);
});

// ── Réseau simulé (C3) ────────────────────────────────────────────────────────────────────────

/** Serveur local ; rend { base, recues, fermer }. Chaque requête reçue est notée avec son heure et son User-Agent. */
export async function serveur(repondre) {
  const recues = [];
  const s = createServer((req, res) => {
    recues.push({ t: Date.now(), url: req.url, agent: req.headers['user-agent'], methode: req.method });
    repondre(req, res, recues);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${s.address().port}`, recues, fermer: () => new Promise((r) => { s.closeAllConnections(); s.close(r); }) };
}
const rapide = { pause: 5, delai: 400 };
const constats = (r) => Object.fromEntries(r.map((x) => [new URL(x.url).pathname, x.constat]));

test('C3 : au moins une seconde entre deux requêtes au même site, redirections comprises ; User-Agent exact', async () => {
  const s = await serveur((req, res) => (req.url === '/a' ? res.writeHead(301, { Location: '/b' }).end() : res.writeHead(200).end('ok')));
  try {
    await controler([`${s.base}/a`, `${s.base}/c`]); // réglages réels
    assert.equal(s.recues.length, 3);
    const t = s.recues.map((r) => r.t).sort((x, y) => x - y);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 950, `écart de ${t[i] - t[i - 1]} ms`);
    assert.equal(AGENT, 'programmes-2027/1.0 (+https://github.com/lingelo/programmes-2027)');
    for (const r of s.recues) assert.equal(r.agent, AGENT);
  } finally { await s.fermer(); }
});

test('C3 : deux sites différents ne s’attendent pas', async () => {
  const a = await serveur((q, r) => r.end('ok')), b = await serveur((q, r) => r.end('ok'));
  try {
    const debut = Date.now();
    await controler([`${a.base}/1`, `${b.base}/1`]);
    assert.ok(Date.now() - debut < 900);
  } finally { await a.fermer(); await b.fermer(); }
});

test('C3 : redirections suivies, codes et boucles classés', async () => {
  const autre = await serveur((req, res) => res.end('ailleurs'));
  const s = await serveur((req, res) => {
    const vers = { '/accueil': '/', '/ailleurs': `${autre.base}/`, '/renommee': '/nouvelle', '/boucle': '/boucle', '/slash': '/slash/' }[req.url];
    if (vers) return res.writeHead(302, { Location: vers }).end();
    if (req.url === '/rn') return res.writeHead(307).end('<html>protection</html>');
    if (req.url === '/protocole') return res.writeHead(302, { Location: 'ftp://x.fr/a' }).end();
    const code = { '/perdu': 404, '/interdit': 403 }[req.url] || 200;
    return res.writeHead(code, { 'Content-Type': 'text/html' }).end('page');
  });
  try {
    const r = await controler(['/ok', '/accueil', '/ailleurs', '/renommee', '/boucle', '/slash', '/rn', '/protocole', '/perdu', '/interdit', '/doc.pdf'].map((p) => s.base + p), rapide);
    assert.deepEqual(constats(r), { '/accueil': 'accueil', '/ailleurs': 'autre-domaine', '/renommee': 'autre-page', '/boucle': 'erreur', '/rn': 'redirection-illisible', '/protocole': 'redirection-illisible', '/perdu': 'erreur', '/interdit': 'non-verifiable', '/doc.pdf': 'autre-format' });
    assert.equal(r.find((x) => x.url.endsWith('/renommee')).vers, `${s.base}/nouvelle`);
    assert.equal(s.recues.filter((x) => x.url === '/boucle').length, 6, 'première demande et cinq redirections au plus');
  } finally { await s.fermer(); await autre.fermer(); }
});

test('C3 : second essai sur 5xx, coupure et lenteur ; pas sur 404', async () => {
  const s = await serveur((req, res, recues) => {
    const essai = recues.filter((x) => x.url === req.url).length;
    if (req.url === '/passager') return res.writeHead(essai === 1 ? 503 : 200).end();
    if (req.url === '/coupe-une-fois') return essai === 1 ? req.socket.destroy() : res.end('ok');
    if (req.url === '/toujours-500') return res.writeHead(500).end();
    if (req.url === '/lent') return undefined; // ne répond jamais
    return res.writeHead(404).end();
  });
  try {
    const r = await controler(['/passager', '/coupe-une-fois', '/toujours-500', '/lent', '/absent'].map((p) => s.base + p), rapide);
    assert.deepEqual(constats(r), { '/toujours-500': 'erreur', '/lent': 'injoignable', '/absent': 'erreur' });
    const fois = (u) => s.recues.filter((x) => x.url === u).length;
    assert.deepEqual([fois('/passager'), fois('/toujours-500'), fois('/lent'), fois('/absent')], [2, 2, 2, 1]);
  } finally { await s.fermer(); }
});

test('C3 : seules les adresses http(s) sont demandées ; le corps n’est pas téléchargé', async () => {
  let envoyes = 0;
  const s = await serveur((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf' });
    const envoyer = () => { while (!res.destroyed && envoyes < 200e6) { envoyes += 65536; if (!res.write(Buffer.alloc(65536))) return res.once('drain', envoyer); } return res.end(); };
    envoyer();
  });
  try {
    assert.deepEqual(await controler(['file:///etc/passwd', 'ftp://x.fr/a', `${s.base}/gros.pdf`], rapide), []);
    assert.equal(s.recues.length, 1);
    assert.ok(envoyes < 50e6, `${envoyes} octets envoyés`);
  } finally { await s.fermer(); }
});

// ── Fichier des constats et commande (C4) ─────────────────────────────────────────────────────

const CONSTATS = [
  { url: 'https://x.fr/a', constat: 'autre-page', code: 200, vers: 'https://x.fr/b' },
  { url: 'https://x.fr/c', constat: 'non-verifiable', code: 403, vers: null },
];
const INV = new Map([['https://x.fr/a', ['z/imm1', 'a/imm1']], ['https://x.fr/c', ['a/imm2']]]);

test('C4 : « depuis » suit le constat, et rien ne change si les constats sont les mêmes', () => {
  const un = construireControle({ constats: CONSTATS, inventaire: INV, precedent: null, date: '2026-12-01' });
  assert.deepEqual(un, {
    modifieLe: '2026-12-01',
    aVerifier: [{ url: 'https://x.fr/a', constat: 'autre-page', code: 200, vers: 'https://x.fr/b', depuis: '2026-12-01', citePar: ['a/imm1', 'z/imm1'] }],
    nonVerifiables: [{ url: 'https://x.fr/c', code: 403, depuis: '2026-12-01' }],
  });
  assert.equal(construireControle({ constats: CONSTATS, inventaire: INV, precedent: un, date: '2026-12-08' }), un);
  const trois = construireControle({ constats: [CONSTATS[0], { ...CONSTATS[1], code: 429 }], inventaire: INV, precedent: un, date: '2026-12-15' });
  assert.equal(trois.modifieLe, '2026-12-15');
  assert.equal(trois.aVerifier[0].depuis, '2026-12-01');
  assert.equal(trois.nonVerifiables[0].depuis, '2026-12-15');
});

test('C4 : au-delà d’un quart d’adresses injoignables, le réseau du robot est en cause', () => {
  const panne = (n) => Array.from({ length: n }, () => ({ constat: 'injoignable' }));
  assert.equal(reseauEnCause(panne(25), 100), false);
  assert.equal(reseauEnCause(panne(26), 100), true);
  assert.equal(reseauEnCause([], 0), false);
});

test('aRelire : sans décision, destination changée ou absente, constat plus récent que la relecture', () => {
  const controle = { aVerifier: [
    { url: 'u:sans', constat: 'erreur', code: 404, vers: null, depuis: '2026-12-24' },
    { url: 'u:perdue', constat: 'erreur', code: 404, vers: null, depuis: '2026-12-30' },
    { url: 'u:ok', constat: 'autre-page', code: 200, vers: 'https://x.fr/b/', depuis: '2026-12-30' },
    { url: 'u:change', constat: 'autre-page', code: 200, vers: 'https://x.fr/c', depuis: '2026-12-24' },
    { url: 'u:sansvers', constat: 'accueil', code: 200, vers: 'https://x.fr/', depuis: '2026-12-24' },
    { url: 'u:500vue', constat: 'erreur', code: 500, vers: null, depuis: '2026-12-24' },
    { url: 'u:500neuve', constat: 'erreur', code: 500, vers: null, depuis: '2026-12-25' },
  ] };
  const v = (vers) => ({ decision: 'verifiee', reluLe: '2026-12-24', ...(vers ? { vers } : {}) });
  const relus = { adresses: { 'u:perdue': { decision: 'perdue', reluLe: '2026-12-24' }, 'u:ok': v('https://x.fr/b'), 'u:change': v('https://x.fr/b'), 'u:sansvers': v(), 'u:500vue': v(), 'u:500neuve': v() } };
  assert.deepEqual(aRelire(controle, relus).map((x) => x.url), ['u:sans', 'u:change', 'u:sansvers', 'u:500neuve']);
  for (const casse of [null, {}, { aVerifier: 'x' }, { aVerifier: [null, 3, {}] }]) assert.deepEqual(aRelire(casse, null), []);
});

// Une adresse relue redirige toujours vers la même page : c'est la réponse de cette page qui compte
const DEST = 'https://exemple.fr/nouvelle';
const VERIFIEE = { decision: 'verifiee', reluLe: '2026-12-24', vers: DEST };
const signaler = (constat, depuis = '2027-01-04', decision = VERIFIEE) => aRelire({ aVerifier: [{ url: U, ...constat, depuis }] }, { adresses: { [U]: decision } });

for (const [cas, reponse, quoi] of [
  ['404', { code: 404, vers: DEST, type: HTML }, `erreur (404) vers ${DEST}`],
  ['500', { code: 500, vers: DEST, type: HTML }, `erreur (500) vers ${DEST}`],
  ['boucle de redirections', { code: 302, vers: DEST, erreur: 'boucle' }, `erreur (302) vers ${DEST}`],
  ['redirection illisible', { code: 307, vers: DEST, type: HTML }, `redirection-illisible (307) vers ${DEST}`],
  ['404 sans redirection', { code: 404, vers: U, type: HTML }, 'erreur (404)'],
  ['injoignable', { erreur: 'ENOTFOUND' }, 'injoignable'],
]) test(`aRelire, adresse déjà relue : ${cas} après la relecture → signalé ; le jour même ou avant → déjà vu`, () => {
  const constat = classer({ url: U, ...reponse });
  assert.deepEqual(signaler(constat), [{ url: U, raison: `${quoi}, constaté le 2027-01-04, après la relecture du 2026-12-24` }]);
  for (const depuis of ['2026-12-24', '2026-12-21']) assert.deepEqual(signaler(constat, depuis), [], depuis);
});

test('aRelire, adresse déjà relue : autre format ou constat inconnu → signalé, avec ou sans destination', () => {
  for (const constat of ['autre-format', 'constat-ajouté-plus-tard']) {
    for (const vers of [DEST, null]) assert.equal(signaler({ constat, code: 200, vers }).length, 1, `${constat}, vers ${vers}`);
  }
});

test('aRelire, adresse déjà relue : la même page répond de nouveau après une panne → rien, même si le constat est récent', () => {
  for (const [vers, attendu] of [[DEST, 'autre-page'], ['https://autre.fr/article', 'autre-domaine'], ['https://exemple.fr/', 'accueil']]) {
    const constat = classer({ url: U, code: 200, vers, type: HTML });
    assert.equal(constat.constat, attendu);
    assert.deepEqual(signaler(constat, '2027-01-04', { ...VERIFIEE, vers }), [], attendu);
  }
});

test('aRelire, adresse déjà relue : le PDF relu est remplacé par une page → signalé', () => {
  const vers = 'https://exemple.fr/programme-2027.pdf', decision = { ...VERIFIEE, vers };
  assert.match(signaler(classer({ url: U, code: 200, vers, type: HTML }), '2027-01-04', decision)[0]?.raison ?? '', /^autre-format \(200\) vers .*programme-2027\.pdf, constaté le 2027-01-04/);
  assert.deepEqual(signaler(classer({ url: U, code: 200, vers, type: 'application/pdf' }), '2027-01-04', decision), []);
});

test('chaîne complète : la page relue meurt, elle est signalée ; relue ou rétablie, elle ne l’est plus', async () => {
  let code = 200;
  const s = await serveur((req, res) => (req.url === '/ancienne' ? res.writeHead(301, { Location: '/nouvelle' }).end() : res.writeHead(code, { 'Content-Type': 'text/html' }).end()));
  const url = `${s.base}/ancienne`, vers = `${s.base}/nouvelle`;
  const passage = async (precedent, date) => construireControle({ constats: await controler([url], rapide), inventaire: new Map([[url, ['a/imm1']]]), precedent, date });
  const relus = (reluLe) => ({ adresses: { [url]: { decision: 'verifiee', reluLe, vers } } });
  try {
    const un = await passage(null, '2026-12-21');
    assert.equal(un.aVerifier[0].constat, 'autre-page');
    assert.deepEqual(aRelire(un, relus('2026-12-24')), []);
    code = 404;
    const deux = await passage(un, '2026-12-28');
    assert.deepEqual(aRelire(deux, relus('2026-12-24')), [{ url, raison: `erreur (404) vers ${vers}, constaté le 2026-12-28, après la relecture du 2026-12-24` }]);
    const trois = await passage(deux, '2027-01-04');
    assert.equal(aRelire(trois, relus('2026-12-24')).length, 1, 'toujours signalée la semaine suivante');
    assert.deepEqual(aRelire(trois, relus('2026-12-29')), [], 'relue depuis');
    code = 200;
    const quatre = await passage(trois, '2027-01-11');
    assert.equal(quatre.aVerifier[0].depuis, '2027-01-11');
    assert.deepEqual(aRelire(quatre, relus('2026-12-24')), [], 'rétablie');
  } finally { await s.fermer(); }
});

test('données réelles : toute décision « verifiee » dont la page meurt est signalée ; aucune si la page répond', () => {
  const relus = lireJson('data/liens-relus.json');
  const verifiees = Object.entries(relus.adresses).filter(([, d]) => d.decision === 'verifiee');
  assert.ok(verifiees.length > 0);
  // Constat postérieur à toutes les relectures, quelle que soit la date de la dernière
  const depuis = `${Math.max(...verifiees.map(([, d]) => Number(d.reluLe.slice(0, 4)))) + 1}-01-01`;
  const signalees = (code) => {
    const constats = verifiees.map(([url, d]) => {
      const vers = d.vers ?? url;
      return { url, ...classer({ url, code, vers, type: /\.pdf$/i.test(new URL(vers).pathname) ? 'application/pdf' : HTML }), depuis };
    });
    return aRelire({ aVerifier: constats.filter((c) => c.constat) }, relus).map((x) => x.url);
  };
  for (const code of [404, 500, 307]) assert.deepEqual(signalees(code), verifiees.map(([url]) => url), `code ${code}`);
  assert.deepEqual(signalees(200), []);
});

// ── check-data : décisions relues et pages générées (choix 10) ─────────────────────────────────

const P = 'https://exemple.fr/doc?a=1&b=l\'"x"'; // esc() et le navigateur ne codent pas « & », « ' » et « " » pareil
const V = 'https://exemple.fr/renomme';
const cas = () => ({
  relus: { adresses: {
    [P]: { decision: 'perdue', reluLe: '2026-12-24', constat: 'x', citation: { titre: 'T', editeur: 'E', date: '2026-05' } },
    [V]: { decision: 'verifiee', reluLe: '2026-12-24', constat: 'x', vers: 'https://exemple.fr/nouveau' },
  } },
  controle: { aVerifier: [
    { url: P, constat: 'erreur', code: 404, vers: null, depuis: '2026-12-24' },
    { url: V, constat: 'autre-page', code: 200, vers: 'https://exemple.fr/nouveau', depuis: '2026-12-24' },
  ], nonVerifiables: [] },
  inventaire: new Map([[P, ['a/eco1']], [V, ['b/eco1']]]),
  pages: [{ chemin: 'index.html', html: `<a href="${V}">source</a> <p>${P}</p>` }],
});
const controlerCas = (modifier = () => {}) => { const c = cas(); modifier(c); return controlerRelus(c); };

test('relus : données saines, ni erreur ni avertissement', () => assert.deepEqual(controlerCas(), { erreurs: [], avertissements: [] }));

for (const [nom, modifier, motif] of [
  ['fichier absent ou illisible', (c) => { c.relus = null; }, /liens-relus\.json/],
  ['« adresses » n’est pas un objet', (c) => { c.relus = { adresses: [] }; }, /adresses/],
  ['décision vide', (c) => { c.relus.adresses[V] = null; }, /renomme.*décision/],
  ['décision inconnue', (c) => { c.relus.adresses[V].decision = 'morte'; }, /renomme.*« morte »/],
  ['date absente', (c) => { delete c.relus.adresses[V].reluLe; }, /renomme.*reluLe/],
  ['date impossible', (c) => { c.relus.adresses[V].reluLe = '2026-02-30'; }, /renomme.*reluLe/],
  ['date de citation invalide', (c) => { c.relus.adresses[P].citation.date = 'mai 2026'; }, /doc.*citation\.date/],
  ['perdue sans citation', (c) => { delete c.relus.adresses[P].citation; }, /doc.*citation\.editeur/],
  ['perdue sans éditeur', (c) => { c.relus.adresses[P].citation.editeur = ' '; }, /doc.*citation\.editeur/],
  ['lien resté dans une page, codé par esc()', (c) => { c.pages.push({ chemin: 'candidat/a/index.html', html: '<a href="https://exemple.fr/doc?a=1&amp;b=l&#39;&quot;x&quot;">' }); }, /candidat\/a\/index\.html.*build-site/],
  ['lien resté dans une page, codé par le navigateur', (c) => { c.pages.push({ chemin: 'theme/x/index.html', html: '<a href="https://exemple.fr/doc?a=1&amp;b=l\'&quot;x&quot;">' }); }, /theme\/x\/index\.html.*build-site/],
]) test(`relus, erreur : ${nom}`, () => {
  const { erreurs } = controlerCas(modifier);
  assert.equal(erreurs.length, 1, JSON.stringify(erreurs));
  assert.match(erreurs[0], motif);
});

for (const [nom, modifier, motif] of [
  ['adresse à vérifier sans décision', (c) => { c.controle.aVerifier.push({ url: 'https://z.fr/a', constat: 'erreur', code: 404, vers: null, depuis: '2026-12-24' }); }, /z\.fr\/a.*à relire/],
  ['destination changée', (c) => { c.controle.aVerifier[1].vers = 'https://exemple.fr/'; }, /renomme.*à relire/],
  ['« vers » absent', (c) => { delete c.relus.adresses[V].vers; }, /renomme.*à relire/],
  ['contrôle absent ou illisible', (c) => { c.controle = null; }, /liens-controle\.json/],
  ['contrôle mal formé', (c) => { c.controle = { aVerifier: 'x' }; }, /liens-controle\.json/],
  ['adresse qui n’est plus citée', (c) => { c.inventaire.delete(V); }, /renomme.*plus citée/],
  ['perdue qui répond à nouveau', (c) => { c.controle.aVerifier.shift(); }, /doc.*répond/],
  ['perdue qui n’est plus citée : le robot ne l’a pas demandée, il ne sait pas si elle répond', (c) => { c.controle.aVerifier.shift(); c.inventaire.delete(P); }, /doc.*plus citée/],
  ['titre inconnu', (c) => { c.relus.adresses[P].citation.titre = null; }, /doc.*titre/],
  ['date inconnue', (c) => { c.relus.adresses[P].citation.date = null; }, /doc.*date/],
]) test(`relus, avertissement : ${nom}`, () => {
  const { erreurs, avertissements } = controlerCas(modifier);
  assert.deepEqual(erreurs, []);
  assert.equal(avertissements.length, 1, JSON.stringify(avertissements));
  assert.match(avertissements[0], motif);
});

test('relus : une perdue qui passe en 403 ne « répond » pas à nouveau', () => {
  assert.deepEqual(controlerCas((c) => {
    c.controle.aVerifier.shift();
    c.controle.nonVerifiables.push({ url: P, code: 403, depuis: '2027-01-04' });
  }), { erreurs: [], avertissements: [] });
});

test('relus : aucune erreur, quoi qu’écrive le robot dans liens-controle.json ou France-Vote (C5)', () => {
  for (const controle of [undefined, null, 3, 'x', [], {}, { aVerifier: null }, { aVerifier: [null, 3, {}, { url: 4 }, { url: V }] }, { aVerifier: [{ url: V, vers: 12, depuis: {} }], nonVerifiables: 'x' }]) {
    assert.deepEqual(controlerCas((c) => { c.controle = controle; }).erreurs, [], JSON.stringify(controle));
  }
  assert.deepEqual(controlerCas((c) => { c.inventaire = new Map(); }).erreurs, []);
});

const executer = promisify(execFile);
const RACINE = fileURLToPath(new URL('../', import.meta.url));
const RELUS = join(RACINE, 'data/liens-relus.json');
const commande = (dossier, ...options) => executer(process.execPath, ['scripts/controler-liens.mjs', '--sortie', join(dossier, 'controle.json'), '--adresses', join(dossier, 'adresses.json'), ...options], { cwd: RACINE });

test('C4 : la commande écrit une fois, puis plus rien ; liens-relus.json n’est jamais modifié', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'programmes-liens-'));
  const s = await serveur((req, res) => (req.url === '/x' ? res.writeHead(404).end() : res.end('ok')));
  const relusAvant = await readFile(RELUS, 'utf8').catch(() => null);
  try {
    await writeFile(join(dossier, 'adresses.json'), JSON.stringify([`${s.base}/x`, `${s.base}/y`]));
    await commande(dossier);
    const un = await readFile(join(dossier, 'controle.json'), 'utf8');
    assert.equal(JSON.parse(un).aVerifier.length, 1);
    const { mtimeMs } = await stat(join(dossier, 'controle.json'));
    const { stdout } = await commande(dossier);
    assert.match(stdout, /inchangé/);
    assert.equal(await readFile(join(dossier, 'controle.json'), 'utf8'), un);
    assert.equal((await stat(join(dossier, 'controle.json'))).mtimeMs, mtimeMs, 'fichier réécrit');
    assert.equal(await readFile(RELUS, 'utf8').catch(() => null), relusAvant);
  } finally { await s.fermer(); await rm(dossier, { recursive: true, force: true }); }
});

test('C5 : durée dépassée, rien n’est écrit et la commande se termine sans erreur', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'programmes-liens-'));
  const s = await serveur(() => {}); // accepte la requête, ne répond jamais
  try {
    await writeFile(join(dossier, 'adresses.json'), JSON.stringify([`${s.base}/x`]));
    const debut = Date.now();
    const { stderr } = await commande(dossier, '--limite', '1');
    assert.ok(Date.now() - debut < 8000, 'la limite doit couper avant le délai d’une requête');
    assert.match(stderr, /plus de 1 s : rien n'est écrit/);
    await assert.rejects(readFile(join(dossier, 'controle.json')), { code: 'ENOENT' });
  } finally { await s.fermer(); await rm(dossier, { recursive: true, force: true }); }
});

test('C4 : réseau coupé, rien n’est écrit et la commande se termine sans erreur', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'programmes-liens-'));
  const s = await serveur((q, r) => r.end());
  await s.fermer(); // plus personne n'écoute sur ce port
  try {
    await writeFile(join(dossier, 'adresses.json'), JSON.stringify([`${s.base}/x`]));
    const { stderr } = await commande(dossier);
    assert.match(stderr, /rien n'est écrit/);
    await assert.rejects(readFile(join(dossier, 'controle.json')), { code: 'ENOENT' });
  } finally { await rm(dossier, { recursive: true, force: true }); }
});

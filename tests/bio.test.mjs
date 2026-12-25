// Biographies sans bandeau de maintenance ni note d'homonymie de Wikipédia (SPEC.md, choix 11 à 14).
// Extraits réduits du HTML réel des articles (API REST de fr.wikipedia.org, 24/12/2026) ; aucun accès au réseau.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construireBio, estNoteWikipedia, nettoyerBiographies, paragraphesIntro } from '../scripts/lib-bio.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const executer = promisify(execFile);

const bandeau = (classes, contenu) => `<div class="bandeau-container metadata ${classes}" typeof="mw:Transclusion"><div class="bandeau-cell bandeau-icone"><span class="noviewer"></span></div><div class="bandeau-cell">${contenu}</div></div>`;
const homonymes = (contenu) => bandeau('homonymie hatnote', `\n<p>${contenu}</p>\n`);
const grave = (contenu) => bandeau('bandeau-article bandeau-niveau-grave', contenu);
const article = (intro) => `<!DOCTYPE html><html><head><title>x</title></head><body><section data-mw-section-id="0" id="mwAQ">${intro}</section><section data-mw-section-id="1" id="mwAg"><h2>Biographie</h2><p>Un paragraphe de la première section, qui ne fait pas partie de l'introduction de l'article.</p></section></body></html>`;

const NOTE_EDITION = 'Les contributeurs sont tenus de ne pas participer à une <a href="./WP:GE">guerre d’édition</a> sous peine de <a href="./WP:B">blocage</a>.';
const NOTE_RELECTURE = "L'article doit être relu — et modifié si nécessaire — par des contributeurs indépendants pour apporter un regard critique aux contributions effectuées en violation des <a>conditions d'utilisation de Wikipédia</a>, tant sur la forme (notamment, le ton) que sur le fond.";

const CAS = {
  'Xavier Bertrand': article(`${homonymes('Pour les articles homonymes, voir <a class="mw-disambig">Bertrand</a>.')}${grave(`<p><strong>Cet article peut avoir été modifié (voire créé) en échange d'une rémunération ou d’avantages non déclarés.</strong></p><div class="nomobile"><p>${NOTE_RELECTURE}</p></div>`)}<p><b>Xavier Bertrand</b>, né le <time>21 mars 1965</time> à <a>Châlons-sur-Marne</a> (aujourd’hui Châlons-en-Champagne), est un homme politique français.</p>`),
  'David Lisnard': article(`<p class="mw-empty-elt"></p>${homonymes('Pour les articles homonymes, voir <a>Lisnard</a>.')}${grave(`<p>${NOTE_EDITION}</p>`)}<p><b>David Lisnard</b> (/<span>da.vid lis.naʁ</span>/<sup class="reference"><a>[1]</a></sup>), né le 2 février 1969 à <a>Limoges</a> (Haute-Vienne), est un homme politique français.</p>`),
  'Sylvain Durif': article(`${grave(`<p>${NOTE_EDITION}</p>`)}${homonymes('Pour les articles homonymes, voir <a>Durif (homonymie)</a>.')}<div class="infobox_v3 infobox"><p class="navbar">modifier - modifier le code - modifier Wikidata et bien d'autres choses encore dans l'encadré</p></div><p><b>Sylvain Durif</b>, né le 23 août 1969 à Nantua, est un vidéaste web français, connu notamment sous les appellations de «&nbsp;Christ cosmique&nbsp;».</p>`),
  'Jean-Luc Mélenchon': article(`${homonymes('«<span typeof="mw:DisplaySpace">&nbsp;</span>Mélenchon<span typeof="mw:DisplaySpace">&nbsp;</span>» redirige ici. Pour les autres significations, voir <a>Mélenchon (homonymie)</a> et <a>JLM</a>.')}<p><b>Jean-Luc Mélenchon</b> ([<span>&nbsp;ʒɑ̃ lyk melɑ̃ʃɔ̃</span>]<sup class="reference">[c]</sup><sup> <a>Écouter<span>ⓘ</span></a></sup>), né le 19 août 1951 à <a>Tanger</a>, est un homme politique français.</p>`),
  'Dominique Galouzeau de Villepin': article(`${homonymes('«<span>&nbsp;</span>Villepin<span>&nbsp;</span>» redirige ici. Pour la famille dont cet homme politique est issu, voir <a>Famille Galouzeau de Villepin</a>.')}<p><b>Dominique Galouzeau de Villepin</b> (prononcé&nbsp;: [dɔminik ɡaluzo də vilpɛ̃]), dit Dominique de Villepin, né le 14 novembre 1953 à Rabat, est un homme d'État français.</p>`),
};

for (const [nom, html] of Object.entries(CAS)) {
  test(`C11 : la biographie commence par « ${nom} »`, () => {
    const p = paragraphesIntro(html);
    assert.equal(p.length, 1, `paragraphes trouvés : ${JSON.stringify(p)}`);
    assert.ok(p[0].startsWith(nom), p[0]);
    assert.doesNotMatch(p[0], /Écouter|\[\d+\]|\[c\]| {2}/);
  });
}

test('C11 : article sain, tous ses paragraphes sont gardés, dans l’ordre', () => {
  const p = paragraphesIntro(article(`<p><b>Clara Egger</b>, née le 2 janvier 1988 à Tournon-sur-Rhône, est une politologue française &amp; enseignante.</p><p>Court.</p><p>Engagée en faveur du référendum d'initiative citoyenne , elle cherche à se présenter à l'élection présidentielle.</p>`));
  assert.deepEqual(p, [
    'Clara Egger, née le 2 janvier 1988 à Tournon-sur-Rhône, est une politologue française & enseignante.',
    "Engagée en faveur du référendum d'initiative citoyenne, elle cherche à se présenter à l'élection présidentielle.",
  ]);
});

test('second filet : un bandeau sans sa mise en forme habituelle est reconnu au texte', () => {
  const p = paragraphesIntro(article(`<p>${NOTE_EDITION}</p><p><b>David Lisnard</b>, né le 2 février 1969 à Limoges, est un homme politique français.</p>`));
  assert.equal(p.length, 1);
  assert.match(p[0], /^David Lisnard/);
});

test('estNoteWikipedia reconnaît bandeaux et notes, avec les deux apostrophes', () => {
  for (const t of [
    'Les contributeurs sont tenus de ne pas participer à une guerre d’édition sous peine de blocage.',
    "Les contributeurs sont tenus de ne pas participer à une guerre d'édition sous peine de blocage.",
    NOTE_RELECTURE.replace(/<[^>]+>/g, ''),
    NOTE_RELECTURE.replace(/<[^>]+>/g, '').replaceAll("'", '’'),
    '« Mélenchon » redirige ici. Pour les autres significations, voir Mélenchon (homonymie) et JLM.',
    '« Villepin » redirige ici. Pour la famille dont cet homme politique est issu, voir Famille Galouzeau de Villepin.',
    'Pour les articles homonymes, voir Bertrand.',
    'Ne doit pas être confondu avec François Asselin.',
    'Cet article possède un paronyme, voir Juan Blanco.',
    'Cet article ne cite pas suffisamment ses sources (mai 2026).',
    "Si vous disposez d'ouvrages ou d'articles de référence, merci de compléter l'article en donnant les références utiles à sa vérifiabilité.",
    'La neutralité de cet article est remise en cause (décembre 2026).',
    'Le ton de cet article est trop promotionnel ou publicitaire (juin 2026).',
  ]) assert.equal(estNoteWikipedia(t), true, t);
});

test('estNoteWikipedia garde les vrais paragraphes', () => {
  for (const t of [
    "En 2004, il signe dans Le Monde un article qui déclenche une polémique, puis un second sur la guerre d'Irak.",
    'Ministre des Affaires étrangères, il s’oppose à la guerre en Irak ; ses contributeurs de campagne le soutiennent.',
    "Son site de campagne redirige vers celui du parti, ce qu'un article de presse relève en 2026.",
    "Il défend l'article 49 alinéa 3 et publie une guerre des chiffres sous peine de sanction.",
    "Elle conteste les conditions d'utilisation des réseaux sociaux par les mineurs.",
    'Contributeur régulier de Wikipédia, il est bloqué par la commission des finances en 2019.',
    '« La France humaniste » est le nom du parti qu’il fonde ; il redirige ses soutiens vers ce mouvement.',
    '',
  ]) assert.equal(estNoteWikipedia(t), false, t);
});

// Résumé de secours : utilisé seulement quand l'introduction de l'article manque. Réseau simulé : 404 pour tout ce qui
// n'est pas prévu (toute autre erreur déclencherait de nouveaux essais et de longues pauses).
const VRAI_RESUME = 'David Lisnard, né le 2 février 1969 à Limoges, est un homme politique français.';
for (const [cas, { intro, resume }, attendu] of [
  ['sans introduction, un vrai résumé sert de biographie', { resume: VRAI_RESUME }, [VRAI_RESUME]],
  ['sans introduction, une note d’homonymie n’est pas gardée', { resume: 'Pour les articles homonymes, voir Lisnard.' }, []],
  ['sans introduction, un bandeau de maintenance n’est pas gardé', { resume: 'Les contributeurs sont tenus de ne pas participer à une guerre d’édition sous peine de blocage.' }, []],
  ['avec une introduction, le résumé ne sert pas', { intro: `<p>${VRAI_RESUME}</p>`, resume: 'Un autre résumé, plus court.' }, [VRAI_RESUME]],
]) test(`construireBio : ${cas}`, async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (intro && url.includes('/page/html/')) return new Response(article(intro));
    if (url.includes('/page/summary/')) return Response.json({ extract: resume, content_urls: { desktop: { page: 'https://fr.wikipedia.org/wiki/David_Lisnard' } } });
    return new Response(null, { status: 404 });
  });
  const bio = await construireBio('David Lisnard');
  assert.deepEqual(bio.paragraphes, attendu);
  assert.equal(bio.wikipedia, 'https://fr.wikipedia.org/wiki/David_Lisnard', 'l’article reste cité');
});

test('C12 : le nettoyage couvre toutes les biographies enregistrées, retirés et sans article compris', () => {
  const propre = 'David Lisnard, né le 2 février 1969 à Limoges, est un homme politique français.';
  const note = 'Les contributeurs sont tenus de ne pas participer à une guerre d’édition sous peine de blocage.';
  const candidats = [
    { id: 'a', wiki: 'A', biographie: { paragraphes: [note, propre], majLe: '2026-12-01' } },
    { id: 'b', statut: 'retiré', biographie: { paragraphes: [propre, note] } },
    { id: 'c', biographie: { paragraphes: [propre] } },
    { id: 'd' },
    { id: 'e', biographie: {} },
  ];
  const journal = [];
  assert.equal(nettoyerBiographies(candidats, (m) => journal.push(m)), 2);
  assert.deepEqual(candidats[0].biographie, { paragraphes: [propre], majLe: '2026-12-01' });
  assert.deepEqual(candidats[1].biographie.paragraphes, [propre]);
  assert.deepEqual(candidats[2].biographie.paragraphes, [propre]);
  assert.equal(journal.length, 2, 'chaque paragraphe retiré est écrit dans le log');
  assert.match(journal[0], /\ba\b.*guerre d’édition/);
  assert.equal(nettoyerBiographies(candidats, () => assert.fail('second passage : rien à retirer')), 0);
});

// La vraie commande, dans une copie du projet, avec un réseau qui répond toujours 404 : une biographie déjà salie
// est nettoyée et enregistrée même si Wikipédia ne répond pas, et check-data ne peut donc pas bloquer le robot.
async function copie(modifier) {
  const dossier = await mkdtemp(join(tmpdir(), 'programmes-bio-'));
  for (const d of ['scripts', 'data', 'js', 'css', 'templates', '.claude']) await cp(join(RACINE, d), join(dossier, d), { recursive: true });
  for (const f of ['README.md', 'CLAUDE.md', 'package.json', 'index.html', '404.html']) await cp(join(RACINE, f), join(dossier, f));
  for (const d of ['candidat', 'candidats', 'theme', 'themes', 'comparer', 'signatures', 'statistiques', 'methodo', 'mentions-legales']) await mkdir(join(dossier, d));
  await symlink(join(RACINE, 'node_modules'), join(dossier, 'node_modules'));
  const chemin = join(dossier, 'data/candidats.json');
  const donnees = JSON.parse(await readFile(chemin, 'utf8'));
  await modifier(donnees);
  await writeFile(chemin, JSON.stringify(donnees, null, 2) + '\n');
  return { dossier, lire: async () => JSON.parse(await readFile(chemin, 'utf8')) };
}
const SALE = '« Machin » redirige ici. Pour les autres significations, voir Machin (homonymie).';

test('C12 : check-data échoue sur un bandeau enregistré, en nommant le candidat', async () => {
  const { dossier } = await copie((d) => { d.candidats.find((c) => c.id === 'polony').biographie.paragraphes.unshift(SALE); });
  try {
    await assert.rejects(executer(process.execPath, ['scripts/check-data.mjs'], { cwd: dossier }), (e) => {
      assert.match(e.stderr, /polony.*biographie.*Wikipédia/i);
      assert.doesNotMatch(e.stderr, /lisnard|bertrand/);
      return true;
    });
  } finally { await rm(dossier, { recursive: true, force: true }); }
});

test('C12 : sans réseau, la synchro nettoie et enregistre la biographie déjà salie', async () => {
  const { dossier, lire } = await copie((d) => {
    d.candidats = d.candidats.filter((c) => ['polony', 'cazeneuve'].includes(c.id));
    for (const c of d.candidats) c.biographie.paragraphes.unshift(SALE);
  });
  try {
    await writeFile(join(dossier, 'sans-reseau.mjs'), 'globalThis.fetch = async () => ({ ok: false, status: 404 });\n');
    await executer(process.execPath, ['--import', './sans-reseau.mjs', 'scripts/sync-wikipedia.mjs'], { cwd: dossier });
    const { candidats } = await lire();
    assert.equal(candidats.length, 2);
    for (const c of candidats) {
      assert.ok(c.biographie.paragraphes.length > 0);
      assert.ok(!c.biographie.paragraphes.some(estNoteWikipedia), `${c.id} : bandeau encore enregistré`);
    }
  } finally { await rm(dossier, { recursive: true, force: true }); }
});

// Date de chaque programme (SPEC.md) : la règle, les données et leur contrôle, l'affichage.
// Les jours sont fixés dans chaque test : aucune date réelle du site n'est attendue ici, elles changent chaque lundi.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { valeursCalculees } from '../scripts/lib-calculs.mjs';
import { controlerDates, dateHistorique, dater, empreinte, jourParis } from '../scripts/lib-dates.mjs';

const mesure = (titre, detail = 'Un détail assez long pour être lu.', source = 'https://exemple.fr/article') => ({ titre, detail, source });

/** Candidat fictif : deux thèmes, trois mesures, deux positions. */
const candidat = () => ({
  id: 'dupont', prenom: 'Camille', nom: 'Dupont', programme: 'partiel', site: null,
  bio: 'Une biographie.', phares: ['SMIC à 2 000 €'],
  positions: {
    smic: { valeur: '2 000 €', source: 'https://exemple.fr/smic' },
    retraite: { valeur: '62 ans', source: 'https://exemple.fr/retraite' },
  },
  propositions: {
    travail: [mesure('SMIC à 2 000 €'), mesure('Retraite à 62 ans')],
    europe: [mesure('Réforme de l\'Union')],
  },
});
const sansContenu = () => ({ id: 'vide', programme: 'non publié', positions: {}, propositions: {} });
const modifie = (fn) => { const c = candidat(); fn(c); return c; };

// ---------- Ce qui compte comme un changement ----------

test('l\'empreinte est courte, hexadécimale et stable', () => {
  assert.match(empreinte(candidat()), /^[0-9a-f]{12}$/);
  assert.equal(empreinte(candidat()), empreinte(candidat()));
});

const CHANGEMENTS = {
  'titre modifié': (c) => { c.propositions.travail[0].titre = 'SMIC à 2 100 €'; },
  'détail modifié': (c) => { c.propositions.travail[0].detail = 'Un autre détail.'; },
  'source d\'une mesure remplacée': (c) => { c.propositions.travail[0].source = 'https://exemple.fr/autre'; },
  'mesure passée à un autre thème': (c) => { c.propositions.europe.push(c.propositions.travail.pop()); },
  'mesure ajoutée': (c) => { c.propositions.travail.push(mesure('Semaine de 32 heures')); },
  'mesure retirée': (c) => { c.propositions.travail.pop(); },
  'mesure en double': (c) => { c.propositions.travail.push(c.propositions.travail[0]); },
  'mot déplacé du titre au détail': (c) => { c.propositions.europe[0] = mesure('Réforme de', 'l\'Union Un détail assez long pour être lu.'); },
  'valeur d\'une position modifiée': (c) => { c.positions.smic.valeur = '2 100 €'; },
  'source d\'une position remplacée': (c) => { c.positions.smic.source = 'https://exemple.fr/autre'; },
  'position ajoutée': (c) => { c.positions.europe = { valeur: 'Rester', source: 'https://exemple.fr/europe' }; },
  'position retirée': (c) => { delete c.positions.smic; },
};
for (const [cas, fn] of Object.entries(CHANGEMENTS)) {
  test(`change l'empreinte : ${cas}`, () => assert.notEqual(empreinte(modifie(fn)), empreinte(candidat())));
}

const SANS_EFFET = {
  'ordre des mesures': (c) => { c.propositions.travail.reverse(); },
  'ordre des thèmes et des positions': (c) => {
    c.propositions = Object.fromEntries(Object.entries(c.propositions).reverse());
    c.positions = Object.fromEntries(Object.entries(c.positions).reverse());
  },
  'ordre des clés d\'une mesure': (c) => { const { titre, detail, source } = c.propositions.travail[0]; c.propositions.travail[0] = { source, detail, titre }; },
  'espace insécable': (c) => { c.propositions.travail[0].titre = 'SMIC à 2\u202f000\u00a0€ '; },
  'forme de l\'apostrophe': (c) => { c.propositions.europe[0].titre = 'Réforme de l’Union'; },
  'accents décomposés': (c) => { c.propositions.europe[0].titre = c.propositions.europe[0].titre.normalize('NFD'); },
  'thème sans mesure': (c) => { c.propositions.sante = []; },
  biographie: (c) => { c.bio = 'Autre.'; c.biographie = { paragraphes: ['Autre.'] }; },
  'phares, étiquette, slogan, photo, statut, liste de sources': (c) => Object.assign(c, { phares: ['Retraite à 62 ans'], programme: 'complet', slogan: 'Autre', photo: 'img/x.jpg', statut: 'retiré', sources: ['https://exemple.fr/x'] }),
  'date et empreinte elles-mêmes': (c) => Object.assign(c, { programmeModifieLe: '2026-12-01', programmeEmpreinte: 'x' }),
};
for (const [cas, fn] of Object.entries(SANS_EFFET)) {
  test(`ne change pas l'empreinte : ${cas}`, () => assert.equal(empreinte(modifie(fn)), empreinte(candidat())));
}

test('la forme des guillemets ne change pas l\'empreinte', () => {
  const avec = (titre) => empreinte(modifie((c) => { c.propositions.europe[0].titre = titre; }));
  assert.equal(avec('Un « oui » net'), avec('Un "oui" net'));
  assert.equal(avec('Un “oui” net'), avec('Un « oui » net'));
});

test('des données mal formées ont une empreinte, sans erreur : c\'est check-data qui les signale', () => {
  for (const c of [{}, { propositions: null, positions: null }, { propositions: { travail: null }, positions: { smic: '2 000 €' } }, { propositions: { travail: [null, { titre: 12 }] } }]) {
    assert.match(empreinte(c), /^[0-9a-f]{12}$/);
  }
  assert.notEqual(empreinte({ positions: { smic: '2 000 €' } }), empreinte({}), 'ancienne forme (texte seul) : le contenu compte');
});

// ---------- Le jour, à Paris ----------

test('le jour est celui de Paris, été comme hiver', () => {
  assert.equal(jourParis(new Date('2026-12-23T23:30:00Z')), '2026-12-24', '0 h 30 à Paris, heure d\'hiver');
  assert.equal(jourParis(new Date('2026-12-23T22:30:00Z')), '2026-12-23', '23 h 30 à Paris, heure d\'hiver');
  assert.equal(jourParis(new Date('2026-07-13T22:30:00Z')), '2026-07-14', '0 h 30 à Paris, heure d\'été');
  assert.equal(jourParis(new Date('2026-07-13T21:30:00Z')), '2026-07-13', '23 h 30 à Paris, heure d\'été');
});

// ---------- Dater ----------

test('dater : seul le candidat modifié reçoit la date du jour', () => {
  const [a, b] = [candidat(), { ...candidat(), id: 'durand' }];
  dater([a, b], '2026-12-01');
  b.propositions.travail.pop();
  assert.deepEqual(dater([a, b], '2026-12-08'), ['durand']);
  assert.equal(a.programmeModifieLe, '2026-12-01');
  assert.equal(b.programmeModifieLe, '2026-12-08');
  assert.equal(b.programmeEmpreinte, empreinte(b));
  assert.deepEqual(dater([a, b], '2026-12-15'), [], 'second passage : rien à dater');
  assert.equal(b.programmeModifieLe, '2026-12-08');
});

test('dater : retirer la dernière mesure est une modification', () => {
  const c = candidat();
  dater([c], '2026-12-01');
  c.positions = {}; c.propositions = {};
  dater([c], '2026-12-08');
  assert.equal(c.programmeModifieLe, '2026-12-08');
});

test('dater : un nouveau candidat sans mesure ni position n\'a pas de date', () => {
  const c = sansContenu();
  dater([c], '2026-12-08');
  assert.equal(c.programmeModifieLe, null);
  assert.equal(c.programmeEmpreinte, empreinte(c));
  c.propositions.travail = [mesure('Première mesure')];
  dater([c], '2026-12-15');
  assert.equal(c.programmeModifieLe, '2026-12-15');
});

test('dater : les deux champs suivent « programme », les autres clés gardent leur ordre', () => {
  const c = candidat();
  const avant = Object.keys(c);
  dater([c], '2026-12-08');
  const cles = Object.keys(c);
  assert.deepEqual(cles.slice(cles.indexOf('programme'), cles.indexOf('programme') + 3), ['programme', 'programmeModifieLe', 'programmeEmpreinte']);
  assert.deepEqual(cles.filter((k) => !/^programme./.test(k)), avant);
});

// ---------- Dates tirées de l'historique ----------

const versions = (...candidats) => candidats.map((c, i) => ({ jour: `2026-11-${String(i + 10)}`, commit: `c${i}`, candidat: c }));

test('historique : le dernier changement est retenu, la biographie et la mise en forme non', () => {
  const v1 = candidat();
  const v2 = modifie(CHANGEMENTS['titre modifié']);
  const v3 = { ...structuredClone(v2), bio: 'Nouvelle biographie.' };
  assert.deepEqual(dateHistorique(versions(v1, v2, v3)), { jour: '2026-11-11', commit: 'c1' });
});

test('historique : un retour à l\'ancien contenu est aussi un changement', () => {
  assert.deepEqual(dateHistorique(versions(candidat(), modifie(CHANGEMENTS['titre modifié']), candidat())), { jour: '2026-11-12', commit: 'c2' });
});

test('historique : présent dès la première version et jamais modifié, on ne sait pas', () => {
  assert.equal(dateHistorique(versions(candidat(), candidat())), null);
});

test('historique : toujours vide, pas de date', () => {
  assert.equal(dateHistorique(versions(sansContenu(), sansContenu())), null);
  assert.equal(dateHistorique(versions(null, sansContenu())), null, 'ajouté plus tard sans contenu');
  assert.equal(dateHistorique([]), null);
});

test('historique : ajouté plus tard avec du contenu, daté de son ajout', () => {
  assert.deepEqual(dateHistorique(versions(null, candidat(), candidat())), { jour: '2026-11-11', commit: 'c1' });
});

// ---------- Contrôle ----------

const JOUR = '2026-12-24';
const datee = (date = '2026-12-01') => { const c = candidat(); dater([c], JOUR); c.programmeModifieLe = date; return c; };
const controle = (c, options) => controlerDates([c], JOUR, options);

test('contrôle : date passée ou du jour, empreinte juste, rien à signaler', () => {
  assert.deepEqual(controle(datee()), { erreurs: [], avertissements: [] });
  assert.deepEqual(controle(datee(JOUR)), { erreurs: [], avertissements: [] });
});

test('contrôle : une mesure modifiée sans date est une erreur qui nomme le candidat et la commande', () => {
  const c = datee();
  c.propositions.travail.pop();
  assert.deepEqual(controle(c).erreurs, ['dupont : mesures ou positions modifiées sans nouvelle date (lancer node scripts/dater-programmes.mjs)']);
});

test('contrôle : champs absents, la commande citée est celle qui répare', () => {
  const nouveau = controle(candidat()).erreurs;
  assert.equal(nouveau.length, 1);
  assert.match(nouveau[0], /^dupont : .*\(lancer node scripts\/dater-programmes\.mjs\)$/);

  const sansDate = datee(); delete sansDate.programmeModifieLe;
  assert.match(controle(sansDate).erreurs.join(), /^dupont : .*programmeModifieLe.*\(lancer node scripts\/dater-programmes\.mjs --depuis-git\)$/);
  assert.deepEqual(dater([sansDate], JOUR), [], 'sans l\'option, la commande ne sait pas quand le contenu a changé');

  const sansEmpreinte = datee(); delete sansEmpreinte.programmeEmpreinte;
  assert.match(controle(sansEmpreinte).erreurs.join(), /^dupont : .*programmeEmpreinte.*\(lancer node scripts\/dater-programmes\.mjs\)$/);
});

test('contrôle : une date dans le futur est refusée', () => {
  const { erreurs } = controle(datee('2026-12-25'));
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0], /^dupont : .*2026-12-25.*futur/);
});

test('contrôle : une date illisible ou inexistante est refusée', () => {
  for (const date of ['2026-02-30', '24/12/2026', '2026-12', '2026-12-01T10:00:00Z', '', 20261201]) {
    const { erreurs } = controle(datee(date));
    assert.equal(erreurs.length, 1, String(date));
    assert.match(erreurs[0], /^dupont : .*AAAA-MM-JJ/, String(date));
  }
});

test('contrôle : une date inconnue est admise, avec un avertissement s\'il y a du contenu', () => {
  const c = datee(null);
  assert.deepEqual(controle(c).erreurs, []);
  assert.match(controle(c).avertissements.join(), /^dupont : /);
  const vide = sansContenu(); dater([vide], JOUR);
  assert.deepEqual(controle(vide), { erreurs: [], avertissements: [] });
});

test('contrôle pendant une édition : seule l\'empreinte périmée devient un avertissement', () => {
  const c = datee('2026-12-25');
  c.propositions.travail.pop();
  const r = controle(c, { editionEnCours: true });
  assert.match(r.avertissements.join(), /sans nouvelle date/);
  assert.equal(r.erreurs.length, 1);
  assert.match(r.erreurs[0], /futur/);
  assert.equal(controle(candidat(), { editionEnCours: true }).erreurs.length, 1, 'champs absents : toujours une erreur');
});

// ---------- Ce que le lecteur voit : js/app.js exécuté avec des dates fictives ----------

const lireTexte = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const texteDe = (el) => el.textContent.replace(/\s+/g, ' ').trim();

test('fiches : même phrase pour tous sous le titre du programme, à la date près ; rien sans date sûre', async () => {
  const donnees = JSON.parse(await lireTexte('data/candidats.json'));
  const publies = donnees.candidats.filter((c) => c.statut !== 'retiré');
  const attendues = new Map(publies.map((c) => [c.id, ['2026-12-08', '8 décembre 2026']]));
  const cas = [['2026-12-01', '1er décembre 2026'], ['2026-11-21', '21 novembre 2026'], [null, null], [undefined, null], ['', null], ['2026-02-30', null], ['2026-12', null], ['24/12/2026', null]];
  cas.forEach((paire, i) => attendues.set(publies[i].id, paire));
  for (const c of publies) c.programmeModifieLe = attendues.get(c.id)[0];

  const fiches = await valeursCalculees({
    donnees: { 'data/candidats.json': donnees },
    extraction: 'JSON.stringify(state.data.candidats.map((c) => (vueCandidat(c.id), [c.id, app.innerHTML])))',
  });
  assert.equal(fiches.length, publies.length);
  for (const [id, html] of fiches) {
    const doc = new JSDOM(html).window.document;
    const [iso, enClair] = attendues.get(id);
    const titre = [...doc.querySelectorAll('h2')].find((h) => /^Le programme 2027 /.test(texteDe(h)));
    assert.ok(titre, `${id} : titre du programme introuvable`);
    if (!enClair) {
      assert.doesNotMatch(html, /Dernière modification|date-programme|Invalid|undefined/, `${id} : ${iso}`);
      continue;
    }
    const ligne = titre.nextElementSibling;
    assert.equal(texteDe(ligne), `Dernière modification de ce programme sur notre site : ${enClair}. Ce n'est pas la date des annonces de campagne. Que veut dire cette date ?`, id);
    assert.equal(ligne.querySelector('time').getAttribute('datetime'), iso, id);
    assert.equal(ligne.querySelector('a').getAttribute('href'), '/programmes-2027/methodo/#date-programme', id);
    assert.doesNotMatch(texteDe(ligne), /à jour|vérifi|récent/i, id);
    assert.equal(doc.querySelectorAll('.programme-date').length, 1, id);
  }
});

test('Méthodo : trois dates distinguées, périmètre et limites de la date du programme', async () => {
  const html = await valeursCalculees({ extraction: '(vueMethodo(), JSON.stringify(app.innerHTML))' });
  const doc = new JSDOM(html).window.document;
  const titre = doc.getElementById('date-programme');
  assert.ok(titre, 'ancre « date-programme » absente');
  assert.ok(titre.closest('section').querySelector('#fiche, [id="fiche"]') || titre.closest('#fiche'), 'la rubrique est dans « Comment lire une fiche »');
  let rubrique = '';
  for (let el = titre.nextElementSibling; el && el.tagName !== 'H3'; el = el.nextElementSibling) rubrique += ` ${texteDe(el)}`;
  assert.match(rubrique, /pas .*date d'une annonce du candidat/);
  assert.match(rubrique, /En un coup d'œil/);
  assert.match(rubrique, /grille des \d+ propositions/);
  assert.match(rubrique, /n'affiche (aucune|pas de) date/);
  assert.match(rubrique, /pas que le candidat n'a rien annoncé/);
  assert.match(rubrique, /Dernière recherche de nouvelles annonces/);
  assert.match(rubrique, /robot/);
  assert.match(rubrique, /plus récente que la dernière recherche/);

  const page = texteDe(doc.body);
  assert.match(page, /Dernière recherche de nouvelles annonces : \d/);
  assert.doesNotMatch(page, /Programmes vérifiés le/);
  assert.equal(doc.querySelectorAll('a[href="#date-programme"]').length >= 2, true, 'renvois depuis « Limites et choix » et « Les mises à jour »');
  assert.match(await lireTexte('scripts/build-site.mjs'), /ANCRES_METHODO = \[[^\]]*'date-programme'/, 'ancre stable, contrôlée à la génération');
});

// ---------- De bout en bout : les vrais scripts, dans une copie temporaire du projet ----------

const RACINE = fileURLToPath(new URL('../', import.meta.url));
// Sans les variables GIT_* : lancés depuis un hook git, ces tests écriraient sinon dans le vrai dépôt.
const ENV = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_GLOBAL: '/dev/null' };

const lancer = (dossier, commande, args, { env = {}, entree = '' } = {}) => new Promise((fin) => {
  const p = execFile(commande, args, { cwd: dossier, env: { ...ENV, ...env }, maxBuffer: 1e8 }, (e, stdout, stderr) => fin({ code: e ? e.code : 0, stdout, stderr }));
  // Une commande rapide (git) peut finir avant qu'on ferme son entrée : seul son code de sortie, contrôlé, compte
  p.stdin.on('error', (e) => { if (e.code !== 'EPIPE') throw e; });
  p.stdin.end(entree);
});
const node = (dossier, script, args = [], options = {}) => lancer(dossier, process.execPath, [join('scripts', script), ...args], options);

async function dossierTemporaire(t) {
  const dossier = await mkdtemp(join(tmpdir(), 'dates-'));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  return dossier;
}

/** scripts/ et data/ copiés (Node suit les liens : un script lié écrirait dans le vrai dépôt), le reste relié. */
async function copieProjet(t) {
  const dossier = await dossierTemporaire(t);
  for (const nom of await readdir(RACINE)) {
    if (nom === '.git') continue;
    if (['scripts', 'data'].includes(nom)) await cp(join(RACINE, nom), join(dossier, nom), { recursive: true });
    else await symlink(join(RACINE, nom), join(dossier, nom));
  }
  return dossier;
}

const cheminDonnees = (dossier) => join(dossier, 'data/candidats.json');
const lireDonnees = async (dossier) => JSON.parse(await readFile(cheminDonnees(dossier), 'utf8'));
const ecrireDonnees = (dossier, donnees) => writeFile(cheminDonnees(dossier), JSON.stringify(donnees, null, 2) + '\n');
const avecMesures = (donnees) => donnees.candidats.filter((c) => c.statut !== 'retiré' && Object.keys(c.positions).length && Object.values(c.propositions).flat().length > 3);
const premiere = (c) => Object.values(c.propositions)[0];
const lignes = (texte) => texte.trim().split('\n').sort();

describe('de bout en bout', { concurrency: 4 }, () => {
  test('mesures modifiées, ajoutées, retirées, position ou source changée : check-data échoue jusqu\'à la commande', async (t) => {
    const dossier = await copieProjet(t);
    const donnees = await lireDonnees(dossier);
    const cibles = avecMesures(donnees).slice(0, 5);
    const [a, b, c, d, e] = cibles;
    premiere(a)[0].detail += ' Une phrase de plus.';
    premiere(b).push({ titre: 'Une mesure nouvelle', detail: 'Une mesure ajoutée pour ce test, assez longue.', source: 'https://exemple.fr/article-2026' });
    premiere(c).pop();
    Object.values(d.positions)[0].valeur = 'Autre valeur';
    premiere(e)[0].source = 'https://exemple.fr/autre-article-2026';
    const retire = donnees.candidats.find((x) => x.statut === 'retiré' && Object.values(x.propositions).flat().length);
    premiere(retire).pop();
    const modifies = [...cibles, retire].map((x) => x.id);
    await ecrireDonnees(dossier, donnees);

    const avant = await node(dossier, 'check-data.mjs');
    assert.equal(avant.code, 1);
    assert.deepEqual(lignes(avant.stderr), modifies.map((id) => `${id} : mesures ou positions modifiées sans nouvelle date (lancer node scripts/dater-programmes.mjs)`).sort());

    const jour = jourParis();
    const commande = await node(dossier, 'dater-programmes.mjs');
    assert.equal(commande.code, 0, commande.stderr);
    for (const id of modifies) assert.match(commande.stdout, new RegExp(`\\b${id}\\b`));
    const apres = await lireDonnees(dossier);
    for (const x of apres.candidats) {
      const attendu = modifies.includes(x.id) ? jour : donnees.candidats.find((y) => y.id === x.id).programmeModifieLe;
      assert.equal(x.programmeModifieLe, attendu, x.id);
    }
    assert.equal((await node(dossier, 'check-data.mjs')).code, 0);

    // Second passage : rien n'est réécrit, pas même à l'identique
    const { mtimeMs } = await stat(cheminDonnees(dossier));
    const second = await node(dossier, 'dater-programmes.mjs');
    assert.equal(second.code, 0);
    assert.match(second.stdout, /[Aa]ucun/);
    assert.equal((await stat(cheminDonnees(dossier))).mtimeMs, mtimeMs);
  });

  test('ordre, espaces, apostrophes, biographie et phares : aucune date demandée', async (t) => {
    const dossier = await copieProjet(t);
    const donnees = await lireDonnees(dossier);
    const c = avecMesures(donnees)[0];
    premiere(c).reverse();
    for (const m of premiere(c)) m.detail = m.detail.replaceAll('\'', '’').replaceAll(' ', '\u00a0');
    c.bio += ' Une phrase de plus.';
    c.phares.reverse();
    await ecrireDonnees(dossier, donnees);
    const r = await node(dossier, 'check-data.mjs');
    assert.equal(r.code, 0, r.stderr);
    assert.match((await node(dossier, 'dater-programmes.mjs')).stdout, /[Aa]ucun/);
  });

  test('check-data refuse une date future, accepte celle du jour à Paris', async (t) => {
    const dossier = await copieProjet(t);
    const donnees = await lireDonnees(dossier);
    const [a, b] = avecMesures(donnees);
    a.programmeModifieLe = jourParis();
    b.programmeModifieLe = jourParis(new Date(Date.now() + 2 * 86400000));
    await ecrireDonnees(dossier, donnees);
    const r = await node(dossier, 'check-data.mjs');
    assert.equal(r.code, 1);
    assert.equal(lignes(r.stderr).length, 1);
    assert.match(r.stderr, new RegExp(`^${b.id} : .*futur`));
  });

  test('hooks : une date en attente ne bloque pas l\'édition, elle bloque le commit', async (t) => {
    const dossier = await copieProjet(t);
    const hook = (mode, tool_input) => node(dossier, 'hook-check-data.mjs', [mode], { entree: JSON.stringify({ tool_input }) });
    const edition = () => hook('post', { file_path: cheminDonnees(dossier) });
    const donnees = await lireDonnees(dossier);
    const [a, b] = avecMesures(donnees);
    premiere(a).pop();
    await ecrireDonnees(dossier, donnees);

    const post = await edition();
    assert.deepEqual([post.code, post.stdout], [0, '']);
    const pre = await hook('pre', { command: 'git commit -m "Mesures"' });
    assert.equal(pre.code, 2);
    assert.match(pre.stderr, new RegExp(`${a.id} : .*lancer node scripts/dater-programmes.mjs`));

    // Les autres erreurs restent signalées dès l'édition
    premiere(b)[0].source = 'https://exemple.fr/';
    b.programmeModifieLe = jourParis(new Date(Date.now() + 2 * 86400000));
    await ecrireDonnees(dossier, donnees);
    const { decision, reason } = JSON.parse((await edition()).stdout);
    assert.equal(decision, 'block');
    assert.match(reason, new RegExp(`${b.id}.*source invalide`));
    assert.match(reason, new RegExp(`${b.id} : .*futur`));
    assert.doesNotMatch(reason, /sans nouvelle date/);
  });

  test('refresh-programmes : seul le candidat dont le contenu a changé est daté', async (t) => {
    const dossier = await copieProjet(t);
    // Faux SDK, sans réseau : rend la réponse prévue pour le candidat nommé dans la consigne, sinon échoue.
    // node_modules et @anthropic-ai deviennent de vrais dossiers : le vrai SDK n'est pas touché.
    const modules = join(dossier, 'node_modules');
    const sdk = join(modules, '@anthropic-ai/sdk');
    await rm(modules);
    await mkdir(sdk, { recursive: true });
    for (const nom of await readdir(join(RACINE, 'node_modules'))) if (nom !== '@anthropic-ai') await symlink(join(RACINE, 'node_modules', nom), join(modules, nom));
    await writeFile(join(sdk, 'package.json'), '{"name":"@anthropic-ai/sdk","type":"module","exports":"./index.js"}');
    await writeFile(join(sdk, 'index.js'), `
      import { readFileSync } from 'node:fs';
      const reponses = JSON.parse(readFileSync(new URL('./reponses.json', import.meta.url), 'utf8'));
      const finalMessage = async (consigne) => {
        const nom = Object.keys(reponses).find((n) => consigne.includes('Candidat : ' + n + ' ('));
        if (!nom) throw new Error('panne simulée');
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: '\`\`\`json\\n' + JSON.stringify(reponses[nom]) + '\\n\`\`\`' }] };
      };
      export default class { beta = { messages: { stream: ({ messages }) => ({ finalMessage: () => finalMessage(messages[0].content) }) } }; }`);

    const donnees = await lireDonnees(dossier);
    // Le schéma de réponse accepte 8 mesures par thème au plus
    const [modifie_, identique, remisEnForme, enPanne] = avecMesures(donnees).filter((c) => Object.values(c.propositions).every((l) => l.length <= 8));
    const reponse = (c) => structuredClone({ changements: 'aucun', slogan: c.slogan, statut: c.statut, programme: c.programme, phares: c.phares, positions: c.positions, propositions: c.propositions, sources: c.sources.slice(0, 10) });
    const [r1, r2, r3] = [modifie_, identique, remisEnForme].map(reponse);
    premiere(r1).pop();
    r2.slogan = 'Un autre slogan';
    premiere(r3).reverse();
    for (const m of premiere(r3)) m.detail = m.detail.replaceAll(' ', '\u00a0').replaceAll('\'', '’');
    const nom = (c) => `${c.prenom} ${c.nom}`;
    await writeFile(join(sdk, 'reponses.json'), JSON.stringify({ [nom(modifie_)]: r1, [nom(identique)]: r2, [nom(remisEnForme)]: r3 }));

    const jour = jourParis();
    const r = await node(dossier, 'refresh-programmes.mjs', [[modifie_, identique, remisEnForme, enPanne].map((c) => c.id).join(',')]);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.match(/ok$/gm)?.length, 3, r.stdout);
    assert.match(r.stdout, /panne simulée/);

    const apres = await lireDonnees(dossier);
    const lu = (c) => apres.candidats.find((x) => x.id === c.id);
    assert.equal(lu(modifie_).programmeModifieLe, jour);
    assert.equal(lu(modifie_).programmeEmpreinte, empreinte(lu(modifie_)));
    assert.equal(lu(identique).slogan, 'Un autre slogan', 'la réponse a bien été appliquée');
    assert.equal(lu(identique).programmeModifieLe, identique.programmeModifieLe);
    assert.equal(lu(remisEnForme).programmeModifieLe, remisEnForme.programmeModifieLe);
    assert.deepEqual(lu(enPanne), enPanne);
    assert.equal(apres.meta.contenuMisAJour, jour);

    const controleDonnees = await node(dossier, 'check-data.mjs');
    assert.equal(controleDonnees.code, 0, controleDonnees.stderr);
  });

  test('une option inconnue est refusée, sans écriture', async (t) => {
    const dossier = await copieProjet(t);
    const donnees = await lireDonnees(dossier);
    premiere(avecMesures(donnees)[0]).pop();
    await ecrireDonnees(dossier, donnees);
    const avant = await readFile(cheminDonnees(dossier), 'utf8');
    const r = await node(dossier, 'dater-programmes.mjs', ['--depuis-gti']);
    assert.notEqual(r.code, 0);
    assert.match(r.stderr, /--depuis-git/);
    assert.equal(await readFile(cheminDonnees(dossier), 'utf8'), avant);
  });

  // Petit dépôt git : une version de data/candidats.json par commit
  const git = async (dossier, args, env) => {
    const r = await lancer(dossier, 'git', ['-c', 'user.name=Test', '-c', 'user.email=test@exemple.fr', '-c', 'commit.gpgsign=false', ...args], { env });
    assert.equal(r.code, 0, `git ${args.join(' ')} : ${r.stderr}`);
    return r.stdout.trim();
  };
  const outils = (dossier) => cp(join(RACINE, 'scripts'), join(dossier, 'scripts'), { recursive: true });
  async function depot(t, commits) {
    const dossier = await dossierTemporaire(t);
    await outils(dossier);
    await mkdir(join(dossier, 'data'));
    await git(dossier, ['init', '-q', '-b', 'main']);
    for (const [date, candidats] of commits) {
      await ecrireDonnees(dossier, { candidats });
      await git(dossier, ['add', 'data']);
      await git(dossier, ['commit', '-q', '-m', 'Version'], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
    }
    return dossier;
  }
  const ancien = () => ({ ...candidat(), id: 'ancien' });
  const historique = () => [
    ['2026-11-02T10:00:00Z', [candidat(), ancien(), sansContenu()]],
    ['2026-11-09T23:30:00Z', [modifie((c) => c.propositions.travail.pop()), ancien(), sansContenu()]],
    ['2026-11-16T10:00:00Z', [modifie((c) => { c.propositions.travail.pop(); c.bio = 'Autre.'; }), ancien(), sansContenu()]],
  ];

  test('--depuis-git : dernier changement, au jour de Paris ; null quand l\'historique ne tranche pas', async (t) => {
    const dossier = await depot(t, historique());
    const commit = await git(dossier, ['rev-parse', '--short=9', 'HEAD~1']);
    const r = await node(dossier, 'dater-programmes.mjs', ['--depuis-git']);
    assert.equal(r.code, 0, r.stderr);
    const { candidats } = await lireDonnees(dossier);
    assert.deepEqual(candidats.map((c) => [c.id, c.programmeModifieLe, c.programmeEmpreinte === empreinte(c)]), [['dupont', '2026-11-10', true], ['ancien', null, true], ['vide', null, true]]);
    assert.match(r.stdout, new RegExp(`dupont.*2026-11-10.*${commit}`));
    assert.match(r.stdout, /ancien/);

    // Relancée : elle vérifie, sans rien réécrire, même une date posée depuis par la commande simple
    candidats[0].programmeModifieLe = '2026-11-05';
    await ecrireDonnees(dossier, { candidats });
    const avant = await readFile(cheminDonnees(dossier), 'utf8');
    const second = await node(dossier, 'dater-programmes.mjs', ['--depuis-git']);
    assert.equal(second.code, 0, second.stderr);
    assert.match(second.stdout, /dupont.*2026-11-10.*2026-11-05/);
    assert.equal(await readFile(cheminDonnees(dossier), 'utf8'), avant);
  });

  test('--depuis-git refuse un clone superficiel', async (t) => {
    const origine = await depot(t, historique());
    const dossier = join(await dossierTemporaire(t), 'clone');
    await git(origine, ['clone', '-q', '--depth', '1', `file://${origine}`, dossier]);
    await outils(dossier);
    const avant = await readFile(cheminDonnees(dossier), 'utf8');
    const r = await node(dossier, 'dater-programmes.mjs', ['--depuis-git']);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /superficiel/);
    assert.equal(await readFile(cheminDonnees(dossier), 'utf8'), avant);
  });

  test('--depuis-git refuse des mesures qui diffèrent du dernier commit', async (t) => {
    const dossier = await depot(t, historique());
    const donnees = await lireDonnees(dossier);
    donnees.candidats[1].propositions.travail.pop();
    await ecrireDonnees(dossier, donnees);
    const avant = await readFile(cheminDonnees(dossier), 'utf8');
    const r = await node(dossier, 'dater-programmes.mjs', ['--depuis-git']);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /ancien/);
    assert.doesNotMatch(r.stderr, /dupont/);
    assert.equal(await readFile(cheminDonnees(dossier), 'utf8'), avant);
  });
});

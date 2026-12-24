// Date de chaque programme (SPEC.md) : la règle, les données et leur contrôle, l'affichage.
// Les jours sont fixés dans chaque test : aucune date réelle du site n'est attendue ici, elles changent chaque lundi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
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

// Invariants structurels des workflows GitHub Actions (voir SPEC.md, critères C1 à C7).
// Les tests lisent les fichiers du dépôt, sans git : ils tournent aussi dans un clone superficiel.
// Un test qui ne trouve pas la structure attendue échoue ; il ne passe jamais à vide.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const DOSSIER = fileURLToPath(new URL('../.github/workflows/', import.meta.url));

function texte(nom) {
  return readFileSync(DOSSIER + nom, 'utf8');
}

function charger(nom) {
  const wf = parse(texte(nom));
  assert.equal(typeof wf, 'object', `${nom} : YAML vide ou invalide`);
  assert.ok(wf.jobs && typeof wf.jobs === 'object', `${nom} : aucune section jobs`);
  // `on` doit rester une clé texte (YAML 1.2) : en YAML 1.1 elle deviendrait le booléen true.
  assert.ok(Object.hasOwn(wf, 'on'), `${nom} : section « on » introuvable`);
  return wf;
}

function etapes(job, nom) {
  assert.ok(Array.isArray(job.steps) && job.steps.length > 0, `${nom} : aucune étape`);
  return job.steps;
}

/** Noms des jobs dont une étape `run` contient `git push`. */
function poussent(wf) {
  return Object.entries(wf.jobs)
    .filter(([nom, job]) => etapes(job, nom).some((e) => typeof e.run === 'string' && /\bgit push\b/.test(e.run)))
    .map(([nom]) => nom);
}

/** L'unique étape actions/checkout du job ; zéro ou plusieurs = échec. */
function etapeCheckout(job, nom) {
  const checkouts = etapes(job, nom).filter((e) => typeof e.uses === 'string' && e.uses.startsWith('actions/checkout@'));
  assert.equal(checkouts.length, 1, `${nom} : il faut exactement une étape actions/checkout (trouvé ${checkouts.length})`);
  return checkouts[0];
}

/** L'unique étape dont le script contient `git push`. */
function etapePush(job, nom) {
  const e = etapes(job, nom).filter((s) => typeof s.run === 'string' && /\bgit push\b/.test(s.run));
  assert.equal(e.length, 1, `${nom} : il faut exactement une étape qui pousse (trouvé ${e.length})`);
  return e[0];
}

/** L'unique étape de republication Pages (curl vers /pages/builds). */
function etapeRepublication(job, nom) {
  const e = etapes(job, nom).filter((s) => typeof s.run === 'string' && s.run.includes('/pages/builds'));
  assert.equal(e.length, 1, `${nom} : il faut exactement une étape de republication Pages (trouvé ${e.length})`);
  return e[0];
}

const sync = () => charger('sync.yml');
const verifier = () => charger('verifier.yml');

// ── Caractérisation : ce qui ne doit pas changer (C3, C5, C6, C7 partie 2) ─────────────────────

test('C5 : déclencheurs, permissions et concurrence de sync.yml inchangés', () => {
  const wf = sync();
  assert.deepEqual(wf.on, {
    schedule: [{ cron: '17 5 * * *' }, { cron: '23 18 * * *' }],
    workflow_dispatch: null,
  });
  assert.deepEqual(wf.permissions, { contents: 'write', pages: 'write' });
  assert.equal(wf.concurrency, undefined, 'sync.yml n’avait pas de concurrency');
});

test('C5 : déclencheurs, permissions et concurrence de verifier.yml inchangés', () => {
  const wf = verifier();
  assert.deepEqual(wf.on, {
    push: { branches: ['main'], 'paths-ignore': ['README.md'] },
    pull_request: null,
    workflow_dispatch: null,
  });
  assert.deepEqual(wf.permissions, { contents: 'write', pages: 'write' });
  assert.deepEqual(wf.concurrency, { group: 'construction-${{ github.ref }}', 'cancel-in-progress': false });
});

test('les jobs qui poussent sont exactement sync.sync et verifier.construire', () => {
  assert.deepEqual(poussent(sync()), ['sync']);
  assert.deepEqual(poussent(verifier()), ['construire']);
});

test('C6 : sync.yml committe et pousse comme avant (git push simple, même message)', () => {
  const job = sync().jobs.sync;
  const push = etapePush(job, 'sync.sync');
  assert.equal(push.name, 'Commit');
  assert.equal(push.id, 'commit');
  const lignes = push.run.split('\n').map((l) => l.trim());
  assert.deepEqual(lignes.filter((l) => /\bgit push\b/.test(l)), ['git push'], 'git push doit rester sans option');
  assert.ok(lignes.includes('git commit -m "Synchro Wikipédia et parrainages du $(date -u +%F)"'), 'message de commit modifié');
  assert.ok(
    lignes.includes('git add -A data/ img/ index.html 404.html candidat candidats theme themes comparer signatures statistiques methodo mentions-legales sitemap.xml robots.txt manifest.webmanifest'),
    'liste git add modifiée',
  );
  const repub = etapeRepublication(job, 'sync.sync');
  assert.equal(repub.if, "steps.commit.outputs.changed == 'true'");
  assert.deepEqual(repub.env, { GH_TOKEN: '${{ github.token }}' });
});

test('C6 : verifier.yml publie et pousse comme avant (git push simple, jamais sur PR)', () => {
  const job = verifier().jobs.construire;
  const push = etapePush(job, 'verifier.construire');
  assert.equal(push.name, 'Publier les pages générées');
  assert.equal(push.id, 'commit');
  assert.equal(push.if, "github.event_name != 'pull_request'");
  const lignes = push.run.split('\n').map((l) => l.trim());
  assert.deepEqual(lignes.filter((l) => /\bgit push\b/.test(l)), ['git push'], 'git push doit rester sans option');
  assert.ok(lignes.includes('git commit -m "Pages régénérées ($(date -u +%F))"'), 'message de commit modifié');
  assert.ok(
    lignes.includes('git add -A index.html 404.html candidat candidats theme themes comparer signatures statistiques methodo mentions-legales sitemap.xml robots.txt manifest.webmanifest'),
    'liste git add modifiée',
  );
  const repub = etapeRepublication(job, 'verifier.construire');
  assert.equal(repub.if, "steps.commit.outputs.changed == 'true'");
  assert.deepEqual(repub.env, { GH_TOKEN: '${{ github.token }}' });
});

test('C7 : les deux workflows qui poussent signent en programmes-2027-bot', () => {
  for (const [wf, nom] of [[sync(), 'sync'], [verifier(), 'construire']]) {
    const push = etapePush(wf.jobs[nom], nom);
    assert.ok(push.run.includes('git config user.name "programmes-2027-bot"'), `${nom} : user.name modifié`);
  }
});

test('C3 : refresh-programmes.yml ne référence pas la clé de déploiement', () => {
  const brut = texte('refresh-programmes.yml');
  assert.ok(brut.includes('peter-evans/create-pull-request@'), 'refresh-programmes.yml : structure inattendue');
  assert.ok(!brut.includes('DATA_PUSH_KEY'), 'refresh-programmes.yml ne doit pas utiliser DATA_PUSH_KEY');
  const wf = charger('refresh-programmes.yml');
  assert.deepEqual(poussent(wf), [], 'refresh-programmes.yml ne pousse pas lui-même');
});

test('C4 : aucun push forcé dans les workflows', () => {
  for (const nom of ['sync.yml', 'verifier.yml', 'refresh-programmes.yml']) {
    const brut = texte(nom);
    assert.ok(!/--force\b/.test(brut), `${nom} : --force interdit`);
    assert.ok(!/git push[^\n]*\s-f\b/.test(brut), `${nom} : git push -f interdit`);
  }
});

// Invariants structurels des workflows GitHub Actions (voir SPEC.md, critères C1 à C7).
// Les tests lisent les fichiers du dépôt, sans git : ils tournent aussi dans un clone superficiel.
// Un test qui ne trouve pas la structure attendue échoue ; il ne passe jamais à vide.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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

// ── Clé de déploiement DATA_PUSH_KEY (C1, C2, C4, choix 4 de la spec) ──────────────────────────

const MESSAGE_CLE_ABSENTE =
  'echo "::error::Secret DATA_PUSH_KEY absent : le robot ne peut pas pousser sur main (voir README, « Clé de déploiement du robot »)."';

/** Étape « Clé de déploiement présente ? » : placée avant le checkout, ne fait que tester la vacuité. */
function verifierControleCle(job, nom, ifAttendu) {
  const liste = etapes(job, nom);
  const i = liste.findIndex((e) => e.name === 'Clé de déploiement présente ?');
  assert.ok(i >= 0, `${nom} : étape « Clé de déploiement présente ? » absente`);
  const iCheckout = liste.indexOf(etapeCheckout(job, nom));
  assert.ok(i < iCheckout, `${nom} : le contrôle de la clé doit précéder le checkout`);
  const ctrl = liste[i];
  assert.equal(ctrl.if, ifAttendu, `${nom} : condition du contrôle de la clé`);
  assert.deepEqual(ctrl.env, { DATA_PUSH_KEY: '${{ secrets.DATA_PUSH_KEY }}' });
  const lignes = ctrl.run.trim().split('\n').map((l) => l.trim());
  assert.deepEqual(lignes, ['if [ -z "$DATA_PUSH_KEY" ]; then', MESSAGE_CLE_ABSENTE, 'exit 1', 'fi']);
}

/** Le checkout du job qui pousse charge la clé et la garde pour le git push. */
function verifierCheckoutCle(job, nom, sshKeyAttendue) {
  const co = etapeCheckout(job, nom);
  assert.equal(co.with?.['ssh-key'], sshKeyAttendue, `${nom} : ssh-key du checkout`);
  const persist = co.with?.['persist-credentials'];
  assert.ok(persist === undefined || persist === true, `${nom} : persist-credentials doit rester true (git push par SSH)`);
}

/** C4 : la clé n'est référencée qu'aux deux endroits permis, et jamais affichée. */
function verifierUsagesCle(nom, sshKeyAttendue) {
  const brut = texte(nom);
  const refs = brut.match(/secrets\.DATA_PUSH_KEY/g) ?? [];
  assert.equal(refs.length, 2, `${nom} : secrets.DATA_PUSH_KEY doit apparaître 2 fois (ssh-key + contrôle), trouvé ${refs.length}`);
  assert.equal(brut.split(`ssh-key: ${sshKeyAttendue}`).length - 1, 1, `${nom} : une seule ligne ssh-key avec la clé`);
  assert.equal(brut.split(`DATA_PUSH_KEY: \${{ secrets.DATA_PUSH_KEY }}`).length - 1, 1, `${nom} : un seul env de contrôle`);
  const usagesVariable = brut.split('\n').filter((l) => l.includes('$DATA_PUSH_KEY'));
  assert.deepEqual(usagesVariable.map((l) => l.trim()), ['if [ -z "$DATA_PUSH_KEY" ]; then'],
    `${nom} : $DATA_PUSH_KEY ne sert qu'au test de vacuité`);
  for (const l of brut.split('\n')) {
    if (/\b(echo|cat|printf)\b/.test(l) && /\$\{?DATA_PUSH_KEY|secrets\.DATA_PUSH_KEY/.test(l)) {
      assert.fail(`${nom} : la clé ne doit jamais être affichée : ${l.trim()}`);
    }
  }
}

test('C1 : sync.yml pousse avec la clé DATA_PUSH_KEY', () => {
  verifierCheckoutCle(sync().jobs.sync, 'sync.sync', '${{ secrets.DATA_PUSH_KEY }}');
});

test('choix 4 : sync.yml échoue tôt si la clé est absente', () => {
  verifierControleCle(sync().jobs.sync, 'sync.sync', undefined);
});

test('C4 : sync.yml ne référence la clé qu’au checkout et au contrôle', () => {
  verifierUsagesCle('sync.yml', '${{ secrets.DATA_PUSH_KEY }}');
});

// verifier.yml tourne aussi sur les PR (code non fusionné) : la clé n'y est chargée que pour un run
// sur main qui n'est pas une PR (choix 1 de la spec). Chaînes recopiées de SPEC.md, C2 et C7.
const SUR_MAIN_HORS_PR = "github.event_name != 'pull_request' && github.ref == 'refs/heads/main'";
const SSH_KEY_VERIFIER = "${{ github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && secrets.DATA_PUSH_KEY || '' }}";
const GARDE_ROBOT = "github.event_name != 'push' || github.event.head_commit.author.name != 'programmes-2027-bot'";

test('C1/C2 : verifier.yml charge la clé seulement sur main hors PR', () => {
  verifierCheckoutCle(verifier().jobs.construire, 'verifier.construire', SSH_KEY_VERIFIER);
});

test('choix 4 : verifier.yml contrôle la clé seulement sur main hors PR', () => {
  verifierControleCle(verifier().jobs.construire, 'verifier.construire', SUR_MAIN_HORS_PR);
});

test('C4 : verifier.yml ne référence la clé qu’au checkout et au contrôle', () => {
  verifierUsagesCle('verifier.yml', SSH_KEY_VERIFIER);
});

test('C7 : le job construire est ignoré sur un push du robot', () => {
  assert.equal(verifier().jobs.construire.if, GARDE_ROBOT);
});

// ── Contrôle des adresses de sources (SPEC.md, choix 4) ─────────────────────────────────────────

const etapeLiens = () => {
  const liste = etapes(sync().jobs.sync, 'sync.sync');
  const i = liste.findIndex((e) => typeof e.run === 'string' && e.run.includes('controler-liens.mjs'));
  assert.ok(i >= 0, 'sync.yml : étape controler-liens.mjs absente');
  return { liste, i, etape: liste[i] };
};

test('adresses de sources : après les synchros, avant check-data, sans masquer d’erreur', () => {
  const { liste, i, etape } = etapeLiens();
  const rang = (script) => liste.findIndex((e) => typeof e.run === 'string' && e.run.includes(script));
  for (const s of ['sync-wikipedia.mjs', 'sync-francevote.mjs', 'sync-reference.mjs']) assert.ok(rang(s) >= 0 && rang(s) < i, `${s} doit précéder le contrôle`);
  assert.ok(i < rang('check-data.mjs'), 'le contrôle doit précéder check-data');
  // Non bloquant par construction : le script rend la main sans erreur (tests/liens.test.mjs), la CI ne masque rien
  assert.equal(etape['continue-on-error'], undefined);
  assert.deepEqual(etape.env, { CRENEAU: '${{ github.event.schedule }}' });
});

test('adresses de sources : lundi matin ou lancement manuel, pas les autres passages', () => {
  const { etape } = etapeLiens();
  const [matin, soir] = sync().on.schedule.map((s) => s.cron);
  // Le vrai script de l'étape, avec un jour choisi et une commande node factice
  const passe = (evenement, creneau, jour) => execFileSync('bash', ['-e', '-c', `date() { echo ${jour}; }\nnode() { echo "LANCE $*"; }\n${etape.run}`],
    { env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: evenement, CRENEAU: creneau }, encoding: 'utf8' }).includes('LANCE scripts/controler-liens.mjs');
  assert.equal(passe('schedule', matin, 1), true, 'lundi matin');
  assert.equal(passe('schedule', soir, 1), false, 'lundi soir');
  for (const jour of [2, 3, 4, 5, 6, 7]) assert.equal(passe('schedule', matin, jour), false, `jour ${jour}`);
  assert.equal(passe('workflow_dispatch', '', 4), true, 'lancement manuel');
});

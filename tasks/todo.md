# Tâches : le robot de données pousse sur `main` avec sa propre clé

Spec : `SPEC.md` · Plan : `tasks/plan.md`

## Phase 1 : socle

- [x] **T1 : socle de tests structurels des workflows** (S)
  - Description : ajouter `yaml` en devDependency exacte, créer `tests/workflows.test.mjs` (helpers
    `charger`, `poussent`, `etapeCheckout`) avec les tests de **caractérisation** : C3 (aucune référence
    à `DATA_PUSH_KEY` dans `refresh-programmes.yml`), C5 (déclencheurs, `permissions`, `concurrency`),
    C6 (ligne `git push` seule, `GH_TOKEN: ${{ github.token }}`) et C7 partie 2 (`user.name`
    `programmes-2027-bot`). Ajouter `node --test tests/` à `verify.test` de `.kaizen/config.json`
    (outil Edit, la commande devient `node --test tests/ && node scripts/check-data.mjs`).
  - Acceptation :
    - [x] `node --test tests/` est vert sur les workflows actuels, inchangés (8 tests).
    - [x] Retirer temporairement une ligne `workflow_dispatch:` fait échouer C5 (vérifié, puis restauré).
    - [x] `git diff package-lock.json` n'ajoute que `yaml` (plus `"license": "MIT"` à la racine du lockfile,
      recopié de `package.json` par npm 11 : métadonnée sans effet sur l'installation).
    - [x] `npm ci --no-audit --no-fund` réussit sur le lockfile modifié : c'est ce que lancent les deux workflows, une casse arrêterait la synchro.
  - **Écart** : la modification de `verify.test` dans `.kaizen/config.json` est refusée par le hook
    `contract-gate` de Kaizen, qui la classe comme relâchement (faux positif : la commande ajoute
    `node --test tests/`). En mode headless, la consigne du hook est de garder la config et de signaler :
    `verify.test` reste `node scripts/check-data.mjs`, et `node --test tests/` est lancé à la main.
    À faire par Angelo s'il le souhaite : accepter la modification (le hook demandera confirmation).
  - Vérification : `node --test tests/` ; `node /opt/data/.claude/plugins/cache/dojo/kaizen/1.5.0/scripts/kaizen.mjs verify`
  - Dépendances : aucune
  - Fichiers : `package.json`, `package-lock.json`, `tests/workflows.test.mjs`, `.kaizen/config.json`

## Phase 2 : workflows

- [x] **T2 : `sync.yml` pousse avec `DATA_PUSH_KEY`** (XS)
  - Description : écrire d'abord les tests C1 et C4 pour `sync.sync` et le test du contrôle de présence
    (étape avant le checkout, `env.DATA_PUSH_KEY`, `exit 1` si vide, message `::error::` qui renvoie au
    README). Constater le rouge. Puis ajouter l'étape de contrôle, `ssh-key: ${{ secrets.DATA_PUSH_KEY }}`
    et `persist-credentials: true` (avec commentaire) au checkout. Rien d'autre ne change.
  - Acceptation :
    - [x] Les nouveaux tests sont rouges avant la modification (3 échecs : C1, C4, choix 4, tous sur
      `sync`) et verts après (11/11).
    - [x] `git diff origin/main -- .github/workflows/sync.yml` ne montre que l'étape de contrôle (avec un
      commentaire de deux lignes) et les deux clés du checkout.
  - Vérification : `node --test tests/`
  - Dépendances : T1
  - Fichiers : `.github/workflows/sync.yml`, `tests/workflows.test.mjs`

- [x] **T3 : `verifier.yml` pousse avec la clé, jamais sur PR, sans se relancer** (S)
  - Description : écrire d'abord les tests C1, C2 (expression exacte
    `${{ github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && secrets.DATA_PUSH_KEY || '' }}`),
    C4, C7 (garde de job exacte
    `github.event_name != 'push' || github.event.head_commit.author.name != 'programmes-2027-bot'`)
    et celui du contrôle de présence
    (`if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'`). Constater le rouge.
    Puis modifier `verifier.yml`. Mettre à jour le commentaire d'en-tête : la clé ne sert que sur `main`
    hors PR,
    et la garde explique pourquoi les push du robot ne relancent pas le workflow.
  - Acceptation :
    - [x] Les nouveaux tests sont rouges avant la modification (4 échecs : C1/C2, C4, C7, choix 4, tous
      sur `verifier`) et verts après (15/15).
    - [x] `git diff origin/main -- .github/workflows/verifier.yml` ne montre que la garde `if`, l'étape de contrôle, les clés du checkout et les commentaires.
  - Vérification : `node --test tests/` ; `node scripts/check-data.mjs`
  - Dépendances : T1
  - Fichiers : `.github/workflows/verifier.yml`, `tests/workflows.test.mjs`

### Point de contrôle : après T1 à T3
- [x] `node --test tests/` vert (15/15), `node scripts/check-data.mjs` vert
- [x] `grep -rn "secrets.DATA_PUSH_KEY" .github/workflows/` : exactement quatre occurrences (deux `ssh-key`, deux `env` de contrôle) ; le nom nu `DATA_PUSH_KEY` n'apparaît en plus que dans le `test -z "$DATA_PUSH_KEY"` et le message `::error::`
- [x] `git diff --quiet origin/main -- .github/workflows/refresh-programmes.yml`
- [x] Chaînes exactes C2 et C7 : `grep -cF` les trouve une fois dans `SPEC.md` et une fois dans `verifier.yml`.

## Phase 3 : documentation et clôture

- [x] **T4 : section README « Clé de déploiement du robot »** (XS)
  - Description : sous « Mise à jour automatique », expliquer :
    - pourquoi la clé existe : protection de `main` et jeton par défaut non exemptable ;
    - où elle est : secret Actions `DATA_PUSH_KEY`, Settings → Deploy keys (écriture) ;
    - qui l'utilise : `sync.yml`, et `verifier.yml` seulement sur `main` hors PR ;
    - qu'une exemption DeployKey couvre toutes les deploy keys en écriture, d'où une seule clé ;
    - la procédure de remplacement : `ssh-keygen -t ed25519 -N "" -C "programmes-2027 robot" -f <fichier hors dépôt>`,
      puis deploy key « Allow write access », puis `gh secret set DATA_PUSH_KEY < <fichier>`, puis
      `gh workflow run sync.yml` et vérification du log, puis suppression de l'ancienne deploy key et des
      fichiers locaux, puis vérification de l'exemption dans la règle.

    Ajouter un point à « Mise en route ». Pas de diagramme Mermaid.
  - Acceptation :
    - [x] C8 satisfait (pourquoi, où, qui, une seule clé, procédure en 6 étapes, point 5 de « Mise en route »).
    - [x] Typographie du projet respectée (espaces avant `:`, guillemets « ») ; seules exceptions, dans du
      code : `actor_type: DeployKey`, `on: push`.
    - [x] Aucune valeur de clé, ni réelle ni d'exemple.
    - Note : l'aide de `gh repo deploy-key add` n'a pas pu être lue (approbation requise) ; la pose de la
      deploy key passe donc par l'interface, seul `gh secret set` (prévu au plan) est en ligne de commande.
  - Vérification : `grep -n "DATA_PUSH_KEY" README.md` ; relecture
  - Dépendances : T2, T3
  - Fichiers : `README.md`

- [x] **T5 : vérification finale** (XS)
  - Description : dérouler C1 à C11 sauf C9 (post-fusion), puis consigner les résultats dans le compte
    rendu de build.
  - Acceptation :
    - [x] `node --test tests/ && node scripts/check-data.mjs && node scripts/build-site.mjs && git status --short` : aucune page modifiée
      (15/15 tests, 35 candidats et 599 propositions valides, 401 pages, `git status` vide).
    - [x] `git diff --name-only origin/main` conforme à C11 (12 fichiers, tous dans la liste).
    - [x] `kaizen verify` vert (il ne lance que `check-data` : voir l'écart de T1).
  - Vérification : les commandes ci-dessus
  - Dépendances : T4
  - Fichiers : aucun (sauf `tasks/todo.md` coché)

### Point de contrôle final
- [x] Tous les critères C1 à C11 sont vérifiés, sauf C9, laissé explicitement post-fusion, manuel
  (C10 : la CI verte de la PR reste à constater après push)
- [x] Prêt pour `/kaizen:review` (lancé par l'usine)

# Tâches : chaque programme porte sa propre date

Spec : `SPEC.md` · Plan : `tasks/plan.md`

Avant chaque commit : `node scripts/check-data.mjs` et `node --test tests/` verts. Test écrit et vu rouge d'abord.

## Phase 1 : la règle et les données

- [ ] **T1 : définir le changement, la datation et le contrôle** (S)
  - Description : `scripts/lib-dates.mjs`, fonctions pures (interfaces du plan).
  - Acceptation :
    - [ ] Titre, détail, thème, valeur, source, ajout ou retrait changent l'empreinte ; ordre, espaces, apostrophes,
      guillemets, biographie et phares non (C5).
    - [ ] `dateHistorique` : dernier changement ; `null` si présent dès la première version sans changement, ou toujours
      vide ; candidat ajouté plus tard avec du contenu daté de son ajout (C2).
    - [ ] `controlerDates` : une ligne de test par cas du choix 9 ; `jourParis` à 0 h 30, été et hiver (C4).
  - Vérification : `node --test tests/dates.test.mjs`
  - Dépendances : aucune
  - Fichiers : `scripts/lib-dates.mjs`, `tests/dates.test.mjs`

- [ ] **T2 : dater les 35 candidats et refuser une mesure modifiée sans date** (M)
  - Description : `scripts/dater-programmes.mjs` (avec `--depuis-git`), initialisation des données, contrôle branché dans
    `check-data.mjs` avant le saut des candidats retirés. Un seul commit.
  - Acceptation :
    - [ ] Dates identiques au tableau du choix 6 ; Markovic à `null` ; diff limité à deux lignes par candidat (C1, C12).
    - [ ] Copie temporaire : mesure modifiée → `check-data` échoue avec le nom et la commande → commande → il passe ;
      second passage sans écriture (C3, C6).
    - [ ] Clone superficiel, ou mesures différentes du dernier commit : `--depuis-git` refuse et n'écrit rien.
  - Vérification : `node --test tests/dates.test.mjs` ; `node scripts/dater-programmes.mjs --depuis-git` ;
    `git diff --stat origin/main -- data/`
  - Dépendances : T1
  - Fichiers : `scripts/dater-programmes.mjs`, `scripts/check-data.mjs`, `data/candidats.json`, `tests/dates.test.mjs`

### Point de contrôle : après T1 et T2
- [ ] `check-data` et tous les tests verts ; dates relues une par une contre la spec

## Phase 2 : entretenir la date

- [ ] **T3 : le hook d'édition n'exige pas la date à chaque mesure** (S)
  - Description : `--edition-en-cours` dans `check-data.mjs`, passé par le seul mode `post` du hook (choix 10).
  - Acceptation :
    - [ ] Mesure modifiée : `post` ne bloque pas, `pre` bloque un `git commit` (C10).
    - [ ] Avec l'option, une date future ou une source invalide reste une erreur.
  - Vérification : `node --test tests/dates.test.mjs`
  - Dépendances : T2
  - Fichiers : `scripts/check-data.mjs`, `scripts/hook-check-data.mjs`, `tests/dates.test.mjs`

- [ ] **T4 : `refresh-programmes.mjs` entretient la date** (S)
  - Description : appeler `dater` après chaque réponse appliquée ; jour à Paris (choix 8 et 11).
  - Acceptation :
    - [ ] Faux SDK, trois candidats : modifié → daté ; identique et remis en forme → non daté ; en échec → intact (C7).
    - [ ] Aucun appel réseau, aucune écriture dans les données du dépôt pendant le test.
  - Vérification : `node --test tests/dates.test.mjs`
  - Dépendances : T2
  - Fichiers : `scripts/refresh-programmes.mjs`, `tests/dates.test.mjs`

## Phase 3 : ce que le lecteur voit

- [ ] **T5 : la fiche affiche la date, la Méthodo l'explique** (M)
  - Description : la phrase du choix 7 sous le titre du programme ; rubrique « La date du programme » et retouches de la
    Méthodo (choix 12) ; ancre ajoutée à `ANCRES_METHODO`.
  - Acceptation :
    - [ ] Toutes les fiches publiées : même phrase, à la date près, juste après le titre ; `null`, absente ou illisible :
      aucune ligne ; « 1er » correct (C8).
    - [ ] La Méthodo distingue les trois dates, dit que la grille des 40 n'est pas couverte et explique qu'une fiche puisse
      être plus récente que la dernière recherche (C9).
    - [ ] Aucun mot qui promette une vérification ou une fraîcheur (« à jour », « vérifié ») dans la phrase.
  - Vérification : `node --test tests/dates.test.mjs` ; `node scripts/build-site.mjs`
  - Dépendances : T2
  - Fichiers : `js/app.js`, `scripts/build-site.mjs`, `tests/dates.test.mjs`, `css/style.css` (seulement si nécessaire)

### Point de contrôle : après T3 à T5
- [ ] Tests verts ; fiche de Bertrand (9 novembre), de Mélenchon (23 décembre) et de Markovic (rien) relues

## Phase 4 : livrer

- [ ] **T6 : documenter et vérifier** (M, plus les pages générées)
  - Description : README (exemple de candidat, section « Dater un programme », conflit entre deux PR, modification annulée en
    relecture), CLAUDE.md (règle, commande, table des fichiers), étape dans les skills `maj-programme` et `ajouter-candidat` si l'écriture est permise.
    Régénérer, puis passer C1 à C14 en revue.
  - Acceptation :
    - [ ] README et CLAUDE.md disent quand lancer la commande : en dernier, avant le commit, et de nouveau après une
      retouche demandée en relecture (C11).
    - [ ] Skills modifiés, ou texte exact donné dans le compte rendu.
    - [ ] Compte rendu : rappeler de vérifier les PR de programmes ouvertes avant la fusion (risque 1).
    - [ ] Second `build-site` sans différence ; chaque critère vérifié ou noté ici comme non vérifiable (C13, C14).
  - Vérification : `node scripts/check-data.mjs` ; `node --test tests/` ; `node scripts/build-site.mjs` ;
    `git diff --stat origin/main`
  - Dépendances : T3, T4, T5
  - Fichiers : `README.md`, `CLAUDE.md`, `.claude/skills/*/SKILL.md`, pages générées, `tasks/todo.md`

## Mesures

À remplir pendant la construction : nombre de tests et durée, durée de `check-data`, critères non vérifiables en local.

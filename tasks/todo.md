# Tâches : une source relue dont la destination meurt est de nouveau signalée

Spec : `SPEC.md` · Plan : `tasks/plan.md`

Avant chaque commit : `node scripts/check-data.mjs` et `node --test tests/` verts. Test écrit et vu rouge d'abord.

## Phase 1 : le signalement

- [x] **T1 : signaler selon le constat, avec ou sans redirection** (S)
  - Description : dans `aRelire`, remplacer la condition « sans destination » par « constat autre qu'une redirection qui
    répond » (choix 1, 2 et 4).
  - Acceptation :
    - [x] Même destination, constat postérieur : 404, 500, boucle, redirection illisible, autre format signalés, ainsi
      qu'`injoignable` ; le message donne le constat et les deux dates (C1). Réponse normale récente, erreur du jour de la
      relecture ou d'avant : rien (C2).
    - [x] Serveur local, deux passages : 200 puis 404 après la même redirection, signalé ; plus rien une fois `reluLe` à
      jour (C3).
    - [x] Toutes les décisions `verifiee` réelles : 404, 500 et 307 signalées ; réponse normale, aucune (C4).
  - Vérification : `node --test tests/liens.test.mjs`
  - Dépendances : aucune
  - Fichiers : `scripts/lib-liens.mjs`, `tests/liens.test.mjs`

- [x] **T2 : reconnaître un PDF remplacé par une page, même après une redirection** (XS)
  - Description : dans `classer`, lire l'extension sur l'adresse finale, avant de classer la redirection (choix 3).
  - Acceptation :
    - [x] Destination `.pdf` qui rend du HTML : `autre-format`, `vers` conservé, sur le même site comme sur un autre ;
      signalé par `aRelire` si la destination avait été relue (C5).
    - [x] Destination `.pdf` en vrai PDF ou sans type, et `.pdf` redirigé vers une page ordinaire ou un accueil : constat
      inchangé (C5).
  - Vérification : `node --test tests/liens.test.mjs`
  - Dépendances : T1
  - Fichiers : `scripts/lib-liens.mjs`, `tests/liens.test.mjs`

- [x] **T3 : ne plus dire qu'une adresse non citée « répond à nouveau »** (XS)
  - Description : dans `controlerRelus`, n'émettre ce message que pour une adresse de l'inventaire (choix 6).
  - Acceptation :
    - [x] `perdue` non citée et sans constat : un seul avertissement, « plus citée ». `perdue` citée sans constat : message
      gardé (C6).
    - [x] `perdue` citée qui passe en 403 : aucun avertissement. Échec constaté en retirant `nonVerifiables` de l'ensemble
      des constats, puis code remis (C6).
  - Vérification : `node --test tests/liens.test.mjs`
  - Dépendances : aucune (après T2, mêmes fichiers)
  - Fichiers : `scripts/lib-liens.mjs`, `tests/liens.test.mjs`

### Point de contrôle : après T1 à T3
- [x] `check-data` et tous les tests verts ; mêmes avertissements de `check-data` qu'au départ (Le Monde, Yahoo, deux
  références anciennes)

## Phase 2 : biographies et documentation

- [x] **T4 : tester le filtre du résumé de secours** (XS)
  - Description : appeler `construireBio` avec un `fetch` simulé. Le code de `lib-bio.mjs` ne change pas.
  - Acceptation :
    - [x] Introduction absente : un résumé qui est une note de Wikipédia donne `paragraphes: []`, un vrai résumé est
      gardé. Introduction présente : le résumé n'est pas utilisé (C7).
    - [x] Échec constaté en retirant le filtre, puis code remis ; `fetch` restauré même si le test échoue.
  - Vérification : `node --test tests/bio.test.mjs`
  - Dépendances : aucune
  - Fichiers : `tests/bio.test.mjs`

- [x] **T5 : documenter et vérifier l'ensemble** (XS)
  - Description : README, « Relire les adresses de sources » : quand une adresse `verifiee` est signalée de nouveau, et
    comment lever le signalement (choix 7). Puis passer C1 à C10 en revue.
  - Acceptation :
    - [x] README à jour, accepté par `check-data` (C8).
    - [x] Seuls les fichiers prévus sont modifiés ; aucun test existant retiré ni assoupli (C9, C10).
    - [x] Résultat de chaque critère noté ci-dessous.
  - Vérification : `node scripts/check-data.mjs` ; `node --test tests/` ; `git diff --stat origin/main...HEAD` (après commit)
  - Dépendances : T1 à T4
  - Fichiers : `README.md`, `tasks/todo.md`

### Point de contrôle : fin
- [x] C1 à C10 vérifiés ; prêt pour la revue lancée par l'usine

## Relevés de construction

- **T1** : 7 tests vus rouges avant le correctif (404, 500, boucle, 307, autre format ou inconnu, chaîne complète, données
  réelles). `injoignable`, 404 sans redirection et retour à la normale passaient déjà : tests de garde. Après : 282 verts.
- **T2** : 2 tests vus rouges avant le correctif. Après : 284 verts. Hors de `lib-liens.mjs`, aucun code ne lit les types de
  constat (recherche dans `js/`, `templates/`, `scripts/`) : pas de page à régénérer.
- **T3** : `perdue` non citée vue rouge avant le correctif (deux avertissements). `perdue` en 403 verte d'emblée ; elle
  échoue quand on retire `nonVerifiables` de l'ensemble des constats (code remis). Après : 286 verts.
- **Point de contrôle** : `check-data` donne les quatre avertissements du départ, aucun autre.
- **T4** : 4 tests verts d'emblée. Filtre retiré : les 2 cas de note échouent. Résumé rendu prioritaire : le cas avec
  introduction échoue. Code remis, `lib-bio.mjs` sans différence. `fetch` simulé par `t.mock.method`, que `node:test`
  restaure seul en fin de test, même en échec (plus simple que le `finally` du plan). Après : 290 verts.

| Critère | Résultat |
|---|---|
| C1 à C5 | verts dans `tests/liens.test.mjs`, 9 tests vus rouges avant les correctifs |
| C6 | vert ; un test vu rouge avant le correctif, l'autre par mutation |
| C7 | vert dans `tests/bio.test.mjs` ; échecs constatés par mutation |
| C8 | README complété : cas de signalement, façon de le lever ; `check-data` OK |
| C9 | seuls les sept fichiers prévus diffèrent de `origin/main` |
| C10 | 290 tests verts (272 au départ, 18 ajoutés) ; seule ligne de test remplacée : un `import` complété ; mêmes quatre avertissements |

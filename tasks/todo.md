# Tâches : le calendrier suit les nouvelles dates (11 et 25 avril 2027)

Spec : `SPEC.md` · Plan : `tasks/plan.md`

Avant chaque commit : `node scripts/check-data.mjs` et `node --test tests/` verts.

## Phase 1 : une seule source, sans changer les dates

- [ ] **T1 : le site lit tout le calendrier dans `meta.election`** (M)
  - Description : ajouter à `meta.election` `convocationAuPlusTard`, `clotureParrainages` et
    `sourceCloture`. Mettre provisoirement l'ancienne clôture (`2027-03-12`) et `2027-02-07` pour le décret
    (70 jours avant le 18 avril). Créer `scripts/lib-calendrier.mjs` avec `dateFr`. Remplacer les dates en
    dur de `js/app.js` (366, 373, 1593, 1632, 1633 et le commentaire 363-364), `scripts/build-site.mjs`
    (185) et `scripts/og-images.mjs` (70). Texte d'ouverture : choix 4 de la spec.
  - Acceptation :
    - [ ] Test rouge puis vert : avec d'autres dates dans `meta.election`, la frise, la page Signatures et
      l'encart d'une fiche suivent (jsdom, `valeursCalculees`).
    - [ ] Plus aucun repli de date dans `js/app.js` ; `parrainages.calendrier` n'y est plus lu.
    - [ ] `og-images.mjs` corrigé mais non exécuté.
  - Vérification : `node --test tests/`
  - Dépendances : aucune
  - Fichiers : `data/candidats.json`, `js/app.js`, `scripts/lib-calendrier.mjs`, `scripts/build-site.mjs`,
    `scripts/og-images.mjs`, `tests/calendrier.test.mjs`

- [ ] **T2 : le robot des parrainages écrit le calendrier de la source** (S)
  - Description : `sync-parrainages.mjs` lit `meta.election` et écrit
    `calendrier: { convocationAuPlusTard, cloture }` dans chaque sortie. Le statut `cloture` se calcule
    avec cette date. Mettre à jour le commentaire d'en-tête (ligne 4) si besoin.
  - Acceptation :
    - [ ] Tests rouges puis verts pour les quatre cas de C5, avec `--sortie` temporaire et sans réseau
      externe.
    - [ ] Dans le cas « source indisponible », les chiffres du précédent sont conservés ; seul le
      calendrier change.
  - Vérification : `node --test tests/`
  - Dépendances : T1
  - Fichiers : `scripts/sync-parrainages.mjs`, `scripts/lib-calendrier.mjs`, `tests/calendrier.test.mjs`

- [ ] **T3 : README et CLAUDE.md renvoient à la source** (XS)
  - Description : remplacer les dates recopiées par un renvoi à `data/candidats.json` → `meta.election`.
    Ajouter au README la procédure « Changer une date du calendrier », et à CLAUDE.md une ligne qui
    interdit d'écrire ces dates ailleurs.
  - Acceptation :
    - [ ] Aucune date du calendrier dans ces deux fichiers.
    - [ ] La procédure cite les commandes exactes de la spec.
  - Vérification : outil Grep sur les deux fichiers ; relecture
  - Dépendances : T1
  - Fichiers : `README.md`, `CLAUDE.md`

### Point de contrôle : après T1 à T3
- [ ] `node scripts/check-data.mjs` et `node --test tests/` verts
- [ ] Aucune date du calendrier en dur dans `js/`, `scripts/`, `templates/` (outil Grep) ; les trois dates
  de période de `sync-liste-officielle.mjs` restent
- [ ] Dates affichées inchangées, sauf le texte d'ouverture

## Phase 2 : bascule

- [ ] **T4 : nouvelles dates et pages régénérées** (S, plus les pages générées)
  - Description : mettre dans `meta.election` les quatre dates de la spec. Lancer
    `node scripts/sync-parrainages.mjs`, puis `node scripts/build-site.mjs`.
  - Acceptation :
    - [ ] C1 : les quatre dates et les deux sources lues dans `meta.election` (pas de test figé, choix 11).
    - [ ] C3 : aucune ancienne date dans les sources ni dans les pages.
    - [ ] C8 : « 31 janvier 2027 » sur `signatures/` ; aucun texte ne dit le décret publié.
    - [ ] `candidats.json` ne change que dans `meta.election` ; `liste-officielle.json` intact.
  - Vérification : `node --test tests/` ; `node scripts/check-data.mjs` ; outil Grep ; `git diff --stat`
  - Dépendances : T1, T2, T3
  - Fichiers : `data/candidats.json`, `data/parrainages.json`, `tests/calendrier.test.mjs`, pages générées

### Point de contrôle : après T4
- [ ] Le site donne les bonnes dates : livrable même sans la phase 3

## Phase 3 : le garde-fou

- [ ] **T5 : `check-data` refuse une date divergente dans les données et les sources** (M)
  - Description : ajouter `controlerCoherence`, `controlerCopies` et `controlerSources` (portée, formats
    et exceptions : choix 6 de la spec), puis les appeler dans `check-data.mjs`.
  - Acceptation :
    - [ ] Tests rouges puis verts : chaque cas de C6 sauf la page générée ; message avec fichier, ligne et
      action.
    - [ ] C9 : pas d'erreur pour « 1er tour du 18 avril 2025 », « mesuré le 12/01/2027 » ou
      `MENTIONS_MAJ = '2027-02-10'` dans le code, ni pour une date dans une mesure.
    - [ ] Liste officielle publiée (sans `periode`) : pas d'erreur.
  - Vérification : `node --test tests/` ; `node scripts/check-data.mjs`
  - Dépendances : T4
  - Fichiers : `scripts/lib-calendrier.mjs`, `scripts/check-data.mjs`, `tests/calendrier.test.mjs`

- [ ] **T6 : `check-data` refuse une page générée périmée** (M)
  - Description : ajouter `controlerPages` (zones obligatoires et facultatives du choix 6) et l'appeler
    dans `check-data.mjs`. Partir des pages présentes sur le disque, pas de `candidats.json`.
  - Acceptation :
    - [ ] Un candidat ajouté sans page générée ne produit pas d'erreur de calendrier.
    - [ ] Tests rouges puis verts : ancienne date dans le bandeau, la frise, `startDate`, la FAQ, la
      Clôture ; zone obligatoire absente.
    - [ ] États futurs sans faux positif : collecte ouverte, clôture passée, entre les deux tours, après
      l'élection.
    - [ ] C10 : durée de `check-data` mesurée et notée ici.
  - Vérification : `node --test tests/` ; `node scripts/check-data.mjs`
  - Dépendances : T5
  - Fichiers : `scripts/lib-calendrier.mjs`, `scripts/check-data.mjs`, `tests/calendrier.test.mjs`

### Point de contrôle : après T5 et T6
- [ ] `check-data` vert sur le dépôt ; chaque divergence de C6 détectée

## Phase 4 : preuve et clôture

- [ ] **T7 : preuve « un seul endroit » et vérification finale** (S)
  - Description : test de bout en bout dans une copie temporaire du dépôt : autre calendrier dans
    `meta.election`, `check-data` rouge, puis synchro et build, puis `check-data` vert. Dérouler ensuite
    C1 à C11.
  - Acceptation :
    - [ ] C7 vert ; durée du test mesurée et notée ici.
    - [ ] C4 : `node scripts/verifier-rendu.mjs` vert, ou absence de Playwright signalée.
    - [ ] C11 : périmètre conforme, tests existants inchangés.
    - [ ] Écart avec `origin/main` vérifié ; s'il a avancé, `main` intégré, synchro et build relancés.
      Si `git fetch` est refusé, l'écrire dans le compte rendu.
  - Vérification : les quatre commandes de la spec ; `git diff --stat main`
  - Dépendances : T6
  - Fichiers : `tests/calendrier.test.mjs`, `tasks/todo.md`

### Point de contrôle final
- [ ] C1 à C11 passés en revue ; tout critère non prouvé est écrit comme tel
- [ ] Prêt pour `/kaizen:review` (lancé par l'usine)

# Tâches : un accueil qui ne met personne en avant, et des retraits documentés

Spec : `SPEC.md` · Plan : `tasks/plan.md` · Recherche : `tasks/retraits-recherche.md`

Avant chaque commit : `node scripts/check-data.mjs` et `node --test tests/` verts. Test écrit et vu rouge d'abord.

## Phase 1 : l'accueil

- [x] **T1 : les duels du jour, une place égale pour chacun** (M)
  - Description : `jourParis`, `duelsDuJour` et `blocDuelsDuJour` dans `js/app.js`, à la place de `blocDuelsPopulaires` ;
    phrase de règle, bouton vers le comparateur, rubrique de la Méthodo et ancre `duels` (choix 1 à 7).
  - Acceptation :
    - [x] Cycle complet, 2 à 31 personnes : passages, places et duels répartis également, aucun doublon un même jour ; 0 ou 1
      personne : pas de liste, pas d'erreur (C1, C2).
    - [x] Résultat identique avec données mélangées, bords et mesures changés, et sous trois fuseaux ; bascule à minuit à
      Paris ; `jourParis` donne la même chose que `scripts/lib-dates.mjs` (C3, C4).
    - [x] Phrase exacte pour un nombre pair et impair, date affichée et lisible par un test (`data-jour`), bouton vers
      `comparer/`, Méthodo cohérente (C6, C7).
  - Vérification : `node --test tests/accueil.test.mjs`
  - Dépendances : aucune
  - Fichiers : `js/app.js`, `scripts/build-site.mjs` (ancre), `tests/accueil.test.mjs`, `css/style.css` si nécessaire

- [x] **T2 : le nombre en lice dans l'introduction** (S)
  - Description : `nbEnLice()`, partagé par l'introduction et l'en-tête (choix 8 et 9). Le bandeau ne change pas.
  - Acceptation :
    - [x] Le nombre est dans l'introduction, hors de tout `aria-hidden`, et suit les données : un retrait le fait baisser.
    - [x] Liste officielle publiée : son effectif dans l'introduction et l'en-tête, y compris si un officiel n'a pas de fiche ;
      « N candidats déclarés » du bandeau inchangé (C8).
  - Vérification : `node --test tests/accueil.test.mjs`
  - Dépendances : aucune (après T1, même fichier)
  - Fichiers : `js/app.js`, `tests/accueil.test.mjs`

### Point de contrôle : après T1 et T2
- [x] Tous les tests verts ; accueil régénéré et relu : 13 duels, 26 noms différents, 31 en lice

## Phase 2 : les retraits

- [x] **T3 : la règle des retraits et l'inventaire des sources** (S)
  - Description : `controlerRetraits` dans `scripts/lib-retraits.mjs`, pas encore branché ; `retires` dans `inventaire()`
    (choix 14 et 15).
  - Acceptation :
    - [x] Un test par ligne du tableau du choix 14 ; chaque message nomme la personne (C11, partie pure).
    - [x] Données mal formées (liste absente, entrée vide, source `null`) : une erreur, jamais un plantage.
    - [x] L'inventaire contient les sources de retrait et de ralliement (C13).
  - Vérification : `node --test tests/retraits.test.mjs tests/liens.test.mjs`
  - Dépendances : aucune
  - Fichiers : `scripts/lib-retraits.mjs`, `scripts/lib-liens.mjs`, `tests/retraits.test.mjs`, `tests/liens.test.mjs`

- [x] **T4 : les retraits sourcés, contrôlés et affichés** (M, un seul commit)
  - Description : rouvrir chaque source, refaire la recherche de ralliement pour les quatre personnes sans soutien
    (Ruffin, Massard, Royal, Braun-Pivet), écrire les données, brancher `check-data`, réécrire `blocRetires` et la
    rubrique de la Méthodo, qui cite aussi l'ancien titre « Ils se sont retirés » (choix 10 à 16). Pour Lydie Massard,
    chercher d'abord une source ouvrable ; à défaut, l'exception du choix 13.
  - Acceptation :
    - [x] Relecture par l'agent `verificateur-sources` : chaque source dit ce que le site lui fait dire ; résultat noté
      ci-dessous. Une source qui ne le dit pas : fait retiré (`null`), pas reformulé (C12).
    - [x] Accueil et `candidats/` : même gabarit pour tous, au moins un lien par personne, formule exacte sans ralliement ;
      source perdue citée sans lien (C10).
    - [x] Copie temporaire du projet : ralliement sans source, puis `note` libre : `check-data` échoue en nommant la
      personne (C11). `git diff` de `data/` limité à `retires` (C14).
  - Vérification : `node --test tests/retraits.test.mjs` ; `node scripts/check-data.mjs` ; `git diff --stat -- data/`
  - Dépendances : T3
  - Fichiers : `data/candidats.json`, `scripts/check-data.mjs`, `js/app.js`, `tests/retraits.test.mjs`, `css/style.css` si nécessaire

### Point de contrôle : après T3 et T4
- [x] `check-data` et tous les tests verts ; chaque ligne relue contre `tasks/retraits-recherche.md`

## Phase 3 : livrer

- [x] **T5 : contrôler l'accueil dans un vrai navigateur** (S)
  - Description : dans `verifier-rendu.mjs`, aussi en mode `--rapide` : accueil à 375 × 667 px avec animations désactivées,
    et comparaison des duels avec et sans JavaScript.
  - Acceptation :
    - [x] Nombre en lice hors du premier écran, coupé ou absent : échec. « Aller aux candidats » hors de cet écran : simple
      avertissement, faute de mesure de l'état actuel (C9).
    - [x] Même `data-jour` : duels identiques avec et sans JavaScript, sinon échec ; jours différents : pas de comparaison (C5).
    - [x] Aucun seuil existant modifié ; un test vérifie que le contrôle est bien branché.
  - Vérification : `node --test tests/accueil.test.mjs` ; exécution réelle par la CI sur la PR
  - Dépendances : T1, T2
  - Fichiers : `scripts/verifier-rendu.mjs`, `tests/accueil.test.mjs`

- [x] **T6 : documenter, régénérer, vérifier** (M, plus les pages générées)
  - Description : README (« Documenter un retrait » : format, définition, quand revérifier), CLAUDE.md (règle et fichier),
    ligne « Candidat retiré » du skill `maj-programme` si l'écriture est permise. Régénérer, puis passer C1 à C15 en revue.
  - Acceptation :
    - [x] README et CLAUDE.md à jour ; `check-data` accepte leurs exemples de dates.
    - [x] Skill modifié, ou texte exact donné dans le compte rendu.
    - [x] Second `build-site` le même jour sans différence ; chaque lien de duel de l'accueil mène à une page (C6, C15).
    - [x] Chaque critère vérifié, ou noté ci-dessous comme non vérifiable ici (C5 et C9 en navigateur).
  - Vérification : `node scripts/check-data.mjs` ; `node --test tests/` ; `node scripts/build-site.mjs` ;
    `node scripts/dater-programmes.mjs` (n'écrit rien) ; `git diff --stat origin/main`
  - Dépendances : T1 à T5
  - Fichiers : `README.md`, `CLAUDE.md`, `.claude/skills/maj-programme/SKILL.md`, pages générées, `tasks/todo.md`

## Relevés de construction

**Relecture des sources (T4, C12)** : deux relectures par l'agent `verificateur-sources`, le 24/12/2026. Les dix-sept pages
citées ont été ouvertes et disent ce que le site leur fait dire ; cinq sources changées à cette occasion (détail :
`tasks/retraits-recherche.md`, « Corrections de la relecture »). Limite : pages lues par un outil qui en rend des extraits.

**Critères vérifiés ici** : C1 à C4, C6 à C8, C10 à C15, par les tests et les commandes de T6 (269 tests verts).

**Non vérifiés ici** : C5 et C9 dans un vrai navigateur, ainsi que la hauteur et le contraste réels. Playwright est absent et
son installation n'est pas autorisée. Le contrôle est écrit et bloquant dans `verifier-rendu.mjs` : la CI de la PR tranche.

**Skill `maj-programme`** : non modifié, il garde l'ancienne consigne ; l'écriture dans `.claude/` est réservée à Angelo.
Texte prêt, à appliquer par ses soins, qui remplace la phrase « Candidat retiré : … ajout dans `retires`. » par :

> Candidat retiré : `statut: "retiré"` et ajout dans `retires`, avec ses sources et son ralliement éventuel (README,
> « Documenter un retrait »). Refaire aussi la recherche des « aucun ralliement » que `check-data` signale.

**Test instable corrigé** : `tests/dates.test.mjs` échouait au hasard (`write EPIPE`, 24 fois sur 60 sous charge), défaut
antérieur à ce lot. 60 passages sur 60 après correction.

**Après la revue de la PR (24/12/2026)** : la liste passe de douze à onze personnes, Yaël Braun-Pivet étant désormais dans
« Pourraient se déclarer ». `check-data` refuse une personne à la fois en lice et retirée, et un doublon. La règle publiée
couvre les personnes sans annonce de retrait et distingue une condition d'une attente (spec, choix 11).

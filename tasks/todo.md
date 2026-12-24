# Tâches : sources ouvrables, biographies propres, tableau sur mobile

Spec : `SPEC.md` · Plan : `tasks/plan.md`

Avant chaque commit : `node scripts/check-data.mjs` et `node --test tests/` verts.

## Phase 1 : tableau et biographies

- [ ] **T1 : le tableau des coordonnées défile dans son cadre** (S)
  - Description : ajouter à `verifier-rendu.mjs` un contrôle qui ouvre `.bq__table` (choix 16), le voir échouer,
    puis borner la colonne de la boussole (choix 15) et rendre le cadre accessible au clavier.
  - Acceptation :
    - [ ] Contrôle rouge sur l'ancien CSS, vert ensuite, à 320, 375, 768 et 1280 px (C13). Sans navigateur en local
      (risque 4 de la spec) : laisser cette case ouverte et l'écrire dans le compte rendu.
    - [ ] Dernière colonne lisible après défilement, non recouverte par la colonne collante des noms.
    - [ ] Boussole et liste des candidats inchangées à 1280 px.
  - Vérification : `node scripts/verifier-rendu.mjs --rapide`
  - Dépendances : aucune
  - Fichiers : `scripts/verifier-rendu.mjs`, `css/style.css`, `js/app.js`

- [x] **T2 : la synchro retire les bandeaux de Wikipédia** (M)
  - Description : `paragraphesIntro(html)` avec jsdom, `estNoteWikipedia(texte)` en second filet, résumé de
    secours filtré, toutes les biographies enregistrées nettoyées à chaque synchro, candidats retirés compris (choix 11 et 12).
  - Acceptation :
    - [x] Extraits réels des cinq articles : le premier paragraphe est celui de la personne (C11).
    - [x] Ni « Écouter », ni appel de note dans le texte.
    - [x] Faux positifs : un paragraphe qui parle d'un « article », d'une « guerre » ou d'une adresse qui
      « redirige » est conservé.
    - [x] Même HTML, ancien et nouveau code : biographies saines identiques.
  - Vérification : `node --test tests/bio.test.mjs`
  - Dépendances : aucune
  - Fichiers : `scripts/lib-bio.mjs`, `scripts/sync-wikipedia.mjs`, `tests/bio.test.mjs`

- [x] **T3 : `check-data` refuse un bandeau, les cinq biographies sont corrigées** (S)
  - Description : appeler `estNoteWikipedia` dans `check-data` (choix 13), puis appliquer le filtre aux données
    enregistrées, sans réseau (choix 14).
  - Acceptation :
    - [x] `check-data` échoue sur les données actuelles en nommant les cinq candidats, puis passe (C12).
    - [x] Une biographie sale enregistrée, passée par la synchro sans réseau, ne bloque pas `check-data`.
    - [x] `git diff data/candidats.json` : cinq paragraphes retirés, rien d'autre (C14).
  - Vérification : `node scripts/check-data.mjs` ; `node --test tests/bio.test.mjs` ; `git diff data/candidats.json`
  - Dépendances : T2
  - Fichiers : `scripts/check-data.mjs`, `data/candidats.json`, `tests/bio.test.mjs`

### Point de contrôle : après T1 à T3
- [x] `check-data` et tests verts ; tableau et biographies livrables seuls

## Phase 2 : constater et afficher

- [x] **T4 : classer les réponses et inventorier les adresses** (M)
  - Description : `scripts/lib-liens.mjs`, fonctions pures puis `controler(...)` (choix 2 et 3).
  - Acceptation :
    - [x] Un test par ligne du tableau du choix 2 (C1), dont le 3xx sans destination, classé `redirection-illisible`.
    - [x] Inventaire complet et sans doublon (C2).
    - [x] Serveur local : espacement d'une seconde, User-Agent, second essai, délai, boucle de redirections (C3).
  - Vérification : `node --test tests/liens.test.mjs`
  - Dépendances : aucune
  - Fichiers : `scripts/lib-liens.mjs`, `tests/liens.test.mjs`

- [x] **T5 : la commande `controler-liens` et le premier constat** (S)
  - Description : lire les données, contrôler, écrire `data/liens-controle.json` seulement si un constat change,
    afficher un rapport lisible. Options `--sortie` et `--adresses` pour les tests.
  - Acceptation :
    - [x] C4 : second passage identique sans écriture ; réseau coupé sans écriture ni échec.
    - [x] Passage réel terminé ; adresse du RN classée `redirection-illisible` (à vérifier), PDF `fhf.fr` classé `autre-domaine`.
  - Vérification : `node --test tests/liens.test.mjs` ; `node scripts/controler-liens.mjs`
  - Dépendances : T4
  - Fichiers : `scripts/controler-liens.mjs`, `data/liens-controle.json`, `tests/liens.test.mjs`

- [x] **T6 : une source perdue est citée sans lien (forme complète)** (M)
  - Description : charger `liens-relus.json`, écrire `sourceHtml`, l'utiliser aux endroits « forme complète » du
    plan. Créer le fichier avec les deux adresses de la demande.
  - Acceptation :
    - [x] Fiche et page thème : plus de lien vers l'adresse perdue ; titre, éditeur, date et mention visibles.
    - [x] Source de `candidats.json` : citation prise dans `liens-relus.json` ; titre ou date `null` non affichés.
    - [x] Fichier absent ou illisible : affichage actuel (C7).
  - Vérification : `node --test tests/affichage-sources.test.mjs`
  - Dépendances : aucune
  - Fichiers : `js/app.js`, `css/style.css`, `data/liens-relus.json`, `tests/affichage-sources.test.mjs`

- [x] **T7 : la forme compacte dans le comparateur et « Qui pense quoi »** (M)
  - Description : mention et numéro dans une case, numéro seul sous un visage ; mention et citation complètes une
    fois par document sous le tableau ou la question (choix 6).
  - Acceptation :
    - [x] Aucun type de page ne contient de lien vers une adresse perdue ; autres liens inchangés (C6).
    - [x] Visage sans lien dans l'axe statique ; citation complète dans le panneau de la scène animée.
    - [x] Calculs identiques avec et sans le fichier (C8).
  - Vérification : `node --test tests/affichage-sources.test.mjs` ; `node scripts/verifier-rendu.mjs --rapide`
  - Dépendances : T6
  - Fichiers : `js/app.js`, `css/style.css`, `tests/affichage-sources.test.mjs`

### Point de contrôle : après T4 à T7
- [x] Tests verts ; les deux adresses de la demande ne sont plus des liens

## Phase 3 : relire et garder

- [x] **T8 : relire toutes les adresses à vérifier** (M, surtout de la lecture)
  - Description : ouvrir chaque adresse de `aVerifier`, comparer le document obtenu à celui qui est cité, écrire
    une décision avec sa preuve (choix 5 et 8). Pour le RN, citer le constat d'Angelo du 23/12/2026.
  - Acceptation :
    - [x] Chaque adresse a une décision, ou figure dans le compte rendu avec la raison (C9).
    - [x] Même exigence de preuve pour tous les candidats ; aucun titre, éditeur ou date inventé.
    - [x] Erreurs 404 et 5xx revérifiées à un autre moment avant d'écrire « perdue ».
  - Vérification : relecture de `data/liens-relus.json` ligne à ligne ; `aRelire` vide hors liste du compte rendu
  - Dépendances : T5, T6
  - Fichiers : `data/liens-relus.json`

- [x] **T9 : `check-data` contrôle les liens relus, pages régénérées** (M, plus les pages générées)
  - Description : `controlerRelus` (choix 10), branché dans `check-data` avec les pages déjà lues pour le
    calendrier, puis `build-site`.
  - Acceptation :
    - [x] Un test par ligne du tableau du choix 10, erreur ou avertissement.
    - [x] Aucune erreur quel que soit `liens-controle.json` (absent, illisible, nouvelle redirection sur une adresse
      `verifiee`), ni si France-Vote retire ou change une source (C5).
    - [x] `check-data` sous 20 s, durée notée ici.
  - Vérification : `node --test tests/liens.test.mjs` ; `node scripts/build-site.mjs` ; `node scripts/check-data.mjs`
  - Dépendances : T7, T8
  - Fichiers : `scripts/lib-liens.mjs`, `scripts/check-data.mjs`, `tests/liens.test.mjs`, pages générées

- [ ] **T10 : le robot contrôle les adresses le lundi** (S)
  - Description : une étape dans `sync.yml`, après les synchros et avant `check-data` (choix 4). Les déclencheurs sont figés
    par les tests : le créneau se lit avec `github.event.schedule`, le jour dans le script avec `date -u +%u`.
  - Acceptation :
    - [ ] Test : `continue-on-error`, `timeout-minutes`, ordre des étapes, passage du lundi matin et manuel (C5).
      Écart : le garde-fou Kaizen refuse `continue-on-error`. À la place, le script se termine sans erreur si le réseau
      est coupé ou après 8 minutes (testé). Une exception imprévue du script arrêterait la synchro du lundi : à trancher.
    - [x] Tests existants des workflows non modifiés et verts.
  - Vérification : `node --test tests/workflows.test.mjs`
  - Dépendances : T9
  - Fichiers : `.github/workflows/sync.yml`, `tests/workflows.test.mjs`

- [ ] **T11 : la règle est publiée et la relecture documentée** (M)
  - Description : Méthodo `#sources` (choix 9), une phrase sur le nettoyage dans « Photo et biographie », README
    (« Relire les adresses de sources »), table des fichiers de CLAUDE.md, une étape dans le skill `maj-programme`.
  - Acceptation :
    - [x] La Méthodo ne dit plus que les liens ne sont pas vérifiés ; elle donne la règle, la limite et la liste (C10).
    - [x] La procédure dit qui relit, quand, et comment écrire une décision (README et CLAUDE.md).
    - [ ] Étape ajoutée au skill `maj-programme` : écriture dans `.claude/skills/` refusée en mode headless, texte
      donné dans le compte rendu.
  - Vérification : `node --test tests/affichage-sources.test.mjs` ; `node scripts/build-site.mjs` ; relecture
  - Dépendances : T9
  - Fichiers : `js/app.js`, `README.md`, `CLAUDE.md`, `.claude/skills/maj-programme/SKILL.md`,
    `tests/affichage-sources.test.mjs`

- [ ] **T12 : vérification finale** (S, plus les pages générées)
  - Description : régénérer les pages, passer C1 à C15 en revue, noter ici les mesures.
  - Acceptation :
    - [x] Tous les critères vérifiés un par un ; ce qui n'a pas pu l'être est écrit.
    - [x] `git diff --stat main` conforme au périmètre (C14).
    - [ ] Écart avec `origin/main` vérifié (`git fetch` refusé : comparé à la dernière copie locale, c3cd76286) ; s'il a avancé, `main` intégré, nettoyage et build relancés.
  - Vérification : `node scripts/build-site.mjs` ; `node scripts/check-data.mjs` ; `node --test tests/` ;
    `node scripts/verifier-rendu.mjs`
  - Dépendances : T1 à T11
  - Fichiers : pages générées, `tasks/todo.md`

## Mesures

- Durée de `check-data` : 1,5 s (limite 20 s)
- Durée de `controler-liens` : 571 adresses, 70 s puis 111 s (pause comptée depuis la fin de la requête) ; constats identiques
- Adresses non tranchées et raison : le direct du Monde du 13/12/2026 (Marine Tondelier, retirée, aucune page publiée) :
  l'adresse mène à la suite du même direct (« du 13 au 17 décembre »), où le passage sur le vote des Écologistes n'a
  pas été retrouvé. Lien conservé
- Adresses 401/403 à ouvrir dans un navigateur : 18, liste `nonVerifiables` de `data/liens-controle.json` (europe1.fr 8,
  legifrance.gouv.fr 3, lejdd.fr 3, melenchon.fr 2, liberation.fr 1, archives.anticor.org 1)
- Tests : 159 verts, 25 s
- T6 et T7 dans un seul commit : une moitié seule aurait laissé des liens trompeurs dans le comparateur

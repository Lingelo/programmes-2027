---
risk: routine
---

# Spec : des sources qu'on peut ouvrir, des biographies propres, un tableau qui tient sur mobile — V1

Remplace la spec précédente (calendrier du 11 et 25 avril), livrée par la PR #32 et conservée dans git.

## Objectif

Un électeur vérifie une position sur son téléphone. Aujourd'hui, trois défauts l'en empêchent ou le trompent :

1. des liens « source » ouvrent un autre document que celui qui est cité ;
2. cinq biographies commencent par un message interne de Wikipédia ;
3. le « Tableau des coordonnées », une fois ouvert, élargit la page et rend sa partie droite inaccessible.

Le succès : aucun lien connu comme trompeur n'est cliquable, la source reste citée, la règle est la même pour
tous et elle est publiée ; les biographies commencent par la personne ; la page garde la largeur de l'écran.

## Faits

| Fait | Statut |
|---|---|
| 571 adresses de sources distinctes sur 115 sites, dont 281 citées par France-Vote seul | **Compté** dans `data/*.json` |
| Le PDF `fhf.fr` d'Éric Zemmour (8 positions) redirige vers l'accueil de `pourunerepubliquedelasante.fr` | **Mesuré** le 23/12/2026 |
| `rassemblementnational.fr/22-mesures` (3 positions de Marine Le Pen) renvoie à l'accueil du RN | **Constaté par Angelo** dans un navigateur. **Un robot ne peut pas le voir** : il reçoit un code 307 sans destination et une page de protection anti-robot (Sucuri) |
| Un contrôle complet prend 92 s : 550 réponses 200, 18 réponses 401/403, une 307, une 404, une 500 | **Mesuré** le 23/12/2026, une fois, depuis une seule machine |
| 21 adresses à examiner : 18 redirections vers une autre adresse, la 404, la 500 et la 307 du RN | **Mesuré**, même passage |
| Beaucoup de ces redirections ont l'air de simples renommages (`publicsenat.fr`, `pcf.fr`, `natachapolony2027.fr` → `npolony.fr`) | **Deviné** d'après les adresses, contenus non lus |
| Les cinq débuts de biographie fautifs viennent de paragraphes placés dans `div.bandeau-container` ; les vrais paragraphes sont hors de ces blocs | **Lu** dans le HTML des cinq articles |
| Le tableau élargit le bloc à 535 px pour un écran de 375 | **Constaté par Angelo**. Cause probable, lue dans le CSS mais **non mesurée** : `.bq` est une grille sans largeur de colonne bornée |
| Sur ordinateur, la boussole d'une fiche est dans une colonne de 300 px (`.boussole-bloc`) : le tableau ouvert doit y déborder aussi | **Déduit** du CSS, non mesuré |

## Choix tranchés (mode headless, à relire par Angelo)

### Sources

1. **Le robot constate, un humain décide, et seule la décision change l'affichage.** Les mesures l'imposent :
   le robot ne voit pas le cas du RN, et il signale des renommages légitimes. Un affichage automatique serait
   faux dans les deux sens.

   ```
   data/*.json ──► controler-liens.mjs ──► data/liens-controle.json   (automatique : constats)
                                                    │ relecture humaine
                                                    ▼
                                           data/liens-relus.json      (humain : décisions)
                                                    │
                                                    ▼
                                      js/app.js ──► lien, ou citation + mention
   ```

   Le script n'écrit jamais dans `liens-relus.json`. Deux fichiers plutôt qu'un : c'est déjà la convention du
   dépôt (« automatique, ne pas éditer » d'un côté, « humain » de l'autre).

2. **Classement des réponses** (`scripts/lib-liens.mjs`, fonctions pures) :

   | Réponse | Constat | Liste |
   |---|---|---|
   | 200, même adresse (à `http`/`https`, `www.`, `/` final et encodage près) | — | aucune |
   | Redirection vers l'accueil du même site | `accueil` | à vérifier |
   | Redirection vers un autre domaine ou sous-domaine | `autre-domaine` | à vérifier |
   | Redirection vers une autre page du même site | `autre-page` | à vérifier |
   | Adresse en `.pdf` qui rend une page HTML | `autre-format` | à vérifier |
   | 404, 410, autre 4xx, 5xx, boucle de redirections | `erreur` | à vérifier |
   | Panne réseau, délai dépassé | `injoignable` | à vérifier |
   | 3xx sans destination (cas du RN) | `redirection-illisible` | à vérifier, dans un navigateur |
   | 401, 402, 403, 429 | `non-verifiable` | à part, jamais « perdue » |

   `erreur` 5xx, `injoignable` : un second essai en fin de passage avant de signaler.
   **Limite** : une page remplacée qui répond 200 sans rediriger n'est pas détectée. La Méthodo le dit.

3. **Politesse** : au moins 1 s entre deux requêtes au même site, 10 sites en parallèle au plus, délai de
   15 s, 5 redirections au plus, corps de réponse non téléchargé. User-Agent :
   `programmes-2027/1.0 (+https://github.com/lingelo/programmes-2027)`. Seules les adresses `http(s)` sont
   demandées. Aucune tentative de passer une protection anti-robot.

4. **Fréquence : le lundi matin**, dans `sync.yml` (5 h 17 UTC), donc avant la tâche claude.ai du lundi
   (11 h 23 d'après le README), qui ouvre une PR relue par un humain ; et à chaque lancement manuel. Deux passages par jour chez 115 sites
   n'apporteraient rien. **Non bloquant par le script, pas par la CI** (changé pendant la construction : le
   garde-fou Kaizen refuse `continue-on-error`, et rendre la CI non bloquante est interdit) : réseau coupé, sites en
   panne ou plus de 8 minutes, il n'écrit rien et se termine sans erreur. Une erreur de code, elle, reste visible.
   Le fichier n'est réécrit que si un constat change, sinon le robot créerait un commit pour rien. Il est
   écrit en une fois, à la fin. Si plus d'un quart des adresses sont `injoignable`, le réseau du robot est
   en cause : rien n'est écrit.

5. **Contenu de `data/liens-relus.json`**, indexé par l'adresse exacte :

   ```json
   {
     "adresses": {
       "https://exemple.fr/document.pdf": {
         "decision": "perdue",
         "reluLe": "2026-12-24",
         "constat": "Redirige vers l'accueil d'un autre site.",
         "citation": { "titre": "…", "editeur": "…", "date": "2022-03-16" }
       },
       "https://exemple.fr/ancienne-adresse": {
         "decision": "verifiee",
         "reluLe": "2026-12-24",
         "constat": "Même article, adresse renommée.",
         "vers": "https://exemple.fr/nouvelle-adresse"
       }
     }
   }
   ```

   `verifiee` : le lien reste affiché tel quel. Si la destination change ensuite, l'adresse redevient à relire.
   `citation.editeur` est obligatoire pour toute adresse `perdue`. À l'affichage, titre, éditeur et date publiés par
   France-Vote ou la position relevée passent d'abord ; `citation` sert aux sources de `candidats.json`, qui sont des
   adresses nues. Un titre ou une date introuvable vaut `null` et n'est
   pas affiché : on n'invente pas.

6. **Affichage d'une source perdue : une seule fonction**, pour tous les endroits qui affichent une source.

   | Forme | Où | Rendu |
   |---|---|---|
   | Complète | fiche (coup d'œil, mesures, 40 propositions, bloc SOURCES), pages thème (mesures, panneau de la scène), chiffres de référence | « Titre », éditeur, date — **document plus en ligne à cette adresse** |
   | Compacte | cases du comparateur, « Qui pense quoi » (visages et liste des autres questions) | dans une case : la mention et un numéro ; sous un visage (46 px) : le numéro seul. Mention et citation complètes juste sous le tableau ou la question, une fois par document |

   Pourquoi la forme compacte : la citation d'Éric Zemmour, répétée huit fois dans une colonne de 120 px,
   serait illisible. La mention est du texte visible, jamais une infobulle (rien au toucher). Un visage dont la
   source est perdue n'est plus un lien.

7. **La position reste, les calculs ne bougent pas.** `estSourcee` ne change pas : la source a existé et reste
   citée. Boussole, proximités et statistiques sont identiques avec et sans `liens-relus.json`.
   `data/francevote.json` n'est pas modifié.

8. **Même règle pour tous : toutes les adresses à vérifier sont relues dans cette livraison**, pas seulement
   celles de Marine Le Pen et d'Éric Zemmour. Une décision est écrite pour chacune. Parmi elles : une 404 citée
   sur la fiche de Jean-Luc Mélenchon, une 500 (David Lisnard, `san3`) et des redirections pour David Lisnard
   (`edu3`) et Nicolas Dupont-Aignan (`imm2`). Celles qu'on ne peut pas trancher restent « à relire », lien
   conservé, et figurent dans le compte rendu. Les 18 réponses 401/403 ne demandent pas de décision, mais leur liste
   est donnée dans le compte rendu, « à ouvrir dans un navigateur » : le cas du RN n'a été vu que de cette façon.

9. **Méthodo `#sources`** : le paragraphe « Source sans date ou disparue » est réécrit. Il affirme que les liens
   ne sont pas vérifiés et qu'une mesure sans autre source est retirée, ce qui devient faux. Il donne la règle,
   ses limites et la **liste des documents perdus**, produite depuis les données. L'ancre reste.

10. **`check-data`** :

    | Cas | Résultat |
    |---|---|
    | Dans `liens-relus.json` : fichier illisible, décision inconnue, date invalide, `perdue` sans `citation.editeur` | erreur |
    | Page générée qui contient encore un lien vers une adresse perdue | erreur « relancer build-site » |
    | Adresse à vérifier sans décision ; `verifiee` dont la destination a changé, ou qui redirige alors que `vers` est absent | avertissement « à relire » |
    | `liens-controle.json` absent ou illisible | avertissement |
    | Décision sur une adresse qui n'est plus citée ; adresse « perdue » qui répond à nouveau ; titre ou date `null` | avertissement |

    Les erreurs ne dépendent que du fichier humain et des pages générées, jamais de `liens-controle.json` ni de
    `francevote.json` : le robot les écrit juste avant `check-data`, et une erreur arrêterait toute la synchro,
    parrainages compris.

### Biographies

11. **Retrait par la structure, puis par le texte.** `lib-bio.mjs` lit la section 0 avec jsdom (déjà dépendance
    du projet, installée par le robot) et retire les bandeaux, notes d'homonymie, encadrés, tableaux et exposants
    avant de lire les paragraphes. Ensuite, une fonction `estNoteWikipedia(texte)` écarte ce qui resterait. Elle
    couvre aussi le résumé de secours et accepte les deux apostrophes (`'` et `’`).
12. **La synchro nettoie aussi toutes les biographies déjà enregistrées**, même si Wikipédia ne répond pas, y compris
    celles des candidats retirés ou sans `wiki`, et enregistre le résultat. Chaque
    paragraphe retiré par le texte est écrit dans le log.
13. **`check-data` : erreur**, avec la même fonction que la synchro. Le robot ne peut pas se bloquer lui-même,
    puisqu'il vient d'appliquer ce filtre à toutes les biographies ; un test le prouve. Compromis : un nouveau
    modèle de bandeau, inconnu des deux filtres, passerait sans être signalé.
14. **Les cinq biographies sont corrigées par ce filtre, sans synchro complète**, qui changerait aussi photos,
    veille et autres fiches. Un paragraphe de plus pourra apparaître au passage suivant du robot : le bandeau
    occupait une partie des 1 400 caractères.

### Tableau

15. **Correction à la source** : la colonne de la boussole ne dépasse plus son conteneur, le tableau défile dans
    son cadre. Elle vaut à toutes les largeurs, pas
    seulement sur téléphone : voir la colonne de 300 px des fiches. Pas de `overflow: hidden` ajouté, qui cacherait la partie droite au lieu de la rendre accessible.
    Le cadre est atteignable au clavier et nommé (`tabindex="0"`, `role="region"`, `aria-label`).
16. **`verifier-rendu` ouvre le tableau** à 320, 375, 768 et 1280 px, sur `statistiques/` et deux fiches avec
    boussole, y compris en mode `--rapide`. `body` masque les débordements : on mesure donc les bords des blocs,
    et on vérifie que la dernière colonne est lisible après défilement du cadre. 320 px n'est pas ajouté aux
    autres pages, hors périmètre.

## Commandes

```bash
node scripts/controler-liens.mjs     # contrôle des adresses, écrit data/liens-controle.json (environ 2 min)
node scripts/check-data.mjs          # données, calendrier, liens relus, biographies
node --test tests/                   # tests
node scripts/build-site.mjs          # régénère les pages
node scripts/verifier-rendu.mjs      # rendu réel (Playwright) ; --rapide
```

## Structure touchée

```
data/liens-controle.json        → nouveau, automatique
data/liens-relus.json           → nouveau, humain
data/candidats.json             → biographie des cinq candidats seulement
scripts/lib-liens.mjs           → nouveau : inventaire des adresses, classement, contrôle réseau
scripts/controler-liens.mjs     → nouveau : commande
scripts/lib-bio.mjs, scripts/sync-wikipedia.mjs → nettoyage
scripts/check-data.mjs, scripts/verifier-rendu.mjs → contrôles
js/app.js, css/style.css        → affichage des sources, Méthodo, tableau
.github/workflows/sync.yml      → une étape
tests/liens.test.mjs, tests/bio.test.mjs, tests/affichage-sources.test.mjs → nouveaux
README.md, CLAUDE.md, .claude/skills/maj-programme/SKILL.md → procédure de relecture
pages générées, sitemap.xml     → build-site
```

## Style

Code, commentaires et messages en français, modules ES, aucune dépendance ajoutée. Les messages disent quoi faire.

```js
// Seule la relecture humaine change l'affichage : un constat du robot ne retire jamais un lien.
const estPerdue = (url) => state.liensRelus?.adresses?.[url]?.decision === 'perdue';
```

## Stratégie de test

`node:test` et `node:assert/strict`, rouge d'abord, sans réseau externe.

- **Unitaire** : classement de chaque ligne du choix 2 ; `estNoteWikipedia`, avec vrais positifs et faux positifs.
- **Réseau simulé** : serveur HTTP local (redirections, codes, coupure, lenteur) ; on mesure l'espacement et le
  User-Agent reçus.
- **Biographies** : extraits réduits du HTML réel des cinq articles, plus un article sain.
- **Affichage** : `js/app.js` dans jsdom avec un `liens-relus.json` fictif, sur chaque type de page.
- **Rendu** : `verifier-rendu`, exécuté par la CI de la PR. jsdom ne calcule aucune mise en page.

Les tests n'exigent pas que telle adresse réelle soit perdue : la liste évoluera.

## Critères de réussite

| # | Critère | Vérification |
|---|---|---|
| C1 | Chaque ligne du tableau du choix 2 donne le constat prévu ; 401, 402, 403 et 429 ne donnent jamais « à vérifier », un 3xx sans destination toujours | `node --test tests/liens.test.mjs` |
| C2 | L'inventaire couvre mesures, coup d'œil, sources de fiche, France-Vote, positions relevées et références, sans doublon | `node --test tests/liens.test.mjs` |
| C3 | Au moins 1 s entre deux requêtes au même site ; User-Agent exact ; second essai sur 5xx et panne | `node --test tests/liens.test.mjs` |
| C4 | Deux passages identiques laissent le fichier inchangé ; réseau coupé : rien n'est écrit et la commande se termine sans erreur ; `liens-relus.json` n'est jamais modifié | `node --test tests/liens.test.mjs` |
| C5 | L'étape de `sync.yml` ne peut pas bloquer le robot, a une durée limite et précède `check-data` ; quel que soit `liens-controle.json`, et si France-Vote retire une source, `check-data` ne donne aucune erreur ; tests existants des workflows inchangés | `node --test tests/workflows.test.mjs` et `tests/liens.test.mjs` |
| C6 | Pour une adresse perdue, aucun lien vers elle sur aucun type de page ; titre, éditeur, date et mention sont visibles ; les autres liens sont inchangés | `node --test tests/affichage-sources.test.mjs` |
| C7 | Sans `liens-relus.json`, ou s'il est illisible, le site s'affiche comme aujourd'hui | `node --test tests/affichage-sources.test.mjs` |
| C8 | Boussole, proximités, statistiques et répartition identiques avec et sans `liens-relus.json` | `node --test tests/affichage-sources.test.mjs` |
| C9 | Les deux adresses de la demande sont `perdue` ; chaque autre adresse à vérifier a une décision, ou est nommée dans le compte rendu avec la raison | `node scripts/check-data.mjs` : aucun avertissement « à relire » hors de cette liste |
| C10 | La Méthodo donne la règle, la limite et la liste des documents perdus ; ancre `#sources` conservée | `node scripts/build-site.mjs` et `node --test tests/affichage-sources.test.mjs` |
| C11 | Les cinq biographies commencent par le nom du candidat ; les biographies saines ne perdent aucun paragraphe | `node --test tests/bio.test.mjs` et `git diff data/candidats.json` |
| C12 | HTML de Wikipédia avec bandeau, ou bandeau déjà enregistré : la synchro ne l'écrit pas ; `check-data` échoue si on en remet un, en nommant le candidat | `node --test tests/bio.test.mjs` |
| C13 | Tableau ouvert : aucun bloc ne dépasse l'écran à 320, 375, 768 et 1280 px ; dernière colonne lisible en défilant le cadre. Le contrôle est rouge sur l'ancien CSS | `node scripts/verifier-rendu.mjs` |
| C14 | Périmètre : `francevote.json`, mesures, statuts et ordre des candidats intacts ; dans `candidats.json`, seules cinq biographies changent | `git diff --stat main` et `git diff data/candidats.json` |
| C15 | Pages régénérées ; tout est vert ; `check-data` reste sous 20 s (le hook coupe à 30 s) | `node scripts/build-site.mjs`, `node scripts/check-data.mjs`, `node --test tests/` |

## Limites

- **Toujours** : `check-data` et les tests verts avant chaque commit ; pages produites par `build-site` ; une
  décision `perdue` ou `verifiee` seulement après avoir ouvert l'adresse, ou sur un constat humain cité.
- **Demander d'abord** (noté pour Angelo, pas fait) : changer les déclencheurs ou permissions des workflows ;
  remplacer une source ; ajouter une dépendance.
- **Jamais** : modifier `francevote.json` ; retirer une position ; proposer une copie archivée par un tiers ;
  contourner une protection anti-robot ; commenter la disparition d'un document ; affaiblir un contrôle.

## Hors périmètre (reporté)

- Questionnaire, grille France-Vote, mesures, statuts, ordre des candidats, services tiers : exclus par la demande.
- **Lien vers une archive** (Wayback Machine) : utile au lecteur, mais c'est un service tiers.
- **Signaler les adresses mortes à France-Vote** : à faire par Angelo, le site ne corrige pas leurs données.
- **Remplacer une adresse renommée** par la nouvelle dans `candidats.json` : à la tâche du lundi.
- **Pages remplacées sans redirection** : les détecter demanderait de lire le contenu.
- **`tests/` n'est pas exécuté par la CI**, seulement par la porte locale de Kaizen. Ajouter l'étape à
  `verifier.yml` serait un renforcement simple, à décider à part.

## Risques

1. **Le robot de `main` tourne encore avec l'ancien code** : il peut réécrire les bandeaux avant la fusion, et il
   régénère les pages. Si `main` avance : l'intégrer, relancer le nettoyage et `build-site`, sans fusionner les
   pages à la main.
2. **Décision fausse** : déclarer perdu un document encore en ligne nuirait à un candidat. D'où une preuve écrite
   par adresse et la relecture d'Angelo dans la PR.
3. **Résultats différents depuis GitHub** : plus de 403 probables depuis ses serveurs. Sans effet sur l'affichage,
   mais le fichier automatique peut changer au premier passage.
4. **Pas de navigateur en local** : `npx playwright install chromium` échoue (`/opt/hermes/tools` non accessible en
   écriture) et l'installation dans `node_modules` (`PLAYWRIGHT_BROWSERS_PATH=0`) demande une autorisation que le mode
   headless ne peut pas donner. Sans elle, C13 n'est prouvé que par la CI de la PR, qui bloque, et le passage au
   rouge sur l'ancien CSS n'est pas constaté. Le compte rendu doit le dire.

## Questions ouvertes

Aucune bloquante. À relire en priorité par Angelo : les choix 1 (deux fichiers), 4 (contrôle hebdomadaire),
6 (forme compacte) et 13 (erreur plutôt qu'avertissement).

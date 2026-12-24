---
risk: routine
---

# Spec : chaque programme porte sa propre date — V1

Remplace la spec précédente (sources ouvrables, biographies, tableau mobile), livrée par la PR #35 et conservée
dans git.

## Objectif

Un électeur ouvre une fiche et veut savoir si ce qu'il lit est récent. Aujourd'hui il ne voit que la date générale
du site, renouvelée chaque jour par le robot : il peut croire qu'un programme vient d'être revu alors qu'il n'a pas
bougé depuis des semaines.

Le succès : chaque fiche dit quand **nous** avons modifié son programme pour la dernière fois, sans
laisser croire que c'est la date d'une annonce du candidat ; et cette date ne peut plus être oubliée.

## Faits

| Fait | Statut |
|---|---|
| Bandeau et pied de page affichent `veille.checkedAt`, à défaut `meta.contenuMisAJour` | **Lu** (`js/app.js`, `enTete`) |
| `meta.contenuMisAJour` (2026-12-21) est commune à tous. Elle sert à la Méthodo, au `dateModified` des fiches et au `lastmod` du sitemap | **Lu** |
| 35 candidats, dont 4 retirés (sans page publiée) | **Compté** |
| L'historique de `data/candidats.json` donne une date pour 34 candidats sur 35 | **Calculé** le 24/12/2026 |
| Quatre définitions du « changement » (brut ; sans la typographie ; puis sans les sources ; puis sans le thème) donnent les mêmes dates | **Calculé**, même passage |
| `verifier.yml` et `refresh-programmes.yml` récupèrent le dépôt sans historique | **Lu** : `actions/checkout` sans `fetch-depth` |
| La PR de `refresh-programmes.yml` n'embarque que `data/candidats.json` | **Lu** : `add-paths` |
| Le robot quotidien n'écrit ni mesures ni positions dans `candidats.json` (photos et biographies seulement) | **Lu** (`sync-wikipedia.mjs`) |
| Les tests `node --test tests/` ne sont lancés par aucun workflow | **Lu** ; dette, voir Hors périmètre |

## Choix tranchés (mode headless, à relire par Angelo)

1. **Deux champs par candidat**, placés juste après `programme` dans `data/candidats.json` :

   ```jsonc
   "programmeModifieLe": "2026-12-23",      // AAAA-MM-JJ, ou null si on ne sait pas : rien n'est affiché
   "programmeEmpreinte": "3f9a1c0b7e42"     // empreinte du contenu daté ; écrite par la commande, jamais à la main
   ```

   Dans ce fichier et pas ailleurs : un fichier séparé serait absent de la PR de `refresh-programmes.yml`.

2. **Ce qui compte comme un changement** : `propositions` (thème, titre, détail, source) et `positions` (enjeu,
   valeur, source). Une source remplacée compte : sinon « notre dernière modification » serait faux.

   | Ne compte pas | Pourquoi |
   |---|---|
   | Ordre des clés, des thèmes ou des mesures ; espaces, forme des apostrophes et des guillemets | mise en forme |
   | `bio`, `biographie`, photo, slogan, statut, liste `sources` | ce ne sont ni des mesures ni des positions |
   | `phares`, `programme` | choix et étiquette tirés des mesures. Effet visible : Xavier Bertrand est au 9 novembre, alors que ses phares ont été choisis le 24 |
   | Grille des 40 propositions (`francevote.json`, `positions-complementaires.json`) | tenue par France-Vote pour la plupart des candidats : compter nos seuls relevés créerait deux règles. La Méthodo le dit |

3. **Une empreinte plutôt qu'une comparaison avec git.** La CI n'a pas l'historique, et un contrôle qui se tait sans
   historique ne garantit rien. L'empreinte marche partout : poste, CI, copie du dossier.
   Trade-off : après une modification, il faut lancer une commande ; changer la date à la main ne suffit pas.
   **Limite** : une date changée à la main sans changement de contenu n'est pas détectée ; elle se voit dans la PR.

4. **Une commande, `node scripts/dater-programmes.mjs`** : date du jour et nouvelle empreinte pour les candidats dont
   le contenu a changé, et eux seuls ; elle affiche lesquels. Relancée, elle n'écrit rien. Un candidat nouveau est
   daté du jour s'il a au moins une mesure ou une position, sinon `null`.

5. **Initialisation : `--depuis-git`**, dans la même commande. Elle recalcule et affiche la date et le
   commit de tous les candidats, mais n'écrit que les champs absents : relancée, elle sert de vérification.
   Versions de `candidats.json` sur la branche principale (`--first-parent`), de la plus ancienne à la plus récente ;
   date = jour, à Paris, du commit où l'empreinte a changé pour la dernière fois. `null` dans deux cas :
   - contenu présent dès la première version du fichier et jamais modifié depuis (il peut être plus ancien) ;
   - contenu vide depuis toujours.

   Elle refuse un clone superficiel et un `candidats.json` dont les mesures diffèrent du dernier commit.

6. **Dates initiales attendues** (calculées le 24/12/2026 sur 244444b57, à retrouver par la commande) :

   | Date | Commit | Candidats |
   |---|---|---|
   | 2026-12-23 | 1b1f637d2 | attal, durif, glucksmann, le-pen, lisnard, melenchon, mikolajczak, polony, retailleau, villepin |
   | 2026-12-16 | 99d68a174 | philippe, rohou, roussel |
   | 2026-12-08 | 21c7e7670 | arthaud, becht, branco, dupont-aignan, egger, kazib, labib, mlekuz, philippot, riner, tondelier (retirée), zemmour |
   | 2026-11-30 | ae622383b | asselineau, batho, bouamrane (retiré), lalanne, mathieu |
   | 2026-11-24 | 488369983 | platret |
   | 2026-11-20 | ab75e35e8 | ruffin (retiré) |
   | 2026-11-09 | 5d6c014e8 | bertrand, cazeneuve (retiré) |
   | `null` | — | markovic : ni mesure ni position depuis l'origine |

   Recoupement : le commit 1b1f637d2 annonce « 10 candidats », soit les 10 de la première ligne.

7. **Affichage**, sous le titre « Le programme 2027 de … », même phrase pour tous :

   > Dernière modification de ce programme sur notre site : 23 décembre 2026. Ce n'est pas la date des annonces de
   > campagne. *Que veut dire cette date ?*

   - « Sur notre site » et la deuxième phrase évitent de lire une date d'annonce ou une vérification. Pas de « à
     jour », pas de « vérifié », pas de couleur ni d'alerte d'ancienneté : ce serait un jugement.
   - La phrase ne détaille pas ce que la date couvre : six fiches datées n'ont pas de bloc « En un coup d'œil », le
     citer serait faux pour elles. Le périmètre exact est dans la Méthodo.
   - `<time datetime>`, « 1er » pour le premier du mois, lien vers une nouvelle ancre de la Méthodo.
   - `null`, champ absent ou date illisible : la ligne n'existe pas. Aucun texte de remplacement.

8. **« Aujourd'hui » se calcule à Paris**, pour dater comme pour refuser le futur. En UTC, une date posée à 0 h 30 à
   Paris serait « dans le futur » pour la CI.

9. **`check-data`, pour tous les candidats, retirés compris** :

   | Cas | Résultat |
   |---|---|
   | Champ absent | erreur |
   | Empreinte différente du contenu | erreur |
   | Date dans le futur | erreur |
   | Date au mauvais format ou inexistante (30 février) | erreur |
   | Date `null` alors qu'il y a des mesures ou des positions | avertissement : c'est le cas « on ne sait pas », admis |

   Chaque erreur nomme le candidat ; une empreinte périmée ou absente donne la commande exacte à lancer.

10. **Le contrôle bloque au commit et en CI, pas à chaque modification.** Le hook d'édition relance `check-data` après
    chaque mesure modifiée : exiger la date à chaque fois ferait relancer la commande des dizaines de fois le lundi.
    Il passe donc `--edition-en-cours`, qui transforme **la seule erreur d'empreinte périmée** en avertissement. Les
    autres erreurs restent bloquantes, le hook de commit et la CI n'utilisent pas cette option.

11. **`refresh-programmes.mjs`** date un candidat seulement si la réponse a changé son contenu : ni un échec, ni une
    réponse identique ou seulement remise en forme. `meta.contenuMisAJour` garde son sens (dernier passage).

12. **Méthodo** :
    - nouvelle rubrique « La date du programme » (ancre stable `date-programme`) dans « Comment lire une fiche » : ce
      que la date couvre (mesures, « En un coup d'œil »), ce qu'elle ne couvre pas (grille des 40), pourquoi elle manque parfois, et les trois dates du site :

      | Date | Ce qu'elle dit |
      |---|---|
      | Sur une fiche | nous avons modifié les mesures ou le résumé de ce candidat |
      | « Dernière recherche de nouvelles annonces », dans « Les mises à jour » | dernier passage de la mise à jour hebdomadaire |
      | En haut et en bas de chaque page | veille quotidienne du robot : liste des candidats, pas les programmes |

    - une date ancienne veut dire que nous n'avons rien modifié depuis, pas que le candidat n'a rien annoncé ;
    - une fiche peut porter une date plus récente que la dernière recherche : la relecture et la mise en ligne prennent
      parfois quelques jours. Sans cette phrase, « 21 décembre » et dix fiches au « 23 » sembleraient se contredire ;
    - « Programmes vérifiés le … » devient « Dernière recherche de nouvelles annonces : … » ;
    - « Le site n'enregistre pas la date de chaque mesure. Il ne mesure donc pas la fraîcheur d'un programme. » reste
      vrai pour les mesures ; la phrase renvoie à la nouvelle date.

13. **Écart assumé entre les dates initiales et les suivantes.** Les premières sont celles de la mise en ligne
    (fusion) ; les suivantes, celles du jour où la modification est écrite, quelques jours avant si la relecture dure.
    La date n'annonce donc jamais plus récent que la réalité. La dernière recherche reste datée du 21 décembre :
    `contenuMisAJour` n'est pas modifié pour masquer l'écart.

## Commandes

```bash
node scripts/dater-programmes.mjs               # date les programmes modifiés
node scripts/dater-programmes.mjs --depuis-git  # première fois : date depuis l'historique
node scripts/check-data.mjs                     # données
node --test tests/                              # tests
node scripts/build-site.mjs                     # pages
node scripts/verifier-rendu.mjs --rapide        # rendu (Playwright : absent en local, lancé par la CI sur la PR)
```

## Structure et style

- `scripts/lib-dates.mjs` : fonctions pures. `scripts/dater-programmes.mjs` : fichiers et git.
- `tests/dates.test.mjs` : `node:test`, comme les autres.
- Noms, commentaires et messages en français. Exemple de message attendu :

  ```
  bertrand : mesures ou positions modifiées sans nouvelle date (lancer node scripts/dater-programmes.mjs)
  ```

## Stratégie de test

- Pur : empreinte, datation, historique et contrôle, sur des candidats fictifs et un jour fixé.
- De bout en bout, dans une copie temporaire du projet : `check-data`, la commande, et `refresh-programmes.mjs` avec un
  faux SDK local (aucun appel réseau).
- Rendu : `js/app.js` exécuté par `valeursCalculees`, avec des dates fictives.
- Aucun test ne fige une date réelle : elles changeront chaque lundi.

## Critères de réussite

| # | Critère | Vérification |
|---|---|---|
| C1 | Les 35 candidats portent les deux champs ; les dates sont celles du choix 6 | `node scripts/dater-programmes.mjs --depuis-git` (affiche date et commit) ; comparaison avec le tableau |
| C2 | Historique : dernier changement retenu ; mise en forme et biographie ignorées ; cas indécidables à `null` ; clone superficiel refusé | `node --test tests/dates.test.mjs` |
| C3 | Modifier, ajouter, retirer une mesure, ou changer une position ou une source sans dater : `check-data` échoue, nomme le candidat et donne la commande. Après la commande, il passe | idem, de bout en bout |
| C4 | Date de demain à Paris refusée, date du jour acceptée, y compris entre 0 h et 2 h à Paris | idem |
| C5 | Changer l'ordre, une espace, une apostrophe, la biographie ou les phares ne demande pas de date | idem |
| C6 | La commande ne date que les candidats modifiés ; un second passage n'écrit rien | idem |
| C7 | `refresh-programmes.mjs` : candidat modifié daté du jour ; réponse identique et échec non datés ; `check-data` passe ensuite sur ces dates | idem, faux SDK |
| C8 | Toute fiche publiée datée affiche la phrase du choix 7 sous le titre du programme, identique à la date près ; sans date, rien | idem, rendu de toutes les fiches |
| C9 | La Méthodo distingue les trois dates et explique qu'une fiche puisse être plus récente que la dernière recherche ; l'ancre `date-programme` existe et le lien de la fiche y mène | idem ; `node scripts/build-site.mjs` |
| C10 | Le hook d'édition ne bloque pas pour une date en attente ; le hook de commit bloque | idem |
| C11 | README et CLAUDE.md disent quand et comment dater | relecture |
| C12 | Mesures, positions et grille inchangées : `data/candidats.json` ne gagne que les deux champs | `git diff origin/main -- data/` : lignes ajoutées seulement, deux par candidat (la branche locale `main` est en retard, ne pas s'en servir) |
| C13 | Tout est vert, pages régénérées | `node scripts/check-data.mjs` ; `node --test tests/` ; un second `build-site` ne change rien |
| C14 | La phrase tient sur un écran de 320 px sans déborder | `node scripts/verifier-rendu.mjs`, en CI sur la PR ; en local seulement si Playwright est présent |

## Limites d'action

- **Toujours** : branche dédiée, `check-data` et tests verts avant chaque commit, français avec accents.
- **À demander** : nouvelle dépendance, changement d'un workflow.
- **Jamais** : modifier une mesure, une position ou la grille ; écrire une date devinée ; éditer une page générée à la
  main ; affaiblir un contrôle existant.

## Risques

1. **PR de programmes ouverte avant cette livraison.** Fusionnée sur un contrôle déjà vert, sans mise à jour de sa
   branche, elle ferait échouer `check-data` sur `main` et bloquerait le robot quotidien, parrainages compris.
   **Avant de fusionner cette livraison** : vérifier les PR de programmes ouvertes. Si le cas arrive, la commande répare.
2. **Deux PR qui modifient le même candidat** : conflit git sur l'empreinte. Résoudre les mesures, garder l'une des
   deux empreintes, puis lancer la commande.
3. **Modification datée puis annulée en relecture** : le contenu est revenu à celui de `main`, mais la commande
   laisserait la date du jour. Reprendre la date et l'empreinte de `main` pour ce candidat ; le README le dit.
4. **`.claude/skills/` est refusé en écriture en mode headless** (constaté à la livraison précédente). La procédure vit
   donc dans README et CLAUDE.md ; le texte pour `maj-programme` et `ajouter-candidat` ira dans le compte rendu si le
   refus se répète. En attendant, le hook de commit rattrape l'oubli.
5. **Playwright absent en local** : C14 dépendra de la CI.

## Hors périmètre

- Date par mesure ; modification des mesures ou de la grille France-Vote (exclus par la demande).
- Date sur les cartes, le comparateur, les pages thème et les statistiques : à voir après retour des lecteurs.
- Libellé du bandeau et du pied de page (« Mis à jour le … ») : la Méthodo l'explique. Le renommer, par exemple en
  « Veille du … », serait plus clair, mais touche toutes les pages.
- `dateModified` des fiches et `lastmod` du sitemap, qui gardent la date commune. Ils décrivent la page entière
  (biographie, grille et parrainages compris) : la date du programme y serait fausse aussi. À traiter à part.
- Date de la grille relevée par le site (`positions-complementaires.json`).
- Lancer `node --test tests/` en CI : dette réelle, changement de workflow à décider par Angelo.

## Questions ouvertes

Aucune ne bloque. À confirmer à la relecture : le libellé (choix 7).

---
risk: routine
---

# Spec : un accueil qui ne met personne en avant, et des retraits documentés — V1

Remplace la spec précédente (date de chaque programme), livrée par la PR #36 et conservée dans git.

## Objectif

Un électeur ouvre l'accueil sur son téléphone. Le site se dit neutre, mais sa rubrique « Les duels » montre six
personnes, dont l'une cinq fois. Rien de fixe ne lui dit combien de personnes sont comparées. Et la liste des anciens
prétendants mentionne un soutien pour certains, rien pour les autres, sans source.

Le succès : aucune personne n'a plus de place qu'une autre dans les duels, l'étendue du comparatif se lit dès le
premier écran, et chaque ancien prétendant a droit au même traitement, sourcé.

## Faits

| Fait | Statut |
|---|---|
| `blocDuelsPopulaires` prend les 8 paires qui réunissent le plus de mesures | **Lu** (`js/app.js`) |
| 31 candidats actifs ; 26 ont au moins 3 mesures, donc une page de duel : 325 duels. Sans page de duel : Bertrand, Durif, Markovic, Mathieu, Mlekuz | **Calculé** sur les données du 24/12/2026 |
| Le nombre en lice n'est que dans le bandeau animé, et dans l'en-tête à partir de 1000 px | **Lu** (`css/style.css`) |
| `blocRetires` sert à l'accueil **et** à la page `candidats/` | **Lu** |
| Les pages sont régénérées par le robot deux fois par jour, au plus tôt à 6 h 17 et 19 h 23 à Paris (heure d'hiver), parfois avec des heures de retard | **Lu** (`sync.yml`) |
| Les retraits (onze personnes) | **Recherchés** le 24/12/2026 : `tasks/retraits-recherche.md` |
| Avant ce lot : 212 tests verts, en 31 s | **Mesuré** |
| Playwright absent de ce poste | **Constaté** |

## Choix tranchés (mode headless, à relire par Angelo)

### Les duels de l'accueil

1. **Tout le monde, chaque jour : 13 duels pour 26 personnes.** Chacune apparaît exactement une fois par jour.

   | Option | Sur mobile | Équité |
   |---|---|---|
   | **Retenue : tous, chaque jour** | 13 cartes au lieu de 8, soit environ 380 px de plus (estimé d'après le CSS), sous la boussole | exacte chaque jour, même si la liste change le lundi |
   | Écartée : 6 duels par jour, en rotation | plus court | seulement en fin de cycle ; chaque nouvelle personne à 3 mesures la casse en cours de route |

2. **La rotation porte sur les paires et sur l'ordre.** Méthode du tournoi toutes rondes (algorithme dans le plan).
   Vérifié par prototype sur les 26 personnes : les 325 duels passent en 25 jours, sans répétition d'un jour à l'autre ;
   sur un cycle complet (650 jours), chaque duel sort 26 fois et chaque personne occupe chaque place aussi souvent.
   Du 24 décembre au 10 avril (108 jours), chacune ouvre la liste entre 7 et 9 fois.

3. **Aucun critère politique, même caché.** Les personnes entrent dans la rotation triées par identifiant, jamais par bord
   ni par nombre de mesures. Le seuil de 3 mesures n'est pas un choix de cette rubrique : c'est la condition d'existence
   d'une page de duel. Il est écrit sur place. Dans une carte, l'ordre des deux noms reste celui de la page de duel.

4. **Nombre impair : une personne au repos, différente chaque jour.** Sur un cycle, chacune se repose autant. La phrase
   sur place le dit alors. Moins de deux personnes : pas de liste, le lien vers le comparateur reste.

5. **Le jour est celui de Paris**, pour un visiteur de Nouméa comme pour le robot (en UTC). Calcul dans le code, sans
   fichier ni appel réseau.
   **Limite** : entre minuit et le passage du robot, la page générée porte les duels de la veille ; le navigateur les
   remplace au chargement. La date est donc écrite dans la rubrique : sans JavaScript, on lit les duels d'un jour nommé,
   jamais une fausse promesse.

6. **Texte sur place**, avant les cartes (nombres calculés) :

   > Duels du 24 décembre 2026. Chacune des 26 personnes qui ont au moins trois mesures sourcées y figure une fois ; les
   > paires et leur ordre changent chaque jour, selon la date seule. *Comment ça marche ?* (lien vers la Méthodo)

   Puis un bouton **« Choisir moi-même deux noms »** vers `comparer/`, le comparateur existant, qui propose les 31.
   Un simple lien : il marche sans JavaScript et n'ajoute pas un second outil de sélection.

7. **Méthodo**, « Les pages de duel » : règle, seuil, jour de Paris, repos, et lien vers le comparateur pour les personnes
   sans page de duel. Nouvelle ancre stable `duels`, ajoutée à `ANCRES_METHODO` et au commentaire des ancres.

### Le nombre en lice

8. **Dans la phrase d'introduction**, sans ligne ajoutée : « Les programmes des **31 candidats en lice** pour l'élection
   présidentielle 2027, mesure par mesure, avec les sources. » Texte ordinaire, présent dans la page générée, lu par les
   lecteurs d'écran. Le bandeau reste.
9. **Une seule fonction pour ce nombre**, `nbEnLice()`, partagée avec l'en-tête. Une fois la liste officielle publiée, c'est
   elle qui fait foi : la fonction rend son effectif, même si un officiel n'a pas encore de fiche. Le bandeau garde
   « N candidats déclarés », un autre nombre, à côté de l'effectif officiel qu'il affiche déjà.

### Les retraits

10. **Un format structuré remplace la note libre**, où « soutient X » passait sans source :

    ```jsonc
    {
      "nom": "Karim Bouamrane", "parti": "Parti socialiste",
      "motif": "retrait",               // retrait (annoncé) | primaire (arrêtée par le résultat) | sans-annonce
      "retrait": "2026-12-03",          // AAAA-MM-JJ, ou null si le jour n'est pas établi ; toujours null pour sans-annonce
      "sources": [ { "titre": "…", "editeur": "Public Sénat", "date": "2026-12-03", "url": "https://…" } ],
      "ralliement": {                   // ou null : cherché, rien trouvé
        "a": "Raphaël Glucksmann",
        "source": { "titre": "…", "editeur": "…", "date": "2026-12-03", "url": "https://…" }
      },
      "verifieLe": "2026-12-24"         // jour de la dernière recherche
    }
    ```

11. **Ce qui compte comme ralliement**, avec la même règle pour les onze. Le jour de son retrait (ou du résultat de la primaire) ou
    après, la personne :
    - annonce elle-même qu'elle soutient une candidature ou votera pour elle, sans faire dépendre ce soutien d'une condition
      et sans se limiter au second tour ;
    - ou exerce une fonction nommée dans la campagne d'une candidature (porte-parole, comité politique).

    Ne comptent pas : le vote de son parti, un engagement pris avant une primaire, un « rapprochement » prêté par la
    presse, ni **un simple souhait de victoire**. Olivier Faure et François Ruffin en ont tous deux exprimé un : il ne
    peut pas compter pour l'un et pas pour l'autre. Pour Olivier Faure, c'est sa place au comité politique qui compte.
    Pour le motif `sans-annonce`, ou si le jour n'est pas établi, la règle s'applique sans borne de date.

    Une attente, une exigence ou une critique exprimée à côté du soutien ne l'annule pas ; un soutien qui dépend d'une
    condition ne compte pas. La même lecture vaut pour les cas proches :
    - Emmanuel Maurel (« loyal et exigeant », le 11 octobre) : une exigence, pas une condition ; sa fonction de porte-parole
      suffit de toute façon ;
    - Clémentine Autain : des critiques, et un soutien annoncé ;
    - Bernard Cazeneuve : soutien annoncé le 18 décembre, sans condition rapportée par LCP ni franceinfo. Sa lettre du 23
      décembre dit que « l'aide proposée n'aura d'utilité que si elle rencontre l'aspiration du candidat […] à s'inscrire sur
      un chemin de réalisme et de crédibilité » : lu comme une attente sur l'utilité de cette aide, pas comme un soutien
      suspendu. Soutien gardé par décision d'Angelo, 24/12/2026 ;
    - Ségolène Royal : sa phrase du 11 octobre applique la charte signée avant la primaire, donc un engagement antérieur,
      exclu ; la suite (« Si ça dérive vers le macronisme […], ce sera sans moi », rapporté le 13 octobre) est une condition.
      Donc `null`.

12. **Affichage, même gabarit pour les onze** ; chaque source est un lien nommé par son éditeur et sa date :

    | Cas | Texte |
    |---|---|
    | `retrait`, jour connu | retrait le 3 décembre 2026 |
    | `primaire`, jour connu | fin de candidature le 11 octobre 2026, à l'issue d'une primaire |
    | `retrait` ou `primaire`, jour `null` | jour du retrait non établi |
    | `sans-annonce` | aucune annonce de retrait trouvée |
    | ralliement | soutient Raphaël Glucksmann |
    | sans ralliement | aucun ralliement annoncé à notre connaissance |

    Sous la liste : « Dernière recherche : … » (la plus ancienne des dates `verifieLe`), avec un lien vers la Méthodo.
    Le titre devient **« Ils ne sont plus en lice »** : « Ils se sont retirés » serait faux pour les quatre battus à une
    primaire.

13. **Un jour reste absent**, comme le veut la demande pour une date incertaine : Bernard Cazeneuve, `sans-annonce`. Le
    18 décembre est le jour de son soutien. Yaël Braun-Pivet, sans candidature ni retrait trouvés, passe dans « Pourraient se
    déclarer » (décision d'Angelo, 24/12/2026).

    Mise à jour en construction (T4) : pour Lydie Massard, une source ouvrable a été trouvée. Toute l'Europe (18 décembre
    2026) écrit qu'elle « s'est finalement retirée de la course le 9 septembre 2026 ». Le jour est donc affiché avec cette
    source, et l'exception prévue à la règle « source ouverte » n'a plus lieu d'être. Réserve : source secondaire ; les deux
    articles de presse régionale du même jour refusent l'accès automatique et n'ont pas été lus.

14. **`check-data`** :

    | Cas | Résultat |
    |---|---|
    | Ralliement sans nom, sans source, ou avec une source sans titre, éditeur, date ou page précise | erreur |
    | Retrait sans aucune source | erreur |
    | Champ `ralliement` absent (au lieu de `null`), motif inconnu, `verifieLe` absent | erreur |
    | Motif `sans-annonce` avec un jour de retrait | erreur |
    | Champ inconnu, dont l'ancienne `note` | erreur, avec le format attendu |
    | Date illisible, inexistante, future (jour de Paris) ou source antérieure à 2025 | erreur |
    | Source d'un ralliement antérieure au jour du retrait | erreur : un soutien antérieur n'est pas un ralliement |
    | Personne encore en lice dans `candidats` (statut autre que « retiré ») | erreur |
    | Personne présente deux fois dans `retires` | erreur |
    | Personne soutenue qui n'est plus candidate | avertissement |
    | « Aucun ralliement » vérifié il y a plus de 30 jours | avertissement |
    | Candidat au statut « retiré » absent de la liste | avertissement |

    Chaque message nomme la personne. Les erreurs ne dépendent que de `retires` et du `statut` des candidats, qu'aucun robot
    quotidien n'écrit : il ne peut pas se bloquer tout seul.

15. **Les sources des retraits entrent dans le contrôle des adresses du lundi** (`inventaire`) et s'affichent par
    `sourceHtml`, comme les autres : un article disparu est signalé, puis cité sans lien.

16. **Méthodo**, « Un candidat se retire » : la définition du ralliement, le sens de « à notre connaissance », et le fait
    qu'un jour incertain n'est pas affiché.

## Commandes

```bash
node scripts/check-data.mjs                     # données
node --test tests/                              # tests
node --test tests/accueil.test.mjs              # duels et nombre en lice
node --test tests/retraits.test.mjs             # retraits
node scripts/build-site.mjs                     # pages
node scripts/verifier-rendu.mjs --rapide        # rendu (Playwright : absent ici, lancé par la CI sur la PR)
```

## Structure et style

- `js/app.js` : rotation, accueil, Méthodo. `scripts/lib-retraits.mjs` : règle des retraits, fonctions pures.
- `tests/accueil.test.mjs`, `tests/retraits.test.mjs` : `node:test`, comme les autres.
- Noms, commentaires et messages en français. Exemple de message attendu :

  ```
  retrait de Marine Tondelier : ralliement sans source précise et datée (voir README, « Documenter un retrait »)
  ```

## Stratégie de test

- Rotation : la vraie fonction de `js/app.js`, sur 2 à 31 personnes, cycles complets, et sur les données du site.
- Règle des retraits : fonction pure, un cas par ligne du choix 14, puis `check-data` dans une copie temporaire du projet.
- Rendu : `js/app.js` dans un DOM simulé, avec données fictives (nombre impair, liste officielle publiée, zéro retrait).
- Mise en page réelle : `verifier-rendu.mjs`, en CI.
- Aucun test ne fige un nombre de candidats ni un nom : ils changent chaque semaine.

## Critères de réussite

| # | Critère | Vérification |
|---|---|---|
| C1 | Un même jour, personne n'apparaît deux fois ; toutes les personnes qui ont une page de duel sont là (toutes sauf une si leur nombre est impair) | `node --test tests/accueil.test.mjs`, 2 à 31 personnes |
| C2 | Sur un cycle complet : même nombre de passages, même répartition des places, chaque duel aussi souvent. L'égalité à la première place sur une période courte est mesurée (choix 2), pas exigée : elle varie avec le nombre de personnes | idem |
| C3 | Le résultat ne dépend ni de l'ordre du fichier, ni du bord, ni du nombre de mesures au-delà du seuil | idem : données mélangées, bords et mesures changés |
| C4 | Même instant, fuseaux différents : même résultat ; il change à minuit à Paris, été comme hiver | idem, trois valeurs de `TZ` |
| C5 | Page générée et navigateur : mêmes duels pour un même jour ; la date est affichée | idem (jour relu dans la page) ; `node scripts/verifier-rendu.mjs` en CI |
| C6 | Chaque lien de duel mène à une page générée ; le bouton mène à `comparer/`, y compris sans JavaScript | idem, après `build-site` |
| C7 | La phrase de règle est sur place et reste vraie si le nombre est impair ; la Méthodo dit la même chose ; l'ancre `duels` existe | idem ; `node scripts/build-site.mjs` |
| C8 | Le nombre en lice est du texte fixe dans l'introduction, hors du bandeau, et suit les données et la liste officielle | idem |
| C9 | À 375 × 667 px, animations désactivées : nombre visible en entier sans défiler | `node scripts/verifier-rendu.mjs`, en CI |
| C10 | Les onze ont le même gabarit et au moins une source en lien, sur l'accueil et sur `candidats/` ; sans ralliement, la formule exacte du choix 12 | `node --test tests/retraits.test.mjs` |
| C11 | `check-data` refuse un ralliement sans source, et chaque autre erreur du choix 14 | idem, dont de bout en bout |
| C12 | Chaque source des retraits a été rouverte et dit ce que le site lui fait dire | relecture par l'agent `verificateur-sources` ; résultat noté dans `tasks/todo.md` |
| C13 | Les sources des retraits sont dans l'inventaire des adresses | `node --test tests/liens.test.mjs` |
| C14 | Mesures, positions, statuts et ordre des cartes inchangés ; aucune date de programme à refaire | `git diff origin/main -- data/` ne touche que `retires` et `pressentis` ; `node scripts/dater-programmes.mjs` n'écrit rien |
| C15 | Tout est vert, pages régénérées | `node scripts/check-data.mjs` ; `node --test tests/` ; second `build-site` le même jour sans différence |

## Limites d'action

- **Toujours** : branche dédiée, `check-data` et tests verts avant chaque commit, français avec accents, source ouverte
  avant d'écrire une donnée.
- **À demander** : nouvelle dépendance, changement d'un workflow, suppression d'une personne de la liste.
- **Jamais** : modifier une mesure, une position, un statut ou l'ordre des cartes ; déduire un ralliement ; écrire une date
  supposée ; éditer une page générée à la main ; affaiblir un contrôle existant.

## Risques

1. **Les positions bougent.** Ségolène Royal pourrait annoncer un soutien d'un jour à l'autre ; François Ruffin a annoncé
   consulter ses soutiens avant Noël, sans résultat trouvé au 24 décembre 2026. La recherche est à refaire
   juste avant d'écrire les données ; la date de recherche est affichée et un rappel arrive après 30 jours.
2. **L'accueil s'allonge** d'environ 380 px sur mobile, loin sous la liste des candidats. Assumé (choix 1).
3. **375 px non mesurable ici.** D'après le CSS, l'introduction commence vers 350 px de haut, dans un écran de 667. À
   confirmer par la CI ; un échec y bloque la PR.
4. **Presse qui refuse les robots** : certaines sources peuvent rester « non vérifiables » au contrôle du lundi.
5. **`.claude/skills/maj-programme`** décrit l'ancien ajout dans `retires`, et l'écriture y était refusée à la livraison
   précédente. Le message de `check-data` donne le format ; le texte exact ira dans le compte rendu si le refus se répète.
6. **`origin/main` n'a pas été actualisé** pendant la conception (accès réseau de git non autorisé). À vérifier avant la PR.

## Hors périmètre

- Mesures, positions, statuts, ordre des cartes, questionnaire, sondage, mesure d'audience (exclus par la demande).
- Seuil de 3 mesures pour une page de duel.
- Étiquette de parti des anciens prétendants : Ségolène Royal est notée « Divers gauche », des sources la donnent PS.
- Liste « Pourraient se déclarer » (`pressentis`), sans source elle non plus : même travail à faire, dans un autre lot.
- Vocabulaire après le 1er tour (« en lice ») : à revoir avec le reste du site avant le scrutin.
- Lancer `node --test tests/` en CI : dette connue, changement de workflow à décider par Angelo.

## Questions ouvertes

Aucune ne bloque la construction.

1. **Yaël Braun-Pivet** : tranché par Angelo le 24/12/2026, elle passe dans « Pourraient se déclarer ».
2. **Titre « Ils ne sont plus en lice »** : à confirmer à la relecture.

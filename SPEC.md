---
risk: routine
---

# Spec : graphique, comparateur, ordre et Méthodo, la même présentation pour tous — V1

Remplace la spec précédente (accueil équitable et retraits documentés), livrée par la PR #37 et conservée dans git.

## Objectif

Un électeur compare des candidats, le plus souvent sur son téléphone. Aujourd'hui, la page lui laisse quatre raisons de
douter : cinq points sans nom sur le graphique, des colonnes de largeurs différentes, un ordre qui n'est pas expliqué, et
une Méthodo qui ne décrit pas les sources qu'il trouve.

Le succès : aucune différence de présentation entre candidats sans règle écrite, et un texte que les données confirment.

## Faits

| Fait | Statut |
|---|---|
| 14 candidats placés sur la boussole ; un nom sans place est abandonné sans rien dire (`placer`, dans `svgBoussole`) | **Lu** (`js/app.js`) |
| Le dessin mesure environ 246 px de large à 320 px, 301 à 375, 460 au plus | **Calculé** d'après le CSS, pas mesuré dans un navigateur |
| À une taille lisible (12 px), les 14 noms ne tiennent pas à 320 px, ni en unités équivalentes à 375 px | **Prototype** du 24/12/2026 : recherche épuisée sans solution, sur les emplacements essayés |
| Sur un dessin de 460 px, les 14 noms tiennent, avec des noms de 12,9 px | **Prototype**, largeur de texte estimée avec prudence |
| À cette taille, tous les noms tiennent encore 19 fois sur 20 avec 16 candidats placés, 12 fois avec 18, 5 fois avec 24. Avec des noms de 16 px : 9, 4 et 0 fois | **Prototype**, positions fictives |
| Candidats mis en avant, à 12 px sur un dessin de 246 px : un seul tient toujours (14 sur 14) ; deux, 87 paires sur 91 ; quatre, 271 groupes sur 334 testés. Les trois zones de loupe tiennent | **Prototype** |
| Les libellés d'axes font environ 8 px à 320 px | **Calculé** |
| Les trois tableaux du comparateur laissent le navigateur choisir les largeurs | **Lu** (`css/style.css`, `.matrice`) |
| L'ordre du fichier sert aussi à l'adresse des duels, aux égalités (date d'annonce, parrainages, proximité), à « Aucun parrainage publié » et, recopié, à `build-site.mjs` | **Lu** |
| L'ordre alphabétique change l'adresse de 19 pages de duel sur 325 ; 36 duels opposent deux candidats d'un même bord | **Calculé** |
| Candidats en lice : 421 positions France-Vote sourcées, dont 134 d'avant 2025 (la plus ancienne : 1998), aucune sans date | **Calculé** sur `data/francevote.json` du 23/12/2026 |
| En comptant les candidats retirés : 472 positions, dont 143 d'avant 2025 (la demande disait « au moins 141 ») | **Calculé** |
| 18 positions relevées par le site : 15 de 2026, 3 sans date (site de campagne de Francis Lalanne). La Méthodo dit pourtant « Une source sans date n'est pas acceptée » | **Calculé** |
| Les mesures et les résumés « en un coup d'œil » n'ont pas de date de source dans les données, seulement une adresse. Les 10 mesures de Francis Lalanne viennent de la même page sans date que ses positions | **Lu** |
| Quand un résumé manque, le comparateur affiche la position de France-Vote : 6 cases reposent sur une source d'avant 2025 | **Calculé** |
| Le robot lance `check-data` avant `build-site`, et la CI ne lance pas `node --test` | **Lu** (`.github/workflows/`) |
| Avant ce lot : 272 tests verts ; `check-data` vert, avec 4 avertissements | **Mesuré** |
| Playwright n'est pas une dépendance du projet : la CI l'installe | **Lu** |

## Choix tranchés (mode headless, à relire par Angelo)

### Le graphique

1. **Tous les noms ou aucun, selon la largeur réelle du dessin.**

   | Largeur du dessin | Sans action du lecteur | Exemples d'écran |
   |---|---|---|
   | moins de 430 px | aucun nom | 320, 375, 390 px |
   | 430 px ou plus | tous les noms, reliés à leur point par un trait s'ils en sont éloignés | 768, 1280 px |

   | Option écartée | Pourquoi |
   |---|---|
   | Tous les noms sur téléphone | ils ne tiennent pas à une taille lisible (prototype) |
   | Initiales dans des points agrandis, avec légende | ce ne sont pas des noms, et des points deux fois plus grands s'écartent davantage de leur vraie position |

   Conséquence assumée : sur téléphone, il faut toucher un point ou ouvrir la liste pour lire un nom. Le seuil de 430 px
   garde des noms de 12 px au moins, assez petits pour laisser de la place à d'autres candidats.

2. **L'invariant est dans le calcul.** Le placement rend tous les noms ou une liste vide, jamais une partie. Si de nouveaux
   candidats rendent le dessin trop dense, plus aucun nom n'est affiché, à aucune largeur. La recherche est bornée par un
   nombre d'essais, pas par une durée : page générée et navigateur donnent le même dessin.
3. **La page le dit**, juste sous le dessin, quand les noms sont masqués :

   > Noms masqués pour tous, faute de place. Touchez un point, ou ouvrez la liste des 14 candidats placés.

   Le seuil est une règle CSS sur la largeur du dessin (*container query*) : il marche sans JavaScript. Un navigateur qui
   ne la connaît pas n'affiche aucun nom, jamais une partie.
4. **Après une action** : le candidat choisi est nommé dans le dessin et dans le panneau. Son point est marqué par un
   contour, sans grossir : les autres points et les autres noms ne bougent pas et ne disparaissent pas (choix 29). Les points s'estompent, pas les
   noms. La loupe, ouverte par le lecteur, nomme les candidats de la zone à toutes les largeurs : tous, ou aucun s'ils ne
   tiennent pas (le panneau les liste déjà).
5. **Lisibilité** : noms de 12 px au moins et libellés d'axes de 11 px au moins, à l'écran, dès 320 px.
6. **Même composant, même règle** sur `candidats/` et `statistiques/`. Sur une fiche et dans le comparateur, seuls les
   candidats de la page sont mis en avant : c'est leur sujet. Une fiche nomme le sien (vérifié pour les 14 candidats
   placés ; si un jour il ne tient plus, la page le dit). Dans le comparateur, les
   deux à quatre noms sont tous dans le dessin, ou aucun ; dans tous les cas, ils sont listés juste dessous avec la couleur
   de leur point.

### Le comparateur

7. **Largeurs égales par construction**, dans les trois tableaux (« En un coup d'œil », « En chiffres », les 40 propositions,
   bloc replié compris) : `table-layout: fixed`, une première colonne de largeur fixe, les autres à parts égales. Classe
   dédiée : `.matrice` sert aussi à d'autres pages.
8. **Largeur minimale par candidat**, la même pour tous, assez grande pour « Opposition nette ↗ 2022 » et pour l'en-tête
   « Dupont-Aignan ». Au-delà de l'écran, le tableau défile dans son cadre, avec la première colonne fixe, comme aujourd'hui.
9. **Les cartes « Thème par thème »** suivent la même exigence : le contrôle les mesure aussi.

### L'ordre

10. **La règle** : de la gauche vers la droite par bord politique, puis, dans un même bord, par ordre alphabétique du nom.
    Le nom est pris tel qu'il s'affiche, sans tenir compte des accents ni des majuscules ; à nom égal, le prénom départage.
    « de Villepin » est donc à D, « Le Pen » à L : aucune exception, chacun peut vérifier d'après ce qu'il lit.
11. **Une seule implémentation**, dans `js/app.js`. `build-site.mjs` la lit au lieu d'en garder une copie. Elle ne dépend
    pas de la langue du navigateur.
12. **Partout** : listes, tableaux, sélecteur, pied de page, données structurées, noms dans une carte de duel, et toutes les
    égalités (date d'annonce, parrainages, proximité). Les classements qui ont leur propre critère le gardent.
13. **Les colonnes du comparateur suivent aussi cet ordre**, et non plus celui des clics. Trade-off : un candidat ajouté peut
    s'insérer entre deux autres. En échange, un même choix donne la même page à tout le monde.
14. **Les anciennes adresses de duel restent valables.** Pour deux candidats d'un même bord, la page existe aux deux adresses,
    avec le même contenu ; `rel="canonical"` désigne la nouvelle, seule dans le plan du site. 36 pages de plus. Une simple
    page de redirection serait refusée par `check-data`, qui exige le bandeau du calendrier sur toutes les pages.
15. **Écrite là où l'ordre se voit**, par une phrase unique partagée : candidats par bord et liste de l'accueil, liste de la
    boussole, pages thème, tableau des statistiques, sélecteur du comparateur, Méthodo.

    > De la gauche vers la droite ; dans un même bord, par ordre alphabétique du nom.

### La Méthodo et l'âge des sources

16. **Trois provenances, trois phrases**, dans une rubrique « De quand datent les sources » (nouvelle ancre stable
    `dates-sources`). Les nombres sont calculés au rendu, jamais écrits :

    > - **Mesures et résumés « en un coup d'œil »** : relevés par le site, d'après une source qui les attribue au candidat
    >   pour 2027 : publiée depuis 2025, ou page de son programme 2027 sans date de publication. Ce point est vérifié à la
    >   lecture ; le site n'enregistre que l'adresse. Dans le comparateur, un résumé manquant est remplacé par la position
    >   correspondante de la grille, de France-Vote ou relevée par le site ; sa source peut être plus ancienne, ou ne pas être
    >   publiée.
    > - **Positions reprises de France-Vote** : France-Vote choisit ses sources, et certaines sont plus anciennes. Sur
    >   421 positions sourcées, 287 ont une source datée de 2025 ou après, 134 une source antérieure, la plus ancienne de
    >   1998. Le site les reprend telles quelles, et elles comptent dans les calculs. Une source ancienne montre ce qui
    >   était défendu à sa date ; elle ne prouve pas que le candidat le propose pour 2027.
    > - **Positions relevées par le site** : 18, dont 15 avec une source datée de 2025 ou après et 3 tirées d'une page de
    >   programme sans date de publication.

17. **Les phrases fausses sont corrigées** : `meta.regle` (`data/candidats.json`), « Une source sans date n'est pas
    acceptée », le refus des adresses d'élections passées (il ne vaut pas pour France-Vote) et la consigne de la rubrique
    « Signaler une erreur ». Une page sans date est admise seulement si elle présente le programme 2027 du candidat : c'est
    ce que montrent les données.
18. **« Depuis 2025 » plutôt que « 2025 ou 2026 »** : la seconde formule deviendrait fausse dès le 1er janvier 2027.
19. **L'année est visible à côté de chaque position datée**, pour tous et quel que soit son âge : aucune alerte ni couleur, ce
    serait un jugement. « Sans date » s'affiche pour une position de France-Vote ou relevée dont la source n'en a pas. Un
    résumé du site n'affiche rien : c'est le site qui n'a pas enregistré la date, la source en a peut-être une.

    | Endroit | Aujourd'hui | Après |
    |---|---|---|
    | Fiche | date complète | inchangé |
    | Comparateur, 40 propositions et « En un coup d'œil » | une flèche | la flèche et l'année |
    | « Qui pense quoi », axe fixe et autres questions | au survol seulement | l'année près du nom |
    | « Qui pense quoi », scène animée | après avoir touché un visage | une ligne « Sources d'avant 2025 : Roussel 2022, … » sous les visages |

    La scène animée n'a pas la place d'une année par visage : elle ne liste que les sources d'avant 2025, avec la même règle
    de date pour tous. Une source perdue garde son année.
20. **Le contrôle est dans `check-data`**, que lancent la CI, le robot et le hook de commit. Il rend la Méthodo avec les
    données du moment et la compare à un recomptage indépendant. Il ne lit pas la page sur le disque : elle date de la
    génération précédente, et chaque mise à jour de France-Vote bloquerait le robot.

    | Cas | Résultat |
    |---|---|
    | Un nombre ou une année de la rubrique diffère du recomptage | erreur |
    | Période de sources (« sources datées de 2025-2026 », « 2025 ou 2026 », « depuis 2025 »…) écrite hors d'un passage rattaché à une provenance, comme dans l'ancienne `meta.regle` | erreur, avec la phrase |
    | La même formule dans un texte que le site recopie (avertissement de France-Vote, titres des documents perdus) | aucune erreur : ce n'est pas notre texte |
    | Position relevée par le site avec une source d'avant 2025 | erreur, avec le candidat et la proposition |
    | France-Vote : plus de source ancienne, nouvelle source ancienne, source sans date | le texte s'adapte, aucune erreur |
    | France-Vote : date illisible | comptée comme « sans date », avertissement |

    Aucune donnée écrite par le robot ne peut donc le bloquer.

### Précisions apportées pendant la construction

21. **Mesuré dans un vrai navigateur** : Playwright a pu être installé sur ce poste (sans changer `package.json`). Les
    largeurs, les tailles et les chevauchements ne sont donc plus seulement estimés.
22. **Largeurs du comparateur** (choix 8) : 206 px au moins par candidat dès 720 px, assez pour « Opposition nette ↗ 2022 ».
    Sur téléphone, 160 px : une colonne entière tient à côté des libellés dès 320 px, et l'année passe sous la pastille. Une
    phrase invite à faire glisser le tableau, sinon rien ne montrerait la deuxième colonne à 320 px.
23. **Scène animée** (choix 19) : la ligne nomme aussi les sources sans date. Elle est placée sous le panneau
    d'information, pour ne jamais le pousser hors d'un petit écran ; `verifier-rendu` le contrôle.
24. **Loupe** : « Loupe ×N » sort du dessin et passe dans la barre au-dessus.
25. **Après le choix d'un candidat sur téléphone**, la phrase devient « Autres noms masqués, faute de place. »
26. **Fiche** : si le nom d'un candidat choisi en plus ne tient pas, celui de la fiche reste, et le panneau donne l'autre.
27. **Date d'une source de France-Vote** : c'est celle que France-Vote publie, et la Méthodo le dit. Un cas douteux connu :
    « 22 mesures pour 2022 » y est daté du 21 juillet 2026 (3 positions de Marine Le Pen). Le site affiche donc 2026 et
    compte ces positions parmi les récentes. À signaler à France-Vote, pas à corriger ici.
28. **Ordre** : la règle alphabétique vaut aussi pour les anciens prétendants et les personnes pressenties.

### Corrections après la revue

29. **Choisir un candidat n'enlève et ne déplace aucun nom déjà écrit.** Les noms de la page sont placés d'abord, puis figés ;
    celui du candidat choisi prend la place qui reste. S'il n'y en a pas, une phrase le dit :

    > Faute de place, le nom de Philippot n'est pas écrit dans le dessin : son point est entouré.

    Calculé sur toutes les paires comparées et chaque troisième candidat (1 092 cas) :

    | | Avant | Après |
    |---|---|---|
    | Les deux noms comparés disparaissent | 64 | 0 |
    | Un nom comparé change de place | 148 | 0 |
    | Aucun nom dans le dessin | 13 | 0 |
    | Le candidat choisi n'est pas nommé dans le dessin | 13, sans le dire | 128, et la page le dit |

    Trade-off : 64 de ces 128 noms tiendraient si l'on déplaçait les noms comparés. Écarté : un nom qui saute quand on
    touche un autre point fait perdre le fil, et le panneau nomme déjà le candidat choisi.
30. **Un nom qui manque mais que la page annonce n'est plus une erreur** de `verifier-rendu` : pour les candidats de la page,
    c'est un avertissement. Sinon, une mise à jour de France-Vote qui place d'autres candidats bloquerait la publication.
    Un nom qui manque sans être annoncé reste une erreur.
31. **L'invitation à faire glisser** s'affiche si, et seulement si, le tableau dépasse son cadre, selon le nombre de candidats.

## Commandes

```bash
node scripts/check-data.mjs                     # données, et texte de la Méthodo
node --test tests/                              # tous les tests (41 s mesurées avant ce lot)
node --test tests/ordre.test.mjs                # ordre et adresses de duel
node --test tests/dates-sources.test.mjs        # Méthodo, années, contrôle
node --test tests/comparateur.test.mjs          # colonnes
node --test tests/boussole.test.mjs             # graphique
node scripts/build-site.mjs                     # pages
node scripts/verifier-rendu.mjs --rapide        # rendu réel (Playwright : installé par la CI)
```

## Structure et style

- `js/app.js` : ordre, boussole, comparateur, Méthodo. `css/style.css` : largeurs, seuil des noms.
- `scripts/lib-periodes.mjs` : recomptage et contrôle du texte, fonctions pures appelées par `check-data.mjs`.
- Un fichier de test par sujet, `node:test`, comme les autres. Noms, commentaires et messages en français.

  ```
  Méthodo : « 120 positions d'avant 2025 » affichées, 134 dans les données (rubrique « De quand datent les sources »)
  ```

## Stratégie de test

- **Fonctions pures** : ordre et placement des noms sur des populations fictives (1 à 31 candidats, dessins trop denses) ;
  contrôle des périodes, un cas par ligne du choix 20.
- **DOM simulé** : `js/app.js` avec les vraies données, puis avec le fichier mélangé.
- **De bout en bout** : `check-data` dans une copie temporaire du projet, texte et données faussés tour à tour.
- **Navigateur** : largeurs, tailles et chevauchements réels, dans `verifier-rendu.mjs`, en CI.
- Aucun test ne fige un nombre de candidats, de positions, ni un nom.

## Critères de réussite

| # | Critère | Vérification |
|---|---|---|
| C1 | À 320, 375 et 1280 px, noms visibles sans action : tous ou aucun, sur l'accueil, `candidats/` et `statistiques/`, avec et sans JavaScript | `node scripts/verifier-rendu.mjs --rapide`, en CI |
| C2 | Le placement rend tous les noms ou aucun, sans chevauchement (nom, point, trait), de 1 à 31 candidats ; deux exécutions identiques | `node --test tests/boussole.test.mjs` |
| C3 | Données actuelles : les noms sont tous affichés à 768 et 1280 px ; quand ils sont masqués, la phrase du choix 3 est visible | idem pour le calcul ; `verifier-rendu` en CI |
| C4 | Noms ≥ 12 px et axes ≥ 11 px à l'écran, à 320, 375 et 1280 px ; rien de coupé ni superposé, loupe et candidat choisi compris | `node scripts/verifier-rendu.mjs --rapide`, en CI |
| C5 | 2, 3 et 4 candidats, à 320, 375, 768 et 1280 px : largeurs de colonne égales à 1 px près dans chaque tableau et dans les cartes, aucun contenu hors de sa case | idem |
| C6 | Les tableaux du comparateur ont une disposition fixe et des colonnes de candidats sans largeur propre | `node --test tests/comparateur.test.mjs` |
| C7 | Ordre conforme à la règle partout où il s'applique ; fichier de données mélangé : même ordre sur toutes les pages | `node --test tests/ordre.test.mjs` |
| C8 | La phrase de la règle est à chaque endroit du choix 15 ; « ordre du fichier » n'est plus affiché nulle part | idem |
| C9 | Chaque adresse de duel d'avant ce lot existe encore, avec le contenu et le `canonical` de la nouvelle ; plan du site sans doublon | idem, après `node scripts/build-site.mjs` |
| C10 | Les nombres de la Méthodo sont ceux des données, retirés exclus | `node --test tests/dates-sources.test.mjs` |
| C11 | `check-data` échoue si le texte et les données se contredisent, et passe dans chaque cas France-Vote du choix 20 | idem, dont de bout en bout |
| C12 | L'année est un texte visible, jamais un simple survol, près de chaque position d'avant 2025, sur la fiche, le comparateur et les pages thème (dans un bloc replié : dès qu'il est ouvert) | idem ; scène animée : `verifier-rendu` en CI |
| C13 | Mesures, positions, sources, biographies et `data/francevote.json` inchangés ; `.claude/` aussi | `git diff origin/main -- data/ .claude/` ne montre que `meta.regle` ; `node scripts/dater-programmes.mjs` n'écrit rien |
| C14 | Tout est vert, pages régénérées | `node scripts/check-data.mjs` ; `node --test tests/` ; second `build-site` le même jour sans différence |

## Limites d'action

- **Toujours** : `check-data` et tests verts avant chaque commit, test écrit et vu rouge d'abord, français avec accents.
- **À demander** : nouvelle dépendance, changement d'un workflow.
- **Jamais** : modifier une mesure, une position, une source ou une biographie ; toucher à `.claude/` ; éditer une page
  générée ; affaiblir un contrôle existant ; signaler une source ancienne par une couleur ou un adjectif.

## Risques

1. **Un seul navigateur mesuré** : Chromium, sur ce poste et en CI. Ni Safari ni Firefox. Sans *container queries*, les noms
   restent masqués pour tous.
2. **Les noms peuvent disparaître du grand écran** quand d'autres candidats atteindront 15 positions sourcées : le risque
   devient réel vers 18 candidats placés (voir les faits). C'est la règle « tous ou aucun » qui s'applique ; `verifier-rendu` le signale par un avertissement.
3. **À égalité de proximité, l'ordre affiché change** : aujourd'hui, seule la fiche de Gabriel Attal est touchée parmi les
   quatre plus proches (Bertrand passe devant Lisnard, tous deux à 81 %). Aucun pourcentage ne change.
4. **La ligne ajoutée à la scène animée** prend de la hauteur, jusqu'à sept noms pour une question. Mesuré
   dans Chromium : elle tient à l'écran à 360×640 et 375×667 tant qu'aucun visage n'est touché. À 320×568, la scène
   dépasse l'écran sur 6 thèmes sur 8 même sans cette ligne ; la ligne y est coupée, et le panneau donne l'année du visage touché.
5. **La règle 1 de CLAUDE.md** exige une source de 2025 ou 2026 pour toute position, ce que France-Vote ne respecte pas. La
   documentation le précisera sans changer la règle.
6. **`origin/main` n'a pas été actualisé** (commande refusée sur ce poste) : si le robot a publié entre-temps, régénérer les
   pages après la fusion de `main`.

## Hors périmètre

- Mesures, positions, sources, biographies, données France-Vote, questionnaire, `.claude/` (exclus par la demande).
- Exclure les sources anciennes des calculs, ou les pondérer : ce serait changer la boussole.
- Couleur d'un bord : c'est celle de son premier candidat dans le fichier. L'ordre alphabétique la changerait sans raison.
- Contraste du texte blanc sur certaines couleurs de parti (`couleurTexte`) : calculé sous 4,5:1 pour 10 candidats en
  lice sur 31.
- Enregistrer la date de la source de chaque mesure : utile, mais 631 mesures à rouvrir.
- Lancer `node --test tests/` en CI : dette connue, changement de workflow à décider par Angelo.

## Questions ouvertes

Aucune ne bloque la construction.

1. **À partir du 1er janvier 2027**, une source de 2027 est-elle admise ? **Oui**, comme celles de 2025 et 2026 : tranché par
   Angelo le 25/12/2026. CLAUDE.md et la consigne du robot le disent ; restent à aligner l'agent et les deux skills de `.claude/`.
2. **Pages de programme sans date** (choix 17) : le texte décrit les trois cas existants. À confirmer comme règle.

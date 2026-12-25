# Plan d'implémentation : graphique, comparateur, ordre et Méthodo

Spec source : `SPEC.md` (V1, `risk: routine`). Le plan précédent (accueil équitable et retraits) est livré par la PR #37,
entièrement coché, et conservé dans git.

## Vue d'ensemble

Quatre sujets, chacun utile seul : l'ordre, la Méthodo et l'âge des sources, les colonnes, le graphique. Chaque tâche
apporte son contrôle. La dernière documente, régénère et vérifie.

## Graphe de dépendances

```
T1 ordre ──► T2 adresses de duel, colonnes triées ──► T5 colonnes égales ──┐
   │                                                       ▲               │
   └──────► T6 placement des noms ──► T7 noms à l'écran ───┼───────────────┼──► T8 docs, pages, vérification
                                                           │               │
T3 Méthodo et contrôle ──► T4 années visibles ─────────────┘───────────────┘
```

- T4 avant T5 : l'année allonge le contenu des cases, donc la largeur minimale d'une colonne.
- T1 avant T6 : l'ordre des candidats entre dans le calcul des points écartés et du placement.
- Presque tout modifie `js/app.js` : faire les tâches à la suite, un commit par tâche.

## Décisions d'architecture

- **L'ordre vit dans `candidatsTries()`**, que presque toutes les vues utilisent déjà. `duelIds`, les égalités et les listes
  qui lisent `state.data.candidats` directement passent par lui. `build-site.mjs` lit l'ordre des clés de
  `calculs.candidats`, déjà rempli par `candidatsTries()`, au lieu de sa copie.
- **Comparaison sans `localeCompare`** : son résultat peut varier avec la version de l'outil. On compare des clés sans
  accents ni majuscules, par unités de code.
- **Pages aux anciennes adresses** : une page complète, rendue par la même fonction, avec un `canonical` différent. Comme
  `vueComparer` trie les candidats choisis, le contenu est identique sans code particulier.
- **Placement des noms : fonction pure**, séparée de `svgBoussole`, pour la tester sans DOM.
- **Deux groupes de noms dans le SVG**, calculés tous les deux : « tous » (8,4 unités, pour un dessin de 430 px ou plus) et
  « mis en avant » (14,6 unités : 12 px sur un dessin de 246 px). Le CSS choisit selon la largeur de `.bq__dessin`
  (`container-type: inline-size`). Sans prise en charge : le groupe « tous » reste masqué. Sur un grand dessin, un nom mis
  en avant peut rétrécir en CSS : ancré du côté de son point, il reste dans la place calculée.
- **Choisir un candidat ne change pas les rayons** : aujourd'hui, le sien passe de 6 à 10 et `etalerPoints` déplace ses
  voisins. Seul le contour change, et sa largeur est comptée dans les obstacles dès le départ.
- **Le contrôle du texte lit des repères** : chaque provenance de la Méthodo porte
  `data-periode="mesures|francevote|relevees|demande"`, chaque nombre `data-fait="…"`. Hors de ces repères, il cherche les
  formules de période, sinon l'ancienne `meta.regle` passerait. Les textes recopiés (`fv.avertissement`,
  `documentsPerdus()`) portent `data-externe` et sont ignorés : le robot écrit le premier.

## Interfaces

```js
// js/app.js
REGLE_ORDRE                       // la phrase du choix 15, seule définition
comparerCandidats(a, b)           // bord, puis nom affiché, puis prénom, puis id
candidatsTries()                  // inchangé à l'appel ; ne dépend plus de l'ordre du fichier
choisisTries()                    // candidats du comparateur, dans l'ordre du site

ANNEE_CAMPAGNE = 2025             // seule valeur ; un test la compare à PREMIER_JOUR de scripts/lib-retraits.mjs
anneeSource(src)                  // « 2022 » ou « sans date » ; jamais appelée pour un résumé du site (adresse seule)
periodesSources()                 // { francevote: { total, recentes, anciennes, sansDate, plusAncienne }, relevees: {…} }

placerNoms(points, { nommes, taille, essaisMax })   // [{ id, x, y, ancre, trait }] pour TOUS les « nommes », ou []

// scripts/lib-periodes.mjs — n'importe rien de js/app.js : c'est le recomptage indépendant
compterPeriodes({ candidats, francevote, complements })
controlerPeriodes({ html, candidats, francevote, complements })   // { erreurs, avertissements }
```

### Placement des noms (prototype du 24/12/2026)

```
emplacements d'un nom : 16 directions × 8 distances (0 à 86 unités), dans le cadre, hors de tout point
                        et de tout trait de rappel vers une vraie position
incompatibles         : deux noms qui se touchent, un trait qui traverse un nom ou un autre trait
recherche             : le candidat qui a le moins d'emplacements d'abord, retour arrière, 3 000 essais au plus
échec                 : liste vide
```

Largeur d'un caractère estimée à 0,68 fois la taille, par prudence : un texte réel peut dépasser une estimation plus courte.
Seuil : 12 px ÷ 8,4 unités × 300 unités = 429 px, arrondi à 430. Une taille de 10,5 unités (seuil de 343 px) a été écartée :
elle garderait les noms sur les écrans de 418 à 503 px, mais ne tient que 4 fois sur 20 avec 18 candidats, au lieu de 12.

### Largeurs du comparateur

```
table  : table-layout: fixed ; width: 100% ; min-width: calc(libellé + n × minimum)
colonnes : <colgroup> : la première a une largeur, les autres aucune (parts égales)
```

`min-width` sur une case est sans effet en disposition fixe : le minimum se pose sur le tableau. Valeur de départ : 190 px
par candidat, à ajuster d'après « Opposition nette ↗ 2022 » et « avatar + Dupont-Aignan ».

## Risques

| Risque | Impact | Parade |
|---|---|---|
| Pas de Playwright sur ce poste : largeurs et tailles non mesurées ici | Moyen | contrôles écrits dans `verifier-rendu.mjs`, exécutés par la CI ; marges dans les estimations ; le compte rendu le dit |
| Le contrôle du texte bloque le robot | Élevé | jamais de comparaison avec une page sur disque ; tests avec des données France-Vote modifiées, sans date ou illisibles |
| Un texte SVG masqué a un rectangle vide, que `verifier-rendu` croirait « coupé au bord » | Moyen | ignorer les textes non rendus, et vérifier à part leur nombre (0 ou tous) : le contrôle reste aussi strict |
| Des tests existants attendent l'ancien ordre ou l'ordre des clics | Faible | les corriger seulement si la spec change la règle, en le notant dans `tasks/todo.md` |
| Libellés d'axes agrandis qui se touchent à 320 px | Faible | passer sur deux lignes ; contrôlé par C4 |
| Dessin de moins de 430 px à 768 ou 1280 px, contrairement au calcul : plus aucun nom | Moyen | C3 le vérifie en CI ; élargir la colonne du dessin, sans réduire la taille minimale |
| 36 pages de plus : génération et `check-data` plus longs | Faible | mesurer avant et après en T2 |

## Questions ouvertes

Voir « Questions ouvertes » de la spec. Aucune ne bloque la construction.

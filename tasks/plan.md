# Plan d'implémentation : un accueil qui ne met personne en avant, et des retraits documentés

Spec source : `SPEC.md` (V1, `risk: routine`). Recherche sur les retraits : `tasks/retraits-recherche.md`. Le plan
précédent (date de chaque programme) est livré par la PR #36, entièrement coché, et conservé dans git.

## Vue d'ensemble

Trois tranches indépendantes, chacune utile seule : les duels, le nombre en lice, les retraits. Puis le contrôle dans un
vrai navigateur, la documentation et les pages.

## Graphe de dépendances

```
T1 duels du jour + Méthodo ──────────┐
T2 nombre en lice ───────────────────┼─► T5 contrôle de rendu ─► T6 docs, pages, vérification
T3 règle des retraits + inventaire ──┤
 └─► T4 données + check-data + page ─┘
```

T1, T2 et T3 ne dépendent pas l'une de l'autre, mais T1, T2 et T4 modifient toutes `js/app.js` : les faire à la suite.

## Décisions d'architecture

- **La rotation est une fonction pure dans `js/app.js`**, `duelsDuJour(ids, jour)`. Le navigateur et `build-site.mjs`
  exécutent déjà ce même fichier : une seule implémentation. Les tests la lisent par
  `valeursCalculees({ extraction })`, comme les autres calculs.
- **`jourParis()` existe déjà dans `scripts/lib-dates.mjs`**, mais `js/app.js` est chargé seul par le navigateur et ne
  peut pas l'importer. Deux versions, et un test qui les compare sur les mêmes instants.
- **La règle des retraits vit dans `scripts/lib-retraits.mjs`** (fonctions pures), comme `lib-dates` et `lib-liens`.
  `check-data.mjs` ne fait que l'appeler.
- **T4 en un seul commit** : le nouveau format casse l'ancien affichage, et le hook de commit lance `check-data`.
- **`check-data` ne contrôle pas les duels des pages générées** : il tourne avant `build-site`, et la page de la veille
  est normale. La comparaison page générée / navigateur se fait dans `verifier-rendu.mjs`, après la génération.

## Interfaces

```js
// js/app.js
jourParis(instant = new Date())   // « 2026-12-24 », fuseau Europe/Paris, quel que soit celui du visiteur
duelsDuJour(ids, jour)            // [[idA, idB], …] ; ordre des « ids » reçus sans effet ; [] si moins de deux
nbEnLice()                        // liste officielle publiée : son effectif ; sinon les candidats actifs
blocDuelsDuJour(jour = jourParis())
```

Algorithme de `duelsDuJour` (tournoi toutes rondes, méthode du cercle), vérifié par prototype le 24/12/2026 :

```
l = ids triés par unités de code, + un repos (null) si leur nombre est impair ;  N = taille de l
j = nombre de jours entre le 1er janvier 1970 et « jour » ;  r = 2j mod (N-1)
paires = (l[r], l[N-1]), puis (l[r+i], l[r-i]) modulo N-1, pour i de 1 à N/2-1
liste  = paires, en commençant par celle qui contient l[j mod N], sans celle du repos
```

Pourquoi `2j` et non `j` : avec `j`, la personne qui ouvre la liste tomberait toujours sur la même adversaire, `l[N-1]`.

```js
// scripts/lib-retraits.mjs
controlerRetraits(retires, { candidats, jour })   // { erreurs, avertissements }
```

`sourceValide` est aujourd'hui interne à `check-data.mjs` : la passer en paramètre ou la déplacer, sans la recopier ni
l'assouplir.

## Risques

| Risque | Impact | Parade |
|---|---|---|
| Playwright absent sur ce poste (constaté) : 375 px, contraste et hauteur non mesurés ici | Moyen | contrôle écrit en T5, exécuté par la CI sur la PR ; test jsdom de structure en local ; le compte rendu le dit |
| Un article de source disparaît ou refuse les robots | Faible | sources des retraits dans l'inventaire du lundi (T3) |
| Le soutien change après la recherche | Moyen | relire chaque source en T4 avant d'écrire ; avertissement si la personne soutenue n'est plus candidate |
| `check-data` refuse un exemple de date écrit près de « 1er tour » dans README ou CLAUDE.md | Faible | dates d'exemple loin de ces mots ; lancer `check-data` après la rédaction |
| Écriture refusée dans `.claude/skills/` (constaté à la livraison précédente) | Faible | README, CLAUDE.md et message de `check-data` portent le format ; texte exact dans le compte rendu |

## Questions ouvertes

Voir « Questions ouvertes » de la spec. Aucune ne bloque la construction.

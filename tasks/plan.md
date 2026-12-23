# Plan d'implémentation : le calendrier suit les nouvelles dates (11 et 25 avril 2027)

Spec source : `SPEC.md` (V1, `risk: routine`). Le plan précédent (clé de déploiement) est terminé et
conservé dans git (PR #31).

## Vue d'ensemble

On centralise d'abord les dates dans `meta.election` sans changer leur valeur. On corrige ensuite le
robot, puis on bascule les dates. Le contrôle `check-data` vient après, quand tout est déjà cohérent.

## Graphe de dépendances

```
T1 source unique (anciennes valeurs) : app.js, build-site, og-images lisent meta.election
 │
 ├──► T2 sync-parrainages lit meta.election dans toutes ses sorties
 │
 └──► T3 README et CLAUDE.md renvoient à la source
        │
        ▼
T4 bascule des dates + pages régénérées       (dépend de T1, T2, T3)
        │
        ▼
T5 lib-calendrier : cohérence, copie, dates en dur   ──► branché dans check-data
        │
        ▼
T6 lib-calendrier : dates affichées dans les pages   ──► branché dans check-data
        │
        ▼
T7 preuve « un seul endroit » + vérification finale
```

## Décisions d'architecture

- **Pourquoi centraliser avant de basculer** : la bascule (T4) devient un changement de données, facile à
  relire. En T1, les dates affichées ne changent pas, sauf le texte d'ouverture (choix 4 de la spec).
- **Pourquoi le contrôle après la bascule** : le hook refuse tout commit si `check-data` est rouge. On
  constate le rouge en local, par les tests, sans jamais le committer.
- **`lib-calendrier.mjs` sans accès disque dans les contrôles** : ils reçoivent des textes et des objets, et
  rendent `{ erreurs, avertissements }`. `check-data` lit les fichiers. Les tests passent des textes.
- **`js/app.js` n'importe pas cette bibliothèque** : c'est un script de navigateur classique. Il lit
  `state.data.meta.election` et garde son propre `dateFr`.
- **Format des dates en français côté Node** : une seule fonction, dans `lib-calendrier.mjs`, utilisée par
  `build-site` et `og-images`. Calcul en UTC pour ne pas dépendre du fuseau de la machine.

## Interface de `scripts/lib-calendrier.mjs`

```js
dateFr(iso)                                    // '2027-04-11' → '11 avril 2027' ; '…-01' → '1er …'
calendrierParrainages(election)                // copie écrite dans parrainages.json
controlerCoherence(election)                   // dates, ordre, 14 jours, sources, 6e vendredi
controlerCopies({ election, parrainages, listeOfficielle })
controlerSources({ election, fichiers })       // fichiers : [{ chemin, texte }]
controlerPages({ election, pages })            // pages : [{ chemin, html }]
```

Attention : `dateFr` de `js/app.js` n'écrit pas forcément « 1er » pour un premier du mois. Comparer les
pages en convertissant la date lue vers l'ISO, pas en comparant des chaînes.

## Vérification

| Point de contrôle | Ce qui doit être vrai |
|---|---|
| Après T3 | Dates affichées identiques à aujourd'hui (sauf le texte d'ouverture), plus aucune date du calendrier en dur, tests verts |
| Après T4 | Nouvelles dates partout ; `check-data` et tests verts |
| Après T6 | Chaque divergence de C6 est détectée ; aucun faux positif (C9) |
| Final | C1 à C11 passés en revue un par un |

## Risques et parades

| Risque | Impact | Parade |
|---|---|---|
| `main` avance pendant la construction (robot deux fois par jour) | Moyen | Comparer à `origin/main` avant de finir. S'il a bougé : intégrer `main`, puis relancer synchro et build. Pas de fusion manuelle des pages. `git fetch` et `git ls-remote` ont été refusés pendant la conception : si c'est encore le cas, l'écrire dans le compte rendu et laisser la vérification à l'usine. |
| `sync-parrainages` sans argument interroge le réseau et change `verifieLe` | Faible | Voulu en T4 (date du jour). Les tests utilisent `--url` et `--sortie`. |
| Le contrôle bloque le robot à tort | Haut | Le robot n'écrit dans aucun fichier balayé par `controlerSources`, et une date n'y est signalée qu'à côté d'un mot du calendrier. Tester les états futurs : collecte ouverte, clôture passée, liste publiée (sans `periode`), entre les deux tours, après l'élection. |
| `check-data` trop lent (lecture d'environ 400 pages, hook coupé à 30 s) | Moyen | Mesurer (C10). Au-delà de 20 s, lire le bandeau sur les pages principales et un échantillon, et l'écrire dans la spec. |
| Test de bout en bout trop long (build complet) | Moyen | Mesurer. Au-delà de 60 s, le sortir de `tests/` en script lancé à la main et le noter. |
| Playwright absent en local pour `verifier-rendu` | Moyen | Présence non vérifiée (accès refusé). Sinon, dire que C4 sera prouvé par la CI de la PR, qui l'exécute. |
| Commandes composées refusées par les permissions | Faible | Une commande `node …` simple par appel ; outil Grep pour les recherches. |

## Questions ouvertes

Aucune bloquante : les choix sont notés dans `SPEC.md`.

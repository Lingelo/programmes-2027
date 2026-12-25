# Plan d'implémentation : une source relue dont la destination meurt est de nouveau signalée

Spec source : `SPEC.md` (V1, `risk: routine`). Le plan précédent (accueil équitable et retraits) est livré par la PR #37,
entièrement coché, et conservé dans git.

## Vue d'ensemble

Un correctif dans `scripts/lib-liens.mjs`, trois fonctions touchées, puis un test manquant sur les biographies et une
précision dans le README. Aucune donnée ni page générée ne change.

```
controler ─► classer ─► construireControle ─► liens-controle.json ─► aRelire ─► controlerRelus ─► check-data
              (T2)        (inchangé)                                  (T1)          (T3)
```

## Ordre

T1, T2 et T3 modifient les mêmes fichiers : à faire à la suite. T1 d'abord, c'est le défaut signalé. T2 a besoin de T1 :
sans lui, un `autre-format` avec destination ne serait pas signalé. T4 est indépendante. T5 en dernier.

## Décisions d'architecture

- **`aRelire` : la règle porte sur le constat.** Les deux contrôles de destination restent en tête. Ensuite, un constat
  hors de la liste des constats normaux (`accueil`, `autre-page`, `autre-domaine`) et postérieur à `reluLe` est signalé.
- **`construireControle` ne change pas** : `depuis` repart déjà à la date du jour quand le constat, le code ou la
  destination change. C'est l'invariant sur lequel repose la comparaison ; le test de chaîne complète (T1) le couvre.
- **`classer` : l'extension est lue sur l'adresse finale** (`ailleurs || url`), avant la branche des redirections, en
  gardant `vers`. Les codes d'erreur restent examinés avant.
- **`controlerRelus` : une condition de plus**, l'adresse est dans l'inventaire.
- **Signatures et formats de fichier inchangés** : `controler-liens.mjs` et `check-data.mjs` ne sont pas modifiés.

## Pièges pour les tests

- Données réelles (C4) : dater le constat après le plus grand `reluLe` du fichier, pas à une date fixe. En réponse
  normale, simuler `application/pdf` pour une destination en `.pdf`, sinon T2 la classe `autre-format`, à raison.
- `construireBio` : répondre 404 pour le HTML et Wikidata. Toute autre erreur déclenche quatre essais et de longues pauses.
- `fetch` est global : le remettre en place dans un `finally`.
- Un test qui passe d'emblée ne prouve rien seul : retirer la protection visée, voir l'échec, la remettre, et noter le
  résultat dans `tasks/todo.md`.

## Risques

| Risque | Impact | Parade |
|---|---|---|
| Un retour à la normale signalé à tort, si la règle ne regarde que la date | Moyen | cas dédié en T1 (200 récent, même destination) |
| Un constat existant change de type avec T2 | Faible | règle limitée à l'adresse finale ; cas « `.pdf` vers page ordinaire » en T2 |
| Un avertissement devenu erreur bloquerait la synchro | Fort | test existant « aucune erreur, quoi qu'écrive le robot » gardé tel quel |
| `check-data` refuse une date d'exemple dans le README | Faible | le lancer après la rédaction |

## Questions ouvertes

Aucune.

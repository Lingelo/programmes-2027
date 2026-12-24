# Plan d'implémentation : chaque programme porte sa propre date

Spec source : `SPEC.md` (V1, `risk: routine`). Le plan précédent (sources, biographies, tableau) est livré par la
PR #35 et conservé dans git. Ses cases encore ouvertes (rendu à confirmer en CI, étape du robot, skill
`maj-programme`) ne sont pas reprises ici.

## Vue d'ensemble

D'abord la règle (empreinte, datation, historique), puis les données et leur contrôle dans un même commit, puis ce
que le lecteur voit, puis ce qui entretient la date. Les pages sont régénérées à la fin.

## Graphe de dépendances

```
T1 lib-dates : empreinte, datation, contrôle
 └─► T2 commande + dates initiales + check-data
      ├─► T3 hook d'édition
      ├─► T4 refresh-programmes
      └─► T5 fiche + Méthodo
           └─► T6 moteurs de recherche
                └─► T7 documentation, pages, vérification finale ◄── T3, T4
```

## Décisions d'architecture

- **Une seule définition du changement**, `empreinte(candidat)`, partagée par la commande, `check-data`,
  `refresh-programmes.mjs` et la lecture de l'historique.
- **T2 en un seul commit** : le contrôle échoue sans les données, et les données sans contrôle vieillissent. Le hook de
  commit lance `check-data`.
- **Le jour est un paramètre** des fonctions pures : les tests le fixent. Seuls les scripts lisent l'horloge.
- **`js/app.js` ne lit que `programmeModifieLe`**. L'empreinte ne sert qu'aux scripts.
- **`check-data` ne vérifie pas la date dans les pages générées** : il tourne avant `build-site`, et la PR hebdomadaire
  ne contient pas les pages. Elle serait bloquée.
- **Le contrôle passe avant `if (c.statut === 'retiré') continue`** dans `check-data.mjs`, sinon les retirés y échappent.

## Interfaces

```js
// scripts/lib-dates.mjs
jourParis(instant = new Date())             // « 2026-12-24 », fuseau Europe/Paris
empreinte(candidat)                         // 12 caractères hexadécimaux (sha256 du contenu normalisé et trié)
dater(candidats, jour)                      // modifie sur place ; rend les ids datés
dateHistorique(versions)                    // [{ jour, commit, candidat | null }], ancien → récent ; rend { jour, commit } ou null
controlerDates(candidats, jour, { editionEnCours })   // { erreurs, avertissements }
```

Normalisation d'un texte : Unicode NFC, espaces retirées, apostrophes et guillemets ramenés à une seule forme. Une
adresse de source est comparée telle quelle.

Sémantique de `dater` :

| État du candidat | Effet |
|---|---|
| Empreinte identique au contenu | rien |
| Empreinte différente | date du jour, nouvelle empreinte |
| Champs absents, avec contenu | date du jour, empreinte |
| Champs absents, sans contenu | `null`, empreinte |

Les champs nouveaux sont insérés juste après `programme` ; l'ordre des autres clés ne bouge pas (diff lisible).

## Copie temporaire du projet pour les tests

Une aide de `tests/dates.test.mjs` copie `scripts/` et `data/` dans un dossier temporaire et y relie le reste par
liens symboliques. Pour `refresh-programmes.mjs`, `node_modules/@anthropic-ai/sdk` y est remplacé par un faux module
qui rend des réponses fixées, et `zod` reste le vrai. Le vrai script est ainsi testé, sans réseau et sans toucher aux
données du dépôt. **À confirmer en T2** : `check-data.mjs` lit des dossiers entiers et doit suivre ces liens ; sinon,
copier aussi les pages.

## Risques

| Risque | Impact | Parade |
|---|---|---|
| La réécriture de `candidats.json` change la mise en forme du fichier | Moyen | même `JSON.stringify(data, null, 2) + '\n'` que les robots ; C13 vérifié avant commit |
| Les dates de la commande diffèrent du tableau de la spec | Élevé | s'arrêter et comprendre l'écart ; ne pas recopier le tableau |
| Le test de la CI entre 0 h et 2 h à Paris | Moyen | `jourParis` testé avec des instants fixes, été et hiver |
| Écriture refusée dans `.claude/skills/` | Faible | README et CLAUDE.md d'abord ; texte dans le compte rendu |

## Questions ouvertes

Aucune.

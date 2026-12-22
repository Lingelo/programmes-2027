# Plan d'implémentation : le robot de données pousse sur `main` avec sa propre clé

Spec source : `SPEC.md` (V1, `risk: routine`).

## Vue d'ensemble

Trois fichiers de comportement changent : `sync.yml`, `verifier.yml` et `README.md`. Un fichier de tests
structurels les protège : `tests/workflows.test.mjs`, avec `node:test` et `yaml` en devDependency.
Chaque modification de workflow est précédée de tests rouges. Le push SSH réel ne se prouve qu'après
fusion (C9). Tout le reste se prouve localement.

## Graphe de dépendances

```
T1 socle de tests (yaml + helpers + tests de caractérisation, verts sur origin/main)
 │
 ├──► T2 sync.yml        (tests rouges C1/C4/présence → modification → verts)
 │
 ├──► T3 verifier.yml    (tests rouges C1/C2/C4/C7 → modification → verts)
 │        (T2 et T3 indépendants ; séquentiels ici, même fichier de tests)
 │
 └──► T4 README          (dépend de T2+T3 pour décrire l'état réel)
           │
           └──► T5 vérification finale + verify Kaizen
```

## Décisions d'architecture (rappel de la spec, détail dans « Choix tranchés »)

- La clé n'est posée que sur un run de `main` qui n'est pas une PR. Jamais sur PR, jamais sur un
  dispatch lancé depuis une autre branche (choix 1).
- `persist-credentials: true` explicite (choix 2).
- Une garde de job dans `verifier.yml` sur `head_commit.author.name == 'programmes-2027-bot'` rend le
  comportement de déclenchement identique à aujourd'hui (choix 3).
- Un contrôle « clé présente » échoue tôt avec `::error::`, sans afficher la valeur (choix 4).
- Pas de relance de push : il n'y en a pas aujourd'hui (choix 5).
- Les tests ne dépendent pas de git. Ils lisent les fichiers du worktree, donc ils tournent aussi dans un
  clone superficiel.

## Conception des tests (`tests/workflows.test.mjs`)

Les helpers, en un seul fichier :
- `charger(nom)` lit `.github/workflows/<nom>` et le parse avec `yaml.parse`. Un fichier absent fait
  échouer le test.
- `poussent(workflow)` renvoie les jobs dont une étape `run` contient `git push`.
- `etapeCheckout(job)` renvoie l'unique étape `uses: actions/checkout@…`. S'il y en a zéro ou plusieurs,
  le test échoue explicitement : il ne passe jamais à vide.

Les invariants, un `test()` chacun :
1. Caractérisation (T1, verts avant toute modification) : déclencheurs exacts (C5), `permissions`,
   `concurrency`, ligne `git push` seule sans option, `GH_TOKEN: ${{ github.token }}` sur le `curl`,
   `user.name "programmes-2027-bot"` (C6, C7 partie 2), aucune référence à `DATA_PUSH_KEY` dans
   `refresh-programmes.yml` (C3).
2. Clé (T2/T3, rouges avant modification) : `ssh-key` et `persist-credentials` (C1), expression exacte
   pour `verifier.yml` (C2), présence de l'étape de contrôle (choix 4), occurrences de `DATA_PUSH_KEY`
   limitées aux deux emplacements permis (C4), garde de job exacte (C7).
3. Balayage global : aucun `--force`, aucun `git push -f`, et aucune étape `run` qui contient à la fois
   `DATA_PUSH_KEY` et `echo`/`cat`/`printf` ailleurs que dans le test de vacuité (C4).

## Phases et tâches

Le détail se trouve dans `tasks/todo.md`.

- Phase 1, socle : T1.
- Phase 2, workflows : T2, T3. **Point de contrôle** après T3.
- Phase 3, documentation et clôture : T4, T5. **Point de contrôle final**.

## Risques et parades

| Risque | Impact | Parade |
|---|---|---|
| `npm install --save-dev --save-exact yaml` modifie d'autres entrées du lockfile (`@anthropic-ai/sdk: latest`) | Moyen | Relire `git diff package-lock.json` : seul `node_modules/yaml` doit apparaître. Sinon, `git restore` du lockfile et retenter avec `npm install --save-dev --save-exact --no-audit --no-fund yaml@<version>`. Si le réseau npm est indisponible, l'écrire et passer par des assertions textuelles (repli noté dans la spec). |
| Expression `ssh-key` mal évaluée par GitHub (priorité `&&` / `\|\|`), ou clé chargée sur un dispatch hors `main` | Haut | Forme documentée « ternaire » des expressions GitHub, avec double condition (`event_name != 'pull_request' && ref == 'refs/heads/main'`). Le test fige la chaîne exacte. La CI verte de la PR prouve la branche « jeton ». La branche « clé » est prouvée en C9, après fusion. |
| La garde `if` de job casse le check requis sur les PR | Moyen | Sur `pull_request`, `github.event_name != 'push'` vaut vrai : le job tourne. On le constate sur la CI de la PR. |
| Exemption DeployKey indisponible dans l'interface | Moyen | Hors de ce code : signalé à Hermes (passer par l'API `bypass_actors`). |
| Hook `check-data` avant commit | Faible | Données intactes : il doit passer. Sinon, chercher la cause et ne pas contourner le hook. |

## Questions ouvertes

Aucune bloquante : les choix sont notés dans `SPEC.md` pour la relecture d'Angelo.

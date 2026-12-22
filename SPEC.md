---
risk: routine
---

# Spec : le robot de données pousse sur `main` avec sa propre clé — V1

## Objectif

Angelo veut protéger `main` (PR obligatoire, CI obligatoire, pas de force-push) pour que plus personne,
ni agent ni jeton égaré, n'y pousse sans PR. Les workflows `sync.yml` et `verifier.yml` poussent
aujourd'hui sur `main` avec le jeton par défaut (`GITHUB_TOKEN`), qu'on ne peut pas exempter d'une règle
sur un compte personnel. La protection bloquerait donc les mises à jour de données.

Ce changement fait pousser ces deux workflows avec la **clé de déploiement** du secret Actions
`DATA_PUSH_KEY` (clé SSH ed25519 en écriture, déjà enregistrée comme deploy key par Hermes). Après la
fusion, Hermes posera la règle avec cette clé en exemption (l'API documente `actor_type: DeployKey` dans
`bypass_actors`, https://docs.github.com/en/rest/repos/rules).

Pour qui : Angelo (mainteneur) ; les visiteurs, qui doivent continuer à voir des données à jour deux fois
par jour.

Le succès : après fusion et pose de la règle, la synchro quotidienne et la régénération des pages
continuent de publier sur `main` ; un push direct par jeton ou par un agent est refusé.

## Faits vérifiés (sources lues pendant la conception)

| Fait | Source |
|---|---|
| `actions/checkout@v4` : avec `ssh-key` non vide, l'URL de fetch devient `git@github.com:owner/repo.git` ; avec une chaîne vide, HTTPS + jeton | `src/url-helper.ts` (`getFetchUrl`), `src/git-auth-helper.ts` (v4) |
| `core.sshCommand` n'est écrit dans la config git locale que si `persist-credentials: true` : c'est ce qui permet au `git push` d'une étape suivante de passer par SSH | `src/git-auth-helper.ts` (`configureSsh`) |
| La clé d'hôte de github.com est toujours ajoutée ; `ssh-strict` vaut `true` par défaut ; l'étape post supprime la clé | `action.yml` (v4) |
| Le jeton reste aussi configuré (`extraheader` HTTPS) même avec `ssh-key` : il sert encore au `curl` de republication Pages | `src/git-auth-helper.ts` (`configureToken`) |
| Un push fait avec `GITHUB_TOKEN` ne crée pas de nouveau run de workflow | https://docs.github.com/en/actions/using-workflows/triggering-a-workflow#triggering-a-workflow-from-a-workflow |
| Un push fait avec une clé de déploiement **déclenche** les workflows `on: push` | https://github.com/peter-evans/create-pull-request/blob/main/docs/concepts-guidelines.md (section « Push using SSH (deploy keys) ») |
| `node scripts/build-site.mjs` est déterministe : régénérer sur l'état de `origin/main` (91445fd5e) ne modifie aucun fichier suivi | mesuré le 22/12/2026, `git status --short` vide après le build |

Non vérifié : l'interface « Bypass list » des rulesets (la page UI lue ne mentionne pas les deploy keys,
seule l'API REST le fait). C'est la tâche d'Hermes ; le risque est noté plus bas.

## État actuel → état visé

```
                     AUJOURD'HUI                         APRÈS
sync.yml       checkout (jeton) ─ git push (HTTPS)   checkout (DATA_PUSH_KEY) ─ git push (SSH)
  schedule ×2, dispatch                                 + contrôle « clé présente » en tête de job
verifier.yml   checkout (jeton) ─ git push (HTTPS)   checkout (clé si event ≠ pull_request ET
  push main, PR, dispatch                               ref = main, sinon jeton) ─ git push (SSH sur main)
                                                        + contrôle « clé présente » dans ce même cas
                                                        + garde : job ignoré si le push vient du robot
refresh-       peter-evans (jeton) → branche          inchangé (ne pousse pas sur main)
programmes.yml maj-programmes
```

## Choix tranchés (mode headless, à relire par Angelo)

1. **Clé chargée seulement pour un run sur `main` qui n'est pas une PR** (`verifier.yml`).
   `ssh-key: ${{ github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && secrets.DATA_PUSH_KEY || '' }}`.
   Le workflow tourne aussi sur les PR des branches du dépôt (agents, `maj-programmes`), qui exécutent
   `npm ci` et les scripts de la PR. Une clé exemptée de la règle, posée sur le disque de ces runs,
   annulerait la protection. Même chose pour un `workflow_dispatch` lancé depuis une autre branche : il
   exécute le code de cette branche. Les deux conditions sont redondantes à dessein. Sur `pull_request`,
   `github.ref` vaut `refs/pull/<n>/merge` : c'est la doc du contexte `github`, lue via un résumé et non
   mot à mot, d'où le test explicite de l'événement en plus. Hors de ce cas, la chaîne vide fait
   retomber checkout sur le jeton, comme aujourd'hui.
   Compromis : l'expression est moins lisible qu'un `secrets.DATA_PUSH_KEY` nu.
2. **`persist-credentials: true` explicite** sur les checkouts qui poussent. C'est la valeur par défaut,
   mais l'écrire documente qu'elle est requise par le `git push` SSH.
   Compromis : la clé reste lisible par les étapes suivantes du job (`npm ci`, scripts de synchro). Ces
   étapes exécutent le code de `main`, déjà passé par PR et CI, avec un `package-lock.json` figé. Une
   option plus stricte, charger la clé seulement dans l'étape de push, s'écarte de la demande
   (`actions/checkout` + `ssh-key`) : elle est reportée.
3. **Garde anti-déclenchement dans `verifier.yml`** :
   `if: github.event_name != 'push' || github.event.head_commit.author.name != 'programmes-2027-bot'`.
   Un push par clé déclenche `on: push`, contrairement au jeton. Sans garde, chaque synchro relancerait
   « Construction du site » (Playwright compris), et chaque publication de pages relancerait le workflow
   une fois. La boucle est bornée grâce au build déterministe. La garde restitue exactement le
   comportement actuel (« rien d'autre ne change »).
   Compromis : on renonce à un contrôle de rendu gratuit après chaque synchro (option reportée).
4. **Contrôle explicite « clé présente »** en première étape des jobs qui poussent (pour `verifier.yml`,
   avec la même condition que la clé : `if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'`) : `::error::` avec un renvoi au README, puis échec. Sans lui, un secret manquant ou
   renommé ferait retomber silencieusement sur le jeton : ça marche avant la règle, puis le push échoue
   avec un message obscur après. On ne teste que la vacuité, la valeur n'est jamais affichée.
5. **Pas de relance de push ajoutée.** La demande parle de « relances existantes » : il n'y en a pas.
   Les deux étapes de commit font un `git push` simple. La course existante est seulement atténuée par
   `concurrency: construction-${{ github.ref }}` dans `verifier.yml`. On conserve tel quel.
6. **Tests structurels des workflows** avec `node:test` (Node 22, déjà requis) et le paquet `yaml`
   (eemeli/yaml, aucune dépendance) en `devDependency` à version exacte. Aucun parseur YAML n'est
   disponible localement, et actionlint via Docker demande une approbation dans cet environnement.
   Compromis : `package.json` et `package-lock.json` changent ; `npm ci` des workflows installera ce
   petit paquet.
7. **Kaizen** : `verify.test` reste `node scripts/check-data.mjs`, et une commande nommée
   `verify.workflows` = `node --test tests/` est ajoutée. Kaizen exécute toute commande nommée de `verify`.
   Pendant la construction, le hook `contract-gate` a refusé la modification de `verify.test` : il voit tout
   changement d'une commande existante comme un relâchement. L'ajout d'une clé, lui, est accepté. `.claude/settings.json`
   et `CLAUDE.md` ne sont pas modifiés (fichiers versionnés hors périmètre) ; `kaizen doctor` gardera
   donc son avertissement « plugin non déclaré pour chaque clone ».

## Commandes

```bash
npm ci                                   # installe aussi la devDependency yaml
node --test tests/                       # tests structurels des workflows (nouveau)
node scripts/check-data.mjs              # validation des données (inchangé, hook de commit)
node scripts/build-site.mjs              # régénération (doit rester sans diff)
git diff --stat origin/main              # périmètre du changement
```

## Structure du projet (touchée par ce changement)

```
.github/workflows/sync.yml        → checkout avec clé + contrôle de présence
.github/workflows/verifier.yml    → checkout avec clé conditionnelle + contrôle + garde de job
.github/workflows/refresh-programmes.yml → inchangé (contrôlé par test)
tests/workflows.test.mjs          → nouveau : invariants des workflows
package.json, package-lock.json   → devDependency yaml (exacte)
README.md                         → section « Clé de déploiement du robot »
.kaizen/config.json               → commande verify.workflows
```

## Style

YAML existant : indentation 2 espaces, commentaires en français, noms d'étapes en français. Exemple visé :

```yaml
      - name: Clé de déploiement présente ?
        env:
          DATA_PUSH_KEY: ${{ secrets.DATA_PUSH_KEY }}
        run: |
          if [ -z "$DATA_PUSH_KEY" ]; then
            echo "::error::Secret DATA_PUSH_KEY absent : le robot ne peut pas pousser sur main (voir README, « Clé de déploiement du robot »)."
            exit 1
          fi
      - uses: actions/checkout@v4
        with:
          ref: main
          ssh-key: ${{ secrets.DATA_PUSH_KEY }}
          persist-credentials: true   # requis : le git push de l'étape « Commit » passe par cette clé
```

Tests : `node:test` + `node:assert/strict`, messages d'assertion en français, un `test()` par invariant.

## Stratégie de test

- **Niveau unitaire / structurel** (`tests/workflows.test.mjs`) : on parse chaque fichier de
  `.github/workflows/`. Un job « pousse » si une de ses étapes `run` contient `git push`. Un test qui ne
  trouve pas la structure attendue (fichier, job, étape checkout) échoue, il ne passe jamais à vide.
- **Vérification d'intégration impossible localement** : le push SSH réel n'est prouvable que sur
  GitHub, après fusion (critère manuel C9, signalé comme tel).
- Rouge d'abord : les tests sont écrits avant la modification des workflows et doivent échouer sur
  `origin/main`.

## Critères de réussite

| # | Critère | Vérification |
|---|---|---|
| C1 | Dans chaque job qui pousse (`sync.sync`, `verifier.construire`), l'étape `actions/checkout` reçoit `ssh-key` référençant `secrets.DATA_PUSH_KEY`, avec `persist-credentials` absent ou `true` | `node --test tests/` |
| C2 | Dans `verifier.yml`, `ssh-key` vaut exactement `${{ github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && secrets.DATA_PUSH_KEY \|\| '' }}` et l'étape de contrôle porte `if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'` (jamais la clé sur PR ni hors `main`) | `node --test tests/` ; la CI verte de la PR prouve la branche « jeton » |
| C3 | Aucun job qui ne pousse pas sur `main` ne référence `DATA_PUSH_KEY` ; `refresh-programmes.yml` est identique à `origin/main` | `node --test tests/` et `git diff --quiet origin/main -- .github/workflows/refresh-programmes.yml` |
| C4 | `secrets.DATA_PUSH_KEY` n'est référencé que dans `ssh-key:` et dans l'`env` du contrôle de présence (4 occurrences) ; la variable `$DATA_PUSH_KEY` n'est utilisée que dans un test de vacuité (`[ -z "$DATA_PUSH_KEY" ]`), jamais passée à `echo`/`cat`/`printf` ; aucun `--force` / `-f` sur `git push` | `node --test tests/` ; `grep -rn "DATA_PUSH_KEY" .github/workflows/` (relecture) |
| C5 | Déclencheurs inchangés : `sync.yml` = 2 `schedule` (`17 5 * * *`, `23 18 * * *`) + `workflow_dispatch` ; `verifier.yml` = `push` sur `main` (`paths-ignore: README.md`) + `pull_request` + `workflow_dispatch` ; `permissions` et `concurrency` inchangés | `node --test tests/` |
| C6 | Étapes de commit, de push et de republication Pages identiques à `origin/main` (mêmes `git add`, messages de commit, `git push` simple, `curl` avec `github.token`) | `node --test tests/` (ligne `git push` seule, sans option ; `GH_TOKEN: ${{ github.token }}`) — le test ne dépend pas de git, `origin/main` étant absent d'un clone superficiel — et `git diff origin/main -- .github/workflows/` (relecture : seuls checkout, contrôle de présence et garde changent) |
| C7 | Le job `construire` est ignoré sur un push dont `head_commit.author.name` est `programmes-2027-bot`, et tourne sur PR, dispatch et push humain ; les deux workflows qui poussent configurent bien `git config user.name "programmes-2027-bot"` | `node --test tests/` (assertion sur l'`if` exact et sur le nom configuré) |
| C8 | README : une section « Clé de déploiement du robot » dit pourquoi la clé existe, où elle est (secret `DATA_PUSH_KEY`, Settings → Deploy keys), quels workflows l'utilisent, et comment la remplacer (générer, poser en écriture, mettre à jour le secret, tester, supprimer l'ancienne, vérifier l'exemption) | `grep -n "DATA_PUSH_KEY" README.md` + relecture |
| C9 | **Post-fusion, manuel (hors de portée de cette session)** : `gh workflow run sync.yml`, puis log de l'étape « Commit » avec `To github.com:Lingelo/programmes-2027.git` (SSH) ou « Rien de nouveau. », run vert | `gh run list --workflow sync.yml -L 1` puis `gh run view --log <id>` |
| C10 | Aucune régression : données valides, build sans diff, CI « Construction du site » verte sur la PR | `node scripts/check-data.mjs && node scripts/build-site.mjs && git status --short` (vide hors fichiers de la PR) ; statut de la PR |
| C11 | Périmètre : `git diff --name-only origin/main` ne liste que `SPEC.md`, `tasks/*`, `.kaizen/config.json`, `.gitignore`, `docs/learnings/*`, `.github/workflows/sync.yml`, `.github/workflows/verifier.yml`, `tests/workflows.test.mjs`, `package.json`, `package-lock.json`, `README.md` ; `package-lock.json` n'ajoute que `yaml` | `git diff --name-only origin/main` ; `git diff origin/main -- package-lock.json` |

## Limites

- **Toujours** : `node --test tests/` et `node scripts/check-data.mjs` avant commit ; tests rouges avant
  la modification des workflows ; français partout.
- **Demander d'abord** (ici : noté pour Angelo, pas fait) : déplacer le secret vers un Environment,
  réduire `permissions`, modifier `.claude/settings.json` ou `CLAUDE.md`.
- **Jamais** : lire, afficher ou journaliser la valeur de `DATA_PUSH_KEY` ; pousser sur `main` ; `--force` ;
  toucher aux données, au site ou aux scripts de données ; affaiblir la CI.

## Hors périmètre (reporté)

- **Pose de la règle de protection** (PR + CI obligatoires, exemption DeployKey) : Hermes, après fusion.
- **Secret dans un Environment restreint à `main`** : une PR ouverte depuis une branche du dépôt peut
  modifier `verifier.yml` et lire les secrets du dépôt sur `pull_request`. La condition du choix 1 ne
  protège que contre du code de PR honnête. Il faudrait séparer le job de publication et lui attacher un
  Environment à règle de branche. Reporté : changement de structure du workflow et réglage GitHub.
- **Clé chargée seulement dans l'étape de push** (au lieu du checkout) : moins d'exposition aux
  dépendances npm. Reporté : s'écarte de la forme demandée.
- **Réduire `contents: write` à `read`** dans les jobs qui poussent par clé : durcissement, hors
  « rien d'autre ne change ».
- **Relance automatique du push** (`git pull --rebase` + nouvel essai) en cas de course : n'existe pas
  aujourd'hui, non ajoutée.
- **Lancer le contrôle de rendu après chaque synchro** (retirer la garde du choix 3) : option de qualité
  à décider séparément.
- **Supprimer le `curl` de republication Pages**, devenu redondant si le push par clé déclenche Pages :
  conservé, inoffensif.
- **Lancer `node --test tests/` dans la CI « Construction du site »** : protégerait les invariants à
  chaque PR. Reporté : modification de la CI au-delà de la demande. À proposer à Angelo.

## Risques

1. **Exemption DeployKey non vérifiée dans l'interface** sur un dépôt personnel. Si elle n'est pas
   disponible, la règle bloquera aussi la clé. Hermes devra passer par l'API (`bypass_actors` avec
   `actor_type: DeployKey`). Une exemption DeployKey couvre **toutes** les deploy keys en écriture : il
   ne faut en garder qu'une.
2. **`refresh-programmes.yml`** ouvre sa PR avec le jeton par défaut, donc sans déclencher la CI. Avec
   « CI obligatoire », cette PR ne pourra pas être fusionnée sans relancer la CI à la main. Le problème
   existe déjà, mais la règle le rendra bloquant. À signaler à Hermes.
3. **Exfiltration par PR** (voir Hors périmètre) : risque résiduel principal tant que le secret reste au
   niveau du dépôt.
4. **Garde basée sur le nom d'auteur** : si quelqu'un change `git config user.name` dans un workflow, la
   garde ne joue plus. Le test C7 fige le nom des deux côtés.
5. **Run robot ignoré dans le groupe `concurrency`** (relevé pendant la construction) : chaque push
   par clé crée un run de `verifier.yml`, ignoré par la garde mais membre du groupe
   `construction-refs/heads/main`. GitHub ne garde qu'un run en attente par groupe. Si un run humain
   attend derrière un run en cours, le run robot qui arrive peut le remplacer et ne rien faire. Impact
   faible : la synchro a déjà régénéré et vérifié les pages sur un `main` qui contient ce commit. On perd
   seulement le contrôle de rendu après fusion de ce commit humain. `concurrency` est figé par C5 et
   reste inchangé.
6. **Retour arrière** : revert de la PR. Tant que la règle n'est pas posée, le jeton fonctionne à nouveau.

## Pour Hermes, après fusion

1. Lancer `gh workflow run sync.yml` et vérifier C9 avant de poser la règle. Tant qu'elle n'est pas posée,
   un échec de clé reste rattrapable.
2. Poser la règle : PR obligatoire, check « Construction du site » obligatoire, pas de force-push, avec
   exemption DeployKey. Si l'interface ne la propose pas, passer par l'API `bypass_actors`
   (`actor_type: DeployKey`, `actor_id: null`).
3. Ne garder **qu'une** deploy key en écriture : l'exemption les couvre toutes.
4. La PR de `refresh-programmes.yml`, ouverte avec le jeton par défaut, ne déclenchera pas la CI requise.
5. Envisager de déplacer `DATA_PUSH_KEY` dans un Environment restreint à `main` (risque 3).

## Questions ouvertes

Aucune bloquante. Les choix 1 à 7 sont à confirmer ou à défaire par Angelo à la relecture de la PR.

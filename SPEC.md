---
risk: routine
---

# Spec : une source relue dont la destination meurt est de nouveau signalée — V1

Remplace la spec précédente (accueil équitable et retraits documentés), livrée par la PR #37 et conservée dans git.

## Objectif

Une adresse de source a été relue : elle redirige vers le même document, la décision est `verifiee`, le lien reste sur le
site. Plus tard, la nouvelle adresse tombe en 404. Le robot du lundi le constate, mais personne n'est prévenu : le
contrôle compare seulement la destination, qui n'a pas changé. Le lecteur clique et tombe sur une erreur, alors que la
Méthodo promet que « chaque cas est ensuite relu ».

- **Pour le lecteur** qui vérifie une mesure : un lien mort ne reste pas en place sans que quelqu'un l'apprenne.
- **Pour la personne qui tient les sources à jour** : la liste « à relire » contient tous les cas à revoir, et eux seuls.

Le succès : le signalement dépend de ce que le robot a constaté, pas de la présence d'une destination.

## Faits

| Fait | Statut |
|---|---|
| `aRelire` ne compare la date du constat à celle de la relecture que si `vers` est vide | **Lu** (`scripts/lib-liens.mjs:159`) |
| Les 16 décisions `verifiee` réelles, simulées en 404, 500 et 307 à la même destination : 0 signalée | **Mesuré** le 24/12/2026, sans rien écrire |
| Les mêmes en 200 avec du HTML : 0 signalée non plus, y compris l'adresse dont la destination est un PDF (`pion1558.pdf`) | **Mesuré** |
| Cause de ce dernier cas : `classer` rend `autre-page` ou `autre-domaine` avant de regarder le format | **Lu** (`scripts/lib-liens.mjs:62-66`) |
| « L'adresse répond à nouveau » est déduit de l'absence de constat ; or le robot ne demande que les adresses citées | **Lu** (`scripts/lib-liens.mjs:195`, `scripts/controler-liens.mjs:29`) |
| Une `perdue` en 403 ne produit déjà pas ce message (`nonVerifiables` est pris en compte), mais aucun test ne le garantit | **Lu** |
| Le filtre du résumé de secours est dans `construireBio`, qu'aucun test n'appelle directement ; le seul passage par la synchro simule un réseau toujours en 404 | **Lu** (`scripts/lib-bio.mjs:205`, `tests/bio.test.mjs`) |
| Départ : 272 tests verts en 41 s ; `check-data` OK, avec une adresse « à relire » (Le Monde), sans rapport avec ce lot | **Mesuré** |

## Choix tranchés (mode headless, à relire par Angelo)

1. **Ce qui déclenche un nouveau signalement**, pour une adresse `verifiee` :

   | Constat du robot | Signalé si |
   |---|---|
   | Destination différente de celle relue, ou décision sans `vers` | toujours (inchangé) |
   | `autre-page`, `autre-domaine`, `accueil`, même destination | jamais : la page relue répond |
   | Tout autre constat (`erreur`, `injoignable`, `redirection-illisible`, `autre-format`), avec ou sans destination | le constat est postérieur à la relecture |

   La liste écrite dans le code est celle des constats **normaux**. Un type de constat ajouté plus tard sera donc signalé
   par défaut, au lieu d'être tu.

2. **La date seule ne suffit pas.** Après une panne passagère, le retour à la normale donne aussi un constat récent. Il ne
   doit pas être signalé.

3. **Un PDF renommé qui rend une page HTML devient `autre-format`.** La demande veut ce constat signalé « avec ou sans
   redirection » ; aujourd'hui `classer` ne le produit jamais après une redirection. Règle : c'est l'extension de
   l'adresse **finale** qui compte, et `vers` est conservé.

   | Option | Effet |
   |---|---|
   | **Retenue : extension de l'adresse finale** | un `.pdf` redirigé vers une page ordinaire garde son constat actuel ; aucun constat existant ne change de type sans que le document ait changé |
   | Écartée : extension de l'adresse citée | un document passé légitimement de PDF à page web serait signalé à tort |
   | Écartée : enregistrer le type de chaque réponse | plus complet, mais change le format de `liens-controle.json` pour un seul cas connu |

4. **Même jour : pas de signalement** (comparaison stricte, inchangée). Les deux dates n'ont pas d'heure : un constat du
   jour de la relecture est supposé vu par la personne qui relit. **Limite** : une page qui meurt le jour même, après la
   relecture, n'est pas signalée tant que le constat reste identique. L'inverse signalerait à tort chaque décision
   prise le jour du contrôle.

5. **Les réponses 401, 402, 403 et 429 restent hors du signalement**, y compris après une redirection. Le site refuse les
   robots, cela ne dit rien du document (règle existante, README). La demande ne les cite pas.

6. **« L'adresse répond à nouveau » seulement pour une adresse encore citée.** Sinon, le robot ne l'a pas demandée et
   n'en sait rien. L'avertissement « adresse qui n'est plus citée, décision à retirer » reste.

7. **Lever un signalement** : relire, puis mettre `reluLe` à jour, ou écrire `perdue`. C'est déjà le fonctionnement ; le
   README ne le dit pas, il le dira. Aucun nouveau champ.

8. **La Méthodo ne change pas** : sa phrase devient vraie. Donc ni `js/app.js`, ni pages à régénérer.

## Exemple de message attendu

```
source https://exemple.fr/ancienne à relire : erreur (404) vers https://exemple.fr/nouvelle, constaté le 2027-01-04, après la relecture du 2026-12-24
```

## Commandes

```bash
node --test tests/liens.test.mjs      # règle de signalement, classement, avertissements
node --test tests/bio.test.mjs        # résumé de secours
node --test tests/                    # tout, avant chaque commit (41 s)
node scripts/check-data.mjs           # données, avant chaque commit
```

`check-data` et les fichiers de test sont indépendants. En trois groupes lancés en même temps, les 272 tests prennent 22 s
au lieu de 41 (mesuré) : `liens bio calendrier workflows`, `accueil affichage-sources tableau`, `dates retraits`.

## Structure et style

- `scripts/lib-liens.mjs` : `classer`, `aRelire`, `controlerRelus`. Fonctions pures, signatures inchangées.
- `scripts/lib-bio.mjs` : lu, pas modifié.
- `tests/liens.test.mjs`, `tests/bio.test.mjs` : `node:test`, sans réseau extérieur, noms en français.
- `README.md`, « Relire les adresses de sources ».

Style : fonctions courtes, commentaire qui dit pourquoi, en français. Exemple existant :

```js
// « Non vérifiable par un robot » ne veut pas dire « perdue »
if ([401, 402, 403, 429].includes(code)) return rendre('non-verifiable');
```

## Stratégie de test

- Fonctions pures : un cas par ligne du tableau du choix 1.
- Chaîne complète : serveur local, vrai `controler`, puis `construireControle`, puis `aRelire`, sur deux passages.
- Données réelles : toutes les décisions `verifiee` du fichier, sans figer leur nombre ni une adresse.
- Résumé de secours : `construireBio` avec un `fetch` simulé, remis en place à la fin même en cas d'échec.
- Deux comportements sont déjà corrects (C6, C7) : leurs tests passent d'emblée. Preuve qu'ils peuvent échouer : retirer
  temporairement la protection visée, constater l'échec, la remettre.

## Critères de réussite

| # | Critère | Vérification |
|---|---|---|
| C1 | Adresse `verifiee`, même destination, constat postérieur à la relecture : 404, 500, boucle, redirection illisible et autre format sont signalés ; `injoignable` aussi, sans destination. Le message donne le constat et les deux dates | `node --test tests/liens.test.mjs` |
| C2 | Même destination qui répond normalement : jamais signalée, même avec un constat récent (retour après une panne). Erreur datée du jour de la relecture ou d'avant : pas signalée | idem |
| C3 | Chaîne complète : une redirection relue passe de 200 à 404 au passage suivant ; elle est signalée, et ne l'est plus une fois `reluLe` mis à jour | idem, serveur local |
| C4 | Toutes les décisions `verifiee` réelles : en 404, 500 et 307 après la relecture, toutes signalées ; en réponse normale, aucune | idem |
| C5 | PDF redirigé vers un `.pdf` qui rend du HTML : `autre-format`, avec sa destination. Vers un vrai PDF ou vers une page ordinaire : constat inchangé | idem |
| C6 | `perdue` non citée : un seul avertissement, « plus citée ». `perdue` citée en 403 : aucun. `perdue` citée sans constat : « répond à nouveau », comme avant | idem ; échec constaté en retirant la prise en compte de `nonVerifiables` |
| C7 | Résumé de secours : une note de Wikipédia n'est pas gardée, un vrai résumé l'est, et il ne sert que si l'introduction manque | `node --test tests/bio.test.mjs` ; échec constaté en retirant le filtre |
| C8 | README : quand une adresse relue est signalée de nouveau, et comment lever le signalement | relecture ; `node scripts/check-data.mjs` |
| C9 | Aucune donnée, page générée ni fichier de `.claude/` modifié | après commit, `git diff --stat origin/main...HEAD` ne liste que `scripts/lib-liens.mjs`, `tests/liens.test.mjs`, `tests/bio.test.mjs`, `README.md`, `SPEC.md`, `tasks/plan.md` et `tasks/todo.md` |
| C10 | Tout est vert, aucun test existant retiré ni assoupli ; mêmes avertissements de `check-data` qu'au départ | `node --test tests/` ; `node scripts/check-data.mjs` ; `git diff origin/main...HEAD -- tests/` relu |

## Limites d'action

- **Toujours** : test écrit et vu rouge avant la correction ; `check-data` et tests verts avant chaque commit.
- **À demander** : nouvelle dépendance, changement d'un workflow, nouveau champ dans un fichier de `data/`.
- **Jamais** : modifier une mesure, une position, une biographie ou une décision de relecture ; toucher à `.claude/` ;
  faire d'un avertissement une erreur (le robot se bloquerait lui-même) ; affaiblir un test.

## Risques

1. **Plus de signalements le lundi.** Une panne de quelques heures chez un éditeur peut signaler plusieurs adresses.
   Atténué par le second essai déjà en place ; ce sont des avertissements, le lien reste et rien ne bloque.
2. **PDF sans extension.** Une destination comme `/telecharger?id=3` qui passe de PDF à HTML reste invisible (choix 3).
3. **Mort le jour de la relecture** : voir la limite du choix 4.
4. **`origin/main` non actualisé** pendant la conception : à vérifier par l'usine avant la PR.

## Hors périmètre

- Mesures, positions, biographies, décisions de relecture, `.claude/` (exclus par la demande).
- L'adresse du Monde « à relire » : c'est une décision éditoriale, à prendre à la tâche du lundi.
- Page remplacée par une autre à la même adresse : non repérée, limite déjà écrite dans la Méthodo.
- Enregistrer l'heure ou le type des réponses dans `liens-controle.json` (choix 3 et 4).
- Destination qui passe en 403 : elle reste dans `nonVerifiables`, sans sa destination.
- Lancer `node --test tests/` en CI : dette connue, changement de workflow à décider par Angelo.

## Questions ouvertes

Aucune.

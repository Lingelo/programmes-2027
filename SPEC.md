---
risk: routine
---

# Spec : le calendrier suit les nouvelles dates de la présidentielle (11 et 25 avril 2027) — V1

Remplace la spec précédente (clé de déploiement du robot), livrée par la PR #31 et conservée dans git.

## Objectif

Le 23/12/2026, l'Élysée a avancé l'élection d'une semaine. Le site publie encore l'ancien calendrier et
son compte à rebours est faux de sept jours.

Pour qui : les visiteurs, qui s'y fient pour savoir quand voter.

Le succès : partout où le site parle du calendrier, il donne les dates ci-dessous. Le robot quotidien ne
peut pas ramener les anciennes. Si le décret fixait un autre calendrier, on ne modifierait à la main
qu'un seul bloc de données.

| Échéance | Ancienne date | Date à publier |
|---|---|---|
| Décret de convocation des électeurs | au plus tard début février 2027 | au plus tard le 31 janvier 2027 (**pas encore publié**) |
| Clôture des parrainages | 12 mars 2027 | 5 mars 2027 au plus tard |
| 1er tour | 18 avril 2027 | dimanche 11 avril 2027 |
| 2nd tour | 2 mai 2027 | dimanche 25 avril 2027 |

## Faits et sources

| Fait | Statut |
|---|---|
| Tours les 11 et 25 avril ; décret « fin janvier 2027 » ; parrainages à partir du « lendemain de la publication du décret » | **Lu** : [Élysée, 23/12/2026](https://www.elysee.fr/emmanuel-macron/2026/12/23/communique-de-presse-1) |
| Date limite des parrainages « fixée au 5 mars 2027 » | **Lu** : [ICI, 23/12/2026](https://ici.fr/infos/elections/presidentielle-2027-l-election-aura-finalement-lieu-les-dimanches-11-et-25-avril-3393255) |
| La page service-public déjà citée par le site (`meta.election.source`) affiche les 11 et 25 avril, « Mise à jour le 23 décembre 2026 » : le lien reste bon | **Lu** : [A15053](https://www.service-public.gouv.fr/particuliers/actualites/A15053) |
| Second tour « le quatorzième jour suivant » | **Lu** : Constitution, article 7 |
| Décret au plus tard le **31 janvier** | Donné par la demande. L'Élysée écrit seulement « fin janvier » |
| Le 5 mars est le 6e vendredi avant le 11 avril, comme le 12 mars l'était pour le 18 avril ; le 31 janvier est 70 jours avant le 11 avril | **Calculé**. Règle légale non vérifiée : Légifrance a refusé la lecture (403) |
| Pages info.gouv.fr et vie-publique.fr de la demande | **Non lues** : 403 pour l'une, contenu vide pour l'autre |

## État actuel → état visé

```
AUJOURD'HUI                                    APRÈS
candidats.json  meta.election (tours)          candidats.json  meta.election  ◄── seul endroit à modifier
app.js          '2027-03-12' ×2                      │
build-site      « 12 mars 2027 »                     ├─► app.js (frise, signatures, fiches, bandeau)
og-images       « 18 avril 2027 »                    ├─► build-site (FAQ, JSON-LD) ─► pages générées
sync-parrain.   '2027-03-12' ×2                      ├─► og-images (exécuté par Hermes)
parrainages.json  copie écrite par le robot          └─► sync-parrainages ─► parrainages.json (copie)
README, CLAUDE.md  dates recopiées
                                               check-data compare tout cela à meta.election
```

Bloc visé dans `data/candidats.json` :

```json
"election": {
  "tour1": "2027-04-11",
  "tour2": "2027-04-25",
  "source": "https://www.service-public.gouv.fr/particuliers/actualites/A15053",
  "convocationAuPlusTard": "2027-01-31",
  "clotureParrainages": "2027-03-05",
  "sourceCloture": "https://ici.fr/infos/elections/presidentielle-2027-l-election-aura-finalement-lieu-les-dimanches-11-et-25-avril-3393255"
}
```

## Choix tranchés (mode headless, à relire par Angelo)

1. **Source unique : `meta.election`.** Le navigateur charge toujours `candidats.json` et les scripts
   concernés le lisent déjà. Les deux replis `'2027-03-12'` de `js/app.js` disparaissent : sans ce
   fichier, aucune page ne s'affiche.
   Les dates restent écrites, pas calculées depuis le 1er tour : le décret fait foi, pas une règle.
2. **`data/parrainages.json` garde un `calendrier`, copie écrite par le robot**
   (`{ "convocationAuPlusTard", "cloture" }`). Le site ne la lit plus. Elle reste parce que la demande la
   cite et que ce fichier public doit rester lisible seul.
   Compromis : après un changement de dates, il faut relancer `sync-parrainages`. `check-data` le dit.
3. **Le robot réécrit `calendrier` dans toutes ses sorties.** Aujourd'hui, si la source est
   indisponible pendant la collecte, `{ ...precedent }` (ligne 94) recopie l'ancien calendrier. Même
   correction pour la sortie « fichier ignoré », qui n'écrit rien.
4. **Texte d'ouverture** : « le lendemain de la publication du décret de convocation des électeurs, qui
   doit paraître au plus tard le 31 janvier 2027 ». Le 31 janvier est la limite du décret, pas de la
   collecte : elle peut donc ouvrir le 1er février. Pas de « attendu fin janvier » : la phrase
   deviendrait fausse dès la parution, alors que la page reste affichée jusqu'aux premiers parrainages
   publiés.
5. **README et CLAUDE.md ne recopient plus les dates.** Ils renvoient à `meta.election` et donnent la
   procédure. Sinon il y aurait trois endroits à modifier.
6. **Contrôle dans `check-data`, logique dans `scripts/lib-calendrier.mjs`** (fonctions pures,
   testables). Aucune liste noire des anciennes dates : tout est comparé à `meta.election`, donc le
   contrôle servira aussi au prochain changement.

   | Contrôle | Portée | Résultat |
   |---|---|---|
   | Cohérence | dates réelles ; convocation < clôture < tour1 ; tour2 = tour1 + 14 jours ; sources précises | erreur |
   | Clôture ≠ 6e vendredi avant le 1er tour | règle non relue dans la loi | avertissement |
   | Copie du robot | `parrainages.json.calendrier` | erreur « relancer sync-parrainages » |
   | Recherche de la liste officielle | `periode` couvre de la clôture au 2nd tour | erreur |
   | Dates écrites en dur | `js/`, `scripts/`, `templates/`, `.claude/skills/`, `.claude/agents/`, `README.md`, `CLAUDE.md` : tout jour de janvier à mai 2027, avec ou sans année, absent de `meta.election` **et** écrit sur une ligne qui contient un mot du calendrier | erreur, avec fichier et ligne |
   | Dates affichées | pages générées, zones ciblées (ci-dessous) | erreur « relancer build-site » |

   Formats reconnus : `2027-04-18`, `18/04/2027`, `18 avril 2027`, `18 avril`, `1er avril`. Une date suivie
   d'une autre année est ignorée. Mots du calendrier : `tour`, `clôture` / `cloture`, `parrainage`,
   `collecte`, `convocation`, `décret`, `scrutin` (casse ignorée). Sans cette condition, un commentaire
   « mesuré le 12/01/2027 » ou `MENTIONS_MAJ = '2027-02-10'` bloquerait commits et CI dès janvier.
   Elle suffit à détecter tous les endroits repérés aujourd'hui, et les dates de période de
   `sync-liste-officielle.mjs` n'ont pas besoin d'exception.

   Zones des pages : bandeau (toutes les pages), pastille, frise et `startDate` (accueil), réponses de la
   FAQ (`candidats/`, `signatures/`), introduction (`candidats/`), Ouverture et Clôture (`signatures/`), encart Parrainages (fiches).
   Le bandeau, `startDate` et la FAQ sont **obligatoires** : ne pas les trouver est une erreur. Les autres
   zones disparaissent normalement avec le temps (jalon passé, collecte ouverte) : on ne les compare que
   si elles sont présentes. On contrôle les pages présentes sur le disque, sans déduire leur liste de
   `candidats.json` : la CI lance `check-data` avant `build-site`, et un nouveau candidat n'a pas encore
   de page à ce moment.
7. **Pas de recherche globale dans les pages ni dans le contenu des candidats.** Une mesure ou une
   biographie peut citer un 18 avril légitime. Un faux positif bloquerait le robot deux fois par jour.
8. **Pages périmées = erreur de `check-data`.** Compromis : une PR qui change `meta.election` sans
   régénérer les pages sera rouge, avec la commande à lancer. Le robot n'est pas concerné, car il ne
   modifie jamais `meta.election`.
9. **`data/liste-officielle.json` ne change pas.** La période du 1er février au 31 mai couvre la clôture
   (5 mars) et le 2nd tour (25 avril). « mars 2027 » pour la liste officielle et « début 2027 » pour la
   collecte restent cohérents : textes conservés.
10. **`meta.contenuMisAJour` ne change pas** : le site l'affiche comme « Programmes vérifiés le ».
11. **Aucune date réelle du calendrier figée dans `tests/` ni dans un exemple en commentaire** (ajouté
    pendant la construction). Un test qui fige le 11 avril serait un deuxième endroit à modifier et rendrait
    C7 faux. Les tests permanents contrôlent la cohérence des vraies données ; les valeurs de C1 et C8 sont
    vérifiées une fois et notées dans `tasks/todo.md`.

## Commandes

```bash
node scripts/check-data.mjs          # données + calendrier (hook de commit)
node --test tests/                   # tests, dont le nouveau tests/calendrier.test.mjs
node scripts/build-site.mjs          # régénère les pages
node scripts/verifier-rendu.mjs      # rendu réel (Playwright)
```

Procédure si le décret change une date, à écrire dans le README : modifier `meta.election`, puis lancer
`node scripts/sync-parrainages.mjs`, `node scripts/build-site.mjs` et `node scripts/check-data.mjs`.

## Structure touchée

```
data/candidats.json             → bloc meta.election seulement
data/parrainages.json           → calendrier (écrit par le script)
js/app.js                       → lecture de meta.election
scripts/lib-calendrier.mjs      → nouveau : contrôles et format des dates
scripts/check-data.mjs          → appel des contrôles
scripts/build-site.mjs, scripts/og-images.mjs, scripts/sync-parrainages.mjs → dates dérivées
tests/calendrier.test.mjs       → nouveau
README.md, CLAUDE.md            → renvoi à la source et procédure
pages générées, sitemap.xml     → build-site
```

## Style

Code et commentaires en français, modules ES sans dépendance ajoutée, messages d'erreur qui disent quoi
faire :

```js
// Toutes les dates viennent de meta.election : aucune date du calendrier n'est écrite dans ce fichier.
const calendrier = { convocationAuPlusTard: election.convocationAuPlusTard, cloture: election.clotureParrainages };
```

## Stratégie de test

`node:test` et `node:assert/strict`, messages en français, rouge d'abord.

- **Unitaire** : chaque contrôle de `lib-calendrier.mjs`, cas valide et cas en échec. Un contrôle qui ne
  trouve pas sa zone obligatoire échoue.
- **Script** : `sync-parrainages.mjs` lancé avec `--sortie` temporaire, sans réseau externe. Une URL
  locale injoignable teste l'absence de source ; une URL `data:` fournit des parrainages (`fetch` de Node
  la lit, vérifié).
- **Rendu** : `js/app.js` exécuté dans jsdom avec d'autres dates (`valeursCalculees`, paramètres
  `donnees` et `extraction`). L'affichage doit suivre.
- **Bout en bout** : copie temporaire du dépôt, autre calendrier dans `meta.election`, puis synchro,
  build et `check-data`.

Aucun test ne fige « J-N » : la valeur dépend du jour. Les tests de rendu prennent un calendrier fictif
lointain : avec les vraies dates, les jalons passés sortent de la frise et les tests casseraient au printemps.
Le bout en bout prend un autre calendrier de 2027, compris dans la période de recherche de la liste officielle :
hors de cette période, `check-data` le refuse, à raison.

## Critères de réussite

| # | Critère | Vérification |
|---|---|---|
| C1 | `meta.election` contient les quatre dates du tableau « Date à publier » et les deux sources | lecture unique, notée dans `tasks/todo.md` (choix 11) |
| C2 | Les pages générées affichent les nouvelles dates dans toutes les zones du choix 6 | `node scripts/build-site.mjs` puis `node scripts/check-data.mjs` |
| C3 | Aucune ancienne date du calendrier dans les sources ni dans les pages (`18 avril`, `2 mai`, `12 mars`, formes ISO et `JJ/MM/AAAA`, « début février 2027 »). Exclus : `SPEC.md`, `tasks/`, `tests/`, `node_modules/` et les données de candidats | recherche avec l'outil Grep, chaque résultat restant justifié |
| C4 | Compte à rebours : frise, bandeau et en-tête visent le 11 avril et donnent le même nombre de jours | `node scripts/verifier-rendu.mjs` |
| C5 | `sync-parrainages` écrit le calendrier de `meta.election` dans ses quatre cas : pas de source ; précédent `en-cours` avec l'ancienne clôture ; parrainages reçus ; fichier d'une élection passée | `node --test tests/` |
| C6 | `check-data` échoue, en nommant le fichier, si on introduit une date divergente dans : `js/app.js`, un script, `README.md`, `CLAUDE.md`, `parrainages.json`, une page générée, `meta.election` (tour2 ≠ tour1 + 14 jours) | `node --test tests/` |
| C7 | Un seul endroit à modifier : avec d'autres dates dans `meta.election`, synchro et build suffisent à rendre `check-data` vert, sans toucher au code ni à la documentation | `node --test tests/` |
| C8 | Aucun texte ne dit que le décret est publié ; « 31 janvier 2027 » apparaît sur `signatures/` et dans sa FAQ | `check-data` (FAQ et page comparées à `meta.election`) et relecture |
| C9 | Pas de faux positif : `check-data` reste vert avec « 18 avril 2027 » dans une mesure de candidat, « 1er tour du 18 avril 2025 » ou « mesuré le 12/01/2027 » dans un script, `MENTIONS_MAJ = '2027-02-10'` dans `js/app.js` | `node --test tests/` |
| C10 | `check-data` reste sous 20 s (le hook d'édition coupe à 30 s) | durée mesurée et notée dans `tasks/todo.md` |
| C11 | Périmètre : `candidats.json` ne change que dans `meta.election` ; `data/liste-officielle.json`, `img/`, `css/` et `.github/` intacts ; tests existants verts et inchangés | `git diff --stat main`, `node --test tests/` |

## Limites

- **Toujours** : `check-data` et `node --test tests/` verts avant chaque commit ; pages produites par
  `build-site`, jamais à la main.
- **Demander d'abord** (noté pour Angelo, pas fait) : changer la mise en page, les workflows ou les hooks.
- **Jamais** : écrire que le décret est publié ; commenter le changement de dates ; modifier un candidat ou
  un programme ; lancer `og-images` ; affaiblir un contrôle existant.

## Hors périmètre (reporté)

- **Images de partage** : `img/og/accueil.png` affiche « 18 avril 2027 » jusqu'à ce qu'Hermes lance
  `node scripts/og-images.mjs` après la fusion. Le script sera corrigé ici.
- **Vote le samedi** (10 et 24 avril) dans plusieurs territoires d'outre-mer et pour certains électeurs :
  annoncé par l'Élysée et service-public, absent du site aujourd'hui. Utile aux visiteurs concernés, à
  proposer à part.
- **Lien vers la source du 5 mars sur la page Signatures** : la frise y renvoie comme source, mais la page
  n'en affiche pas. `sourceCloture` est mis dans les données pour le permettre.
- **`data/candidats.json` ligne 4847** : « avant le premier tour (au plus tard début avril 2027) » est le
  contenu d'une fiche. Pas contredit par le 11 avril, mais à relire à la tâche du lundi.
- **Date réelle du décret** une fois publié : le site dira toujours « au plus tard le 31 janvier ».

## Risques

1. **Conflit avec le robot** : il pousse deux fois par jour sur `main` des pages régénérées et
   `parrainages.json`. Cette PR modifie les mêmes fichiers. Si `main` a avancé, il faut l'intégrer dans la
   branche et relancer la synchro et le build, pas fusionner ces fichiers à la main.
2. **Faux positif qui bloque la synchro** : `check-data` tourne avant chaque publication du robot. D'où la
   recherche limitée aux fichiers que le robot n'écrit pas, et les zones ciblées dans les pages (C9).
3. **Contrôle non exhaustif** : il ne détecte ni une date sans mot du calendrier sur sa ligne, ni une date
   construite en code (`new Date(2027, 3, 18)`), ni un mois seul (« mars 2027 »).
4. **Décret différent de l'annonce** : la procédure du README s'applique ; C7 prouve qu'elle suffit.

## Questions ouvertes

Aucune bloquante. Les choix 2, 4 et 8 méritent la relecture d'Angelo.

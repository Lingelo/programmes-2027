# Programmes 2027 — le comparateur

**Site : https://lingelo.github.io/programmes-2027/**

Site non partisan pour comparer les programmes des candidats à l'élection présidentielle 2027
(dates : `meta.election` dans `data/candidats.json`, voir « Changer une date du calendrier »).

- **Mobile first**, thème jaune / noir inspiré de taxe-au-giga.fr
- Fiches candidats : photo, **biographie** (naissance, formation, métiers, parcours, intro Wikipédia), parti et couleur, bord politique, slogan, mesures phares, **programme détaillé par thème** avec la source de chaque mesure
- **Boussole politique et positions sur 40 propositions** (données ouvertes [France-Vote](https://www.france-vote.fr/donnees), CC BY 4.0), candidats les plus proches et les plus éloignés
- **Comparateur** jusqu'à 4 candidats : tableau « en un coup d'œil » + colonnes thème par thème (lien partageable), avec la même largeur de colonne pour chacun
- **Compteur des parrainages** (500 signatures) : jauge par candidat, nombre de départements, courbe d'évolution, classement — d'après les données ouvertes du Conseil constitutionnel
- Vue **par thème** : tous les candidats sur un même sujet
- **Un seul ordre partout** : de la gauche vers la droite, puis alphabétique dans un même bord (voir « Ordre des candidats »)
- **Duels du jour** sur l'accueil : chaque personne ayant une page de duel y figure une fois par jour, selon une rotation calculée sur la date (à Paris), sans autre critère (`duelsDuJour` dans `js/app.js`)
- Aucune dépendance côté site : HTML + CSS + JS, données dans `data/candidats.json`

## Lancer en local

Le site est fait de vraies pages HTML (une par candidat, thème, duel…) générées à partir
des données, pour le référencement :

```bash
npm install
npm run build                 # régénère index.html, candidat/, theme/, comparer/, sitemap.xml…
cd .. && python3 -m http.server 8080
# puis http://localhost:8080/programmes-2027/
```

`npm run og` régénère les images de partage (`img/og/`) et les icônes (nécessite Playwright).

## Outils pour Claude Code

- `CLAUDE.md` : règles du projet (sources 2027, neutralité, circuit PR, pièges connus).
- Skills `.claude/skills/` : `ajouter-candidat`, `maj-programme`, `verifier-rendu`.
- Sous-agent `.claude/agents/verificateur-sources` : relit les sources d'un lot de modifications (lecture seule).
- Hooks `.claude/settings.json` : `check-data` après chaque modification de `data/*.json` et avant tout `git commit` (bloquant).
- `scripts/verifier-rendu.mjs` : contrôle de rendu dans un vrai navigateur, aussi lancé par le robot GitHub sur chaque PR.
  Sur place : `npm install --no-save playwright`, puis `npx playwright install chromium`.

## Référencement (SEO)

- Une page statique par contenu : 31 fiches, 10 thèmes, 325 duels au 24/12/2026 (« X ou Y : comparatif des programmes 2027 »), signatures, méthodo
- Titre, description, adresse canonique, Open Graph et Twitter propres à chaque page, image de partage par candidat
- Données structurées schema.org : `WebSite`, `ProfilePage`/`Person`, `Event` (l'élection), `BreadcrumbList`, `FAQPage`
- `sitemap.xml`, `robots.txt`, `manifest.webmanifest`, liens internes (duels, pied de page)
- Pages régénérées automatiquement à chaque modification de `main` (`verifier.yml`) et à chaque synchro

## Mise à jour automatique

| Robot | Fréquence | Ce qu'il fait |
|---|---|---|
| `sync.yml` | 2 fois par jour | Lit Wikipédia et Wikidata : photos des nouveaux candidats, biographies, **parrainages** (Conseil constitutionnel, dès l'ouverture de la collecte début 2027), **liste officielle des candidats** (décision du Conseil constitutionnel, recherchée automatiquement de février à mai 2027), signale les nouveaux candidats déclarés repérés sur **Wikipédia et France-Vote** (`data/veille.json`, affiché sur le site), redéploie. Le lundi matin et à chaque lancement manuel : contrôle les **adresses des sources** (`data/liens-controle.json`, voir « Relire les adresses de sources ») |
| Tâche programmée claude.ai | chaque lundi, 11 h 23 | Une session Claude cherche les nouvelles annonces de programme (sources 2027 uniquement) et **ouvre une Pull Request à relire** (rien n'est publié sans validation humaine) |
| `refresh-programmes.yml` | chaque lundi (optionnel) | Même travail via l'API Anthropic, seulement si le secret `ANTHROPIC_API_KEY` est configuré ; sinon il s'arrête sans rien faire |
| `verifier.yml` | à chaque modification et pull request | Vérifie les données et **régénère les pages statiques** ; GitHub Pages (mode « Deploy from a branch », `main`, racine) publie ensuite |

### Mise en route (une seule fois)

1. Fusionner sur la branche `main`.
2. **Settings → Pages → Source : Deploy from a branch → `main` / (root)**.
3. (Optionnel, pour la mise à jour des programmes) **Settings → Secrets → Actions** : ajouter `ANTHROPIC_API_KEY`.
   Sans ce secret, le robot hebdomadaire s'arrête proprement.
4. **Settings → Actions → General** : cocher « Allow GitHub Actions to create and approve pull requests ».
5. **Clé de déploiement du robot** : créer la deploy key en écriture et le secret `DATA_PUSH_KEY`
   (procédure ci-dessous). Sans ce secret, la synchro échoue dès sa première étape avec un message explicite.

### Clé de déploiement du robot

**Pourquoi.** La branche `main` est protégée : pull request et CI obligatoires, pas de force-push
(règle posée après l'arrivée de cette clé ; avant, le jeton par défaut suffisait). Les
robots `sync.yml` et `verifier.yml` doivent pourtant y pousser les données et les pages régénérées. Le
jeton par défaut de GitHub Actions ne peut pas être exempté d'une règle sur un compte personnel. Ces robots
poussent donc avec une **clé SSH de déploiement**, la seule exemptée de la règle.

**Où.**
- Clé privée : secret Actions `DATA_PUSH_KEY` (**Settings → Secrets and variables → Actions**).
  Personne ne la relit ; les workflows vérifient seulement qu'elle n'est pas vide.
- Clé publique : **Settings → Deploy keys**, avec « Allow write access ».
- Exemption : dans la règle de protection de `main` (**Settings → Rules → Rulesets**), liste
  d'exemption (« Bypass list »), type « Deploy key ». Si l'interface ne la propose pas, passer par l'API
  (`bypass_actors`, `actor_type: DeployKey`).

**Qui l'utilise.**
- `sync.yml` : à chaque synchro.
- `verifier.yml` : seulement pour un run sur `main` qui n'est pas une pull request. Une PR exécute du
  code non fusionné : elle garde le jeton par défaut et ne voit jamais la clé.
- Un push fait avec cette clé relance les workflows `on: push`. `verifier.yml` ignore donc les commits
  signés `programmes-2027-bot`.

L'exemption « Deploy key » couvre **toutes** les deploy keys en écriture du dépôt : n'en garder qu'une.

**Remplacer la clé** (fuite suspectée, rotation) :

1. Générer une paire de clés hors du dépôt, sans phrase de passe (le robot ne peut pas en saisir) :
   `ssh-keygen -t ed25519 -N "" -C "programmes-2027 robot" -f /chemin/hors/depot/programmes-2027-robot`
2. **Settings → Deploy keys → Add deploy key** : coller le contenu du fichier `.pub` et cocher
   « Allow write access ».
3. Mettre à jour le secret avec la clé privée :
   `gh secret set DATA_PUSH_KEY < /chemin/hors/depot/programmes-2027-robot`
   (ou **Settings → Secrets and variables → Actions → `DATA_PUSH_KEY` → Update**).
4. Tester : `gh workflow run sync.yml`, puis lire le log de l'étape « Commit ». Le run doit être vert.
   Le log contient soit « Rien de nouveau. », soit `To github.com:…` (push par SSH).
5. Supprimer l'ancienne deploy key (**Settings → Deploy keys**), puis les deux fichiers locaux.
6. Vérifier que la règle de `main` exempte toujours le type « Deploy key ».

## Modifier les données

Tout est dans `data/candidats.json` :

```jsonc
{
  "id": "philippe", "prenom": "Édouard", "nom": "Philippe",
  "parti": "Horizons", "partiCourt": "HOR",
  "bord": "centre-droit",          // voir la liste "bords"
  "couleur": "#1D3E8F",            // couleur du parti
  "wiki": "Édouard_Philippe",      // titre fr.wikipedia -> photo automatique
  "programme": "partiel",          // complet | partiel | non publié
  "programmeModifieLe": "2026-12-16",       // écrits par dater-programmes.mjs, jamais à la main
  "programmeEmpreinte": "3f9a1c0b7e42",     // (voir « Dater un programme »)
  "positions": { "retraite": "..." },          // tableau « en un coup d'œil »
  "propositions": { "travail": [ { "titre": "...", "detail": "...", "source": "https://..." } ] }
}
```

`npm run check` vérifie la cohérence avant publication.

### Dater un programme

Chaque fiche affiche la date de **notre** dernière modification des mesures ou des positions du candidat
(`programmeModifieLe`). Ce n'est pas la date d'une annonce. `programmeEmpreinte` résume le contenu daté : si une mesure
change sans nouvelle date, `check-data` échoue, au commit comme sur la pull request.

**Après toute modification de mesures ou de positions, en dernier, juste avant le commit** :

```bash
node scripts/dater-programmes.mjs     # date du jour (à Paris) pour les candidats modifiés, et eux seuls
node scripts/check-data.mjs
node scripts/build-site.mjs
```

La relancer après chaque retouche demandée en relecture. `refresh-programmes.mjs` date lui-même les candidats qu'il modifie.

| Compte comme un changement | Ne compte pas |
|---|---|
| mesure ajoutée, retirée, reformulée, changée de thème ; position modifiée ; source remplacée | ordre, espaces, forme des apostrophes et des guillemets ; biographie, photo, slogan, statut, phares ; grille des 40 propositions |

Cas particuliers :

- **`null`** : on ne sait pas, ou il n'y a encore ni mesure ni position. La fiche n'affiche rien. Ne jamais écrire une
  date supposée.
- **Conflit git entre deux pull requests** sur le même candidat : résoudre les mesures, garder l'une des deux
  empreintes, puis lancer la commande.
- **Modification annulée en relecture** : le contenu est revenu à celui de `main`, mais la commande laisserait la date
  du jour. Recopier les deux champs de `main` pour ce candidat.
- **Vérifier ou retrouver une date** : `node scripts/dater-programmes.mjs --depuis-git` affiche, pour chaque candidat, la
  date et le commit d'après l'historique ; il n'écrit que les dates absentes. Un écart de quelques jours est normal :
  l'historique donne le jour de la fusion, la commande celui de la modification.
- **Limite** : une date changée à la main sans changement de contenu n'est pas détectée. Elle se voit dans la pull request.

### Ne plus publier une fiche sans retrait de candidature

Une personne qui ne figure plus ni parmi les « candidats déclarés » de Wikipédia, ni sur France-Vote, n'a plus de fiche
(Méthodo, « Qui a une fiche ? »). Ce n'est pas un retrait : ne pas utiliser `retiré`, `retires` ni `pressentis`.

1. Lire les deux listes le jour même. Pour France-Vote, c'est la page https://www.france-vote.fr/candidats (statut
   « Candidature déclarée »), celle que lit `scripts/veille-francevote.mjs`. Une absence de `data/francevote.json` ou des
   données ouvertes de France-Vote ne prouve rien : elles ne couvrent que les candidats évalués sur les 40 propositions.
2. Supprimer son entrée dans `data/candidats.json`, `data/positions-complementaires.json` et `data/reference.json`, et ses
   images dans `img/candidats/` et `img/og/` ; chercher son identifiant dans `scripts/` et `tests/`. Un commit par personne,
   sans les pages, pour pouvoir revenir sur l'une sans l'autre avant la fusion.
3. Lancer `og-images.mjs`, puis `build-site.mjs`.

Si la personne figure de nouveau sur l'une des listes : la fusion se fait en squash, donc ne pas annuler le commit de `main`,
qui contient aussi le reste de la pull request. Reprendre ses entrées (`git show <commit>:data/candidats.json`) et ses images
(`git checkout <commit> -- img/candidats/<id>.jpg`) dans un commit antérieur à la fusion, puis relire ses mesures : elles
peuvent avoir vieilli.

Aucun robot ne détecte ces sorties : comparer les fiches aux deux listes à la main, à la tâche du lundi. Un retour n'est
signalé par la veille que si la personne est sur France-Vote ou a un article Wikipédia.

### Documenter un retrait

Quand un candidat quitte la course : passer son `statut` à « retiré », puis l'ajouter à la liste `retires` de
`data/candidats.json`. Elle alimente « Ils ne sont plus en lice », sur l'accueil et la page des candidatures.

```jsonc
{
  "nom": "Camille Dupont", "parti": "Nom du parti",
  "motif": "retrait",              // retrait (annoncé) | primaire (arrêtée par le résultat) | sans-annonce (rien trouvé)
  "retrait": "2026-12-03",         // null si le jour n'est pas établi ; toujours null pour sans-annonce
  "sources": [ { "titre": "…", "editeur": "…", "date": "2026-12-03", "url": "https://…" } ],   // une au moins
  "ralliement": {                  // null : cherché, rien trouvé
    "a": "Alix Martin",            // la personne soutenue, prénom et nom comme sur sa fiche
    "source": { "titre": "…", "editeur": "…", "date": "2026-12-05", "url": "https://…" }
  },
  "verifieLe": "2026-12-24"        // jour de la dernière recherche
}
```

Une personne seulement pressentie, sans candidature trouvée, va dans `pressentis` (« Pourraient se déclarer »), pas ici.

**Ce qui compte comme un ralliement**, avec la même règle pour tous. À partir de son retrait ou du résultat de la primaire,
la personne :

- annonce elle-même qu'elle soutient une candidature ou votera pour elle, sans faire dépendre ce soutien d'une condition et
  sans se limiter au second tour ;
- ou exerce une fonction nommée dans cette campagne (porte-parole, comité politique…).

Sans annonce de retrait trouvée (`sans-annonce`), ou si le jour n'est pas établi, la même règle s'applique, sans borne de
date. Une attente, une exigence ou une critique exprimée à côté du soutien ne l'annule pas ; « je le soutiendrai si… » n'est
pas un soutien annoncé.

Ne comptent pas : le vote de son parti, un engagement pris avant une primaire, un rapprochement prêté par la presse, un
simple souhait de victoire. Dans le doute : `null`. Le site écrit alors « aucun ralliement annoncé à notre connaissance ».

- **Ouvrir chaque source** avant de l'écrire. Le jour d'un article n'est pas forcément celui du retrait : si la source ne
  dit pas le jour, mettre `null`.
- **Revérifier** : `check-data` avertit quand un « aucun ralliement » a plus de 30 jours, ou quand la personne soutenue
  n'est plus en lice. Refaire la recherche, puis mettre `verifieLe` à jour, même si rien n'a changé.
- `check-data` refuse un ralliement ou un retrait sans source précise et datée, un champ inconnu (il n'y a pas de note
  libre), une date future, un ralliement antérieur au retrait, une personne encore en lice dans `candidats` et un doublon.
  Règle : `scripts/lib-retraits.mjs`.

### Ordre des candidats

De la gauche vers la droite par bord politique, puis, dans un même bord, par ordre alphabétique du nom tel qu'il s'affiche,
sans tenir compte des accents ni des majuscules (« de Villepin » est à D, « Le Pen » à L). À nom égal, le prénom départage.
La place d'un candidat dans `data/candidats.json` ne compte pas : l'ajouter à la fin suffit.

- Règle : `comparerCandidats` dans `js/app.js`, que `build-site.mjs` lit aussi. Elle départage toutes les égalités.
- L'adresse d'un duel suit cet ordre. Pour deux candidats d'un même bord, l'adresse inverse existe aussi, avec le même
  contenu et un `canonical` vers la bonne : les liens déjà partagés restent valables.
- Changer le bord ou le nom d'un candidat change donc l'adresse de ses duels.

### Dire de quand datent les sources

La Méthodo (« De quand datent les sources ») distingue trois provenances : ce que le site relève, les positions reprises de
France-Vote, dont certaines sources sont anciennes, et les positions relevées par le site. Les nombres sont calculés au rendu.
`check-data` les recompte à part (`scripts/lib-periodes.mjs`) et échoue si :

- un nombre ou une année ne correspond pas aux données ;
- une période de sources (« depuis 2025 », « 2025 ou 2026 »…) est écrite sans dire pour quelle provenance ;
- une position relevée par le site a une source d'avant 2025.

Pour parler d'une période dans la Méthodo : placer la phrase dans un élément `data-periode="…"`, et chaque nombre tiré des
données dans `data-fait="…"`. Un texte recopié de France-Vote porte `data-externe` : il n'est pas contrôlé, sinon une
mise à jour bloquerait le robot.

### Changer une date du calendrier

Les dates de l'élection ne sont écrites qu'à un endroit : `meta.election` dans `data/candidats.json`
(les deux tours, la clôture des parrainages, la date limite du décret de convocation, et leurs sources).
Modifier ce bloc, puis lancer :

```bash
node scripts/sync-parrainages.mjs     # recopie le calendrier dans data/parrainages.json
node scripts/build-site.mjs           # régénère les pages
node scripts/check-data.mjs           # refuse toute date qui diverge de meta.election
```

L'image de partage de l'accueil affiche aussi le 1er tour : la régénérer avec `npm run og`.

### Quelles listes de parrainages le robot accepte

`sync-parrainages.mjs` essaie le site du Conseil constitutionnel (JSON, puis CSV), puis data.gouv.fr. Les règles sont dans
`scripts/lib-parrainages.mjs`, partagées avec `check-data` :

- **Producteur** : sur data.gouv.fr, seulement l'organisation `540f9a01a3a72928898af4a3` (Conseil constitutionnel). Un nom
  ou un titre ressemblant ne suffit pas. L'identifiant est noté dans le champ `organisation` de `data/parrainages.json`.
- **Forme** : colonnes candidat, département et date de publication ; un candidat et une date réelle, passée, à chaque
  ligne. Une seule ligne fausse fait refuser le fichier entier, plutôt que d'afficher un total amputé.
- **Date** : une liste dont la dernière publication est plus ancienne que celle des chiffres affichés est refusée, et la
  source suivante essayée (la copie de data.gouv.fr peut être en retard sur le site). À date égale, un total en baisse est accepté :
  ce peut être une correction. Si le Conseil retire sa dernière publication, supprimer `data/parrainages.json` et relancer le robot.
- **Refus ou panne** : les derniers chiffres officiels restent affichés ; sans eux, la page revient à « pas encore
  ouverte ». La raison du refus est un avertissement dans le journal du robot.

Si un vrai fichier du Conseil est refusé (nouveau format, ligne vide), le compteur ne bouge plus : lire l'avertissement,
puis adapter `lireParrainages`. `--url` permet d'essayer un fichier, avec `--sortie` pour ne pas toucher aux données.

### Relire les adresses de sources

Le robot **constate**, un humain **décide**, et seule la décision change le site.

```
controler-liens.mjs ──> data/liens-controle.json ──> relecture ──> data/liens-relus.json ──> affichage
   (lundi matin)              (constats)             (humain)           (décisions)
```

Quand : à la tâche du lundi, dès que `check-data` affiche « à relire ». Qui : la personne ou la session qui prépare
la PR ; le propriétaire du site relit avant la fusion.

1. Ouvrir **chaque** adresse dans un navigateur et comparer avec le document cité : même titre, même éditeur, même
   date, et la position y figure. Même exigence pour tous les candidats.
2. Écrire la décision dans `data/liens-relus.json`, à l'adresse exacte :

   ```jsonc
   "https://exemple.fr/document.pdf": {
     "decision": "perdue",            // le document n'est plus là : cité sans lien
     "reluLe": "2026-12-24",
     "constat": "Redirige vers l'accueil d'un autre site.",   // ce qui a été vu
     "citation": { "titre": "…", "editeur": "…", "date": "2022-03-16" }   // éditeur obligatoire ; null si inconnu
   },
   "https://exemple.fr/ancienne-adresse": {
     "decision": "verifiee",          // même document, adresse renommée : le lien reste
     "reluLe": "2026-12-24",
     "constat": "Même article, adresse renommée.",
     "vers": "https://exemple.fr/nouvelle-adresse"            // recopier « vers » du constat
   }
   ```

3. `node scripts/build-site.mjs`, puis `node scripts/check-data.mjs` (il refuse une page qui garde un lien vers un
   document perdu).

Une adresse `verifiee` revient « à relire » dans deux cas :

- elle redirige vers une autre adresse que `vers`, ou `vers` manque ;
- **après** `reluLe`, le robot constate une erreur, une adresse injoignable, une redirection illisible ou un PDF remplacé
  par une page, avec ou sans redirection. Une page relue qui répond normalement n'est pas signalée. Un constat daté du
  jour de `reluLe` est considéré comme vu.

Pour lever le signalement, rouvrir l'adresse dans un navigateur. Le document s'ouvre : mettre à jour `reluLe`, `constat`
et `vers`. Il n'est plus là : écrire `perdue`. Ne jamais avancer `reluLe` pour une page encore en panne : l'alerte se
tairait tant que le constat reste le même, et le lien mort resterait en place.

- Une erreur 404 ou 5xx peut être passagère : la revoir à un autre moment avant d'écrire `perdue`.
- Au moindre doute, ne rien écrire : le lien reste et l'adresse reste « à relire ».
- Une réponse 401, 402, 403 ou 429 (`nonVerifiables`) veut dire que le site refuse les robots, pas que le document est
  perdu. Aucune décision n'est demandée, mais ces adresses méritent un coup d'œil dans un navigateur.
- Une page remplacée par une autre à la même adresse n'est pas repérée. On peut écrire `perdue` sans constat du robot ;
  `check-data` rappellera alors que l'adresse répond.
- Ne jamais modifier `data/francevote.json` : signaler l'adresse à France-Vote.

## Avertissement

Les programmes 2027 sont encore en construction ; beaucoup de mesures proviennent de déclarations
et d'articles de presse. Chaque mesure renvoie vers sa source : en cas d'erreur, ouvrez une issue.

# Programmes 2027 — règles du projet

Comparateur **non partisan** des programmes de l'élection présidentielle française 2027
(dates : `meta.election` dans `data/candidats.json`). Site statique publié par GitHub Pages
(mode « Deploy from a branch », branche `main`, racine) : https://lingelo.github.io/programmes-2027/

Langue : tout (code, commentaires, commits, PR, textes du site) est en **français**.

## Règles de contenu (non négociables)

1. **Uniquement la campagne 2027.** Une mesure, une position ou une case du tableau comparatif n'entre
   dans le site que si une source **datée de 2025, 2026 ou 2027** l'attribue explicitement au candidat **pour 2027**.
   Jamais de programme 2012 / 2017 / 2022, ni du programme NFP 2024 non repris pour 2027.
   Les signatures (parrainages) antérieures au 1er décembre 2026 sont rejetées par le script.
   Seule exception : les positions reprises de France-Vote, qui choisit ses sources. Certaines datent d'avant 2025 ; elles
   restent telles quelles, avec leur année affichée. Ne jamais s'en servir pour écrire une mesure ou une position du site.
2. **Une source précise par élément** : URL d'un article ou d'une fiche, jamais une page d'accueil
   (`scripts/check-data.mjs` le refuse, comme les URL d'élections passées).
3. **Vérifier en lisant la source** (WebFetch), pas seulement un résumé de recherche. Les sites de synthèse
   (ÉlyséeScope notamment) se contredisent : préférer site de campagne et presse nationale.
4. **Neutralité** : reprendre les mots du candidat, aucun adjectif évaluatif.
5. **« Non évalué » plutôt qu'une interprétation.** Pas de déduction depuis la ligne historique d'un parti.
6. **France-Vote** : seules leurs **données ouvertes** (`data/francevote.json`, CC BY 4.0, créditées) sont
   réutilisables. Ne jamais recopier les textes rédigés de leurs fiches (« tous droits réservés »).
7. **Photos** : uniquement libres de droits (Wikimedia Commons), créditées. Attention aux homonymes
   (`photoRecherche: false`, `photoExclus` dans `data/candidats.json`).
8. **Calculs sur le sourcé uniquement** : boussole, proximités et statistiques n'utilisent que les positions
   sourcées (source France-Vote publiée, ou position « relevée »). Les « lectures indicatives » de France-Vote
   restent affichées telles quelles, à part. Seuil de la boussole : `SEUIL_BOUSSOLE` dans `js/app.js` (seule valeur).
   `check-data` le vérifie en exécutant `js/app.js` (`scripts/lib-calculs.mjs`).
   « Qui pense quoi » (pages thème) : une question n'est sur l'axe qu'avec au moins `SEUIL_QPQ` positions sourcées
   (`js/app.js`, seule valeur) ; les autres sont listées sous l'axe. Contrôles de design = avertissements, jamais bloquants.
9. Typographie : élision (« d'Édouard Philippe »), espaces avant `:` `?` `!`, guillemets « ».
10. **Calendrier de l'élection : une seule source**, `meta.election` dans `data/candidats.json` (tours, clôture des
    parrainages, date limite du décret). Ne jamais écrire ces dates ailleurs, même en commentaire : `check-data`
    refuse toute date qui en diverge. Une date recopiée juste passe, mais bloquera au prochain changement. Pour les changer : README, « Changer une date du calendrier ».
11. **Date de chaque programme** : après toute modification de mesures ou de positions, en dernier, lancer
    `node scripts/dater-programmes.mjs`, et de nouveau après une retouche demandée en relecture. `check-data` échoue sinon.
    Ne jamais écrire `programmeModifieLe` ni `programmeEmpreinte` à la main, ni une date supposée (`null` = on ne sait pas).
    Lancer la commande **avant** `git commit`, dans un appel séparé : le hook de commit contrôle les données avant d'exécuter
    la ligne entière. Conflits et modification annulée : README, « Dater un programme ».
12. **Retraits et ralliements** (`retires` dans `data/candidats.json`) : une source datée par fait, sinon `null` ; jamais déduits
    d'un parti ou d'une primaire. Même définition du ralliement pour tous : README, « Documenter un retrait ».
13. **Duels de l'accueil** : une place égale pour chacun, selon la date seule (`duelsDuJour`). Aucun critère politique, de
    popularité ou de volume.
14. **Ordre des candidats** : de la gauche vers la droite, puis alphabétique dans un même bord. Une seule implémentation,
    `comparerCandidats` et `candidatsTries()` dans `js/app.js` ; ne jamais lire l'ordre du fichier de données pour afficher
    une liste. Seule phrase affichée : `REGLE_ORDRE`.
15. **Même présentation pour tous** : sur la boussole, tous les noms ou aucun (`placerNoms`) ; dans le comparateur, des
    colonnes de même largeur (`.matrice--egale`) ; l'année de la source à côté de chaque position sourcée, sans couleur ni alerte
    (scène animée : une ligne nomme les sources anciennes ou sans date).
16. **Date des sources dans la Méthodo** : `check-data` compare le texte aux données (README, « Dire de quand datent les
    sources »). Ne jamais y écrire un nombre de positions à la main, ni une période sans dire pour quelle provenance.

## Fichiers

| Fichier | Rôle | Qui le modifie |
|---|---|---|
| `data/candidats.json` | candidats, programmes, positions « en un coup d'œil », bios, anciens prétendants (`retires`) | humain / tâche du lundi ; bios et photos par la synchro ; `programmeModifieLe` et `programmeEmpreinte` par `dater-programmes.mjs` |
| `data/positions-complementaires.json` | positions sur les 40 propositions pour les candidats absents de France-Vote | humain / tâche du lundi |
| `data/reference.json` | chiffres de référence (« Aujourd'hui : … ») et leurs rattachements aux mesures | `sync-reference.mjs` pour les indicateurs `auto` ; valeurs légales, statistiques manuelles et rattachements : humain / tâche du lundi |
| `data/liens-relus.json` | décision sur chaque adresse de source signalée (`perdue` : citée sans lien ; `verifiee` : lien gardé). Seul fichier qui change l'affichage des sources | humain / tâche du lundi (README, « Relire les adresses de sources ») |
| `data/liens-controle.json` | constats du robot sur les adresses de sources | **automatique** (`controler-liens.mjs`, le lundi), ne pas éditer |
| `data/francevote.json` | données ouvertes France-Vote | **automatique** (`sync-francevote.mjs`), ne pas éditer |
| `data/parrainages.json`, `data/liste-officielle.json`, `data/veille.json` | Conseil constitutionnel, veille | **automatique**, ne pas éditer |
| `index.html`, `candidat/`, `candidats/`, `theme/`, `themes/`, `comparer/`, `signatures/`, `statistiques/`, `methodo/`, `mentions-legales/`, `404.html`, `sitemap.xml`, `robots.txt`, `manifest.webmanifest` | **pages générées** | **jamais à la main** : `node scripts/build-site.mjs` |
| `js/app.js`, `css/style.css`, `templates/page.html` | application (rendu navigateur + génération) | code |

## Commandes

```bash
npm install                          # une fois (jsdom pour la génération)
node scripts/check-data.mjs          # valide les données — obligatoire avant tout commit (un hook le fait)
node scripts/dater-programmes.mjs    # date les programmes modifiés — après toute modification de mesures ou de positions
node scripts/build-site.mjs          # régénère toutes les pages statiques (374 au 24/12/2026, et 36 anciennes adresses de duel)
node --test tests/                   # tests (1 à 2 min) ; la CI les lance sur chaque PR, pas sur `main`
node scripts/verifier-rendu.mjs      # contrôle de rendu (chevauchements, débordements, erreurs JS) ; --rapide
node scripts/controler-liens.mjs     # adresses des sources : écrit data/liens-controle.json (1 à 2 min, réseau)
node scripts/og-images.mjs           # images de partage et icônes (Playwright), après ajout de candidat
```

Aperçu local : `cd .. && python3 -m http.server 8080` puis http://localhost:8080/programmes-2027/

## Circuit de modification

Toujours : **branche → commit → pull request → robot « Construction du site » vert → fusion (squash)**.
Ne jamais pousser directement sur `main`. Après fusion, réaligner la branche de travail sur `origin/main`.
Les PR de la tâche hebdomadaire (programmes) attendent la relecture du propriétaire avant fusion.

## Pièges connus

- Depuis l'environnement Claude Code distant, `fr.wikipedia.org` et Wikimedia renvoient souvent 429 ;
  `fr.m.wikipedia.org`, `en.wikipedia.org` et `www.wikidata.org` passent mieux. Les robots GitHub n'ont pas ce problème.
- `verifier-rendu` a besoin de Playwright : `npm install --no-save playwright`, puis `npx playwright install chromium`.
- Un remplacement de texte qui ne trouve pas sa cible échoue en silence : vérifier avec `assert` / relire.
- Un bug JavaScript empêche la génération (le script échoue) : c'est voulu, ne pas le contourner.
- Les robots GitHub programmés ne tournent que sur la branche par défaut (`main`) et peuvent avoir des heures de retard.

## Outils du projet pour Claude

- Skills (`.claude/skills/`) : `ajouter-candidat`, `maj-programme`, `verifier-rendu`.
- Sous-agent (`.claude/agents/`) : `verificateur-sources` (lecture seule) — à utiliser pour relire une PR de données.
- Hooks (`.claude/settings.json`) : `check-data` après chaque modification de `data/*.json`, et avant tout `git commit` (bloquant).
  Après une modification, une date de programme en attente n'est pas signalée ; au commit, elle bloque.

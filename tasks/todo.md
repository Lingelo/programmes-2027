# Tâches : graphique, comparateur, ordre et Méthodo

Spec : `SPEC.md` · Plan : `tasks/plan.md`

Avant chaque commit : `node scripts/check-data.mjs` et `node --test tests/` verts. Test écrit et vu rouge d'abord.

## Phase 1 : l'ordre

- [x] **T1 : une seule règle d'ordre, écrite là où elle se voit** (M)
  - Description : `comparerCandidats`, `candidatsTries`, `REGLE_ORDRE` ; égalités (date d'annonce, parrainages, proximité) et
    « Aucun parrainage publié » ; copie de l'ordre retirée de `build-site.mjs` ; rubrique « L'ordre d'affichage » de la
    Méthodo (choix 10 à 12 et 15).
  - Acceptation :
    - [x] Fichier de données mélangé : même ordre sur chaque type de page, données structurées et pied de page compris (C7).
    - [x] Accents, majuscules, trait d'union, particule et homonymes : un cas de test chacun.
    - [x] La phrase est à chaque endroit du choix 15 ; plus aucune mention de « l'ordre du fichier » dans les pages (C8).
  - Vérification : `node --test tests/ordre.test.mjs`
  - Dépendances : aucune
  - Fichiers : `js/app.js`, `scripts/build-site.mjs`, `tests/ordre.test.mjs`

- [x] **T2 : adresses de duel conservées, comparateur dans l'ordre du site** (S)
  - Description : `duelIds` et `choisisTries` ; pour deux candidats d'un même bord, page complète aussi à l'adresse inversée,
    `canonical` vers la nouvelle, hors plan du site (choix 13 et 14).
  - Acceptation :
    - [x] Relever les 325 adresses de duel avant le changement : toutes existent après, avec le contenu de la nouvelle (C9).
    - [x] `comparer/?c=` dans n'importe quel ordre donne les mêmes colonnes ; panier et texte de partage dans le même ordre.
    - [x] Aucun doublon dans `sitemap.xml` ; durée de `build-site` et de `check-data` notée ci-dessous.
  - Vérification : `node scripts/build-site.mjs`, puis `node --test tests/ordre.test.mjs`
  - Dépendances : T1
  - Fichiers : `js/app.js`, `scripts/build-site.mjs`, `tests/ordre.test.mjs`

### Point de contrôle : après T1 et T2
- [x] Tous les tests verts ; accueil, une page thème et un duel régénérés et relus

## Phase 2 : l'âge des sources

- [x] **T3 : la Méthodo dit d'où viennent les positions, et `check-data` le vérifie** (M)
  - Description : `periodesSources`, rubrique `dates-sources`, phrases fausses corrigées dont `meta.regle` ;
    `scripts/lib-periodes.mjs` branché dans `check-data` (choix 16 à 18 et 20).
  - Acceptation :
    - [x] Nombres de la page égaux au recomptage, retirés exclus ; texte juste avec zéro source ancienne et avec une seule (C10).
    - [x] Un test par ligne du choix 20, dont un avertissement de France-Vote qui cite 2025 : aucune erreur. De bout en bout : ancienne `meta.regle` remise, puis nombre faussé : échec qui cite la
      phrase ; données France-Vote modifiées sans régénérer les pages : aucun échec (C11).
    - [x] Ancre `dates-sources` dans `ANCRES_METHODO` et dans le commentaire des ancres.
  - Vérification : `node --test tests/dates-sources.test.mjs` ; `node scripts/check-data.mjs`
  - Dépendances : aucune (après T2, même fichier)
  - Fichiers : `js/app.js`, `data/candidats.json` (`meta.regle` seulement), `scripts/lib-periodes.mjs`,
    `scripts/check-data.mjs`, `tests/dates-sources.test.mjs` ; une ligne dans `scripts/build-site.mjs` (ancre)

- [x] **T4 : l'année à côté de chaque position** (M)
  - Description : `anneeSource` dans le comparateur (40 propositions, « En un coup d'œil ») et « Qui pense quoi » (axe fixe,
    autres questions, ligne de la scène animée) (choix 19).
  - Acceptation :
    - [x] Chaque position d'avant 2025 des données a son année en texte visible, pas seulement dans un `title` (C12).
    - [x] Source perdue : année gardée ; France-Vote ou relevé sans date : « sans date » ; résumé du site : rien d'ajouté ; même
      présentation quel que soit l'âge dans les tableaux.
    - [x] Scène animée : hauteur réservée pour la question la plus chargée, la scène ne saute pas d'une question à l'autre.
  - Vérification : `node --test tests/dates-sources.test.mjs tests/affichage-sources.test.mjs`
  - Dépendances : T3
  - Fichiers : `js/app.js`, `css/style.css`, `tests/dates-sources.test.mjs`, `scripts/verifier-rendu.mjs`

### Point de contrôle : après T3 et T4
- [x] `check-data` et tous les tests verts ; Méthodo relue en entier : aucune autre phrase ne contredit les données

## Phase 3 : la mise en page

- [x] **T5 : des colonnes égales dans le comparateur** (M)
  - Description : classe dédiée, `<colgroup>` et largeur minimale pour les trois tableaux ; contrôle dans le navigateur
    (choix 7 à 9).
  - Acceptation :
    - [x] Trois tableaux en disposition fixe, bloc replié compris, de 2 à 4 candidats ; aucune autre page touchée (C6).
    - [x] `verifier-rendu`, aussi en `--rapide` : 2, 3 et 4 candidats × 320, 375, 768 et 1280 px, écart de 1 px au plus, aucun
      contenu hors de sa case, cartes « Thème par thème » comprises (C5).
    - [x] Un test montre que cette mesure détecte des colonnes inégales.
  - Vérification : `node --test tests/comparateur.test.mjs` ; exécution réelle par la CI
  - Dépendances : T2, T4
  - Fichiers : `js/app.js`, `css/style.css`, `scripts/verifier-rendu.mjs`, `tests/comparateur.test.mjs`

- [x] **T6 : placer tous les noms, ou aucun** (M)
  - Description : `placerNoms`, fonction pure, à la place du placement partiel pour la vue entière et la loupe (choix 2 et 4).
  - Acceptation :
    - [x] De 1 à 31 candidats, dont des dessins trop denses : tous ou aucun, sans chevauchement, résultat reproductible (C2).
    - [x] Données actuelles : tous placés à 8,4 unités (C3), zones de loupe à 14,6. Choisir un candidat ne déplace ni les
      points ni les autres noms, et son contour ne touche aucun nom.
    - [x] Fiche : le candidat est nommé, pour chacun. Comparateur : tous ou aucun dans le dessin, et toujours la liste des noms
      avec leur couleur dessous.
  - Vérification : `node --test tests/boussole.test.mjs`
  - Dépendances : T1
  - Fichiers : `js/app.js`, `tests/boussole.test.mjs`

- [x] **T7 : les noms à l'écran, selon la largeur du dessin** (M)
  - Description : seuil de 430 px, phrase du choix 3, tailles minimales des noms et des axes, contrôle dans le navigateur
    (choix 1, 3, 5 et 6).
  - Acceptation :
    - [x] `verifier-rendu`, aussi en `--rapide` : 320, 375, 768 et 1280 px, trois pages, avec et sans JavaScript : noms visibles = 0
      ou tous, tailles réelles, rien de coupé ni superposé (C1, C4). Loupe ouverte et candidat choisi à 320 et 1280 px.
    - [x] Phrase visible si et seulement si les noms sont masqués ; aucun nom sur grand écran : avertissement (C3).
    - [x] Un test montre que cette mesure détecte un nom manquant ; aucun seuil existant modifié.
  - Vérification : `node --test tests/boussole.test.mjs` ; exécution réelle par la CI
  - Dépendances : T6
  - Fichiers : `js/app.js`, `css/style.css`, `scripts/verifier-rendu.mjs`, `tests/boussole.test.mjs`

### Point de contrôle : après T5 à T7
- [x] Tous les tests verts ; texte de la Méthodo sur la boussole et la loupe conforme au nouveau dessin

## Phase 4 : livrer

- [x] **T8 : documenter, régénérer, vérifier** (S, plus les pages générées)
  - Description : README (ordre, périodes, nombre de pages), CLAUDE.md (règle d'ordre, cas de France-Vote dans la règle 1,
    nouveau contrôle). Régénérer, puis passer C1 à C14 en revue.
  - Acceptation :
    - [x] `git diff origin/main -- data/ .claude/` : seul `meta.regle` change ; `dater-programmes` n'écrit rien (C13).
    - [x] Second `build-site` le même jour sans différence (C14).
    - [x] Chaque critère vérifié, ou noté ci-dessous comme non vérifiable ici (C1, C4 et C5 : navigateur).
  - Vérification : `node scripts/check-data.mjs` ; `node --test tests/` ; `node scripts/build-site.mjs` ;
    `node scripts/dater-programmes.mjs`
  - Dépendances : T1 à T7
  - Fichiers : `README.md`, `CLAUDE.md`, pages générées, `tasks/todo.md`

## Relevés de construction
- T1 : la règle vaut aussi pour les anciens prétendants et les pressentis (listes sans bord : ordre alphabétique du nom). Deux tests de `retraits.test.mjs` attendaient l'ordre du fichier : seul l'ordre attendu change.
- T2 : 325 adresses de duel d'avant ce lot, 0 absente ; 19 ont une nouvelle adresse canonique, avec le même contenu. Génération complète : 48,6 s pour 374 pages et 36 aux anciennes adresses ; `check-data` : 1,4 s (copie temporaire, 24/12/2026). Les pages du dépôt sont régénérées en T8.
- T3 : Contrôle du texte (scripts/lib-periodes.mjs) : 14 tests, dont un de bout en bout sur le vrai check-data. Suite complète : 300 réussis, 0 échec. « Chaque source est ouverte et lue » précisé : celles choisies par le site.
- T4 : Playwright et Chromium installés sur ce poste (--no-save, package.json inchangé) : les contrôles navigateur tournent aussi ici. verifier-rendu --rapide vert sur une copie générée ; scène animée regardée à 375 px. La ligne de la scène nomme aussi les sources sans date. Suite complète : 306 réussis, 0 échec.
- T5 : Largeurs mesurées dans Chromium (écart de 0 px) : 146 px de libellés et 206 px au moins par candidat dès 720 px ; 122 et 160 px sur téléphone, pour qu'une colonne entière tienne à côté des libellés dès 320 px. Conséquence : sur téléphone, l'année passe sous « Opposition nette ». Ajouts : invitation à faire glisser au-dessus des tableaux sur téléphone, et mots des libellés jamais coupés. Le contrôle navigateur a d'abord trouvé un vrai défaut : « Service-public ↗ » sortait de sa case. Suite complète : 311 réussis, 0 échec.
- T6 : Les 14 noms tiennent à 8,4 unités, reliés par un trait quand ils sont éloignés. Le libellé « Loupe ×N » sort du dessin et passe dans la barre au-dessus : un obstacle de moins. Une page fiche nomme toujours son candidat ; si le nom choisi en plus ne tient pas, le panneau le donne. L'infobulle de survol ne peut plus être coupée au bord.
- T7 : Mesuré dans Chromium à 320, 375, 768 et 1280 px, avec et sans JavaScript, 14 candidats choisis un par un et 3 loupes : aucun défaut. Contre-épreuve sur une copie : un nom masqué, des colonnes automatiques et la ligne des sources retirée sont bien refusés. Le contrôle a d'abord trouvé deux défauts réels : libellés d'axe trop serrés à 320 px (interligne augmenté, dessin de 336 à 342 unités de haut).
- T8 : C1, C4 et C5 vérifiés ici dans Chromium : verifier-rendu complet, 105 pages × 4 largeurs, aucun défaut ni avertissement. C13 : dans data/, seul meta.regle change ; .claude/ inchangé ; dater-programmes n'écrit rien. Suite complète : 322 réussis, 0 échec. Non vérifié : l'état actuel de main sur GitHub (git fetch refusé), Safari et Firefox. À signaler à France-Vote : « 22 mesures pour 2022 » daté du 21 juillet 2026 (3 positions).
- Relecture finale : deux phrases de la Méthodo généralisaient trop (année « à côté de chaque position », remplacement d'un résumé manquant) ; corrigées et testées. Scène animée : la ligne des sources anciennes passe sous le panneau, qu'elle poussait hors des petits écrans (mesuré à 320×568, 360×640, 375×667 et 390×844) ; nouveau contrôle dans verifier-rendu, vu rouge avant. Page de duel générée (Mélenchon, Le Pen) regardée à 375 et 1280 px. Ensuite : verifier-rendu complet (105 pages × 4 largeurs) sans défaut ni avertissement, 322 tests réussis, 0 échec.

## Corrections après la revue Kaizen
- [x] Constat 1 (Required) : comparateur : choisir un candidat n'efface et ne déplace plus aucun nom ; phrase quand un nom manque (choix 29). Tests vus rouges avant ; `verifier-rendu` choisit maintenant chaque candidat sur deux fiches et deux comparateurs.
- [x] Constat 2 (Optional) : phrase de repli sur la fiche, avertissement au lieu d'une erreur quand la page l'annonce (choix 30).
- [x] Constat 3 (Optional) : invitation à faire glisser selon la largeur réelle du tableau (choix 31), mesurée à 7 largeurs.
- [x] Constat 4 (Optional) : le test des homonymes échoue si l'on retire la comparaison des prénoms (essayé sur une copie).

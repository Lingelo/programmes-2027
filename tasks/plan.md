# Plan d'implémentation : sources ouvrables, biographies propres, tableau sur mobile

Spec source : `SPEC.md` (V1, `risk: routine`). Le plan précédent (calendrier) est livré par la PR #32 et conservé
dans git ; sa dernière case non cochée (« écart avec `origin/main` vérifié ») est sans objet depuis la fusion.

## Vue d'ensemble

Trois lots indépendants. Les deux petits d'abord (tableau, biographies), puis les sources : constater, afficher,
relire, garder. Les pages sont régénérées à la fin des sources, puis une dernière fois si besoin.

## Graphe de dépendances

```
T1 tableau                    T2 nettoyage des bios
                               └─► T3 check-data + cinq bios

T4 classement et inventaire (lib-liens)
 └─► T5 commande controler-liens + premier constat ───────────┐
                                                              │
T6 affichage, forme complète (avec les deux adresses connues) │
 └─► T7 affichage, forme compacte                             │
      └───────────────► T8 relecture de toutes les adresses ◄─┘
                         └─► T9 check-data + pages régénérées
                              ├─► T10 étape du robot
                              └─► T11 Méthodo, README, CLAUDE.md, skill
                                   └─► T12 vérification finale
```

## Décisions d'architecture

- **`lib-liens.mjs` sépare le pur du réseau** : `inventaire(donnees)`, `classer(reponse)`,
  `memeDocument(a, b)` et `aRelire(controle, relus)` n'accèdent ni au disque ni au réseau. `check-data` et la
  commande partagent `aRelire`, donc la même définition de « à relire ».
- **Pause et délai paramétrables** dans `controler(adresses, options)` : les tests gardent l'espacement réel d'une
  seconde pour un seul cas et le réduisent ailleurs.
- **`js/app.js` n'importe pas cette bibliothèque** : script de navigateur classique. Il lit seulement
  `liens-relus.json`, chargé avec `optionnel(...)` comme les autres fichiers facultatifs.
- **T6 avant T8** : l'affichage se teste avec des données fictives et les deux adresses déjà constatées.
- **Pages régénérées en T9** : le nouveau contrôle refuse une page qui garde un lien perdu, et le hook de commit
  lance `check-data`. Contrôle et pages doivent donc être dans le même commit.

## Interfaces

```js
// scripts/lib-liens.mjs
inventaire({ candidats, francevote, complements, reference })  // Map<url, [où elle est citée]>
memeDocument(a, b)                                             // http/https, www., « / » final, encodage ignorés
classer({ url, code, vers, type, erreur })                     // null | { constat, code, vers }
controler(adresses, { pause, delai, parallele, agent })        // réseau ; rend les constats
aRelire(controle, relus)                                       // [{ url, raison }]
controlerRelus({ relus, controle, inventaire, pages })         // { erreurs, avertissements }

// scripts/lib-bio.mjs
estNoteWikipedia(texte)                                        // true si bandeau ou note d'homonymie
paragraphesIntro(html)                                         // paragraphes propres de la section 0

// js/app.js
sourceHtml(url, { src, libelle, classe })                      // lien, ou citation complète avec mention
notesPerdues()                                                 // forme compacte : numéros et citations sous le bloc
```

Forme de `data/liens-controle.json` :

```json
{
  "modifieLe": "2026-12-24",
  "aVerifier": [{ "url": "…", "constat": "autre-domaine", "code": 200, "vers": "…", "depuis": "2026-12-24", "citePar": ["zemmour/imm4"] }],
  "nonVerifiables": [{ "url": "…", "code": 403, "depuis": "2026-12-24" }]
}
```

Listes triées par adresse. `depuis` ne change que si le constat change : deux passages identiques donnent le même fichier.

## Points d'affichage à couvrir (`js/app.js`, lignes au commit c3cd76286)

| Ligne | Endroit | Forme |
|---|---|---|
| 735 | Fiche, « En un coup d'œil » | complète |
| 762 | Fiche, bloc SOURCES | complète |
| 1426 | Fiche, 40 propositions | complète |
| 1736 | Mesure (fiche, thème, comparateur) | complète |
| 2210 | « Qui pense quoi », panneau de la scène | complète |
| 255, 2457, 2686 | Chiffres de référence | complète |
| 895, 902 | Comparateur, « en un coup d'œil » | compacte |
| 1484 | Comparateur, 40 propositions | compacte |
| 2041 | « Qui pense quoi », visages (numéro seul) et autres questions | compacte |

Avant de coder, refaire la recherche de `target="_blank"` : la liste vient d'une lecture, pas d'un test.
Le test C6 la remplace ensuite : aucune page ne doit contenir de lien vers une adresse perdue.

## Points de contrôle

| Après | Ce qui doit être vrai |
|---|---|
| T3 | Tableau et biographies livrables seuls ; `check-data` et tests verts |
| T7 | Une adresse perdue n'est plus un lien sur aucun type de page ; calculs inchangés |
| T9 | Toutes les adresses à vérifier ont une décision ou une raison ; pages régénérées |
| T12 | C1 à C15 passés en revue un par un |

## Risques et parades

| Risque | Impact | Parade |
|---|---|---|
| `main` avance pendant la construction (robot deux fois par jour) | Moyen | Intégrer `main`, réappliquer T3, relancer `build-site`. Si `git fetch` est refusé, l'écrire dans le compte rendu. |
| Pas de navigateur en local (dossier partagé non accessible en écriture, installation dans `node_modules` soumise à autorisation) | Haut pour C13 | Si l'autorisation existe : `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium --only-shell`, puis la même variable devant `verifier-rendu`. Sinon : pas de contournement, C13 prouvé par la CI, et le dire. |
| Cause du débordement différente de l'hypothèse | Moyen | Contrôle rouge d'abord ; mesurer quel conteneur dépasse, y compris `.boussole-bloc` sur la fiche (colonne de 300 px à partir de 720 px). |
| Filtre de texte trop large : un vrai paragraphe retiré | Haut | Motifs ancrés sur des tournures de bandeau ; comparer toutes les biographies avant et après ; retrait écrit dans le log. |
| Passage à jsdom qui change les biographies saines | Moyen | Comparer ancien et nouveau code sur le même HTML pour tous les candidats qui ont un article. |
| Adresse impossible à trancher (page protégée, panne) | Moyen | Pas de décision, lien conservé, raison dans le compte rendu. |
| `check-data` trop lent | Faible | Réutiliser les pages déjà lues pour le calendrier ; mesurer (C15). |
| Tests trop longs (72 tests en 15 s aujourd'hui) | Faible | Pauses réduites dans les tests ; un fichier par sujet, lançables en parallèle. |

## Questions ouvertes

Aucune bloquante : les choix sont notés dans `SPEC.md`.

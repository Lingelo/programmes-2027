---
title: "Ne pas ajouter de champ à une mesure"
date: 2027-01-01
category: architecture-patterns
module: données des programmes
problem_type: architecture_pattern
component: data_model
severity: medium
applies_when:
  - Besoin de rattacher une information à une mesure ou à une position
tags: [mesures, propositions, schema, refresh-programmes, champ]
files: ["scripts/refresh-programmes.mjs", "data/reference.json"]
---

# Ne pas ajouter de champ à une mesure

## Context
`scripts/refresh-programmes.mjs` remplace en entier `positions` et `propositions` par une réponse validée avec zod. Le schéma ne garde que les champs qu'il connaît (`titre`, `detail`, `source` pour une mesure).

## Guidance
Mettre l'information dans un fichier à part, reliée par le titre exact de la mesure, comme `rattachements` dans `data/reference.json` (PR #21). Sinon, ajouter le champ au schéma **et** à la consigne du script.

## Why it matters
Un champ posé directement sur une mesure disparaîtrait au prochain passage du script, sans erreur.

## When to apply it
- Dès qu'une fonction a besoin d'une donnée de plus par mesure.

## Examples
Contrepartie du lien par titre : une mesure renommée perd son rattachement. `check-data` le signale par un avertissement.

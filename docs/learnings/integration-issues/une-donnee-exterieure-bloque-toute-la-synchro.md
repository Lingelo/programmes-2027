---
title: "Une donnée extérieure peut bloquer toute la synchro"
date: 2027-01-01
category: integration-issues
module: synchro quotidienne
problem_type: integration_issue
component: background_job
symptoms:
  - "La synchro échoue : « positions complémentaires : « <id> » est déjà évalué par France-Vote »"
  - Photos, biographies et parrainages ne se mettent plus à jour
root_cause: data_integrity
resolution_type: seed_data_update
severity: high
tags: [synchro, france-vote, check-data, positions-complementaires, robot]
files: ["data/positions-complementaires.json", "scripts/check-data.mjs", "scripts/sync-*.mjs"]
---

# Une donnée extérieure peut bloquer toute la synchro

## Problem
`sync.yml` lance `check-data` après avoir récupéré les données de France-Vote. Si elles contredisent les nôtres, tout s'arrête, y compris ce qui n'a aucun rapport.

## Symptoms
- Le 20/11/2026, France-Vote a commencé à évaluer Dominique de Villepin, déjà présent dans `data/positions-complementaires.json`. La synchro a échoué.

## What didn't work
- Relancer la synchro : l'erreur vient des données, elle revient à chaque passage.

## Solution
Retirer le candidat de `data/positions-complementaires.json` (PR #9), puis relancer `gh workflow run sync.yml`. France-Vote prend le relais.

## Why it works
France-Vote fait foi dès qu'il évalue un candidat. Le contrôle est resté bloquant : le cas se reproduira.

## Prevention
- Avant d'ajouter un candidat aux positions complémentaires, vérifier qu'il est absent de la dernière version de `data/francevote.json`.
- Un nouveau contrôle qui dépend d'une donnée extérieure doit avertir, pas bloquer, sauf si publier serait pire que ne rien mettre à jour.

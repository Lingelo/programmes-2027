---
title: "Un nouveau dossier de pages se déclare dans les deux robots"
date: 2027-01-01
category: workflow-issues
module: publication du site
problem_type: workflow_issue
component: infrastructure
severity: medium
applies_when:
  - Ajout d'un nouveau dossier de pages générées
tags: [pages, git-add, sync, verifier, publication, "404"]
files: ["scripts/build-site.mjs", ".github/workflows/sync.yml", ".github/workflows/verifier.yml"]
---

# Un nouveau dossier de pages se déclare dans les deux robots

## Context
Les pages sont générées puis commitées par deux robots. Chacun a sa liste `git add -A …`, écrite à la main.

## Guidance
Ajouter le dossier à la liste de `sync.yml` **et** de `verifier.yml`, puis aux deux lignes attendues dans `tests/workflows.test.mjs`.

## Why it matters
Un dossier oublié est généré sans erreur et jamais publié. Le robot reste vert. Les PR #20 (`statistiques`) et #29 (`mentions-legales`) ont dû y penser chacune de leur côté.

## When to apply it
- À chaque nouvelle page de premier niveau.

## Examples
Après la fusion, ouvrir la nouvelle adresse sur le site en ligne : c'est la seule preuve qu'elle est publiée.

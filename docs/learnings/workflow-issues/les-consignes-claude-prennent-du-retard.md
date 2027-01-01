---
title: "Les consignes de .claude/ prennent du retard sur les règles"
date: 2027-01-01
category: workflow-issues
module: consignes pour Claude (.claude/)
problem_type: workflow_issue
component: development_workflow
severity: medium
applies_when:
  - Changement d'une règle de contenu ou d'une commande obligatoire
tags: [skills, consignes, headless, regles, claude]
files: ["CLAUDE.md", ".claude/skills/*/SKILL.md", ".claude/agents/*.md"]
---

# Les consignes de .claude/ prennent du retard sur les règles

## Context
Une session Claude Code lancée en arrière-plan n'a pas pu écrire dans `.claude/` (PR #35, #36 et #40). La règle change dans `CLAUDE.md` et le code, mais les skills gardent l'ancienne version.

## Guidance
Quand une règle ou une commande change, chercher l'ancienne dans tout le dépôt (`git grep`), `.claude/` compris. Si l'écriture y est refusée, donner le texte exact dans la PR et l'appliquer avant de fusionner.

## Why it matters
Les skills pilotent les mises à jour de contenu. Une consigne périmée fait refuser ce que la règle accepte, ou oublier une étape obligatoire.

## When to apply it
- À chaque modification de `CLAUDE.md` ou d'une commande à lancer avant un commit.

## Examples
- Années de sources admises : règle changée par la PR #40, skills alignées par la PR #41.
- `dater-programmes.mjs`, obligatoire depuis la PR #36, manquait encore dans deux skills au 1er janvier 2027.

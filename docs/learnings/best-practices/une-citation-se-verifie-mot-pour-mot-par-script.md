---
title: "Une citation se vérifie mot pour mot, par script"
date: 2027-01-01
category: best-practices
module: contenu des fiches
problem_type: best_practice
component: documentation
severity: high
applies_when:
  - Ajout ou relecture de mesures, de citations ou de chiffres
tags: [sources, citation, verification, neutralite, mesures]
files: ["data/candidats.json"]
---

# Une citation se vérifie mot pour mot, par script

## Context
En décembre 2026, la relecture source par source de 34 fiches en a modifié 30 (PR #18). Certaines citations étaient absentes de leur source, et des mots de journalistes étaient attribués à des candidats.

## Guidance
Pour chaque passage entre « », télécharger la page brute et chercher le texte exact par script, après avoir normalisé espaces et apostrophes. Un passage introuvable perd ses guillemets ou est retiré.

## Why it matters
Un modèle qui lit une page par WebFetch peut en rendre une paraphrase plausible. Sur un site neutre, une fausse citation est la pire erreur.

## When to apply it
- À chaque mise à jour de contenu. La PR #30 l'a fait pour 48 passages, sans écart.

## Examples
- Vérifier aussi **qui** parle : le candidat, l'AFP ou le journaliste.
- Un PDF illisible par WebFetch se télécharge et se lit en entier.
- Une page en 403 ne prouve rien : changer de source.

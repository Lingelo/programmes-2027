#!/usr/bin/env node
// Chiffres de référence (data/reference.json) : met à jour les indicateurs récupérables automatiquement
// par les API ouvertes de l'INSEE (Banque de données macroéconomiques) et d'Eurostat.
//
//  - Indicateur avec « auto » : valeur et période remplacées par la dernière observation publiée.
//  - Indicateur avec « controle » (valeurs légales : SMIC…) : JAMAIS écrasé. La valeur est vérifiée à la main
//    avec sa date d'effet ; le script la compare à la série INSEE et avertit en cas d'écart (nouveau décret ?).
//  - Ne bloque jamais la synchro quotidienne : en cas d'échec (réseau, format inattendu), l'ancienne valeur est
//    conservée, un avertissement est affiché et le code de sortie reste 0.
//  - « recupereLe » ne change que si la valeur ou la période change (pas de commit quotidien pour rien).
//
// Usage : node scripts/sync-reference.mjs [chemin d'un autre fichier, pour les tests]

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const FICHIER = process.argv[2] ? resolve(process.argv[2]) : new URL('../data/reference.json', import.meta.url);
const aujourdhui = new Date().toISOString().slice(0, 10);
const avertir = (m) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=Chiffres de référence::${m}` : `⚠ ${m}`);
const DELAI = 30000;

// ---------- Fournisseurs ----------
// INSEE BDM (SDMX, accès libre) : dernière observation non vide d'une série (idbank).
async function inseeBdm({ serie }) {
  const r = await fetch(`https://api.insee.fr/series/BDM/V1/data/SERIES_BDM/${serie}?lastNObservations=3`, { signal: AbortSignal.timeout(DELAI) });
  if (!r.ok) throw new Error(`INSEE ${serie} : HTTP ${r.status}`);
  const xml = await r.text();
  if (!xml.includes(`IDBANK="${serie}"`)) throw new Error(`INSEE ${serie} : série absente de la réponse`);
  const obs = [...xml.matchAll(/<Obs\b([^>]*)\/>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]])))
    .filter((o) => o.OBS_VALUE && o.OBS_VALUE !== 'NaN' && Number.isFinite(+o.OBS_VALUE))
    .sort((a, b) => b.TIME_PERIOD.localeCompare(a.TIME_PERIOD));
  if (!obs.length) throw new Error(`INSEE ${serie} : aucune observation`);
  // OBS_QUAL : « DEF » = définitive ; toute autre qualité (provisoire, semi-définitive, estimée) peut être révisée
  return { periode: obs[0].TIME_PERIOD, valeur: +obs[0].OBS_VALUE, provisoire: !!obs[0].OBS_QUAL && obs[0].OBS_QUAL !== 'DEF' };
}

// Eurostat (API JSON-stat, accès libre) : dernière période d'une série entièrement filtrée (une seule valeur par période).
async function eurostat({ jeu, filtres }) {
  const q = new URLSearchParams({ ...filtres, lastTimePeriod: '1' });
  const r = await fetch(`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${jeu}?${q}`, { signal: AbortSignal.timeout(DELAI) });
  if (!r.ok) throw new Error(`Eurostat ${jeu} : HTTP ${r.status}`);
  const j = await r.json();
  const n = (j.size || []).reduce((a, b) => a * b, 1);
  if (n !== 1) throw new Error(`Eurostat ${jeu} : ${n} valeurs au lieu d'une (filtres incomplets ?)`);
  const valeur = j.value?.['0'];
  if (typeof valeur !== 'number') throw new Error(`Eurostat ${jeu} : pas de valeur`);
  const periode = Object.keys(j.dimension?.time?.category?.index || {})[0];
  if (!periode) throw new Error(`Eurostat ${jeu} : période absente`);
  return { periode, valeur, provisoire: j.status?.['0'] === 'p' };
}

const FOURNISSEURS = { 'insee-bdm': inseeBdm, eurostat };
// Périodes : INSEE écrit « 2026-Q2 », Eurostat « 2026-Q2 » ou « 2025 » ; on garde ce format.
const PERIODE = /^\d{4}(-Q[1-4]|-\d{2}|-\d{2}-\d{2})?$/;

async function lireSource(cfg) {
  const f = FOURNISSEURS[cfg?.fournisseur];
  if (!f) throw new Error(`fournisseur inconnu « ${cfg?.fournisseur} »`);
  const res = await f(cfg);
  if (!PERIODE.test(res.periode)) throw new Error(`période inattendue « ${res.periode} »`);
  return res;
}
const arrondir = (v, dec = 1) => Math.round(v * 10 ** dec) / 10 ** dec;

// ---------- Mise à jour ----------
let ref;
try {
  ref = JSON.parse(await readFile(FICHIER, 'utf8'));
} catch (e) {
  avertir(`data/reference.json illisible (${e.message}) : rien n'est mis à jour.`);
  process.exit(0);
}

let change = false;
const bilan = [];
for (const ind of ref.indicateurs || []) {
  if (ind.auto) {
    try {
      const r = await lireSource(ind.auto);
      const valeur = arrondir(r.valeur * (ind.auto.facteur ?? 1), ind.decimales ?? 1);
      // Une période plus ancienne que celle enregistrée (révision de série, erreur d'API) n'écrase rien
      if (ind.periode && r.periode < ind.periode) throw new Error(`période ${r.periode} antérieure à celle enregistrée (${ind.periode})`);
      if (valeur !== ind.valeur || r.periode !== ind.periode || !!r.provisoire !== !!ind.provisoire) {
        bilan.push(`${ind.id} : ${ind.valeur} (${ind.periode}) → ${valeur} (${r.periode})${r.provisoire ? ', provisoire' : ''}`);
        Object.assign(ind, { valeur, periode: r.periode, recupereLe: aujourdhui });
        if (r.provisoire) ind.provisoire = true; else delete ind.provisoire;
        change = true;
      } else bilan.push(`${ind.id} : inchangé (${valeur}, ${r.periode})`);
    } catch (e) {
      avertir(`${ind.id} : mise à jour impossible, ancienne valeur conservée (${e.message})`);
    }
  } else if (ind.controle) {
    // Valeur légale : comparaison seulement
    try {
      const r = await lireSource(ind.controle);
      const attendu = arrondir(r.valeur, ind.decimales ?? 2);
      if (attendu !== ind.valeur) avertir(`${ind.id} : la série de contrôle donne ${attendu} (${r.periode}) au lieu de ${ind.valeur}. Vérifier le texte officiel (nouvelle revalorisation ?) puis mettre à jour la valeur, la date d'effet et la source à la main.`);
      else bilan.push(`${ind.id} : valeur légale conforme à la série de contrôle (${r.periode})`);
    } catch (e) {
      avertir(`${ind.id} : contrôle impossible (${e.message})`);
    }
  }
}

if (change) {
  await writeFile(FICHIER, JSON.stringify(ref, null, 2) + '\n');
  console.log(`data/reference.json mis à jour :\n- ${bilan.join('\n- ')}`);
} else console.log(`Chiffres de référence : rien de nouveau.${bilan.length ? `\n- ${bilan.join('\n- ')}` : ''}`);

#!/usr/bin/env node
// Date la dernière modification des mesures et des positions de chaque candidat, dans data/candidats.json
// (programmeModifieLe, programmeEmpreinte). La règle est dans scripts/lib-dates.mjs ; mode d'emploi : README,
// « Dater un programme ».
//
// Usage : node scripts/dater-programmes.mjs                date du jour pour les programmes modifiés, et eux seuls
//         node scripts/dater-programmes.mjs --depuis-git   affiche la date de chaque programme d'après l'historique git ;
//                                                          n'écrit que les dates absentes (relancée, elle sert de vérification)

import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dateHistorique, dater, ecrireDate, empreinte, jourParis } from './lib-dates.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url));
const CHEMIN = 'data/candidats.json';
const DATA = new URL(`../${CHEMIN}`, import.meta.url);

const arreter = (message) => { console.error(message); process.exit(1); };
const enregistrer = () => writeFile(DATA, JSON.stringify(data, null, 2) + '\n');
const git = (...args) => {
  try { return execFileSync('git', args, { cwd: RACINE, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
  catch (e) { return arreter(`git ${args.join(' ')} a échoué : ${String(e.stderr || e.message).trim()}`); }
};

const options = process.argv.slice(2);
if (options.length > 1 || (options.length && options[0] !== '--depuis-git')) arreter(`Option inconnue : ${options.join(' ')} (seule option : --depuis-git)`);
const data = JSON.parse(await readFile(DATA, 'utf8'));

if (options.length) await depuisGit();
else {
  const jour = jourParis();
  const ecrits = new Set(dater(data.candidats, jour));
  if (!ecrits.size) console.log('Aucun programme modifié depuis sa dernière date : rien à écrire.');
  else {
    await enregistrer();
    for (const c of data.candidats) if (ecrits.has(c.id)) console.log(`${c.id} : ${c.programmeModifieLe ?? 'ni mesure ni position, pas de date'}`);
  }
}

async function depuisGit() {
  if (git('rev-parse', '--is-shallow-repository') === 'true') arreter('Clone superficiel : l\'historique est incomplet, les dates seraient fausses (lancer git fetch --unshallow).');

  // Version par version, sur la branche principale : une PR compte à la date de sa fusion.
  const versions = git('log', '--first-parent', '--reverse', '--format=%H %cI', '--', CHEMIN).split('\n').filter(Boolean).map((ligne) => {
    const [commit, instant] = ligne.split(' ');
    const texte = git('show', `${commit}:${CHEMIN}`);
    try { return { commit: commit.slice(0, 9), jour: jourParis(new Date(instant)), candidats: new Map(JSON.parse(texte).candidats.map((c) => [c.id, c])) }; }
    catch (e) { return arreter(`${CHEMIN} illisible au commit ${commit} : ${e.message}`); }
  });
  if (!versions.length) arreter(`${CHEMIN} n'a pas d'historique dans ce dépôt.`);

  const derniere = versions.at(-1).candidats;
  const differents = data.candidats.filter((c) => empreinte(c) !== empreinte(derniere.get(c.id))).map((c) => c.id);
  if (differents.length) arreter(`Mesures ou positions différentes du dernier commit : ${differents.join(', ')}. L'historique ne peut pas les dater (lancer node scripts/dater-programmes.mjs).`);

  let ecrits = 0;
  for (const c of data.candidats) {
    const trouvee = dateHistorique(versions.map(({ jour, commit, candidats }) => ({ jour, commit, candidat: candidats.get(c.id) ?? null })));
    const date = trouvee?.jour ?? null;
    let suite = '';
    if (c.programmeModifieLe === undefined) { ecrireDate(c, date); ecrits++; suite = 'écrite'; }
    else if (c.programmeModifieLe !== date) suite = `dans le fichier : ${c.programmeModifieLe ?? 'aucune date'}`;
    console.log([c.id.padEnd(16), date ?? 'inconnue  ', trouvee?.commit ?? '—'.padEnd(9), suite].join('  ').trimEnd());
  }
  if (ecrits) await enregistrer();
  console.log(ecrits ? `${ecrits} date(s) écrite(s).` : 'Aucune date absente : rien à écrire.');
}

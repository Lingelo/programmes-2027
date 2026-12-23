#!/usr/bin/env node
// Contrôle les adresses de toutes les sources (France-Vote et site) et écrit les constats dans data/liens-controle.json.
// Ne retire aucun lien : seule une décision humaine, dans data/liens-relus.json, change l'affichage (README, « Relire
// les adresses de sources »). Ce script ne modifie jamais ce second fichier.
// Une réponse 401, 402, 403 ou 429 veut dire « non vérifiable par un robot », pas « perdue ».
//
// Usage : node scripts/controler-liens.mjs            (environ 2 minutes, une requête par seconde et par site au plus)
//   --sortie <fichier>    écrire ailleurs que dans data/liens-controle.json
//   --adresses <fichier>  ne contrôler que ces adresses (liste JSON) ; sert aux tests
//   --limite <secondes>    durée maximale (480) : au-delà, rien n'est écrit et la synchro continue

import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { aRelire, construireControle, controler, inventaire, reseauEnCause } from './lib-liens.mjs';

const option = (nom) => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : null; };
const data = (f) => new URL(`../data/${f}`, import.meta.url);
const lireJson = async (f, obligatoire = false) => {
  try { return JSON.parse(await readFile(f, 'utf8')); } catch (e) { if (obligatoire) throw e; return null; }
};

const sortie = option('--sortie') ? pathToFileURL(option('--sortie')) : data('liens-controle.json');
const inv = inventaire({
  candidats: await lireJson(data('candidats.json'), true),
  francevote: await lireJson(data('francevote.json')),
  complements: await lireJson(data('positions-complementaires.json')),
  reference: await lireJson(data('reference.json')),
});
const adresses = option('--adresses') ? await lireJson(option('--adresses'), true) : [...inv.keys()];

const debut = Date.now();
const limite = Number(option('--limite')) || 480;
const minuteur = setTimeout(() => {
  console.warn('Contrôle interrompu, plus de ' + limite + ' s : rien n\'est écrit.');
  process.exit(0);
}, limite * 1000);
const constats = await controler(adresses);
clearTimeout(minuteur);
console.log(`${adresses.length} adresses contrôlées en ${Math.round((Date.now() - debut) / 1000)} s.`);

if (reseauEnCause(constats, adresses.length)) {
  console.warn('Plus d\'un quart des adresses sont injoignables : le réseau du robot est en cause, rien n\'est écrit.');
} else {
  const precedent = await lireJson(sortie);
  const controle = construireControle({ constats, inventaire: inv, precedent, date: new Date().toISOString().slice(0, 10) });
  if (controle === precedent) console.log('Aucun constat nouveau : fichier inchangé.');
  else await writeFile(sortie, JSON.stringify(controle, null, 2) + '\n');
  const relire = aRelire(controle, await lireJson(data('liens-relus.json')));
  console.log(`${controle.aVerifier.length} à vérifier, ${controle.nonVerifiables.length} non vérifiables par un robot (401, 402, 403, 429).`);
  if (relire.length) console.log(`À relire dans un navigateur, puis décider dans data/liens-relus.json :\n${relire.map((x) => `- ${x.url}\n    ${x.raison}`).join('\n')}`);
}

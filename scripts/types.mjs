#!/usr/bin/env node
// scripts/types.mjs — Les types de tous les projets, vite, pendant le travail : `npm run types`.
//
// POURQUOI CE SCRIPT EXISTE. `npx tsc -b` refait tout à chaque lancement. Activer `incremental` dans
// les `tsconfig` l'aurait accéléré, mais l'aurait rendu FAUX VERT, mesuré le 2026-12-18 sous
// TypeScript 6.0.3 : pour dire un projet à jour, `tsc -b` ne compare que ses fichiers racines, jamais
// ce qu'ils importent d'ailleurs. Une fonction de `src/` renommée et oubliée dans quatre specs
// donnait neuf erreurs sous `--force`, et une sortie 0 sans un mot sous `incremental`.
//
// CE QU'IL FAIT. `tsc -p <projet> --incremental` pour chaque projet de `tsconfig.json`. `tsc -p` lit
// toujours tous les fichiers du programme, ceux des autres projets et des dépendances compris ; il
// ne s'épargne que la vérification de ceux dont rien n'a changé.
//
// `npx tsc -b` RESTE LA RÉFÉRENCE, avant un commit et en CI : il part de zéro et n'a aucun état à
// croire.
//
// L'ÉTAT EST À PART, sous `node_modules/.tmp/`, et jamais dans les fichiers que nomment les
// `tsconfig` : `tsc -b` les réécrit sans état à chaque passe. Le dossier porte l'empreinte du chemin
// de l'arbre, parce que deux arbres de travail peuvent partager un même `node_modules`.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Combien de compilations à la fois. DEUX SUFFISENT, mesuré le 2026-12-18 sur les sept projets : le
 * projet de `src/` fixe la durée à lui seul. Sans changement, après une feuille, après un type
 * central : 10,8, 13,7 et 29,3 s à deux, contre 10,4, 14,5 et 27,3 s à sept, et 16,6, 22,5 et 46,9 s
 * à une. La crête de mémoire est de 2,5 Gio à deux comme à sept, 1,9 à une.
 */
export const DE_FRONT = 2;

/**
 * Ce qu'une compilation a rendu. `code` est `null` quand le processus a été tué.
 * @typedef {{ code: number | null, dit: string }} Rendu
 */

/**
 * Les projets que `tsc -b` vérifie, lus dans `tsconfig.json` : un projet ajouté là est vérifié ici.
 * @param {string} racine
 * @returns {string[]}
 */
export function projets(racine) {
  /** @type {{ references?: { path: string }[] }} */
  const solution = JSON.parse(readFileSync(join(racine, "tsconfig.json"), "utf8"));
  return (solution.references ?? []).map((r) => r.path);
}

/**
 * Le dossier où les états de cet arbre sont gardés d'une passe à l'autre.
 * @param {string} racine
 */
export function dossierDesEtats(racine) {
  const empreinte = createHash("sha256").update(resolve(racine)).digest("hex").slice(0, 8);
  return join(racine, "node_modules", ".tmp", `types-${empreinte}`);
}

/**
 * Compile un projet.
 * @param {string} racine
 * @param {string} projet
 * @returns {Promise<Rendu>}
 */
function compiler(racine, projet) {
  const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
  const etat = join(dossierDesEtats(racine), `${basename(projet, ".json")}.tsbuildinfo`);
  return new Promise((rendre) => {
    const enfant = spawn(process.execPath, [tsc, "-p", projet, "--incremental", "--tsBuildInfoFile", etat], {
      cwd: racine, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
    });
    let dit = "";
    for (const flux of [enfant.stdout, enfant.stderr]) {
      flux.setEncoding("utf8");
      flux.on("data", (morceau) => { dit += morceau; });
    }
    enfant.on("error", (e) => rendre({ code: null, dit: `${dit}${e.message}\n` }));
    enfant.on("close", (code) => rendre({ code, dit }));
  });
}

/**
 * Compile chaque projet, `deFront` à la fois, et rend le code de la passe : 0 si tous sont à 0.
 * Un projet dont le processus a été tué n'a rien prouvé : il compte comme un échec.
 * @param {string} racine
 * @param {{ deFront?: number, lancer?: (racine: string, projet: string) => Promise<Rendu>, dire?: (texte: string) => void }} [options]
 */
export async function verifier(racine, { deFront = DE_FRONT, lancer = compiler, dire = () => {} } = {}) {
  const liste = projets(racine);
  if (liste.length === 0) throw new Error("tsconfig.json ne nomme aucun projet : rien n'aurait été vérifié.");
  const file = [...liste];
  /** @type {string[]} */
  const echecs = [];
  const suivre = async () => {
    for (let projet = file.shift(); projet !== undefined; projet = file.shift()) {
      const { code, dit } = await lancer(racine, projet);
      if (code === 0) continue;
      echecs.push(projet);
      dire(`${dit.trimEnd()}\n${projet} : ${code === null ? "compilation interrompue, rien de prouvé" : `sortie ${code}`}\n`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(deFront, liste.length) }, suivre));
  return { code: echecs.length === 0 ? 0 : 1, projets: liste, echecs };
}

// LE SCRIPT NE TOURNE QUE LANCÉ, et non importé par son test.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const racine = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const depart = Date.now();
  const passe = await verifier(racine, { dire: (texte) => process.stdout.write(texte) });
  const duree = ((Date.now() - depart) / 1000).toFixed(1);
  process.stdout.write(passe.code === 0
    ? `${passe.projets.length} projets sans erreur en ${duree} s. Avant un commit : npx tsc -b.\n`
    : `${passe.echecs.length} projet(s) en échec sur ${passe.projets.length}, en ${duree} s.\n`);
  process.exitCode = passe.code;
}

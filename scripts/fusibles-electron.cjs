// scripts/fusibles-electron.cjs — Les fusibles de l'exécutable construit : les lire, et rouvrir
// l'inspecteur sur une copie.
//
// CE QUE CE FICHIER GARDE. Décision D3-B de Fabien du 2026-12-13 (« Oui, B ») : l'exécutable publié
// coupe trois fusibles d'Electron, par `build.electronFuses` de `package.json`, qu'electron-builder
// retourne juste avant la signature.
//   - `runAsNode` : `ELECTRON_RUN_AS_NODE=1` ne fait plus de l'exécutable un Node ;
//   - `enableNodeOptionsEnvironmentVariable` : `NODE_OPTIONS` n'est plus lu ;
//   - `enableNodeCliInspectArguments` : `--inspect` et ses variantes n'ouvrent plus d'inspecteur.
// Mesuré le 2026-12-13 sur un exe déplié et une copie aux fusibles retournés : le mode Node rendait
// un Node en 73 ms ; coupé, l'exécutable lance l'application et ignore le script.
// ET L'INSPECTEUR DONNE LE MÊME POUVOIR QUE LE MODE NODE : il évalue ce qu'on veut dans le processus
// principal. C'est ce que fait `lancer-le-paquet.cjs`, qui ne peut donc plus lancer l'exécutable
// publié tel quel. Il le lance sur une copie posée à côté de lui, sur les mêmes ressources, où seul
// ce fusible est rouvert ; l'installeur, déjà construit à ce moment, n'en sait rien.
//
// SANS AUCUNE DÉPENDANCE, comme `lancer-le-paquet.cjs` : à ce point de la publication,
// `node_modules` est élagué. Le fil se lit comme le lit `@electron/fuses`, sur lequel
// electron-builder s'appuie pour l'écrire : une sentinelle, puis un octet de version, un octet de
// longueur, et un octet par fusible. `fusibles-electron.test.ts` tient la lecture égale à la sienne,
// sur le binaire d'Electron du dépôt.
"use strict";

const fs = require("fs");
const path = require("path");

/** La sentinelle qui précède le fil, dans tout binaire d'Electron depuis la version 12. */
const SENTINELLE = Buffer.from("dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX", "ascii");
/** La seule version du fil qu'Electron connaisse. */
const VERSION_DU_FIL = 1;
const COUPE = 0x30;
const OUVERT = 0x31;

/**
 * Les fusibles que la publication coupe : leur nom dans `build.electronFuses`, et leur place sur le
 * fil (`FuseV1Options` de `@electron/fuses`). `fusibles-electron.test.ts` tient cette liste égale à
 * `package.json`.
 */
const FUSIBLES_COUPES = Object.freeze({
  runAsNode: 0,
  enableNodeOptionsEnvironmentVariable: 2,
  enableNodeCliInspectArguments: 3,
});

/**
 * Chaque fil du binaire : sa position, la place de son premier fusible et leur nombre.
 *
 * @param {Buffer} octets
 */
function filsDuBinaire(octets) {
  const fils = [];
  for (let i = octets.indexOf(SENTINELLE); i !== -1; i = octets.indexOf(SENTINELLE, i + 1)) {
    const position = i + SENTINELLE.length;
    if (octets[position] !== VERSION_DU_FIL) {
      throw new Error(`version du fil des fusibles inconnue : ${octets[position]} (attendue : ${VERSION_DU_FIL})`);
    }
    fils.push({ premier: position + 2, nombre: octets[position + 1] });
  }
  if (fils.length === 0) throw new Error("aucun fil de fusibles dans ce binaire : est-ce un exécutable d'Electron ?");
  return fils;
}

/**
 * L'état de chaque fusible, par sa place sur le fil : `0x30` coupé, `0x31` ouvert, `0x72` retiré.
 *
 * @param {Buffer} octets
 */
function lireFusibles(octets) {
  const { premier, nombre } = filsDuBinaire(octets)[0];
  return Array.from(octets.subarray(premier, premier + nombre));
}

/**
 * Les fusibles de `FUSIBLES_COUPES` que ce binaire n'a pas coupés, par leur nom.
 *
 * @param {Buffer} octets
 */
function fusiblesNonCoupes(octets) {
  const nonCoupes = new Set();
  for (const { premier, nombre } of filsDuBinaire(octets)) {
    for (const [nom, place] of Object.entries(FUSIBLES_COUPES)) {
      if (place >= nombre || octets[premier + place] !== COUPE) nonCoupes.add(nom);
    }
  }
  return [...nonCoupes];
}

/**
 * Le chemin de la copie de contrôle : à côté de l'exécutable, pour qu'elle trouve ses ressources.
 *
 * @param {string} executable
 */
function cheminDeLaCopie(executable) {
  const ext = path.extname(executable);
  return path.join(path.dirname(executable), `${path.basename(executable, ext)}-controle${ext}`);
}

/**
 * Copie l'exécutable à côté de lui, l'inspecteur rouvert sur la copie, et rend le chemin de la copie.
 * L'original n'est pas touché. Le mode du fichier suit, pour qu'il reste exécutable sous Linux.
 *
 * @param {string} executable
 * @param {Buffer} [octets] le contenu de l'exécutable, s'il est déjà lu : il est modifié, pas le fichier.
 */
function copieAvecInspecteur(executable, octets = fs.readFileSync(executable)) {
  const place = FUSIBLES_COUPES.enableNodeCliInspectArguments;
  for (const { premier, nombre } of filsDuBinaire(octets)) {
    if (place >= nombre) throw new Error("ce binaire n'a pas de fusible pour l'inspecteur");
    octets[premier + place] = OUVERT;
  }
  const copie = cheminDeLaCopie(executable);
  fs.writeFileSync(copie, octets);
  fs.chmodSync(copie, fs.statSync(executable).mode);
  return copie;
}

module.exports = {
  FUSIBLES_COUPES, COUPE, OUVERT, SENTINELLE,
  lireFusibles, fusiblesNonCoupes, cheminDeLaCopie, copieAvecInspecteur,
};

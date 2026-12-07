// scripts/modules-du-paquet.cjs — Ce que le processus principal requiert, et ce qu'un paquet construit en porte.
//
// CE QUE CE FICHIER GARDE. Avant de fabriquer l'installeur, la publication réduit les dépendances de
// `package.json` à une liste écrite en dur, puis élague `node_modules` : ce qui n'est pas dans la
// liste ne part pas. La liste existe en trois exemplaires, deux dans `.github/workflows/release.yml`
// et un dans `scripts/build-electron.cjs`, et rien ne la reliait à ce que `electron/*.cjs` requiert
// vraiment. Un `require` ajouté au processus principal sans sa ligne dans la liste donne un paquet
// qui se construit, se publie, et tombe chez la personne.
//
// ET IL PEUT TOMBER SANS RIEN DIRE. `main.cjs` requiert `electron-updater` dans un `try` dont le
// `catch` est vide : un paquet publié sans lui démarre normalement et ne se met plus jamais à jour,
// de sorte que la correction ne peut plus l'atteindre.
//
// DEUX EMPLOIS :
//   · `modulesRequis(dossier)` lit les `*.cjs` d'un dossier et rend les paquets qu'ils requièrent.
//     `scripts/modules-du-paquet.test.ts` le compare aux trois listes.
//   · `node scripts/modules-du-paquet.cjs --paquet release/win-unpacked/resources/app`, APRÈS la
//     construction : chaque paquet requis, et toute la chaîne de ses dépendances, est dans le paquet
//     construit ; chaque fichier voisin requis y est aussi.
//
// LA PRÉSENCE SE CHERCHE DANS LE PAQUET, JAMAIS AU-DESSUS. Le paquet déplié vit sous `release/`, dans
// le dépôt : une recherche qui remonterait comme Node trouverait dans le `node_modules` du dépôt,
// élagué aux mêmes paquets, ce qui manque au paquet. Or l'application empaquetée, elle, ne remonte
// pas : mesuré le 2026-12-06, `adm-zip` déplacé juste au-dessus d'un paquet y rend « Cannot find
// module », Electron bornant sa recherche à `resources/`. La recherche s'arrête donc à la racine de
// l'application.
//
// CE QUE CE CONTRÔLE NE DIT PAS : qu'un module se charge. Une liaison native absente, un point
// d'entrée faux, ne se voient qu'en requérant pour de bon, dans l'exécutable construit. C'est
// `scripts/lancer-le-paquet.cjs` qui le fait.
"use strict";

const fs = require("fs");
const path = require("path");
const { builtinModules } = require("module");

const BUILTINS = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
/** Ce que l'exécutable fournit lui-même, et qui ne vient donc jamais de `node_modules`. */
const DE_L_EXECUTABLE = new Set(["electron"]);
/** La marque qui remplace une chaîne dans le code découpé. Elle ne peut pas être écrite à la main. */
const MARQUE = String.fromCharCode(1);

/**
 * La source découpée : son code d'un côté, ses chaînes de l'autre, les commentaires retirés.
 *
 * Le même automate que `scripts/imports-declares.test.ts`, en CommonJS parce que ce fichier tourne
 * dans la publication, sans TypeScript. Un `require("x")` montré dans un commentaire ou porté par
 * une chaîne n'est pas un `require`.
 */
function decouper(source) {
  const chaines = [];
  let code = "";
  let i = 0;
  while (i < source.length) {
    const c = source[i], d = source[i + 1];
    if (c === "/" && d === "/") { while (i < source.length && source[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i += 2; code += " "; continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      let contenu = "";
      i++;
      while (i < source.length) {
        if (source[i] === "\\") { contenu += source[i + 1] ?? ""; i += 2; continue; }
        if (source[i] === c) { i++; break; }
        contenu += source[i];
        i++;
      }
      code += `"${MARQUE}${chaines.length}${MARQUE}"`;
      chaines.push(contenu);
      continue;
    }
    code += c; i++;
  }
  return { code, chaines };
}

/** Le paquet qu'un spécificateur désigne, ou `null` : chemin, module de Node, ou l'exécutable. */
function nomDePaquet(specifieur) {
  if (!specifieur || specifieur.startsWith(".") || specifieur.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(specifieur)) return null;
  if (BUILTINS.has(specifieur) || BUILTINS.has(specifieur.split("/")[0])) return null;
  const bouts = specifieur.split("/");
  const nom = specifieur.startsWith("@") ? bouts.slice(0, 2).join("/") : bouts[0];
  return DE_L_EXECUTABLE.has(nom) ? null : nom;
}

const APPEL = /\b(?:require(?:\.resolve)?|import)\s*\(\s*/g;
const LITTERAL = new RegExp(`^"${MARQUE}(\\d+)${MARQUE}"\\s*[),]`);

/**
 * Ce qu'une source requiert : des paquets, des fichiers voisins, et les appels qu'on ne sait pas lire.
 *
 * UN APPEL QU'ON NE SAIT PAS LIRE EST RENDU, ET NON TU. `require(nom)`, ou un gabarit qui interpole,
 * désigne un module que ce relevé ne peut pas connaître : le compter pour rien rendrait le garde
 * aveugle au premier appel de cette forme.
 */
function requisPar(source) {
  const { code, chaines } = decouper(source);
  const relire = (texte) => texte.replace(new RegExp(`"${MARQUE}(\\d+)${MARQUE}"`, "g"), (_m, n) => JSON.stringify(chaines[Number(n)]));
  const paquets = new Set(), voisins = new Set(), illisibles = [];
  for (const m of code.matchAll(APPEL)) {
    const suite = code.slice(m.index + m[0].length);
    const lu = LITTERAL.exec(suite);
    const specifieur = lu ? chaines[Number(lu[1])] : null;
    if (specifieur === null || specifieur.includes("${")) {
      illisibles.push(relire(code.slice(m.index, m.index + m[0].length + 40)).split("\n")[0].trim());
      continue;
    }
    if (specifieur.startsWith(".")) { voisins.add(specifieur); continue; }
    const nom = nomDePaquet(specifieur);
    if (nom) paquets.add(nom);
  }
  return { paquets: [...paquets].sort(), voisins: [...voisins].sort(), illisibles };
}

/**
 * Ce que requièrent les `*.cjs` d'un dossier, sans descendre : `build.files` embarque `electron/*.cjs`.
 *
 * @returns `paquets` triés, `ou` (paquet → fichiers), `voisins` et `illisibles` avec leur fichier.
 */
function modulesRequis(dossier) {
  const fichiers = fs.readdirSync(dossier).filter((f) => f.endsWith(".cjs")).sort();
  const ou = {}, voisins = [], illisibles = [];
  for (const fichier of fichiers) {
    const r = requisPar(fs.readFileSync(path.join(dossier, fichier), "utf8"));
    for (const nom of r.paquets) (ou[nom] ??= []).push(fichier);
    for (const specifieur of r.voisins) voisins.push({ fichier, specifieur });
    for (const extrait of r.illisibles) illisibles.push({ fichier, extrait });
  }
  return { fichiers, paquets: Object.keys(ou).sort(), ou, voisins, illisibles };
}

/**
 * Les listes de dépendances qu'un texte réduit en dur : une par bloc `x.dependencies = { … }`.
 *
 * La forme est cherchée, non le fichier : le même relevé lit le YAML de la publication, où le bloc
 * est du JavaScript passé à `node -e`, et `scripts/build-electron.cjs`.
 */
function listesReduites(texte) {
  const listes = [];
  for (const bloc of texte.matchAll(/\.dependencies\s*=\s*\{([^}]*)\}/g)) {
    listes.push([...bloc[1].matchAll(/^\s*["']([^"']+)["']\s*:/gm)].map((m) => m[1]).sort());
  }
  return listes;
}

/** Le dossier d'un paquet, cherché comme Node le cherche, mais jamais plus haut que `racine`. */
function trouverPaquet(depuis, nom, racine) {
  const limite = path.resolve(racine);
  let dossier = path.resolve(depuis);
  for (;;) {
    const candidat = path.join(dossier, "node_modules", ...nom.split("/"));
    if (fs.existsSync(path.join(candidat, "package.json"))) return candidat;
    if (dossier === limite) return null;
    const parent = path.dirname(dossier);
    if (parent === dossier) return null;
    dossier = parent;
  }
}

/**
 * Les paquets requis et toute la chaîne de leurs dépendances, cherchés sous `racine`.
 *
 * `optionalDependencies` et `peerDependencies` ne sont pas suivies : l'absence des premières est
 * prévue par npm, et les secondes sont à la charge de qui requiert. Ce que leur absence casserait
 * ne se voit qu'au chargement, et c'est le lancement du paquet qui le dit.
 */
function fermeture(racine, depuis, noms) {
  const vus = new Map();
  const manquants = [];
  const file = noms.map((nom) => ({ nom, depuis, par: "le processus principal" }));
  while (file.length) {
    const { nom, depuis: origine, par } = file.shift();
    const dossier = trouverPaquet(origine, nom, racine);
    if (!dossier) { manquants.push(`${nom}, requis par ${par}`); continue; }
    if (vus.has(dossier)) continue;
    vus.set(dossier, nom);
    let declare;
    try {
      declare = JSON.parse(fs.readFileSync(path.join(dossier, "package.json"), "utf8"));
    } catch {
      manquants.push(`${nom}, dont le package.json est illisible`);
      continue;
    }
    const facultatives = new Set(Object.keys(declare.optionalDependencies ?? {}));
    for (const suivant of Object.keys(declare.dependencies ?? {})) {
      if (!facultatives.has(suivant)) file.push({ nom: suivant, depuis: dossier, par: nom });
    }
  }
  return { paquets: [...vus.keys()].sort(), manquants };
}

const FORMES_D_UN_VOISIN = ["", ".cjs", ".js", ".json", ".node", "/index.cjs", "/index.js"];

function voisinPresent(dossier, specifieur) {
  return FORMES_D_UN_VOISIN.some((forme) => {
    const chemin = path.join(dossier, specifieur + forme);
    return fs.existsSync(chemin) && fs.statSync(chemin).isFile();
  });
}

/**
 * Ce qui manque à une application construite pour que son processus principal se charge.
 *
 * @param dossierApp la racine de l'application dans le paquet déplié, `…/resources/app` : là où
 *                   vivent `package.json`, `electron/` et `node_modules/`.
 * @returns `problemes`, vide quand tout y est ; `requis`, les paquets que le processus principal du
 *          PAQUET requiert ; `paquets`, le nombre de paquets de la chaîne trouvés.
 */
function verifierPaquet(dossierApp) {
  const declaration = path.join(dossierApp, "package.json");
  if (!fs.existsSync(declaration)) return { problemes: [`package.json absent de ${dossierApp}`], requis: [], paquets: 0 };
  const principal = JSON.parse(fs.readFileSync(declaration, "utf8")).main;
  if (!principal || !fs.existsSync(path.join(dossierApp, principal))) {
    return { problemes: [`le point d'entrée « ${principal ?? ""} » de package.json est absent du paquet`], requis: [], paquets: 0 };
  }
  const dossierPrincipal = path.dirname(path.join(dossierApp, principal));
  const requis = modulesRequis(dossierPrincipal);
  const problemes = [];
  for (const { fichier, extrait } of requis.illisibles) {
    problemes.push(`${fichier} : appel que ce contrôle ne sait pas lire, « ${extrait} »`);
  }
  for (const { fichier, specifieur } of requis.voisins) {
    if (!voisinPresent(dossierPrincipal, specifieur)) problemes.push(`${fichier} requiert « ${specifieur} », absent du paquet`);
  }
  const chaine = fermeture(dossierApp, dossierPrincipal, requis.paquets);
  for (const manquant of chaine.manquants) problemes.push(`${manquant} : absent du paquet`);
  return { problemes, requis: requis.paquets, paquets: chaine.paquets.length };
}

module.exports = { decouper, nomDePaquet, requisPar, modulesRequis, listesReduites, trouverPaquet, fermeture, verifierPaquet };

if (require.main === module) {
  const i = process.argv.indexOf("--paquet");
  const dossierApp = i >= 0 ? process.argv[i + 1] : null;
  if (!dossierApp) {
    console.error("Usage : node scripts/modules-du-paquet.cjs --paquet <racine de l'application construite>");
    process.exit(2);
  }
  const { problemes, requis, paquets } = verifierPaquet(path.resolve(dossierApp));
  if (problemes.length) {
    console.error(`[modules] ${problemes.length} problème(s) dans l'application construite :`);
    for (const p of problemes) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`[modules] ${requis.length} paquet(s) requis par le processus principal (${requis.join(", ")}), `
    + `${paquets} avec leurs dépendances, tous dans l'application construite.`);
}

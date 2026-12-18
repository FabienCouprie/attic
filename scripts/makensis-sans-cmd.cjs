// scripts/makensis-sans-cmd.cjs — makensis.exe lancé directement, sans makensis.cmd ni cmd.exe.
//
// CROCHET `beforePack` D'ELECTRON-BUILDER, déclaré dans `package.json` (`build.beforePack`). Il
// s'applique donc à toute construction, celle de la release comme `npx electron-builder --win`.
//
// LA PANNE QU'IL ÉVITE. Depuis la 7.1.0, cross-spawn met entre guillemets chaque argument passé à
// un fichier batch et y DOUBLE les guillemets internes (`""`). electron-builder 26 lance par lui le
// `makensis.cmd` du paquet NSIS 3.12 (toolset `1.2.1`), qui repasse ses arguments par
// `"%MAKENSIS_EXE%" %*`, et makensis.exe lit un `""` comme la FIN de la zone entre guillemets.
// `-XVIAddVersionKey /LANG=1033 LegalCopyright "Copyright © 2026 Attic"` tombe alors en
// « unterminated string parsing line at <command line>:39 », et l'installeur avec lui. Le README de
// cross-spawn range ce cas dans ses limites ; la 8.0.0 garde le même échappement.
//
// CE QU'IL REMPLACE. La PR #553 avait épinglé cross-spawn 7.0.6 sous `builder-util` par un override
// restreint : l'installeur se construisait, mais cette copie rouvrait GHSA-ghv9-86vm-4v8m et
// GHSA-m6qr-m48x-3xhh (alertes Dependabot 149 et 150).
//
// CE QU'IL FAIT. Il remplace en mémoire `getMakeNsisPath` d'app-builder-lib par une version qui,
// sous Windows, rend le `makensis.exe` du même paquet, dans `windows/Bin/` (ou `windows/`), avec
// `NSISDIR` posé sur `windows/`, au lieu de `makensis.cmd`. Un `.exe` se lance sans cmd.exe, donc
// sans l'échappement des fichiers batch. C'est la correction de la PR electron-builder 10676
// (« launch the bundled Windows compiler directly »). Le paquet reste celui qu'electron-builder
// télécharge et dont il contrôle l'empreinte : le crochet ne choisit que le fichier lancé.
//
// QUAND LE RETIRER. Quand electron-builder rendra lui-même un `makensis.exe` sous Windows, dans la
// version 26 qu'Attic emploie (la PR 10676 vise la branche 27). Le crochet ne fait alors plus rien,
// puisqu'il ne touche qu'un chemin qui finit par `makensis.cmd` ; il ne reste qu'à le retirer, avec
// son entrée de `package.json`.
"use strict";

const fs = require("fs");
const path = require("path");

const MARQUE = Symbol.for("attic.makensisSansCmd");

/**
 * Le lancement de makensis à employer à la place de celui qu'electron-builder a résolu.
 * Rend `lancement` tel quel hors de Windows, ou quand ce n'est pas un `makensis.cmd`.
 * Lève une erreur si le paquet n'a pas de `makensis.exe` là où on l'attend : lancer le `.cmd`
 * échouerait de toute façon, avec un message qui ne nomme pas la cause.
 *
 * @param {{ path: string, env?: Record<string, string | undefined> } | null | undefined} lancement
 */
function lancementDirect(lancement, plateforme = process.platform, existe = fs.existsSync) {
  if (plateforme !== "win32" || lancement == null || typeof lancement.path !== "string") return lancement;  if (path.win32.basename(lancement.path).toLowerCase() !== "makensis.cmd") return lancement;
  const nsisDir = path.win32.join(path.win32.dirname(lancement.path), "windows");
  const candidats = [path.win32.join(nsisDir, "Bin", "makensis.exe"), path.win32.join(nsisDir, "makensis.exe")];
  const exe = candidats.find((c) => existe(c));
  if (exe == null) {
    throw new Error(`makensis.exe introuvable dans le paquet NSIS : ni ${candidats.join(" ni ")}`);
  }
  return { path: exe, env: { ...lancement.env, NSISDIR: nsisDir } };
}

/** Le module `toolsets/windows` de l'app-builder-lib que charge l'electron-builder du projet. */
function moduleToolsetWindows(racine = process.cwd()) {
  const electronBuilder = path.dirname(require.resolve("electron-builder/package.json", { paths: [racine] }));
  return require(require.resolve("app-builder-lib/out/toolsets/windows.js", { paths: [electronBuilder] }));
}

/** Pose le remplacement, une seule fois par module chargé. */
function poser(toolset = moduleToolsetWindows()) {
  if (typeof toolset.getMakeNsisPath !== "function") {
    throw new Error("app-builder-lib n'exporte plus getMakeNsisPath : relire scripts/makensis-sans-cmd.cjs");
  }
  if (toolset.getMakeNsisPath[MARQUE]) return;
  const original = toolset.getMakeNsisPath;
  const remplacant = async (/** @type {unknown[]} */ ...args) => lancementDirect(await original(...args));
  remplacant[MARQUE] = true;
  toolset.getMakeNsisPath = remplacant;
}

async function beforePack() {
  // Hors de Windows, cross-spawn ne passe rien par cmd.exe : il n'y a rien à remplacer.
  if (process.platform !== "win32") return;
  poser();
}

module.exports = { beforePack, lancementDirect, poser, moduleToolsetWindows };

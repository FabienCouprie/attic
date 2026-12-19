// electron/export-node-zip.cjs — Exporter un nœud installé en .zip, là où l'utilisateur l'a choisi.
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// `node:exporter-zip` recevait du rendu son chemin de sortie et son dossier d'assets, et n'en
// contrôlait aucun. Il écrivait un `.bat` hors de toute racine, créait les dossiers manquants,
// écrasait un fichier existant, et emballait dans l'archive un dossier quelconque du disque. Toutes
// les autres écritures du pont passent par les contrôles de `fichier:ecrire` ; celle-ci était seule.
//
// ═══ LA RÈGLE (D11-A, décision de Fabien du 2026-12-14) ═══
//
//   · LE CHEMIN DE SORTIE passe par les trois contrôles de `fichier:ecrire`, dans le même ordre
//     (extension, dossier des exemples, racines), et s'inscrit au journal des chemins. Un refus rend
//     `{ ok: false, erreur }`, que `gestion-nodes.ts` affiche. La boîte de `node:sauvegarder-zip`
//     accorde le dossier qu'elle rend : l'interface n'y perd rien.
//   · LES ASSETS NE VIENNENT PLUS DU RENDU. Le handler reçoit l'identifiant du nœud, et prend
//     `assets/` dans son dossier d'installation par `dossierNode`, comme `node:chemin-assets`.
//     Un identifiant refusé exporte sans assets.
//
// `export-node-zip.test.ts` et `tests-e2e/export-zip-dans-application.spec.ts` tiennent la règle.
"use strict";

const fs = require("fs");
const path = require("path");
const { ecritureAutorisee, inscrireChemin } = require("./chemin-sur.cjs");
const { verdictRacine, racinesConnues } = require("./capacites-chemins.cjs");
const { verdictExemple } = require("./exemples-proteges.cjs");
const { dossierNode } = require("./extraire-node-zip.cjs");

/**
 * Les trois contrôles de `fichier:ecrire`, dans son ordre ; le chemin est inscrit au journal.
 *
 * @param {string | null | undefined} chemin
 */
function verdictSortie(chemin) {
  const verdict = ecritureAutorisee(chemin);
  const exemple = verdict.ok ? verdictExemple(chemin) : { ok: true };
  const racine = verdict.ok && exemple.ok ? verdictRacine(chemin) : { ok: false, sousRacine: false };
  const ok = verdict.ok && exemple.ok && racine.ok;
  inscrireChemin("exporter-zip", String(chemin ?? ""), ok, racine.sousRacine);
  return ok ? { ok: true } : { ok: false, raison: verdict.raison || exemple.raison || racine.raison, horsRacine: !!racine.raison };
}

/**
 * Le dossier `assets/` du nœud installé, ou `null` : l'identifiant est validé avant tout chemin.
 *
 * @param {string} racineNodes
 * @param {unknown} nodeId
 */
function assetsDuNode(racineNodes, nodeId) {
  const dossier = dossierNode(racineNodes, nodeId);
  if (!dossier) return null;
  const assets = path.join(dossier, "assets");
  return fs.existsSync(assets) ? assets : null;
}

/**
 * Installe `node:exporter-zip`. `racineNodes` est une fonction : le dossier des nœuds se lit à
 * chaque appel, comme dans `main.cjs`.
 *
 * @param {object} options
 * @param {import("../types/ipc-du-principal").Recepteur<Pick<import("../types/canaux-des-scripts").CanauxDesScripts, "node:exporter-zip">>} options.ipcMain
 * @param {() => string} options.racineNodes
 */
function installerExportNodeZip({ ipcMain, racineNodes }) {
  // Crée un zip contenant manifest.json + executer.js + notice.json + dependencies.json + assets/
  ipcMain.handle("node:exporter-zip", async (_event, options) => {
    const { manifest, executerCode, notice, dependencies, nodeId, outputPath } = options ?? {};
    const sortie = verdictSortie(outputPath);
    if (!sortie.ok) {
      console.error(`[attic] node:exporter-zip REFUSE: ${outputPath} — ${sortie.raison}`);
      if (sortie.horsRacine) console.error(`[attic] racines déclarées : ${racinesConnues().join(", ") || "aucune"}`);
      // Un refus porte toujours sa raison : celle du premier des trois contrôles qui a dit non.
      return { ok: false, erreur: /** @type {string} */ (sortie.raison) };
    }
    try {
      const AdmZip = require("adm-zip");
      const zip = new AdmZip();
      zip.addFile("manifest.json", Buffer.from(JSON.stringify(manifest, null, 2), "utf-8"));
      zip.addFile("executer.js", Buffer.from(executerCode, "utf-8"));
      if (notice) zip.addFile("notice.json", Buffer.from(JSON.stringify(notice, null, 2), "utf-8"));
      zip.addFile("dependencies.json", Buffer.from(JSON.stringify({ dependencies: dependencies || [] }, null, 2), "utf-8"));
      const assets = assetsDuNode(racineNodes(), nodeId);
      if (assets) {
        for (const f of fs.readdirSync(assets)) {
          const chemin = path.join(assets, f);
          if (fs.statSync(chemin).isFile()) zip.addLocalFile(chemin, "assets");
        }
      }
      zip.writeZip(outputPath);
      console.log(`[attic] node:exporter-zip OK: ${outputPath}`);
      return { ok: true, path: outputPath };
    } catch (err) {
      console.error(`[attic] node:exporter-zip ECHEC: ${err?.message || err}`);
      return { ok: false, erreur: String(err?.message || err) };
    }
  });
}

module.exports = { installerExportNodeZip, verdictSortie, assetsDuNode };

// electron/boite-du-lancement.cjs — UNE SEULE boîte dit, au lancement, ce que la séance précédente a laissé.
//
// Une mort pendant un blocage (D68-A, `veilleur-principal.cjs`) et une écriture ou un lot qu'une mort a
// coupés (D71-A, D72-A, `ecritures-interrompues.cjs`) se disaient chacun par sa propre boîte, sur le même
// écouteur écrit deux fois. MESURÉ dans Electron le 2026-12-19 : Attic figée pendant l'écriture de 600 Mo
// puis tuée laissait les deux traces, et la relance ouvrait deux boîtes en même temps, l'une par-dessus
// l'autre. Demande de Fabien du même jour : les unir.
//
// COMMENT. Chacun AJOUTE son propos ; la première fenêtre de l'application une fois chargée, une boîte
// les dit tous. Son message est celui du premier ajouté, la cause d'abord (`plantages.cjs` en tient
// l'ordre), et son détail réunit tous les détails, dont chacun se lit seul. Un propos seul donne la boîte
// qu'il donnait. Les propos se composent au moment où la boîte paraît, dans la langue de ce moment.
"use strict";

/** @typedef {(cle: string, valeurs?: Record<string, unknown>) => string} Formuler */
/** @typedef {{ message: string, detail: string }} Propos */
/** @typedef {(formuler: Formuler) => Propos} Composer */

/**
 * La boîte d'un ou de plusieurs propos, avec « Ouvrir le journal » et « OK ».
 *
 * @param {Propos[]} propos
 * @param {Formuler} formuler
 * @returns {import("electron").MessageBoxOptions}
 */
function optionsDesPropos(propos, formuler) {
  return {
    type: "warning", title: "Attic",
    message: propos[0].message,
    detail: propos.map((p) => p.detail).join("\n\n"),
    buttons: [formuler("dialogue.ouvrirJournal"), formuler("dialogue.ok")],
    defaultId: 1, cancelId: 1, noLink: true,
  };
}

/**
 * Rend `ajouter(composer)`, qui met un propos dans la boîte du lancement, à appeler avant la première
 * fenêtre (sans propos, ni boîte ni écouteur), et `dire(fenetre, composer)`, qui montre tout de suite la
 * boîte d'un seul propos, pour un lot que la mort d'une page a coupé.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "on" | "removeListener">} options.app
 * @param {{ showMessageBox(fenetre: import("electron").BrowserWindow, options: ReturnType<typeof optionsDesPropos>):
 *   Promise<{ response: number }> | { response: number } }} options.boite  la boîte d'Attic ;
 * @param {Formuler} options.formuler  dans la langue du moment ;
 * @param {() => unknown} options.ouvrirJournal
 * @param {(contenu: import("electron").WebContents) => boolean} [options.estAEcarter]  le journal, une
 *   boîte : des fenêtres qui ne comptent pas.
 */
function creerBoiteDuLancement({ app, boite, formuler, ouvrirJournal, estAEcarter = (_contenu) => false }) {
  /** @type {Composer[]} */
  const composeurs = [];
  let dit = false;
  const montrer = (/** @type {import("electron").BrowserWindow} */ fenetre, /** @type {Composer[]} */ lesquels) => {
    Promise.resolve(boite.showMessageBox(fenetre, optionsDesPropos(lesquels.map((composer) => composer(formuler)), formuler)))
      .then(({ response }) => { if (response === 0) ouvrirJournal(); }).catch(() => {});
  };
  const ecouter = (/** @type {unknown} */ _e, /** @type {import("electron").BrowserWindow | null | undefined} */ fenetre) => {
    if (!fenetre || !fenetre.webContents) return;
    fenetre.webContents.once("did-finish-load", () => {
      if (dit || fenetre.isDestroyed() || estAEcarter(fenetre.webContents)) return;
      dit = true;
      app.removeListener("browser-window-created", ecouter);
      montrer(fenetre, composeurs);
    });
  };
  return {
    ajouter(/** @type {Composer} */ composer) {
      if (composeurs.push(composer) === 1) app.on("browser-window-created", ecouter);
    },
    dire(/** @type {import("electron").BrowserWindow} */ fenetre, /** @type {Composer} */ composer) {
      montrer(fenetre, [composer]);
    },
  };
}

module.exports = { optionsDesPropos, creerBoiteDuLancement };

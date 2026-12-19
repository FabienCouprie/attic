// electron/reprise-des-fenetres.cjs — Plusieurs fenêtres : ce que leur fermeture veut dire, et la relance
// qui les rouvre (D59-A, D60-A).
//
// MESURÉ LE 2026-12-14, deux fenêtres ouvertes : la seconde fermée par sa croix perdait son graphe sans
// fichier sans une question, et Attic quitté n'en rouvrait qu'une à la relance. Les décisions et la
// reprise elle-même sont dites dans `src/ui/reprise-des-fenetres.ts`.
//
// CE QUE LE PROCESSUS PRINCIPAL SAIT, ET LA PAGE NON : si la fenêtre part seule, ou si la séance finit.
// - « fenetre » : d'autres fenêtres d'atelier restent ouvertes, et Attic ne quitte pas. Rien ne rendra le
//   graphe de celle-ci : elle pose les questions de D59-A, puis oublie sa reprise ;
// - « seance » : c'est la dernière, ou Attic quitte (`before-quit`, que la mise à jour émet aussi). La
//   reprise reste, et la relance la rouvre.
// Une fermeture annulée pendant la sortie (D50-A, « rester ») arrête la sortie : Electron ne quitte plus, et
// la fenêtre qu'on fermera ensuite partira seule.
//
// UNE FENÊTRE ROUVERTE L'EST UNE FOIS PAR PROCESSUS, et sur un identifiant de la forme que la page tire
// (`identifiantAuHasard` de `src/ui/fenetre.ts`) : c'est la page qui demande, et l'identifiant finit dans
// une adresse.

/** Base 36, un tiret, base 36 : la forme de `identifiantAuHasard`. */
const FORME_ID = /^[a-z0-9]{1,16}-[a-z0-9]{1,32}$/;

/**
 * Suit la sortie de l'application ; rend `motif(fenetre)`, que `fermeture-sauvegarde.cjs` envoie.
 *
 * @typedef {import("../types/canaux-de-l-application").MessagesDeLApplication} MessagesDeLApplication
 *
 * @param {{ app: import("electron").App, ateliers: { ouverts(): unknown[] },
 *   ipcMain: import("../types/ipc-du-principal").Ecouteur<Pick<MessagesDeLApplication, "fermeture:annulee">> }} options
 */
function suivreLaSortie({ app, ipcMain, ateliers }) {
  let sortie = false;
  app.on("before-quit", () => { sortie = true; });
  ipcMain.on("fermeture:annulee", () => { sortie = false; });
  return {
    motif: (/** @type {unknown} */ fenetre) => (sortie || ateliers.ouverts().every((f) => f === fenetre) ? "seance" : "fenetre"),
  };
}

/** Les reprises que ce processus a déjà rouvertes. */
function registreDesReprises() {
  const rouvertes = new Set();
  return {
    /**
     * L'identifiant à rouvrir, ou `null` : absent, mal formé, ou déjà rouvert.
     *
     * @param {{ reprise?: unknown } | null | undefined} options  ce que la page demande.
     */
    prendre(options) {
      const id = options && typeof options.reprise === "string" && FORME_ID.test(options.reprise) ? options.reprise : null;
      if (!id || rouvertes.has(id)) return null;
      rouvertes.add(id);
      return id;
    },
  };
}

module.exports = { suivreLaSortie, registreDesReprises, FORME_ID };

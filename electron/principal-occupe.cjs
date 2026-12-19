// electron/principal-occupe.cjs — Un processus principal occupé est noté au journal (D31-A).
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-13 DANS ELECTRON 43 ═══
//
// Le principal tenu occupé 30 s par une boucle : Windows a dit la fenêtre « ne répond pas » 5 s après
// le début, jusqu'à la fin (elle ne traite plus ses messages, clics compris : déduit, les clics n'ont
// pas été essayés), et chaque appel de la page au principal a attendu 29,9 s. Tenu 90 s, le processus a survécu, mais rien ne l'a écrit au journal des plantages :
// un blocage ne laissait aucune trace. La page, elle, a continué de calculer ET DE PEINDRE (un compteur
// posé dans la page avançait à l'écran pendant le blocage) : c'est ce qui permet au bandeau de la page
// (`src/ui/principal-occupe.ts`) de dire ce qui se passe, pendant que ce module l'écrit au journal.
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU 2026-12-13 (D31-A) ═══
//
// Une minuterie du principal mesure son propre retard : elle doit revenir toutes les `PERIODE_MS` ;
// quand elle revient avec `SEUIL_MS` de retard ou plus, c'est que le principal n'a pas rendu la main
// pendant au moins ce retard, et une ligne l'écrit au journal. LA DURÉE ÉCRITE EST UN MINIMUM : le
// blocage a pu commencer jusqu'à une période avant le tour manqué. Le canal `principal:pouls` répond
// tout de suite, sans rien faire : c'est l'appel léger que la page envoie pour savoir si le principal
// lui répond encore.
"use strict";

/** La période de la minuterie qui mesure le retard du principal. */
const PERIODE_MS = 500;

/** À partir de ce retard, le blocage s'écrit au journal. Décidé : « au-delà de 2 s ». */
const SEUIL_MS = 2000;

/**
 * Pose la minuterie, et appelle `signaler({ ms })` à chaque retard d'au moins `seuilMs`. Tout est
 * injecté, pour que les cas la fassent tourner sur une horloge à eux. Rend de quoi l'arrêter.
 * `battre()` est appelé à chaque tour : c'est le battement que lit le veilleur de D68-A
 * (`veilleur-principal.cjs`), qui écrit un blocage pendant qu'il dure.
 *
 * Ce que rend `repeter`, `arreter` le reprend : une minuterie de Node, ou celle d'un cas.
 *
 * @typedef {{ signaler: (blocage: { ms: number }) => void, battre?: () => void }} Temoin
 *
 * @param {Temoin & {
 *   horloge?: () => number,
 *   repeter?: (tour: () => void, ms: number) => any,
 *   arreter?: (minuteur: any) => void,
 *   periodeMs?: number,
 *   seuilMs?: number,
 * }} options
 */
function surveillerLeRetard({ signaler, battre = () => {}, horloge = () => Date.now(), repeter = (f, ms) => setInterval(f, ms),
  arreter = (j) => clearInterval(j), periodeMs = PERIODE_MS, seuilMs = SEUIL_MS }) {
  let precedent = horloge();
  const minuteur = repeter(() => {
    try { battre(); } catch { /* le témoin ne lève jamais */ }
    const maintenant = horloge();
    const retard = maintenant - precedent - periodeMs;
    precedent = maintenant;
    if (retard >= seuilMs) {
      try { signaler({ ms: retard }); } catch { /* le témoin ne lève jamais */ }
    }
  }, periodeMs);
  if (minuteur && typeof minuteur.unref === "function") minuteur.unref();
  return () => arreter(minuteur);
}

/**
 * La durée d'un blocage en secondes entières, ARRONDIE PAR DÉFAUT : la phrase dit « au moins », et un
 * entier s'écrit de même en français et en anglais, comme la durée d'un gel de la page (`gel.fin`).
 *
 * @param {number} ms
 */
const secondes = (ms) => Math.floor(ms / 1000);

/**
 * Le canal du pouls, et le témoin branché sur le journal une fois l'application prête ; il s'arrête
 * à la sortie. `noter` reçoit la clé et ses valeurs : c'est `plantages.cjs` qui formule et écrit.
 *
 * @param {object} options
 * @param {{ whenReady(): Promise<unknown>, on(evenement: "will-quit", ecouteur: () => void): unknown }} options.app
 * @param {import("../types/ipc-du-principal").Recepteur<Pick<import("../types/canaux-de-l-application").CanauxDeLApplication, "principal:pouls">>} options.ipcMain
 * @param {(cle: string, valeurs: { duree: number }) => void} options.noter
 * @param {() => void} [options.battre]
 * @param {(temoin: Temoin) => () => void} [options.surveiller]
 */
function installerPrincipalOccupe({ app, ipcMain, noter, battre = () => {}, surveiller = surveillerLeRetard }) {
  ipcMain.handle("principal:pouls", () => true);
  /** @type {(() => void) | null} */
  let arreter = null;
  app.whenReady().then(() => {
    arreter = surveiller({ battre, signaler: ({ ms }) => noter("principal.occupe", { duree: secondes(ms) }) });
  }).catch(() => {});
  app.on("will-quit", () => { if (arreter) arreter(); arreter = null; });
}

module.exports = { PERIODE_MS, SEUIL_MS, surveillerLeRetard, installerPrincipalOccupe, secondes };

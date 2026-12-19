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
//
// ═══ UNE MISE EN VEILLE N'EST PAS UN BLOCAGE ═══
//
// RELEVÉ LE 2026-12-19 DANS LE JOURNAL DE FABIEN : « occupé au moins 993 s », puis « au moins 65628 s »,
// soit plus de dix-huit heures. Le journal de Windows place la mise en veille et le réveil aux mêmes
// instants : l'ordinateur dormait, et le retard de la minuterie accusait Attic. REPRODUIT dans Electron :
// le processus suspendu 9 s, « occupé au moins 8 s » au journal.
// Le fil veilleur de D68-A dort avec le principal, et tourne quand le principal est seul tenu : il compte
// le temps où le processus tourne (`eveil`). Ce que le retard compte de plus est du sommeil : il s'écrit
// `principal.suspendu`, à titre d'information, et seul le reste peut être un blocage.
//
// UN BLOCAGE EST SUIVI DE SA CAUSE (D77-A), ou de ce qui était en cours : voir `releve-des-fonctions.cjs`.
"use strict";

const T = require("./plantages-textes.cjs");
const { causeDuBlocage } = require("./releve-des-fonctions.cjs");

/** La période de la minuterie qui mesure le retard du principal. */
const PERIODE_MS = 500;

/** À partir de ce retard, le blocage s'écrit au journal. Décidé : « au-delà de 2 s ». */
const SEUIL_MS = 2000;

/** Le bilan d'un principal que rien ne suit. */
const RIEN = { tenus: [], enCours: [] };

/**
 * Pose la minuterie, et appelle `signaler({ ms, bilan })` à chaque retard d'au moins `seuilMs`. Tout est
 * injecté, pour que les cas la fassent tourner sur une horloge à eux. Rend de quoi l'arrêter.
 * `battre()` est appelé à chaque tour : c'est le battement que lit le veilleur de D68-A
 * (`veilleur-principal.cjs`), qui écrit un blocage pendant qu'il dure.
 *
 * `eveil()` rend le temps, en millisecondes, où le processus a tourné, compté par un autre fil ; zéro
 * tant qu'il ne compte pas, et tout le retard est alors un blocage, comme avant. Un sommeil de `seuilMs`
 * et plus se dit par `signalerVeille({ depuis })`, `depuis` étant l'heure du dernier tour. En dessous,
 * l'écart n'est que l'imprécision des deux minuteries, et le retard reste entier.
 *
 * `relever(depuis, maintenant)` est appelé à chaque tour, et rend ce que le principal faisait dans
 * l'intervalle : c'est le `bilan` d'un retard.
 *
 * Ce que rend `repeter`, `arreter` le reprend : une minuterie de Node, ou celle d'un cas.
 *
 * @typedef {import("./releve-des-fonctions.cjs").Bilan} Bilan
 * @typedef {{ signaler: (blocage: { ms: number, bilan: Bilan }) => void, battre?: () => void, eveil?: () => number,
 *   relever?: (depuis: number, maintenant: number) => Bilan, signalerVeille?: (veille: { depuis: number }) => void }} Temoin
 *
 * @param {Temoin & {
 *   horloge?: () => number,
 *   repeter?: (tour: () => void, ms: number) => any,
 *   arreter?: (minuteur: any) => void,
 *   periodeMs?: number,
 *   seuilMs?: number,
 * }} options
 */
function surveillerLeRetard({ signaler, battre = () => {}, eveil = () => 0, relever = () => RIEN, signalerVeille = () => {}, horloge = () => Date.now(),
  repeter = (f, ms) => setInterval(f, ms), arreter = (j) => clearInterval(j), periodeMs = PERIODE_MS, seuilMs = SEUIL_MS }) {
  let precedent = horloge();
  let eveilPrecedent = eveil();
  relever(precedent, precedent);
  const minuteur = repeter(() => {
    try { battre(); } catch { /* le témoin ne lève jamais */ }
    const maintenant = horloge();
    const depuis = precedent;
    precedent = maintenant;
    const bilan = relever(depuis, maintenant);
    const avant = eveilPrecedent;
    eveilPrecedent = eveil();
    const endormi = avant > 0 && eveilPrecedent > 0 ? maintenant - depuis - (eveilPrecedent - avant) : 0;
    const veille = endormi >= seuilMs;
    if (veille) {
      try { signalerVeille({ depuis }); } catch { /* le témoin ne lève jamais */ }
    }
    const retard = maintenant - depuis - (veille ? endormi : 0) - periodeMs;
    if (retard >= seuilMs) {
      try { signaler({ ms: retard, bilan }); } catch { /* le témoin ne lève jamais */ }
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
 * à la sortie. `noter` reçoit le niveau, la clé et ses valeurs : c'est `plantages.cjs` qui formule et
 * écrit. Une mise en veille est une information : rien n'a manqué à l'utilisateur.
 *
 * @param {object} options
 * @param {{ whenReady(): Promise<unknown>, on(evenement: "will-quit", ecouteur: () => void): unknown }} options.app
 * @param {import("../types/ipc-du-principal").Recepteur<Pick<import("../types/canaux-de-l-application").CanauxDeLApplication, "principal:pouls">>} options.ipcMain
 * @param {(niveau: "avertissement" | "info", cle: string, valeurs: Record<string, number | string>) => void} options.noter
 * @param {() => void} [options.battre]
 * @param {() => number} [options.eveil]
 * @param {Temoin["relever"]} [options.relever]
 * @param {(temoin: Temoin) => () => void} [options.surveiller]
 */
function installerPrincipalOccupe({ app, ipcMain, noter, battre = () => {}, eveil = () => 0, relever, surveiller = surveillerLeRetard }) {
  ipcMain.handle("principal:pouls", () => true);
  /** @type {(() => void) | null} */
  let arreter = null;
  app.whenReady().then(() => {
    arreter = surveiller({ battre, eveil, relever,
      signaler: ({ ms, bilan }) => {
        noter("avertissement", "principal.occupe", { duree: secondes(ms) });
        const { cle, valeurs } = causeDuBlocage(bilan, ms);
        noter("avertissement", cle, valeurs);
      },
      signalerVeille: ({ depuis }) => noter("info", "principal.suspendu", { depuis: T.heureLisible(depuis), debut: new Date(depuis).toISOString() }) });
  }).catch(() => {});
  app.on("will-quit", () => { if (arreter) arreter(); arreter = null; });
}

module.exports = { PERIODE_MS, SEUIL_MS, surveillerLeRetard, installerPrincipalOccupe, secondes };

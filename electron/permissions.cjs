// electron/permissions.cjs — Une permission ne s'accorde qu'au cadre principal d'une page de
// l'application, et la vérification dit la même chose que la demande.
//
// ═══ CE QUI A CHANGÉ, ET POURQUOI ═══
//
// Décision D5-A de Fabien du 2026-12-13. Mesuré avant d'écrire, dans l'application construite :
//
//   · LE GESTIONNAIRE JUGEAIT LE TYPE, PAS LE DEMANDEUR. Tout cadre de la session qui l'atteignait
//     recevait les types de la liste. Le cadre des nœuds installés l'atteint : pour les notifications
//     toujours, et pour le MIDI dès qu'on lui ajouterait `allow="midi"`.
//   · AUCUN GESTIONNAIRE DE VÉRIFICATION. `navigator.permissions.query` répondait « granted » à tout,
//     notifications comprises, qu'une demande refusait.
//   · LA CAPTURE MIDI NE S'OUVRAIT PAS. Electron 43 nomme `midiSysex` la demande d'un simple
//     `requestMIDIAccess()`, et la liste n'accordait que `midi` : l'inspecteur disait « MIDI non
//     disponible ». Ajouter `midiSysex` sans juger le demandeur l'aurait donné aussi à un cadre muni
//     de `allow="midi"` : c'est mesuré, et c'est pourquoi les deux changements vont ensemble.
//
// LA RÈGLE DU DEMANDEUR EST CELLE DU PONT (`navigation-et-pont.cjs`) : le cadre principal d'une page
// de l'application. Un sous-cadre, une page du disque ou du web n'obtient rien, quel que soit le type.
//
// UN SEUL GESTIONNAIRE PAR SESSION. `setPermissionRequestHandler` REMPLACE le précédent : une première
// tentative en deux gestionnaires laissait le second écraser l'accord de « persistent-storage » posé
// par le premier, et neutralisait la protection du cache de modèles contre l'éviction. La session de
// l'impression a le sien, qui refuse tout (`ipc-pdf.cjs`).

/** Les types accordés à une page de l'application, et à elle seule. */
const PERMISSIONS_ACCORDEES = Object.freeze([
  "media", "display-capture", "audioCapture",     // micro et capture du système
  "persistent-storage",                           // cache des modèles (main.tsx)
  "clipboard-read", "clipboard-sanitized-write",  // copier, coller des nœuds (ui/copier.ts, ui/presse-papiers-noeuds.ts)
  "midi", "midiSysex",                            // capture MIDI (ui/InspecteurCaptures.tsx) : Electron 43 demande `midiSysex`
]);

/**
 * Qui demande : l'adresse du cadre et s'il est le cadre principal.
 *
 * UNE VÉRIFICATION PEUT N'AVOIR NI ADRESSE NI CONTENU (Electron ne garantit ni `requestingUrl` ni
 * `webContents`). Le cadre principal se rabat alors sur l'adresse de son contenu ; un sous-cadre n'a
 * pas de repli, et n'obtient rien.
 *
 * @param {{ getURL?: () => string } | null | undefined} contenu
 * @param {{ isMainFrame?: boolean, requestingUrl?: string } | null | undefined} details
 */
function demandeur(contenu, details) {
  const cadrePrincipal = details?.isMainFrame === true;
  let url = typeof details?.requestingUrl === "string" ? details.requestingUrl : "";
  if (!url && cadrePrincipal) {
    try { url = String(contenu?.getURL?.() ?? ""); } catch { url = ""; }
  }
  return { url, cadrePrincipal };
}

/**
 * Cette permission s'accorde-t-elle à ce demandeur ? `regle` dit ce qu'est une page de l'application.
 *
 * @param {string} permission
 * @param {ReturnType<typeof demandeur>} qui
 * @param {(url: string) => boolean} regle
 */
function permissionAccordee(permission, { url, cadrePrincipal }, regle) {
  if (!PERMISSIONS_ACCORDEES.includes(permission) || cadrePrincipal !== true || !url) return false;
  try { return regle(url) === true; } catch { return false; }
}

/**
 * Pose la même règle sur les demandes et sur les vérifications de cette session.
 *
 * @param {Pick<import("electron").Session, "setPermissionRequestHandler" | "setPermissionCheckHandler">} session
 * @param {(url: string) => boolean} regle
 */
function installerPermissions(session, regle) {
  session.setPermissionRequestHandler((contenu, permission, rappel, details) => {
    rappel(permissionAccordee(permission, demandeur(contenu, details), regle));
  });
  session.setPermissionCheckHandler((contenu, permission, _origine, details) =>
    permissionAccordee(permission, demandeur(contenu, details), regle));
}

module.exports = { PERMISSIONS_ACCORDEES, demandeur, permissionAccordee, installerPermissions };

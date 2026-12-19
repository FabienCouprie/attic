"use strict";

// electron/webrtc-ferme.cjs — WebRTC ne sort pas de la machine (D14-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// WebRTC n'est pas une requête HTTP : ni la politique de la page, ni le filtre de la session, ni le
// hors-ligne strict ne le voient. Depuis le document, le cadre des nœuds installés et un cadre fils
// `srcdoc` de celui-ci, un serveur STUN recevait de l'UDP, un serveur TURN une connexion TCP, et un
// pair distant des deux, vers toute adresse. Attic ne se sert pas de WebRTC.
//
// CE QUI NE FERMAIT RIEN, mesuré : la directive `webrtc 'block'` (ce Chromium l'ignore) ;
// l'interrupteur `--force-webrtc-ip-handling-policy` (inopérant) ; ôter `RTCPeerConnection` au cadre
// (un cadre fils `srcdoc` le rend) ; le frein seul (TURN par TCP passe).
//
// ═══ LA RÈGLE (D14-A, décision de Fabien du 2026-12-14) ═══
//
// FERMER LÀ OÙ LE TRAFIC SORT, et non dans chaque royaume, ce qui couvre aussi ceux qu'on n'a pas
// essayés. Deux réglages :
//   · LE FREIN `disable_non_proxied_udp`, sur chaque contenu, à sa création : plus d'UDP, et le TCP
//     de WebRTC passe par le mandataire de la session ;
//   · UN MANDATAIRE MORT sur la session, `127.0.0.1:9`, où rien n'écoute. Seule la liste des sorties
//     de D13 le contourne (`contournementsDuMandataire`), avec la machine elle-même, que Chromium ne
//     confie jamais à un mandataire. Une requête HTTP vers un autre hôte est déjà coupée par le filtre
//     de la session : elle n'atteint pas le mandataire.
//
// LE COÛT, accepté : les requêtes de la page vers Hugging Face et jsdelivr ne passent plus par le
// mandataire du système. Les téléchargements du principal (le `https` de Node) ne l'emploient déjà pas.

const { contournementsDuMandataire } = require("./sorties-de-la-page.cjs");

/** Le frein posé sur chaque contenu. */
const FREIN = "disable_non_proxied_udp";

/** Le mandataire mort : le port 9 de la machine, où rien n'écoute. */
const MANDATAIRE_MORT = "127.0.0.1:9";

/**
 * Le réglage du mandataire de la session.
 *
 * @returns {import("electron").ProxyConfig}
 */
function reglageDuMandataire() {
  return { mode: "fixed_servers", proxyRules: MANDATAIRE_MORT, proxyBypassRules: contournementsDuMandataire() };
}

/**
 * Pose le frein sur chaque contenu, présent et à venir, et le mandataire mort sur la session. À
 * appeler, et attendre, AVANT LA PREMIÈRE FENÊTRE : `main.cjs` le fait, et
 * `electron/webrtc-ferme.test.ts` le vérifie.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "on">} options.app
 *   pour les contenus à venir ;
 * @param {Pick<typeof import("electron").webContents, "getAllWebContents">} options.webContents
 *   pour ceux qui existent déjà ;
 * @param {Pick<import("electron").Session, "setProxy" | "closeAllConnections">} options.session
 *   la session qui reçoit le mandataire mort.
 */
async function fermerWebRTC({ app, webContents, session }) {
  const freiner = (/** @type {import("electron").WebContents} */ contenu) => contenu.setWebRTCIPHandlingPolicy(FREIN);
  app.on("web-contents-created", (_evenement, contenu) => freiner(contenu));
  for (const contenu of webContents.getAllWebContents()) freiner(contenu);
  await session.setProxy(reglageDuMandataire());
  await session.closeAllConnections();
}

module.exports = { FREIN, MANDATAIRE_MORT, reglageDuMandataire, fermerWebRTC };

// electron/ollama.cjs — Ce qu'Attic demande au serveur Ollama, et de quoi l'arrêter.
//
// POURQUOI PAR LE PRINCIPAL : la politique de sécurité de la page et le contrôle d'origine d'Ollama refusent
// l'appel direct. Le canal est `ollama:generer`, installé par `ipc-moteurs.cjs`, d'où ce code vient.
//
// ═══ LE MODÈLE GÉNÉRAIT POUR PERSONNE ═══
//
// MESURÉ DANS ELECTRON LE 2026-12-19, contre un serveur qui tarde : « Arrêter » ne trouvait aucun travail à
// couper, et la demande restait ouverte ; une page rechargée, une fenêtre fermée la laissaient de même. Or
// Ollama ne s'arrête qu'en voyant la connexion se fermer : jusque-là, il tient la carte graphique, et la
// demande suivante attend. La demande est donc un travail comme les autres (`travaux.cjs`), qui finit avec sa
// page ; l'arrêter, c'est fermer sa connexion.
//
// ═══ ET « DÉLAI MAX » NE VALAIT RIEN AU-DELÀ DE CINQ MINUTES ═══
//
// `fetch` de Node abandonne une réponse dont l'en-tête met plus de 300 s à venir, et Ollama n'envoie le sien
// qu'à la fin. Mesuré : délai réglé à 1 800 s, la demande tombait à 306 s, sous « UND_ERR_HEADERS_TIMEOUT ».
// `http.request` n'a pas de délai à lui : seul compte celui du nœud.
"use strict";

const http = require("http");
const https = require("https");
const { refusHorsLigne } = require("./hors-ligne.cjs");
const { inscrireTravail } = require("./travaux.cjs");

/**
 * @typedef {import("../types/canaux-des-moteurs").CanauxDesMoteurs} Canaux
 * @typedef {Parameters<Canaux["ollama:generer"]>[0]} Demande
 */

/** Le délai d'une demande qui n'en dit pas. */
const DELAI_MS = 120_000;
/** Celui de la liste des modèles, que `fetch` lui donnait. */
const DELAI_DE_LA_LISTE_MS = 300_000;

const DELAI_DEPASSE = "Délai dépassé — le premier appel doit charger le modèle en mémoire (plusieurs minutes pour un gros modèle). Augmentez « Délai max » sur le nœud.";

/**
 * Demande `adresse`, en POST si un corps est donné. Rejette ce que le réseau lève, l'arrêt et le délai.
 *
 * UNE CONNEXION PAR DEMANDE (`agent: false`) : celle que l'agent commun garde ouverte, le serveur peut
 * l'avoir fermée entre-temps, et la demande tomberait pour rien.
 *
 * @param {string} adresse
 * @param {unknown} corps
 * @param {number} delaiMs
 * @returns {Promise<{ code: number, texte: string }>}
 */
function demander(adresse, corps, delaiMs) {
  return new Promise((resoudre, rejeter) => {
    const url = new URL(adresse);
    const envoi = corps === undefined ? null : Buffer.from(JSON.stringify(corps), "utf8");
    const requete = (url.protocol === "https:" ? https : http).request(url, {
      agent: false,
      method: envoi ? "POST" : "GET",
      headers: envoi ? { "Content-Type": "application/json", "Content-Length": envoi.length } : {},
    });
    const minuteur = setTimeout(() => requete.destroy(new Error(DELAI_DEPASSE)), delaiMs);
    const retirer = inscrireTravail({ kill: () => requete.destroy(new Error("Demande arrêtée.")) }, { avecLaPage: true });
    const lacher = () => { clearTimeout(minuteur); retirer(); };
    const echouer = (/** @type {Error} */ e) => { lacher(); rejeter(e); };
    requete.on("error", echouer);
    requete.on("response", (reponse) => {
      /** @type {Buffer[]} */
      const morceaux = [];
      reponse.on("data", (morceau) => morceaux.push(morceau));
      reponse.on("error", echouer);
      reponse.on("end", () => { lacher(); resoudre({ code: reponse.statusCode ?? 0, texte: Buffer.concat(morceaux).toString("utf8") }); });
    });
    requete.end(envoi);
  });
}

/**
 * L'échec, en clair.
 *
 * @param {any} e
 * @param {string} base
 */
function direLErreur(e, base) {
  const code = String(e?.code ?? "");
  if (/^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT)$/.test(code)) {
    return `Serveur Ollama injoignable sur ${base} (lancez « ollama serve », ou réglez la clé ollama de config.json).`;
  }
  if (code === "ECONNRESET") return `Le serveur Ollama de ${base} a fermé la connexion avant d'avoir répondu.`;
  return String(e?.message || code || e);
}

/** @param {{ code: number, texte: string }} r */
function refusDuServeur(r) {
  let detail = "";
  try { const b = JSON.parse(r.texte); if (b && b.error) detail = ` — ${b.error}`; } catch { /* corps non JSON */ }
  return `Ollama HTTP ${r.code}${detail}`;
}

const accepte = (/** @type {{ code: number }} */ r) => r.code >= 200 && r.code < 300;

/**
 * Ce que le nœud attend de la réponse : le texte, ou le raisonnement quand `thinking` le demande. Qwen3 et
 * les siens mettent leur raisonnement dans `message.thinking`, ou dans le texte avant `</think>`.
 *
 * @param {any} donnees
 * @param {boolean | undefined} raisonnement
 */
function texteDeLaReponse(donnees, raisonnement) {
  const contenu = donnees?.message?.content || "";
  const pensee = (donnees?.message?.thinking || "").trim();
  const fin = contenu.indexOf("</think>");
  const sansBalise = (/** @type {string} */ t) => t.replace(/<\/?think>/g, "").trim();
  const voulu = raisonnement
    ? (fin !== -1 ? sansBalise(contenu.slice(0, fin)) : pensee || sansBalise(contenu))
    : (fin !== -1 ? contenu.slice(fin + "</think>".length).trim() : sansBalise(contenu));
  return voulu || contenu.trim() || donnees?.response || "";
}

/**
 * Fait générer un texte. Ne lève pas : l'échec est dans `erreur`, le refus du mode hors ligne strict (pièce
 * C7) compris : un serveur Ollama sur une autre machine n'est alors pas joint.
 *
 * @param {string} base  l'adresse du serveur.
 * @param {Demande} demande
 * @returns {Promise<{ reponse?: string, erreur?: string }>}
 */
async function genererParOllama(base, demande) {
  const refus = refusHorsLigne(base, "Ollama");
  if (refus) return { erreur: refus };
  try {
    const r = await demander(`${base}/api/chat`, {
      model: demande?.model || "llama3.2",
      messages: [{ role: "user", content: demande?.prompt || "" }],
      stream: false,
      think: false,
      options: demande?.options || {},
      ...(demande?.format ? { format: demande.format } : {}),
      // Zéro décharge le modèle aussitôt la réponse rendue : voir `OptsOllama` dans `ollama.ts`.
      ...(typeof demande?.keepAlive === "number" ? { keep_alive: demande.keepAlive } : {}),
    }, demande?.timeout || DELAI_MS);
    if (!accepte(r)) return { erreur: refusDuServeur(r) };
    console.log("[attic] Ollama response:", r.texte.slice(0, 500));
    return { reponse: texteDeLaReponse(JSON.parse(r.texte), demande?.thinking) };
  } catch (e) {
    return { erreur: direLErreur(e, base) };
  }
}

/**
 * Les modèles installés. Ne lève pas ; même refus hors ligne.
 *
 * @param {string} base
 * @returns {Promise<{ modeles?: string[], erreur?: string }>}
 */
async function listerLesModelesDOllama(base) {
  const refus = refusHorsLigne(base, "Ollama");
  if (refus) return { erreur: refus };
  try {
    const r = await demander(`${base}/api/tags`, undefined, DELAI_DE_LA_LISTE_MS);
    if (!accepte(r)) return { erreur: refusDuServeur(r) };
    return { modeles: (JSON.parse(r.texte).models || []).map((/** @type {{ name: string }} */ m) => m.name) };
  } catch (e) {
    return { erreur: direLErreur(e, base) };
  }
}

module.exports = { genererParOllama, listerLesModelesDOllama };

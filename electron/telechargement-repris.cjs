// electron/telechargement-repris.cjs — Un téléchargement de modèle coupé se reprend seul (D78-A).
//
// ═══ CE QUI MANQUAIT ═══
//
// Une coupure d'une seconde arrêtait tout : le graphe qui attendait un modèle de plusieurs gigaoctets
// échouait, et il fallait relancer à la main. La reprise existait pourtant, octet pour octet
// (`telechargement-modeles.cjs`) ; il ne manquait que de la demander.
//
// ═══ DÉCISION DE FABIEN DU 2026-12-19 (D78-A) ═══
//
// Attic reprend seule là où elle en était, par quelques essais espacés, et ne le dit que si tous échouent.
//
//   · SEULE UNE COUPURE SE REPREND : le réseau qui lâche, ou un serveur qui se tait. Un disque plein, un
//     fichier absent du serveur, un certificat refusé se disent tout de suite, car réessayer n'y changerait
//     rien. L'empreinte se vérifie chez l'appelant, après coup, et ne repasse pas par ici.
//   · « ARRÊTER » COUPE AUSSI L'ATTENTE entre deux essais.
//   · CE QUI N'A JAMAIS COMMENCÉ N'EST PAS UNE COUPURE. Sans réseau dès le départ, l'erreur se dit aussitôt,
//     comme avant : faire attendre près d'une minute devant une barre à zéro n'apprendrait rien à personne.
//     Un serveur qui a répondu une fois, pour un modèle quelconque de la file, vaut un départ.
//   · UN ESSAI QUI AVANCE REND TOUS LES AUTRES. Trois heures de téléchargement peuvent être coupées dix fois
//     et aboutir. Avancer veut dire avoir sur le disque plus que jamais : un serveur qui ignore les plages
//     et coupe toujours au même endroit n'avance pas, et les essais s'épuisent.
"use strict";

const fs = require("fs");
const path = require("path");
const { telechargerFichier } = require("./telechargement-modeles.cjs");

/** L'attente avant chaque essai : de quoi laisser revenir une connexion sans fil, ou un réveil de veille. */
const ATTENTES_MS = [2_000, 5_000, 15_000, 30_000];

/**
 * Attend `ms`, ou moins si l'on arrête.
 *
 * @param {number} ms
 * @param {AbortSignal} signal
 * @returns {Promise<boolean>}  `false` quand c'est l'arrêt qui a rendu la main.
 */
function attendre(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false);
    const arreter = () => { clearTimeout(minuterie); resolve(false); };
    const minuterie = setTimeout(() => { signal.removeEventListener("abort", arreter); resolve(true); }, ms);
    signal.addEventListener("abort", arreter, { once: true });
  });
}

/** @param {string} chemin */
const taille = (chemin) => { try { return fs.statSync(chemin).size; } catch { return 0; } };

/**
 * Un `telechargerFichier` qui reprend seul, pour UNE file de modèles : ce qu'il a entendu du réseau vaut
 * d'un modèle à l'autre.
 *
 * @param {{ signal: AbortSignal, attentes?: number[], silenceMs?: number, dire?: (texte: string) => void }} options
 *   `attentes`, `silenceMs` et `dire` sont injectés pour les cas.
 */
function telechargeurQuiReprend({ signal, attentes = ATTENTES_MS, silenceMs, dire = (texte) => console.warn(texte) }) {
  let commence = false;
  /**
   * @param {string} url
   * @param {string} destination
   * @param {{ onProgress?: (recus: number) => void }} [o]
   * @returns {ReturnType<typeof telechargerFichier>}
   */
  return async (url, destination, { onProgress } = {}) => {
    let plusLoin = taille(`${destination}.partiel`);
    let repris = 0;
    for (;;) {
      const res = await telechargerFichier(url, destination, { onProgress, signal, silenceMs, onReponse: () => { commence = true; } });
      if (res.ok || res.annule || !res.coupure || !commence) return res;
      const arrive = taille(`${destination}.partiel`);
      if (arrive > plusLoin) { plusLoin = arrive; repris = 0; }
      if (repris >= attentes.length) {
        return { ...res, erreur: `Téléchargement coupé, ${attentes.length} reprises sans succès : ${res.erreur}` };
      }
      const ms = attentes[repris];
      repris += 1;
      dire(`[attic] téléchargement de ${path.basename(destination)} coupé à ${arrive} octets (${res.erreur}) : reprise ${repris} sur ${attentes.length} dans ${ms / 1000} s`);
      if (!(await attendre(ms, signal))) return { ok: false, annule: true, erreur: "Annulé", temporaire: res.temporaire };
    }
  };
}

module.exports = { ATTENTES_MS, telechargeurQuiReprend };

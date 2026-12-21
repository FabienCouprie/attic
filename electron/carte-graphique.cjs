"use strict";

// electron/carte-graphique.cjs — La carte graphique rapide, quand la machine en a deux.
//
// POURQUOI CE MODULE. Un portable porte souvent deux cartes, celle du processeur et une autre bien plus
// rapide. Chromium prend la première, et `requestAdapter({ powerPreference: "high-performance" })` n'y
// change rien : Chromium l'ignore sous Windows et le dit dans sa console. Mesuré le 2026-12-21 sur la
// machine de Fabien : l'apprentissage d'un modèle MIDI lit 5 807 signes par seconde sur la carte Intel
// et 47 353 sur la RTX 2060, au même code.
//
// LA PAGE NE PEUT PAS LE DEMANDER ELLE-MÊME : tout le calcul de Chromium se fait dans un seul processus
// graphique, dont la carte se choisit au lancement. L'option vaut donc pour toute l'application, son
// affichage compris. Décision E2 de Fabien du 2026-12-21.
//
// SANS SECONDE CARTE, l'option ne change rien. Qui préfère économiser sa batterie lance l'application
// avec `--force_low_power_gpu` : une option donnée au lancement l'emporte.

const RAPIDE = "force_high_performance_gpu";
const ECONOME = "force_low_power_gpu";

/**
 * Demande la carte rapide, et dit si c'est fait. À appeler avant que l'application soit prête.
 *
 * @param {Pick<import("electron").CommandLine, "hasSwitch" | "appendSwitch">} ligneDeCommande
 */
function demanderLaCarteRapide(ligneDeCommande) {
  if (ligneDeCommande.hasSwitch(RAPIDE) || ligneDeCommande.hasSwitch(ECONOME)) return false;
  ligneDeCommande.appendSwitch(RAPIDE);
  return true;
}

module.exports = { demanderLaCarteRapide };

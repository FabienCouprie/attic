"use strict";

// electron/calcul-automatique.cjs — Ce que « Automatique » veut dire sur cette machine.
//
// POURQUOI CE MODULE. Pièce C5 du plan du fichier de configuration (2026-11-19). La clé `calcul` de
// `config.json` vaut `auto`, `processeur` ou `carte`. Fabien a choisi, entre trois, qu'elle règle LE
// SENS D'« AUTOMATIQUE » et non le défaut des nœuds posés : un nœud garde « Automatique » dans son
// graphe, et c'est la machine qui dit ce que cela veut dire. Aucun graphe enregistré ne change, et
// un choix explicite dans un nœud l'emporte toujours.
//
// DEUX VOCABULAIRES, et chacun a sa traduction (`src/plugins/parametre-calcul.ts`) :
//   — LES BINAIRES DU PONT (audio.cpp, acestep.cpp, stable-diffusion.cpp) : « Automatique » est la
//     chaîne vide, le moteur choisit. `processeur` y met `CPU`. `carte` y LAISSE LE MOTEUR CHOISIR :
//     le numéro de la carte discrète dépend de la machine (`Vulkan0` est le circuit intégré sur celle
//     de développement), et un numéro deviné enverrait le calcul sur le mauvais circuit ;
//   — DIRECTML (onnxruntime-node) : « Automatique » est `auto`, la carte puis le processeur.
//     `processeur` y met `processeur`, `carte` y met `carte`, qui ne replie pas. SOUS LINUX, DirectML
//     n'existe pas : `carte` y est sans effet, et `main.cjs` le dit dans le journal.
//
// UN ÉTAT DE MODULE, posé une fois par `main.cjs` après la lecture de la configuration : les quinze
// sites qui traduisent un réglage de nœud le consultent quand le nœud ne choisit rien.
//
// ═══ ET QUELLE CARTE, POUR DIRECTML ═══
//
// `"dml"` SANS NUMÉRO PREND L'ADAPTATEUR 0 DE DXGI (`EnumAdapters1`), qui n'est pas la carte graphique
// sur toutes les machines : sur celle de développement, l'adaptateur 0 est l'Intel UHD, et la RTX 2060
// est le 1. Mesuré le 2026-12-04 dans Electron, par les compteurs Windows du processus (mémoire et
// temps moteur par adaptateur) : dix secondes de bruitage de Stable Audio 3 se rendaient en 15,8 s sur
// l'Intel et en 1,3 s sur la RTX, une image SDXS en 8,0 s et en 0,34 s, sessions ouvertes.
//
// LA CARTE RETENUE EST CELLE QUE LE SYSTÈME DÉSIGNE COMME LA PLUS PERFORMANTE, décision de Fabien du
// 2026-12-04, préférée à la plus grande mémoire dédiée. Chromium la connaît :
// `app.getGPUInfo("basic").gpuDevice` liste les adaptateurs dans l'ordre d'`EnumAdapters1`, celui du
// `deviceId` de DirectML, et marque `gpuPreference: 3` (`kHighPerformance`, tiré de DXGI
// `EnumAdapterByGpuPreference`) celui que Windows place en tête pour la haute performance. NI L'ORDRE
// NI LA VALEUR NE SONT DOCUMENTÉS PAR ELECTRON : `main.cjs` écrit donc au journal la carte retenue, et
// une montée d'Electron qui les changerait se verrait au premier démarrage.
//
// LES CLÉS `performance_preference` ET `device_filter` D'ONNXRUNTIME NE SONT PAS UNE ROUTE : le binding
// de Node 1.29.0 ne transmet que `deviceId`, et une session qui les porte reste sur l'adaptateur 0.

let preference = "auto";
let systeme = null;

/** La valeur de `gpuPreference` que Chromium donne à l'adaptateur haute performance. */
const HAUTE_PERFORMANCE = 3;
/** Le temps laissé à Chromium pour lister les cartes ; au-delà, l'adaptateur 0, celui d'avant. */
const DELAI_LISTE_CARTES_MS = 5000;
let carte = { deviceId: 0, nom: null };
let carteConnue = Promise.resolve(carte);

/** Pose la préférence lue dans `config.json`. Une valeur inconnue vaut `auto`. */
function poserCalculAutomatique(valeur, sys) {
  preference = ["auto", "processeur", "carte"].includes(valeur) ? valeur : "auto";
  systeme = sys ?? null;
}

/** Le périphérique d'un binaire du pont pour « Automatique » : `""` (le moteur choisit) ou `"CPU"`. */
function automatiquePont() {
  return preference === "processeur" ? "CPU" : "";
}

/** Le fournisseur DirectML pour « Automatique » : `auto`, `processeur`, ou `carte` sous Windows seulement. */
function automatiqueDirectML() {
  if (preference === "processeur") return "processeur";
  if (preference === "carte" && systeme === "windows") return "carte";
  return "auto";
}

/** Le réglage « Calcul » d'un nœud du pont, « Automatique » (la chaîne vide) traduit pour cette machine. */
const calculDuPont = (reglage) => reglage || automatiquePont();

/** Le réglage « Calcul » d'un nœud DirectML, « Automatique » (`auto` ou rien) traduit pour cette machine. */
const fournisseurDirectML = (reglage) => (!reglage || reglage === "auto" ? automatiqueDirectML() : reglage);

/** La préférence, pour le journal et les épreuves. */
const calculAutomatique = () => ({ preference, systeme, pont: automatiquePont(), directML: automatiqueDirectML(), carteDirectML: carte });

/** Le numéro DirectML de l'adaptateur haute performance dans la liste `gpuDevice` de Chromium ; 0 sans lui. */
function choisirCarteDirectML(cartes) {
  const liste = Array.isArray(cartes) ? cartes : [];
  const i = liste.findIndex((c) => c?.gpuPreference === HAUTE_PERFORMANCE);
  return i < 0 ? { deviceId: 0, nom: null } : { deviceId: i, nom: liste[i].deviceString ?? null };
}

/**
 * Lit la liste des cartes par `lire` (`() => app.getGPUInfo("basic")` dans `main.cjs`) et pose celle
 * qu'on retient. Une lecture qui échoue ou ne répond pas dans le délai laisse l'adaptateur 0, et le
 * dit dans `erreur`. Rend la promesse du choix, que `fournisseurOnnx` attend avant toute session.
 */
function armerCarteDirectML(lire, delaiMs = DELAI_LISTE_CARTES_MS) {
  let minuterie;
  const delai = new Promise((_, refuser) => {
    minuterie = setTimeout(() => refuser(new Error(`pas de réponse en ${delaiMs} ms`)), delaiMs);
  });
  let lecture;
  try {
    lecture = Promise.resolve(lire());
  } catch (e) {
    lecture = Promise.reject(e);
  }
  carteConnue = Promise.race([lecture, delai])
    .then((info) => choisirCarteDirectML(info?.gpuDevice), (e) => ({ deviceId: 0, nom: null, erreur: String(e?.message ?? e) }))
    .then((choix) => {
      clearTimeout(minuterie);
      carte = choix;
      return choix;
    });
  return carteConnue;
}

/** Ce qu'on donne à onnxruntime pour un nom de la table `FOURNISSEURS` : `"dml"` y porte le numéro de la carte retenue. */
async function fournisseurOnnx(nom) {
  if (nom !== "dml") return nom;
  const { deviceId } = await carteConnue;
  return { name: "dml", deviceId };
}

module.exports = {
  poserCalculAutomatique, automatiquePont, automatiqueDirectML, calculDuPont, fournisseurDirectML, calculAutomatique,
  choisirCarteDirectML, armerCarteDirectML, fournisseurOnnx,
};

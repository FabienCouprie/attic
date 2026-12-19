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
//
// ═══ ET UNE CARTE NOMMÉE, QUAND LE NŒUD EN IMPOSE UNE ═══
//
// LE RÉGLAGE « CALCUL » PEUT NOMMER UNE CARTE DE LA MACHINE, décision de Fabien du 2026-12-05 :
// `carte:` suivi du nom que Chromium lui donne (`carte:NVIDIA GeForce RTX 2060`). Le NOM et non le
// numéro, parce que le numéro dépend de la machine : un graphe ouvert ailleurs enverrait le calcul
// sur un autre circuit sans le dire. Et UNE CARTE ABSENTE DE LA MACHINE EST REFUSÉE, sans repli sur
// une autre : c'est le sens que « Carte graphique » et « Processeur » ont déjà, qui signalent un
// refus plutôt que d'employer l'autre sans prévenir.
//
// LA LISTE OFFERTE N'EST PAS CELLE DE CHROMIUM TELLE QUELLE. Sur la machine de développement, elle
// porte quatre adaptateurs pour deux circuits : l'Intel UHD en 0 et de nouveau en 2, aux mêmes champs
// sauf `gpuPreference`, et le « Microsoft Basic Render Driver » en 3, qui est le rendu logiciel de
// Windows (`vendorId` 0x1414) et non une carte. Le logiciel est écarté, et un nom déjà vu garde son
// premier numéro. DEUX CARTES IDENTIQUES DANS UNE MÊME MACHINE n'en font donc qu'une, la première :
// rien dans la liste ne les distingue d'un circuit listé deux fois.
//
// SOUS LINUX, LA LISTE EST VIDE : `main.cjs` ne l'arme que sous Windows, où DirectML existe.

let preference = "auto";
/** @type {string | null} */
let systeme = null;

/** @typedef {{ deviceId: number, nom: string | null, erreur?: string }} CarteRetenue */
/**
 * Les fournisseurs à essayer, dans l'ordre, pour chaque choix de « Calcul » ; un choix inconnu n'en a pas.
 *
 * @typedef {{ auto: string[], carte: string[], processeur: string[], [choix: string]: string[] | undefined }} TableDesFournisseurs
 */

/** La valeur de `gpuPreference` que Chromium donne à l'adaptateur haute performance. */
const HAUTE_PERFORMANCE = 3;
/** Le temps laissé à Chromium pour lister les cartes ; au-delà, l'adaptateur 0, celui d'avant. */
const DELAI_LISTE_CARTES_MS = 5000;
/** Le préfixe d'une carte nommée dans le réglage « Calcul » ; `plugins/parametre-calcul.ts` porte le même. */
const PREFIXE_CARTE = "carte:";
/** Le `vendorId` de Microsoft, celui du rendu logiciel de Windows (« Microsoft Basic Render Driver »). */
const VENDEUR_LOGICIEL = 0x1414;
/** @type {CarteRetenue} */
let carte = { deviceId: 0, nom: null };
/**
 * Les cartes que la machine offre par leur nom, avec leur numéro DirectML. Vide tant que rien n'est armé.
 *
 * @type {{ deviceId: number, nom: string }[]}
 */
let cartes = [];
let carteConnue = Promise.resolve(carte);

/**
 * Pose la préférence lue dans `config.json`. Une valeur inconnue vaut `auto`.
 *
 * @param {string} valeur
 * @param {string | null} [sys]
 */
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
const calculDuPont = (/** @type {string | undefined} */ reglage) => reglage || automatiquePont();

/**
 * Le réglage « Calcul » d'un nœud DirectML, « Automatique » (`auto` ou rien) traduit pour cette machine.
 * Une carte nommée y est une carte : la table `FOURNISSEURS` la sert par `carte`, sans repli.
 */
const fournisseurDirectML = (/** @type {string | undefined} */ reglage) => (!reglage || reglage === "auto" ? automatiqueDirectML()
  : String(reglage).startsWith(PREFIXE_CARTE) ? "carte" : reglage);

/** La préférence, pour le journal et les épreuves. */
const calculAutomatique = () => ({ preference, systeme, pont: automatiquePont(), directML: automatiqueDirectML(), carteDirectML: carte });

/**
 * Le numéro DirectML de l'adaptateur haute performance dans la liste `gpuDevice` de Chromium ; 0 sans lui.
 *
 * @param {unknown} cartes
 * @returns {CarteRetenue}
 */
function choisirCarteDirectML(cartes) {
  const liste = Array.isArray(cartes) ? cartes : [];
  const i = liste.findIndex((c) => c?.gpuPreference === HAUTE_PERFORMANCE);
  return i < 0 ? { deviceId: 0, nom: null } : { deviceId: i, nom: liste[i].deviceString ?? null };
}

/**
 * Les cartes à offrir par leur nom, tirées de la liste `gpuDevice` : sans le rendu logiciel, un nom par carte.
 *
 * @param {unknown} gpuDevice
 */
function listerCartesDirectML(gpuDevice) {
  const liste = Array.isArray(gpuDevice) ? gpuDevice : [];
  /** @type {{ deviceId: number, nom: string }[]} */
  const retenues = [];
  liste.forEach((c, deviceId) => {
    const nom = String(c?.deviceString ?? "").trim();
    if (!nom || c?.vendorId === VENDEUR_LOGICIEL || retenues.some((r) => r.nom === nom)) return;
    retenues.push({ deviceId, nom });
  });
  return retenues;
}

/**
 * Les cartes de la machine, pour l'inspecteur : la valeur que le réglage enregistre, le nom, et la carte retenue par défaut.
 *
 * @returns {Promise<import("../types/canaux-des-moteurs").ReponseDe<"directml:cartes">>}
 */
async function cartesDirectML() {
  const retenue = await carteConnue;
  return cartes.map(({ deviceId, nom }) => ({
    valeur: PREFIXE_CARTE + nom, nom, deviceId, hautePerformance: retenue.nom !== null && deviceId === retenue.deviceId,
  }));
}

/**
 * Lit la liste des cartes par `lire` (`() => app.getGPUInfo("basic")` dans `main.cjs`) et pose celle
 * qu'on retient. Une lecture qui échoue ou ne répond pas dans le délai laisse l'adaptateur 0, et le
 * dit dans `erreur`. Rend la promesse du choix, que `fournisseurOnnx` attend avant toute session.
 *
 * @param {() => unknown} lire
 * @param {number} [delaiMs]
 */
function armerCarteDirectML(lire, delaiMs = DELAI_LISTE_CARTES_MS) {
  /** @type {NodeJS.Timeout | undefined} */
  let minuterie;
  const delai = new Promise((_, refuser) => {
    minuterie = setTimeout(() => refuser(new Error(`pas de réponse en ${delaiMs} ms`)), delaiMs);
  });
  /** @type {Promise<any>} */
  let lecture;
  try {
    lecture = Promise.resolve(lire());
  } catch (e) {
    lecture = Promise.reject(e);
  }
  carteConnue = Promise.race([lecture, delai])
    .then((info) => {
      cartes = listerCartesDirectML(info?.gpuDevice);
      return choisirCarteDirectML(info?.gpuDevice);
    }, (e) => {
      cartes = [];
      return { deviceId: 0, nom: null, erreur: String(e?.message ?? e) };
    })
    .then((choix) => {
      clearTimeout(minuterie);
      carte = choix;
      return choix;
    });
  return carteConnue;
}

/**
 * Ce qu'un processus de calcul reçoit pour choisir comme celui-ci : la préférence, et les cartes une fois
 * connues. Les moteurs ONNX calculent à part (`moteurs-a-part.cjs`), et `app.getGPUInfo` n'existe que dans
 * le processus principal.
 */
async function etatDuCalcul() {
  const retenue = await carteConnue;
  return { preference, systeme, carte: retenue, cartes };
}

/**
 * Reprend, dans un processus de calcul, l'état que le principal lui donne.
 *
 * @param {Awaited<ReturnType<typeof etatDuCalcul>>} etat
 */
function reprendreEtatDuCalcul(etat) {
  ({ preference, systeme, carte, cartes } = etat);
  carteConnue = Promise.resolve(carte);
}

/**
 * Ce qu'on donne à onnxruntime pour un nom de la table `FOURNISSEURS`. `"dml"` y porte le numéro de
 * la carte que `reglage` nomme, s'il en nomme une, et sinon celui de la carte retenue. Une carte
 * nommée que la machine ne porte pas est REFUSÉE : la promesse échoue en le disant.
 *
 * @param {string} nom
 * @param {string} [reglage]
 * @returns {Promise<string | { name: "dml", deviceId: number }>}
 */
async function fournisseurOnnx(nom, reglage) {
  if (nom !== "dml") return nom;
  const { deviceId } = await carteConnue;
  if (typeof reglage !== "string" || !reglage.startsWith(PREFIXE_CARTE)) return { name: "dml", deviceId };
  const voulue = reglage.slice(PREFIXE_CARTE.length);
  const trouvee = cartes.find((c) => c.nom === voulue);
  if (trouvee) return { name: "dml", deviceId: trouvee.deviceId };
  throw new Error(cartes.length
    ? `La carte « ${voulue} » n'est pas sur cette machine, qui porte : ${cartes.map((c) => c.nom).join(", ")}. Le réglage « Calcul » en choisit une autre.`
    : `La carte « ${voulue} » n'est pas sur cette machine, où DirectML ne voit aucune carte. Le réglage « Calcul » en choisit une autre.`);
}

module.exports = {
  poserCalculAutomatique, automatiquePont, automatiqueDirectML, calculDuPont, fournisseurDirectML, calculAutomatique,
  choisirCarteDirectML, armerCarteDirectML, fournisseurOnnx, listerCartesDirectML, cartesDirectML, PREFIXE_CARTE,
  etatDuCalcul, reprendreEtatDuCalcul,
};

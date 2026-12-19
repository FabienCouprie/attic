// electron/partages.cjs — Un dossier réseau ne s'ouvre que s'il a été choisi ici (sécurité, D18-A).
//
// LA RÈGLE, décidée par Fabien le 2026-12-19 (« Oui, A »). Sous Windows, un chemin réseau
// (`\\serveur\partage\…`) s'ouvre comme un fichier du disque, et l'ouvrir fait joindre le serveur
// qu'il nomme. C'est le système qui s'y connecte : ni la politique de la page, ni le filtre de la
// session, ni le mode hors ligne strict ne le voient. Or un projet nomme ses fichiers par leur
// chemin. Attic ne joint donc un dossier réseau que si la personne l'a choisi sur cette machine :
//
//   · dans une boîte, ouverture, enregistrement ou dossier (`accorderRacine`, `capacites-chemins.cjs`) ;
//   · en chargeant un de ses fichiers dans un nœud, ou en l'y déposant (`ipc-partages.cjs`) ;
//   · en le déclarant dans `config.json`, par `racines` ou le dossier des modèles.
//
// LE CHEMIN SE JUGE SUR SON TEXTE, AVANT TOUT ACCÈS, et c'est ce qui rend la règle vraie : suivre un
// lien, demander une taille ou une existence joint déjà le serveur. `comparable`, qui résout les liens
// pour les racines, passe donc par ici d'abord.
//
// CHOISIR UN DOSSIER N'Y DONNE QUE LA LECTURE. L'écriture garde sa barrière, les racines : un dossier
// admis ici sans être une racine ne s'écrit pas.
//
// UN LECTEUR MONTÉ (`Z:`) N'EST PAS CONCERNÉ : la personne l'a connecté elle-même. HORS DE WINDOWS non
// plus : `//serveur/x` y est un chemin du disque.
const fs = require("node:fs");
const path = require("node:path");

/** Combien de dossiers choisis survivent à la fermeture ; au-delà, le plus ancien tombe, comme un accord. */
const PARTAGES_GARDES = 64;

/**
 * Les dossiers réseau admis, sous leur forme textuelle.
 * @type {Set<string>}
 */
const admis = new Set();

/**
 * Ceux que la personne a choisis, dans l'ordre, et que le lancement suivant relit.
 * @type {Set<string>}
 */
const choisis = new Set();

/**
 * Où ils s'écrivent ; `null` tant que le principal ne l'a pas dit.
 * @type {string | null}
 */
let fichierDesPartages = null;

/**
 * Qui prévenir d'une lecture refusée.
 * @type {(dossier: string) => void}
 */
let annoncer = () => {};

/**
 * La forme textuelle d'un chemin réseau, `//serveur/partage/…` en minuscules ; `null` pour un autre chemin.
 *
 * TOUTES LES GRAPHIES D'UN MÊME DOSSIER RENDENT LA MÊME FORME : les deux séparateurs, mêlés ou non, et
 * les préfixes `\\?\UNC\` et `\\.\UNC\`. Mesuré : ces graphies joignent le serveur. Un préfixe
 * `\\?\` qui ne mène ni à un lecteur ni à `UNC` garde une forme à lui, qu'aucun dossier choisi ne couvre.
 *
 * @param {unknown} chemin
 * @param {NodeJS.Platform} [plateforme]
 */
function formeReseau(chemin, plateforme = process.platform) {
  if (plateforme !== "win32") return null;
  const brut = String(chemin ?? "").trimStart();
  if (!/^[\\/]{2}/.test(brut)) return null;
  const resolu = path.win32.resolve(brut);
  // `\\serveur` seul n'est pas un chemin réseau pour `resolve`, qui le range sur le lecteur courant ;
  // une boîte du système, elle, l'ouvre. Il garde donc sa forme brute.
  let forme = (/^[\\/]{2}/.test(resolu) ? resolu : brut).replace(/[\\/]+/g, "/").toLowerCase();
  const prefixe = /^\/[?.]\/(.*)$/s.exec(forme);
  if (prefixe) {
    if (/^[a-z]:(\/|$)/.test(prefixe[1])) return null;
    forme = prefixe[1].startsWith("unc/") ? prefixe[1].slice(3) : `/?/${prefixe[1]}`;
  }
  return `/${forme.replace(/\/+$/, "")}`;
}

/**
 * Ce chemin peut-il être joint ? Oui s'il n'est pas sur le réseau, ou sous un dossier admis. Rien n'est lu.
 *
 * LE SÉPARATEUR EST OBLIGATOIRE APRÈS LE DOSSIER, comme pour une racine : `//nas/sons-bis` n'est pas
 * sous `//nas/sons`. Et une remontée que la mise en forme n'a pas résolue n'est sous rien.
 *
 * @param {unknown} chemin
 * @param {NodeJS.Platform} [plateforme]
 */
function partageAdmis(chemin, plateforme = process.platform) {
  const forme = formeReseau(chemin, plateforme);
  if (forme === null) return true;
  if (forme.split("/").includes("..")) return false;
  for (const dossier of admis) {
    if (forme === dossier || forme.startsWith(`${dossier}/`)) return true;
  }
  return false;
}

/**
 * Le même jugement, en tête de chaque canal qui LIT un chemin : un refus est annoncé, avec le dossier.
 *
 * @param {unknown} chemin
 * @param {{ dossier?: boolean }} [options]  `dossier` quand le chemin est déjà celui d'un dossier.
 */
function lecturePermise(chemin, { dossier = false } = {}) {
  if (partageAdmis(chemin)) return true;
  annoncer(dossier ? String(chemin) : path.win32.dirname(String(chemin)));
  return false;
}

/**
 * La forme d'un dossier réseau qu'on peut admettre ; `null` sinon. ELLE NOMME UN SERVEUR : admettre une
 * forme vide, ou un préfixe seul, admettrait tout ce qui la suit.
 *
 * @param {unknown} dossier
 */
function formeAAdmettre(dossier) {
  const forme = formeReseau(dossier);
  return forme !== null && /^\/\/[^/?]/.test(forme) ? forme : null;
}

/**
 * Admet un dossier pour cette séance : ceux de l'application et ceux de `config.json`, recalculés à
 * chaque lancement.
 *
 * @param {unknown} dossier
 */
function admettrePartage(dossier) {
  const forme = formeAAdmettre(dossier);
  if (forme !== null) admis.add(forme);
}

/**
 * Admet le dossier que la personne a choisi, et le garde pour les lancements suivants.
 *
 * @param {unknown} dossier
 */
function accorderPartage(dossier) {
  const forme = formeAAdmettre(dossier);
  if (forme === null) return;
  admis.add(forme);
  // RETIRER AVANT D'AJOUTER remet le dossier en fin de file : un dossier employé chaque jour ne tombe pas
  // sous le plafond avant un dossier choisi une fois.
  choisis.delete(forme);
  choisis.add(forme);
  while (choisis.size > PARTAGES_GARDES) choisis.delete(/** @type {string} */ (choisis.values().next().value));
  if (!fichierDesPartages) return;
  try {
    fs.writeFileSync(fichierDesPartages, JSON.stringify([...choisis], null, 1));
  } catch (e) {
    console.error("[attic] dossiers réseau choisis non écrits :", e?.message || e);
  }
}

/**
 * Dit où les dossiers choisis vivent, relit ceux qui s'y trouvent et les admet. Rend leur nombre.
 *
 * APPELÉ PAR LE PRINCIPAL, avec un chemin sous `userData`, où la page n'écrit pas (D10-A).
 *
 * @param {string} fichier
 */
function memoriserLesPartages(fichier) {
  fichierDesPartages = fichier;
  /** @type {unknown} */
  let lus = [];
  try {
    if (fs.existsSync(fichier)) lus = JSON.parse(fs.readFileSync(fichier, "utf8"));
  } catch (e) {
    console.error("[attic] dossiers réseau choisis illisibles :", e?.message || e);
  }
  for (const d of Array.isArray(lus) ? lus.slice(-PARTAGES_GARDES) : []) {
    const forme = formeAAdmettre(d);
    if (forme === null) continue;
    choisis.add(forme);
    admis.add(forme);
  }
  return choisis.size;
}

/**
 * Les options d'une boîte, sans le dossier de départ qu'elle joindrait de lui-même. Le reste passe tel quel.
 *
 * @template Options
 * @param {Options} options
 * @returns {Options}
 */
function sansPartageRefuse(options) {
  const depart = /** @type {{ defaultPath?: unknown } | null | undefined} */ (options)?.defaultPath;
  return typeof depart !== "string" || partageAdmis(depart) ? options : { ...options, defaultPath: undefined };
}

/**
 * Branche l'annonce des lectures refusées.
 *
 * @param {(dossier: string) => void} fn
 */
function surRefusDePartage(fn) {
  annoncer = fn;
}

/** Pour les cas : rien d'admis, aucun fichier, personne à prévenir. */
function oublierLesPartages() {
  admis.clear();
  choisis.clear();
  fichierDesPartages = null;
  annoncer = () => {};
}

module.exports = {
  formeReseau, partageAdmis, lecturePermise, admettrePartage, accorderPartage, memoriserLesPartages,
  sansPartageRefuse, surRefusDePartage, oublierLesPartages, PARTAGES_GARDES,
};

// electron/exemples-proteges.cjs — Un exemple livre avec l'application ne s'ecrase pas.
//
// ═══ POURQUOI, ET C'EST LA DECISION DE FABIEN DU 2026-12-01 ═══
//
// « Le probleme des exemples modifies est recurrent. Interdit leur modification a l'utilisateur
// s'il ne fait pas un enregistrer sous dans son work avant. Avec un message clair. » Puis, sur la
// forme : « oui refuse seulement l'ecriture l'edition reste libre ». Un exemple s'ouvre et se
// retouche sur le canevas ; c'est son FICHIER qui ne se reecrit pas.
//
// LE DEFAUT QUI L'A FAIT NAITRE, releve le meme jour. Des exemples de `exemples/` se retrouvaient
// modifies dans le depot sans que personne les ait retouches, avec la trace de l'enregistrement
// d'Attic : JSON remis en forme, `formatVersion` et `frequenceDeTravail` ajoutes, `width` et
// `height` poses sur chaque noeud. Le bouton « Exemples » retirait bien le fichier courant, mais
// pour un exemple ouvert par « Importer un projet », par depot, ou depuis une autre installation
// d'Attic, l'exemple devenait le fichier courant, et la sauvegarde automatique l'ecrivait trente
// secondes plus tard. Ce chemin survit au lancement suivant.
//
// LA BARRIERE DES RACINES NE L'ARRETAIT PAS, et ne le pouvait pas : le dialogue d'ouverture accorde
// le dossier du fichier choisi, pour toujours (`capacites-chemins.cjs`). Le profil de Fabien portait
// `e:/attic/exemples` accorde le 2026-11-29 a 19:10 ; `deux-corpus-trois-harmonisations.json` a ete
// reecrit a 19:14.
//
// ═══ LE REFUS EST DU COTE QUI ECRIT ═══
//
// L'interface le dit et ouvre « Enregistrer sous » (`src/ui/ecriture-projet.ts`), mais un refus pose
// dans le rendu seul se contourne par un chemin oublie, et c'est exactement ce qui s'etait passe.
// Ce module tient quoi que fasse l'interface : les cinq canaux du pont qui ecrivent ou effacent un
// fichier (`fichier:ecrire`, `fichier:copier`, `fichier:supprimer`, `fichier:sauvegarder`,
// `fichier:sauvegarder-binaire`) le consultent avant tout le reste.
//
// ═══ QUELS DOSSIERS ═══
//
// CELUI DE L'APPLICATION SE DECLARE : `ipc-fichiers.cjs` le declare au chargement, `exemples/` du
// depot en developpement, `resources/exemples` une fois installee.
//
// CEUX D'UN DEPOT D'ATTIC SE RECONNAISSENT, quelle que soit l'application qui les ouvre, decide par
// Fabien le meme jour : « protege aussi les exemples du depot ». Le profil de Fabien accordait a la
// fois `d:/attic/resources/exemples`, celui de l'Attic installe, et `e:/attic/exemples`, celui du
// depot : l'Attic installe ouvrant un exemple du depot n'aurait pas ete arrete par le seul dossier
// declare. UN DEPOT SE RECONNAIT A SA FORME, et non a son emplacement : un dossier `exemples` pose a
// cote d'un `package.json` dont le nom est celui d'Attic. Le depot de `E:\attic` et chacun de ses
// arbres de session le sont ; un dossier `exemples` range ailleurs par quelqu'un ne l'est pas.
//
// La comparaison est celle des racines (`comparable`) : `..` resolus, liens suivis, casse abaissee
// sous Windows. La forme se cherche sur le chemin ainsi resolu, si bien qu'un lien qui mene dans un
// depot ne la cache pas.

const fs = require("node:fs");
const path = require("node:path");
const { comparable } = require("./capacites-chemins.cjs");
const { admettrePartage } = require("./partages.cjs");

/** Le nom que porte le `package.json` d'Attic : c'est lui qui fait d'un dossier `exemples` celui d'un depot. */
const NOM_DU_PAQUET = "attic";
/** Le nom du dossier des exemples dans un depot, tel que `comparable` le rend. */
const NOM_DU_DOSSIER = "exemples";

/** Les dossiers d'exemples declares, sous leur forme comparable. */
const dossiers = new Set();

/**
 * Declare un dossier d'exemples : rien ne s'ecrit plus dessous, ni lui ni ce qu'il contient.
 *
 * @param {string | null | undefined} dossier
 */
function declarerDossierExemples(dossier) {
  if (!dossier) return;
  // ATTIC INSTALLÉ SUR UN PARTAGE y a ses exemples : sans cela, ils ne seraient plus protégés (D18-A).
  admettrePartage(dossier);
  const c = comparable(dossier);
  if (c !== null) dossiers.add(c);
}

/**
 * Ce chemin est-il sous un dossier d'exemples, declare ou d'un depot d'Attic ?
 *
 * LE SEPARATEUR EST OBLIGATOIRE APRES LE DOSSIER, comme pour une racine : sans lui,
 * `exemples-perso/x.json` passerait pour un exemple. UN CHEMIN QUI NE SE RESOUT PAS n'en est pas
 * un ; la barriere des racines le refuse de son cote.
 *
 * @param {string | null | undefined} chemin
 */
function sousLesExemples(chemin) {
  if (!chemin) return false;
  const c = comparable(chemin);
  if (c === null) return false;
  for (const d of dossiers) {
    if (c === d || c.startsWith(d.endsWith("/") ? d : `${d}/`)) return true;
  }
  return sousLesExemplesDUnDepot(c);
}

/**
 * Un ancetre du chemin, ou le chemin lui-meme, est-il le dossier `exemples` d'un depot d'Attic ?
 *
 * LE CHEMIN EST DEJA COMPARABLE : separateurs `/`, casse abaissee sous Windows. On remonte donc par
 * `path.posix`, et le nom du dossier se compare tel quel. LE `package.json` N'EST LU QUE POUR UN
 * ANCETRE NOMME `exemples`, soit une lecture au plus par ecriture dans le cas ordinaire.
 *
 * @param {string} c  le chemin, deja comparable.
 */
function sousLesExemplesDUnDepot(c) {
  let courant = c;
  for (;;) {
    const parent = path.posix.dirname(courant);
    if (parent === courant) return false;
    if (path.posix.basename(courant) === NOM_DU_DOSSIER && estUnDepotDAttic(parent)) return true;
    courant = parent;
  }
}

/**
 * Ce dossier porte-t-il le `package.json` d'Attic ?
 *
 * LU A CHAQUE QUESTION, sans memoire : un depot se clone, se deplace ou s'efface, et une reponse
 * gardee mentirait. Un fichier absent, illisible ou d'un autre paquet rend non : moins de dossiers
 * proteges, et non davantage.
 *
 * @param {string} dossier
 */
function estUnDepotDAttic(dossier) {
  try {
    const paquet = JSON.parse(fs.readFileSync(path.join(dossier, "package.json"), "utf8"));
    return paquet?.name === NOM_DU_PAQUET;
  } catch {
    return false;
  }
}

/**
 * Le verdict sur une ecriture, avec sa raison, pour la console : un refus muet enverrait chercher la
 * panne ailleurs. La raison n'est pas montree a la personne ; l'interface a son message, traduit.
 *
 * @param {string | null | undefined} chemin
 */
function verdictExemple(chemin) {
  if (!sousLesExemples(chemin)) return { ok: true };
  return { ok: false, raison: "exemple livre avec l'application : il ne s'ecrase pas, « Enregistrer sous » en garde une copie" };
}

/**
 * Le message du dialogue, quand on y designe un fichier du dossier des exemples.
 *
 * LE RENDU LE FOURNIT TRADUIT, par `messageExemple` : c'est lui qui connait la langue de
 * l'interface. CES DEUX TEXTES NE SERVENT QUE DE REPLI, a un appelant qui ne le passe pas, et ils
 * sont ceux de `persistance.exemplesDossierProtege` dans `src/i18n.tsx` : un cas compare les deux,
 * pour qu'un seul texte existe.
 */
const MESSAGE_DOSSIER = {
  fr: "Ce dossier contient les exemples livrés avec Attic : ils ne s'écrasent pas, et rien ne s'y enregistre. Choisissez un emplacement dans votre dossier de travail.",
  en: "This folder holds the examples shipped with Attic: they are not overwritten, and nothing is saved there. Choose a location in your working folder.",
};

/**
 * Le repli dans la langue du systeme : le francais pour une locale francaise, l'anglais sinon.
 *
 * @param {unknown} locale
 */
function messageDuDossier(locale) {
  return String(locale ?? "").toLowerCase().startsWith("fr") ? MESSAGE_DOSSIER.fr : MESSAGE_DOSSIER.en;
}

/** Les dossiers declares, pour la console et les cas. */
function dossiersDExemples() {
  return [...dossiers].sort();
}

/** Pour les cas : repartir d'un ensemble vide. */
function oublierLesExemples() {
  dossiers.clear();
}

module.exports = {
  declarerDossierExemples, sousLesExemples, verdictExemple, MESSAGE_DOSSIER, messageDuDossier,
  dossiersDExemples, oublierLesExemples,
};

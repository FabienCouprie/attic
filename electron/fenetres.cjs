// electron/fenetres.cjs — Plusieurs fenêtres : à laquelle on parle, et ce qu'une fenêtre neuve reçoit.
//
// ═══ LE PROCESSUS PRINCIPAL NE CONNAISSAIT QU'UNE FENÊTRE ═══
//
// `creerFenetre` réaffectait une variable de module à chaque ouverture. Tout ce qui la lisait
// parlait donc à la DERNIÈRE fenêtre ouverte, quelle que soit celle qui demandait : les dix
// dialogues de fichier s'y ouvraient, F12 y ouvrait les outils, la mise à jour ne prévenait qu'elle.
// Relevé le 2026-10-29, deux fenêtres ouvertes. Un dialogue se rattache désormais à la fenêtre qui
// l'a demandé, et ce qui concerne l'application entière part à toutes.
//
// ═══ LE MODE DÉVELOPPEMENT EFFAÇAIT TOUT À CHAQUE FENÊTRE ═══
//
// Le vidage des caches et du stockage, fait pour qu'un ancien build ne soit pas resservi, vivait
// DANS `creerFenetre`. Ouvrir une seconde fenêtre vidait donc le stockage de la première pendant
// qu'elle travaillait. Mesuré le 2026-10-29 : `localStorage` de 4 clés à 0, une entrée de Cache
// Storage et une base IndexedDB disparues, et la seconde fenêtre ouverte sans aucun méta-composant
// de l'utilisateur. Le vidage a lieu une fois par processus, avant la première fenêtre.
//
// ═══ UNE FENÊTRE NEUVE NAÎT VIDE ═══
//
// Décidé par Fabien le 2026-10-29 : « Nouvelle fenêtre » ouvre toujours un canevas vide, sans
// fichier courant, en développement comme sur le build. La fenêtre l'apprend par son adresse ;
// `src/ui/fenetre.ts` lit le même paramètre, et un cas des tests vérifie que les deux noms
// coïncident.
//
// ═══ UNE PAGE SE CHARGE PAR SON ADRESSE ÉCHAPPÉE, JAMAIS PAR `loadFile` ═══
//
// `loadFile` d'Electron bâtit l'adresse par `url.format`, qui n'échappe que `#` et `?` : un `%` du
// chemin y reste tel quel, et Chromium lit `%20` comme une espace. Attic installé sous un dossier dont
// le nom porte un `%` suivi de deux chiffres hexadécimaux ne trouvait pas sa page : fenêtre blanche,
// `ERR_FILE_NOT_FOUND`. Mesuré le 2026-12-13 sur l'exe empaqueté. `adresseDeFichier` échappe tout.
const { pathToFileURL } = require("url");

/** Le paramètre d'adresse qui marque une fenêtre ouverte par « Nouvelle fenêtre ». */
const PARAMETRE_FENETRE = "fenetre";
const VALEUR_NOUVELLE = "nouvelle";
/**
 * Et une fenêtre que la relance rouvre sur sa reprise (D60-A), nommée par l'identifiant de la fenêtre qui
 * l'a écrite : `src/ui/reprise-des-fenetres.ts` lit les mêmes noms. Voir `electron/reprise-des-fenetres.cjs`.
 */
const VALEUR_REPRISE = "reprise";
const PARAMETRE_REPRISE = "reprise";

/**
 * La fenêtre qui a envoyé ce message, ou `null`.
 *
 * `null` EST UNE RÉPONSE ADMISE : `dialog.showOpenDialog(null, options)` ouvre un dialogue sans
 * parent, ce qui vaut mieux qu'un dialogue rattaché à une autre fenêtre que celle qui l'attend.
 *
 * @template E, F
 * @param {{ fromWebContents(emetteur: E): F | null }} BrowserWindow
 * @param {{ sender?: E | null } | null | undefined} evenement
 */
function fenetreDe(BrowserWindow, evenement) {
  const emetteur = evenement && evenement.sender;
  if (!emetteur) return null;
  return BrowserWindow.fromWebContents(emetteur) || null;
}

/**
 * Enveloppe `vider` pour qu'il ne s'exécute qu'une fois par processus.
 *
 * LES APPELS SUIVANTS ATTENDENT LE PREMIER au lieu de repartir : une seconde fenêtre ouverte
 * pendant que le premier vidage tourne ne doit ni le relancer, ni charger sa page avant qu'il soit
 * fini.
 *
 * @template {unknown[]} A
 * @param {(...args: A) => unknown} vider
 */
function uneSeuleFois(vider) {
  /** @type {Promise<unknown> | null} */
  let promesse = null;
  return (/** @type {A} */ ...args) => {
    if (!promesse) promesse = Promise.resolve().then(() => vider(...args));
    return promesse;
  };
}

/**
 * La requête de la page d'une fenêtre : vide pour la première, marquée pour une neuve ou une rouverte.
 *
 * @param {boolean} nouvelle
 * @param {string | null} [reprise]
 * @returns {Record<string, string>}
 */
function requeteDeFenetre(nouvelle, reprise = null) {
  if (reprise) return { [PARAMETRE_FENETRE]: VALEUR_REPRISE, [PARAMETRE_REPRISE]: reprise };
  return nouvelle ? { [PARAMETRE_FENETRE]: VALEUR_NOUVELLE } : {};
}

/**
 * L'adresse `file:` d'une page du disque, chaque caractère du chemin échappé, et sa requête.
 *
 * @param {string} chemin
 * @param {Record<string, string>} [requete]
 */
function adresseDeFichier(chemin, requete = {}) {
  const url = pathToFileURL(chemin);
  for (const [cle, valeur] of Object.entries(requete)) url.searchParams.set(cle, valeur);
  return url.href;
}

/**
 * Le serveur de développement, celui que `npm run dev:electron` lance. UNE SEULE ÉCRITURE : les fenêtres
 * s'y chargent, et `navigation-et-pont.cjs` n'accepte en développement que cette origine.
 */
const ADRESSE_DE_DEVELOPPEMENT = "http://localhost:5175";

/**
 * L'adresse du serveur de développement, marquée de même.
 *
 * @param {string} base
 * @param {boolean} nouvelle
 * @param {string | null} [reprise]
 */
function adresseDeDeveloppement(base, nouvelle, reprise = null) {
  const url = new URL(base);
  for (const [cle, valeur] of Object.entries(requeteDeFenetre(nouvelle, reprise))) url.searchParams.set(cle, valeur);
  return url.toString();
}

/**
 * Une fenêtre vivante, n'importe laquelle, ou `null` : pour ce qui ne doit se faire qu'une fois.
 *
 * @template {{ isDestroyed(): boolean }} F
 * @param {(F | null | undefined)[]} fenetres
 */
function uneFenetreVivante(fenetres) {
  return fenetres.find((f) => f && !f.isDestroyed()) || null;
}

/**
 * Les fenêtres d'atelier, celles que `creerFenetre` ouvre sur la page d'Attic, la plus ancienne d'abord.
 *
 * `BrowserWindow.getAllWindows()` NE LES DISTINGUE PAS : il rend aussi la fenêtre du journal
 * (`fenetre-journal.cjs`) et les boîtes de panne (`boite-attic.cjs`), dont les préchargements n'ouvrent
 * aucun canal de l'atelier. ET SON ORDRE N'EST PAS CELUI DE L'OUVERTURE : la plus récente d'abord,
 * mesuré le 2026-12-14 sous Electron 43.8.3 et Windows, ce que sa documentation ne dit pas. Ce qui ne
 * s'adresse qu'à une page d'Attic se prend ici. Une fenêtre sort du registre à sa fermeture.
 */
function registreDesAteliers() {
  /** @type {Set<import("electron").BrowserWindow>} */
  const ateliers = new Set();
  return {
    inscrire(/** @type {import("electron").BrowserWindow} */ fenetre) {
      ateliers.add(fenetre);
      fenetre.once("closed", () => ateliers.delete(fenetre));
      return fenetre;
    },
    ouverts: () => [...ateliers].filter((f) => !f.isDestroyed()),
  };
}

module.exports = {
  PARAMETRE_FENETRE, VALEUR_NOUVELLE, VALEUR_REPRISE, PARAMETRE_REPRISE, ADRESSE_DE_DEVELOPPEMENT,
  fenetreDe, uneSeuleFois, requeteDeFenetre, adresseDeFichier, adresseDeDeveloppement, uneFenetreVivante,
  registreDesAteliers,
};

// electron/liens-externes.cjs — Le navigateur du système ne s'ouvre, sans question, que sur les hôtes
// que cite Attic.
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// Une page où tournerait du script lit tout fichier (D4). Elle pouvait le faire sortir sans aucun geste
// de la personne : `window.open`, un lien `target=_blank` cliqué par script, ou `location.href` vers une
// adresse web faisaient appeler `shell.openExternal` avec l'adresse entière, données comprises, pour
// n'importe quel hôte. Rien ne regardait l'hôte.
//
// ═══ LA RÈGLE (D12-A, décision de Fabien du 2026-12-14) ═══
//
//   · LES HÔTES QUE CITENT LES SOURCES D'ATTIC s'ouvrent sans question : ceux des favoris, des notices et
//     du wiki. La liste est ci-dessous ; `liens-externes.test.ts` la recalcule depuis `src/` et tombe si
//     une adresse neuve y entre sans elle.
//   · TOUTE AUTRE ADRESSE WEB passe par la boîte d'Attic, qui montre l'hôte et attend « Ouvrir ». Sans ce
//     oui, rien ne s'ouvre. Une seule boîte à la fois : une demande qui arrive pendant qu'une boîte est
//     ouverte est refusée, si bien qu'un script ne peut pas en empiler.
//   · UN AUTRE SCHÉMA ne s'ouvre jamais.
//
// LES TROIS VOIES PASSENT PAR `ouvrir` : `setWindowOpenHandler` et `doc:ouvrir` de `main.cjs`, et
// `garderLaNavigation` de `navigation-et-pont.cjs`, qui reçoit `commeShell`. LE JOURNAL NE NOTE QUE
// L'HÔTE, jamais l'adresse entière : elle peut porter ce que la page a lu.
"use strict";

/** Les hôtes que citent les sources d'Attic (`src/`, hors cas), ouverts sans question. */
const HOTES_CITES = Object.freeze([
  "aau.archi.fr", "aquaplan-project.eu", "arrow.tudublin.ie", "arxiv.org", "cc0-sounds.exi.software",
  "dafx2020.mdw.ac.at", "dl.allaboutbirds.org", "freesound.org", "gdc.sonniss.com", "github.com",
  "huggingface.co", "lasonotheque.org", "lesia.obspm.fr", "mcdermottlab.mit.edu", "muted.io",
  "philharmonia.co.uk", "pixabay.com", "quod.lib.umich.edu", "signaturesounds.org", "sounddino.com",
  "versilian-studios.com", "webspace.eecs.qmul.ac.uk", "www.bird-sounds.net", "www.dafx.de",
  "www.kunstderfuge.com", "www.mikrocontroller.net", "www.musicxml.org", "www.w3.org",
]);

/**
 * Sur un hôte cité, les chemins où n'importe qui publie une page qui s'exécute : un Space de Hugging Face
 * lit l'adresse qu'on lui donne. Ils se demandent, comme un hôte non cité ; `src/` n'en cite aucun.
 */
/** @type {Readonly<Record<string, string[]>>} */
const CHEMINS_PUBLIES = Object.freeze({ "huggingface.co": ["/spaces/"] });

/** L'adresse montrée dans la boîte, tronquée : l'hôte compte, le reste ne sert qu'à reconnaître. */
const LONGUEUR_MONTREE = 160;

/** @type {Readonly<Record<string, { message: string, detail: (hote: string, adresse: string) => string,
 *   ouvrir: string, annuler: string }>>} */
const TEXTES = Object.freeze({
  fr: {
    message: "Ouvrir cette adresse dans votre navigateur ?",
    detail: (/** @type {string} */ hote, /** @type {string} */ adresse) => `${hote}\n\nCette adresse ne fait pas partie de celles que cite Attic. Ne l'ouvrez que si vous venez de la demander.\n\n${adresse}`,
    ouvrir: "Ouvrir", annuler: "Annuler",
  },
  en: {
    message: "Open this address in your browser?",
    detail: (/** @type {string} */ hote, /** @type {string} */ adresse) => `${hote}\n\nThis address is not one that Attic cites. Only open it if you just asked for it.\n\n${adresse}`,
    ouvrir: "Open", annuler: "Cancel",
  },
});

/** @param {unknown} adresse */
function lireUrl(adresse) {
  try { return new URL(String(adresse)); } catch { return null; }
}

/**
 * Que faire de cette adresse : `ouvrir` sans question, `demander` par la boîte, ou `refuser`. Pure.
 * Une adresse qui porte un nom ou un mot de passe, ou un chemin de `CHEMINS_PUBLIES`, est demandée, même
 * vers un hôte cité.
 *
 * @param {unknown} adresse
 * @returns {{ action: "refuser", hote: string } | { action: "ouvrir" | "demander", url: string, hote: string }}
 */
function decisionLien(adresse) {
  const u = lireUrl(adresse);
  if (!u || (u.protocol !== "https:" && u.protocol !== "http:")) return { action: "refuser", hote: u ? u.protocol : "?" };
  const hote = u.hostname.toLowerCase();
  const publie = (CHEMINS_PUBLIES[hote] ?? []).some((debut) => u.pathname.toLowerCase().startsWith(debut));
  if (HOTES_CITES.includes(hote) && !publie && !u.username && !u.password) return { action: "ouvrir", url: u.href, hote };
  return { action: "demander", url: u.href, hote };
}

const tronquer = (/** @type {string} */ adresse) => (adresse.length > LONGUEUR_MONTREE ? `${adresse.slice(0, LONGUEUR_MONTREE)}…` : adresse);

/**
 * `shell` est lu à chaque appel, comme Electron le rend : une épreuve le remplace après le lancement.
 * La boîte et la langue sont branchées après les plantages, qui les créent ; avant, toute adresse à
 * demander est refusée.
 *
 * @param {{ shell: Pick<import("electron").Shell, "openExternal">, journal?: Pick<Console, "warn"> }} options
 */
function installerLiensExternes({ shell, journal = console }) {
  /** @typedef {import("electron").BrowserWindow | null | undefined} Fenetre */
  /** La boîte d'Attic, que les plantages créent : `showMessageBox` comme celle d'Electron. */
  /** @typedef {{ showMessageBox(...args: unknown[]): Promise<{ response: number }> | { response: number } }} Boite */
  /** @type {Boite | null} */
  let boite = null;
  let langue = () => "fr";
  /** @type {() => Fenetre} */
  let fenetreParDefaut = () => null;
  let enCours = false;

  /**
   * N'échoue jamais : un échec du système se note, et vaut « non ouvert ».
   *
   * @param {{ url: string, hote: string }} d
   */
  async function lancer(d) {
    try { await shell.openExternal(d.url); return true; } catch (err) {
      journal.warn(`[attic] lien externe vers ${d.hote} : le système ne l'a pas ouvert (${String(err?.message || err).slice(0, 120)})`);
      return false;
    }
  }

  /**
   * @param {unknown} adresse
   * @param {Fenetre} [fenetre]
   */
  async function ouvrir(adresse, fenetre) {
    const d = decisionLien(adresse);
    if (d.action === "refuser") { journal.warn(`[attic] lien externe refusé : schéma ${d.hote}`); return false; }
    if (d.action === "ouvrir") return lancer(d);
    if (!boite || enCours) {
      journal.warn(`[attic] lien externe vers ${d.hote} refusé : ${enCours ? "une demande est déjà ouverte" : "aucune boîte pour demander"}`);
      return false;
    }
    enCours = true;
    try {
      const t = TEXTES[langue()] ?? TEXTES.fr;
      const options = { type: "warning", message: t.message, detail: t.detail(d.hote, tronquer(d.url)),
        buttons: [t.ouvrir, t.annuler], defaultId: 1, cancelId: 1 };
      const parent = fenetre && !fenetre.isDestroyed?.() ? fenetre : fenetreParDefaut();
      const { response } = await Promise.resolve(parent ? boite.showMessageBox(parent, options) : boite.showMessageBox(options))
        .catch(() => ({ response: options.cancelId }));
      if (response !== 0) { journal.warn(`[attic] lien externe vers ${d.hote} : non ouvert, sans le oui de la personne`); return false; }
      journal.warn(`[attic] lien externe vers ${d.hote} : ouvert sur le oui de la personne`);
      return await lancer(d);
    } finally {
      enCours = false;
    }
  }

  return {
    ouvrir,
    /** Ce que reçoit `garderLaNavigation`, qui ne connaît que `shell.openExternal`. */
    commeShell: { openExternal: (/** @type {unknown} */ adresse) => ouvrir(adresse) },
    /** @param {{ boite: Boite, langue?: () => string, fenetre?: () => Fenetre }} branchement */
    brancherBoite({ boite: b, langue: l, fenetre }) {
      boite = b;
      if (l) langue = l;
      if (fenetre) fenetreParDefaut = fenetre;
    },
  };
}

module.exports = { HOTES_CITES, TEXTES, decisionLien, installerLiensExternes };

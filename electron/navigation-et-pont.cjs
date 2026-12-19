// electron/navigation-et-pont.cjs — Une fenêtre ne quitte pas les pages de l'application, et le pont
// ne répond qu'à elles.
//
// ═══ LES DEUX RÈGLES, ET POURQUOI À DEUX BOUTS ═══
//
// Ce sont les recommandations 13 et 17 de la liste de sécurité d'Electron : limiter la navigation, et
// vérifier l'expéditeur de chaque message. Electron ne borne pas d'office la navigation d'une fenêtre,
// et son préchargement s'exécute dans toute page que la fenêtre atteint : borner l'un sans vérifier
// l'autre laisserait le pont à la merci du premier chemin de navigation oublié, et vérifier l'autre sans
// borner l'un laisserait la fenêtre partir en perdant son travail. Décision de Fabien du 2026-12-12.
//
// UNE SEULE RÈGLE DIT CE QU'EST UNE PAGE DE L'APPLICATION, pour les deux gardes :
//   · construite, un fichier de `PAGES` sous le `dist/` de l'application, quels que soient la requête
//     et le fragment (« Nouvelle fenêtre » porte `?fenetre=nouvelle`) ;
//   · en développement, l'origine du serveur de développement, et elle seule.
// LE SCHÉMA `file:` NE SUFFIT PAS : un fichier HTML quelconque du disque est lui aussi en `file:`.
//
// ═══ LA NAVIGATION ═══
//
// Posée par `web-contents-created`, donc sur tout contenu web, la fenêtre du journal comprise. Une
// adresse web refusée part au navigateur du système, comme le fait déjà `setWindowOpenHandler` pour
// `window.open` : un lien cliqué doit bien s'ouvrir quelque part ; par `liens-externes.cjs` depuis D12-A,
// qui demande pour tout hôte que n'a pas cité Attic. Une redirection refusée ne s'ouvre
// pas : elle vient d'un serveur, et non d'un geste. Les outils de développement gardent leurs pages.
//
// ═══ LE PONT ═══
//
// UNE ENVELOPPE POSÉE UNE FOIS SUR `ipcMain`, AVANT LE PREMIER CANAL, plutôt qu'une vérification écrite
// dans chacun : quatre-vingt-dix canaux le 2026-12-12, autant d'occasions d'en oublier un. Elle
// couvre `handle` comme `on` ; l'expéditeur doit être le cadre principal d'une page de l'application.
// Un `invoke` refusé est rejeté. Un message refusé n'est pas transmis, et `returnValue` reçoit `null` :
// sans cela, un `sendSync` refusé attendrait sa réponse pour toujours. Chaque refus se dit une fois par
// canal et par origine, au journal. `removeListener` et `off` reçoivent l'écouteur d'origine et
// retirent son enveloppe : `fermeture-sauvegarde.cjs` retire le sien ainsi.
const path = require("path");
const { pathToFileURL } = require("url");

/** Les pages qu'une fenêtre d'Attic porte. Une page neuve s'ajoute ici, ou son pont lui est refusé. */
const PAGES = Object.freeze(["index.html", "journal.html", "boite.html"]);

/** Les pages livrées qui ne sont jamais celles d'une fenêtre : le cadre isolé des nœuds installés. */
const SOUS_CADRES = Object.freeze(["cadre-noeud.html"]);

const REFUS = "appel refusé : l'expéditeur n'est pas une page de l'application";

/** Dit si une adresse est une page de l'application. @typedef {(url: string) => boolean} Regle */
/** Où chaque refus se dit. @typedef {Pick<Console, "warn">} Journal */
/** Ce que le pont lit d'un cadre. @typedef {{ url: string, parent: unknown }} Cadre */
/** Un message d'Electron : celui d'un `invoke` n'a pas de `returnValue`. @typedef {{ senderFrame?: Cadre | null, returnValue?: unknown }} Evenement */

/** @param {unknown} url */
function lireUrl(url) {
  try { return new URL(String(url)); } catch { return null; }
}

/**
 * Le chemin d'une adresse `file:`, décodé, sans casse sous Windows.
 *
 * @param {URL} u
 * @param {boolean} windows
 */
function cheminComparable(u, windows) {
  let chemin;
  try { chemin = decodeURIComponent(u.pathname); } catch { return null; }
  if (u.host) chemin = `//${u.host}${chemin}`;
  return windows ? chemin.toLowerCase() : chemin;
}

/**
 * Cette adresse est-elle une page de l'application ?
 *
 * @param {unknown} url
 * @param {{ dev: boolean, dossierDist: string, adresseDev: string, plateforme?: string }} application
 */
function estPageDeLApplication(url, { dev, dossierDist, adresseDev, plateforme = process.platform }) {
  const u = lireUrl(url);
  if (!u) return false;
  if (dev) return u.origin === new URL(adresseDev).origin;
  if (u.protocol !== "file:") return false;
  const windows = plateforme === "win32";
  const voulu = cheminComparable(u, windows);
  return voulu !== null && PAGES.some((page) => cheminComparable(pathToFileURL(path.join(dossierDist, page)), windows) === voulu);
}

/**
 * Le cadre qui a envoyé ce message, ou `null` : Electron le perd quand le cadre est parti.
 *
 * @param {Evenement | null | undefined} evenement
 */
function cadreEmetteur(evenement) {
  try { return evenement?.senderFrame ?? null; } catch { return null; }
}

/**
 * L'expéditeur est-il le cadre principal d'une page de l'application ?
 *
 * @param {Evenement | null | undefined} evenement
 * @param {Regle} regle
 */
function expediteurPermis(evenement, regle) {
  const cadre = cadreEmetteur(evenement);
  if (!cadre) return false;
  try { return !cadre.parent && regle(cadre.url); } catch { return false; }
}

/**
 * Où va une adresse, pour le journal : son origine, sans le chemin. Un fichier n'a pas d'origine.
 *
 * @param {URL | null} u
 */
function destinationDe(u) {
  if (!u) return "une adresse illisible";
  return u.protocol === "file:" ? "un fichier hors de l'application" : u.origin;
}

/** @param {Evenement | null | undefined} evenement */
function origineDe(evenement) {
  const cadre = cadreEmetteur(evenement);
  if (!cadre) return "cadre disparu";
  try { return `${destinationDe(lireUrl(cadre.url))}${cadre.parent ? ", sous-cadre" : ""}`; } catch { return "cadre illisible"; }
}

/**
 * Enveloppe `handle`, `on` et leurs alias : voir l'en-tête.
 *
 * `handleOnce` ET `once` NE SONT PAS ENVELOPPÉS, ET C'EST VOULU : chez Electron, `handleOnce` appelle
 * `this.handle`, et chez Node, `once` appelle `this.on` (`prependOnceListener`, `this.prependListener`).
 * Ils passent donc par l'enveloppe ; les envelopper aussi les emballerait deux fois, et le retrait que
 * fait un `once` après son premier message ne trouverait plus ce qu'il retire.
 *
 * L'ENVELOPPE NE CONNAÎT PAS LES CANAUX : elle passe ce qu'elle reçoit. Leurs formes se vérifient là où
 * chacun est enregistré (`types/ipc-du-principal.ts`).
 *
 * @typedef {(evenement: any, ...args: any[]) => unknown} Traitement
 * @typedef {Traitement & { listener?: unknown }} Ecouteur  `listener` : l'original, sous l'emballage d'un `once`.
 * @typedef {"on" | "addListener" | "prependListener" | "removeListener" | "off"} Methode
 *
 * @param {{ handle(canal: string, traitement: Traitement): void }
 *   & Record<Methode, (canal: string, ecouteur: Ecouteur) => unknown>} ipcMain
 * @param {Regle} regle
 * @param {Journal} journal
 */
function garderLePont(ipcMain, regle, journal) {
  const dits = new Set();
  const refuser = (/** @type {string} */ canal, /** @type {Evenement} */ evenement) => {
    const cle = `${canal} ${origineDe(evenement)}`;
    if (dits.has(cle)) return;
    dits.add(cle);
    journal.warn(`[attic] pont : ${REFUS} (« ${canal} », ${origineDe(evenement)})`);
  };

  const handleBrut = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, traitement) => handleBrut(canal, (evenement, ...args) => {
    if (!expediteurPermis(evenement, regle)) { refuser(canal, evenement); throw new Error(REFUS); }
    return traitement(evenement, ...args);
  });

  /**
   * L'enveloppe d'un écouteur sur un canal, toujours la même : c'est elle que le retrait doit viser.
   *
   * @type {WeakMap<Ecouteur, Map<string, Ecouteur>>}
   */
  const enveloppes = new WeakMap();
  /** @type {(canal: string, ecouteur: Ecouteur) => Ecouteur} */
  const envelopper = (canal, ecouteur) => {
    if (typeof ecouteur !== "function") return ecouteur;
    let parCanal = enveloppes.get(ecouteur);
    if (!parCanal) { parCanal = new Map(); enveloppes.set(ecouteur, parCanal); }
    if (!parCanal.has(canal)) {
      /** @type {Ecouteur} */
      const enveloppe = /** @this {unknown} */ function (evenement, ...args) {
        if (expediteurPermis(evenement, regle)) return ecouteur.call(this, evenement, ...args);
        refuser(canal, evenement);
        try { if (evenement) evenement.returnValue = null; } catch { /* message asynchrone */ }
        return undefined;
      };
      // L'ÉCOUTEUR D'UN `once` EST L'EMBALLAGE DE NODE, qui garde l'original sous `listener` : le
      // reporter ici laisse `removeListener(canal, original)` le retrouver, comme Node le fait.
      if (typeof ecouteur.listener === "function") enveloppe.listener = ecouteur.listener;
      parCanal.set(canal, enveloppe);
    }
    return /** @type {Ecouteur} */ (parCanal.get(canal));
  };
  const deja = (/** @type {string} */ canal, /** @type {Ecouteur} */ ecouteur) => enveloppes.get(ecouteur)?.get(canal) ?? ecouteur;

  for (const nom of /** @type {const} */ (["on", "addListener", "prependListener"])) {
    const brut = ipcMain[nom].bind(ipcMain);
    ipcMain[nom] = (canal, ecouteur) => brut(canal, envelopper(canal, ecouteur));
  }
  for (const nom of /** @type {const} */ (["removeListener", "off"])) {
    const brut = ipcMain[nom].bind(ipcMain);
    ipcMain[nom] = (canal, ecouteur) => brut(canal, deja(canal, ecouteur));
  }
}

/**
 * Refuse toute navigation du cadre principal hors des pages de l'application : voir l'en-tête.
 *
 * `shell` EST LA BOÎTE DES LIENS EXTERNES (D12-A), qui a la forme de celui d'Electron. L'adresse arrive dans
 * l'événement ; `ancienneUrl` est le second argument qu'Electron passe encore.
 *
 * @typedef {{ openExternal(adresse: string): unknown }} Ouvreur
 *
 * @param {Pick<import("electron").WebContents, "on">} contenu
 * @param {Regle} regle
 * @param {{ shell: Ouvreur, journal: Journal }} options
 */
function garderLaNavigation(contenu, regle, { shell, journal }) {
  const surNavigation = (/** @type {boolean} */ ouvrir) => (
    /** @type {{ url?: string, isMainFrame?: boolean, preventDefault(): void }} */ evenement, /** @type {string} */ ancienneUrl) => {
    if (evenement.isMainFrame === false) return;
    const url = String(evenement.url ?? ancienneUrl ?? "");
    if (url.startsWith("devtools:") || regle(url)) return;
    evenement.preventDefault();
    const u = lireUrl(url);
    // `Boolean(u)` écarte déjà `null`, que TypeScript ne voit pas : d'où les transtypages.
    const web = Boolean(u) && (/** @type {URL} */ (u).protocol === "http:" || /** @type {URL} */ (u).protocol === "https:");
    if (ouvrir && web) Promise.resolve(shell.openExternal(/** @type {URL} */ (u).href)).catch(() => {});
    journal.warn(`[attic] navigation refusée vers ${destinationDe(u)}`
      + (ouvrir && web ? ", passée aux liens externes (D12-A)" : ""));
  };
  contenu.on("will-navigate", surNavigation(true));
  contenu.on("will-redirect", surNavigation(false));
}

/**
 * Le seul appel de `main.cjs`, AVANT LE PREMIER CANAL ENREGISTRÉ : un canal posé plus tôt échapperait à
 * l'enveloppe. `electron/navigation-et-pont.test.ts` le vérifie dans `main.cjs`.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "on">} options.app
 * @param {Parameters<typeof garderLePont>[0]} options.ipcMain
 * @param {Ouvreur} options.shell
 * @param {boolean} options.dev
 * @param {string} options.dossierDist
 * @param {string} options.adresseDev
 * @param {Journal} [options.journal]
 */
function installerNavigationEtPont({ app, ipcMain, shell, dev, dossierDist, adresseDev, journal = console }) {
  const regle = (/** @type {string} */ url) => estPageDeLApplication(url, { dev, dossierDist, adresseDev });
  garderLePont(ipcMain, regle, journal);
  app.on("web-contents-created", (_e, contenu) => garderLaNavigation(contenu, regle, { shell, journal }));
  return { regle };
}

module.exports = {
  PAGES, SOUS_CADRES, REFUS,
  estPageDeLApplication, expediteurPermis, garderLePont, garderLaNavigation, installerNavigationEtPont,
};

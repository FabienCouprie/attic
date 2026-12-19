// electron/boite-attic.cjs — La boîte du processus principal, aux couleurs d'Attic (D42-A).
//
// DÉCISION DE FABIEN DU 2026-12-13 : « je parle avant tout des box type windows sur fond gris clair
// habituelles ». La page d'Attic morte, une erreur interne et la mort du processus graphique se disaient
// par `dialog.showMessageBox`, la boîte du système. Ils se disent ici dans une petite fenêtre sans cadre,
// aux couleurs du thème, modale sur la fenêtre d'Attic quand il y en a une.
//
// ELLE A SON PROPRE PROCESSUS DE RENDU, comme le journal : la page d'Attic morte ou figée ne l'empêche pas
// de paraître. MESURÉ LE 2026-12-13 sur une fenêtre d'essai de même forme : prête en 92 ms la page
// vivante, 76 ms la page morte, 237 ms juste après une mort du processus graphique.
//
// LA BOÎTE DU SYSTÈME REVIENT quand celle-ci n'a pas paru en deux secondes, quand sa page ne se charge
// pas ou meurt, ou quand sa fenêtre ne peut pas se créer : le message n'est jamais perdu. Non mesuré :
// après la 3ᵉ mort du processus graphique (rendu logiciel), et sur plusieurs écrans.
//
// LE MÊME CONTRAT QUE `dialog.showMessageBox` : `(fenêtre, options)` ou `(options)`, et une promesse de
// `{ response, checkboxChecked }`. Échap et la fermeture valent `cancelId` ; `signal` la ferme comme une
// annulation. `plantages.cjs` la reçoit à la place de `dialog`, sans rien changer à ses appels.
//
// SES TROIS CANAUX ne répondent qu'à une boîte ouverte, et à elle seule ce qui la concerne. Sa page,
// `public/boite.html`, ne reçoit pas le pont de l'application : son préchargement est
// `preload-boite.cjs`.
const path = require("path");
const { ADRESSE_DE_DEVELOPPEMENT, adresseDeFichier } = require("./fenetres.cjs");

const PAGE = "boite.html";
/** La largeur de la boîte, celle de la boîte de la page (`src/ui/boite-attic.css`). */
const LARGEUR = 500;
/** Au-delà, la boîte du système prend sa place. */
const DELAI_MS = 2000;
/** Le fond, pour qu'aucun blanc ne passe avant la peinture : `--bg-surface` des deux thèmes. */
const FONDS = { violet: "#1f1d3e", black: "#123166" };

/** @typedef {import("electron").BrowserWindow} Fenetre */
/** @typedef {import("electron").MessageBoxOptions} Options */
/** @typedef {import("electron").MessageBoxReturnValue} Reponse */

/**
 * Les deux formes d'Electron : `(fenêtre, options)` ou `(options)`.
 *
 * @param {Fenetre | Options | null | undefined} a
 * @param {Options} [b]
 * @returns {{ parent: Fenetre | null, options: Options }}
 */
function lireArguments(a, b) {
  return /** @type {{ parent: Fenetre | null, options: Options }} */ (
    b === undefined ? { parent: null, options: a || {} } : { parent: a || null, options: b || {} });
}

/**
 * Un indice de bouton, borné aux boutons donnés ; `repli` sinon.
 *
 * @param {unknown} valeur
 * @param {number} nombre
 * @param {number} repli
 */
function indice(valeur, nombre, repli) {
  const n = Number(valeur);
  return Number.isInteger(n) && n >= 0 && n < nombre ? n : repli;
}

/**
 * Ce que la page reçoit : des textes, des indices, rien d'autre.
 * @param {Partial<Options>} options
 * @param {{ langue?: string, theme?: string }} etat
 * @returns {import("../types/ponts-des-pages").EtatDeLaBoite}
 */
function etatDeLaBoite(options, etat) {
  const boutons = (Array.isArray(options.buttons) && options.buttons.length ? options.buttons : ["OK"]).map(String);
  return {
    langue: etat.langue === "en" ? "en" : "fr",
    theme: etat.theme === "violet" ? "violet" : "black",
    genre: options.type === "warning" ? "warning" : "error",
    message: String(options.message ?? ""),
    detail: String(options.detail ?? ""),
    boutons,
    defaut: indice(options.defaultId, boutons.length, 0),
    annuler: indice(options.cancelId, boutons.length, 0),
  };
}

/**
 * @param {object} options
 * @param {typeof import("electron").BrowserWindow} options.BrowserWindow
 * @param {import("../types/ipc-du-principal").Recepteur<import("../types/ponts-des-pages").CanauxDeLaBoite>} options.ipcMain
 * @param {Pick<import("electron").Dialog, "showMessageBox">} options.dialog  la boîte du système.
 * @param {{ langue: string, theme: import("../types/ponts-des-pages").ThemeDAttic }} options.etat  relu à
 *   chaque boîte.
 * @param {boolean} options.dev
 * @param {string} [options.adresseDev]
 * @param {string} [options.dist]
 * @param {number} [options.delaiMs]
 * @param {(f: () => void, ms: number) => NodeJS.Timeout} [options.minuter]
 * @param {(minuteur: NodeJS.Timeout) => void} [options.annuler]
 */
function installerBoiteAttic({ BrowserWindow, ipcMain, dialog, etat, dev, adresseDev = ADRESSE_DE_DEVELOPPEMENT,
  dist = path.join(__dirname, "..", "dist", PAGE), delaiMs = DELAI_MS, minuter = setTimeout, annuler = clearTimeout }) {
  /**
   * Les boîtes ouvertes, par leur contenu web.
   *
   * @type {Map<unknown, { options: Options, montrer: (hauteur: number) => void, repondre: (bouton: number) => void }>}
   */
  const ouvertes = new Map();
  const demandeDe = (/** @type {{ sender: unknown }} */ e) => (e && e.sender ? ouvertes.get(e.sender) : undefined);

  ipcMain.handle("boite:etat", (e) => { const d = demandeDe(e); return d ? etatDeLaBoite(d.options, etat) : null; });
  ipcMain.handle("boite:prete", (e, hauteur) => { demandeDe(e)?.montrer(hauteur); });
  ipcMain.handle("boite:repondre", (e, bouton) => { demandeDe(e)?.repondre(bouton); });

  /**
   * Les deux formes de `dialog.showMessageBox`.
   *
   * @overload
   * @param {Fenetre | null | undefined} fenetre
   * @param {Options} options
   * @returns {Promise<Reponse>}
   */
  /**
   * @overload
   * @param {Options} options
   * @returns {Promise<Reponse>}
   */
  /**
   * @param {Fenetre | Options | null | undefined} a
   * @param {Options} [b]
   * @returns {Promise<Reponse>}
   */
  function showMessageBox(a, b) {
    const { parent, options } = lireArguments(a, b);
    const { boutons, annuler: annulation } = etatDeLaBoite(options, etat);
    const parentVivant = () => (parent && !parent.isDestroyed() ? parent : null);

    return new Promise((resoudre) => {
      const parLeSysteme = () => {
        const p = parentVivant();
        Promise.resolve(p ? dialog.showMessageBox(p, options) : dialog.showMessageBox(options))
          .then(resoudre, () => resoudre({ response: annulation, checkboxChecked: false }));
      };
      if (options.signal?.aborted) { resoudre({ response: annulation, checkboxChecked: false }); return; }

      /** @type {Fenetre} */
      let fenetre;
      try {
        const p = parentVivant();
        fenetre = new BrowserWindow({
          parent: p ?? undefined, modal: Boolean(p), show: false, frame: false, title: "Attic",
          resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
          // SANS FENÊTRE D'ATTIC, ELLE RESTE DEVANT ET DANS LA BARRE DES TÂCHES : rien d'autre ne la retrouverait.
          skipTaskbar: Boolean(p), alwaysOnTop: !p,
          useContentSize: true, width: LARGEUR, height: 160,
          backgroundColor: FONDS[etat.theme] ?? FONDS.black,
          webPreferences: {
            preload: path.join(__dirname, "preload-boite.cjs"),
            contextIsolation: true, nodeIntegration: false, sandbox: true,
          },
        });
      } catch {
        parLeSysteme();
        return;
      }
      const contenu = fenetre.webContents;
      let fini = false;
      let montree = false;

      const clore = () => {
        fini = true;
        annuler(minuteur);
        ouvertes.delete(contenu);
        options.signal?.removeEventListener?.("abort", surAbandon);
        if (!fenetre.isDestroyed()) fenetre.destroy();
      };
      const terminer = (/** @type {number} */ reponse) => {
        if (fini) return;
        clore();
        resoudre({ response: reponse, checkboxChecked: false });
      };
      const replier = () => {
        if (fini) return;
        clore();
        parLeSysteme();
      };
      const surAbandon = () => terminer(annulation);

      ouvertes.set(contenu, {
        options,
        montrer(hauteur) {
          if (fini || montree) return;
          montree = true;
          annuler(minuteur);
          const h = Math.max(100, Math.min(640, Math.round(Number(hauteur) || 160)));
          fenetre.setContentSize(LARGEUR, h);
          const p = parentVivant();
          if (p) {
            const cadre = p.getBounds();
            const [l, ht] = fenetre.getSize();
            fenetre.setPosition(Math.round(cadre.x + (cadre.width - l) / 2), Math.round(cadre.y + (cadre.height - ht) / 3));
          } else {
            fenetre.center();
          }
          fenetre.show();
          fenetre.focus();
        },
        repondre(bouton) { terminer(indice(bouton, boutons.length, annulation)); },
      });

      const minuteur = minuter(() => { if (!montree) replier(); }, delaiMs);
      options.signal?.addEventListener?.("abort", surAbandon, { once: true });
      // FERMÉE AUTREMENT QUE PAR UN BOUTON (Alt+F4) : comme Échap.
      fenetre.on("closed", () => terminer(annulation));
      contenu.setWindowOpenHandler(() => ({ action: "deny" }));
      contenu.on("render-process-gone", replier);
      contenu.on("did-fail-load", (_e, _code, _texte, _url, cadrePrincipal) => { if (cadrePrincipal !== false) replier(); });
      Promise.resolve(dev ? fenetre.loadURL(`${adresseDev}/${PAGE}`) : fenetre.loadURL(adresseDeFichier(dist))).catch(replier);
    });
  }

  return { showMessageBox, estUneBoite: (/** @type {unknown} */ contenu) => ouvertes.has(contenu) };
}

module.exports = { PAGE, LARGEUR, DELAI_MS, installerBoiteAttic, etatDeLaBoite };

// electron/fermeture-sauvegarde.cjs — Sauvegarder avant que la fenêtre ne se ferme.
//
// La sauvegarde automatique écrit toutes les 30 secondes ; entre deux battements, jusqu'à
// une demi-minute de travail ne tient qu'en mémoire. Fermer la fenêtre la perdait.
//
// Le renderer ne peut pas écrire un fichier depuis `beforeunload` : l'écriture passe par
// IPC, donc elle est asynchrone, et la page est déjà partie quand la réponse arrive.
// C'est donc le processus principal qui mène la fermeture : il l'interrompt une fois,
// demande la sauvegarde, et ferme quand le renderer a répondu — ou au bout d'un délai,
// car une fenêtre qui refuse de se fermer serait pire que la perte qu'on évite.
const DELAI_MAX_MS = 3000;

/**
 * @typedef {object} OptionsDeFermeture
 * @property {import("electron").BrowserWindow} fenetre  la BrowserWindow ;
 * @property {import("electron").IpcMain} ipcMain  pour recevoir l'accusé du renderer ;
 * @property {number} [delaiMs]  au-delà, on ferme sans attendre ;
 * @property {string} [canal]  nom du couple de messages (un par fenêtre, si plusieurs un jour).
 * @property {typeof setTimeout} [minuteur]
 * @property {typeof clearTimeout} [annulerMinuteur]
 * @property {() => "fenetre" | "seance"} [motif]  rend « fenetre » si elle part seule, « seance » si
 *   la séance finit (D59-A, D60-A) : voir `electron/reprise-des-fenetres.cjs`. La demande l'emporte.
 */

/**
 * Installe la séquence sur une fenêtre.
 *
 * @param {OptionsDeFermeture} [options]  le défaut `{}` n'est qu'une garde : `fenetre` et `ipcMain`
 *   sont requis.
 * @returns un objet d'inspection, surtout utile aux tests.
 */
function installerSauvegardeAvantFermeture({
  fenetre,
  ipcMain,
  delaiMs = DELAI_MAX_MS,
  canal = "fermeture",
  minuteur = setTimeout,
  annulerMinuteur = clearTimeout,
  motif = () => "seance",
} = /** @type {OptionsDeFermeture} */ ({})) {
  const etat = { demandee: false, fermee: false, raison: /** @type {string | null} */ (null) };
  /**
   * La fermeture commencée et pas finie : ses écoutes, et si une question la retient.
   * @type {{ retenue: boolean, nettoyer: () => void } | null}
   */
  let enCours = null;

  // LES ÉCOUTES D'UNE FERMETURE PARTENT AVEC LA FENÊTRE (D65-A, décision de Fabien du 2026-12-14). MESURÉ
  // AVANT dans Electron : une question posée, puis la fenêtre fermée par un second clic ou par la boîte de
  // plantage, ses écoutes restaient ; l'accusé de la fenêtre suivante les atteignait, et
  // `deCetteFenetre` levait « Object has been destroyed » dans le principal, à la sortie d'Attic.
  fenetre.on("closed", () => { if (enCours) enCours.nettoyer(); });
  // UNE PAGE MORTE PENDANT LA QUESTION ABANDONNE LA FERMETURE (D65-A) : elle ne répondra plus, et
  // `etat.demandee` restait levé à vie. MESURÉ AVANT : après « Recharger », la fenêtre refermée partait
  // sans question ni écriture, et la relance la rouvrait. La boîte de plantage reste celle de
  // `electron/plantages.cjs` ; la fermeture suivante repose ses questions. Sans question, la mort ne change
  // rien : le délai court encore et ferme la fenêtre.
  fenetre.webContents.on?.("render-process-gone", () => {
    if (!enCours || !enCours.retenue) return;
    enCours.nettoyer();
    etat.demandee = false;
  });

  const fermerPourDeBon = (/** @type {string} */ raison) => {
    if (etat.fermee) return;
    etat.fermee = true;
    etat.raison = raison;
    // `destroy` et non `close` : `close` repasserait par ce même gestionnaire.
    fenetre.destroy();
  };

  fenetre.on("close", (evenement) => {
    // Deuxième passage (ou fermeture forcée) : laisser filer.
    if (etat.demandee) return;
    etat.demandee = true;
    evenement.preventDefault();

    // UN RENDU MORT NE RÉPONDRA JAMAIS : la fenêtre se fermait au bout du délai, 3,0 s mesurées le
    // 2026-12-12 sur une page blanche. Elle se ferme tout de suite (décision D8-A de Fabien). La page
    // FIGÉE, elle, garde le délai : elle peut encore répondre, et sa sauvegarde vaut l'attente.
    if (typeof fenetre.webContents.isCrashed === "function" && fenetre.webContents.isCrashed()) {
      fermerPourDeBon("rendu-mort");
      return;
    }

    // L'accusé est filtré sur son émetteur : deux fenêtres ouvertes partagent le même
    // canal, et celle qui répond ne doit pas faire fermer l'autre.
    /** @typedef {{ sender?: unknown } | undefined} EvenementIpc */
    const deCetteFenetre = (/** @type {EvenementIpc} */ evenementIpc) =>
      !(evenementIpc && evenementIpc.sender && evenementIpc.sender !== fenetre.webContents);
    const surPrete = (/** @type {EvenementIpc} */ evenementIpc) => {
      if (deCetteFenetre(evenementIpc)) fin("sauvegarde");
    };
    // UNE QUESTION EST POSÉE AVANT DE FERMER (D50-A, décision de Fabien du 2026-12-13) : une prise
    // qu'aucun fichier ne garde, que la fenêtre offre d'enregistrer. Le délai ne court plus, la personne
    // répond ; « rester » rend la fenêtre telle quelle, et la fermeture suivante repassera par ici. Un
    // second clic ferme, `etat.demandee` étant levé ; un rendu qui meurt pendant la question abandonne la
    // fermeture (D65-A, plus haut).
    const surRetenir = (/** @type {EvenementIpc} */ evenementIpc) => {
      if (!deCetteFenetre(evenementIpc)) return;
      annulerMinuteur(attente);
      sequence.retenue = true;
    };
    const surAnnulee = (/** @type {EvenementIpc} */ evenementIpc) => {
      if (!deCetteFenetre(evenementIpc)) return;
      nettoyer();
      etat.demandee = false;
    };
    const attente = minuteur(() => fin("delai"), delaiMs);
    const nettoyer = () => {
      annulerMinuteur(attente);
      ipcMain.removeListener(`${canal}:prete`, surPrete);
      ipcMain.removeListener(`${canal}:retenir`, surRetenir);
      ipcMain.removeListener(`${canal}:annulee`, surAnnulee);
      if (enCours === sequence) enCours = null;
    };
    const sequence = { retenue: false, nettoyer };
    enCours = sequence;
    const fin = (/** @type {string} */ raison) => {
      nettoyer();
      fermerPourDeBon(raison);
    };

    ipcMain.on(`${canal}:prete`, surPrete);
    ipcMain.on(`${canal}:retenir`, surRetenir);
    ipcMain.on(`${canal}:annulee`, surAnnulee);
    fenetre.webContents.send(`${canal}:sauvegarder`,
      /** @satisfies {import("../types/canaux-de-l-application").AnnoncesDeLApplication["fermeture:sauvegarder"]} */ ({ motif: motif() }));
  });

  return etat;
}

module.exports = { installerSauvegardeAvantFermeture, DELAI_MAX_MS };

const { app, BrowserWindow, WebContentsView, ipcMain, dialog, Menu, shell, session, desktopCapturer, protocol, utilityProcess, webContents } =
  /** @type {import("../types/ipc-du-principal").ElectronDuPrincipal} */ (require("electron"));

// UN PROGRAMME NOMMÉ SEUL NE SE PREND PAS DANS LE DOSSIER COURANT (D17-A). Avant tout autre module :
// la détection de Python et de Julia tourne au chargement. Voir `electron/dossier-courant.cjs`.
require("./dossier-courant.cjs").sortirLeDossierCourantDeLaRecherche();

const path = require("path");

// ═══ LES DIALOGUES FONT NAÎTRE LES RACINES, ET EUX SEULS ═══
//
// C'est la seule capacité que le rendu peut faire naître : il demande un dialogue, l'utilisateur
// désigne un endroit, et cet endroit devient autorisé. Un chemin simplement NOMMÉ par le rendu
// n'autorise rien — c'est tout l'objet du bornage décidé le 2026-10-25.
//
// ENVELOPPÉS UNE FOIS PLUTÔT QU'À DIX APPELS : dix sites à ne pas oublier seraient dix occasions
// d'en oublier un, et un seul oubli rouvrirait la porte sans que rien ne le dise.
// ET CE QU'UN DIALOGUE ACCORDE SURVIT À LA FERMETURE, mesuré sur deux chemins du code : le dossier
// de travail choisi est gardé dans `attic-repertoire` côté rendu, et les six écrivains à paramètre
// « Dossier de sortie » gardent le leur DANS LE PROJET. Dans les deux cas, le lancement suivant
// n'ouvre aucun dialogue — une racine qui ne durerait qu'une session casserait l'ouverture d'un
// projet en silence.
// `args` passe tel quel aux deux formes du dialogue, avec ou sans fenêtre : TypeScript ne sait pas
// répartir un tableau entre deux surcharges, d'où les transtypages. Les parenthèses d'un transtypage
// gardent `dialog` pour `this`.
// ET UNE BOÎTE NE PART PAS D'UN DOSSIER RÉSEAU JAMAIS CHOISI ICI (D18-A) : l'ouvrir là le joindrait.
/** @param {[fenetre: import("electron").BrowserWindow | null, options: import("electron").SaveDialogOptions]} demande */
async function showSaveDialogSuivi(...demande) {
  const args = demande.map(sansPartageRefuse);
  const r = await /** @type {(...a: any[]) => Promise<import("electron").SaveDialogReturnValue>} */ (dialog.showSaveDialog)(...args);
  if (!r.canceled && r.filePath) accorderRacineDuFichier(r.filePath);
  return r;
}
/** @param {[fenetre: import("electron").BrowserWindow | null, options: import("electron").OpenDialogOptions]} demande */
async function showOpenDialogSuivi(...demande) {
  const args = demande.map(sansPartageRefuse);
  const r = await /** @type {(...a: any[]) => Promise<import("electron").OpenDialogReturnValue>} */ (dialog.showOpenDialog)(...args);
  // UN DIALOGUE DE DOSSIER REND LE DOSSIER, un dialogue de fichier rend un fichier : la racine
  // n'est pas la même, et la confondre autoriserait le parent du dossier choisi.
  const estDossier = (/** @type {typeof demande} */ (args)[1]?.properties || []).includes("openDirectory");
  if (!r.canceled) {
    for (const p of r.filePaths || []) {
      if (estDossier) accorderRacine(p); else accorderRacineDuFichier(p);
    }
  }
  return r;
}
const fs = require("fs");
const os = require("os");
const { Readable } = require("stream");
const { armerJournal, inscrireCanal } = require("./chemin-sur.cjs");
const { avecProprietaire, proprietaireCourant, arreterALaSortie, arreterAvecLaPage } = require("./travaux.cjs");
const { resumerManifeste } = require("./resume-node-zip.cjs");
const { memoriserLesScripts } = require("./scripts-autorises.cjs");

// ═══ CHAQUE TRAITEMENT S'EXÉCUTE AU NOM DE LA FENÊTRE QUI L'APPELLE ═══
//
// POSÉ ICI POUR LA MÊME RAISON QUE LE RELEVÉ CI-DESSOUS : avant tout `ipcMain.handle`. Un travail
// engendré pendant le traitement appartient ainsi à la fenêtre qui l'a demandé, et « Arrêter » dans
// une fenêtre ne tue plus ce qui tourne dans une autre. Voir `electron/travaux.cjs`.
//
// ET CHACUN EST SUIVI SOUS LE NOM DE SON CANAL (D77-A), pour que le journal nomme ce qui a bloqué Attic.
const releve = require("./releve-des-fonctions.cjs").creerReleve();
{
  const handleSansProprietaire = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, traitement) => handleSansProprietaire(canal, releve.suivre(canal, (event, ...args) =>
    avecProprietaire(event?.sender?.id, () => traitement(event, ...args))));
}

// ═══ LE RELEVÉ DE TOUS LES CANAUX, QUAND IL EST DEMANDÉ ═══
//
// POSÉ ICI, AVANT TOUT `ipcMain.handle`, et il le faut : les gestionnaires s'enregistrent au
// chargement du module, donc un emballage posé plus bas n'en verrait aucun.
//
// POURQUOI IL EXISTE. J'avais donné une liste de gestes censés passer par les canaux de fichier,
// DÉDUITE des modules qui nomment le pont dans leur source. Les gestes faits, le journal est resté
// vide : savoir qu'un module mentionne `api.ecrireFichier` ne dit pas quel geste l'appelle, ni même
// s'il est appelé. Plutôt qu'une quatrième liste devinée, on relève TOUS les canaux et le journal
// dit ce qui s'allume.
if (process.env.ATTIC_JOURNAL_CHEMINS === "1") {
  const handleBrut = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (canal, traitement) => handleBrut(canal, /** @type {typeof traitement} */ (async (...args) => {
    inscrireCanal(canal);
    return traitement(...args);
  }));
}
const {
  declarerRacine, racinesConnues,
  accorderRacine, accorderRacineDuFichier, memoriserLesAccords, declarerRacinesDuProprietaire, racinesStrictes,
} = require("./capacites-chemins.cjs");
const { lecturePermise, sansPartageRefuse } = require("./partages.cjs");
const { installerIpcPartages, admettreLesPartagesConnus } = require("./ipc-partages.cjs");
const { extraireEntrees, dossierNode } = require("./extraire-node-zip.cjs");
const { creerZipsConfirmes } = require("./zips-confirmes.cjs");
const { installerExportNodeZip } = require("./export-node-zip.cjs");
const { installerIpcMaj } = require("./ipc-maj.cjs");
const { installerIpcScripts } = require("./ipc-scripts.cjs");
const { installerIpcFichiers } = require("./ipc-fichiers.cjs");
const { installerIpcEcritureAuFil, verdictDuMorceau } = require("./ipc-ecriture-au-fil.cjs");
const { installerIpcModeles } = require("./ipc-modeles.cjs");
const { installerIpcMoteurs } = require("./ipc-moteurs.cjs");
const { installerMoteursAPart } = require("./moteurs-a-part.cjs");
const { installerIpcPdf } = require("./ipc-pdf.cjs");
const { installerSauvegardeAvantFermeture } = require("./fermeture-sauvegarde.cjs");
const { suivreLaSortie, registreDesReprises } = require("./reprise-des-fenetres.cjs");
const {
  fenetreDe, uneSeuleFois, requeteDeFenetre, adresseDeFichier, adresseDeDeveloppement, ADRESSE_DE_DEVELOPPEMENT,
  registreDesAteliers,
} = require("./fenetres.cjs");
const { resoudreRessource } = require("./chemins-ressources.cjs");
const { dossierRessourcesVoulu } = require("./dossier-ressources.cjs");
const { servirLeDossierDesModeles } = require("./dossier-des-modeles.cjs");
const { SCHEMA: SCHEMA_MEDIA, cheminDepuisUrl, typeMedia, analyserPlage } = require("./plage-media.cjs");
const { SCHEMA: SCHEMA_RESSOURCE, servir: servirRessource } = require("./ressource-locale.cjs");
const { installerPermissions } = require("./permissions.cjs");
const { chargerConfiguration, cheminDe, formulerProbleme, proposition } = require("./configuration.cjs");
const { poserCalculAutomatique, calculAutomatique, armerCarteDirectML, cartesDirectML } = require("./calcul-automatique.cjs");
const { appliquerAffichage } = require("./affichage-linux.cjs");
const { demanderLaCarteRapide } = require("./carte-graphique.cjs");
const { poserHorsLigne } = require("./hors-ligne.cjs");
const { installerTemporaires } = require("./temporaires.cjs");
const { armerRequetesDeLaSession } = require("./requetes-de-la-session.cjs");
const { fermerWebRTC } = require("./webrtc-ferme.cjs");
const { poserProfilDeDeveloppement } = require("./profil-developpement.cjs");
const { poserInstanceUnique } = require("./instance-unique.cjs");
const { installerPlantages } = require("./plantages.cjs");

// ═══ LE PROFIL DU DÉVELOPPEMENT, POSÉ AVANT TOUTE LECTURE DE `userData` ═══
//
// En développement, Electron prend `attic-dev`, voisin du profil de l'application installée, sauf si
// `--user-data-dir` est donné. Partager le profil de l'installée effaçait son stockage, ou laissait le
// développement sans stockage durable quand elle tournait : mesuré le 2026-12-06, voir
// `electron/profil-developpement.cjs`. Un `getPath("userData")` placé avant cette ligne lirait encore
// le profil installé ; `electron/profil-developpement.test.ts` le refuse.
const DEV = process.env.NODE_ENV === "development" || process.argv.includes("--dev");
const { profil: PROFIL_DE_DEVELOPPEMENT, profilElectron: PROFIL_D_ELECTRON } = poserProfilDeDeveloppement({ app, dev: DEV });

// UNE SEULE INSTANCE PAR PROFIL (D13-A). Un second lancement ramène la fenêtre ouverte et s'arrête
// ici, avant le journal et toute écriture dans le profil. Voir `electron/instance-unique.cjs`.
if (!poserInstanceUnique({ app, fenetres: () => [fenetre, ...BrowserWindow.getAllWindows()], creerFenetre })) {
  app.quit();
  // Node enveloppe un module CommonJS dans une fonction : ce `return` y est permis, et arrête le
  // chargement du module. TypeScript, qui lit le fichier comme un script, ne le sait pas.
  // @ts-expect-error -- un `return` au niveau d'un module CommonJS.
  return;
}

// UNE FENÊTRE NE QUITTE PAS LES PAGES DE L'APPLICATION, ET LE PONT NE RÉPOND QU'À ELLES. Posé avant le
// premier canal, ceux du journal compris : un canal enregistré plus tôt échapperait à l'enveloppe.
// Voir `electron/navigation-et-pont.cjs`.
const DOSSIER_DIST = path.join(__dirname, "..", "dist");
// LE NAVIGATEUR DU SYSTÈME NE S'OUVRE SANS QUESTION QUE SUR LES HÔTES QUE CITE ATTIC, et la boîte
// d'Attic demande pour tout autre (D12-A) : la navigation, `window.open` et `doc:ouvrir` passent par
// lui. Voir `electron/liens-externes.cjs`.
const liensExternes = require("./liens-externes.cjs").installerLiensExternes({ shell });
const { regle: estPageDeLApplication } = require("./navigation-et-pont.cjs").installerNavigationEtPont({
  app, ipcMain, shell: liensExternes.commeShell, dev: DEV, dossierDist: DOSSIER_DIST, adresseDev: ADRESSE_DE_DEVELOPPEMENT,
});

// LE JOURNAL ET LES ÉCOUTEURS DE PLANTAGE, posés dès que `userData` est le bon, avant la première
// ligne de console qu'ils doivent recueillir. Voir `electron/plantages.cjs`.
const plantages = installerPlantages({ electron: require("electron"), dev: DEV, releve });
liensExternes.brancherBoite({ boite: plantages.boite, langue: () => plantages.etat.langue, fenetre: () => BrowserWindow.getFocusedWindow() });
require("./instruction-absente.cjs").poserLangueDesMoteurs(() => plantages.etat.langue);

// UNE SORTIE PROPRE EMPORTE L'ARBRE DE CHAQUE TRAVAIL (D19-A) : le sous-processus d'un script Python
// survivait à Attic. Après les plantages, dont la fin de séance s'écrit au premier `will-quit`.
arreterALaSortie(app);
// ET UNE FENÊTRE QUI SE FERME EMPORTE SES MOTEURS, qui calculaient pour personne jusqu'à leur fin.
arreterAvecLaPage(app);

// ═══ LE FICHIER DE CONFIGURATION, LU UNE FOIS, AVANT QUE L'APPLICATION NE SOIT PRÊTE ═══
//
// AVANT `app.whenReady()`, et il le faut : une option de démarrage de Chromium ne se pose qu'avant.
// `userData` répond déjà, `--user-data-dir` compris ; l'épreuve `configuration-dans-electron.spec.ts`
// le vérifie. Un fichier faux ne bloque rien : ses problèmes vont au journal, les défauts s'appliquent.
// L'interface en reçoit une copie par `configuration:lire`, et aucun canal ne l'écrit. Voir
// `electron/configuration.cjs` et `CONFIGURATION.md`.
//
// ET `config.propose.json` EST RÉÉCRIT, quand il change, avec les valeurs en vigueur sur cette
// machine : les chemins y sont ceux que l'installeur a posés (`process.resourcesPath`) et ceux que
// le système impose. Décision de Fabien du 2026-11-19. Un échec d'écriture se dit et ne bloque rien.
const DOSSIER_CONFIGURATION = app.getPath("userData");
const CONFIGURATION = chargerConfiguration({
  chemin: path.join(DOSSIER_CONFIGURATION, "config.json"),
  plateforme: process.platform, env: process.env, home: app.getPath("home"),
  // LES DÉFAUTS SE CALCULENT CONTRE LE PROFIL QU'ELECTRON A CHOISI, et non contre celui du
  // développement : le seul qui en dépende, `dossierModeles`, garde ainsi en développement les modèles
  // du profil installé (30,11 Go chez Fabien le 2026-12-06), au lieu d'en retélécharger une part.
  userData: PROFIL_D_ELECTRON, ressources: process.resourcesPath, temporaire: os.tmpdir(),
  // LA MÉMOIRE DE LA MACHINE, pour le défaut du budget (pièce C2) : `constrainedMemory` dit sous Linux
  // la limite d'un groupe de contrôle, et rend 0 sans contrainte.
  memoire: { totale: os.totalmem(), contrainte: typeof process.constrainedMemory === "function" ? process.constrainedMemory() : 0 },
  lire: (c) => fs.readFileSync(c, "utf8"), statut: (c) => fs.statSync(c),
});
for (const p of CONFIGURATION.problemes) console.warn(`[attic] configuration (${CONFIGURATION.chemin}) : ${formulerProbleme(p)}`);
if (PROFIL_DE_DEVELOPPEMENT) console.log(`[attic] profil de développement : ${PROFIL_DE_DEVELOPPEMENT} ; modèles sous ${CONFIGURATION.valeurs.dossierModeles}`);
// LE SENS D'« AUTOMATIQUE » DANS LE RÉGLAGE « CALCUL » DES NŒUDS (pièce C5), posé avant tout moteur.
// Changé, il se dit ; sous Linux, « carte » est sans effet pour DirectML, et cela se dit aussi.
poserCalculAutomatique(CONFIGURATION.valeurs.calcul, CONFIGURATION.systeme);
// SOUS LINUX, X11 OU WAYLAND (pièce C6), avant que l'application soit prête. NON VÉRIFIÉ, faute
// d'une construction Linux : voir `electron/affichage-linux.cjs`.
for (const option of appliquerAffichage(app.commandLine, CONFIGURATION.valeurs.affichage, CONFIGURATION.systeme)) {
  console.log(`[attic] affichage : ${option} posé par config.json`);
}
// LA CARTE GRAPHIQUE RAPIDE, quand la machine en a deux : voir `electron/carte-graphique.cjs`.
demanderLaCarteRapide(app.commandLine);
// LE MODE HORS LIGNE STRICT (pièce C7), posé avant tout module qui sort : les téléchargements et
// Ollama le consultent à chaque appel ; la session est coupée quand l'application est prête.
poserHorsLigne(CONFIGURATION.valeurs.horsLigne);
if (CONFIGURATION.valeurs.horsLigne) console.log("[attic] hors ligne strict : rien ne sortira de la machine, et chaque sortie coupée sera nommée");
// LES FICHIERS TEMPORAIRES (D80-C), avant le premier moteur : où ils se posent, et ce que deviennent ceux
// qu'une séance morte a laissés. Voir `electron/temporaires.cjs`.
void installerTemporaires({ app, valeurs: CONFIGURATION.valeurs });
if (CONFIGURATION.valeurs.calcul !== "auto") {
  const c = calculAutomatique();
  console.log(`[attic] calcul : « Automatique » vaut « ${c.pont || "le choix du moteur"} » pour les moteurs du pont et « ${c.directML} » pour DirectML`
    + (c.preference === "carte" && c.systeme !== "windows" ? " (DirectML n'existe pas sous Linux : « carte » y est sans effet)" : ""));
}
/**
 * Écrit `config.propose.json`, s'il change. `enUsage` porte ce que l'application n'apprend qu'en
 * cherchant, après la lecture : l'interprète Python ou Julia réellement trouvé (pièce C4). Seul un
 * chemin absolu y entre, pour que le fichier se relise sans un problème ; « py -3 » n'en est pas un.
 */
function ecrireLaProposition(enUsage = {}) {
  try {
    const systeme = process.platform === "win32" ? "windows" : "linux";
    const absolus = Object.fromEntries(Object.entries(enUsage)
      .filter(([, v]) => typeof v === "string" && cheminDe(v, systeme, app.getPath("home"))));
    const valeurs = { ...CONFIGURATION.valeurs, ...absolus };
    const propose = `${JSON.stringify(proposition({ valeurs, plateforme: process.platform }), null, 2)}\n`;
    const cheminPropose = path.join(DOSSIER_CONFIGURATION, "config.propose.json");
    if (!fs.existsSync(cheminPropose) || fs.readFileSync(cheminPropose, "utf8") !== propose) {
      fs.mkdirSync(DOSSIER_CONFIGURATION, { recursive: true });
      fs.writeFileSync(cheminPropose, propose);
    }
  } catch (e) {
    console.warn(`[attic] configuration : config.propose.json n'a pas pu être écrit (${e?.code ?? e})`);
  }
}
ipcMain.handle("configuration:lire", () => CONFIGURATION);

// Racine des nœuds installés. Fonction et non constante : `app.getPath` ne
// répond qu'une fois Electron prêt.
const RACINE_NODES = () => path.join(app.getPath("home"), ".attic", "nodes");

// Sauvegarde des données utilisateur autour d'une mise à jour, même raison.
const CHEMIN_SAUVEGARDE_MAJ = () => path.join(app.getPath("userData"), "attic-backup.json");

// Contexte de résolution des chemins de ressources. Sept copies de ce même
// calcul vivaient dans ce fichier, dont une seule avec le repli `public/` du
// développement : un chemin relatif se résolvait par un gestionnaire et pas par
// un autre, en développement seulement. Voir chemins-ressources.cjs.
/**
 * Où vont les ressources téléchargées à la demande.
 *
 * `resources/` est dans « Program Files » : une application installée n'y écrit pas sans droits
 * d'administrateur. Ce dossier-ci est le seul inscriptible sans rien demander, et il reproduit la
 * même disposition — `oonx/x.onnx` ici répond au même chemin relatif que `oonx/x.onnx` là-bas —
 * si bien qu'aucun nœud n'a à savoir d'où vient son modèle. Le résolveur y regarde EN PREMIER,
 * de sorte qu'un modèle téléchargé répare un modèle livré abîmé.
 *
 * SOUS LINUX, CE N'EST PLUS `userData` (`~/.config/attic`) mais `~/.local/share/attic` : voir
 * `electron/dossier-ressources.cjs`. Le premier appel, au démarrage, y renomme l'ancien dossier ;
 * le résultat est retenu, si bien qu'un renommage refusé laisse servir l'ancien jusqu'au bout.
 *
 * LA CLÉ `dossierModeles` DE `config.json` LE CHOISIT (pièce C3) ; son défaut est ce même calcul. Ce qui
 * est resté dans un dossier d'avant se dit au journal et en tête du panneau des modèles, et le bouton
 * « Déplacer » l'amène : voir `electron/dossier-des-modeles.cjs`.
 *
 * @type {ReturnType<typeof servirLeDossierDesModeles> | null}
 */
let dossierDesModelesRetenu = null;
const dossierDesModeles = () => {
  if (dossierDesModelesRetenu) return dossierDesModelesRetenu;
  const defaut = dossierRessourcesVoulu({
    plateforme: process.platform, userData: PROFIL_D_ELECTRON, home: app.getPath("home"), env: process.env,
  });
  dossierDesModelesRetenu = servirLeDossierDesModeles({
    profil: path.join(app.getPath("userData"), "ressources"),
    voulu: CONFIGURATION.valeurs.dossierModeles ?? defaut,
    defaut,
    memoire: path.join(app.getPath("userData"), "dossier-des-modeles.json"),
    lireManifeste: () => lireManifesteModeles(),
    // EN DÉVELOPPEMENT, LE DÉFAUT EST LE DOSSIER DE L'APPLICATION INSTALLÉE : proposer de le vider la
    // laisserait sans ses modèles.
    jamais: PROFIL_DE_DEVELOPPEMENT ? [defaut] : [],
    // La page écrit et lit sous le dossier servi, comme au lancement.
    surChangement: () => declarerRacine(dossierRessourcesUtilisateur()),
  });
  return dossierDesModelesRetenu;
};
const dossierRessourcesUtilisateur = () => dossierDesModeles().dossier();

const contexteRessources = () => ({
  empaquete: app.isPackaged,
  racineRessources: process.resourcesPath,
  racineProjet: path.resolve(__dirname, ".."),
  dossierUtilisateur: dossierRessourcesUtilisateur(),
});

console.log(`[attic] main.cjs loaded from ${__dirname} — DEV=${DEV}`);

// ─── Auto-updater (electron-updater) ───
// En mode dev, autoUpdater ne fonctionne pas (pas d'app packagée).
// On l'importe conditionnellement pour éviter les erreurs.
let autoUpdater = null;
// HORS LIGNE STRICT (pièce C7), la mise à jour n'est pas installée : sa recherche sort de la machine
// par le processus principal, et `maj:verifier` répond alors « indisponible ».
if (!DEV && !CONFIGURATION.valeurs.horsLigne) {
  try {
    autoUpdater = require("electron-updater").autoUpdater;
  } catch {}
}

// Supprimer le warning de sécurité Electron en mode dev. `unsafe-eval` ne vit plus que dans la page
// du cadre isolé ; l'avertissement resterait levé par `unsafe-inline`, que les vues emploient.
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = "true";

// Content-Security-Policy : une par destination. Le document n'a plus `unsafe-eval` ; seule la page
// du cadre isolé des nœuds installés le garde. Voir `electron/politique-securite.cjs`.
const { politiquePour } = require("./politique-securite.cjs");

// LE SCHÉMA QUI SERT UN FILM DU DISQUE, déclaré AVANT que l'application soit prête : un schéma
// enregistré après ne reçoit pas les privilèges, et un élément vidéo refuse alors de s'y déplacer.
// `stream` est ce qui autorise les réponses partielles, donc le déplacement dans un film ; `secure`
// et `standard` le font traiter comme une origine ordinaire, sans quoi la CSP le rejette.
protocol.registerSchemesAsPrivileged([{
  scheme: SCHEMA_MEDIA,
  privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, bypassCSP: false },
}, {
  // LE SCHÉMA QUI SERT UNE RESSOURCE LIVRÉE À UN WORKER, déclaré ici pour la même raison que le
  // précédent. Un Web Worker n'a pas de preload, donc pas d'`api.lireBinaire` ; et dans
  // l'application empaquetée la page vient de `file://`, où un `fetch` est refusé. Les modèles
  // Magenta, que la bibliothèque ne sait charger que par URL, passent par là.
  // `corsEnabled` EST INDISPENSABLE, et c'est ce qui manquait au premier essai : la page vient de
  // `file://` et le schéma est une AUTRE origine, de sorte qu'un `fetch` y est une requête croisée.
  // Sans cela Chromium refuse avant même d'appeler le gestionnaire — « Cross origin requests are
  // only supported for protocol schemes… » — et la CSP n'y est pour rien, elle autorisait déjà.
  scheme: SCHEMA_RESSOURCE,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: false },
}]);

// LA PREMIÈRE FENÊTRE, pour les outils de développement ouverts au lancement. Rien d'autre ne la
// lit : un dialogue se rattache à la fenêtre qui le demande, voir `electron/fenetres.cjs`.
/** @type {import("electron").BrowserWindow | null} */
let fenetre = null;

// LES FENÊTRES D'ATELIER, et elles seules : `getAllWindows()` rend aussi le journal et les boîtes de
// panne. La mise à jour y prend celle qui sauvegarde avant l'installation. Voir `electron/fenetres.cjs`.
// UNE FENÊTRE QUI PART SEULE N'EST PAS UNE SÉANCE QUI FINIT, et la relance rouvre chaque fenêtre
// (D59-A, D60-A) : voir `electron/reprise-des-fenetres.cjs`.
const ateliers = registreDesAteliers(), sortie = suivreLaSortie({ app, ipcMain, ateliers }), reprises = registreDesReprises();

// En dev, forcer un rechargement sans cache du renderer pour éviter qu'un ancien build Vite ne
// soit réutilisé par la session Electron (HTTP cache, V8 code cache, CacheStorage, localStorage,
// etc. entre deux redémarrages). UNE FOIS PAR PROCESSUS : fait à chaque fenêtre, il vidait le
// stockage de celle qui était déjà ouverte. Voir `electron/fenetres.cjs`.
const viderLesCachesDeDeveloppement = uneSeuleFois(async (/** @type {import("electron").Session} */ sess) => {
  await sess.clearCache();
  await sess.clearCodeCaches({ urls: [] });
  await sess.clearStorageData();
  console.log("[attic] dev cache cleared (HTTP + V8 + storage)");
});

/**
 * `nouvelle` : ouverte par « Nouvelle fenêtre », elle naît sur un canevas vide, sans fichier ; `reprise` : rouverte (D60-A).
 *
 * @param {{ nouvelle?: boolean, reprise?: string | null }} [options]
 */
async function creerFenetre({ nouvelle = false, reprise = null } = {}) {
  // UNE VARIABLE LOCALE, ET NON LA VARIABLE DE MODULE : celle-ci serait réaffectée par une seconde
  // ouverture pendant l'attente du vidage, et cette fenêtre-ci chargerait alors la page de l'autre.
  const f = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    icon: path.join(__dirname, DEV ? "../public/icon.png" : "../dist/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      // ÉCRITS, BIEN QU'ILS SOIENT LES DÉFAUTS D'ELECTRON 43, pour ne plus dépendre d'un défaut :
      // le rendu en bac à sable, et un lien ou un fichier déposé hors du canevas qui ne fait pas
      // naviguer la fenêtre. Mesurés tous deux le 2026-12-12 ; voir `electron/navigation-et-pont.cjs`.
      sandbox: true,
      navigateOnDragDrop: false,
      devTools: true,
      // UN CALCUL NE RALENTIT PAS QUAND LA FENÊTRE EST CACHÉE (D17-A). Il suffit qu'une autre fenêtre
      // la recouvre pour que la page passe cachée ; Chromium y bride alors les pauses enchaînées du
      // moteur (`core/respirer.ts`) à une par seconde environ. Un glissando de Risset de 60 s calculait
      // en 88 s au lieu de 4,3 s. Sans bridage, la page cachée au repos a pris le même processeur
      // (1,1 % d'un cœur). Mesuré le 2026-12-12 ; aucun module ne lit la visibilité de la page.
      backgroundThrottling: false,
    },
  });
  if (!fenetre || fenetre.isDestroyed()) fenetre = f;
  ateliers.inscrire(f);

  // Les liens externes (favoris « Banque de son », `<a target="_blank">`) doivent
  // s'ouvrir dans le NAVIGATEUR du système, pas dans une fenêtre Electron : sinon
  // les téléchargements atterrissent dans une fenêtre sans gestionnaire de
  // téléchargement au lieu du dossier Téléchargements de Windows. En dev, l'app
  // tourne déjà dans un vrai navigateur, d'où le « ça marche en dev seulement ».
  //
  // Mitigation GHSA-f3pv-wv63-48x8 (CVE-2026-34765) : ce handler ne crée jamais
  // de fenêtre enfant et n'accorde jamais de webPreferences élevées. Tous les
  // window.open() sont refusés ({ action: "deny" }). De plus nodeIntegration est
  // désactivé et contextIsolation est activé. L'application n'est donc pas
  // affectée par l'alerte même si la version d'Electron est vulnérable.
  // L'ADRESSE PASSE PAR LES LIENS EXTERNES (D12-A) : sans question pour un hôte que cite Attic, par la
  // boîte d'Attic pour tout autre. Voir `liens-externes.cjs`.
  f.webContents.setWindowOpenHandler(({ url }) => {
    void liensExternes.ouvrir(url, f);
    return { action: "deny" };
  });

  // Sauvegarder le projet avant de fermer : la sauvegarde automatique écrit toutes les
  // 30 secondes, et ce qui a été fait depuis le dernier battement ne tient qu'en mémoire.
  // La séquence vit dans `fermeture-sauvegarde.cjs`, avec ses tests.
  installerSauvegardeAvantFermeture({ fenetre: f, ipcMain, motif: () => sortie.motif(f) });

  if (DEV) {
    await viderLesCachesDeDeveloppement(f.webContents.session);
    f.loadURL(adresseDeDeveloppement(ADRESSE_DE_DEVELOPPEMENT, nouvelle, reprise));
  } else {
    const cheminDist = path.join(__dirname, "..", "dist", "index.html");
    if (!fs.existsSync(cheminDist)) {
      f.loadURL("data:text/html;charset=utf-8,<h2>Build introuvable</h2><p>Lancez <code>npm run build</code> d'abord.</p>");
      return;
    }
    f.loadURL(adresseDeFichier(cheminDist, requeteDeFenetre(nouvelle, reprise)));
  }
}

// --- IPC : sources desktopCapturer pour capture système audio ---
ipcMain.handle("capture:systeme-audio", async () => {
  try {
    const sources = await desktopCapturer.getSources({ types: ["screen", "window"] });
    if (!sources) return [];
    return sources.map((s) => ({ id: s.id, name: s.name }));
  } catch (e) {
    console.error("[attic] capture:systeme-audio erreur:", e);
    return [];
  }
});

// --- IPC : la source de capture de la fenêtre qui demande (démonstration filmée) ---
ipcMain.handle("capture:ma-fenetre", (event) => {
  const fenetre = BrowserWindow.fromWebContents(event.sender);
  return fenetre ? fenetre.getMediaSourceId() : null;
});

// ─── Les fichiers et les dossiers ───
// Leurs vingt et un canaux vivent dans `ipc-fichiers.cjs` depuis le 2026-11-08, et s'enregistrent
// ici, à la place du premier de leurs trois blocs. L'appel rend le calcul du dossier de travail par
// défaut, que le démarrage déclare racine. `dialog` sert au message d'un exemple livré désigné au
// dialogue d'enregistrement, qui ne s'écrase pas (`exemples-proteges.cjs`).
// LE REGISTRE DES ÉCRITURES EN COURS (D70-A) vient des plantages, qui ont fait le constat de la séance
// d'avant : voir `ecritures-interrompues.cjs`.
const { dossierDeTravailParDefaut } = installerIpcFichiers({
  ipcMain, app, BrowserWindow, dialog, shell, showSaveDialogSuivi, showOpenDialogSuivi, contexteRessources,
  registreEcritures: plantages.registreEcritures,
});
// UN DOSSIER RÉSEAU NE S'OUVRE QUE S'IL A ÉTÉ CHOISI ICI (sécurité, D18-A) : voir `partages.cjs`.
installerIpcPartages({ ipcMain, ateliers, proprietaireCourant });
// Écrire un fichier par morceaux, avec les refus de `fichier:ecrire` : voir `ipc-ecriture-au-fil.cjs`.
installerIpcEcritureAuFil({ ipcMain });
// D72-A, D73-A : un lot en un fichier écrit sous un nom de travail, s'inscrit, et se dit s'il est coupé.
// Mêmes refus que les écritures au fil : voir `lots-en-cours.cjs`.
plantages.installerIpcLots({ ipcMain, verdictDuMorceau, BrowserWindow });
// UN PROJET NE S'OUVRE PAS DANS DEUX FENÊTRES (D20-B) : voir `fichiers-ouverts.cjs`.
require("./fichiers-ouverts.cjs").installerFichiersOuverts({ ipcMain, BrowserWindow });

// ─── Les téléchargements et les modèles ───
// Leurs six canaux vivent dans `ipc-modeles.cjs` depuis le 2026-11-08, et s'enregistrent ici, à
// la place de leur bloc. L'appel rend ce dont deux moteurs ont besoin pour prendre eux-mêmes leur
// paquet à la première utilisation : le manifeste, les sondes, le téléchargement, et de quoi savoir
// s'il en tourne déjà un.
const {
  lireManifesteModeles, sondesModeles, telechargerModeles, telechargementEnCours,
} = installerIpcModeles({ ipcMain, contexteRessources, dossierRessourcesUtilisateur, dossierDesModeles });

// ─── Les moteurs ───
// Leurs vingt-quatre canaux, Ollama compris, vivent dans `ipc-moteurs.cjs` depuis le 2026-11-08. Ils
// s'enregistrent ici, juste après les modèles : trois d'entre eux prennent eux-mêmes leur paquet par
// ce que l'appel du dessus rend, et ne peuvent le recevoir qu'une fois qu'il a été rendu.
// LES SIX MOTEURS ONNX CALCULENT CHACUN DANS SON PROCESSUS, et non ici, où chaque pas tenait la fenêtre
// jusqu'à sa fin : voir `moteurs-a-part.cjs`.
installerIpcMoteurs({
  ipcMain, contexteRessources,
  lireManifesteModeles, sondesModeles, telechargerModeles, telechargementEnCours,
  calculs: installerMoteursAPart({ app, lancer: utilityProcess.fork, journal: plantages.journal, etat: plantages.etat }),
  ollama: CONFIGURATION.valeurs.ollama,
  enAnglais: () => !app.getLocale().toLowerCase().startsWith("fr"),
});

ipcMain.handle("app:quitter", () => app.quit());

// Ouvre la documentation en ligne dans le navigateur par défaut.
const URL_DOC = "https://github.com/FabienCouprie/attic/wiki";
ipcMain.handle("doc:ouvrir", async () => {
  try {
    if (!(await liensExternes.ouvrir(URL_DOC))) return { ok: false, erreur: "non ouvert" };
    return { ok: true, url: URL_DOC };
  } catch (err) {
    console.error("[attic] doc:ouvrir erreur :", err);
    return { ok: false, erreur: String(err) };
  }
});

ipcMain.handle("nouvelle-fenetre", async (_evenement, options) => {
  creerFenetre({ nouvelle: true, reprise: reprises.prendre(options) });
});

// --- IPC : Exporter un node en .zip ---
// LE CHEMIN DE SORTIE PASSE PAR LES CONTRÔLES DE `fichier:ecrire`, et les assets se prennent par
// l'identifiant du nœud, non plus par un dossier que le rendu nomme (D11-A) : voir
// `electron/export-node-zip.cjs`.
installerExportNodeZip({ ipcMain, racineNodes: RACINE_NODES });

// --- IPC : Importer un node depuis un .zip, en deux temps ---
// `node:importer-zip` lit l'archive, la fait confirmer et rend son contenu SANS RIEN ÉCRIRE ; la
// fenêtre demande au registre, puis `node:deplier-zip` déplie l'archive confirmée dans
// ~/.attic/nodes/{id}/. Voir `electron/zips-confirmes.cjs` pour la raison.
const zipsConfirmes = creerZipsConfirmes();

/**
 * Lit un fichier texte de l'archive, ou `null` s'il n'y est pas.
 *
 * @type {(zip: { getEntry(nom: string): { getData(): Buffer } | null }, nom: string) => string | null}
 */
const texteDuZip = (zip, nom) => { const e = zip.getEntry(nom); return e ? e.getData().toString("utf-8") : null; };

ipcMain.handle("node:importer-zip", async (event, zipPath) => {
  if (!lecturePermise(zipPath)) return { ok: false, erreur: `dossier réseau jamais choisi ici : ${zipPath}` };
  try {
    const AdmZip = require("adm-zip");
    const zip = new AdmZip(zipPath);
    const manifestEntry = zip.getEntry("manifest.json");
    if (!manifestEntry) return { ok: false, erreur: "manifest.json introuvable dans le zip." };
    const manifest = JSON.parse(manifestEntry.getData().toString("utf-8"));
    if (!manifest.id || !manifest.nom) return { ok: false, erreur: "manifest.json invalide (id/nom manquant)." };
    // L'IDENTIFIANT EST VALIDÉ AVANT LA BOÎTE : il sert plus loin à construire un chemin, et un
    // identifiant qui ne pourra pas se déplier ne doit pas être confirmé pour rien.
    if (!dossierNode(RACINE_NODES(), manifest.id)) {
      return { ok: false, erreur: `manifest.json invalide : identifiant « ${manifest.id} » refusé.` };
    }

    // ON MONTRE CE QUI VA S'INSTALLER, AVANT D'EXTRAIRE UNE SEULE ENTRÉE. Le réglage « Exécution »
    // du Gestionnaire disait l'intention ; rien ne nommait le composant qu'on autorisait. La
    // question est posée ici, du côté privilégié, pour qu'aucun code du rendu ne puisse y répondre
    // à la place de la personne. Voir `electron/resume-node-zip.cjs`.
    const codeEntry = zip.getEntry("executer.js");
    const resume = resumerManifeste(manifest, codeEntry ? codeEntry.getData().toString("utf-8") : "",
      !app.getLocale().toLowerCase().startsWith("fr"));
    const fenetre = BrowserWindow.fromWebContents(event.sender);
    /** @type {import("electron").MessageBoxOptions} */
    const options = {
      type: "warning", title: resume.titre, message: resume.message, detail: resume.detail,
      buttons: resume.boutons, defaultId: 1, cancelId: 1, noLink: true,
    };
    const { response } = fenetre ? await dialog.showMessageBox(fenetre, options) : await dialog.showMessageBox(options);
    if (response !== 0) return { ok: false, annule: true, erreur: "Installation annulée." };

    // RIEN N'EST DÉPLIÉ ICI : le registre n'a pas encore parlé. Le contenu se lit dans l'archive en
    // mémoire, celle-là même que la boîte a résumée, et elle est gardée pour `node:deplier-zip`.
    const notice = texteDuZip(zip, "notice.json");
    const dependances = texteDuZip(zip, "dependencies.json");
    return {
      ok: true,
      manifest,
      empreinte: resume.empreinte,
      executerCode: texteDuZip(zip, "executer.js") || "",
      notice: notice ? JSON.parse(notice) : null,
      dependencies: dependances ? JSON.parse(dependances).dependencies : [],
      jeton: zipsConfirmes.retenir(zip, manifest.id),
    };
  } catch (err) {
    console.error(`[attic] node:importer-zip ECHEC: ${err?.message || err}`);
    return { ok: false, erreur: String(err?.message || err) };
  }
});

// --- IPC : Déplier l'archive qu'un `node:importer-zip` a fait confirmer ---
// La fenêtre ne l'appelle qu'une fois le node accepté par le registre. Un jeton inconnu, ou déjà
// servi, ne déplie rien : sans lui, le rendu pourrait faire écrire une archive que personne n'a vue.
ipcMain.handle("node:deplier-zip", async (_event, jeton) => {
  try {
    const confirme = zipsConfirmes.reprendre(jeton);
    if (!confirme) return { ok: false, erreur: "Aucune archive confirmée ne correspond à cette demande." };
    const { zip, id } = confirme;

    // Répertoire d'installation. `manifest.id` vient du .zip, donc de
    // l'extérieur, et sert à construire un chemin : il est validé avant, sans
    // quoi « ../../x » sortirait de l'arborescence des nœuds — et la protection
    // Zip Slip plus bas, qui se mesure par rapport à CE dossier, validerait
    // alors tout ce qu'on y écrit.
    const nodesDir = dossierNode(RACINE_NODES(), id);
    if (!nodesDir) return { ok: false, erreur: `manifest.json invalide : identifiant « ${id} » refusé.` };
    if (!fs.existsSync(nodesDir)) fs.mkdirSync(nodesDir, { recursive: true });

    // Extraire tous les fichiers. La boucle vit dans extraire-node-zip.cjs :
    // elle référençait une variable inexistante (`resolvedTargetPath`), ce que
    // le try/catch de ce gestionnaire masquait en un simple { ok: false } —
    // l'import de nœud n'a donc jamais fonctionné dans l'application packagée.
    // La sortir de main.cjs la rend testable, elle et sa protection Zip Slip.
    const { ignorees } = extraireEntrees(zip.getEntries(), nodesDir);
    for (const nom of ignorees) {
      console.warn(`[attic] node:deplier-zip entrée ignorée (zip slip): ${nom}`);
    }

    // Chemin des assets
    const assetsPath = path.join(nodesDir, "assets");
    const hasAssets = fs.existsSync(assetsPath) && fs.readdirSync(assetsPath).length > 0;
    return { ok: true, assetsDir: hasAssets ? assetsPath : null };
  } catch (err) {
    console.error(`[attic] node:deplier-zip ECHEC: ${err?.message || err}`);
    return { ok: false, erreur: String(err?.message || err) };
  }
});

// --- IPC : Oublier l'archive confirmée d'un node que le registre a refusé ---
// Sans cet appel, elle restait en mémoire, le fichier entier, jusqu'à ce que quatre imports
// suivants la chassent. Rend `ok: false` pour un jeton inconnu ou déjà servi, sans autre effet.
ipcMain.handle("node:oublier-zip", async (_event, jeton) => ({ ok: zipsConfirmes.oublier(jeton) }));

// --- IPC : Obtenir le chemin des assets d'un node installé ---
ipcMain.handle("node:chemin-assets", async (_event, nodeId) => {
  // En lecture seule, donc le moins exposé des trois — mais il passe par le
  // même validateur pour que les trois usages de `nodeId` ne divergent pas.
  const nodeDir = dossierNode(RACINE_NODES(), nodeId);
  if (!nodeDir) return null;
  const assetsPath = path.join(nodeDir, "assets");
  return fs.existsSync(assetsPath) ? assetsPath : null;
});

// --- IPC : Supprimer un node installé (assets) ---
ipcMain.handle("node:supprimer", async (_event, nodeId) => {
  try {
    // Le plus destructeur des trois usages de `nodeId` : `rmSync` en récursif.
    // Un identifiant refusé ne supprime RIEN, plutôt que de supprimer ailleurs.
    const nodeDir = dossierNode(RACINE_NODES(), nodeId);
    if (!nodeDir) { console.warn(`[attic] node:supprimer identifiant refusé: ${nodeId}`); return false; }
    if (fs.existsSync(nodeDir)) fs.rmSync(nodeDir, { recursive: true });
    return true;
  } catch { return false; }
});

// --- IPC : Sauvegarde du fichier (dialogue) ---
ipcMain.handle("node:sauvegarder-zip", async (event, { defaultPath }) => {
  const resultat = await showSaveDialogSuivi(fenetreDe(BrowserWindow, event), {
    defaultPath: defaultPath || "node.zip",
    filters: [{ name: "ZIP", extensions: ["zip"] }],
  });
  if (resultat.canceled || !resultat.filePath) return null;
  return resultat.filePath;
});

// --- IPC : Sélectionner un fichier zip pour import ---
ipcMain.handle("node:selectionner-zip", async (event) => {
  const resultat = await showOpenDialogSuivi(fenetreDe(BrowserWindow, event), {
    title: "Sélectionner un node .zip",
    filters: [{ name: "ZIP", extensions: ["zip"] }],
    properties: ["openFile"],
  });
  if (resultat.canceled || resultat.filePaths.length === 0) return null;
  return resultat.filePaths[0];
});

// ─── Python, Julia et les scripts écrits dans l'éditeur ───
// Ils vivent dans `ipc-scripts.cjs` depuis le 2026-11-08, avec la détection des deux interprètes.
// L'appel reste ici, à la place des canaux qu'il remplace, pour qu'ils s'enregistrent dans le même
// ordre qu'avant.
const interpretesEnUsage = installerIpcScripts({
  ipcMain, app, BrowserWindow, dialog, showOpenDialogSuivi,
  interpretes: { python: CONFIGURATION.valeurs.python, julia: CONFIGURATION.valeurs.julia },
});
// LE FICHIER PROPOSÉ S'ÉCRIT ICI, une fois les interprètes cherchés : il montre ceux qu'on a trouvés.
ecrireLaProposition(interpretesEnUsage());

// ─── Auto-updater : configuration + IPC ───
// Les mises à jour vivent dans `ipc-maj.cjs` depuis le 2026-11-07. L'appel reste ici, à la place
// du code qu'il remplace, pour que les canaux s'enregistrent dans le même ordre qu'avant.
installerIpcMaj({ app, ipcMain, BrowserWindow, autoUpdater, CHEMIN_SAUVEGARDE_MAJ, fenetresAtelier: ateliers.ouverts });
// LE STOCKAGE DE LA PAGE A SA COPIE DANS UN FICHIER À PART (D79-A) : voir `copie-du-stockage.cjs`.
require("./copie-du-stockage.cjs").installerCopieDuStockage({ ipcMain, app, plantages });

// L'impression d'un SVG en PDF, pour « SVG vers PDF » : une vue détachée, sans script ni réseau.
installerIpcPdf({ ipcMain, WebContentsView, session });

// Mémoire occupée par l'application entière : navigateur, onglets, GPU, utilitaires.
// `getAppMetrics` lit des compteurs déjà tenus par le système — pas de processus lancé, pas
// d'attente : la politique non bloquante du processus principal est respectée.
ipcMain.handle("memoire:mesurer", async () => {
  return app.getAppMetrics().map((m) => ({ type: m.type, memory: { workingSetSize: m.memory?.workingSetSize ?? 0 } }));
});

// LES CARTES QUE DIRECTML PEUT PRENDRE, PAR LEUR NOM, pour le réglage « Calcul » des nœuds qui
// l'emploient. La liste attend celle de Chromium ; sous Linux, elle est vide. Voir
// `electron/calcul-automatique.cjs`.
ipcMain.handle("directml:cartes", () => cartesDirectML());

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);

  // LA CARTE DE DIRECTML est celle que le système désigne comme la plus performante, et non
  // l'adaptateur 0, qui est souvent le circuit intégré. Les moteurs ONNX attendent ce choix avant
  // d'ouvrir une session, et le journal le dit. Voir `electron/calcul-automatique.cjs`.
  if (process.platform === "win32") {
    armerCarteDirectML(() => app.getGPUInfo("basic")).then(({ deviceId, nom, erreur }) => console.log(`[attic] DirectML : carte ${deviceId}`
      + (erreur ? ` (adaptateur 0 par défaut, la liste des cartes n'a pas répondu : ${erreur})` : nom ? ` (${nom}), désignée haute performance par le système` : " (aucune carte désignée haute performance)")));
  }

  // LE RELEVÉ DES DESTINATIONS, s'il est demandé par `ATTIC_JOURNAL_CHEMINS=1`. Il sert à DÉRIVER
  // les racines autorisées du pont au lieu de les deviner : quinze fichiers écrivent par là, et
  // leurs chemins viennent de dossiers choisis, parfois dans une session antérieure. Sans mesure,
  // poser les racines casserait des fonctions en silence.
  const journal = armerJournal(app.getPath("userData"));
  if (journal) console.log(`[attic] journal des chemins ARMÉ : ${journal}`);

  // ═══ LES RACINES DU PONT, DÉRIVÉES DE LA MESURE ═══
  //
  // DÉCLARÉES ICI, ET NON AU PREMIER APPEL DU RENDU. C'est la leçon du relevé de Fabien : son
  // journal portait une écriture vers `E:/attic/work/export.svg`, marquée HORS RACINE alors que
  // c'est l'endroit même où l'application est faite d'écrire. La cause n'était pas le dossier mais
  // le MOMENT : la racine naissait dans le gestionnaire `dossier:travail-defaut`, que l'interface
  // n'appelle que si son réglage est vide.
  //
  // QUATRE SOURCES, et chacune est mintée par ce côté-ci :
  //   · le dossier de travail, calculé ci-dessus dans une liste de candidats que le rendu ne nomme pas ;
  //   · le dossier des modèles téléchargés ;
  //   · les accords relus, que des dialogues ont fait naître dans des sessions antérieures ;
  //   · la clé `racines` de `config.json`, ou `ATTIC_RACINES` qui l'emporte, si le propriétaire en
  //     déclare (pièce C4 du fichier de configuration).
  //
  // ET LE DOSSIER TEMPORAIRE N'EN EST PAS, quoi qu'il serait commode de le croire : AUCUNE des
  // destinations relevées n'y mène, et il est partagé avec toutes les autres applications de la
  // machine. Une racine que la mesure ne demande pas est une permission devinée.
  //
  // ET `userData` N'EN EST PLUS UNE EN ENTIER (D10-A, décision de Fabien du 2026-12-14). Le
  // processus principal y range ses propres réglages : `config.json`, `racines-accordees.json`,
  // `scripts-autorises.json`, `python-path.txt`, `julia-path.txt`, ainsi que ses journaux et le
  // profil de Chromium. MESURÉ DANS L'APPLICATION CONSTRUITE : la page les réécrivait par
  // `fichier:ecrire`, et la réécriture tenait au redémarrage. Ce que la page y écrit vraiment, ce
  // sont les deux sous-dossiers déclarés pour eux-mêmes : le dossier de travail de repli
  // (`userData/work`) et les modèles téléchargés (`userData/ressources`, sous Windows).
  // `reglages-du-principal.test.ts` tient la règle.
  //
  // LES MODÈLES TÉLÉCHARGÉS, dans `userData/ressources` ou, sous Linux, hors de lui. L'appel fait
  // aussi le déplacement, une fois, avant que la fenêtre n'interroge l'inventaire.
  declarerRacine(dossierRessourcesUtilisateur());
  dossierDeTravailParDefaut();
  // ET LES DOSSIERS RÉSEAU, avant les racines qui peuvent en être : ceux de l'application, puis ceux
  // qu'on a choisis (D18-A).
  admettreLesPartagesConnus({
    dossiersDeLApplication: [app.getAppPath(), process.resourcesPath, app.getPath("userData"), app.getPath("temp"), CONFIGURATION.valeurs.dossierTemporaire, RACINE_NODES()],
    fichier: path.join(app.getPath("userData"), "partages-choisis.json"),
  });
  const accords = memoriserLesAccords(path.join(app.getPath("userData"), "racines-accordees.json"));
  // LES SCRIPTS AUTORISÉS SE RELISENT AVEC LES ACCORDS, et pour la même raison : la personne les a
  // accordés dans une session antérieure. Voir `electron/scripts-autorises.cjs`.
  memoriserLesScripts(path.join(app.getPath("userData"), "scripts-autorises.json"));
  const duProprietaire = declarerRacinesDuProprietaire(CONFIGURATION.valeurs.racines);
  console.log(`[attic] racines du pont : ${racinesConnues().length}`
    + ` (${accords.length} accordée(s) relue(s), ${duProprietaire.length} par ${CONFIGURATION.sources.racines === "environnement" ? "ATTIC_RACINES" : "config.json"})`
    + (racinesStrictes() ? " · SANCTION ARMÉE" : " · sanction éteinte, hors racine est inscrit et passe"));

  // Configuration globale de la session (une seule fois, indépendamment du nombre
  // de fenêtres) pour éviter les handlers en double et les CSP multiples.
  // L'UNIQUE FILTRE DES REQUÊTES DE LA SESSION : un fichier du disque hors du dossier de l'application
  // est toujours refusé (D9-A) ; en mode hors ligne strict (pièce C7), toute requête qui ne vise pas
  // la machine l'est aussi. Voir `electron/requetes-de-la-session.cjs`.
  armerRequetesDeLaSession(session.defaultSession, { dossierDist: DOSSIER_DIST });
  // WEBRTC NE SORT PAS DE LA MACHINE (D14-A) : il n'est pas une requête, et le filtre ci-dessus ne le
  // voit pas. Le frein sur chaque contenu, un mandataire mort que seule la liste des sorties contourne,
  // attendus avant la première fenêtre. Voir `electron/webrtc-ferme.cjs`.
  const webrtcFerme = fermerWebRTC({ app, webContents, session: session.defaultSession })
    .catch((e) => console.error(`[attic] WebRTC : le mandataire mort n'a pas été posé : ${e?.message ?? e}`));
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = details.responseHeaders || {};
    // Retirer une CSP existante pour éviter les doublons
    delete headers["Content-Security-Policy"];
    delete headers["content-security-policy"];
    // PAR DESTINATION : la page du cadre isolé a la sienne, le reste celle du document. En
    // développement seulement, le document du serveur de Vite garde son préambule en ligne.
    // La page du cadre n'a la sienne qu'à son adresse exacte, dans le dossier de l'application (D9-A).
    headers["Content-Security-Policy"] = [politiquePour(details.url, { developpement: DEV ? ADRESSE_DE_DEVELOPPEMENT : null, dossierDist: DOSSIER_DIST })];
    callback({ responseHeaders: headers });
  });

  // LES PERMISSIONS, DEMANDES ET VÉRIFICATIONS, au seul cadre principal d'une page de l'application :
  // la règle du pont. Un seul gestionnaire pour la session. Voir `electron/permissions.cjs`.
  installerPermissions(session.defaultSession, estPageDeLApplication);

  // LE FILM EST SERVI PAR MORCEAUX, comme le ferait un serveur : l'en-tête « Range » est honoré et
  // la réponse est un flux, jamais un tampon. C'est ce qui permet de se déplacer dans un film de
  // onze minutes sans jamais en tenir plus de quelques centaines de kilo-octets.
  // LES RESSOURCES LIVRÉES, pour les workers. Le résolveur est celui de tout le dépôt : il regarde
  // d'abord dans le dossier inscriptible de l'utilisateur, où tout modèle arrive désormais —
  // l'installeur n'en embarque plus aucun —, et où va aussi celui qu'on reprend pour réparer un
  // fichier abîmé, de sorte qu'il l'emporte sur celui de `resources/`.
  protocol.handle(SCHEMA_RESSOURCE, releve.suivre(SCHEMA_RESSOURCE, (/** @type {Request} */ requete) =>
    servirRessource(requete, (relatif) => resoudreRessource(relatif, contexteRessources()))));

  protocol.handle(SCHEMA_MEDIA, releve.suivre(SCHEMA_MEDIA, async (/** @type {Request} */ requete) => {
    const chemin = cheminDepuisUrl(requete.url);
    const type = chemin && typeMedia(chemin);
    if (!chemin || !type || !lecturePermise(chemin)) return new Response("chemin refusé", { status: 400 });
    let taille;
    try {
      taille = (await fs.promises.stat(chemin)).size;
    } catch {
      return new Response("fichier introuvable", { status: 404 });
    }
    const plage = analyserPlage(requete.headers.get("Range"), taille);
    if (plage?.invalide) {
      return new Response("plage hors du fichier", {
        status: 416, headers: { "Content-Range": `bytes */${taille}` },
      });
    }
    const options = plage ? { start: plage.debut, end: plage.fin } : {};
    const flux = Readable.toWeb(fs.createReadStream(chemin, options));
    // Le `ReadableStream` de Node et celui que `Response` attend sont le même objet à l'exécution ;
    // TypeScript, qui lit aussi les types du DOM, les tient pour deux. D'où le transtypage.
    return new Response(/** @type {ReadableStream} */ (/** @type {unknown} */ (flux)), {
      status: plage ? 206 : 200,
      headers: {
        "Content-Type": type,
        "Accept-Ranges": "bytes",
        "Content-Length": String(plage ? plage.longueur : taille),
        ...(plage ? { "Content-Range": `bytes ${plage.debut}-${plage.fin}/${taille}` } : {}),
      },
    });
  }));

  // F12 pour ouvrir/fermer les devTools (le menu par défaut qui le permettait a été supprimé),
  // CEUX DE LA FENÊTRE OÙ L'ON A APPUYÉ, et non ceux de la dernière ouverte.
  // POSÉ AVANT LA PREMIÈRE FENÊTRE, dont le contenu naît avec elle : posé après, F12 restait sans effet
  // dans la seule fenêtre ouverte au lancement. Relevé par la revue du 2026-12-24.
  app.on("web-contents-created", (_e, contents) => {
    contents.on("before-input-event", (event, input) => {
      if (input.key === "F12") {
        const cible = BrowserWindow.fromWebContents(contents);
        if (cible && !cible.isDestroyed()) {
          if (cible.webContents.isDevToolsOpened()) {
            cible.webContents.closeDevTools();
          } else {
            cible.webContents.openDevTools({ mode: "detach" });
          }
          event.preventDefault();
        }
      }
    });
  });

  await webrtcFerme;
  creerFenetre();
  if (DEV && fenetre) {
    fenetre.webContents.openDevTools({ mode: "detach" });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) creerFenetre();
});

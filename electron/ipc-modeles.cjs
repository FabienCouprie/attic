// electron/ipc-modeles.cjs — Les téléchargements et les modèles : l'adresse qu'on va chercher, l'inventaire, la file, et les deux arrêts.
//
// TIRÉ DE `main.cjs` LE 2026-11-08, tel quel, par le lot 5 de la revue d'architecture du
// 2026-10-31. C'est le quatrième des six modules qui reprennent par famille les canaux de
// `main.cjs`, après `ipc-maj.cjs`, `ipc-scripts.cjs` et `ipc-fichiers.cjs`. Aucune ligne de calcul
// n'a été retouchée : le bloc est le même, indenté d'un cran dans la fonction qui l'installe.
//
// LES SIX CANAUX : `telecharger:url`, `modeles:etat`, `modeles:annuler`, `modeles:deplacer`, `travail:annuler`
// et `modeles:telecharger`. `travail:annuler` est l'arrêt d'une exécution : il tue les processus enfants
// de la fenêtre qui le demande, et coupe le modèle qu'un de ses moteurs est en train de prendre. Le
// téléchargement lancé depuis le panneau n'est pas une exécution : seul `modeles:annuler` l'arrête.
//
// IL SORT AVANT LES MOTEURS, PARCE QUE SEPT MOTEURS EN DÉPENDENT. `stable-audio-3:generer`,
// `sdcpp:moss`, `sdcpp:klein`, `text2midi:ouvrir`, `skytnt:ouvrir`, `midigenai:ouvrir` et
// `openutau:rendre` prennent eux-mêmes leur paquet à la première utilisation, par le même
// téléchargement que le bouton des modèles. La fonction qui installe les canaux leur rend donc le
// manifeste, les sondes et le téléchargement, et `main.cjs` les leur passera quand ils partiront à
// leur tour.
//
// UNE SEULE LIGNE NOUVELLE, ET ELLE NE CALCULE RIEN DE NEUF. Ces deux moteurs lisaient
// `annulationModeles`, une variable que chaque téléchargement réaffecte. Une variable ne traverse
// pas la frontière d'un module : `main.cjs` en aurait gardé la valeur du chargement, `null`, et
// n'aurait jamais vu un téléchargement en cours. Ils appellent désormais `telechargementEnCours()`.
//
// IL REÇOIT CE DONT IL A BESOIN, et ne requiert pas `electron` : c'est la forme d'`ipc-maj.cjs`.
// `ipcMain` lui vient déjà emballé, et le contexte des ressources comme le dossier des ressources
// de l'utilisateur restent dans `main.cjs`, qui les retient et que tous les moteurs consultent.
"use strict";

const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");
const { refusHorsLigne } = require("./hors-ligne.cjs");
const { URL: UrlModele } = require("url");
const { annulerLesTravaux, inscrireTravail, travauxEnCours } = require("./travaux.cjs");
const { HOTES_TELECHARGEMENT, hoteDeTelechargementAutorise, departDeTelechargementAutorise } = require("./hotes-telechargement.cjs");
const { sondesRessources } = require("./chemins-ressources.cjs");
const { extraireArchive } = require("./extraire-archive.cjs");
const {
  inventaire: inventaireModeles, avancement: avancementModeles,
  poser: poserFichier, guetterLeSilence, SILENCE_MS,
} = require("./telechargement-modeles.cjs");
const { telechargeurQuiReprend } = require("./telechargement-repris.cjs");

/**
 * Installe les six canaux `telecharger:url`, `modeles:` et `travail:annuler`.
 *
 * LA FORME DE CHAQUE CANAL est dans `types/canaux-des-modeles.ts`, et celle de `travail:annuler` dans
 * `types/canaux-des-moteurs.ts` : le type d'`ipcMain` la fait vérifier à chaque `handle`.
 *
 * @typedef {import("./telechargement-modeles.cjs").ModeleDuManifeste} ModeleDuManifeste
 * @typedef {import("../types/canaux-des-modeles").CanauxDesModeles} CanauxDesModeles
 *
 * @param {object} options
 * @param {import("../types/ipc-du-principal").Recepteur<CanauxDesModeles & Pick<import("../types/canaux-des-moteurs").CanauxDesMoteurs, "travail:annuler">>} options.ipcMain
 *   le récepteur des IPC, déjà emballé par `main.cjs` ;
 * @param {() => import("./chemins-ressources.cjs").ContexteRessources} options.contexteRessources
 *   le contexte de résolution des ressources de `main.cjs` ;
 * @param {() => string} options.dossierRessourcesUtilisateur
 *   le dossier où les modèles descendent, que `main.cjs` retient ;
 * @param {() => Pick<ReturnType<typeof import("./dossier-des-modeles.cjs").servirLeDossierDesModeles>, "ancien" | "deplacer">} [options.dossierDesModeles]
 *   ce qui est resté dans l'ancien dossier, et de quoi l'amener : voir `dossier-des-modeles.cjs`.
 * @returns ce dont les moteurs qui prennent leur paquet ont besoin : `lireManifesteModeles`,
 *   `sondesModeles`, `telechargerModeles`, que « Arrêter » coupe, et `telechargementEnCours`.
 */
function installerIpcModeles({
  ipcMain, contexteRessources, dossierRessourcesUtilisateur,
  dossierDesModeles = () => ({ ancien: () => null, deplacer: async () => ({ ok: true, nombre: 0, octets: 0 }) }),
}) {
  // --- IPC : télécharger le contenu d'une URL (via Node.js, sans CORS) ---
  /**
   * @param {URL} url
   * @param {number} [profondeur]
   * @returns {Promise<ReturnType<CanauxDesModeles["telecharger:url"]>>}
   */
  function telechargerRedirections(url, profondeur = 0) {
    return new Promise((resolve) => {
      if (profondeur > 5) {
        return resolve({ erreur: "Trop de redirections" });
      }
      // LA VERIFICATION EST ICI ET NON CHEZ L'APPELANT, donc CHAQUE REDIRECTION y repasse : une
      // liste qui ne regarderait que la premiere adresse se contournerait par un hote autorise qui
      // renvoie ailleurs, ce qui est la forme la plus courante du detournement.
      // HORS LIGNE STRICT (pièce C7) : refusé avant toute connexion, à chaque redirection.
      const refus = refusHorsLigne(url, "téléchargement");
      if (refus) return resolve({ erreur: refus });
      if (!hoteDeTelechargementAutorise(url)) {
        console.error(`[attic] telecharger:url REFUSE: ${url.protocol}//${url.hostname}`);
        return resolve({ erreur: `hote refuse : ${url.hostname} (seuls ${HOTES_TELECHARGEMENT.join(", ")} sont servis, en HTTPS)` });
      }
      const mod = url.protocol === "https:" ? https : http;
      const req = mod.get(url, { headers: { "User-Agent": "Attic/1.0" } }, (res) => {
        // Une réponse obtenue par `get` porte toujours son statut, que TypeScript dit facultatif :
        // il ne manque qu'à une requête reçue par un serveur. D'où les transtypages.
        if (/** @type {number} */ (res.statusCode) >= 300 && /** @type {number} */ (res.statusCode) < 400 && res.headers.location) {
          guet.finir();
          const suivante = new UrlModele(res.headers.location, url);
          return resolve(telechargerRedirections(suivante, profondeur + 1));
        }
        /** @type {Buffer[]} */
        const chunks = [];
        res.on("data", (c) => { guet.entendu(); chunks.push(c); });
        res.on("end", () => { guet.finir(); resolve({ donnees: Buffer.concat(chunks), statut: res.statusCode }); });
        // Une coupure en cours de réponse ne se dit qu'ici : sans écouteur, Node la tait, et l'appel attend.
        res.on("error", rompre);
      });
      const rompre = (/** @type {Error} */ err) => { guet.finir(); resolve({ erreur: err.message }); };
      req.on("error", rompre);
      const guet = guetterLeSilence(SILENCE_MS, () => req.destroy(new Error(`${url.hostname} n'envoie plus rien depuis ${SILENCE_MS / 1000} s`)));
    });
  }
  // LA PREMIÈRE ADRESSE EST CELLE D'UN POINT DE CONTRÔLE PUBLIÉ (D13-A) : voir `hotes-telechargement.cjs`.
  // Refusée avant toute connexion, et nommée par son hôte seul.
  ipcMain.handle("telecharger:url", async (_event, urlStr) => {
    try {
      const url = new UrlModele(urlStr);
      if (!departDeTelechargementAutorise(url)) {
        console.error(`[attic] telecharger:url REFUSE au depart : ${url.protocol}//${url.hostname}`);
        return { erreur: `adresse refusee : ${url.hostname} (un point de controle ne se prend que sur tfhub.dev, kaggle.com ou storage.googleapis.com/magentadata/)` };
      }
      return await telechargerRedirections(url, 0);
    } catch (err) {
      return { erreur: String(err) };
    }
  });

  // ─── Les modèles ONNX, téléchargés à la demande ───
  //
  // L'installeur n'en embarque aucun depuis le 2026-10-08 : tout passe par ces gestionnaires. Sur une
  // installation à jour, l'inventaire répond « rien à prendre » et l'icône sert alors à voir ce qui
  // est là et à reprendre un modèle abîmé.

  /**
   * Le manifeste, lu à chaque appel : il est minuscule, et le relire évite un cache à invalider.
   *
   * @returns {{ version: number, modeles: ModeleDuManifeste[] }}
   */
  function lireManifesteModeles() {
    try {
      const chemin = path.join(__dirname, "..", "scripts", "modeles-manifest.json");
      return JSON.parse(fs.readFileSync(chemin, "utf8"));
    } catch (err) {
      console.error("[attic] manifeste des modèles illisible :", err.message);
      return { version: 0, modeles: [] };
    }
  }

  /**
   * Les sondes de l'inventaire, branchées sur le MÊME résolveur que les nœuds.
   *
   * C'est ce qui garantit que « présent » veut dire la même chose pour l'icône et pour le nœud qui
   * ouvrira le modèle : un fichier vu ici est un fichier que `lireModeleEmbarque` trouvera, qu'il
   * vienne des ressources livrées ou du dossier de l'utilisateur.
   */
  function sondesModeles() {
    return sondesRessources(contexteRessources());
  }

  ipcMain.handle("modeles:etat", () => {
    const inv = inventaireModeles(lireManifesteModeles(), sondesModeles());
    return { ...inv, dossier: dossierRessourcesUtilisateur(), ancien: dossierDesModeles().ancien() };
  });

  /**
   * Ce qui interrompt le téléchargement en cours, ou le déplacement : l'un ou l'autre, jamais les deux, parce
   * qu'ils écrivent dans le même dossier.
   *
   * @type {AbortController | null}
   */
  let annulationModeles = null;

  ipcMain.handle("modeles:annuler", () => {
    annulationModeles?.abort();
    return { ok: true };
  });

  // « DÉPLACER » : la page le demande sans nommer aucun dossier, et le principal sait lequel. La fin s'annonce
  // aussi, comme celle d'un téléchargement : une barre d'outils remontée entre-temps n'a pas reçu la réponse.
  ipcMain.handle("modeles:deplacer", async (evenement) => {
    if (telechargementEnCours()) return { ok: false, erreur: "Un téléchargement est déjà en cours" };
    const dire = (/** @type {import("../types/canaux-des-modeles").ProgressionDesModeles} */ etat) => {
      if (!evenement.sender.isDestroyed()) evenement.sender.send("modeles:progression", etat);
    };
    const arret = new AbortController();
    annulationModeles = arret;
    const res = await dossierDesModeles()
      .deplacer({ signal: arret.signal, dire: (etat) => dire({ phase: "deplacement", ...etat }) })
      .finally(() => { annulationModeles = null; });
    if (res.ok) dire({ phase: "fini", octets: res.octets, total: res.octets, fraction: 1, fait: res.nombre, nombre: res.nombre });
    else dire(res.annule ? { phase: "annule" } : { phase: "erreur", erreur: res.erreur ?? "", deplacement: { place: res.place } });
    return res;
  });

  // ═══ LE SECOND CANAL D'ANNULATION, ET IL MANQUAIT ═══
  //
  // Celui du dessus n'arrête que le téléchargement en cours. Tout le reste — une génération de chanson, une
  // séparation de pistes, un script de l'utilisateur — vit dans un processus ENFANT, que personne ne
  // tuait : « Arrêter » rendait la main au rendu pendant que la carte graphique restait occupée, et
  // l'ordonnanceur attendait la fin du travail abandonné avant de lancer le suivant.
  //
  // IL REND CE QU'IL A TOUCHÉ, et non `{ ok: true }`. Un canal d'annulation qui répond toujours la
  // même chose ne se mesure pas ; celui-ci dit combien de travaux tournaient, ce qu'un cas peut lire.
  //
  // ET IL NE VISE QUE LA FENÊTRE QUI LE DEMANDE. Toutes les fenêtres partagent ce processus : tuer
  // tout, c'était arrêter la séparation qu'une autre fenêtre attendait.
  ipcMain.handle("travail:annuler", /** @returns {import("../types/canaux-des-moteurs").ReponseDe<"travail:annuler">} */ (event) => {
    const fenetre = event.sender.id;
    const avant = travauxEnCours(fenetre);
    const tues = annulerLesTravaux(fenetre);
    return { ok: true, tues, avant };
  });

  /**
   * Télécharge une file de modèles, et pose ce qu'elle rapporte.
   *
   * UN SEUL CHEMIN POUR DEUX APPELANTS. Le bouton « Récupérer les modèles IA » et la récupération
   * automatique d'un composant passent par ici : la vérification d'empreinte, l'extraction entrée par
   * entrée et le refus des chemins qui sortent du dossier ne doivent exister qu'une fois. `dire`
   * reçoit l'avancement ; l'appelant décide où il l'envoie, ou l'ignore.
   *
   * @param {ModeleDuManifeste[]} file  des modèles qui ont une adresse : l'appelant les a filtrés.
   * @param {(etat: import("../types/canaux-des-modeles").ProgressionDesModeles) => void} [dire]
   * @param {AbortController} [arret]  ce qui l'interrompt, outre `modeles:annuler`.
   * @returns {Promise<import("../types/canaux-des-modeles").ReponseDeLaFile>}
   */
  async function telechargerModeles(file, dire = () => {}, arret = new AbortController()) {
    annulationModeles = arret;
    const signal = arret.signal;
    const prendre = telechargeurQuiReprend({ signal });
    const racine = dossierRessourcesUtilisateur();
    /** @type {ModeleDuManifeste[]} */
    const faits = [];

    try {
      for (const modele of /** @type {(ModeleDuManifeste & { source: { url: string } })[]} */ (file)) {
        // ARRÊTÉE APRÈS UN MODÈLE ENTIER, pendant la relecture de son empreinte ou son dépliage : la file
        // n'est pas finie, et le dire ferait partir le moteur sans les modèles qui suivent.
        if (signal.aborted) { dire({ phase: "annule" }); return { ok: false, annule: true, faits }; }
        const suivi = (/** @type {number} */ octetsRecus) => dire({
          phase: "telechargement", modele: modele.id, nom: modele.nom,
          ...avancementModeles({ faits, courant: modele, octetsRecus, file }),
        });
        suivi(0);

        // Une archive descend sous son propre nom, un fichier unique sous le chemin qu'il aura.
        const archive = modele.source.type === "archive";
        const destination = archive
          ? path.join(racine, `${modele.id}.zip`)
          : path.join(racine, modele.fichiers[0].chemin);

        const res = await prendre(modele.source.url, destination, { onProgress: suivi });
        if (!res.ok) {
          if (res.annule) { dire({ phase: "annule" }); return { ok: false, annule: true, faits }; }
          dire({ phase: "erreur", modele: modele.id, erreur: res.erreur });
          return { ok: false, erreur: res.erreur, modele: modele.id, faits };
        }
        // L'EMPREINTE EST VÉRIFIÉE ICI, et nulle part ailleurs : c'est le seul moment où l'on tient
        // les octets. Un modèle qui ne correspond pas est jeté — mieux vaut pas de modèle qu'un
        // modèle faux, qui se manifesterait par un nœud aux résultats inexplicables.
        if (modele.source.sha256 && res.sha256 !== modele.source.sha256) {
          try { fs.unlinkSync(res.temporaire); } catch { /* déjà parti */ }
          const erreur = `Empreinte incorrecte pour ${modele.id}`;
          dire({ phase: "erreur", modele: modele.id, erreur });
          return { ok: false, erreur, modele: modele.id, faits };
        }

        if (archive) {
          const avancement = avancementModeles({ faits, courant: modele, octetsRecus: modele.octets, file });
          dire({ phase: "extraction", modele: modele.id, nom: modele.nom, ...avancement });
          // LA RACINE VIENT DU MANIFESTE, et non plus de `oonx` en dur : les points de contrôle
          // Magenta vivent sous `magenta/`, et une archive dépliée au mauvais endroit donnerait un
          // modèle introuvable sans rien dire. Le premier segment du premier fichier la porte.
          const premier = modele.fichiers?.[0]?.chemin ?? "oonx/";
          const dossierModele = path.join(racine, premier.split("/")[0]);
          fs.mkdirSync(dossierModele, { recursive: true });
          // DANS UN FIL, ET PLUS DANS LE PRINCIPAL (D30-A) : 450 Mo l'y tenaient 37,4 s, la fenêtre
          // figée. Chaque entrée est toujours posée par nous, jamais par `extractAllTo` : c'est la
          // précaution que décrit `extraire-node-zip.cjs`. Voir `extraire-archive.cjs`.
          await extraireArchive(res.temporaire, dossierModele, {
            surAvancement: (a) => dire({
              phase: "extraction", modele: modele.id, nom: modele.nom, ...avancement,
              extraction: { fait: a.fait, nombre: a.nombre, fraction: a.total > 0 ? a.octets / a.total : a.fait / a.nombre },
            }),
          });
          fs.unlinkSync(res.temporaire);
        } else {
          poserFichier(res.temporaire, destination);
        }
        faits.push(modele);
      }
    } catch (err) {
      dire({ phase: "erreur", erreur: String(err && err.message ? err.message : err) });
      return { ok: false, erreur: String(err && err.message ? err.message : err), faits };
    } finally {
      annulationModeles = null;
    }

    dire({ phase: "fini", ...avancementModeles({ faits, courant: null, file }) });
    return { ok: true, faits: faits.map((m) => m.id) };
  }

  /**
   * Les modèles qu'un moteur prend lui-même, à sa première utilisation.
   *
   * C'EST UN TRAVAIL DE LA PAGE QUI A LANCÉ LE MOTEUR, inscrit comme un processus enfant : « Arrêter » le
   * trouve et le coupe, et le moteur, qui lit un refus, ne part pas. Sans cela le téléchargement allait au
   * bout, quelques gigaoctets, puis le calcul commençait pour un nœud que l'utilisateur avait arrêté. Le
   * `.partiel` reste, et le lancement suivant le reprend.
   *
   * LA RÉPONSE N'ATTEND PAS LA FIN DE CE QUI NE SE COUPE PAS. La relecture d'une empreinte et le dépliage
   * d'une archive vont au bout : un modèle déplié à moitié passerait pour un modèle présent.
   *
   * @param {ModeleDuManifeste[]} file
   * @param {(etat: import("../types/canaux-des-modeles").ProgressionDesModeles) => void} [dire]
   * @returns {Promise<import("../types/canaux-des-modeles").ReponseDeLaFile>}
   */
  function prendrePourUnMoteur(file, dire) {
    const arret = new AbortController();
    return new Promise((rendre, rompre) => {
      const retirer = inscrireTravail({ kill: () => { arret.abort(); rendre({ ok: false, annule: true }); return true; } });
      telechargerModeles(file, dire, arret).finally(retirer).then(rendre, rompre);
    });
  }

  ipcMain.handle("modeles:telecharger", async (evenement, ids) => {
    if (telechargementEnCours()) {
      return { ok: false, erreur: "Un téléchargement est déjà en cours" };
    }
    const manifeste = lireManifesteModeles();
    const inv = inventaireModeles(manifeste, sondesModeles());
    const voulus = Array.isArray(ids) && ids.length > 0 ? ids : inv.manquants;
    const file = manifeste.modeles.filter((m) => voulus.includes(m.id) && m.source?.url);
    if (file.length === 0) return { ok: true, faits: [], rien: true };

    // LA FENÊTRE QUI L'A LANCÉ PEUT SE FERMER AVANT LA FIN. Un envoi à une fenêtre détruite lève, et il part
    // d'un écouteur du réseau : il coupait le téléchargement, et l'autre fenêtre recevait la boîte d'erreur.
    const res = await telechargerModeles(file, (etat) => {
      if (!evenement.sender.isDestroyed()) evenement.sender.send("modeles:progression", etat);
    });
    return res.ok
      ? { ...res, etat: inventaireModeles(lireManifesteModeles(), sondesModeles()) }
      : res;
  });

  /**
   * Un téléchargement de modèles tourne-t-il ? Les moteurs qui prennent leur paquet eux-mêmes le
   * demandent avant d'en lancer un second.
   *
   * INTERROMPU NE VEUT PAS DIRE FINI : l'empreinte ou le dépliage en cours vont au bout. Un second
   * téléchargement, lancé entre-temps, écrirait dans les mêmes fichiers.
   */
  const telechargementEnCours = () => annulationModeles !== null;

  return { lireManifesteModeles, sondesModeles, telechargerModeles: prendrePourUnMoteur, telechargementEnCours };
}

module.exports = { installerIpcModeles };

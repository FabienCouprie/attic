// CE FICHIER NE REQUIERT QUE « electron », ET C'EST UNE CONTRAINTE, NON UN STYLE. Le préchargement
// est exécuté en bac à sable : `require` n'y donne accès ni aux modules de Node ni à un fichier
// voisin, et une seule ligne fautive fait échouer le fichier ENTIER, donc `window.api` avec lui.
// L'application perd alors tous ses boutons d'un coup, sans message. Ce qui doit être partagé avec
// le processus principal passe par l'IPC, ou est réécrit côté fenêtre sous garde d'un test.
//
// LES TYPES N'EN SONT PAS : `types/ipc-du-principal.ts` dit ce que chaque canal prend et rend, et
// `types/pont-principal.ts` ce que la page reçoit, le nom et la forme de chaque fonction. Lus par `tsc`
// seul, en commentaire, ils ne requièrent rien.
/** @typedef {import("../types/canaux-des-moteurs").LigneDeMoteur} LigneDeMoteur */
const { contextBridge, ipcRenderer, webUtils } =
  /** @type {Omit<typeof import("electron"), "ipcRenderer"> & { ipcRenderer: import("../types/ipc-du-principal").Appelant }} */ (require("electron"));

// D23-A′ (décision de Fabien du 2026-12-13) : L'ADRESSE `data:` D'UN GROS SON TUAIT LA PAGE, à chaque
// ouverture d'un projet qui le nommait. Mesuré dans Electron 43, `FileReader.readAsDataURL` seul :
//   · l'adresse est rendue jusqu'à la plus longue chaîne de V8, 2²⁹ − 24 = 536 870 888 caractères
//     (536 870 881 rendus, 536 870 889 non) : un fichier de 402 Mo ;
//   · au-delà, elle revient VIDE, sans erreur (800 Mo, 1,5 Go, 1,60 Go) ;
//   · à 1,62 Go et au-delà, LA PAGE PLANTE (code −2147483645), et la relecture du projet avec elle.
// Le transfert des octets, lui, tient (2,07 Go en 4,8 s), et la page décode ce fichier en entier.
// Passé la borne, l'adresse n'est donc plus fabriquée : elle reste vide, comme elle l'était déjà
// jusqu'à 1,6 Go, et les octets sont rendus. Voir `preload-adresse-data.test.ts`.
const ADRESSE_DATA_MAX = 536_870_888;

/** La longueur de l'adresse que `readAsDataURL` écrirait : « data: », le type, « ;base64, », le base64. */
const longueurAdresseData = (/** @type {number} */ octets, /** @type {string} */ type) => 13 + (type || "application/octet-stream").length + 4 * Math.ceil(octets / 3);

contextBridge.exposeInMainWorld("api", /** @satisfies {import("../types/pont-principal").PontDuPrincipal} */ ({
  platform: process.platform,

  // Résout le chemin disque absolu d'un File choisi via <input type=file>.
  // (Electron 32+ a retiré File.path ; webUtils.getPathForFile le remplace.)
  // LE FICHIER D'UN DOSSIER RÉSEAU SE DIT AU PRINCIPAL (sécurité, D18-A) : le charger, c'est choisir son
  // dossier, et il ne se relit qu'à ce prix. Le chemin vient du système, jamais de la page ; l'annonce part
  // avant toute lecture que la page demandera ensuite. Voir `ipc-partages.cjs`.
  cheminFichier: (fichier) => {
    const chemin = webUtils.getPathForFile(fichier);
    if (/^[\\/]{2}/.test(chemin)) ipcRenderer.send("partage:fichier-choisi", chemin);
    return chemin;
  },
  surPartageRefuse: (rappel) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {{ dossier: string }} */ refus) => rappel(refus);
    ipcRenderer.on("partage:refuse", ecouteur);
    return () => ipcRenderer.removeListener("partage:refuse", ecouteur);
  },

  separerDemucs: (options) => ipcRenderer.invoke("demucs:separer", options),
  genererStableAudio3: (options) => ipcRenderer.invoke("stable-audio-3:generer", options),
  genererImageSdxs: (options) => ipcRenderer.invoke("sdxs-image:generer", options),
  // text2midi : les deux passes du modèle. La boucle de « Composer un MIDI » vit dans la page.
  text2midiOuvrir: (options) => ipcRenderer.invoke("text2midi:ouvrir", options),
  text2midiEncoder: (options) => ipcRenderer.invoke("text2midi:encoder", options),
  text2midiPas: (options) => ipcRenderer.invoke("text2midi:pas", options),
  text2midiLiberer: (options) => ipcRenderer.invoke("text2midi:liberer", options),
  // midi-model de SkyTNT : la boucle de génération vit dans la page ; ici, les deux graphes et leurs caches.
  skytntOuvrir: (options) => ipcRenderer.invoke("skytnt:ouvrir", options),
  skytntDemarrer: () => ipcRenderer.invoke("skytnt:demarrer"),
  skytntBasePas: (options) => ipcRenderer.invoke("skytnt:base", options),
  skytntTokenPas: (options) => ipcRenderer.invoke("skytnt:token", options),
  skytntLiberer: (options) => ipcRenderer.invoke("skytnt:liberer", options),
  // midigenai : le décodeur, pas par pas. La boucle de génération vit dans la page.
  midigenaiOuvrir: (options) => ipcRenderer.invoke("midigenai:ouvrir", options),
  midigenaiDemarrer: () => ipcRenderer.invoke("midigenai:demarrer"),
  midigenaiPas: (options) => ipcRenderer.invoke("midigenai:pas", options),
  midigenaiLiberer: (options) => ipcRenderer.invoke("midigenai:liberer", options),
  // Les cartes que DirectML peut prendre, par leur nom, pour le réglage « Calcul ». Vide sous Linux.
  cartesDirectML: () => ipcRenderer.invoke("directml:cartes"),
  noterTrancheEsthetique: (options) => ipcRenderer.invoke("esthetique:noter-tranche", options),
  genererSongsee: (options) => ipcRenderer.invoke("songsee:generer", options),

  sauvegarderFichier: (options) => ipcRenderer.invoke("fichier:sauvegarder", options),

  ouvrirFichier: (options) => ipcRenderer.invoke("fichier:ouvrir", options),
  // Le dossier des graphes d'exemple, pour y ouvrir le classeur. `null` s'il n'est pas livré.
  dossierExemples: () => ipcRenderer.invoke("exemples:dossier"),
  // Ce chemin est-il un exemple livré, qui ne s'écrase pas ? Voir `exemples-proteges.cjs`.
  exempleProtege: (chemin) => ipcRenderer.invoke("exemples:protege", chemin),

  sauvegarderBinaire: (options) => ipcRenderer.invoke("fichier:sauvegarder-binaire", options),

  choisirDossier: () => ipcRenderer.invoke("dossier:choisir"),

  // Le dialogue qui rend un chemin de fichier, et rien d'autre : ce que demande un paramètre de
  // type « fichier », là où `ouvrirFichier` et `ouvrirFichierBinaire` lisent tout le contenu.
  choisirFichier: (options) => ipcRenderer.invoke("fichier:choisir", options),

  // `options` : `{ extensions: [".sf2"], recursif: true }` ; sans lui, l'audio et le MIDI du dossier même.
  lireDossier: (chemin, options) => ipcRenderer.invoke("dossier:lire", chemin, options),

  // L'adresse `data:` que les appelants attendent est fabriquée ICI, dans la fenêtre, et non plus
  // dans le processus principal, qui gardait la chaîne base64 sans jamais la rendre (cf. main.cjs).
  // `FileReader` encode nativement, et la fenêtre, elle, libère sa mémoire : mesuré, elle revient à
  // son niveau de départ en vingt secondes. Les deux champs d'avant sont rendus à l'identique, de
  // sorte qu'aucun des appelants n'a à changer.
  lireFichierAudio: async (chemin) => {
    const r = await ipcRenderer.invoke("fichier:lire-audio", chemin);
    if (!r) return null;
    const octets = r.donnees.byteLength ?? r.donnees.length;
    if (longueurAdresseData(octets, r.mime) > ADRESSE_DATA_MAX) return { url: "", donnees: r.donnees, nom: r.nom };
    const url = await new Promise((resoudre, rejeter) => {
      const lecteur = new FileReader();
      lecteur.onload = () => resoudre(lecteur.result);
      lecteur.onerror = () => rejeter(lecteur.error);
      lecteur.readAsDataURL(new Blob([r.donnees], { type: r.mime }));
    });
    return { url, donnees: r.donnees, nom: r.nom };
  },

  // `{ sansCreerDossier: true }` : un dossier absent refuse l'écriture au lieu d'être créé (D26-A).
  ecrireFichier: (chemin, buffer, options) =>
    ipcRenderer.invoke("fichier:ecrire", { chemin, buffer, sansCreerDossier: options?.sansCreerDossier === true }),
  // Un fichier écrit par morceaux, qu'`ecrireFichier` a créé : voir `ipc-ecriture-au-fil.cjs`.
  ajouterAuFichier: (chemin, buffer) => ipcRenderer.invoke("fichier:ajouter", { chemin, buffer }),
  reecrireDansFichier: (chemin, position, buffer) => ipcRenderer.invoke("fichier:reecrire", { chemin, position, buffer }),
  // Un lot en un fichier, sous un nom de travail jusqu'à sa fin (D72-A, D73-A) : voir `lots-en-cours.cjs`.
  ouvrirLot: (cible, total) => ipcRenderer.invoke("lot:ouvrir", { cible, total }),
  avancerLot: (id, passes) => ipcRenderer.invoke("lot:avancer", { id, passes }),
  cloreLot: (id, achever) => ipcRenderer.invoke("lot:clore", { id, achever }),
  // Un SVG et son titre imprimés en PDF : rend { pdf }, { refus } ou { echec }, voir `ipc-pdf.cjs`.
  svgVersPdf: (demande) => ipcRenderer.invoke("pdf:depuis-svg", demande),
  copierFichier: (source, cible) => ipcRenderer.invoke("fichier:copier", { source, cible }),
  ouvrirChemin: (chemin) => ipcRenderer.invoke("fichier:ouvrir-chemin", chemin),
  extrairePochetteMp3: (chemin) => ipcRenderer.invoke("mp3:extraire-pochette", chemin),
  // `{ manifest, executerCode, notice, dependencies, nodeId, outputPath }` : le chemin passe par les
  // contrôles de `fichier:ecrire`, et les assets se prennent par `nodeId` (D11-A).
  exporterNodeZip: (options) => ipcRenderer.invoke("node:exporter-zip", options),
  importerNodeZip: (zipPath) => ipcRenderer.invoke("node:importer-zip", zipPath),
  deplierNodeZip: (jeton) => ipcRenderer.invoke("node:deplier-zip", jeton),
  oublierNodeZip: (jeton) => ipcRenderer.invoke("node:oublier-zip", jeton),
  sauvegarderNodeZip: (options) => ipcRenderer.invoke("node:sauvegarder-zip", options),
  cheminAssetsNode: (nodeId) => ipcRenderer.invoke("node:chemin-assets", nodeId),
  supprimerNode: (nodeId) => ipcRenderer.invoke("node:supprimer", nodeId),
  selectionnerNodeZip: () => ipcRenderer.invoke("node:selectionner-zip"),
  pythonInfo: () => ipcRenderer.invoke("python:info"),
  pythonExecuter: (options) => ipcRenderer.invoke("python:executer", options),
  // Un script écrit dans l'éditeur du nœud s'inscrit parmi les scripts autorisés, si le texte qu'il
  // remplace (`avant`) était vide ou déjà autorisé. Voir `electron/scripts-autorises.cjs`.
  scriptsEcritIci: (code, avant) => ipcRenderer.invoke("scripts:ecrit-ici", code, avant),
  // L'INTERPRÈTE SE CHOISIT DANS LA BOÎTE NATIVE, qui le retient elle-même, et le rendu n'en nomme
  // aucun (D10-A). Rend `null` si la boîte est fermée, sinon `{ ok, chemin, version, erreur }`.
  pythonChoisirExecutable: () => ipcRenderer.invoke("python:choisir-executable"),

  juliaInfo: () => ipcRenderer.invoke("julia:info"),
  juliaExecuter: (options) => ipcRenderer.invoke("julia:executer", options),
  juliaChoisirExecutable: () => ipcRenderer.invoke("julia:choisir-executable"),

  // Ollama (LLM local) — appelé côté main pour éviter CSP/CORS du renderer.
  ollamaGenerer: (options) => ipcRenderer.invoke("ollama:generer", options),
  ollamaModeles: () => ipcRenderer.invoke("ollama:modeles"),
  lireBinaire: (chemin) => ipcRenderer.invoke("fichier:lire-binaire", chemin),
  // La taille et une plage d'octets : de quoi lire un gros fichier sans le tenir en mémoire.
  tailleFichier: (chemin) => ipcRenderer.invoke("fichier:taille", chemin),
  lirePlage: (chemin, debut, fin) => ipcRenderer.invoke("fichier:lire-plage", { chemin, debut, fin }),
  lireTexte: (chemin) => ipcRenderer.invoke("fichier:lire-texte", chemin),
  // « dossier », « fichier », « absent », ou `null` : la cause d'une écriture refusée (D27-A).
  natureDuChemin: (chemin) => ipcRenderer.invoke("fichier:nature", chemin),
  supprimerFichier: (chemin) => ipcRenderer.invoke("fichier:supprimer", chemin),

  telechargerUrl: (url) => ipcRenderer.invoke("telecharger:url", url),

  ouvrirFichierBinaire: (options) => ipcRenderer.invoke("fichier:ouvrir-binaire", options),

  obtenirRepertoireMusicProjet: () => ipcRenderer.invoke("dossier:music-projet"),

  obtenirRepertoireTravail: () => ipcRenderer.invoke("dossier:travail-defaut"),

  quitter: () => ipcRenderer.invoke("app:quitter"),

  // `{ reprise }` rouvre une fenêtre de la séance précédente sur sa reprise (D60-A).
  nouvelleFenetre: (options) => ipcRenderer.invoke("nouvelle-fenetre", options),

  ouvrirDoc: () => ipcRenderer.invoke("doc:ouvrir"),

  captureSources: () => ipcRenderer.invoke("capture:systeme-audio"),
  captureMaFenetre: () => ipcRenderer.invoke("capture:ma-fenetre"),

  // Les modèles ONNX téléchargés à la demande. `modelesProgression` rend de quoi se désabonner :
  // un composant qui se démonte sans le faire laisserait un écouteur par montage.
  modelesEtat: () => ipcRenderer.invoke("modeles:etat"),
  modelesTelecharger: (ids) => ipcRenderer.invoke("modeles:telecharger", ids),
  modelesAnnuler: () => ipcRenderer.invoke("modeles:annuler"),
  modelesDeplacer: () => ipcRenderer.invoke("modeles:deplacer"),
  modelesProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {import("../types/canaux-des-modeles").ProgressionDesModeles} */ etat) => callback(etat);
    ipcRenderer.on("modeles:progression", ecouteur);
    return () => ipcRenderer.removeListener("modeles:progression", ecouteur);
  },

  // Arrête les travaux lancés dans le processus principal — les processus enfants, qu'aucun arrêt
  // n'atteignait. Sans argument : l'ordonnanceur sérialise les runs, il n'y en a qu'un en vol.
  travauxAnnuler: () => ipcRenderer.invoke("travail:annuler"),

  // La chanson locale. `acestepProgression` rend de quoi se désabonner, comme celle des modèles :
  // un nœud qui se démonte sans le faire laisserait un écouteur par exécution.
  acestepPlanifier: (options) => ipcRenderer.invoke("acestep:planifier", options),
  acestepRendre: (options) => ipcRenderer.invoke("acestep:rendre", options),
  acestepProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur & { phase: string }} */ etat) => callback(etat);
    ipcRenderer.on("acestep:progression", ecouteur);
    return () => ipcRenderer.removeListener("acestep:progression", ecouteur);
  },

  // Chanter une mélodie, par OpenUtau.Cli et la voix CHiAKi.
  openutauRendre: (options) => ipcRenderer.invoke("openutau:rendre", options),

  // La transcription d'un audio en MIDI, par audio.cpp. Même désabonnement, même raison.
  muscriptorTranscrire: (options) => ipcRenderer.invoke("muscriptor:transcrire", options),
  muscriptorProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("muscriptor:progression", ecouteur);
    return () => ipcRenderer.removeListener("muscriptor:progression", ecouteur);
  },
  // Une image tirée d'un texte, par stable-diffusion.cpp et MOSS-Image. Même désabonnement.
  sdcppMoss: (options) => ipcRenderer.invoke("sdcpp:moss", options),
  sdcppProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("sdcpp:progression", ecouteur);
    return () => ipcRenderer.removeListener("sdcpp:progression", ecouteur);
  },
  // Une image tirée d'un texte ou d'une référence, par stable-diffusion.cpp et FLUX.2 [klein].
  sdcppKlein: (options) => ipcRenderer.invoke("sdcpp:klein", options),
  sdcppKleinProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("sdcpp:klein:progression", ecouteur);
    return () => ipcRenderer.removeListener("sdcpp:klein:progression", ecouteur);
  },
  chatterboxConvertir: (options) => ipcRenderer.invoke("chatterbox:convertir", options),
  chatterboxConversionProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("chatterbox:conversion-progression", ecouteur);
    return () => ipcRenderer.removeListener("chatterbox:conversion-progression", ecouteur);
  },
  chatterboxCloner: (options) => ipcRenderer.invoke("chatterbox:cloner", options),
  chatterboxProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("chatterbox:progression", ecouteur);
    return () => ipcRenderer.removeListener("chatterbox:progression", ecouteur);
  },

  // La transcription par le second moteur. Même désabonnement, même raison.
  qwen3AsrTranscrire: (options) => ipcRenderer.invoke("qwen3asr:transcrire", options),
  qwen3AsrProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("qwen3asr:progression", ecouteur);
    return () => ipcRenderer.removeListener("qwen3asr:progression", ecouteur);
  },

  // Les mots d'un enregistrement et l'instant de chacun. Même désabonnement, même raison.
  parakeetTranscrire: (options) => ipcRenderer.invoke("parakeet:transcrire", options),
  parakeetProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("parakeet:progression", ecouteur);
    return () => ipcRenderer.removeListener("parakeet:progression", ecouteur);
  },

  // La restauration d'un son abîmé par la compression. Même désabonnement, même raison.
  apolloRestaurer: (options) => ipcRenderer.invoke("apollo:restaurer", options),
  apolloProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("apollo:progression", ecouteur);
    return () => ipcRenderer.removeListener("apollo:progression", ecouteur);
  },

  // La parole : qui parle quand, et où tombe chaque mot. Deux modèles, un seul exécutable, et
  // deux canaux d'avancement distincts pour que deux tâches lancées ensemble ne mêlent pas leurs
  // lignes de journal.
  paroleDiariser: (options) => ipcRenderer.invoke("parole:diariser", options),
  paroleDiarisationProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("parole:diarisation-progression", ecouteur);
    return () => ipcRenderer.removeListener("parole:diarisation-progression", ecouteur);
  },
  paroleAligner: (options) => ipcRenderer.invoke("parole:aligner", options),
  paroleAlignementProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("parole:alignement-progression", ecouteur);
    return () => ipcRenderer.removeListener("parole:alignement-progression", ecouteur);
  },

  // L'étiquetage d'un audio par CED, cinq cent vingt-sept classes d'AudioSet. Même désabonnement.
  cedEtiqueter: (options) => ipcRenderer.invoke("ced:etiqueter", options),
  cedProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("ced:progression", ecouteur);
    return () => ipcRenderer.removeListener("ced:progression", ecouteur);
  },

  // La séparation d'une voix et de son accompagnement. Elle rend DEUX pistes, là où les trois
  // autres familles du même exécutable n'en rendent qu'une. Même désabonnement.
  roformerSeparer: (options) => ipcRenderer.invoke("roformer:separer", options),
  roformerProgression: (callback) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {LigneDeMoteur} */ etat) => callback(etat);
    ipcRenderer.on("roformer:progression", ecouteur);
    return () => ipcRenderer.removeListener("roformer:progression", ecouteur);
  },

  majVerifier: () => ipcRenderer.invoke("maj:verifier"),
  majInfo: () => ipcRenderer.invoke("maj:info"),
  majInstallerRelancer: () => ipcRenderer.invoke("maj:installer-relancer"),
  majTelecharger: () => ipcRenderer.invoke("maj:telecharger"),
  majEvenement: (callback) => ipcRenderer.on("maj:info", (_e, info) => callback(info)),
  majSauvegarderBackup: (data) => ipcRenderer.invoke("maj:sauvegarder-backup", data),
  // blocage accepté : lu au tout debut du chargement de la page, avant qu'il y ait une interface a geler ;
  // la restauration doit etre connue avant le premier rendu, sans quoi on afficherait un graphe vide.
  majRestaurerBackupSync: () => ipcRenderer.sendSync("maj:restaurer-backup-sync"),
  majBackupDemande: (callback) => ipcRenderer.on("maj:backup-demande", () => callback()),

  // La copie du stockage de la page, dans un fichier à part, et sa reprise quand il revient vide (D79-A).
  stockageCopier: (texte) => ipcRenderer.invoke("stockage:copier", texte),
  stockageReprendre: () => ipcRenderer.invoke("stockage:reprendre"),

  // La configuration lue au démarrage, en lecture seule : aucun canal ne l'écrit. Voir
  // `electron/configuration.cjs` et `src/ui/configuration.ts`.
  configuration: () => ipcRenderer.invoke("configuration:lire"),

  // Fermeture de la fenêtre : le processus principal l'interrompt, demande la sauvegarde
  // du projet — ce que le renderer ne peut pas faire depuis `beforeunload`, l'écriture
  // passant par IPC — puis ferme dès que `fermeturePrete` lui répond.
  //
  // ELLE REND DE QUOI SE DÉSABONNER (D4-B, 2026-12-13). Un atelier tombé laissait son écoute derrière
  // lui, et elle réécrivait le projet avec le graphe d'un rendu périmé : 7 nœuds devenus 0, mesuré
  // dans l'application. Voir `src/ui/hooks/useSauvegardeAutomatique.ts`.
  // LA DEMANDE DIT SI LA FENÊTRE PART SEULE OU SI LA SÉANCE FINIT (D59-A, D60-A) : `{ motif }`, voir
  // `electron/reprise-des-fenetres.cjs`.
  fermetureDemandeSauvegarde: (callback) => {
    const ecouteur = (/** @type {unknown} */ _evenement, /** @type {{ motif: "fenetre" | "seance" }} */ info) => callback(info);
    ipcRenderer.on("fermeture:sauvegarder", ecouteur);
    return () => ipcRenderer.removeListener("fermeture:sauvegarder", ecouteur);
  },
  fermeturePrete: () => ipcRenderer.send("fermeture:prete"),
  // UNE QUESTION AVANT DE FERMER (D50-A) : une prise qu'aucun fichier ne garde. `fermetureRetenue`
  // arrête le délai du principal pendant qu'on répond ; `fermetureAnnulee` dit qu'on reste.
  fermetureRetenue: () => ipcRenderer.send("fermeture:retenir"),
  fermetureAnnulee: () => ipcRenderer.send("fermeture:annulee"),

  // UN PROJET NE S'OUVRE PAS DANS DEUX FENÊTRES (D20-B) : chaque page dit le fichier qu'elle tient, et
  // ouvrir celui d'une autre ramène cette autre. Voir `electron/fichiers-ouverts.cjs`.
  noterFichierCourant: (chemin) => ipcRenderer.send("fenetre:fichier-courant", typeof chemin === "string" ? chemin : null),
  ramenerFenetreDuFichier: (chemin) => ipcRenderer.invoke("fenetre:ramener-fichier", chemin),

  // Mémoire occupée par TOUS les processus de l'application. Seul le processus principal la
  // connaît : un onglet ne voit que son propre tas, et un tampon audio n'y est pas (cf.
  // ui/memoire-vive.ts). Interrogée toutes les deux secondes par la barre d'outils.
  mesurerMemoire: () => ipcRenderer.invoke("memoire:mesurer"),

  // Le journal de l'application : l'icône de la barre l'ouvre dans sa propre fenêtre, et sa pastille
  // compte les erreurs non vues. `journalSuivre` annonce aussi la langue de l'interface, dans
  // laquelle le principal écrit ses dialogues de plantage, et le thème, aux couleurs duquel il les
  // montre (D42-A, D45-A). Voir `electron/fenetre-journal.cjs`.
  journalOuvrir: () => ipcRenderer.invoke("journal:ouvrir"),
  journalSuivre: (langue, theme) => ipcRenderer.invoke("journal:suivre", langue, theme),
  surJournalNonVues: (rappel) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {number} */ n) => rappel(n);
    ipcRenderer.on("journal:non-vues", ecouteur);
    return () => ipcRenderer.removeListener("journal:non-vues", ecouteur);
  },
  // D31-A : l'appel léger par lequel la page sait si le principal lui répond encore. Voir
  // `electron/principal-occupe.cjs` et `src/ui/principal-occupe.ts`.
  pouls: () => ipcRenderer.invoke("principal:pouls"),
}));

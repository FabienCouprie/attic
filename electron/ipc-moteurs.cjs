// electron/ipc-moteurs.cjs — Les moteurs : ce que le processus principal calcule, sépare, transcrit, génère ou fait dire.
//
// TIRÉ DE `main.cjs` LE 2026-11-08, tel quel, par le lot 5 de la revue d'architecture du
// 2026-10-31. C'est le cinquième des sept modules qui reprennent par famille les canaux de
// `main.cjs`, après `ipc-maj.cjs`, `ipc-scripts.cjs`, `ipc-fichiers.cjs` et `ipc-modeles.cjs`.
// Aucune ligne de calcul n'a été retouchée : les deux blocs sont les mêmes, indentés d'un cran dans
// la fonction qui les installe, et mis bout à bout dans leur ordre d'avant.
//
// LES VINGT-CINQ CANAUX : les cinq moteurs ONNX du premier bloc (`demucs:`, `stable-audio-3:`,
// `esthetique:`, `sdxs-image:`, `text2midi:`), puis Ollama et les moteurs du second (`songsee:`, `acestep:`,
// `muscriptor:`, `sdcpp:`, `chatterbox:`, `qwen3asr:`, `parakeet:`, `apollo:`, `parole:`, `ced:`,
// `roformer:`). OLLAMA EN EST, bien qu'il ne tourne ni dans un processus enfant ni par ONNX : c'est
// un modèle de langue servi par un serveur local, et il génère comme les autres.
//
// ILS S'ENREGISTRENT ENSEMBLE, juste après les modèles, et non à la place de leur premier bloc.
// Quatre d'entre eux, `stable-audio-3:generer`, `sdcpp:moss`, `sdcpp:klein` et `text2midi:ouvrir`, prennent eux-mêmes leur paquet par
// ce que l'appel d'`ipc-modeles.cjs` rend : posé plus haut, cet appel-ci lirait ces noms avant
// qu'ils existent. Les canaux du premier bloc s'inscrivent donc un peu plus tard qu'avant, ceux du
// second un peu plus tôt, toujours au chargement et avant toute fenêtre ; aucun canal ne dépend de
// l'ordre où les autres s'inscrivent.
//
// LES SIX MOTEURS ONNX NE CALCULENT PAS ICI : chacun a son processus, que `calculs.demander` sert
// (`moteurs-a-part.cjs`). Ce module cherche les modèles, les prend s'ils manquent, et rend la réponse. Il
// ne requiert aucun de ces moteurs, qui chargeraient `onnxruntime-node` dans le processus de la fenêtre.
//
// IL REÇOIT CE DONT IL A BESOIN, et ne requiert pas `electron` : c'est la forme d'`ipc-maj.cjs`.
// `ipcMain` lui vient déjà emballé ; le contexte des ressources reste dans `main.cjs`, qui retient
// le dossier des modèles ; et les quatre noms du téléchargement lui viennent d'`ipc-modeles.cjs`,
// par `main.cjs`.
"use strict";

const fs = require("fs");
const path = require("path");
const { resoudreRessource } = require("./chemins-ressources.cjs");
const { lecturePermise } = require("./partages.cjs");
const { resoudreCheminDeModele } = require("./chemin-de-modele.cjs");
const { MODELE_ESTHETIQUE, PAQUETS_TEXT2MIDI, PAQUET_SKYTNT, BASE_SKYTNT, TOKEN_SKYTNT } = require("./paquets-des-moteurs.cjs");
const { genererSongsee } = require("./songsee.cjs");
const { inventaire: inventaireModeles } = require("./telechargement-modeles.cjs");
const { refusHorsLigne } = require("./hors-ligne.cjs");

/**
 * Installe les canaux des moteurs.
 *
 * LA FORME DE CHAQUE CANAL est dans `types/canaux-des-moteurs.ts`, avancement compris : le type d'`ipcMain` la
 * fait vérifier à chaque `handle`, et le préchargement et l'interface lisent la même.
 *
 * @typedef {import("./telechargement-modeles.cjs").ModeleDuManifeste} ModeleDuManifeste
 * @typedef {import("../types/canaux-des-moteurs").CanauxDesMoteurs} CanauxDesMoteurs
 *
 * @param {object} options
 * @param {import("../types/ipc-du-principal").Recepteur<Omit<CanauxDesMoteurs, "directml:cartes" | "travail:annuler">>} options.ipcMain
 *   le récepteur des IPC, déjà emballé par `main.cjs` ;
 * @param {() => import("./chemins-ressources.cjs").ContexteRessources} options.contexteRessources
 *   le contexte de résolution des ressources de `main.cjs` ;
 * @param {() => { modeles?: ModeleDuManifeste[] }} options.lireManifesteModeles
 *   le manifeste des modèles, rendu par `ipc-modeles.cjs` ;
 * @param {() => import("./telechargement-modeles.cjs").Sondes} options.sondesModeles
 *   les sondes de l'inventaire, rendues par `ipc-modeles.cjs` ;
 * @param {(file: ModeleDuManifeste[], dire?: (etat: import("../types/canaux-des-modeles").ProgressionDesModeles) => void) => Promise<{ ok: boolean, erreur?: string }>} options.telechargerModeles
 *   la file des téléchargements, rendue par `ipc-modeles.cjs` ;
 * @param {() => boolean | null} options.telechargementEnCours
 *   ce qui dit si un téléchargement tourne, rendu par `ipc-modeles.cjs`.
 * @param {{ demander: import("./moteurs-a-part.cjs").Demander }} options.calculs
 *   les six moteurs ONNX, chacun dans son processus.
 * @param {string} [options.ollama]
 *   l'adresse du serveur Ollama : la clé `ollama` de `config.json`, ou `ATTIC_OLLAMA_URL` qui l'emporte
 *   (pièce C4) ; lue par `configuration.cjs`.
 * @param {() => boolean} [options.enAnglais]
 *   ce qui dit si l'interface parle anglais, pour la langue d'un refus.
 */
function installerIpcMoteurs({
  ipcMain, contexteRessources,
  lireManifesteModeles, sondesModeles, telechargerModeles, telechargementEnCours,
  calculs,
  ollama = "http://127.0.0.1:11434",
  enAnglais = () => false,
}) {
  // --- IPC : séparation Demucs en natif (onnxruntime-node) ---
  // onnxruntime-web (WASM) ne peut pas charger ce modèle de 166 Mo ; on l'exécute
  // donc en natif, sans limite mémoire du WASM.
  ipcMain.handle("demucs:separer", async (_event, options) => {
    try {
      // LE MODÈLE NE VIENT PLUS DE LA PAGE (D16-A) : le canal prenait un `modelePath` et l'ouvrait en
      // natif, quel qu'il soit, alors que l'interface ne passait jamais que le modèle embarqué. Voir
      // `electron/chemin-de-modele.cjs`. La page choisit seulement entre quatre et six sources.
      const { canaux, modele6s } = options;
      const cible = modele6s ? "htdemucs_6s.onnx" : "htdemucs_fp16weights.onnx";
      // `resoudreRessource` PLUTÔT QU'UNE LISTE DE CANDIDATS ÉCRITE ICI, et c'est ce qui rend ces
      // poids atteignables du tout. La liste ne contenait pas le dossier inscriptible où le
      // téléchargeur pose ce qu'il a pris : les poids de Demucs n'ayant pas d'adresse, personne ne
      // pouvait les y déposer et le manque ne se voyait pas. Maintenant qu'ils se téléchargent, un
      // installeur sans modèles les aurait cherchés partout sauf là où ils sont.
      const modelePath = resoudreRessource(path.join("oonx", cible), contexteRessources());
      if (!modelePath || !fs.existsSync(modelePath)) {
        // LE CHEMIN CHERCHÉ EST DIT, et non « undefined » : quand aucun candidat n'existait, la
        // variable était vide et le message affichait le mot. Il ne disait donc ni ce qui manque,
        // ni où l'on avait regardé.
        return { ok: false, erreur: `Modèle de séparation introuvable : ${modelePath || `oonx/${cible}`}` };
      }
      const nbStems = modele6s ? 6 : 4;
      const chans = canaux.map((c) => (c instanceof Float32Array ? c : Float32Array.from(c)));
      const stems = await calculs.demander("demucs:separer", { modelePath, canaux: chans, chevauchement: options.chevauchement, nbStems });
      return { ok: true, stems };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });

  // --- IPC : Stable Audio 3 text-to-audio (onnxruntime-node) ---
  ipcMain.handle("stable-audio-3:generer", async (evenement, options) => {
    try {
      const { prompt, seconds, steps, seed, paquet, calcul } = options;
      // DEUX PAQUETS SOUS LE MÊME MOTEUR. « music » est celui du nœud musical, « sfx » celui du
      // bruitage. Le renderer nomme celui qu'il veut, il n'écrit pas de chemin : les racines
      // possibles ne sont connues que d'ici, et elles changent entre le développement et l'installé.
      // ET LE CANAL N'EN PREND PLUS (D16-A) : il acceptait un `modelPath` que l'interface ne passait
      // jamais, et l'ouvrait en natif. Voir `electron/chemin-de-modele.cjs`.
      const cible = paquet === "sfx" ? "stable-audio-3-small-sfx" : "stable-audio-3-small-music";
      const idModele = paquet === "sfx" ? "stable-audio-3-sfx" : "stable-audio-3";
      // `resoudreRessource` PLUTÔT QU'UNE LISTE DE CANDIDATS ÉCRITE ICI : c'est elle qui connaît le
      // dossier inscriptible où les modèles téléchargés se posent, que la liste précédente ignorait.
      // Un paquet pris par la barre d'outils n'y aurait donc jamais été trouvé.
      let modelDir = resoudreRessource(path.join("oonx", cible), contexteRessources());

      // LE PAQUET SE PREND TOUT SEUL À LA PREMIÈRE UTILISATION — demandé par Fabien. La règle écrite
      // en tête de `telechargement-modeles.cjs` était de ne rien prendre sans que l'utilisateur le
      // décide, et elle vaut toujours pour le bouton de la barre d'outils, qui prend tout. Ici le
      // composant vient d'être lancé : l'intention est explicite et porte sur UN paquet, et renvoyer
      // vers un bouton ferait faire deux gestes pour une seule volonté.
      if (!modelDir || !fs.existsSync(modelDir)) {
        const manifeste = lireManifesteModeles();
        const entree = (manifeste.modeles ?? []).find((m) => m.id === idModele && m.source?.url);
        if (!entree) {
          return { ok: false, erreur: `Paquet « ${cible} » introuvable, et absent du manifeste des modèles.` };
        }
        if (telechargementEnCours()) {
          return { ok: false, erreur: "Un téléchargement de modèle est déjà en cours ; relancez quand il sera fini." };
        }
        const pris = await telechargerModeles([entree], (etat) => {
          if (!evenement.sender.isDestroyed()) evenement.sender.send("modeles:progression", etat);
        });
        if (!pris.ok) {
          return { ok: false, erreur: `Le paquet « ${entree.nom} » n'a pas pu être récupéré : ${pris.erreur ?? "annulé"}` };
        }
        modelDir = resoudreRessource(path.join("oonx", cible), contexteRessources());
      }

      if (!modelDir || !fs.existsSync(modelDir)) {
        // PAS DE REPLI SUR L'AUTRE PAQUET : le bruitage rendu par le modèle musical est précisément
        // le défaut qu'on répare ici. Mieux vaut dire ce qui manque que sonner faux sans prévenir.
        return { ok: false, erreur: `Paquet « ${cible} » introuvable, même après téléchargement.` };
      }
      const result = await calculs.demander("stable-audio-3:generer", { prompt, seconds, steps, seed, modelDir, calcul });
      // LE PAQUET EMPLOYÉ REMONTE AVEC LE SON, et le nœud l'affiche. Fabien a écouté un rendu du
      // modèle musical alors que le réglage annonçait celui de bruitage : le processus principal
      // n'avait pas été relancé, donc il ignorait encore le nom du paquet demandé. L'interface
      // promettait ce que le moteur ne faisait pas, et rien ne le disait. Désormais c'est le moteur
      // qui parle, et un décalage se voit à la première exécution.
      return { ok: true, ...result, paquet: cible };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });

  // --- IPC : Audiobox Aesthetics, une tranche de 10 s (onnxruntime-node) ---
  // Le rendu prépare les tranches (mono, 16 kHz) et appelle une fois par tranche, ce qui
  // lui laisse afficher la progression. La session est gardée entre les appels.
  ipcMain.handle("esthetique:noter-tranche", async (_event, options) => {
    try {
      // `resoudreRessource`, COMME SES VOISINS (T10-A) : la liste écrite ici ignorait le dossier où le
      // panneau pose ce qu'il télécharge, et le modèle restait absent une fois pris.
      const cheminModele = resoudreRessource(path.join("oonx", MODELE_ESTHETIQUE), contexteRessources());
      if (!cheminModele || !fs.existsSync(cheminModele)) return { ok: false, modeleAbsent: true, erreur: `Modèle introuvable : oonx/${MODELE_ESTHETIQUE}` };
      const signal = options.signal instanceof Float32Array ? options.signal : Float32Array.from(options.signal);
      const scores = await calculs.demander("esthetique:noter-tranche", { cheminModele, signal, utiles: options.utiles });
      return { ok: true, scores };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });

  // --- IPC : SDXS-512 texte->image (onnxruntime-node) ---
  // Le modèle (~680 Mo, quantifié int8) se prend par le panneau des modèles, qui le pose dans le dossier
  // de l'utilisateur : `resoudreRessource` y cherche d'abord (T10-A). L'utilisateur peut aussi choisir
  // un autre paquet par le réglage « Chemin modèle », pourvu qu'il soit RANGÉ DANS LE DOSSIER DES
  // MODÈLES (D16-A, voir `electron/chemin-de-modele.cjs`) : ce réglage, un graphe reçu le pose, et le
  // dossier qu'il nommait s'ouvrait en natif, où qu'il soit.
  ipcMain.handle("sdxs-image:generer", async (_event, options) => {
    try {
      const { prompt, seed, modelPath: paquetVoulu, calcul } = options;
      let modelDir = resoudreRessource(path.join("oonx", "sdxs-512-texte-image"), contexteRessources());
      if (paquetVoulu) {
        const resolu = resoudreCheminDeModele(paquetVoulu, contexteRessources(), { anglais: enAnglais() });
        if (!resolu.ok) return { ok: false, erreur: resolu.erreur };
        modelDir = resolu.chemin;
      }
      if (!modelDir || !fs.existsSync(modelDir)) {
        return { ok: false, erreur: `Bundle SDXS-512 introuvable : ${modelDir}` };
      }
      const result = await calculs.demander("sdxs-image:generer", { prompt, seed, modelDir, calcul });
      return {
        ok: true, rgba: result.rgba, width: result.width, height: result.height, seed: result.seed,
        texteLuJusqua: result.texteLuJusqua,
      };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });

  // --- IPC : text2midi, les deux passes de « Composer un MIDI » (onnxruntime-node) ---
  // La boucle, le tokeniseur, le décodage contraint et l'écriture du MIDI vivent dans la page : voir
  // `text2midi.cjs`. `ouvrir` prend le paquet à la première utilisation, comme Stable Audio 3.
  const dossierText2midi = (/** @type {keyof typeof PAQUETS_TEXT2MIDI} */ precision) => resoudreRessource(path.join("oonx", PAQUETS_TEXT2MIDI[precision].dossier), contexteRessources());
  ipcMain.handle("text2midi:ouvrir", async (evenement, options) => {
    try {
      const precision = options?.precision === "fp16" ? "fp16" : "fp32";
      const paquet = PAQUETS_TEXT2MIDI[precision];
      let dossier = dossierText2midi(precision);
      if (!dossier || !fs.existsSync(path.join(dossier, "pas.onnx"))) {
        const entree = (lireManifesteModeles().modeles ?? []).find((m) => m.id === paquet.id && m.source?.url);
        if (!entree) return { ok: false, erreur: `Paquet « ${paquet.dossier} » introuvable, et absent du manifeste des modèles.` };
        if (telechargementEnCours()) return { ok: false, erreur: "Un téléchargement de modèle est déjà en cours ; relancez quand il sera fini." };
        const pris = await telechargerModeles([entree], (etat) => {
          if (!evenement.sender.isDestroyed()) evenement.sender.send("modeles:progression", etat);
        });
        if (!pris.ok) return { ok: false, erreur: `Le paquet « ${entree.nom} » n'a pas pu être récupéré : ${pris.erreur ?? "annulé"}` };
        dossier = dossierText2midi(precision);
      }
      if (!dossier || !fs.existsSync(dossier)) return { ok: false, erreur: `Paquet « ${paquet.dossier} » introuvable, même après téléchargement.` };
      const ouvert = await calculs.demander("text2midi:ouvrir", { dossier, precision, calcul: options?.calcul || "auto" });
      return { ok: true, ...ouvert, paquet: paquet.dossier, dossier };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });
  ipcMain.handle("text2midi:encoder", async (_event, options) => {
    try {
      const precision = options?.precision === "fp16" ? "fp16" : "fp32";
      // `text2midi:ouvrir` passe toujours avant, et le dossier y a été trouvé.
      const dossier = /** @type {string} */ (dossierText2midi(precision));
      return { ok: true, ...await calculs.demander("text2midi:encoder", { dossier, precision, calcul: options?.calcul || "auto", ids: options.ids }) };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });
  ipcMain.handle("text2midi:pas", async (_event, options) => {
    try {
      return { ok: true, ...await calculs.demander("text2midi:pas", options) };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });
  ipcMain.handle("text2midi:liberer", async (_event, options) => {
    await calculs.demander("text2midi:liberer", options).catch(() => {});
    return { ok: true };
  });

  // --- IPC : midi-model de SkyTNT, les deux graphes et leurs caches (onnxruntime-node) ---
  // La boucle, le tokeniseur et l'écriture du MIDI vivent dans la page : voir `skytnt.cjs`.
  const dossierSkytnt = () => resoudreRessource(path.join("oonx", PAQUET_SKYTNT.dossier), contexteRessources());
  /** @type {(dossier: string | null) => dossier is string} */
  const paquetSkytntPresent = (dossier) => !!dossier
    && fs.existsSync(path.join(dossier, BASE_SKYTNT)) && fs.existsSync(path.join(dossier, TOKEN_SKYTNT));
  ipcMain.handle("skytnt:ouvrir", async (evenement, _options) => {
    try {
      let dossier = dossierSkytnt();
      if (!paquetSkytntPresent(dossier)) {
        const entree = (lireManifesteModeles().modeles ?? []).find((m) => m.id === PAQUET_SKYTNT.id && m.source?.url);
        if (!entree) return { ok: false, erreur: `Paquet « ${PAQUET_SKYTNT.dossier} » introuvable, et absent du manifeste des modèles.` };
        if (telechargementEnCours()) return { ok: false, erreur: "Un téléchargement de modèle est déjà en cours ; relancez quand il sera fini." };
        const pris = await telechargerModeles([entree], (etat) => {
          if (!evenement.sender.isDestroyed()) evenement.sender.send("modeles:progression", etat);
        });
        if (!pris.ok) return { ok: false, erreur: `Le paquet « ${entree.nom} » n'a pas pu être récupéré : ${pris.erreur ?? "annulé"}` };
        dossier = dossierSkytnt();
      }
      if (!paquetSkytntPresent(dossier)) return { ok: false, erreur: `Paquet « ${PAQUET_SKYTNT.dossier} » introuvable, même après téléchargement.` };
      return { ok: true, ...await calculs.demander("skytnt:ouvrir", { dossier }) };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });
  ipcMain.handle("skytnt:demarrer", async () => {
    try {
      // `skytnt:ouvrir` passe toujours avant, et prend le paquet s'il manque. Sans lui, c'est le moteur qui dit
      // l'absence, et `scripts/lancer-le-paquet.cjs` y lit qu'un processus de calcul s'ouvre dans le paquet.
      return { ok: true, ...await calculs.demander("skytnt:demarrer", { dossier: dossierSkytnt() ?? "" }) };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });
  ipcMain.handle("skytnt:base", async (_event, options) => {
    try {
      return { ok: true, ...await calculs.demander("skytnt:base", options) };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });
  ipcMain.handle("skytnt:token", async (_event, options) => {
    try {
      return { ok: true, ...await calculs.demander("skytnt:token", options) };
    } catch (err) {
      return { ok: false, erreur: String(err && err.message ? err.message : err) };
    }
  });
  ipcMain.handle("skytnt:liberer", async (_event, options) => {
    await calculs.demander("skytnt:liberer", options).catch(() => {});
    return { ok: true };
  });

  // --- IPC : Ollama (LLM local) ---
  // Proxy vers le serveur Ollama local (port 11434) depuis le main process : évite
  // la CSP et le CORS du renderer. fetch global (Node 18+ via Electron).
  // L'ADRESSE VIENT DE LA CONFIGURATION, variable comprise (pièce C4). Le message d'échec la nomme :
  // il disait « :11434 » quelle que fût l'adresse, relevé en préparant la pièce.
  const OLLAMA_BASE = ollama;
  /** @param {any} e */
  function erreurOllama(e) {
    const s = String(e?.cause?.code || e?.message || e);
    if (e?.name === "AbortError") return "Délai dépassé — le premier appel doit charger le modèle en mémoire (plusieurs minutes pour un gros modèle). Augmentez « Délai max » sur le nœud.";
    if (/ECONNREFUSED|ENOTFOUND|fetch failed/i.test(s)) return `Serveur Ollama injoignable sur ${OLLAMA_BASE} (lancez « ollama serve », ou réglez la clé ollama de config.json).`;
    return s;
  }
  ipcMain.handle("ollama:generer", async (_event, options) => {
    // HORS LIGNE STRICT (pièce C7) : un serveur Ollama sur une autre machine n'est pas joint.
    const refus = refusHorsLigne(OLLAMA_BASE, "Ollama");
    if (refus) return { erreur: refus };
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), options?.timeout || 120000);
      // Use /api/chat endpoint (more reliable for newer models like qwen3)
      const r = await fetch(`${OLLAMA_BASE}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: options?.model || "llama3.2",
          messages: [{ role: "user", content: options?.prompt || "" }],
          stream: false,
          think: false,
          options: options?.options || {},
          ...(options?.format ? { format: options.format } : {}),
          // Zéro décharge le modèle aussitôt la réponse rendue : voir `OptsOllama` dans `ollama.ts`.
          ...(typeof options?.keepAlive === "number" ? { keep_alive: options.keepAlive } : {}),
        }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!r.ok) {
        let detail = "";
        try { const b = await r.json(); if (b && b.error) detail = ` — ${b.error}`; } catch {}
        return { erreur: `Ollama HTTP ${r.status}${detail}` };
      }
      const data = await r.json();
      console.log("[attic] Ollama response:", JSON.stringify(data).slice(0, 500));
      // Qwen3 and similar models put reasoning in message.thinking and answer in message.content
      // If content is empty, use thinking as fallback
      const content = (data && data.message && data.message.content) || "";
      const thinking = (data && data.message && data.message.thinking) || "";
      let reponse = content;
      const thinkEnd = content.indexOf("</think>");
      
      if (options && options.thinking) {
        // Node thinking : retourner le raisonnement
        if (thinkEnd !== -1) {
          reponse = content.slice(0, thinkEnd).replace(/<\/?think>/g, "").trim();
        } else if (thinking && thinking.trim()) {
          reponse = thinking.trim();
        } else {
          // Pas de tag : tout est du thinking
          reponse = content.replace(/<\/?think>/g, "").trim();
        }
      } else {
        // Node normal : retourner la reponse (apres  si present
        if (thinkEnd !== -1) {
          reponse = content.slice(thinkEnd + 8).trim();
        } else {
          reponse = content.replace(/<\/?think>/g, "").trim();
        }
      }
      
      if (!reponse) reponse = content.trim() || (data && data.response) || "";
      return { reponse };
    } catch (e) {
      return { erreur: erreurOllama(e) };
    }
  });
  ipcMain.handle("ollama:modeles", async () => {
    const refus = refusHorsLigne(OLLAMA_BASE, "Ollama");
    if (refus) return { erreur: refus };
    try {
      const r = await fetch(`${OLLAMA_BASE}/api/tags`);
      if (!r.ok) return { erreur: `Ollama HTTP ${r.status}` };
      const data = await r.json();
      return { modeles: (data.models || []).map((/** @type {{ name: string }} */ m) => m.name) };
    } catch (e) {
      return { erreur: erreurOllama(e) };
    }
  });

  // --- IPC : Générer une visualisation Songsee depuis un fichier audio ---
  ipcMain.handle("songsee:generer", async (_event, { cheminEntree, options }) => {
    if (!lecturePermise(cheminEntree)) return { ok: false, erreur: `dossier réseau jamais choisi ici : ${cheminEntree}` };
    try {
      const result = await genererSongsee(cheminEntree, options);
      return { ok: true, ...result };
    } catch (err) {
      console.error("[attic] songsee:generer a échoué :", err);
      return { ok: false, erreur: err?.message || String(err) };
    }
  });

  // --- IPC : la chanson locale, planifiée puis rendue ---
  //
  // L'AVANCEMENT REPART VERS LA FENÊTRE QUI A DEMANDÉ, et non vers toutes : deux nœuds qui
  // travaillent en même temps dans deux fenêtres ne doivent pas se raconter l'avancement l'un de
  // l'autre. `event.sender` est celui qui a appelé.
  const { planifier: acestepPlanifier, rendre: acestepRendre } = require("./acestep.cjs");

  /** @type {(event: { sender: import("../types/ipc-du-principal").Page }, phase: string) => (ligne: string) => void} */
  const avancementVers = (event, phase) => (ligne) => {
    if (!event.sender.isDestroyed()) event.sender.send("acestep:progression", { phase, ligne });
  };

  ipcMain.handle("acestep:planifier", async (event, options) => {
    try {
      return await acestepPlanifier(options, avancementVers(event, "planification"), contexteRessources());
    } catch (err) {
      console.error("[attic] acestep:planifier a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  ipcMain.handle("acestep:rendre", async (event, options) => {
    try {
      return await acestepRendre(options, avancementVers(event, "rendu"), contexteRessources());
    } catch (err) {
      console.error("[attic] acestep:rendre a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── OpenUtau.Cli : chanter une mélodie avec la voix CHiAKi ───
  //
  // La voix se prend toute seule à la première utilisation, comme MOSS-Image et FLUX.2 : le
  // composant vient d'être lancé, et son paquet est le seul concerné. Le binaire OpenUtau.Cli, lui,
  // est un outil livré avec l'application ; son absence se dit dans le journal du pont.
  const { rendre: openutauRendre, cheminVoix: cheminVoixOpenUtau } = require("./openutau.cjs");

  ipcMain.handle("openutau:rendre", async (event, options) => {
    try {
      if (!cheminVoixOpenUtau(contexteRessources())) {
        const manifeste = lireManifesteModeles();
        const entree = (manifeste.modeles ?? []).find((m) => m.id === "chiaki" && m.source?.url);
        if (!entree) return { ok: false, journal: "Voix CHiAKi absente du manifeste des modèles." };
        if (telechargementEnCours()) {
          return { ok: false, journal: "Un téléchargement de modèle est déjà en cours ; relancez quand il sera fini." };
        }
        const pris = await telechargerModeles([entree], (etat) => {
          if (!event.sender.isDestroyed()) event.sender.send("modeles:progression", etat);
        });
        if (!pris.ok) return { ok: false, journal: `La voix CHiAKi n'a pas pu être récupérée : ${pris.erreur ?? "annulé"}` };
      }
      return await openutauRendre(options, undefined, contexteRessources());
    } catch (err) {
      console.error("[attic] openutau:rendre a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── audio.cpp : la transcription d'un audio en MIDI ───
  const { transcrire: muscriptorTranscrire } = require("./muscriptor.cjs");

  ipcMain.handle("muscriptor:transcrire", async (event, options) => {
    try {
      const sortie = await muscriptorTranscrire(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("muscriptor:progression", { ligne });
      }, contexteRessources());
      return sortie;
    } catch (err) {
      console.error("[attic] muscriptor:transcrire a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── stable-diffusion.cpp : une image tirée d'un texte, par MOSS-Image ou FLUX.2 [klein] 4B ───
  //
  // LES FICHIERS SE PRENNENT TOUT SEULS À LA PREMIÈRE UTILISATION, comme le paquet de Stable Audio 3
  // et pour la même raison : le composant vient d'être lancé, l'intention est explicite. MOSS-Image
  // tient en QUATRE paquets du manifeste, Klein en deux qui lui sont propres plus le VAE partagé,
  // et seuls ceux qui manquent sont pris.
  const { genererMoss, fichiersManquants: fichiersMossManquants } = require("./sdcpp.cjs");

  ipcMain.handle("sdcpp:moss", async (event, options) => {
    try {
      if (fichiersMossManquants(contexteRessources()).length > 0) {
        const manifeste = lireManifesteModeles();
        const aPrendre = inventaireModeles(manifeste, sondesModeles()).modeles
          .filter((m) => m.noeuds.includes("texte-image-moss") && !m.complet).map((m) => m.id);
        const file = (manifeste.modeles ?? []).filter((m) => aPrendre.includes(m.id) && m.source?.url);
        if (file.length < aPrendre.length) return { ok: false, journal: "Un fichier de MOSS-Image est absent du manifeste des modèles." };
        if (telechargementEnCours()) {
          return { ok: false, journal: "Un téléchargement de modèle est déjà en cours ; relancez quand il sera fini." };
        }
        const pris = await telechargerModeles(file, (etat) => {
          if (!event.sender.isDestroyed()) event.sender.send("modeles:progression", etat);
        });
        if (!pris.ok) return { ok: false, journal: `MOSS-Image n'a pas pu être récupéré : ${pris.erreur ?? "annulé"}` };
      }
      return await genererMoss(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("sdcpp:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] sdcpp:moss a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── stable-diffusion.cpp : FLUX.2 [klein] 4B, un texte et une image de référence ───
  const { genererKlein, fichiersManquants: fichiersKleinManquants } = require("./sdcpp.cjs");

  ipcMain.handle("sdcpp:klein", async (event, options) => {
    try {
      if (fichiersKleinManquants(contexteRessources(), "klein").length > 0) {
        const manifeste = lireManifesteModeles();
        const aPrendre = inventaireModeles(manifeste, sondesModeles()).modeles
          .filter((m) => m.noeuds.includes("texte-image-klein") && !m.complet).map((m) => m.id);
        const file = (manifeste.modeles ?? []).filter((m) => aPrendre.includes(m.id) && m.source?.url);
        if (file.length < aPrendre.length) return { ok: false, journal: "Un fichier de FLUX.2 [klein] est absent du manifeste des modèles." };
        if (telechargementEnCours()) {
          return { ok: false, journal: "Un téléchargement de modèle est déjà en cours ; relancez quand il sera fini." };
        }
        const pris = await telechargerModeles(file, (etat) => {
          if (!event.sender.isDestroyed()) event.sender.send("modeles:progression", etat);
        });
        if (!pris.ok) return { ok: false, journal: `FLUX.2 [klein] n'a pas pu être récupéré : ${pris.erreur ?? "annulé"}` };
      }
      return await genererKlein(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("sdcpp:klein:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] sdcpp:klein a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── audio.cpp : le clonage d'une voix depuis un extrait ───
  //
  // MÊME EXÉCUTABLE, AUTRE FAMILLE, ET DONC AUTRE CANAL D'AVANCEMENT : les deux tâches peuvent
  // tourner en même temps, et mêler leurs lignes de journal dirait n'importe quoi sur les deux.
  // MÊME MODULE, DEUX TÂCHES : le clonage fait dire un texte à une voix, la conversion garde les
  // mots d'un enregistrement et lui donne un autre timbre. Même modèle, donc deux canaux d'avancement
  // distincts, les deux pouvant tourner en même temps.
  const { cloner: chatterboxCloner, convertir: chatterboxConvertir } = require("./chatterbox.cjs");

  ipcMain.handle("chatterbox:convertir", async (event, options) => {
    try {
      return await chatterboxConvertir(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("chatterbox:conversion-progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] chatterbox:convertir a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  ipcMain.handle("chatterbox:cloner", async (event, options) => {
    try {
      return await chatterboxCloner(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("chatterbox:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] chatterbox:cloner a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── audio.cpp : transcrire, par un second moteur que le premier ne remplace pas ───
  const { transcrire: qwen3Transcrire } = require("./qwen3-asr.cjs");

  ipcMain.handle("qwen3asr:transcrire", async (event, options) => {
    try {
      return await qwen3Transcrire(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("qwen3asr:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] qwen3asr:transcrire a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── audio.cpp : les mots d'un enregistrement, et l'instant de chacun ───
  const { transcrire: parakeetTranscrire } = require("./parakeet.cjs");

  ipcMain.handle("parakeet:transcrire", async (event, options) => {
    try {
      return await parakeetTranscrire(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("parakeet:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] parakeet:transcrire a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── audio.cpp : la restauration d'un son abîmé par la compression ───
  const { restaurer: apolloRestaurer } = require("./apollo.cjs");

  ipcMain.handle("apollo:restaurer", async (event, options) => {
    try {
      return await apolloRestaurer(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("apollo:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] apollo:restaurer a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  // ─── audio.cpp : qui parle quand, et où tombe chaque mot ───
  //
  // DEUX CANAUX ET NON UN, pour la raison écrite juste au-dessus : la diarisation d'un entretien et
  // l'alignement d'un texte peuvent tourner côte à côte, et un seul canal d'avancement mêlerait
  // leurs lignes.
  const { diariser: paroleDiariser, aligner: paroleAligner } = require("./parole.cjs");

  ipcMain.handle("parole:diariser", async (event, options) => {
    try {
      return await paroleDiariser(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("parole:diarisation-progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] parole:diariser a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  ipcMain.handle("parole:aligner", async (event, options) => {
    try {
      return await paroleAligner(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("parole:alignement-progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] parole:aligner a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  const { etiqueter: cedEtiqueter } = require("./ced.cjs");

  ipcMain.handle("ced:etiqueter", async (event, options) => {
    try {
      return await cedEtiqueter(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("ced:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] ced:etiqueter a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });

  const { separer: roformerSeparer } = require("./roformer.cjs");

  ipcMain.handle("roformer:separer", async (event, options) => {
    try {
      return await roformerSeparer(options, (ligne) => {
        if (!event.sender.isDestroyed()) event.sender.send("roformer:progression", { ligne });
      }, contexteRessources());
    } catch (err) {
      console.error("[attic] roformer:separer a échoué :", err);
      return { ok: false, journal: err?.message || String(err) };
    }
  });
}

module.exports = { installerIpcMoteurs };

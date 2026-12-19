// scripts/lancer-le-paquet.cjs — Lance l'application construite, et relève ce qu'elle sait faire.
//
// CE QUE CE FICHIER GARDE. La publication construisait l'installeur, comptait ses fichiers et le
// téléversait : l'application construite n'était jamais lancée. Tout ce qui ne se voit qu'à
// l'exécution partait donc sans avoir été vu une seule fois. Un module absent ou une liaison native
// qui ne se charge pas, un préchargement qui échoue en bloc et retire tous les boutons, une page qui
// ne trouve pas `dist/` une fois empaquetée, une ressource cherchée au mauvais endroit : la v3.1.4
// est partie avec un défaut de cette espèce.
//
// CE QU'IL RELÈVE, dans le processus principal du paquet lancé, puis dans sa page :
//   1. chaque paquet que `electron/*.cjs` requiert SE CHARGE, requis pour de bon ; c'est le seul
//      endroit où `electron-updater`, que `main.cjs` requiert dans un `try` muet, dit s'il manque ;
//   2. la fenêtre s'ouvre et la page se monte, depuis `file:` ;
//   3. le préchargement a posé `window.api` ;
//   4. un aller-retour par le pont aboutit ;
//   5. les exemples livrés sont là où l'application les cherche ;
//   6. la version lancée est celle du `package.json` du paquet ;
//   7. l'exécutable construit a coupé ses trois fusibles (`scripts/fusibles-electron.cjs`) ;
//   8. un processus de calcul s'ouvre et charge son moteur (`electron/moteurs-a-part.cjs`) : sans modèle,
//      midi-model répond par sa propre phrase, qu'il ne peut écrire qu'`onnxruntime-node` chargé.
//
// L'EXÉCUTABLE CONSTRUIT SE LANCE PAR UNE COPIE. Son fusible de l'inspecteur est coupé (décision
// D3-B du 2026-12-13) : il n'ouvre plus `--inspect-brk`, et ce relevé ne l'atteindrait plus. Le
// relevé lance donc une copie posée à côté de lui, sur les mêmes ressources, où seul ce fusible est
// rouvert, puis l'efface. L'original n'est pas touché, et l'installeur est déjà construit.
//
// SANS AUCUNE DÉPENDANCE, et c'est voulu. À ce point de la publication, `node_modules` est élagué :
// Playwright n'y est plus, et le réinstaller ajouterait un téléchargement après l'étiquette, soit
// la panne même qui a fait tomber la v5.1.3. Le relevé passe par l'inspecteur de Node, que
// l'exécutable ouvre sur `--inspect-brk=0`, et par le `WebSocket` de Node 22.
//
// ET UN PROCESSUS PRINCIPAL QUI TOMBE AU DÉMARRAGE LE DIT, avec son erreur, au lieu d'ouvrir une
// boîte de dialogue que personne ne lira sur une machine de construction : voir `GUETTER`.
//
// SUR UN PROFIL JETABLE ET HORS LIGNE STRICT. Sans `--user-data-dir`, l'application démarrerait sur
// le profil de l'application installée ; sans `ATTIC_HORS_LIGNE`, un paquet empaqueté irait chercher
// sa mise à jour. Hors ligne, `main.cjs` ne requiert pas `electron-updater` : le point 1 le fait.
//
// Emploi :
//   node scripts/lancer-le-paquet.cjs release/win-unpacked/Attic.exe
//   node scripts/lancer-le-paquet.cjs node_modules/electron/dist/electron.exe --app .
// La seconde forme lance le dépôt lui-même sur son `dist/`, comme `npm run test:electron` : c'est
// elle que l'intégration emploie, pour que cet instrument tourne à chaque branche et non le seul
// jour d'une publication.
"use strict";

const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { modulesRequis } = require("./modules-du-paquet.cjs");
const { fusiblesNonCoupes, copieAvecInspecteur } = require("./fusibles-electron.cjs");

/** Le plancher de `tests-e2e/pont-electron-vivant.spec.ts` : en dessous, le préchargement a échoué. */
const MINIMUM_FONCTIONS = 40;

/** Évaluée DANS LA PAGE du paquet lancé. */
const DANS_LA_PAGE = `(async () => {
  const api = window.api;
  const releve = { montee: !!document.querySelector(".attic-app"), protocole: location.protocol,
    fonctions: api ? Object.keys(api).length : 0, travail: null, exemples: null, calcul: null };
  if (!releve.montee || !api) return releve;
  const dire = (e) => "erreur : " + String((e && e.message) || e);
  releve.travail = await api.obtenirRepertoireTravail().catch(dire);
  releve.exemples = await api.dossierExemples().catch(dire);
  releve.calcul = await api.skytntDemarrer().then((r) => (r.ok ? "ouvert" : r.erreur), dire);
  return releve;
})()`;

/**
 * Évaluée DANS LE PROCESSUS PRINCIPAL du paquet lancé : elle ne voit rien de ce fichier.
 *
 * `process.mainModule` est attendu, l'inspecteur répondant avant que `main.cjs` ne soit chargé.
 */
async function releverDansLePrincipal(noms, delaiMs, dansLaPage) {
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
  const tombe = () => (globalThis.__atticTombe ? `le processus principal est tombé au démarrage : ${globalThis.__atticTombe}` : null);
  const fin = Date.now() + delaiMs;
  while (!process.mainModule && !tombe() && Date.now() < fin) await attendre(50);
  // Un tour de boucle de plus : le module principal existe avant d'avoir fini de se charger.
  await attendre(50);
  if (tombe()) return { erreur: tombe() };
  if (!process.mainModule) return { erreur: "le module principal ne s'est jamais chargé" };
  // Vérifié juste au-dessus : TypeScript ne garde pas cette vérification dans la fonction fléchée.
  const requerir = (nom) => /** @type {NodeJS.Module} */ (process.mainModule).require(nom);
  const { app, BrowserWindow } = requerir("electron");
  // LES PAQUETS SE REQUIÈRENT DEPUIS LA RACINE DE L'APPLICATION, comme `electron/main.cjs` les
  // requiert : le module principal du processus est l'amorce d'Electron, qui ne les voit pas.
  // ET LE CHEMIN RÉSOLU EST RENDU. Mesuré le 2026-12-06 : un Electron empaqueté borne déjà sa
  // recherche à `resources/`, et `adm-zip` déplacé au-dessus du paquet y rend « Cannot find
  // module ». Lancé nu sur un dossier, comme dans l'intégration, il remonte en revanche comme Node :
  // ce relevé refuse donc un module trouvé hors de l'application, quelle que soit la forme lancée.
  const chemins = requerir("path");
  const racine = app.getAppPath();
  const deLApplication = requerir("module").createRequire(chemins.join(racine, "package.json"));
  const modules = {};
  for (const nom of noms) {
    try {
      const resolu = deLApplication.resolve(nom);
      deLApplication(nom);
      const relatif = chemins.relative(racine, resolu);
      modules[nom] = { resolu, dansLePaquet: !relatif.startsWith("..") && !chemins.isAbsolute(relatif) };
    } catch (e) {
      modules[nom] = { erreur: String((e && e.message) || e).split("\n")[0] };
    }
  }
  await app.whenReady();
  let fenetre = null, page = null;
  while (Date.now() < fin && !tombe()) {
    fenetre = BrowserWindow.getAllWindows()[0] || null;
    if (fenetre && !fenetre.webContents.isLoading()) {
      try { page = await fenetre.webContents.executeJavaScript(dansLaPage); } catch (e) { page = { erreur: String((e && e.message) || e) }; }
      if (page && page.montee) break;
    }
    await attendre(200);
  }
  let exemples = 0;
  if (page && typeof page.exemples === "string" && !page.exemples.startsWith("erreur")) {
    try { exemples = requerir("fs").readdirSync(page.exemples).filter((f) => f.endsWith(".json")).length; } catch { exemples = 0; }
  }
  if (tombe()) return { erreur: tombe() };
  return {
    modules, page, exemples, fenetre: !!fenetre, adresse: fenetre ? fenetre.webContents.getURL() : null,
    // `resourcesPath` est le `process` d'Electron, où cette fonction s'évalue ; ce fichier n'a que
    // celui de Node.
    empaquete: app.isPackaged, version: app.getVersion(),
    ressources: /** @type {NodeJS.Process & { resourcesPath?: string }} */ (process).resourcesPath,
  };
}

/**
 * Évaluée dans le processus principal AVANT qu'il ne charge l'application : elle retient la première
 * erreur que personne n'attrape.
 *
 * SANS ELLE, UN PROCESSUS PRINCIPAL QUI TOMBE AU DÉMARRAGE NE DIT RIEN. Mesuré le 2026-12-06, un
 * fichier voisin retiré du paquet : Electron ouvre une boîte de dialogue qui bloque le fil, rien
 * n'arrive sur la sortie, et l'inspecteur cesse de répondre. Le relevé n'apprenait que « sans
 * réponse », après tout son délai. Electron n'ouvre cette boîte que si personne d'autre n'écoute
 * `uncaughtException` : écouter suffit à la retenir, et l'erreur revient avec son texte.
 */
const GUETTER = `process.on("uncaughtException", (e) => {
  globalThis.__atticTombe = globalThis.__atticTombe || String((e && e.stack) || e).split("\\n").slice(0, 4).join(" | ");
}); true`;

/**
 * Ce que le relevé a de fautif, en phrases. Vide : le paquet a démarré et sait ce qu'on attend.
 *
 * @param attendu `noms`, les paquets à charger ; `version`, celle du `package.json` du paquet ;
 *                `empaquete`, vrai quand c'est l'exécutable construit qu'on lance.
 */
function juger(releve, attendu) {
  if (!releve || releve.erreur) return [`le relevé n'a pas abouti : ${releve ? releve.erreur : "rien n'est revenu"}`];
  const problemes = [];
  for (const nom of attendu.noms) {
    const sort = releve.modules ? releve.modules[nom] : undefined;
    if (!sort) problemes.push(`${nom} : non éprouvé`);
    else if (sort.erreur) problemes.push(`${nom} ne se charge pas dans le paquet : ${sort.erreur}`);
    else if (!sort.dansLePaquet) problemes.push(`${nom} se charge hors du paquet, depuis ${sort.resolu}`);
  }
  if (attendu.empaquete && !releve.empaquete) problemes.push("l'exécutable lancé ne se tient pas pour empaqueté");
  if (releve.version !== attendu.version) {
    problemes.push(`la version lancée est ${releve.version}, celle du paquet est ${attendu.version}`);
  }
  const page = releve.page;
  if (!releve.fenetre) return [...problemes, "aucune fenêtre ne s'est ouverte"];
  if (!page || page.erreur || !page.montee) {
    return [...problemes, `la page ne s'est pas montée (${releve.adresse ?? "sans adresse"})${page && page.erreur ? ` : ${page.erreur}` : ""}`];
  }
  if (page.protocole !== "file:") problemes.push(`la page vient de « ${page.protocole} » et non de « file: »`);
  if (!(page.fonctions > MINIMUM_FONCTIONS)) {
    problemes.push(`window.api porte ${page.fonctions} fonction(s), il en faut plus de ${MINIMUM_FONCTIONS} : le préchargement a échoué`);
  }
  if (typeof page.travail !== "string" || !page.travail || page.travail.startsWith("erreur")) {
    problemes.push(`l'aller-retour par le pont n'a pas rendu de dossier de travail : ${JSON.stringify(page.travail)}`);
  }
  if (typeof page.exemples !== "string" || page.exemples.startsWith("erreur")) {
    problemes.push(`le dossier des exemples livrés est introuvable : ${JSON.stringify(page.exemples)}`);
  } else if (!(releve.exemples > 0)) {
    problemes.push(`le dossier des exemples livrés est vide : ${page.exemples}`);
  }
  if (!/^(?:ouvert$|Paquet midi-model introuvable)/.test(page.calcul)) {
    problemes.push(`le processus de calcul de midi-model n'a pas répondu : ${JSON.stringify(page.calcul)}`);
  }
  return problemes;
}

/** Ce que les fusibles restés ouverts de l'exécutable construit ont de fautif, en phrases. */
function jugerFusibles(nonCoupes) {
  return nonCoupes.map((nom) => `le fusible « ${nom} » de l'exécutable n'est pas coupé (build.electronFuses de package.json)`);
}

/** L'adresse de l'inspecteur, lue dans ce que l'exécutable écrit en démarrant. */
function adresseInspecteur(texte) {
  return /Debugger listening on (ws:\/\/\S+)/.exec(texte)?.[1] ?? null;
}

/**
 * Les arguments de l'exécutable. L'inspecteur d'abord : Electron le lit avant le chemin de l'application.
 *
 * `--inspect-brk` et non `--inspect` : le processus attend alors qu'on le relâche, ce qui laisse le
 * temps de poser le guetteur d'erreurs avant que l'application ne se charge.
 */
function argumentsDeLancement({ app, profil, sansBacASable }) {
  return ["--inspect-brk=0", ...(app ? [app] : []), `--user-data-dir=${profil}`, ...(sansBacASable ? ["--no-sandbox"] : [])];
}

/** Une session sur l'inspecteur du processus : `envoyer(methode, parametres, delaiMs)` et `fermer()`. */
function ouvrirInspecteur(adresse) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(adresse);
    const attentes = new Map();
    const evenements = [];
    const guetteurs = [];
    let rang = 0;
    const session = {
      /** Le premier événement de ce nom, déjà reçu ou à venir. */
      evenement(method, delaiMs) {
        const deja = evenements.findIndex((e) => e.method === method);
        if (deja >= 0) return Promise.resolve(evenements.splice(deja, 1)[0]);
        return new Promise((oui, non) => {
          const guetteur = { method, oui, garde: setTimeout(() => {
            guetteurs.splice(guetteurs.indexOf(guetteur), 1);
            non(new Error(`l'événement ${method} n'est pas venu en ${delaiMs} ms`));
          }, delaiMs) };
          guetteurs.push(guetteur);
        });
      },
      envoyer(method, params, delaiMs) {
        return new Promise((oui, non) => {
          const id = ++rang;
          const garde = setTimeout(() => {
            attentes.delete(id);
            non(new Error(`sans réponse de l'inspecteur à ${method} après ${delaiMs} ms`));
          }, delaiMs);
          attentes.set(id, { oui, non, garde });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      fermer() { try { ws.close(); } catch { /* déjà fermé */ } },
    };
    ws.addEventListener("open", () => resolve(session));
    ws.addEventListener("error", () => reject(new Error("la connexion à l'inspecteur a échoué")));
    ws.addEventListener("close", () => {
      for (const { non, garde } of attentes.values()) { clearTimeout(garde); non(new Error("l'inspecteur s'est fermé")); }
      attentes.clear();
    });
    ws.addEventListener("message", (evenement) => {
      const message = JSON.parse(String(evenement.data));
      if (message.method) {
        const i = guetteurs.findIndex((g) => g.method === message.method);
        if (i < 0) { evenements.push(message); return; }
        const [guetteur] = guetteurs.splice(i, 1);
        clearTimeout(guetteur.garde);
        guetteur.oui(message);
        return;
      }
      const attente = attentes.get(message.id);
      if (!attente) return;
      attentes.delete(message.id);
      clearTimeout(attente.garde);
      if (message.error) attente.non(new Error(message.error.message));
      else attente.oui(message.result);
    });
  });
}

/** Une évaluation dans le processus inspecté, sa valeur rendue telle quelle. */
async function evaluer(session, expression, delaiMs) {
  const { result, exceptionDetails } = await session.envoyer("Runtime.evaluate",
    { expression, awaitPromise: true, returnByValue: true }, delaiMs);
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

/**
 * Lance l'exécutable, relève, ferme, et rend `{ releve, problemes, journal }`.
 *
 * @param {object} options
 * @param {string} options.executable  le binaire construit, ou celui d'Electron avec `app` ;
 * @param {string | null} [options.app]  la racine de l'application quand on lance le binaire
 *   d'Electron nu ;
 * @param {number} [options.delaiMs]  le temps laissé au paquet pour démarrer et monter sa page ;
 * @param {boolean} [options.sansBacASable]
 */
async function lancer({ executable, app = null, delaiMs = 120000, sansBacASable = false }) {
  if (typeof WebSocket !== "function") throw new Error("ce script demande le WebSocket de Node 22 ou plus");
  const dossierApp = app ? path.resolve(app) : path.join(path.dirname(path.resolve(executable)), "resources", "app");
  const declare = JSON.parse(fs.readFileSync(path.join(dossierApp, "package.json"), "utf8"));
  const noms = modulesRequis(path.dirname(path.join(dossierApp, declare.main))).paquets;
  // L'EXÉCUTABLE CONSTRUIT : ses fusibles se jugent sur lui, et c'est sa copie qui se lance (voir
  // l'en-tête). Le binaire d'Electron nu, lancé sur le dépôt, garde les siens ouverts et se lance tel quel.
  let fusibles = [], copie = null;
  if (!app) {
    const octets = fs.readFileSync(path.resolve(executable));
    fusibles = jugerFusibles(fusiblesNonCoupes(octets));
    copie = copieAvecInspecteur(path.resolve(executable), octets);
  }
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "attic-paquet-"));
  // L'ENVIRONNEMENT EST NETTOYÉ DE CE QUI CHANGERAIT LA NATURE DU LANCEMENT : `ELECTRON_RUN_AS_NODE`
  // ferait de l'exécutable un simple Node, `NODE_OPTIONS` porte le tas de la construction, et
  // `NODE_ENV=development` ferait chercher un serveur au lieu de `dist/`.
  const env = { ...process.env, ATTIC_HORS_LIGNE: "1" };
  for (const cle of ["ELECTRON_RUN_AS_NODE", "NODE_OPTIONS", "NODE_ENV"]) delete env[cle];
  const enfant = spawn(copie ?? path.resolve(executable), argumentsDeLancement({ app: app ? dossierApp : null, profil, sansBacASable }),
    { env, stdio: ["ignore", "pipe", "pipe"] });
  let journal = "";
  const sorti = new Promise((r) => {
    enfant.on("exit", (code) => r(code));
    enfant.on("error", (e) => { journal += `\n${e.message}`; r(-1); });
  });
  enfant.stdout.on("data", (d) => { journal += d; });
  enfant.stderr.on("data", (d) => { journal += d; });
  const fin = Date.now() + delaiMs;
  let releve = null;
  try {
    let adresse = null, parti = false;
    sorti.then(() => { parti = true; });
    while (!adresse && !parti && Date.now() < fin) {
      await new Promise((r) => setTimeout(r, 100));
      adresse = adresseInspecteur(journal);
    }
    if (!adresse) {
      releve = { erreur: parti ? "l'exécutable est sorti avant d'ouvrir son inspecteur" : "l'inspecteur ne s'est pas ouvert" };
    } else {
      const session = await ouvrirInspecteur(adresse);
      try {
        // LE GUETTEUR SE POSE À L'ARRÊT DE LA PREMIÈRE LIGNE. Mesuré par une sonde : tant que le
        // processus attend d'être relâché, l'inspecteur n'évalue rien ; relâché, il s'arrête sur
        // « Break on start », avant que l'application ne requière quoi que ce soit. À l'arrêt,
        // `Runtime.evaluate` qui attend une promesse ne répond pas : c'est l'évaluation sur le cadre
        // d'appel qui répond. Le débogueur est ensuite congédié, pour qu'aucun autre arrêt n'ait lieu.
        await session.envoyer("Debugger.enable", {}, 10000);
        await session.envoyer("Runtime.runIfWaitingForDebugger", {}, 10000);
        const arret = await session.evenement("Debugger.paused", Math.max(5000, Math.min(30000, fin - Date.now())));
        const pose = await session.envoyer("Debugger.evaluateOnCallFrame",
          { callFrameId: arret.params.callFrames[0].callFrameId, expression: GUETTER }, 10000);
        if (pose.exceptionDetails) throw new Error(`le guetteur d'erreurs n'a pas pu se poser : ${pose.exceptionDetails.text}`);
        await session.envoyer("Debugger.resume", {}, 10000);
        await session.envoyer("Debugger.disable", {}, 10000);
        const expression = `(${releverDansLePrincipal.toString()})(${JSON.stringify(noms)}, ${Math.max(1000, fin - Date.now())}, ${JSON.stringify(DANS_LA_PAGE)})`;
        releve = await evaluer(session, expression, Math.max(2000, fin - Date.now() + 5000));
        // `app.exit` et non `app.quit` : la fermeture ordinaire demande à la page d'enregistrer d'abord.
        await evaluer(session, 'process.mainModule.require("electron").app.exit(0)', 5000).catch(() => {});
      } catch (e) {
        releve = releve ?? { erreur: e.message };
      } finally {
        session.fermer();
      }
    }
  } finally {
    if (await Promise.race([sorti, new Promise((r) => setTimeout(() => r("vivant"), 10000))]) === "vivant") enfant.kill();
    await sorti;
    for (let essai = 0; essai < 20; essai++) {
      try { fs.rmSync(profil, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 250)); }
    }
    // LA COPIE S'EFFACE, et ses derniers processus peuvent la tenir encore un instant.
    for (let essai = 0; copie && essai < 40; essai++) {
      try { fs.rmSync(copie, { force: true }); copie = null; } catch { await new Promise((r) => setTimeout(r, 250)); }
    }
    if (copie) console.error(`[lancement] la copie de contrôle n'a pas pu être effacée : ${copie}`);
  }
  const problemes = [...fusibles, ...juger(releve, { noms, version: declare.version, empaquete: !app })];
  return { releve, problemes, journal, noms };
}

module.exports = { juger, jugerFusibles, adresseInspecteur, argumentsDeLancement, lancer, MINIMUM_FONCTIONS };

if (require.main === module) {
  const args = process.argv.slice(2);
  const option = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : null; };
  const executable = args[0] && !args[0].startsWith("--") ? args[0] : null;
  if (!executable || !fs.existsSync(executable)) {
    console.error("Usage : node scripts/lancer-le-paquet.cjs <exécutable> [--app <racine>] [--delai <secondes>] [--sans-bac-a-sable]");
    if (executable) console.error(`Exécutable introuvable : ${executable}`);
    process.exit(2);
  }
  lancer({
    executable, app: option("--app"), sansBacASable: args.includes("--sans-bac-a-sable"),
    delaiMs: Number(option("--delai") ?? 120) * 1000,
  }).then(({ releve, problemes, journal, noms }) => {
    if (problemes.length) {
      console.error(`[lancement] ${problemes.length} problème(s) au lancement de ${executable} :`);
      for (const p of problemes) console.error(`  - ${p}`);
      console.error("[lancement] fin du journal de l'application :");
      console.error(journal.split("\n").slice(-40).join("\n"));
      process.exit(1);
    }
    console.log(`[lancement] ${executable} ${releve.version}${releve.empaquete ? ", empaqueté, ses trois fusibles coupés" : ""} : `
      + `${noms.length} paquet(s) chargé(s) (${noms.join(", ")}), page montée depuis ${releve.page.protocole}, `
      + `${releve.page.fonctions} fonctions sur le pont, ${releve.exemples} exemple(s) sous ${releve.page.exemples}.`);
  }).catch((e) => {
    console.error(`[lancement] ${e.stack || e}`);
    process.exit(1);
  });
}

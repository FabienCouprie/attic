// electron/extraire-archive.cjs — Déplier l'archive d'un modèle sans figer la fenêtre (D30-A).
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-13 DANS ELECTRON 43 ═══
//
// L'extraction tournait dans le processus principal, avec adm-zip, entrée après entrée, de façon
// synchrone. Une archive de 450 Mo en six entrées, faite comme un modèle (des poids, presque
// incompressibles), a tenu le principal 37,4 s d'un seul tenant. Un principal ainsi tenu, mesuré par
// une boucle volontaire : Windows dit la fenêtre « ne répond pas » au bout de 5 s, et chaque appel de
// la page au principal attend la fin. Dix-sept modèles s'installent depuis une archive ; celle de
// stable-audio-3-sfx pèse 1,50 Go, et l'une de ses entrées fait à elle seule 921 Mo. Rendre la main
// entre deux entrées n'aurait donc pas suffi : c'est pourquoi l'extraction part dans un FIL.
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU 2026-12-13 (D30-A) ═══
//
// Le travail est le même qu'avant, mais il tourne dans un fil (`worker_threads`)
// que ce module lance sur lui-même : même adm-zip, même refus d'une entrée qui sort du dossier, même
// message, et chaque entrée lue puis écrite par nous, jamais par `extractAllTo` (voir
// `extraire-node-zip.cjs`). Le principal reste libre ; il reçoit l'avancement après chaque entrée
// posée, et la page le montre.
//
// CE QUI N'A PAS CHANGÉ : une annulation demandée pendant l'extraction ne l'interrompt pas. Elle prend
// effet après elle, entre deux modèles, comme avant. Le fil n'a pas été éprouvé dans une construction
// en asar : l'exe publié est déplié (`release.yml` pose `asar = false`).
"use strict";

const path = require("path");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

/** La marque du fil, pour qu'un autre fil qui requerrait ce module n'y déplie rien. */
const MARQUE = "attic:extraire-archive";

/**
 * Le chemin où poser une entrée, ou `null` si elle sortirait du dossier.
 *
 * @param {string} dossier
 * @param {string} nom
 */
function cibleDansLeDossier(dossier, nom) {
  const cible = path.resolve(dossier, nom);
  return cible.startsWith(path.resolve(dossier) + path.sep) ? cible : null;
}

/** @typedef {{ fait: number, nombre: number, octets: number, total: number }} Avancement */
/** Ce qu'on lit d'une entrée d'adm-zip. @typedef {{ isDirectory: boolean, entryName: string, header?: { size?: number }, getData(): Buffer }} Entree */

/**
 * Déplie l'archive dans le dossier, entrée par entrée, et dit chaque entrée posée. C'est la boucle
 * qui tournait dans `ipc-modeles.cjs`. Elle tourne dans le fil ; `fs` et `AdmZip` sont injectés pour
 * que les cas l'éprouvent sur une fausse archive.
 *
 * @param {{ zip: string, dossier: string }} archive
 * @param {(avancement: Avancement) => void} [dire]
 * @param {{ fs?: typeof import("fs"), AdmZip?: new (zip: string) => { getEntries(): Entree[] } }} [injectes]
 */
function deplier({ zip, dossier }, dire = () => {}, { fs = require("fs"), AdmZip = require("adm-zip") } = {}) {
  const entrees = new AdmZip(zip).getEntries().filter((e) => !e.isDirectory);
  const total = entrees.reduce((s, e) => s + (e.header?.size || 0), 0);
  let octets = 0;
  entrees.forEach((entree, i) => {
    const cible = cibleDansLeDossier(dossier, entree.entryName);
    if (!cible) throw new Error(`Chemin hors du dossier : ${entree.entryName}`);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, entree.getData());
    octets += entree.header?.size || 0;
    dire({ fait: i + 1, nombre: entrees.length, octets, total });
  });
  return { entrees: entrees.length, octets };
}

/**
 * Déplie l'archive `zip` dans `dossier`, dans un fil. Rend une promesse tenue quand tout est posé,
 * rompue au premier échec, avec le message du fil. `surAvancement` reçoit `{ fait, nombre, octets,
 * total }` après chaque entrée.
 *
 * @param {string} zip
 * @param {string} dossier
 * @param {{ surAvancement?: (avancement: Avancement) => void, creerFil?: (fichier: string, options: import("worker_threads").WorkerOptions) => import("worker_threads").Worker }} [options]
 */
function extraireArchive(zip, dossier, { surAvancement = () => {}, creerFil = (f, o) => new Worker(f, o) } = {}) {
  return new Promise((tenir, rompre) => {
    let fini = false;
    const conclure = (/** @type {() => void} */ f) => { if (!fini) { fini = true; f(); } };
    const fil = creerFil(__filename, { workerData: { marque: MARQUE, zip, dossier } });
    fil.on("message", (m) => {
      if (m && m.avancement) { try { surAvancement(m.avancement); } catch { /* l'avancement ne rompt rien */ } }
      else if (m && m.fini) conclure(() => tenir(m.fini));
      else if (m && m.erreur) conclure(() => rompre(new Error(m.erreur)));
    });
    fil.on("error", (e) => conclure(() => rompre(e)));
    fil.on("exit", (code) => conclure(() => rompre(new Error(`l'extraction s'est arrêtée sans finir (code ${code})`))));
  });
}

// ─── Le fil ───
// Hors du fil principal, `parentPort` n'est jamais `null` : les transtypages le disent à TypeScript.
if (!isMainThread && workerData && workerData.marque === MARQUE) {
  try {
    const fini = deplier(workerData, (avancement) => /** @type {import("worker_threads").MessagePort} */ (parentPort).postMessage({ avancement }));
    /** @type {import("worker_threads").MessagePort} */ (parentPort).postMessage({ fini });
  } catch (e) {
    /** @type {import("worker_threads").MessagePort} */ (parentPort).postMessage({ erreur: String(e && e.message ? e.message : e) });
  }
}

module.exports = { extraireArchive, deplier, cibleDansLeDossier, MARQUE };

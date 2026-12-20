// plugins/arret-des-travaux.test.ts — « Arrêter » demande vraiment la mort du processus enfant.
//
// ═══ LE DÉFAUT, RELEVÉ LE 2026-10-26 ═══
//
// Douze canaux de progression, un seul canal d'annulation, aucun `.kill(` dans `electron/`. Le
// nœud s'arrêtait, le binaire continuait : la carte graphique restait occupée et l'ordonnanceur
// attendait la fin d'un travail que personne n'avait plus demandé.
//
// ═══ CE QUE CES CAS TIENNENT ═══
//
// LA MOITIÉ FRAGILE EST LA DURÉE DE L'ABONNEMENT. Un écouteur laissé derrière soi tuerait le
// travail SUIVANT au premier arrêt demandé, puisque le registre du principal ne distingue pas
// lequel tourne — une panne qui n'apparaîtrait qu'au deuxième run, et qu'on imputerait au nœud.
//
// ET LE DERNIER CAS N'ÉPROUVE PAS CE MODULE MAIS SES APPELANTS : il recalcule, depuis
// `electron/`, quels nœuds lancent un travail, et refuse qu'un seul d'entre eux n'ait pas de
// chemin vers l'arrêt. C'est le garde qu'un nœud neuf traversera sans qu'on y pense.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { resolve } from "path";

import { arreterLesTravauxAuSignal, couperAuSignal } from "./arret-des-travaux";

const RACINE = resolve(__dirname, "../..");

describe("l'arrêt des travaux", () => {
  let appels = 0;

  beforeEach(() => {
    appels = 0;
    (globalThis as unknown as { api?: unknown }).api = {
      travauxAnnuler: () => { appels += 1; return Promise.resolve({ ok: true, tues: 1 }); },
    };
  });
  afterEach(() => { delete (globalThis as unknown as { api?: unknown }).api; });

  it("NE DEMANDE RIEN TANT QUE RIEN N'EST ARRÊTÉ", () => {
    const c = new AbortController();
    arreterLesTravauxAuSignal(c.signal);
    expect(appels).toBe(0);
  });

  it("DEMANDE LA MORT DÈS QUE LE SIGNAL TOMBE, sans attendre une ligne d'avancement", () => {
    const c = new AbortController();
    arreterLesTravauxAuSignal(c.signal);
    c.abort();
    expect(appels).toBe(1);
  });

  it("ET SUR UN SIGNAL DÉJÀ TOMBÉ, puisque `addEventListener` ne rappellerait jamais", () => {
    const c = new AbortController();
    c.abort();
    arreterLesTravauxAuSignal(c.signal);
    expect(appels, "l'arrêt arrivé avant l'abonnement est perdu").toBe(1);
  });

  it("NE DEMANDE PLUS RIEN APRÈS LE DÉBRANCHEMENT, et c'est la moitié qui peut se tromper", () => {
    const c = new AbortController();
    const lacher = arreterLesTravauxAuSignal(c.signal);
    lacher();
    c.abort();
    expect(appels, "le travail SUIVANT serait tué par cet arrêt-ci").toBe(0);
  });

  it("NE DEMANDE RIEN SANS SIGNAL, et ne lève pas", () => {
    expect(() => arreterLesTravauxAuSignal(undefined)()).not.toThrow();
    expect(appels).toBe(0);
  });

  it("NE LÈVE PAS HORS APPLICATION, où il n'y a pas de pont", () => {
    delete (globalThis as unknown as { api?: unknown }).api;
    const c = new AbortController();
    const lacher = arreterLesTravauxAuSignal(c.signal);
    expect(() => c.abort()).not.toThrow();
    expect(() => lacher()).not.toThrow();
  });

  it("LE TRAVAIL D'UN SEUL APPEL SE COUPE PENDANT QU'IL DURE, ET PLUS APRÈS", async () => {
    const c = new AbortController();
    let finir: (v: string) => void = () => {};
    const rendu = couperAuSignal(c.signal, () => new Promise<string>((r) => { finir = r; }));
    c.abort();
    expect(appels).toBe(1);
    finir("coupé");
    expect(await rendu).toBe("coupé");

    const apres = new AbortController();
    expect(await couperAuSignal(apres.signal, async () => "fini")).toBe("fini");
    apres.abort();
    expect(appels, "le travail SUIVANT serait tué par cet arrêt-ci").toBe(1);
  });

  it("ET NE SE LANCE PAS QUAND L'ARRÊT EST DÉJÀ TOMBÉ : un calcul partirait pour personne", async () => {
    const c = new AbortController();
    c.abort();
    let lance = false;
    await expect(couperAuSignal(c.signal, async () => { lance = true; })).rejects.toThrow(/annul/);
    expect(lance).toBe(false);
  });

  it("DEMANDE UNE SEULE FOIS, un signal ne tombant qu'une fois", () => {
    const c = new AbortController();
    arreterLesTravauxAuSignal(c.signal);
    c.abort();
    c.abort();
    expect(appels).toBe(1);
  });
});

// ═══ LE GARDE DES APPELANTS ═══
//
// IL RECALCULE LA LISTE PLUTÔT QUE DE LA PORTER. Une liste écrite à la main vieillit en silence :
// c'est l'inverse de ce qu'on veut d'un garde censé rattraper le nœud de demain. La chaîne se
// remonte donc depuis le registre lui-même.

const DOSSIER_ELECTRON = resolve(RACINE, "electron");
const DOSSIER_PLUGINS = resolve(RACINE, "src/plugins");

const lireElectron = (f: string) => readFileSync(resolve(DOSSIER_ELECTRON, f), "utf8");
const cjs = readdirSync(DOSSIER_ELECTRON).filter((f) => f.endsWith(".cjs") && f !== "preload.cjs");

/**
 * Les modules du principal qui mènent à un processus enfant.
 *
 * PAR FERMETURE ET NON PAR LISTE : `travaux.cjs` est pris par quatre modules, et sept autres
 * passent par l'un d'eux — les sept familles d'audio.cpp partagent le lanceur de `muscriptor.cjs`.
 */
function modulesDeTravail(): Set<string> {
  const atteints = new Set<string>(["travaux.cjs"]);
  for (let tour = 0; tour < cjs.length; tour++) {
    let neuf = false;
    for (const f of cjs) {
      if (atteints.has(f)) continue;
      const t = lireElectron(f);
      if ([...atteints].some((a) => t.includes(`require("./${a}")`))) { atteints.add(f); neuf = true; }
    }
    if (!neuf) break;
  }
  atteints.delete("travaux.cjs");
  return atteints;
}

/** Les noms locaux qu'un fichier tire d'un `require` de module de travail. */
function nomsImportes(texte: string, travail: Set<string>): string[] {
  const noms: string[] = [];
  for (const m of texte.matchAll(/const \{([^}]+)\} = require\("\.\/([^"]+)"\)/g)) {
    if (!travail.has(m[2])) continue;
    for (const part of m[1].split(",")) {
      // `a` ou `a: b` — c'est le nom LOCAL qui apparaîtra dans le corps du gestionnaire.
      const nom = part.includes(":") ? part.split(":")[1] : part;
      if (nom.trim()) noms.push(nom.trim());
    }
  }
  return noms;
}

/**
 * Où se ferme le gestionnaire, dans le texte qui suit son `ipcMain.handle(` : l'indice de la
 * parenthèse qui ferme l'appel, comptée hors des chaînes et des commentaires. La découpe est celle
 * d'`electron/fichiers-entiers-ipc.test.ts`.
 *
 * LA TÊTE VALAIT LES 1 800 CARACTÈRES D'APRÈS, quoi qu'il y eût, et elle se trompait dans les deux
 * sens, relevé le 2026-11-08 :
 *   · ELLE DÉBORDAIT SUR CE QUI SUIT. `main.cjs` venait de prendre l'appel `installerIpcScripts(...)`
 *     juste après `node:selectionner-zip`. Comme `ipc-scripts.cjs` mène à `travaux.cjs`, ce canal est
 *     passé pour un lanceur, et `gestion-nodes.ts` pour un nœud qu'« Arrêter » ne tuerait pas.
 *   · ELLE S'ARRÊTAIT AVANT LA FIN. Le `inscrireTravail` de `python:executer` tombe à 1 893
 *     caractères : ce canal n'a jamais été vu, et `python-processor.ts` n'était pas gardé. Celui de
 *     `julia:executer` tombait à 1 716, et le cran d'indentation pris en entrant dans un module lui
 *     avait déjà coûté 76 caractères de marge.
 * Le gestionnaire est donc lu en entier, et rien au-delà. Sur l'arbre du jour, cela ajoute
 * `python:executer` et retire `node:selectionner-zip`, sans rien changer d'autre.
 */
function finDuGestionnaire(corps: string): number {
  let profondeur = 1;
  for (let i = 0; i < corps.length; i++) {
    const c = corps[i];
    if (c === "/" && corps[i + 1] === "/") { i = corps.indexOf("\n", i); if (i < 0) break; continue; }
    if (c === "/" && corps[i + 1] === "*") { i = corps.indexOf("*/", i + 2); if (i < 0) break; i++; continue; }
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < corps.length && corps[i] !== c; i++) if (corps[i] === "\\") i++;
      continue;
    }
    if (c === "(") profondeur++;
    else if (c === ")" && --profondeur === 0) return i;
  }
  return corps.length;
}

/** Les canaux IPC dont le gestionnaire mène à un enfant. */
function canauxDeTravail(): string[] {
  const travail = modulesDeTravail();
  const trouves = new Set<string>();
  for (const f of cjs) {
    const texte = lireElectron(f);
    const noms = nomsImportes(texte, travail);
    // `python:executer` et `julia:executer` engendrent DANS LEUR MODULE, `ipc-scripts.cjs` : leur
    // gestionnaire ne cite aucun module de travail, mais appelle `execFile` et `inscrireTravail`
    // lui-même. Les sept moteurs ONNX, eux, sont demandés à leur processus par `calculs.demander`.
    const morceaux = texte.split(/ipcMain\.handle\(/).slice(1);
    for (const corps of morceaux) {
      const nom = /^\s*["']([^"']+)["']/.exec(corps)?.[1];
      if (!nom) continue;
      const propre = corps.slice(0, finDuGestionnaire(corps));
      if (noms.some((n) => new RegExp(`\\b${n}\\(`).test(propre)) || /inscrireTravail|calculs\.demander/.test(propre)) {
        trouves.add(nom);
      }
    }
  }
  return [...trouves].sort();
}

/** Le nom de la méthode du préchargement qui invoque tel canal. */
function methodesDuPont(canaux: string[]): Map<string, string> {
  const preload = lireElectron("preload.cjs");
  const par = new Map<string, string>();
  for (const m of preload.matchAll(/([a-zA-Z0-9_]+): *\([^)]*\) *=> *ipcRenderer\.invoke\("([^"]+)"/g)) {
    if (canaux.includes(m[2])) par.set(m[2], m[1]);
  }
  return par;
}

const plugins = readdirSync(DOSSIER_PLUGINS)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => ({ fichier: f, texte: readFileSync(resolve(DOSSIER_PLUGINS, f), "utf8") }));

/**
 * Les relais exportés par un module de nœud : une fonction exportée qui appelle le relais commun.
 *
 * `chanson-locale.ts` ET `chanson-variantes.ts` PASSENT PAR LÀ, et c'est la raison de ce détour :
 * ils ne citent ni le relais ni l'arrêt, mais appellent `suivre` de `chanson-aides.ts`, qui fait
 * les deux. Un garde qui ne saurait pas franchir ce saut les dénoncerait à tort.
 */
function relaisExportes(): Map<string, string[]> {
  const par = new Map<string, string[]>();
  for (const { fichier, texte } of plugins) {
    const noms: string[] = [];
    for (const m of texte.matchAll(/export function ([a-zA-Z0-9_]+)\(/g)) {
      const apres = texte.slice(m.index ?? 0, (m.index ?? 0) + 400);
      if (/relayerProgression/.test(apres)) noms.push(m[1]);
    }
    if (noms.length) par.set(fichier.replace(/\.ts$/, ""), noms);
  }
  return par;
}

/**
 * Un module arrange-t-il l'arrêt, directement ou par un relais importé ?
 *
 * `relayerProgression` VAUT PREUVE, ET C'EST UNE DETTE QUE LE CAS DU BAS PAIE : treize nœuds s'en
 * contentent, si bien qu'un relais qui cesserait d'arranger l'arrêt les perdrait tous les treize
 * SANS QU'AUCUN CAS NE TOMBE. Je l'ai mesuré en le cassant. C'est pourquoi un cas nommé tient le
 * relais lui-même : c'est là que la chaîne touche le fond, et le seul endroit où elle peut céder
 * en silence.
 */
function arrangeLArret(texte: string, relais: Map<string, string[]>): boolean {
  if (/arreterLesTravauxAuSignal|couperAuSignal|relayerProgression/.test(texte)) return true;
  for (const [module, noms] of relais) {
    if (!new RegExp(`from "\\./${module}"`).test(texte)) continue;
    if (noms.some((n) => new RegExp(`\\b${n}\\(ctx`).test(texte))) return true;
  }
  return false;
}

/**
 * Les méthodes de travail qu'un nœud emploie : appelées, lues sur le pont, ou nommées entre guillemets.
 *
 * L'APPEL NE SUFFISAIT PAS : « Composer un MIDI (SkyTNT) » ne fait que nommer les siennes, et c'est
 * `src/audio/skytnt/generation.ts` qui les appelle.
 */
const methodesEmployees = (texte: string, methodes: Map<string, string>): string[] =>
  [...methodes.values()].filter((m) => new RegExp(`\\b${m}\\(|\\.${m}\\b|"${m}"`).test(texte));

describe("les nœuds qui lancent un travail", () => {
  const canaux = canauxDeTravail();
  const methodes = methodesDuPont(canaux);
  const relais = relaisExportes();

  it("SE RETROUVENT, sinon ce garde est vert pour rien", () => {
    // UN GARDE QUI NE TROUVE RIEN EST LE FAUX VERT LE PLUS COURANT DE CE DÉPÔT. Les chiffres sont
    // ceux relevés le 2026-10-27 ; ils peuvent monter, non tomber à zéro sans qu'on le sache.
    expect(canaux.length, `canaux de travail : ${canaux.join(", ")}`).toBeGreaterThanOrEqual(15);
    expect(methodes.size).toBeGreaterThanOrEqual(15);
    expect(relais.size, "aucun relais exporté trouvé").toBeGreaterThanOrEqual(1);
    // LES DEUX INTERPRÈTES SONT NOMMÉS, parce que l'un a manqué jusqu'au 2026-11-08 sans qu'aucun
    // chiffre ne le dise : leur gestionnaire ne passe par aucun module, et seule sa lecture les trouve.
    expect(canaux, "un interprète lance un travail que ce garde ne voit plus")
      .toEqual(expect.arrayContaining(["python:executer", "julia:executer"]));
    // ET UN CANAL DE CHACUN DES SEPT MOTEURS ONNX, dont le calcul passe par `calculs.demander`.
    expect(canaux, "un moteur ONNX calcule sans que ce garde le voie").toEqual(expect.arrayContaining([
      "demucs:separer", "stable-audio-3:generer", "esthetique:noter-tranche", "sdxs-image:generer", "text2midi:pas", "skytnt:base",
      "midigenai:pas",
    ]));
    // ET OLLAMA, qui n'a pas de processus à tuer : sa demande est une connexion à fermer (`ollama.cjs`).
    expect(canaux, "une demande à Ollama part sans que ce garde la voie").toContain("ollama:generer");
  });

  it("ONT TOUS UN CHEMIN VERS L'ARRÊT, et aucun n'y échappe", () => {
    const sans: string[] = [];
    for (const { fichier, texte } of plugins) {
      const lance = methodesEmployees(texte, methodes);
      if (!lance.length) continue;
      if (!arrangeLArret(texte, relais)) sans.push(`${fichier} (${lance.join(", ")})`);
    }
    expect(sans, "ces nœuds lancent un travail que « Arrêter » ne tuerait pas").toEqual([]);
  });

  it("ET LE RELAIS COMMUN ARRANGE L'ARRÊT, puisque treize d'entre eux s'en contentent", () => {
    // SANS CE CAS, LE GARDE DU DESSUS EST CREUX POUR TREIZE NŒUDS SUR SEIZE : il accepte
    // `relayerProgression` comme preuve, et ne regarde pas si le relais tient sa part. Mesuré en
    // vidant `arreterLesTravauxAuSignal` de `progression-pont.ts` : les dix cas restaient verts.
    const relaisCommun = plugins.find(({ fichier }) => fichier === "progression-pont.ts");
    expect(relaisCommun, "progression-pont.ts est introuvable").toBeDefined();
    expect(
      relaisCommun!.texte,
      "le relais ne demande plus l'arrêt : treize nœuds le perdent sans que rien ne tombe",
    ).toMatch(/arreterLesTravauxAuSignal\(ctx\.signal\)/);
  });

  it("ET ILS SONT VINGT-DEUX AU MOINS, relevés le 2026-12-19 : le chiffre dit ce que le garde couvre", () => {
    const lanceurs = plugins
      .filter(({ texte }) => methodesEmployees(texte, methodes).length > 0)
      .map(({ fichier }) => fichier);
    expect(lanceurs.length, lanceurs.join(", ")).toBeGreaterThanOrEqual(22);
  });
});

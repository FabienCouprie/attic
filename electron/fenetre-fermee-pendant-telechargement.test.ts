// electron/fenetre-fermee-pendant-telechargement.test.ts — Fermer la fenêtre ne coupe pas le téléchargement.
//
// LE DÉFAUT, relevé dans le journal de Fabien le 2026-12-18 puis rejoué dans Electron le 2026-12-19, deux
// fenêtres ouvertes : celle qui prenait un modèle se ferme à mi-chemin. L'avancement envoyé à une fenêtre
// détruite lève « Object has been destroyed » dans l'écouteur du réseau, où personne ne l'attrape. Le
// téléchargement s'arrêtait, le canal rejetait au lieu de répondre, et l'autre fenêtre recevait la boîte d'erreur.
//
// LE TÉLÉCHARGEUR EST LE VRAI, sur un serveur local et dans un dossier temporaire. La page est fausse, et
// lève comme celle d'Electron une fois détruite.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

const requerir = createRequire(import.meta.url);
const { installerIpcModeles } = requerir("./ipc-modeles.cjs");
const { installerIpcMoteurs } = requerir("./ipc-moteurs.cjs");

type Etat = { phase: string; octets?: number };
type Reponse = { ok: boolean; erreur?: string; journal?: string };
type Gestionnaire = (evenement: object, ...args: unknown[]) => Promise<Reponse>;

/** Une page qui se ferme dès que `quand` le dit, et à qui l'on ne peut plus rien envoyer ensuite. */
function page(quand: (etat: Etat) => boolean) {
  const recus: Etat[] = [];
  let detruite = false;
  return {
    recus,
    isDestroyed: () => detruite,
    send: (_canal: string, etat: Etat) => {
      if (detruite) throw new TypeError("Object has been destroyed");
      recus.push(etat);
      if (quand(etat)) detruite = true;
    },
  };
}

const CORPS = crypto.randomBytes(1024 * 1024);
const SHA = crypto.createHash("sha256").update(CORPS).digest("hex");

let racine = "";
let serveur: http.Server;
beforeEach(async () => {
  racine = fs.mkdtempSync(path.join(os.tmpdir(), "attic-fenetre-fermee-"));
  serveur = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Length": CORPS.length });
    let i = 0;
    const pas = () => {
      if (i >= CORPS.length) { res.end(); return; }
      res.write(CORPS.subarray(i, i + 65536));
      i += 65536;
      setImmediate(pas);
    };
    pas();
  });
  await new Promise<void>((r) => { serveur.listen(0, "127.0.0.1", r); });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await new Promise((r) => { serveur.close(r); });
  fs.rmSync(racine, { recursive: true, force: true });
});

/** Les canaux du principal, un modèle d'essai servi en local remplaçant chacun de ceux qu'ils nomment. */
function canaux() {
  const table = new Map<string, Gestionnaire>();
  const ipcMain = { handle: (n: string, f: Gestionnaire) => table.set(n, f) };
  const contexteRessources = () => ({ empaquete: true, racineRessources: path.join(racine, "resources"), dossierUtilisateur: racine });
  const modeles = installerIpcModeles({ ipcMain, contexteRessources, dossierRessourcesUtilisateur: () => racine });
  const source = { type: "fichier", url: `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/m`, octets: CORPS.length, sha256: SHA };
  const manifeste = requerir("../scripts/modeles-manifest.json") as { modeles: { id: string; nom: string; noeuds: string[] }[] };
  // Les mêmes modèles, chacun ramené à un fichier d'essai qu'aucun moteur ne saura ouvrir.
  const legers = { modeles: manifeste.modeles.map((m) => ({
    ...m, source, octets: CORPS.length, fichiers: [{ chemin: `essai/${m.id}.bin`, octets: CORPS.length, sha256: SHA }],
  })) };
  installerIpcMoteurs({ ...modeles, ipcMain, contexteRessources, lireManifesteModeles: () => legers });
  return { table, modeles, legers };
}

/** Ce qui a levé hors de toute promesse pendant `geste`, là où le journal l'a vu. */
async function exceptionsPendant(geste: () => Promise<void>) {
  const vues: string[] = [];
  const noter = (e: Error) => { vues.push(e.message); };
  const avant = process.listeners("uncaughtException");
  process.removeAllListeners("uncaughtException");
  process.on("uncaughtException", noter);
  try { await geste(); } finally {
    process.off("uncaughtException", noter);
    for (const f of avant) process.on("uncaughtException", f);
  }
  return vues;
}

const aMiChemin = (e: Etat) => e.phase === "telechargement" && (e.octets ?? 0) >= CORPS.length / 4;
const poses = () => (fs.existsSync(path.join(racine, "essai")) ? fs.readdirSync(path.join(racine, "essai")) : []);

const CANAUX: [string, object][] = [
  ["stable-audio-3:generer", { prompt: "x", seconds: 1, paquet: "sfx" }],
  ["text2midi:ouvrir", {}],
  ["skytnt:ouvrir", {}],
  ["midigenai:ouvrir", {}],
  ["openutau:rendre", {}],
  ["sdcpp:moss", { prompt: "x" }],
  ["sdcpp:klein", { prompt: "x" }],
];

describe("la fenêtre qui a lancé un téléchargement se ferme avant la fin", () => {
  it("modeles:telecharger — le modèle arrive entier, et le canal répond", async () => {
    const { table, legers } = canaux();
    const { id } = legers.modeles[0];
    // Ce canal lit lui-même le manifeste, sur le disque : on lui rend celui d'essai.
    const lire = fs.readFileSync;
    vi.spyOn(fs, "readFileSync").mockImplementation(((chemin: string, ...reste: []) =>
      (String(chemin).endsWith("modeles-manifest.json") ? JSON.stringify(legers) : lire(chemin, ...reste))) as typeof fs.readFileSync);
    const fermee = page(aMiChemin);
    let reponse: Reponse | undefined;
    const exceptions = await exceptionsPendant(async () => { reponse = await table.get("modeles:telecharger")!({ sender: fermee }, [id]); });
    expect(exceptions).toEqual([]);
    expect(reponse).toMatchObject({ ok: true, faits: [id] });
    expect(poses()).toEqual([`${id}.bin`]);
    expect(fermee.isDestroyed(), "la fenêtre devait se fermer en route").toBe(true);
  });

  it.each(CANAUX)("%s — son paquet arrive entier", async (nom, options) => {
    const { table } = canaux();
    const fermee = page(aMiChemin);
    // Le moteur refuse ensuite ce faux modèle, et c'est attendu : seul compte ici ce qui est descendu.
    const exceptions = await exceptionsPendant(async () => { await table.get(nom)!({ sender: fermee }, options); });
    expect(exceptions).toEqual([]);
    expect(fermee.isDestroyed(), "la fenêtre devait se fermer en route").toBe(true);
    expect(poses().length).toBeGreaterThan(0);
    expect(poses().filter((f) => f.endsWith(".partiel"))).toEqual([]);
  });
});

describe("aucun envoi du principal à la page qui a demandé ne part sans regarder si elle vit", () => {
  const fichiers = fs.readdirSync(__dirname).filter((f) => f.endsWith(".cjs"));
  const nus = (source: string) => source.split(/\r?\n/).filter((l) => /\.sender\.send\(/.test(l) && !/\.sender\.isDestroyed\(\)/.test(l));

  it("dans les modules d'electron/", () => {
    const trouves = fichiers.flatMap((f) => nus(fs.readFileSync(path.join(__dirname, f), "utf8")).map((l) => `${f} : ${l.trim()}`));
    expect(trouves).toEqual([]);
    expect(fichiers.filter((f) => /\.sender\.send\(/.test(fs.readFileSync(path.join(__dirname, f), "utf8"))).length).toBeGreaterThan(1);
  });

  it("et le relevé voit l'envoi nu d'avant", () => {
    expect(nus(`telechargerModeles(file, (etat) => evenement.sender.send("modeles:progression", etat));`)).toHaveLength(1);
  });
});

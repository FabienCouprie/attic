// electron/arret-pendant-telechargement.test.ts — « Arrêter » coupe aussi le modèle qu'un moteur est en train de prendre.
//
// LE DÉFAUT, trouvé le 2026-12-19 sur une question de Fabien. Six canaux prennent eux-mêmes leur modèle à la
// première utilisation. « Arrêter » ne tue que des processus enfants, et il n'y en a pas encore à ce moment :
// le téléchargement allait au bout, puis le moteur partait, pour un nœud que l'utilisateur avait arrêté.
//
// LES CANAUX ET LE TÉLÉCHARGEUR SONT LES VRAIS, sur un serveur local et dans un dossier temporaire. Seuls les
// moteurs sont faux : ils notent leur lancement, et c'est ce lancement qui ne doit pas avoir lieu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

const requerir = createRequire(import.meta.url);
const travaux = requerir("./travaux.cjs");
/** Les moteurs lancés. POSÉ AVANT DE REQUÉRIR LES CANAUX, dont les modules retiennent `lancerTravail` au chargement. */
const lances: string[] = [];
travaux.lancerTravail = async (binaire: string) => {
  lances.push(path.basename(binaire));
  return { code: 1, journal: "faux moteur" };
};
const { installerIpcModeles } = requerir("./ipc-modeles.cjs");
const { installerIpcMoteurs } = requerir("./ipc-moteurs.cjs");
const { telechargerFichier } = requerir("./telechargement-modeles.cjs");
const AdmZip = requerir("adm-zip");

type Etat = { phase: string; octets?: number };
type Reponse = { ok: boolean; annule?: boolean; erreur?: string; journal?: string };
type Gestionnaire = (evenement: object, ...args: unknown[]) => Promise<Reponse>;
type Modele = { id: string; noeuds: string[]; fichiers: { chemin: string }[] };

const CORPS = crypto.randomBytes(512 * 1024);
const sha = (octets: Buffer) => crypto.createHash("sha256").update(octets).digest("hex");
const ARCHIVE = (() => {
  const zip = new AdmZip();
  zip.addFile("Chiaki/character.yaml", Buffer.from("name: essai"));
  zip.addFile("Chiaki/voix.bin", CORPS);
  return zip.toBuffer() as Buffer;
})();

let racine = "";
let serveur: http.Server;
/** Les plages demandées au serveur, dans l'ordre. */
let demandes: string[] = [];
/** Ce que le serveur rend, par adresse. `/muet` ne répond jamais. */
const RENDUS: Record<string, Buffer> = { "/m": CORPS, "/zip": ARCHIVE };

beforeEach(async () => {
  lances.length = 0;
  demandes = [];
  racine = fs.mkdtempSync(path.join(os.tmpdir(), "attic-arret-telechargement-"));
  for (const outil of ["openutau/OpenUtau.Cli.exe", "openutau/OpenUtau.Cli", "sdcpp/sd-cli.exe", "sdcpp/sd-cli"]) {
    fs.mkdirSync(path.dirname(path.join(racine, "bin", outil)), { recursive: true });
    fs.writeFileSync(path.join(racine, "bin", outil), "");
  }
  serveur = http.createServer((req, res) => {
    demandes.push(String(req.headers.range ?? "tout"));
    const corps = RENDUS[req.url ?? ""];
    if (!corps) return;
    const debut = Number(/^bytes=(\d+)-/.exec(String(req.headers.range ?? ""))?.[1] ?? 0);
    res.writeHead(debut > 0 ? 206 : 200, { "Content-Length": corps.length - debut });
    let i = debut;
    const pas = () => {
      if (res.destroyed) return;
      if (i >= corps.length) { res.end(); return; }
      res.write(corps.subarray(i, i + 32768));
      i += 32768;
      setTimeout(pas, 2);
    };
    pas();
  });
  await new Promise<void>((r) => { serveur.listen(0, "127.0.0.1", r); });
});
afterEach(async () => {
  vi.restoreAllMocks();
  serveur.closeAllConnections();
  await new Promise((r) => { serveur.close(r); });
  fs.rmSync(racine, { recursive: true, force: true });
});

const adresse = (chemin: string) => `http://127.0.0.1:${(serveur.address() as AddressInfo).port}${chemin}`;

/** Une page, et ce qu'elle fait quand l'avancement lui parvient. */
const page = (id: number, surEtat: (etat: Etat) => void = () => {}) =>
  ({ id, isDestroyed: () => false, send: (_canal: string, etat: Etat) => surEtat(etat) });

/** Les canaux du principal, au nom de la page qui appelle, comme `main.cjs` les emballe. */
function canaux({ archive = false } = {}) {
  const table = new Map<string, Gestionnaire>();
  const ipcMain = { handle: (n: string, f: Gestionnaire) => table.set(n, (event, ...a) =>
    travaux.avecProprietaire((event as { sender: { id: number } }).sender.id, () => f(event, ...a))) };
  const contexteRessources = () => ({ empaquete: true, racineRessources: path.join(racine, "resources"), dossierUtilisateur: racine });
  const modeles = installerIpcModeles({ ipcMain, contexteRessources, dossierRessourcesUtilisateur: () => racine });
  const manifeste = requerir("../scripts/modeles-manifest.json") as { modeles: Modele[] };
  // Les mêmes modèles, chacun ramené à un fichier d'essai posé là où son moteur le cherche.
  const legers = { modeles: manifeste.modeles.map((m) => {
    const voix = m.id === "chiaki";
    const chemin = voix ? "openutau/Chiaki/character.yaml" : m.fichiers[0].chemin;
    const corps = voix && archive ? ARCHIVE : CORPS;
    const source = { type: voix && archive ? "archive" : "fichier", url: adresse(voix && archive ? "/zip" : "/m"), octets: corps.length, sha256: sha(corps) };
    return { ...m, source, octets: corps.length, fichiers: [{ chemin, octets: CORPS.length }] };
  }) };
  const calculs = { demander: async (canal: string) => { lances.push(canal); return { ok: false, erreur: "faux moteur" }; } };
  installerIpcMoteurs({ ...modeles, ipcMain, contexteRessources, lireManifesteModeles: () => legers, calculs });
  const arreter = (sender: object) => table.get("travail:annuler")!({ sender });
  return { table, modeles, legers, arreter };
}

const tousLesFichiers = () => (fs.readdirSync(racine, { recursive: true, withFileTypes: true }) as fs.Dirent[])
  .filter((f) => f.isFile()).map((f) => f.name);
const partiels = () => tousLesFichiers().filter((f) => f.endsWith(".partiel"));
const aMiChemin = (e: Etat) => e.phase === "telechargement" && (e.octets ?? 0) >= CORPS.length / 4;

/** Lance le canal et appuie sur « Arrêter » à mi-chemin du premier modèle. */
async function arreterEnRoute(nom: string, options: object, quand = aMiChemin, reglages = {}) {
  const c = canaux(reglages);
  let arretA = 0;
  const p = page(7, (etat) => { if (!arretA && quand(etat)) { arretA = performance.now(); void c.arreter(p); } });
  const reponse = await c.table.get(nom)!({ sender: p }, options);
  expect(arretA, "« Arrêter » devait tomber en route").toBeGreaterThan(0);
  return { ...c, p, reponse };
}

const CHANT = { partition: { notes: [[60, 480]], paroles: ["la"] } };
const CANAUX: [string, object][] = [
  ["stable-audio-3:generer", { prompt: "x", seconds: 1, paquet: "sfx" }],
  ["text2midi:ouvrir", {}],
  ["skytnt:ouvrir", {}],
  ["midigenai:ouvrir", {}],
  ["openutau:rendre", CHANT],
  ["sdcpp:moss", { prompt: "x" }],
  ["sdcpp:klein", { prompt: "x" }],
];

describe("« Arrêter » pendant qu'un moteur prend son modèle", () => {
  it.each(CANAUX)("%s — le téléchargement se coupe, et le moteur ne part pas", async (nom, options) => {
    const { reponse, modeles } = await arreterEnRoute(nom, options);
    expect(reponse.ok).toBe(false);
    expect(`${reponse.erreur ?? ""}${reponse.journal ?? ""}`).toContain("annulé");
    await vi.waitFor(() => expect(modeles.telechargementEnCours()).toBe(false));
    expect(lances, "moteur lancé pour un nœud arrêté").toEqual([]);
    expect(demandes, "un second modèle demandé après l'arrêt").toHaveLength(1);
    expect(partiels(), "ce qui est descendu se garde pour la reprise").toHaveLength(1);
    expect(travaux.travauxEnCours(), "un travail fini reste inscrit").toBe(0);
  });

  it("le lancement suivant reprend où l'arrêt a laissé, et le moteur part", async () => {
    const { table, modeles } = await arreterEnRoute("openutau:rendre", CHANT);
    await vi.waitFor(() => expect(modeles.telechargementEnCours()).toBe(false));
    await table.get("openutau:rendre")!({ sender: page(7) }, CHANT);
    expect(demandes).toHaveLength(2);
    expect(demandes[1]).toMatch(/^bytes=[1-9]\d*-$/);
    expect(lances).toHaveLength(1);
    expect(travaux.travauxEnCours()).toBe(0);
  });

  it("l'arrêt d'une autre fenêtre n'y touche pas", async () => {
    const c = canaux();
    let arrets = 0;
    const p = page(7, (etat) => { if (!arrets && aMiChemin(etat)) { arrets += 1; void c.arreter(page(8)); } });
    await c.table.get("openutau:rendre")!({ sender: p }, CHANT);
    expect(arrets).toBe(1);
    expect(lances).toHaveLength(1);
  });

  it("le téléchargement lancé depuis le panneau des modèles n'est pas une exécution : il continue", async () => {
    const c = canaux();
    const { id } = c.legers.modeles[0];
    const lire = fs.readFileSync;
    vi.spyOn(fs, "readFileSync").mockImplementation(((chemin: string, ...reste: []) =>
      (String(chemin).endsWith("modeles-manifest.json") ? JSON.stringify(c.legers) : lire(chemin, ...reste))) as typeof fs.readFileSync);
    let arrets = 0;
    const p = page(7, (etat) => { if (!arrets && aMiChemin(etat)) { arrets += 1; void c.arreter(p); } });
    expect(await c.table.get("modeles:telecharger")!({ sender: p }, [id])).toMatchObject({ ok: true, faits: [id] });
    expect(arrets).toBe(1);
  });

  it("le bouton du panneau, lui, coupe aussi le modèle qu'un moteur prend", async () => {
    const c = canaux();
    const p = page(7, (etat) => { if (aMiChemin(etat)) void c.table.get("modeles:annuler")!({ sender: p }); });
    expect(await c.table.get("sdcpp:klein")!({ sender: p }, { prompt: "x" })).toMatchObject({ ok: false });
    expect(lances).toEqual([]);
  });

  it("pendant le dépliage, la réponse part aussitôt, l'archive se déplie entière, et rien ne se relance dessus", async () => {
    const phases: string[] = [];
    const { table, modeles, reponse, p } = await arreterEnRoute("openutau:rendre", CHANT, (e) => e.phase === "extraction", { archive: true });
    expect(reponse).toMatchObject({ ok: false });
    expect(modeles.telechargementEnCours(), "le dépliage n'a pas fini").toBe(true);
    const second = await table.get("openutau:rendre")!({ sender: page(8, (e) => phases.push(e.phase)) }, CHANT);
    expect(second.journal).toContain("déjà en cours");
    await vi.waitFor(() => expect(modeles.telechargementEnCours()).toBe(false), { timeout: 20_000 });
    expect(phases).toEqual([]);
    expect(fs.readFileSync(path.join(racine, "openutau", "Chiaki", "voix.bin")).equals(CORPS)).toBe(true);
    expect(lances).toEqual([]);
    // La voix est là : le lancement d'après ne télécharge rien.
    await table.get("openutau:rendre")!({ sender: p }, CHANT);
    expect(demandes).toHaveLength(1);
    expect(lances).toHaveLength(1);
  });

  it("pendant la relecture d'une empreinte, le modèle entier se pose, et le suivant n'est pas demandé", async () => {
    const c = canaux();
    const phases: string[] = [];
    const p = page(7, (e) => phases.push(e.phase));
    const ouvrir = fs.createReadStream;
    let arrets = 0;
    vi.spyOn(fs, "createReadStream").mockImplementation(((chemin: string, ...reste: []) => {
      if (String(chemin).endsWith(".partiel")) { arrets += 1; void c.arreter(p); }
      return ouvrir(chemin, ...reste);
    }) as typeof fs.createReadStream);
    expect(await c.table.get("sdcpp:klein")!({ sender: p }, { prompt: "x" })).toMatchObject({ ok: false });
    expect(arrets).toBe(1);
    await vi.waitFor(() => expect(c.modeles.telechargementEnCours()).toBe(false));
    expect(partiels(), "le modèle entier devait être posé").toEqual([]);
    expect(phases.at(-1), "la file arrêtée ne se dit pas finie").toBe("annule");
    expect(demandes).toHaveLength(1);
    expect(lances).toEqual([]);
  });
});

describe("l'arrêt avant que le serveur réponde", () => {
  it("rend la main aussitôt, et ferme la connexion", async () => {
    const arret = new AbortController();
    const ferme = new Promise<void>((r) => { serveur.once("request", (req) => req.socket.once("close", () => r())); });
    const cours = telechargerFichier(adresse("/muet"), path.join(racine, "muet.bin"), { signal: arret.signal }) as Promise<Reponse>;
    await vi.waitFor(() => expect(demandes).toHaveLength(1));
    arret.abort();
    expect(await cours).toMatchObject({ ok: false, annule: true });
    await ferme;
  });
});

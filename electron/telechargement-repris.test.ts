// electron/telechargement-repris.test.ts — Un téléchargement coupé se reprend seul, là où il en était (D78-A).
//
// LE SERVEUR, LE DISQUE ET LES COUPURES SONT VRAIS : le serveur ferme la connexion au milieu du fichier. Seules
// les attentes entre deux essais sont raccourcies, sauf au dernier cas, qui passe par les canaux d'Attic.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

const requerir = createRequire(import.meta.url);
const { telechargerFichier } = requerir("./telechargement-modeles.cjs");
const { ATTENTES_MS, telechargeurQuiReprend } = requerir("./telechargement-repris.cjs");
const { installerIpcModeles } = requerir("./ipc-modeles.cjs");

const CORPS = crypto.randomBytes(100_000);
const SHA = crypto.createHash("sha256").update(CORPS).digest("hex");
const VITE = [5, 10, 15];

type Servir = (req: http.IncomingMessage, res: http.ServerResponse) => void;

let dossier = "";
let dest = "";
let serveur: http.Server;
let base = "";
let servir: Servir;
/** Les plages demandées, dans l'ordre. */
let plages: (string | undefined)[] = [];
let arret: AbortController;
let dits: string[] = [];

beforeEach(async () => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), "attic-repris-"));
  dest = path.join(dossier, "m.bin");
  plages = [];
  dits = [];
  arret = new AbortController();
  serveur = http.createServer((req, res) => { plages.push(req.headers.range); servir(req, res); });
  await new Promise<void>((r) => { serveur.listen(0, "127.0.0.1", r); });
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});
afterEach(async () => {
  vi.restoreAllMocks();
  serveur.closeAllConnections();
  await new Promise((r) => { serveur.close(r); });
  fs.rmSync(dossier, { recursive: true, force: true });
});

const debutDe = (req: http.IncomingMessage) => Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);

/** La taille du partiel, où qu'il soit : les canaux d'Attic rangent le leur dans `oonx/`. */
const tailleDuPartiel = () => {
  const nom = (fs.readdirSync(dossier, { recursive: true }) as string[]).find((f) => f.endsWith(".partiel"));
  return nom === undefined ? 0 : fs.statSync(path.join(dossier, nom)).size;
};

/**
 * Coupe la connexion dès que le partiel tient `n` octets sur le disque.
 *
 * ON ATTEND LE DISQUE, ET NON UN DÉLAI. Vingt millisecondes suffisaient ici, pas sur la CI chargée du
 * 2026-12-20 : le fichier n'était pas encore ouvert à la coupure, et la reprise repartait justement de zéro.
 */
const couperUneFoisEcrit = (res: http.ServerResponse, n: number) => {
  const tour = setInterval(() => {
    if (tailleDuPartiel() < n) return;
    clearInterval(tour);
    res.destroy();
  }, 5);
  res.on("close", () => clearInterval(tour));
};

/** Sert la suite du fichier, et coupe la connexion après `n` octets ; sans `n`, va au bout. */
const suite = (n?: number): Servir => (req, res) => {
  const debut = debutDe(req);
  res.writeHead(debut > 0 ? 206 : 200, { "Content-Length": CORPS.length - debut });
  if (n === undefined) { res.end(CORPS.subarray(debut)); return; }
  res.write(CORPS.subarray(debut, debut + n), () => couperUneFoisEcrit(res, debut + n));
};
/** Un comportement par requête, le dernier valant pour toutes les suivantes. */
const tour = (...suites: Servir[]): Servir => (req, res) => suites[Math.min(plages.length, suites.length) - 1](req, res);

const reprendre = (o: object = {}) => telechargeurQuiReprend({ signal: arret.signal, attentes: VITE, dire: (t: string) => dits.push(t), ...o });

describe("une coupure se reprend (D78-A)", () => {
  it("LÀ OÙ ELLE EN ÉTAIT, sans rien dire à l'appelant, et le fichier est juste", async () => {
    servir = tour(suite(40_000), suite());
    const recus: number[] = [];
    const r = await reprendre()(`${base}/m`, dest, { onProgress: (n: number) => recus.push(n) });
    expect(r).toMatchObject({ ok: true, sha256: SHA, octets: CORPS.length });
    expect(plages).toEqual([undefined, "bytes=40000-"]);
    expect(recus, "l'avancement ne recule pas").toEqual([...recus].sort((a, b) => a - b));
    expect(dits).toHaveLength(1);
    expect(dits[0], "le journal garde la trace").toContain("coupé à 40000 octets");
  });

  it("UN SERVEUR QUI SE TAIT aussi", async () => {
    servir = tour((_req, res) => { res.writeHead(200, { "Content-Length": CORPS.length }); res.write(CORPS.subarray(0, 40_000)); }, suite());
    expect(await reprendre({ silenceMs: 1_500 })(`${base}/m`, dest)).toMatchObject({ ok: true, sha256: SHA });
    expect(plages).toEqual([undefined, "bytes=40000-"]);
  });

  it("LE RÉSEAU ABSENT PENDANT LES ESSAIS est la même coupure : la connexion refusée se réessaie", async () => {
    servir = suite(40_000);
    const port = (serveur.address() as AddressInfo).port;
    // Le serveur s'en va à la première coupure, et revient dès que le deuxième essai a échoué.
    const dire = (texte: string) => {
      dits.push(texte);
      if (dits.length === 1) serveur.close();
      if (dits.length === 3) {
        serveur = http.createServer((req, res) => { plages.push(req.headers.range); suite()(req, res); });
        serveur.listen(port, "127.0.0.1");
      }
    };
    expect(await reprendre({ attentes: [5, 5, 300], dire })(`${base}/m`, dest)).toMatchObject({ ok: true, sha256: SHA });
    expect(dits[1]).toContain("ECONNREFUSED");
    expect(plages).toEqual([undefined, "bytes=40000-"]);
  });

  it("QUAND TOUS ÉCHOUENT, l'erreur le dit une fois, et ce qui est arrivé reste", async () => {
    servir = tour(suite(40_000), (_req, res) => { res.destroy(); });
    const r = await reprendre()(`${base}/m`, dest);
    expect(r.ok).toBe(false);
    expect(r.annule, "ce n'est pas un arrêt").toBeFalsy();
    expect(r.erreur).toMatch(/^Téléchargement coupé, 3 reprises sans succès : /);
    expect(plages, "le premier, puis trois reprises").toHaveLength(4);
    expect(fs.statSync(`${dest}.partiel`).size).toBe(40_000);
  });

  it("UN ESSAI QUI AVANCE REND TOUS LES AUTRES : dix coupures n'épuisent pas trois essais", async () => {
    servir = tour(...Array.from({ length: 10 }, () => suite(9_000)), suite());
    expect(await reprendre()(`${base}/m`, dest)).toMatchObject({ ok: true, sha256: SHA });
    expect(plages).toHaveLength(11);
  });

  it("UN SERVEUR QUI REPART DE ZÉRO ET COUPE AU MÊME ENDROIT N'AVANCE PAS : les essais s'épuisent", async () => {
    servir = (_req, res) => { res.writeHead(200, { "Content-Length": CORPS.length }); res.write(CORPS.subarray(0, 40_000), () => couperUneFoisEcrit(res, 40_000)); };
    expect((await reprendre()(`${base}/m`, dest)).erreur).toContain("3 reprises sans succès");
    expect(plages).toHaveLength(4);
  });

  it("les attentes s'allongent, et tiennent ensemble en moins d'une minute", () => {
    expect([...ATTENTES_MS].sort((a, b) => a - b)).toEqual(ATTENTES_MS);
    expect(ATTENTES_MS.reduce((s: number, n: number) => s + n, 0)).toBeLessThan(60_000);
  });
});

describe("ce qui n'est pas une coupure se dit tout de suite", () => {
  it("un fichier absent du serveur, même après une coupure", async () => {
    servir = tour(suite(40_000), (_req, res) => { res.writeHead(404); res.end(); });
    expect((await reprendre()(`${base}/m`, dest)).erreur).toBe("HTTP 404 sur 127.0.0.1");
    expect(plages).toHaveLength(2);
  });

  it("une écriture refusée par le disque", async () => {
    servir = suite();
    fs.mkdirSync(`${dest}.partiel`);
    const r = await reprendre()(`${base}/m`, dest);
    expect(r.erreur).toMatch(/EISDIR|EPERM|EACCES/);
    expect(dits).toEqual([]);
    expect(plages).toHaveLength(1);
  });

  it("LE DISQUE PLEIN EN COURS DE ROUTE", async () => {
    servir = suite();
    const creer = fs.createWriteStream;
    vi.spyOn(fs, "createWriteStream").mockImplementation((...a: Parameters<typeof creer>) => {
      const flux = creer(...a);
      flux._write = (_bloc, _codage, rendre) => { rendre(Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" })); };
      flux._writev = undefined;
      return flux;
    });
    expect((await reprendre()(`${base}/m`, dest)).erreur).toContain("ENOSPC");
    expect(dits).toEqual([]);
  });

  it("un certificat ou un protocole refusé", async () => {
    servir = suite();
    const r = await telechargerFichier(base.replace("http:", "https:"), dest);
    expect(r).toMatchObject({ ok: false, coupure: false });
  });

  it("AUCUN SERVEUR N'A JAMAIS RÉPONDU : sans réseau dès le départ, l'erreur n'attend pas, et n'est pas vide", async () => {
    const port = (serveur.address() as AddressInfo).port;
    await new Promise((r) => { serveur.close(r); });
    const r = await reprendre()(`http://localhost:${port}/m`, dest);
    expect(r).toMatchObject({ ok: false, coupure: true });
    expect(r.erreur).toContain("ECONNREFUSED");
    expect(dits).toEqual([]);
  });

  it("MAIS LE MODÈLE PRÉCÉDENT DE LA FILE VAUT UN DÉPART", async () => {
    servir = tour(suite(), (_req, res) => { res.destroy(); }, suite());
    const prendre = reprendre();
    expect(await prendre(`${base}/m`, dest)).toMatchObject({ ok: true });
    expect(await prendre(`${base}/n`, path.join(dossier, "n.bin"))).toMatchObject({ ok: true, sha256: SHA });
    expect(plages).toHaveLength(3);
  });
});

describe("« Arrêter » coupe aussi l'attente entre deux essais", () => {
  it("la réponse est immédiate, plus rien n'est demandé, et le partiel reste", async () => {
    servir = suite(40_000);
    const retirer = vi.spyOn(arret.signal, "removeEventListener");
    const fini = reprendre({ attentes: [60_000] })(`${base}/m`, dest);
    await vi.waitFor(() => expect(dits).toHaveLength(1), { timeout: 5000 });
    const debut = Date.now();
    arret.abort();
    expect(await fini).toMatchObject({ ok: false, annule: true });
    expect(Date.now() - debut).toBeLessThan(5_000);
    expect(plages).toHaveLength(1);
    expect(fs.statSync(`${dest}.partiel`).size).toBe(40_000);
    expect(retirer).toHaveBeenCalled();
  });

  it("une attente menée à son terme n'écoute plus l'arrêt", async () => {
    servir = tour(suite(40_000), suite());
    const poses = vi.spyOn(arret.signal, "addEventListener");
    const retires = vi.spyOn(arret.signal, "removeEventListener");
    await reprendre()(`${base}/m`, dest);
    const ecoutes = (espion: typeof poses) => new Set(espion.mock.calls.map(([, f]) => f));
    for (const f of ecoutes(poses)) expect(ecoutes(retires as unknown as typeof poses).has(f)).toBe(true);
  });

  it("PAR LES CANAUX D'ATTIC : la file reprend, puis « Arrêter » pendant l'attente rend la main et la libère", async () => {
    vi.spyOn(console, "warn").mockImplementation((t: string) => { dits.push(t); });
    const manifeste = { version: 1, modeles: [{ id: "essai", nom: "Essai", noeuds: [], octets: CORPS.length,
      source: { type: "fichier", url: `${base}/m`, sha256: SHA }, fichiers: [{ chemin: "oonx/essai.bin", octets: CORPS.length }] }] };
    const lire = fs.readFileSync;
    vi.spyOn(fs, "readFileSync").mockImplementation(((f: string, ...o: unknown[]) =>
      (String(f).endsWith("modeles-manifest.json") ? JSON.stringify(manifeste) : (lire as (...a: unknown[]) => unknown)(f, ...o))) as typeof fs.readFileSync);
    const table: Record<string, (...a: unknown[]) => Promise<{ ok: boolean; annule?: boolean; faits?: string[] }>> = {};
    installerIpcModeles({
      ipcMain: { handle: (nom: string, f: (typeof table)[string]) => { table[nom] = f; } },
      contexteRessources: () => ({ dossierUtilisateur: dossier, dossiersLivres: [] }), dossierRessourcesUtilisateur: () => dossier,
    });
    const phases: string[] = [];
    const evenement = { sender: { id: 1, isDestroyed: () => false, send: (_c: string, e: { phase: string }) => phases.push(e.phase) } };
    servir = tour(suite(40_000), suite(10_000), suite());

    const premier = table["modeles:telecharger"](evenement, ["essai"]);
    await vi.waitFor(() => expect(dits).toHaveLength(2), { timeout: 10_000, interval: 20 });
    expect(phases, "la page n'a rien su des deux coupures").not.toContain("erreur");
    await table["modeles:annuler"]();
    expect(await premier).toMatchObject({ ok: false, annule: true });
    expect(phases.at(-1)).toBe("annule");
    expect(plages).toEqual([undefined, "bytes=40000-"]);

    expect(await table["modeles:telecharger"](evenement, ["essai"]), "la file est libre").toMatchObject({ ok: true, faits: ["essai"] });
    expect(plages.at(-1)).toBe("bytes=50000-");
  });
});

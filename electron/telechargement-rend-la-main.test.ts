// electron/telechargement-rend-la-main.test.ts — Un téléchargement finit toujours par rendre la main.
//
// MESURÉ AVANT, LE 2026-12-19, contre un serveur local : un serveur qui se tait laissait la barre immobile
// et tout autre modèle refusé, sans fin ; un partiel déjà complet, ce que laisse Attic arrêtée pendant
// l'extraction, rendait « HTTP 416 » à chaque essai. Le serveur est vrai, le disque aussi. L'arrêt demandé
// avant la réponse est tenu par `arret-pendant-telechargement.test.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

const requerir = createRequire(import.meta.url);
const { telechargerFichier, guetterLeSilence, messageDeSilence, SILENCE_MS } = requerir("./telechargement-modeles.cjs");
const { installerIpcModeles } = requerir("./ipc-modeles.cjs");

const CORPS = crypto.randomBytes(100_000);
const SHA = crypto.createHash("sha256").update(CORPS).digest("hex");

let dossier = "";
let serveur: http.Server;
let base = "";
let servir: (req: http.IncomingMessage, res: http.ServerResponse) => void;
/** Les plages demandées, dans l'ordre. */
let plages: (string | undefined)[] = [];

beforeEach(async () => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), "attic-rend-la-main-"));
  plages = [];
  serveur = http.createServer((req, res) => { plages.push(req.headers.range); servir(req, res); });
  await new Promise<void>((r) => { serveur.listen(0, "127.0.0.1", r); });
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  serveur.closeAllConnections();
  await new Promise((r) => { serveur.close(r); });
  fs.rmSync(dossier, { recursive: true, force: true });
});

/** Un serveur comme celui des modèles : il honore la plage, et refuse par 416 celle qui ne contient rien. */
const honorer = (corps: Buffer, taille416 = true) => (req: http.IncomingMessage, res: http.ServerResponse) => {
  const debut = Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
  if (debut >= corps.length) { res.writeHead(416, taille416 ? { "Content-Range": `bytes */${corps.length}` } : {}); res.end(); return; }
  res.writeHead(debut > 0 ? 206 : 200, { "Content-Length": corps.length - debut });
  res.end(corps.subarray(debut));
};

describe("un serveur qui se tait", () => {
  it("AU MILIEU DU FICHIER : l'appel rend, dit pourquoi, et garde ce qui est arrivé", async () => {
    servir = (_req, res) => { res.writeHead(200, { "Content-Length": CORPS.length }); res.write(CORPS.subarray(0, 40_000)); };
    const dest = path.join(dossier, "m.bin");
    const r = await telechargerFichier(`${base}/m`, dest, { silenceMs: 1_500 });
    expect(r).toMatchObject({ ok: false, annule: false, erreur: messageDeSilence(1_500) });
    expect(fs.statSync(`${dest}.partiel`).size).toBe(40_000);
    servir = honorer(CORPS);
    expect(await telechargerFichier(`${base}/m`, dest)).toMatchObject({ ok: true, sha256: SHA });
    expect(plages).toEqual([undefined, "bytes=40000-"]);
  });

  it("AVANT TOUTE RÉPONSE, et après une redirection", async () => {
    servir = (req, res) => { if (req.url === "/r") { res.writeHead(302, { Location: "/muet" }); res.end(); } };
    for (const u of ["/muet", "/r"]) {
      expect(await telechargerFichier(base + u, path.join(dossier, "m.bin"), { silenceMs: 300 }), u).toMatchObject({ ok: false, erreur: messageDeSilence(300) });
    }
  });

  it("UN SERVEUR LENT N'EST PAS UN SERVEUR MUET : plus long que la borne au total, il va au bout", async () => {
    const dans = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
    servir = async (_req, res) => {
      // Il met du temps à répondre, puis à envoyer son premier octet : deux attentes, aucune trop longue.
      // Chacune reste loin de la borne : à 200 ms près, une machine chargée a fait tomber ce cas (CI, 2026-12-20).
      await dans(1_000);
      res.writeHead(200, { "Content-Length": CORPS.length });
      res.flushHeaders();
      await dans(1_000);
      for (let i = 0; i < CORPS.length; i += 10_000) { res.write(CORPS.subarray(i, i + 10_000)); await dans(40); }
      res.end();
    };
    const debut = Date.now();
    expect(await telechargerFichier(`${base}/m`, path.join(dossier, "m.bin"), { silenceMs: 1_800 })).toMatchObject({ ok: true, sha256: SHA });
    expect(Date.now() - debut, "le cas ne durait pas plus que la borne").toBeGreaterThan(1_800);
  });

  it("une minute, comptée en tours : une machine qui a dormi une heure n'accuse personne", () => {
    vi.useFakeTimers();
    const seTait = vi.fn();
    const guet = guetterLeSilence(SILENCE_MS, seTait);
    vi.advanceTimersByTime(50_000);
    guet.entendu();
    vi.advanceTimersByTime(10_000);
    // Au réveil, l'heure a sauté et un seul tour est dû.
    vi.setSystemTime(Date.now() + 3_600_000);
    vi.advanceTimersByTime(49_999);
    expect(seTait).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(seTait).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600_000);
    expect(seTait, "dit une seule fois").toHaveBeenCalledTimes(1);
    const autre = guetterLeSilence(SILENCE_MS, seTait);
    autre.finir();
    vi.advanceTimersByTime(600_000);
    expect(seTait).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount(), "un guet fini ne laisse pas de minuterie").toBe(0);
  });
});

it("un fichier reçu ne laisse ni minuterie ni écouteur derrière lui", async () => {
  servir = honorer(CORPS);
  const arret = new AbortController();
  const retirer = vi.spyOn(arret.signal, "removeEventListener");
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  await telechargerFichier(`${base}/m`, path.join(dossier, "m.bin"), { signal: arret.signal });
  expect(vi.getTimerCount()).toBe(0);
  expect(retirer).toHaveBeenCalledWith("abort", expect.any(Function));
});

describe("un partiel que le serveur ne peut plus compléter", () => {
  const poserPartiel = (contenu: Buffer) => { const d = path.join(dossier, "m.bin"); fs.writeFileSync(`${d}.partiel`, contenu); return d; };

  it("COMPLET, il est repris tel quel : rien ne se retélécharge", async () => {
    servir = honorer(CORPS);
    const r = await telechargerFichier(`${base}/m`, poserPartiel(CORPS));
    expect(r).toMatchObject({ ok: true, sha256: SHA, octets: CORPS.length });
    expect(plages).toEqual(["bytes=100000-"]);
  });

  it("TROP LONG, ou d'un serveur qui ne dit pas la taille : on repart de zéro, une fois", async () => {
    for (const [partiel, dit] of [[Buffer.concat([CORPS, CORPS]), true], [CORPS, false]] as const) {
      plages = [];
      servir = honorer(CORPS, dit);
      expect(await telechargerFichier(`${base}/m`, poserPartiel(partiel))).toMatchObject({ ok: true, sha256: SHA, octets: CORPS.length });
      expect(plages).toEqual([`bytes=${partiel.length}-`, undefined]);
    }
  });

  it("un serveur qui refuse tout par 416 rend son erreur, sans boucler ni recopier l'adresse signée", async () => {
    servir = (_req, res) => { res.writeHead(416); res.end(); };
    expect(await telechargerFichier(`${base}/m?sig=secret`, poserPartiel(CORPS))).toMatchObject({ ok: false, erreur: "HTTP 416 sur 127.0.0.1" });
    expect(plages).toHaveLength(2);
  });
});

type Reponse = { erreur?: string; donnees?: Buffer };
type Gestionnaire = (evenement: object, ...args: unknown[]) => Promise<Reponse>;
/** Les canaux des modèles, posés dans le dossier d'essai. */
function canaux() {
  const table = new Map<string, Gestionnaire>();
  installerIpcModeles({
    ipcMain: { handle: (n: string, f: Gestionnaire) => table.set(n, f) },
    contexteRessources: () => ({ empaquete: true, racineRessources: path.join(dossier, "resources"), dossierUtilisateur: dossier }),
    dossierRessourcesUtilisateur: () => dossier,
  });
  return table;
}

describe("telecharger:url, l'adresse écrite par l'utilisateur", () => {
  /** L'adresse est tenue à ses hôtes ; la connexion, elle, va au serveur d'essai. */
  const demander = () => {
    vi.spyOn(requerir("https"), "get").mockImplementation(((_u: URL, o: object, f: () => void) => http.get(`${base}/m`, o, f)) as never);
    return canaux().get("telecharger:url")!({}, "https://storage.googleapis.com/magentadata/m");
  };

  it("UNE COUPURE EN COURS DE RÉPONSE SE DIT : l'appel attendait sans fin", async () => {
    servir = (_req, res) => { res.writeHead(200, { "Content-Length": CORPS.length }); res.write(CORPS.subarray(0, 40_000), () => { res.destroy(); }); };
    expect(await demander()).toMatchObject({ erreur: expect.any(String) });
  });

  it("UN SILENCE AUSSI, au milieu comme avant toute réponse", async () => {
    for (const ecrit of [true, false]) {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      let vue = false;
      servir = (_req, res) => { if (ecrit) { res.writeHead(200, { "Content-Length": CORPS.length }); res.write(CORPS.subarray(0, 40_000)); } vue = true; };
      const p = demander();
      while (!vue) await new Promise((r) => { setImmediate(r); });
      await new Promise((r) => { setTimeout(r, 100); });
      vi.advanceTimersByTime(SILENCE_MS);
      expect(await p).toEqual({ erreur: "storage.googleapis.com n'envoie plus rien depuis 60 s" });
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("et ce qui arrive en entier est rendu", async () => {
    servir = honorer(CORPS);
    expect((await demander()).donnees?.equals(CORPS)).toBe(true);
  });
});

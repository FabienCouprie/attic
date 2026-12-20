// electron/ollama.test.ts — Une demande à Ollama s'arrête, finit avec sa page, et n'a de délai que le sien.
//
// LE DÉFAUT, MESURÉ DANS ELECTRON LE 2026-12-19 contre un serveur qui tarde. « Arrêter » rendait
// `{"tues":0}` et la connexion restait ouverte ; une page rechargée et une fenêtre fermée la laissaient de
// même, et le modèle générait pour personne. « Délai max » réglé à 1 800 s, la demande tombait à 306 s sous
// « UND_ERR_HEADERS_TIMEOUT » : la borne de `fetch`, et non celle du nœud.
//
// LE SERVEUR EST VRAI, et c'est LUI qui dit si la connexion est fermée : Ollama n'arrête son modèle qu'à cela.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";

const require_ = createRequire(import.meta.url);
const { genererParOllama, listerLesModelesDOllama } = require_("./ollama.cjs");
const { poserHorsLigne } = require_("./hors-ligne.cjs");
const { annulerLesTravaux, arreterAvecLaPage, avecProprietaire, travauxEnCours } = require_("./travaux.cjs");

let serveur: Server;
let base = "";
let repondre: (req: IncomingMessage, res: ServerResponse) => void = () => {};
const recues: { methode?: string; chemin?: string; corps: any }[] = [];
let fermees = 0;

beforeEach(async () => {
  recues.length = 0;
  fermees = 0;
  vi.spyOn(console, "log").mockImplementation(() => {});
  serveur = createServer((req, res) => {
    const morceaux: Buffer[] = [];
    req.on("data", (d) => morceaux.push(d));
    req.on("end", () => {
      const texte = Buffer.concat(morceaux).toString("utf8");
      recues.push({ methode: req.method, chemin: req.url, corps: texte ? JSON.parse(texte) : null });
      res.on("close", () => { if (!res.writableEnded) fermees += 1; });
      repondre(req, res);
    });
  });
  await new Promise<void>((r) => { serveur.listen(0, "127.0.0.1", r); });
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});
afterEach(async () => {
  serveur.closeAllConnections();
  await new Promise((r) => { serveur.close(r); });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const json = (donnees: unknown, code = 200) => (_req: IncomingMessage, res: ServerResponse) => {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(donnees));
};
const jamais = () => { /* le modèle réfléchit */ };
const DEMANDE = { model: "m", prompt: "bonjour", timeout: 20_000 };
const demandeRecue = () => vi.waitFor(() => expect(recues).toHaveLength(1), { timeout: 5000 });
const connexionFermee = () => vi.waitFor(() => expect(fermees, "Ollama génère encore").toBe(1), { timeout: 5000 });

describe("une demande à Ollama qui dure", () => {
  it("« ARRÊTER » FERME SA CONNEXION, et elle sort du registre", async () => {
    repondre = jamais;
    const rendu = avecProprietaire(7, () => genererParOllama(base, DEMANDE));
    await demandeRecue();
    expect(travauxEnCours(7), "aucun travail à couper").toBe(1);
    expect(annulerLesTravaux(8), "l'autre fenêtre ne l'arrête pas").toBe(0);
    expect(annulerLesTravaux(7)).toBe(1);
    expect((await rendu).erreur).toMatch(/arrêtée/);
    await connexionFermee();
    expect(travauxEnCours(7)).toBe(0);
  });

  it.each(["destroyed", "render-process-gone", "did-navigate"])("SA PAGE N'EST PLUS LÀ (%s) : elle s'arrête aussi", async (evenement) => {
    const app = new EventEmitter();
    arreterAvecLaPage(app);
    const page = Object.assign(new EventEmitter(), { id: `page-${evenement}` });
    app.emit("web-contents-created", {}, page);
    repondre = jamais;
    const rendu = avecProprietaire(page.id, () => genererParOllama(base, DEMANDE));
    await demandeRecue();
    page.emit(evenement);
    expect((await rendu).erreur).toMatch(/arrêtée/);
    await connexionFermee();
  });

  it("COUPÉE PENDANT QUE LA RÉPONSE ARRIVE, elle s'arrête de même", async () => {
    repondre = (_req, res) => { res.writeHead(200); res.write('{"message":'); };
    const rendu = avecProprietaire(9, () => genererParOllama(base, DEMANDE));
    await demandeRecue();
    await new Promise((r) => { setTimeout(r, 100); });
    annulerLesTravaux(9);
    expect((await rendu).erreur).toMatch(/arrêtée/);
    await connexionFermee();
    expect(travauxEnCours(9)).toBe(0);
  });

  it("LE DÉLAI EST CELUI DU NŒUD, se dit, et ferme la connexion", async () => {
    repondre = jamais;
    const r = await genererParOllama(base, { ...DEMANDE, timeout: 150 });
    expect(r.erreur).toContain("Délai dépassé");
    expect(r.erreur).toContain("Délai max");
    await connexionFermee();
    expect(travauxEnCours()).toBe(0);
  });

  it("ET N'EN A PAS D'AUTRE : ni `fetch`, qui abandonne à 300 s, ni délai posé sur la connexion", async () => {
    // LA BORNE DE CINQ MINUTES NE S'ATTEND PAS DANS UN TEST : elle a été mesurée dans Electron, 320 s.
    const fetchInterdit = vi.fn(() => { throw new Error("fetch"); });
    vi.stubGlobal("fetch", fetchInterdit);
    repondre = json({ message: { content: "salut" } });
    expect(await genererParOllama(base, DEMANDE)).toEqual({ reponse: "salut" });
    expect(fetchInterdit).not.toHaveBeenCalled();
    const code = readFileSync(new URL("./ollama.cjs", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/\.setTimeout\(|\btimeout:/);
  });
});

describe("ce qu'Ollama reçoit et rend", () => {
  it("reçoit la demande entière, en une fois, accents compris", async () => {
    repondre = json({ message: { content: "ok" } });
    await genererParOllama(base, { model: "qwen3:4b", prompt: "Écris « été »", options: { seed: 3 }, format: "json", keepAlive: 0 });
    expect(recues).toEqual([{
      methode: "POST", chemin: "/api/chat",
      corps: {
        model: "qwen3:4b", messages: [{ role: "user", content: "Écris « été »" }], stream: false, think: false,
        options: { seed: 3 }, format: "json", keep_alive: 0,
      },
    }]);
    expect(travauxEnCours(), "une demande finie reste au registre").toBe(0);
  });

  it("rend un texte coupé au milieu d'un caractère, entier", async () => {
    const octets = Buffer.from(JSON.stringify({ message: { content: "été" } }), "utf8");
    const milieu = octets.indexOf(0xc3) + 1;
    repondre = (_req, res) => { res.writeHead(200); res.write(octets.subarray(0, milieu)); setTimeout(() => res.end(octets.subarray(milieu)), 30); };
    expect(await genererParOllama(base, DEMANDE)).toEqual({ reponse: "été" });
  });

  it.each([
    ["la réponse seule", { content: "a <think>b</think> c" }, false, "c"],
    ["le raisonnement dans le texte", { content: "<think>b</think> c" }, true, "b"],
    ["le raisonnement à part", { content: "c", thinking: " b " }, true, "b"],
    ["une réponse sans balise", { content: " c " }, false, "c"],
    ["rien après la balise : le texte entier", { content: "<think>b</think>" }, false, "<think>b</think>"],
  ])("sépare le raisonnement : %s", async (_nom, message, thinking, attendu) => {
    repondre = json({ message });
    expect(await genererParOllama(base, { ...DEMANDE, thinking })).toEqual({ reponse: attendu });
  });

  it("dit le refus du serveur, avec sa raison", async () => {
    repondre = json({ error: "model 'm' not found" }, 404);
    expect(await genererParOllama(base, DEMANDE)).toEqual({ erreur: "Ollama HTTP 404 — model 'm' not found" });
  });

  it("dit un serveur absent avec son adresse, et un serveur qui coupe sans répondre", async () => {
    repondre = (req) => { req.socket.destroy(); };
    expect((await genererParOllama(base, DEMANDE)).erreur).toContain("a fermé la connexion avant d'avoir répondu");
    const mort = createServer();
    await new Promise<void>((r) => { mort.listen(0, "127.0.0.1", r); });
    const port = (mort.address() as AddressInfo).port;
    await new Promise((r) => { mort.close(r); });
    expect((await genererParOllama(`http://127.0.0.1:${port}`, DEMANDE)).erreur).toMatch(new RegExp(`injoignable sur http://127.0.0.1:${port}`));
    expect((await listerLesModelesDOllama(`http://127.0.0.1:${port}`)).erreur).toContain("injoignable");
    expect(travauxEnCours()).toBe(0);
  });

  it("liste les modèles installés", async () => {
    repondre = json({ models: [{ name: "qwen3:4b" }, { name: "gemma4:12b" }] });
    expect(await listerLesModelesDOllama(base)).toEqual({ modeles: ["qwen3:4b", "gemma4:12b"] });
    expect(recues).toEqual([{ methode: "GET", chemin: "/api/tags", corps: null }]);
  });
});

describe("hors ligne strict (pièce C7)", () => {
  afterEach(() => poserHorsLigne(false));

  it("UN SERVEUR SUR UNE AUTRE MACHINE N'EST PAS JOINT, celui de cette machine le reste", async () => {
    poserHorsLigne(true);
    repondre = (_req, res) => { res.end(JSON.stringify({ message: { content: "ici" }, models: [] })); };
    for (const refusee of [genererParOllama("http://192.0.2.1:11434", { model: "m", prompt: "p" }), listerLesModelesDOllama("http://192.0.2.1:11434")]) {
      expect(travauxEnCours(), "aucune demande n'est partie").toBe(0);
      expect((await refusee).erreur).toMatch(/^Hors ligne strict .* Ollama vers http:\/\/192\.0\.2\.1:11434 refusé/);
    }
    expect(await genererParOllama(base, { model: "m", prompt: "p" })).toEqual({ reponse: "ici" });
  });
});

// audio/carte-onnx.test.ts — Une session sur la carte graphique, et la carte qui lâche (D16-C).
//
// CE QUE CE FICHIER TIENT. Mesuré le 2026-12-12 dans Electron : après une chute du processus GPU, la
// session MDX-Net gardée par le worker ONNX échouait, puis bloquait sans fin. Le worker doit donc dire
// à la page que la carte a lâché, de deux façons : quand l'appareil WebGPU annonce sa perte (D16-B),
// et quand une session sur la carte lève (D16-A). Une session repliée sur le wasm n'est pas sur la
// carte. UN FAUX APPAREIL tient la place de celui d'onnxruntime-web, et une fausse création de session
// celle du modèle ; la chute elle-même ne se voit que dans l'application.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as ort from "onnxruntime-web";

import { carteEnPanne, estSurLaCarte, noterSession, quandLaCarteLache } from "./carte-onnx";
import { preparerSession } from "./ia";
import { separerMdx } from "./inference-onnx";

/** Un appareil dont on déclenche la perte à la main. */
function fauxAppareil() {
  let perdre!: (info: { message: string; reason: string }) => void;
  const lost = new Promise<{ message: string; reason: string }>((ok) => { perdre = ok; });
  return { appareil: { lost }, perdre };
}

function poserAppareil(appareil: object | undefined) {
  Object.defineProperty(ort.env.webgpu, "device", { value: appareil, configurable: true, writable: true });
}

const tour = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  quandLaCarteLache(null);
  poserAppareil(undefined);
  vi.restoreAllMocks();
});

describe("une session sur la carte", () => {
  it("est sur la carte si on l'a demandée avec webgpu ET que l'appareil existe ; sinon non", () => {
    const { appareil } = fauxAppareil();
    const [a, b, c] = [{}, {}, {}];
    noterSession(a, ["webgpu", "wasm"]);
    expect(estSurLaCarte(a), "sans appareil, c'est le repli sur le wasm").toBe(false);
    poserAppareil(appareil);
    noterSession(b, ["webgpu", "wasm"]);
    noterSession(c, ["wasm"]);
    expect(estSurLaCarte(b)).toBe(true);
    expect(estSurLaCarte(c)).toBe(false);
  });

  it("D16-B : la perte de l'appareil se signale, une fois par appareil", async () => {
    const { appareil, perdre } = fauxAppareil();
    poserAppareil(appareil);
    const signaux: string[] = [];
    quandLaCarteLache((raison) => signaux.push(raison));
    noterSession({}, ["webgpu", "wasm"]);
    noterSession({}, ["webgpu", "wasm"]);
    expect(signaux).toEqual([]);
    perdre({ message: "Device was lost", reason: "unknown" });
    await tour();
    expect(signaux).toEqual(["Device was lost"]);
  });

  it("D16-A : la carte en panne se signale avec la raison ; débranché, rien ne part", () => {
    const signaux: string[] = [];
    carteEnPanne("rien n'écoute");
    quandLaCarteLache((raison) => signaux.push(raison));
    carteEnPanne("createBuffer failed");
    expect(signaux).toEqual(["createBuffer failed"]);
  });
});

describe("le séparateur MDX-Net et la carte", () => {
  const demande = (fournisseur: string, cle: string) => ({
    type: "separer-mdx" as const, cle, modele: new ArrayBuffer(8), fournisseur, canaux: [new Float32Array(4)],
  });
  const sessionQuiLeve = () => ({
    inputNames: ["entree"], outputNames: ["sortie"],
    run: () => Promise.reject(new Error("createBuffer failed, size (8388608) is too large")),
  }) as unknown as ort.InferenceSession;

  it("preparerSession suit une session créée sur la carte, et pas une session en wasm", async () => {
    const { appareil } = fauxAppareil();
    poserAppareil(appareil);
    vi.spyOn(ort.InferenceSession, "create").mockImplementation(async () => sessionQuiLeve());
    expect(estSurLaCarte(await preparerSession(new ArrayBuffer(8), "Auto"))).toBe(true);
    expect(estSurLaCarte(await preparerSession(new ArrayBuffer(8), "CPU (WASM)"))).toBe(false);
  });

  it("une séparation qui lève sur la carte la signale ; en wasm, elle ne signale rien", async () => {
    const { appareil } = fauxAppareil();
    poserAppareil(appareil);
    vi.spyOn(ort.InferenceSession, "create").mockImplementation(async () => sessionQuiLeve());
    const signaux: string[] = [];
    quandLaCarteLache((raison) => signaux.push(raison));
    await expect(separerMdx(demande("Auto", "carte-1"), () => {})).rejects.toThrow("createBuffer failed");
    expect(signaux).toHaveLength(1);
    expect(signaux[0]).toContain("createBuffer failed");
    await expect(separerMdx(demande("CPU (WASM)", "wasm-1"), () => {})).rejects.toThrow("createBuffer failed");
    expect(signaux).toHaveLength(1);
  });
});

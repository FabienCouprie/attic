// plugins/arret-des-ouvriers.test.ts — « Arrêter » termine le worker d'un calcul hors du fil.
//
// POURQUOI CE TEST. Relevé le 2026-12-12 dans l'application : les trois socles des calculs hors du
// fil, `parCanal`, `parLot` et `parUneFois`, ne recevaient pas le signal de la passe. Sur
// « Reconstruction de phase (PGHI) », 31,7 s de calcul, « Arrêter » à 1,5 s ne changeait rien
// pendant 32,7 s : le nœud restait « En cours », le worker allait au bout, puis son calcul était
// jeté. `onnx-hors-fil.ts` faisait déjà juste, et c'est son modèle qui est repris : à l'arrêt, le
// worker est terminé et l'appel lève une annulation.
//
// MAGENTA AUSSI, pour une raison de plus. Son worker est partagé, mène ses demandes de front, et sa
// file répond par ordre d'arrivée : maintenant que la passe n'attend plus un nœud arrêté, la réponse
// d'une demande abandonnée, restée en tête de file, aurait été servie à la demande suivante.
//
// UN FAUX `Worker` tient la place du vrai : il note ce qu'on lui poste et s'il a été terminé.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { estAnnulation } from "../core/annulation";

class FauxWorker extends EventTarget {
  static crees: FauxWorker[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  postes: unknown[] = [];
  termine = false;
  constructor() { super(); FauxWorker.crees.push(this); }
  postMessage(m: unknown) { this.postes.push(m); }
  terminate() { this.termine = true; }
  repondre(data: unknown) {
    const e = new MessageEvent("message", { data });
    this.onmessage?.(e);
    this.dispatchEvent(e);
  }
}

const creerWorker = () => new Worker("faux");
/** Laisse l'appel créer ses ouvriers et poster, ce qu'il fait après un tour de promesse. */
const souffler = () => new Promise((r) => setTimeout(r, 0));
const raisonDe = (p: Promise<unknown>) => p.then(() => "réglée", (e) => e);

beforeEach(() => {
  FauxWorker.crees = [];
  vi.stubGlobal("Worker", FauxWorker);
  vi.resetModules();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("l'arrêt d'un calcul hors du fil", () => {
  it("PAR CANAL : L'ARRÊT TERMINE LE WORKER et l'appel lève une annulation", async () => {
    const { parCanal } = await import("./hors-fil");
    const arret = new AbortController();
    const p = parCanal([new Float32Array(4), new Float32Array(4)], {}, { creerWorker, calcul: () => 0, signal: arret.signal });
    await souffler();
    expect(FauxWorker.crees).toHaveLength(1);
    arret.abort();
    const raison = await raisonDe(p);
    expect(estAnnulation(raison), `rejetée par ${raison}`).toBe(true);
    expect(FauxWorker.crees[0].termine).toBe(true);
  });

  it("PAR CANAL : UN AVANCEMENT QUI LÈVE termine le worker et rejette par cette exception", async () => {
    const { parCanal } = await import("./hors-fil");
    const p = parCanal([new Float32Array(4)], {}, {
      creerWorker, calcul: () => 0, signal: undefined, surProgres: () => { throw new Error("arrêt demandé"); },
    });
    await souffler();
    FauxWorker.crees[0].repondre({ type: "progress", canal: 1, canaux: 1 });
    await expect(p).rejects.toThrow("arrêt demandé");
    expect(FauxWorker.crees[0].termine).toBe(true);
  });

  it("PAR CANAL : UN SIGNAL DÉJÀ ABATTU ne démarre aucun worker, et la réponse ordinaire passe toujours", async () => {
    const { parCanal } = await import("./hors-fil");
    const arret = new AbortController();
    arret.abort();
    expect(estAnnulation(await raisonDe(parCanal([new Float32Array(4)], {}, { creerWorker, calcul: () => 0, signal: arret.signal })))).toBe(true);
    expect(FauxWorker.crees).toHaveLength(0);

    const p = parCanal([new Float32Array(4)], {}, { creerWorker, calcul: () => 0, signal: new AbortController().signal });
    await souffler();
    FauxWorker.crees[0].repondre({ type: "done", resultats: [7] });
    expect(await p).toEqual([7]);
  });

  it("PAR LOT : L'ARRÊT TERMINE TOUS LES OUVRIERS, y compris celui qui a déjà répondu", async () => {
    const { parLot } = await import("./hors-lot");
    const arret = new AbortController();
    const p = parLot(4, {}, { creerWorker, preparer: () => null, calcul: () => 0, ouvriers: 2, signal: arret.signal });
    await souffler();
    expect(FauxWorker.crees).toHaveLength(2);
    FauxWorker.crees[0].repondre({ type: "done", taches: [0, 2], resultats: [0, 0] });
    arret.abort();
    expect(estAnnulation(await raisonDe(p))).toBe(true);
    expect(FauxWorker.crees.map((w) => w.termine)).toEqual([true, true]);
  });

  it("UNE FOIS : L'ARRÊT TERMINE L'OUVRIER et l'appel lève une annulation", async () => {
    const { parUneFois } = await import("./hors-lot");
    const arret = new AbortController();
    const p = parUneFois({}, { creerWorker, calcul: () => 0, signal: arret.signal });
    await souffler();
    arret.abort();
    expect(estAnnulation(await raisonDe(p))).toBe(true);
    expect(FauxWorker.crees[0].termine).toBe(true);
  });

  it("MAGENTA : L'ARRÊT TERMINE SON WORKER PARTAGÉ, et la demande suivante n'en reçoit pas la réponse", async () => {
    const { runMagenta } = await import("./magenta");
    const arret = new AbortController();
    const premiere = runMagenta({ ...ctxDEssai(), signal: arret.signal } as never, "drums", {});
    await souffler();
    const ancien = FauxWorker.crees[0];
    arret.abort();
    expect(estAnnulation(await raisonDe(premiere))).toBe(true);
    expect(ancien.termine).toBe(true);

    const seconde = runMagenta({ ...ctxDEssai(), signal: new AbortController().signal } as never, "melody", {});
    await souffler();
    expect(FauxWorker.crees, "un worker neuf pour la demande suivante").toHaveLength(2);
    // La réponse de l'abandonnée, si elle arrivait encore, n'atteint personne : l'ancien est terminé.
    FauxWorker.crees[1].repondre({ type: "result", payload: "la seconde" });
    expect(await seconde).toBe("la seconde");
  });
});

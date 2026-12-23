// plugins/dire-melodie.test.ts — Ce que le composant refuse, ce qu'il demande au worker, ce qu'il en dit.
//
// Le worker est doublé : le modèle n'est pas dans le dépôt. `tests-e2e/kokoro-dans-electron.spec.ts` le
// fait parler pour de vrai, dans l'application construite.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import type { Sequence } from "../audio/sequence";
import type { DemandeDire, ResultatDeParole } from "../audio/parole-melodie/moteur";
import { fiches } from "./dire-melodie";

const [fiche] = fiches;
const notes = (...n: [number, number, number][]): Sequence =>
  ({ notes: n.map(([debut, fin, note]) => ({ debut, fin, note, velocite: 80 })) });
const MELODIE = notes([0, 0.5, 69], [0.5, 1, 71], [1, 1.5, 67]);

let demandes: DemandeDire[] = [];
let reponse: ResultatDeParole;
class FauxWorker extends EventTarget {
  postMessage(d: DemandeDire) {
    demandes.push(d);
    queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { type: "done", requestId: d.requestId, frequence: 24000, resultat: reponse } })));
  }
  terminate() { /* rien à fermer */ }
}

const parler = (sequence: unknown, texte: unknown, reglages: Record<string, number> = {}) =>
  fiche.executer(ctxDEssai([sequence, texte], reglages) as unknown as Parameters<typeof fiche.executer>[0]);

beforeEach(() => {
  demandes = [];
  reponse = { ok: true, son: new Float32Array(48000).fill(0.1), syllabes: 3, phrases: 1, dites: 1, retard: 0 };
  vi.stubGlobal("Worker", FauxWorker);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("ce que le composant refuse", () => {
  it.each([
    ["sans séquence", null, "un texte", "Aucune séquence reçue."],
    ["une séquence vide", { notes: [] }, "un texte", "Aucune séquence reçue."],
    ["sans texte", MELODIE, null, "Aucun texte reçu."],
    ["un texte blanc", MELODIE, "  \n ", "Aucun texte reçu."],
    ["un accord", notes([0, 1, 60], [0, 1, 64]), "un texte", "La séquence porte des notes qui se chevauchent : n'en garder qu'une voix."],
  ])("%s", async (_, sequence, texte, message) => {
    expect(await parler(sequence, texte)).toEqual({ valeurs: [null], erreur: true, message });
    expect(demandes).toEqual([]);
  });

  it("un texte trop long pour la mélodie, avec les deux nombres", async () => {
    reponse = { ok: false, code: "texte-trop-long", syllabes: 40, secondes: 1.5 };
    expect((await parler(MELODIE, "trop")).message).toBe("40 syllabes pour 1.5 s de mélodie : huit par seconde au plus.");
  });
});

describe("ce qu'il demande et ce qu'il rend", () => {
  it("LA MÉLODIE PART AU REGISTRE DE LA VOIX, et le message dit de combien", async () => {
    const r = await parler(MELODIE, "Bonjour toi");
    expect(demandes[0].notes.map((n) => n.midi)).toEqual([57, 59, 55]);
    expect(demandes[0]).toMatchObject({ duree: 1.5, texte: "Bonjour toi", rythme: 1 });
    expect(r.message).toBe("3 syllabes · 3 notes · 1 phrase · −1 octave");
    const audio = r.valeurs[0] as AudioBuffer;
    expect([audio.numberOfChannels, audio.sampleRate, audio.length]).toEqual([1, 24000, 48000]);
  });

  it("LES DEUX RÉGLAGES CHANGENT LA DEMANDE", async () => {
    await parler(MELODIE, "la", { "Rythme de la musique": 40, Intervalles: 0 });
    expect(demandes[0].rythme).toBeCloseTo(0.4);
    expect(new Set(demandes[0].notes.map((n) => n.midi)).size).toBe(1);
  });

  it("la durée voulue de la séquence est gardée, silence final compris", async () => {
    await parler({ ...MELODIE, duree: 4 }, "la");
    expect(demandes[0].duree).toBe(4);
  });

  it("les phrases sans parole et le retard se disent, dans les deux langues", async () => {
    reponse = { ok: true, son: new Float32Array(10), syllabes: 1, phrases: 4, dites: 1, retard: 0.42 };
    expect((await parler(MELODIE, "la")).message).toBe("1 syllabe · 3 notes · 1 phrase dite sur 4 · −1 octave · jusqu'à 0,42 s de retard");
    vi.stubGlobal("localStorage", { getItem: (c: string) => (c === "attic-lang" ? "en" : null) });
    expect((await parler(MELODIE, "la")).message).toBe("1 syllable · 3 notes · 1 of 4 phrases spoken · −1 octave · up to 0.42 s behind");
  });
});

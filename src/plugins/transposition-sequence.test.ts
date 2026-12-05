// plugins/transposition-sequence.test.ts — Une transposition de 2,38 demi-tons arrive-t-elle au son
// par le câble de séquence ?
//
// LE CHEMIN ENTIER. Le réglage passe par le calage de l'inspecteur, le composant transpose, et
// « Point d'écoute séquence » rend le son, à son timbre par défaut, une sinusoïde : la hauteur
// mesurée est celle de la note. Décision de Fabien du 2026-12-05, « le son, le MIDI et les
// séquences ».
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";

import { ctxDEssai } from "../core/contexte-essai";
import { picEnCents } from "../audio/pic-en-cents-essai";
import type { Sequence } from "../audio/sequence";
import { calerParametre } from "../ui/caler-parametre";
import { fiches as fichesRendu } from "./sequence";
import { fiches } from "./sequence-formes";

const fiche = fiches.find((f) => f.id === "transposition-sequence")!;
const rendu = fichesRendu.find((f) => f.id === "rendu-sequence")!;

async function transposer(entree: Sequence, demiTons: number) {
  return fiche.executer(ctxDEssai([entree], { Transposition: demiTons }, { ficheId: fiche.id }) as never);
}

describe("Transposition de séquence", () => {
  it("le réglage rend 2,38 tel quel au calage de l'inspecteur", () => {
    const p = fiche.parametres.find((x) => x.nom === "Transposition")!;
    expect(calerParametre(p, 2.38)).toBe(2.38);
  });

  it("un la à 440 Hz transposé de 2,38 sonne à 238 cents, à moins d'un demi-cent", async () => {
    const entree: Sequence = { notes: [{ note: 69, velocite: 100, debut: 0, fin: 2 }], tempo: 120 };
    const transposee = (await transposer(entree, 2.38)).valeurs[0];
    const r = await rendu.executer(ctxDEssai([transposee], {}, { ficheId: rendu.id }) as never);
    const son = r.valeurs[0] as AudioBuffer;
    const x = son.getChannelData(0).slice(Math.floor(0.25 * son.length), Math.floor(0.75 * son.length));
    const mesure = picEnCents(x, son.sampleRate, 440, 178, 298);
    expect(Math.abs(mesure - 238), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });

  it("le dixième canal ne bouge pas, et tout ce qui n'est pas une hauteur est gardé", async () => {
    const entree: Sequence = {
      notes: [
        { note: 60, velocite: 90, debut: 0, fin: 0.5, canal: 2, voix: 1 },
        { note: 36, velocite: 110, debut: 0, fin: 0.1, canal: 9 },
        { note: 64.5, velocite: 70, debut: 0.5, fin: 1 },
      ],
      tempo: 96, duree: 2, titre: "essai", arbre: "(4/4 (1 1 -2))", voix: [{ numero: 1, nom: "haut" }],
    };
    const r = await transposer(entree, -1.25);
    const sortie = r.valeurs[0] as Sequence;
    expect(sortie.notes).toEqual([
      { note: 58.75, velocite: 90, debut: 0, fin: 0.5, canal: 2, voix: 1 },
      { note: 36, velocite: 110, debut: 0, fin: 0.1, canal: 9 },
      { note: 63.25, velocite: 70, debut: 0.5, fin: 1 },
    ]);
    expect({ ...sortie, notes: [] }).toEqual({ ...entree, notes: [] });
    expect(r.message).toContain("2 notes transposées de -1.25 demi-tons");
    expect(r.message).toContain("1 frappes laissées en place");
  });

  it("une hauteur qui sortirait de 0 à 127 y est ramenée, et le message le dit", async () => {
    const entree: Sequence = { notes: [{ note: 126, velocite: 100, debut: 0, fin: 1 }, { note: 60, velocite: 100, debut: 1, fin: 2 }] };
    const r = await transposer(entree, 2.38);
    expect((r.valeurs[0] as Sequence).notes.map((n) => n.note)).toEqual([127, 62.38]);
    expect(r.message).toContain("1 hauteurs ramenées entre 0 et 127");
  });

  it("à zéro, les hauteurs sortent telles quelles", async () => {
    const entree: Sequence = { notes: [{ note: 69.5, velocite: 100, debut: 0, fin: 1 }] };
    const r = await transposer(entree, 0);
    expect((r.valeurs[0] as Sequence).notes).toEqual(entree.notes);
  });
});

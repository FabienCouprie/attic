// plugins/synthe-soustractif.test.ts — Le « Synthé soustractif », lancé comme le moteur le lance.
//
// LE GARDE EXERCE LA FICHE, et non le module seul : la lecture du fichier, les réglages lus par leur nom,
// le plafond de la crête. Ce que le rendu promet pièce par pièce est tenu par `audio/synthe-soustractif.test.ts`
// et `audio/filtre-echelle.test.ts`.

import { describe, expect, it } from "vitest";
import { fiches } from "./synthe-soustractif";
import { lancerFiche, type FicheLancable, type Reglages } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";

const fiche = fiches.find((f) => f.id === "synthe-soustractif") as unknown as FicheLancable;

async function lancer(reglages: Reglages, entrees: unknown[] = [null]) {
  const r = await lancerFiche(fiche, reglages, { entrees });
  expect(r.levee, "le nœud a levé").toBeNull();
  return r;
}

const crete = (b: AudioBuffer) => Math.max(...[0, 1].map((c) => b.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));

describe("le synthé soustractif, lancé comme le moteur", () => {
  it("SANS MIDI, IL JOUE SON DO 3 en stéréo, une seconde et demie et son relâchement, à un niveau sûr", async () => {
    const r = await lancer({});
    const b = r.valeurs[0] as AudioBuffer;
    expect(b.numberOfChannels).toBe(2);
    expect(b.length / b.sampleRate).toBeCloseTo(1.9, 1);
    expect(crete(b)).toBeGreaterThan(0.05);
    expect(crete(b)).toBeLessThanOrEqual(0.99);
    expect(r.message).toMatch(/^1 notes · 1\.9 s$/);
  });

  it("À RÉSONANCE PLEINE, SUR UN ACCORD À SEPT VOIX D'UNISSON, la crête reste sous 0,99", async () => {
    const accord = [48, 55, 60, 64, 67, 72].map((note) => ({ note, velocite: 127, debut: 0, fin: 1 }));
    const r = await lancer({ Résonance: 100, Unisson: 7, Volume: 100, Coupure: 300, Mélange: 50 }, [notesVersFichierMidi(accord, 120)]);
    expect(crete(r.valeurs[0] as AudioBuffer)).toBeLessThanOrEqual(0.99);
  });

  it("UN FICHIER QUI N'A QUE LE CANAL 10 est refusé, en le disant", async () => {
    const batterie = notesVersFichierMidi([{ note: 36, velocite: 100, debut: 0, fin: 0.2 }], 120, 9);
    const r = await lancerFiche(fiche, {}, { entrees: [batterie] });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toMatch(/canal 10/);
  });

  it("LES CHOIX SE LISENT PAR LEUR LIBELLÉ COMME PAR LEUR IDENTIFIANT", async () => {
    // UN NOMBRE ET NON DEUX TABLEAUX : deux tampons entiers qui diffèrent font calculer un écart très long.
    const ecart = (a: AudioBuffer, b: AudioBuffer) => {
      const x = a.getChannelData(0), y = b.getChannelData(0);
      let e = Math.abs(x.length - y.length);
      for (let i = 0; i < Math.min(x.length, y.length); i++) e = Math.max(e, Math.abs(x[i] - y[i]));
      return e;
    };
    const parLibelle = (await lancer({ "Onde 1": "Triangle", Pente: "12 dB par octave" })).valeurs[0] as AudioBuffer;
    const parIdentifiant = (await lancer({ "Onde 1": "triangle", Pente: "12" })).valeurs[0] as AudioBuffer;
    expect(ecart(parLibelle, parIdentifiant)).toBe(0);
    const scie = (await lancer({})).valeurs[0] as AudioBuffer;
    expect(ecart(parLibelle, scie)).toBeGreaterThan(0.01);
  });
});

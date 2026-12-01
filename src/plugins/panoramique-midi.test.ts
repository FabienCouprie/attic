// plugins/panoramique-midi.test.ts — « Panoramique MIDI » écrit-il sa position, et elle seule ?
//
// Le rendu du contrôleur 10 est éprouvé dans `audio/sf2-panoramique-rendu.test.ts`. Ici : la valeur
// écrite pour chaque position, sur chaque canal joué et au tic zéro, les panoramiques retirés, et tout
// le reste qui traverse à l'identique.
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { fiches } from "./panoramique-midi";
import { placerMidi, valeurDePanoramique } from "../audio/panoramique-midi";
import { analyserMidi } from "../audio/midi";
import { ctxDEssai } from "../core/contexte-essai";

const fiche = fiches.find((f) => f.id === "panoramique-midi")!;

/** Deux canaux sur deux pistes, un programme, un volume et un panoramique déjà écrit sur le canal 2. */
function octets(): Uint8Array {
  const piste1: any[] = [
    { deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: 500_000 },
    { deltaTime: 0, type: "programChange", channel: 0, programNumber: 23 },
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 60, velocity: 80 },
    { deltaTime: 480, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
    { deltaTime: 0, meta: true, type: "endOfTrack" },
  ];
  const piste2: any[] = [
    { deltaTime: 0, type: "controller", channel: 2, controllerType: 7, value: 90 },
    { deltaTime: 120, type: "controller", channel: 2, controllerType: 10, value: 10 },
    { deltaTime: 120, type: "noteOn", channel: 2, noteNumber: 48, velocity: 70 },
    { deltaTime: 480, type: "noteOff", channel: 2, noteNumber: 48, velocity: 0 },
    { deltaTime: 0, meta: true, type: "endOfTrack" },
  ];
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: 2, ticksPerBeat: 480 }, tracks: [piste1, piste2] } as never));
}

/** Les événements de canal d'un fichier, au tic absolu, sans les panoramiques. */
function sansPanoramique(o: Uint8Array) {
  return parseMidi(o).tracks.map((p) => {
    let t = 0;
    return p.flatMap((e: any) => {
      t += e.deltaTime;
      return e.type === "controller" && e.controllerType === 10 ? [] : [{ ...e, deltaTime: t }];
    });
  });
}

const panoramiques = (o: Uint8Array) => parseMidi(o).tracks.flat()
  .filter((e: any) => e.type === "controller" && e.controllerType === 10)
  .map((e: any) => [e.channel, e.value]);

describe("Panoramique MIDI", () => {
  it("LA POSITION DONNE LA VALEUR : −100 à 0, −50 à 32, 0 à 64, 50 à 96, 100 à 127, bornée au-delà", () => {
    expect([-100, -50, 0, 50, 100, -250, 300].map(valeurDePanoramique)).toEqual([0, 32, 64, 96, 127, 0, 127]);
  });

  it("CHAQUE CANAL JOUÉ REÇOIT LA POSITION AU TIC ZÉRO, et l'ancien panoramique est retiré", () => {
    const p = placerMidi(octets(), -40);
    expect(p.canaux).toEqual([0, 2]);
    expect(p.retires).toBe(1);
    expect(panoramiques(p.octets)).toEqual([[0, 38], [2, 38]]);
    const { controleurs } = analyserMidi(parseMidi(p.octets));
    expect(controleurs.get(0)).toContainEqual({ instant: 0, controleur: 10, valeur: 38 });
    expect(controleurs.get(2)?.filter((c) => c.controleur === 10)).toEqual([{ instant: 0, controleur: 10, valeur: 38 }]);
  });

  it("TOUT LE RESTE TRAVERSE À SON TIC : notes, programme, volume, tempo", () => {
    expect(sansPanoramique(placerMidi(octets(), 70).octets)).toEqual(sansPanoramique(octets()));
  });

  it("LE NŒUD REND LE FICHIER PLACÉ ET DIT CE QU'IL A ÉCRIT, dans la langue de l'interface", async () => {
    const entree = new File([octets() as BlobPart], "voix.mid", { type: "audio/midi" });
    const r = await fiche.executer(ctxDEssai([entree], { Position: 50 }, { ficheId: "panoramique-midi" }) as never) as
      { valeurs: unknown[]; message?: string };
    expect(panoramiques(new Uint8Array(await (r.valeurs[0] as File).arrayBuffer()))).toEqual([[0, 96], [2, 96]]);
    expect(r.message).toBe("c1+3 · position 50 · contrôleur 10 = 96 · 1 panoramique remplacé");
  });

  // REFUSÉ JUSQU'AU 2026-12-01 : une voix que la matrice tait jusqu'au bout arrêtait le graphe du compositeur.
  it("UN FICHIER SANS NOTE PASSE TEL QUEL, et l'entrée vide le dit", async () => {
    const vide = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [[{ deltaTime: 0, meta: true, type: "endOfTrack" }]] } as never));
    const recu = new File([vide as BlobPart], "v.mid");
    const r = await fiche.executer(ctxDEssai([recu], {}, { ficheId: "panoramique-midi" }) as never) as
      { valeurs: unknown[]; erreur?: boolean; message?: string };
    expect(r.erreur).toBeUndefined();
    expect(r.valeurs).toEqual([recu]);
    expect(r.message).toBe("Aucune note : le fichier passe tel quel.");
    const rien = await fiche.executer(ctxDEssai([null], {}, { ficheId: "panoramique-midi" }) as never) as { valeurs: unknown[] };
    expect(rien.valeurs).toEqual([null]);
  });
});

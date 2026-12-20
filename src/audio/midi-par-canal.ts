// audio/midi-par-canal.ts — Un fichier MIDI réduit à un seul canal, chaque événement à son instant.
//
// LES INSTANTS SONT GARDÉS. Dans une piste, chaque événement porte son délai depuis le précédent :
// en retirer un sans reporter son délai avance tout ce qui le suit. `filtrerCanauxMidi`
// (`midi-montage.ts`) le faisait jusqu'au 2026-12-04, sans effet tant que chaque canal avait sa
// propre piste. Mesuré le 2026-12-03 sur un fichier de format 0, deux canaux entrelacés dans une
// piste, une noire chacun à tour de rôle : le canal 1 y rejouait sa seconde note à 0,50 s au lieu de
// 1,00 s, et le canal 2 commençait à 0,00 s au lieu de 0,50 s. Ici, chaque événement gardé reprend
// son tick absolu, et le délai de ce qui reste se recalcule.
//
// CE QUI N'EST D'AUCUN CANAL suit chaque canal : le tempo, la mesure, la tonalité, les textes, les
// messages système exclusifs et la fin de piste. Un méta-événement « préfixe de canal » porte un
// canal, et il suit le sien.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";

type Evt = { deltaTime: number; type: string; channel?: number; [k: string]: unknown };
type Midi = { header: { format: number; numTracks: number; ticksPerBeat?: number }; tracks: Evt[][] };

/**
 * Les événements du canal `canal`, de 0 à 15, et ceux qui ne sont d'aucun canal, chacun à son tick.
 * Les pistes, la résolution et le format du fichier sont gardés.
 */
export function garderUnCanal(bytes: Uint8Array, canal: number): Uint8Array {
  const midi = parseMidi(bytes) as unknown as Midi;
  const tracks = midi.tracks.map((piste) => {
    let tick = 0, avant = 0;
    const gardes: Evt[] = [];
    for (const e of piste) {
      tick += e.deltaTime;
      if (typeof e.channel === "number" && e.channel !== canal) continue;
      gardes.push({ ...e, deltaTime: tick - avant });
      avant = tick;
    }
    return gardes;
  });
  return new Uint8Array(writeMidi({ header: midi.header, tracks } as never));
}

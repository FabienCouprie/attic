// audio/fm-midi-temps.test.ts — Ce que coûte un MIDI joué par les six opérateurs, rapporté au synthé soustractif.
//
// DÉCISION 7 DU PLAN (Fabien, 2026-12-03, notes partagées `fm-six-operateurs-midi-2026-12-03.md`) : le temps
// de rendu est borné après mesure sur une partition de référence.
//
// LE RELEVÉ DU 2026-12-03, sur huit mesures à 130 BPM (une basse en croches, une mélodie en noires, une nappe
// de trois notes par mesure, 120 notes, 14,8 s de musique), trois passages : 8,16 à 8,17 s pour le FM contre
// 0,65 à 0,71 s au synthé soustractif, un rapport de 11,4 à 12,5. Le coût est celui d'une note seule, que le
// nœud payait déjà : 74 ms par seconde de note aux réglages par défaut, dont 18 % pour la décimation, six
// opérateurs étant calculés à quatre fois la cadence. La descente du relâchement y ajoute 8 %. La borne est le
// double du rapport le plus haut, 25 ; le garde joue quatre mesures, pour ne pas peser sur la passe complète.
//
// LE GARDE MESURE UN RAPPORT ET NON UNE DURÉE, comme celui du synthé soustractif : la charge de la machine
// pèse sur les deux rendus, faits l'un après l'autre, et un temps absolu tomberait sous une passe complète.
// LE TÉMOIN EST LE SYNTHÉ SOUSTRACTIF, ET NON LE SOUNDFONT : tous deux sont en JavaScript pur, si bien que le
// garde tourne aussi sur l'intégration continue, où le SoundFont n'est pas.

import { describe, expect, it } from "vitest";
import { OPERATEURS } from "./fm-operateurs";
import { type ReglagesFmMidi, rendreFmMidi } from "./fm-midi";
import type { NoteMidi } from "./midi";
import { type ReglagesSynthe, rendreSynthe } from "./synthe-soustractif";

const SR = 44100, TEMPS = 60 / 130, MESURE = 4 * TEMPS, MESURES = 4;

/** Les réglages par défaut du nœud FM, recopiés. */
const FM: ReglagesFmMidi = {
  algorithme: "deux-piles", retroaction: 0, relachement: 0.3, velociteVolume: 0.6, velociteIndice: 0.5, volume: 0.8,
  operateurs: [[1, 1, 1.5], [2, 0.45, 1], [3, 0.3, 0.7], [1, 0.7, 0.5], [2, 0.4, 0.4], [3, 0.25, 0.3]]
    .slice(0, OPERATEURS).map(([rapport, niveau, declin]) => ({ rapport, niveau, declin })),
};
/** Les réglages par défaut du synthé soustractif, recopiés. */
const SOUSTRACTIF: ReglagesSynthe = {
  onde1: "sawtooth", onde2: "square", largeurImpulsion: 0.3, famille: "sinus-scie", position: 0.5, octave2: 0, desaccord2: 7,
  melange: 0.3, bruit: 0, unisson: 1, desaccordUnisson: 20, largeur: 0.6, coupure: 2000, resonance: 0.2, pente: 24, suivi: 0.5, quantite: 2,
  enveloppeFiltre: { attaque: 0.01, declin: 0.6, maintien: 0.3, relachement: 0.4 },
  enveloppeVolume: { attaque: 0.005, declin: 0.4, maintien: 0.7, relachement: 0.4 },
  velociteVolume: 0.6, velociteFiltre: 0.4, lfoOnde: "sine", lfoVitesse: 5, lfoHauteur: 0, lfoCoupure: 0, volume: 0.7,
};

/** Une basse en croches, une mélodie en noires et une nappe de trois notes par mesure. */
function partition(): NoteMidi[] {
  const notes: NoteMidi[] = [];
  for (let m = 0; m < MESURES; m++) {
    const t0 = m * MESURE;
    for (let k = 0; k < 8; k++) notes.push({ note: k % 2 ? 45 : 33, velocite: 110, debut: t0 + (k * TEMPS) / 2, fin: t0 + (k * TEMPS) / 2 + 0.2, canal: 0 });
    for (let k = 0; k < 4; k++) notes.push({ note: 72 + ((m + k) % 7), velocite: 100, debut: t0 + k * TEMPS, fin: t0 + (k + 0.9) * TEMPS, canal: 0 });
    for (const n of [57, 60, 64]) notes.push({ note: n, velocite: 90, debut: t0, fin: t0 + MESURE, canal: 0 });
  }
  return notes;
}

describe("le temps de rendu d'un MIDI par les six opérateurs", () => {
  it("LE FM NE COÛTE PAS PLUS QUE LA BORNE, rapporté au synthé soustractif sur la même partition", async () => {
    const notes = partition();
    let t = performance.now();
    await rendreFmMidi(notes, new Map(), FM, SR);
    const fm = performance.now() - t;
    t = performance.now();
    await rendreSynthe(notes, new Map(), SOUSTRACTIF, SR, () => 0.5);
    const soustractif = performance.now() - t;
    console.log(`[fm] ${(fm / 1000).toFixed(2)} s contre ${(soustractif / 1000).toFixed(2)} s au synthé soustractif, rapport ${(fm / soustractif).toFixed(2)}, ${notes.length} notes, ${(MESURES * MESURE).toFixed(1)} s de musique`);
    expect(fm / soustractif).toBeLessThanOrEqual(25);
  }, 300_000);
});

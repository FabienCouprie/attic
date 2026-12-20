// audio/synthe-soustractif-temps.test.ts — Le synthétiseur soustractif ne coûte pas plus du double du SoundFont.
//
// DÉCISION 8 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option A ») : la borne du temps de rendu est fixée après
// mesure, au plus le double du SoundFont. Relevé du 2026-12-02 sur 128 mesures à 130 BPM, quatre voix (basse
// en croches, mélodie, nappe de trois notes à sept voix d'unisson, arpège en doubles croches) : 31,1 s pour le
// synthé, 34,0 s pour FluidR3, un rapport de 0,91 pour un morceau de 236 s.
//
// LE GARDE MESURE UN RAPPORT ET NON UNE DURÉE : la charge de la machine pèse sur les deux rendus, faits l'un
// après l'autre, et un temps absolu tomberait sous une passe complète. Il joue trente-deux mesures.
//
// IL NE TOURNE QUE LÀ OÙ LE SOUNDFONT EST : `public/sf2/FluidR3_GM.sf2` n'est pas versionné, et l'intégration
// continue ne le télécharge pas. Il s'y déclare SAUTÉ, et non vert.

import "node-web-audio-api/polyfill.js";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { NoteMidi } from "./midi";
import { rendreAvecSF2 } from "./midi-soundfont";
import { analyserSF2 } from "./soundfont";
import { type ReglagesSynthe, rendreSynthe } from "./synthe-soustractif";

const FLUIDR3 = fileURLToPath(new URL("../../public/sf2/FluidR3_GM.sf2", import.meta.url));
const SR = 44100, TEMPS = 60 / 130, MESURE = 4 * TEMPS, MESURES = 32;

const BASE: ReglagesSynthe = {
  onde1: "sawtooth", onde2: "square", largeurImpulsion: 0.3, famille: "sinus-scie", position: 0.5, octave2: 0, desaccord2: 7,
  melange: 0.3, bruit: 0, unisson: 1, desaccordUnisson: 20, largeur: 0.6, coupure: 2000, resonance: 0.2, pente: 24, suivi: 0.5, quantite: 2,
  enveloppeFiltre: { attaque: 0.01, declin: 0.6, maintien: 0.3, relachement: 0.4 },
  enveloppeVolume: { attaque: 0.005, declin: 0.4, maintien: 0.7, relachement: 0.4 },
  velociteVolume: 0.6, velociteFiltre: 0.4, lfoOnde: "sine", lfoVitesse: 5, lfoHauteur: 0, lfoCoupure: 0, volume: 0.7,
};

/** Les quatre voix d'un morceau électronique, leurs réglages au synthé et leur programme au SoundFont. */
function voix(): { notes: NoteMidi[]; r: ReglagesSynthe; programme: number }[] {
  const basse: NoteMidi[] = [], melodie: NoteMidi[] = [], nappe: NoteMidi[] = [], arpege: NoteMidi[] = [];
  for (let m = 0; m < MESURES; m++) {
    const t0 = m * MESURE;
    for (let k = 0; k < 8; k++) basse.push({ note: k % 2 ? 57 : 45, velocite: 110, debut: t0 + (k * TEMPS) / 2, fin: t0 + (k * TEMPS) / 2 + 0.2, canal: 0 });
    for (let k = 0; k < 4; k++) melodie.push({ note: 72 + ((m + k) % 7), velocite: 100, debut: t0 + k * TEMPS, fin: t0 + (k + 0.9) * TEMPS, canal: 0 });
    for (const n of [57, 60, 64]) nappe.push({ note: n, velocite: 90, debut: t0, fin: t0 + MESURE, canal: 0 });
    for (let k = 0; k < 16; k++) arpege.push({ note: [69, 72, 76, 81][k % 4], velocite: 90, debut: t0 + (k * TEMPS) / 4, fin: t0 + (k * TEMPS) / 4 + 0.1, canal: 0 });
  }
  return [
    { notes: basse, r: { ...BASE, coupure: 600, quantite: 3 }, programme: 38 },
    { notes: melodie, r: { ...BASE, unisson: 3, lfoHauteur: 15 }, programme: 81 },
    { notes: nappe, r: { ...BASE, unisson: 7, largeur: 0.8, enveloppeVolume: { attaque: 0.3, declin: 1, maintien: 0.8, relachement: 1 } }, programme: 90 },
    { notes: arpege, r: { ...BASE, onde1: "square", melange: 0 }, programme: 81 },
  ];
}

describe.skipIf(!existsSync(FLUIDR3))("le temps de rendu du synthétiseur soustractif", () => {
  it("LE SYNTHÉ NE COÛTE PAS PLUS DU DOUBLE DU SOUNDFONT, sur trente-deux mesures de quatre voix", async () => {
    const sf2 = analyserSF2(readFileSync(FLUIDR3).buffer as ArrayBuffer);
    const v = voix();
    let synthe = 0, soundfont = 0;
    for (const { notes, r, programme } of v) {
      let t = performance.now();
      await rendreSynthe(notes, new Map(), r, SR, () => 0.5);
      synthe += performance.now() - t;
      t = performance.now();
      rendreAvecSF2(sf2, notes.map((n) => ({ note: n.note, velocite: n.velocite, debut: n.debut, fin: n.fin })), 100, programme, 0);
      soundfont += performance.now() - t;
    }
    console.log(`[synthé] ${(synthe / 1000).toFixed(2)} s contre ${(soundfont / 1000).toFixed(2)} s au SoundFont, rapport ${(synthe / soundfont).toFixed(2)}`);
    expect(synthe / soundfont).toBeLessThanOrEqual(2);
  }, 300_000);
});

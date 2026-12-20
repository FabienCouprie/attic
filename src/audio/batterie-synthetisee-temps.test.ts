// audio/batterie-synthetisee-temps.test.ts — La batterie synthétisée ne coûte pas plus du double du SoundFont.
//
// DÉCISION 8 DU PLAN DE LA BATTERIE (Fabien, 2026-12-03, « Option A ») : le temps de rendu, au plus le double
// de celui du SoundFont, sur une batterie de techno rendue par le kit TR-808 de FluidR3 (banque 128,
// programme 25).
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
import { creerAleatoire } from "../core/hasard";
import type { NoteMidi } from "./midi";
import { rendreAvecSF2 } from "./midi-soundfont";
import { analyserSF2 } from "./soundfont";
import { DECLINS, GROUPES, type Groupe, type ReglagesGroupe } from "./batterie-frappes";
import { rendreBatterie } from "./batterie-synthetisee";

const FLUIDR3 = fileURLToPath(new URL("../../public/sf2/FluidR3_GM.sf2", import.meta.url));
const SR = 44100, TEMPS = 60 / 130, MESURE = 4 * TEMPS, MESURES = 32;

/** Une batterie de techno : grosse caisse sur chaque temps, charleys en doubles croches, clap, cymbale, roulement. */
function batterie(): NoteMidi[] {
  const out: NoteMidi[] = [];
  const c = (note: number, debut: number, velocite = 100) => out.push({ note, velocite, debut, fin: debut + 0.1, canal: 9 });
  for (let m = 0; m < MESURES; m++) {
    const t0 = m * MESURE;
    for (let k = 0; k < 4; k++) c(36, t0 + k * TEMPS, 120);
    for (let k = 0; k < 16; k++) c(k % 4 === 2 ? 46 : 42, t0 + (k * TEMPS) / 4, k % 2 ? 80 : 100);
    for (const k of [1, 3]) c(39, t0 + k * TEMPS);
    if (m % 8 === 0) c(49, t0, 110);
    if (m % 4 === 3) for (const [k, n] of [[12, 50], [13, 47], [14, 45], [15, 41]]) c(n, t0 + (k * TEMPS) / 4);
  }
  return out;
}

describe.skipIf(!existsSync(FLUIDR3))("le temps de rendu de la batterie synthétisée", () => {
  it("LA BATTERIE SYNTHÉTISÉE NE COÛTE PAS PLUS DU DOUBLE DU KIT TR-808 DU SOUNDFONT, sur trente-deux mesures", async () => {
    const sf2 = analyserSF2(readFileSync(FLUIDR3).buffer as ArrayBuffer);
    const notes = batterie();
    const reglages = {
      groupes: Object.fromEntries(GROUPES.map((g) => [g, { niveau: 0.8, accord: 0, declin: DECLINS[g] }])) as Record<Groupe, ReglagesGroupe>,
      glissement: 1.5, clic: 0.4, timbre: 0.55, largeur: 0.6, velocite: 1, volume: 0.8,
    };
    let t = performance.now();
    await rendreBatterie(notes, new Map(), reglages, SR, creerAleatoire(1));
    const synthe = performance.now() - t;
    t = performance.now();
    rendreAvecSF2(sf2, notes.map((n) => ({ note: n.note, velocite: n.velocite, debut: n.debut, fin: n.fin })), 100, 25, 128);
    const soundfont = performance.now() - t;
    console.log(`[batterie] ${(synthe / 1000).toFixed(2)} s contre ${(soundfont / 1000).toFixed(2)} s au SoundFont, rapport ${(synthe / soundfont).toFixed(2)}`);
    expect(synthe / soundfont).toBeLessThanOrEqual(2);
  }, 300_000);
});

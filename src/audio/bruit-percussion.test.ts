// audio/bruit-percussion.test.ts — La même graine rend-elle la même batterie, quoi qu'on ait joué avant ?
//
// LE DÉFAUT QUE CE FICHIER GARDE NE SE VOIT QU'AU SECOND RENDU. Tone garde son bruit pour toute la page,
// et les bases d'empreintes rechargent la leur à chaque mesure : elles rendaient toutes la valeur
// attendue pendant que la Boîte à groove changeait de son après une remise à zéro. Ici, la graine A est
// donc rendue, puis la B, puis la A encore, sans rien recharger.
//
// VU ROUGE le 2026-12-20 sur l'ancien rendu : 8 864 échantillons différents sur 26 460 pour la caisse
// claire, 4 454 sur 4 454 pour le clap.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { graineDEchantillon } from "./bruit-percussion";
import { rendreBatterieMidi } from "./tone-synths";

const TAUX = 44100;
const CAISSE_CLAIRE = 38, CLAP = 39;

/** Les deux canaux d'une batterie, mis bout à bout, copiés hors du tampon du rendu. */
async function rendre(graine: number, frappes: readonly [note: number, debut: number][]): Promise<Float32Array> {
  const b = await rendreBatterieMidi({
    notes: frappes.map(([note, debut]) => ({ note, velocite: 100, debut, fin: debut + 0.1 })),
    volume: 80, sampleRate: TAUX, graine,
  });
  return Float32Array.from([...b.getChannelData(0), ...b.getChannelData(1)]);
}

/** Combien d'échantillons diffèrent, ceux que l'un des deux n'a pas compris. */
function differents(a: Float32Array, b: Float32Array): number {
  let n = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) n++;
  return n;
}

afterEach(() => { vi.restoreAllMocks(); });

describe("le bruit de la caisse claire et du clap", () => {
  it.each([["caisse claire", CAISSE_CLAIRE], ["clap", CLAP]] as const)(
    "%s : LA GRAINE A, PUIS LA B, PUIS LA A rendent deux fois le même son, au bit près", async (_nom, note) => {
      const premier = await rendre(5, [[note, 0]]);
      const autre = await rendre(6, [[note, 0]]);
      const encore = await rendre(5, [[note, 0]]);
      expect(premier.some((v) => Math.abs(v) > 0.05), "la frappe doit s'entendre").toBe(true);
      expect(differents(premier, autre), "une autre graine doit changer le bruit").toBeGreaterThan(premier.length / 10);
      expect(differents(premier, encore)).toBe(0);
    });

  it("AUCUNE VOIX NE TIRE DE `Math.random`, dont dépendrait ce que la page a joué avant", async () => {
    const hasard = vi.spyOn(Math, "random");
    await rendre(5, [36, CAISSE_CLAIRE, CLAP, 42, 45, 46, 49, 50, 56, 75].map((note, i) => [note, i * 0.1]));
    expect(hasard).not.toHaveBeenCalled();
  });

  it("UNE VOIX DE PLUS NE CHANGE PAS LE BRUIT DES AUTRES : chacune a sa suite", async () => {
    const seule = await rendre(5, [[CAISSE_CLAIRE, 0]]);
    const avecClap = await rendre(5, [[CLAP, 1], [CAISSE_CLAIRE, 0]]);
    // Le premier canal seulement : le second commence ailleurs dès que les longueurs diffèrent.
    const n = Math.round(0.3 * TAUX);
    expect(differents(seule.subarray(0, n), avecClap.subarray(0, n))).toBe(0);
    expect(graineDEchantillon(5, "snareNoise|16n|null")).not.toBe(graineDEchantillon(5, "clap|16n|null"));
  });
});

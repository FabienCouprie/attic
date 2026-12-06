// electron/text2midi-cache.test.ts — Le cache du décodeur de text2midi : ce qu'un pas lit, ce qu'il garde.
//
// La justesse du pas lui-même, contre la passe complète du code de référence, est mesurée à l'export
// (`scripts/export-text2midi.py`) ; ces cas tiennent ce qui l'entoure, sans graphe.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const C = require_("./text2midi-cache.cjs");
const { N, COUCHES, D } = C;

/** Des clés reconnaissables : la valeur dit la couche, la position (moins de 512) et la colonne, exacte en float32. */
const valeur = (l: number, t: number, j: number) => (l * 512 + t) * D + j;
const kvDe = (t: number) => Float32Array.from({ length: COUCHES * D }, (_, i) => valeur(Math.floor(i / D), t, i % D));

function remplir(cache: ReturnType<typeof C.creerCache>, jetons: number[]) {
  const depart = C.preparer(cache, jetons);
  for (let t = depart; t < jetons.length; t++) {
    C.ranger(cache, "K", kvDe(t), t);
    C.ranger(cache, "V", kvDe(t).map((x) => -x), t);
    C.noter(cache, t, jetons[t]);
  }
  return depart;
}

describe("le début de ce que voit une position", () => {
  it("SUIT LA PSEUDO-TÊTE DE SA PREMIÈRE LIGNE, 8t, par paquets de 2047 lignes", () => {
    expect([0, 1, 255, 256, 511, 512, 2046].map(C.debutDe)).toEqual([0, 0, 0, 255, 255, 511, 1791]);
    // La position 255 a ses lignes 2040 à 2047 : la dernière passe dans la pseudo-tête suivante, qui
    // commence à la ligne 2047, la tranche 7 de la position 255. D'où le début de la position 256.
    expect(Math.floor((8 * 256) / N)).toBe(1);
  });

  it("NE RECULE JAMAIS, et ne laisse jamais plus de 256 positions derrière", () => {
    for (let t = 1; t < N; t++) {
      expect(C.debutDe(t)).toBeGreaterThanOrEqual(C.debutDe(t - 1));
      expect(t - C.debutDe(t)).toBeLessThanOrEqual(256);
    }
  });
});

describe("le cache", () => {
  it("REND LA FENÊTRE COUCHE PAR COUCHE, telle que le pas l'a rangée, à travers les agrandissements", () => {
    const cache = C.creerCache();
    const jetons = Array.from({ length: 300 }, (_, i) => 4 + (i % 50));
    for (let n = 1; n <= jetons.length; n++) remplir(cache, jetons.slice(0, n));
    expect(cache.capacite).toBeGreaterThanOrEqual(300);
    const f = C.fenetre(cache, "K", 255, 299);
    expect(f.length).toBe(COUCHES * 44 * D);
    for (const [l, w, j] of [[0, 0, 0], [7, 13, 400], [17, 43, 767]]) {
      expect(f[(l * 44 + w) * D + j]).toBe(valeur(l, 255 + w, j));
    }
    expect(C.fenetre(cache, "V", 10, 11)[D + 5]).toBe(-valeur(1, 10, 5));
    // Une fenêtre vide, celle de la position 0 : le pas la reçoit en [18, 0, 768].
    expect(C.fenetre(cache, "K", 0, 0).length).toBe(0);
  });

  it("NE CALCULE QUE LES POSITIONS NOUVELLES, et toujours la dernière, dont les logits sont la réponse", () => {
    const cache = C.creerCache();
    expect(remplir(cache, [1, 7, 9])).toBe(0);
    expect(remplir(cache, [1, 7, 9, 12, 15])).toBe(3);
    expect(remplir(cache, [1, 7, 9, 12, 15])).toBe(4);
    expect(cache.longueur).toBe(5);
  });

  it("REPART DU PRÉFIXE COMMUN QUAND LA SUITE CHANGE, et garde justes les positions d'avant", () => {
    const cache = C.creerCache();
    remplir(cache, [1, 7, 9, 12, 15]);
    expect(C.preparer(cache, [1, 7, 30, 31])).toBe(2);
    expect([cache.longueur, cache.jetons]).toEqual([2, [1, 7]]);
    expect(C.fenetre(cache, "K", 0, 2)[D + 3]).toBe(valeur(0, 1, 3));
  });

  it("REFUSE UNE SUITE PLUS LONGUE QUE CELLE DE L'ENTRAÎNEMENT, ou vide", () => {
    expect(() => C.preparer(C.creerCache(), new Array(N + 1).fill(4))).toThrow(/au plus 2047 jetons/);
    expect(() => C.preparer(C.creerCache(), [])).toThrow(/vide/);
    const cache = C.creerCache();
    C.preparer(cache, new Array(N).fill(4));
    expect(cache.capacite).toBe(N);
  });
});

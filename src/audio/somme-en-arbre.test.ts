// L'arbre de sommes : deux termes au plus à chaque entrée, et chaque voix jusqu'à la destination.
// Le défaut qu'il répare tient au moteur de Chromium, qu'aucun test de node ne fait tourner : c'est
// la FORME de l'arbre qui se vérifie ici, sur des nœuds factices. La mesure du son est celle de
// `tests-e2e/graines-tenues.spec.ts`.
import { describe, expect, it } from "vitest";

import { relierEnArbre } from "./somme-en-arbre";

class Noeud {
  readonly sorties: Noeud[] = [];
  entrees = 0;
  connect(n: Noeud): Noeud { this.sorties.push(n); n.entrees++; return n; }
}

function monter(n: number) {
  const fabriques: Noeud[] = [];
  const ctx = { createGain: () => { const g = new Noeud(); fabriques.push(g); return g; } };
  const voix = Array.from({ length: n }, () => new Noeud());
  const destination = new Noeud();
  relierEnArbre(ctx as never, voix as never, destination as never);
  return { voix, destination, fabriques };
}

/** Combien de sommes séparent `n` de la destination ; null si elle n'est pas atteinte par un seul fil. */
function chemin(n: Noeud, destination: Noeud): number | null {
  for (let courant = n, sommes = 0; ; sommes++) {
    if (courant.sorties.length !== 1) return null;
    courant = courant.sorties[0];
    if (courant === destination) return sommes;
  }
}

describe("relierEnArbre", () => {
  for (const n of [2, 3, 7, 64, 255]) {
    it(`${n} voix : chaque entrée en reçoit deux au plus, et chaque voix atteint la destination`, () => {
      const { voix, destination, fabriques } = monter(n);
      expect(destination.entrees).toBe(1);
      expect(Math.max(...fabriques.map((g) => g.entrees))).toBeLessThanOrEqual(2);
      expect(fabriques.length).toBe(n - 1);
      const profondeurs = voix.map((v) => chemin(v, destination));
      expect(profondeurs.filter((p) => p === null)).toEqual([]);
      expect(Math.max(...(profondeurs as number[]))).toBe(Math.ceil(Math.log2(n)));
    });
  }

  it("une seule voix va droit à la destination, et aucune ne relie rien", () => {
    const une = monter(1);
    expect(une.fabriques).toEqual([]);
    expect(chemin(une.voix[0], une.destination)).toBe(0);
    const aucune = monter(0);
    expect(aucune.fabriques).toEqual([]);
    expect(aucune.destination.entrees).toBe(0);
  });
});

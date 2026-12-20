// L'arbre de sommes : deux termes au plus à chaque entrée, et chaque voix jusqu'à la destination.
// Le défaut qu'il répare tient au moteur de Chromium, qu'aucun test de node ne fait tourner : c'est
// la FORME de l'arbre qui se vérifie ici, sur des nœuds factices. La mesure du son est celle de
// `tests-e2e/graines-tenues.spec.ts`.
import { describe, expect, it } from "vitest";

import { OSCILLATEURS_DU_METAL, relierEnArbre, relierMetalEnArbre } from "./somme-en-arbre";

class Noeud {
  readonly sorties: Noeud[] = [];
  entrees = 0;
  channelCount = 2;
  channelCountMode = "max";
  connect(n: Noeud): Noeud { this.sorties.push(n); n.entrees++; return n; }
  disconnect(n: Noeud): void { this.sorties.splice(this.sorties.indexOf(n), 1); n.entrees--; }
}

function monter(n: number, canaux?: number) {
  const fabriques: Noeud[] = [];
  const ctx = { createGain: () => { const g = new Noeud(); fabriques.push(g); return g; } };
  const voix = Array.from({ length: n }, () => new Noeud());
  const destination = new Noeud();
  relierEnArbre(ctx as never, voix as never, destination as never, canaux);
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

  it("un nombre de canaux donné s'impose à chaque somme, et rien n'est imposé sans lui", () => {
    const modes = (canaux?: number) =>
      new Set(monter(7, canaux).fabriques.map((g) => `${g.channelCountMode} ${g.channelCount}`));
    expect([...modes(6)]).toEqual(["explicit 6"]);
    expect([...modes()]).toEqual(["max 2"]);
  });
});

describe("relierMetalEnArbre", () => {
  /** Le graphe que Tone construit : chaque oscillateur relié au passe-haut. */
  function metal(n: number) {
    const _highpass = new Noeud();
    const _oscillators = Array.from({ length: n }, () => new Noeud());
    for (const o of _oscillators) o.connect(_highpass);
    return { _highpass, _oscillators };
  }

  it("les six oscillateurs quittent le passe-haut et le retrouvent par l'arbre", () => {
    const synthe = metal(OSCILLATEURS_DU_METAL);
    const sommes: Noeud[] = [];
    relierMetalEnArbre(synthe, () => { const g = new Noeud(); sommes.push(g); return g; });
    expect(synthe._highpass.entrees).toBe(1);
    expect(Math.max(...sommes.map((g) => g.entrees))).toBe(2);
    expect(synthe._oscillators.map((o) => chemin(o, synthe._highpass)).includes(null)).toBe(false);
  });

  // TONE NE PROMET RIEN DE SES CHAMPS PRIVÉS. Une mise à jour qui les renomme, ou qui change le nombre
  // d'oscillateurs, doit se voir : sans erreur, le rendu redeviendrait irreproductible en silence.
  it.each([
    ["sans oscillateurs", { _highpass: new Noeud() }],
    ["sans passe-haut", { _oscillators: metal(OSCILLATEURS_DU_METAL)._oscillators }],
    ["à cinq oscillateurs", metal(5)],
  ])("%s, l'aide lève", (_, synthe) => {
    expect(() => relierMetalEnArbre(synthe, () => new Noeud())).toThrow(/MetalSynth/);
  });
});

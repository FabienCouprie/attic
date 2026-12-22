// Là où la grammaire interdit ce que le modèle voulait : la nuance au milieu d'un accord, et la dernière mesure.
//
// LE MODÈLE EST ICI UN SCÉNARIO, et non des poids : les deux défauts naissent d'un modèle qui sait ce qu'il veut,
// ce qu'un modèle à blanc ne montre pas. Ses envies sont celles mesurées sur un modèle appris de vrais MIDI.
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../../core/hasard";
import { composer, finirPlutot, Lecteur, partPermise } from "./composition";
import { poidsDeDepart, type FormeModele } from "./configuration";
import { BARRE, Codeur, FIN } from "./vocabulaire";

const FORME: FormeModele = { largeur: 4, couches: 1, tetes: 1, contexte: 4000 };
const HAUTEURS = Array.from({ length: 40 }, (_, i) => 48 + 2 * i), INSTRUMENTS = [0, 24, 32, 40, 48, 56, 64, 73];
const co = new Codeur({ cles: [], signes: [
  "FIN", "MUSIQUE", "INCONNU", "SUITE", "BARRE", "TEMPO_120", "MESURE_4/4", "POS_0", "POS_12", "POS_24", "POS_36",
  ...INSTRUMENTS.map((i) => `INST_${i}`), "NUANCE_4", "NUANCE_5", ...HAUTEURS.map((h) => `H_${h}`), "DUREE_12",
] });

/** Un modèle dont on écrit les envies : `veut` rend, pour ce qu'il a lu, la chance de quelques signes ; les autres n'en ont presque pas. */
class Scenario extends Lecteur {
  readonly lu: string[] = [];
  private readonly veut: (lu: readonly string[]) => Record<string, number>;
  constructor(veut: (lu: readonly string[]) => Record<string, number>) {
    super(FORME, co.taille, poidsDeDepart(FORME, co.taille, 1));
    this.veut = veut;
  }
  override recommencer(): void { super.recommencer(); this.lu.length = 0; }
  override oublier(): void { super.oublier(); this.lu.pop(); }
  override lire(signe: number): Float32Array {
    super.lire(signe);
    this.lu.push(co.voc.signes[signe]);
    const envies = this.veut(this.lu), notes = new Float32Array(co.taille).fill(Math.log(1e-7));
    for (const [s, p] of Object.entries(envies)) notes[co.rang(s)!] = Math.log(p);
    return notes;
  }
}

/** Les notes de l'accord en cours, et si une nuance vient d'être dite. */
const accord = (lu: readonly string[]): string[] => lu.slice(lu.findLastIndex((s) => s.startsWith("INST_")) + 1).filter((s) => s.startsWith("H_"));
const jouer = (l: Lecteur, mesures: number, graine: number, fantaisie = 0.9) =>
  composer(l, co, { phrase: "", fantaisie, vus: FORME.contexte, contraintes: { mesures } }, creerAleatoire(graine)).suite;
const grillee = (suite: number[]) => co.relire(suite).grille.barres;

describe("une nuance au milieu d'un accord", () => {
  /** Trois notes, puis l'envie d'une nuance ; après elle, l'envie d'une note grave, comme au début d'un accord. */
  const chargeur = (apresLaNuance: Record<string, number>) => (lu: readonly string[]): Record<string, number> => {
    const dernier = lu.at(-1)!, a = accord(lu);
    if (dernier === "BARRE") return { POS_0: 1 };
    if (dernier.startsWith("POS_")) return { INST_0: 1 };
    if (dernier.startsWith("H_")) return { DUREE_12: 1 };
    if (dernier.startsWith("NUANCE_")) return a.length ? apresLaNuance : { H_48: 1 };
    if (dernier.startsWith("INST_")) return { NUANCE_4: 1 };
    if (!a.length) return { MUSIQUE: 1 };
    return a.length < 3 ? { [`H_${48 + 4 * a.length}`]: 1 } : { NUANCE_5: 0.6, BARRE: 0.4 };
  };

  it("est reprise quand le modèle veut alors une note plus basse : l'accord ne grimpe pas", () => {
    for (let graine = 1; graine <= 20; graine++) {
      const barres = grillee(jouer(new Scenario(chargeur({ H_48: 0.8, H_50: 0.2 })), 6, graine));
      expect(barres).toHaveLength(6);
      for (const b of barres) expect(b.map((n) => n.hauteur)).toEqual([48, 52, 56]);
    }
  });

  it("reste quand le modèle veut une note plus haute : un accord a le droit à deux nuances", () => {
    const barres = grillee(jouer(new Scenario(chargeur({ H_60: 0.9, H_48: 0.1 })), 6, 3)), deuxNuances = barres.filter((b) => new Set(b.map((n) => n.nuance)).size === 2);
    expect(deuxNuances.length).toBeGreaterThan(0);
    for (const b of deuxNuances) expect(b.at(-1)).toMatchObject({ hauteur: 60, nuance: 5 });
  });

  it("n'est pas relue : ce que le modèle lit ensuite est exactement ce qui est rendu", () => {
    const l = new Scenario(chargeur({ H_48: 1 })), suite = jouer(l, 4, 2).map((i) => co.voc.signes[i]);
    expect(l.lu.slice(-(suite.length - 1))).toEqual(suite.slice(0, -1));
    expect(suite.filter((s) => s === "NUANCE_5")).toEqual([]);
  });

  it("oubliée, laisse le modèle dans l'état d'avant elle", () => {
    const poids = poidsDeDepart(FORME, co.taille, 2), a = new Lecteur(FORME, co.taille, poids), b = new Lecteur(FORME, co.taille, poids);
    for (const s of [5, 6, 4, 7]) { a.lire(s); b.lire(s); }
    a.lire(20);
    a.oublier();
    expect(a.lus).toBe(b.lus);
    expect(a.lire(11)).toEqual(b.lire(11));
  });
});

describe("la dernière mesure", () => {
  /** Une note par mesure, puis l'envie d'une mesure de plus ; à peine celle d'un autre instrument. */
  const passant = (lu: readonly string[]): Record<string, number> => {
    const dernier = lu.at(-1)!;
    if (dernier === "BARRE") return { POS_0: 1 };
    if (dernier.startsWith("POS_")) return { INST_0: 1 };
    if (dernier.startsWith("INST_") || dernier.startsWith("NUANCE_")) return { H_60: 1 };
    if (dernier.startsWith("H_")) return { DUREE_12: 1 };
    return { BARRE: 0.9, ...Object.fromEntries(INSTRUMENTS.map((i) => [`INST_${i}`, 0.01])) };
  };

  it("n'est pas plus chargée que les autres : vouloir une mesure de plus, c'est y vouloir finir", () => {
    const parMesure = Array.from({ length: 40 }, (_, k) => grillee(jouer(new Scenario(passant), 5, k + 1, 1)).map((b) => b.length));
    const moyenne = (i: number) => parMesure.reduce((s, m) => s + m[i], 0) / parMesure.length;
    for (const m of parMesure) expect(m).toHaveLength(5);
    expect(moyenne(4)).toBeLessThan(1.5);
    expect(Math.abs(moyenne(4) - (moyenne(1) + moyenne(2) + moyenne(3)) / 3)).toBeLessThan(0.3);
  });

  it("prend les chances de la mesure de plus, et n'en crée pas", () => {
    const notes = Float32Array.of(1, 0, 0, 0, 3, 2), avant = [...notes].reduce((s, x) => s + Math.exp(x), 0);
    finirPlutot(notes, BARRE);
    expect(notes[BARRE]).toBe(-Infinity);
    expect(Math.exp(notes[FIN])).toBeCloseTo(Math.exp(1) + Math.exp(3), 4);
    expect([...notes].reduce((s, x) => s + Math.exp(x), 0)).toBeCloseTo(avant, 4);
  });
});

it("la part permise : à un, le modèle est libre ; près de zéro, il ne voulait rien de ce qu'on lui laisse", () => {
  const notes = Float32Array.from([0.7, 0.2, 0.1].map(Math.log));
  expect(partPermise(notes, () => true)).toBeCloseTo(1, 6);
  expect(partPermise(notes, (i) => i === 2)).toBeCloseTo(0.1, 6);
});

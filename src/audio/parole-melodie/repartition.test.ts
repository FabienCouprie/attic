// audio/parole-melodie/repartition.test.ts — Où tombent les mots, et qui partage sa note.
//
// Les textes sont ceux que rend le phonémiseur français, relevés le 2026-12-21.
import { describe, expect, it } from "vitest";
import type { NoteADire } from "./phrases";
import { motsDe, noyaux, partager, poserSyllabes, repartir } from "./repartition";

const PHRASE = "pˈɔl a pɛʁdˈy sɔ̃ ʃjˈɛ̃ lœ̃dˈi, ʒˈan la vˈy pʁɛ dy- pˈɔ̃ sə- swˈaʁ";
/** Des notes qui se suivent, de ces durées, à partir de cet instant. */
const suite = (debut: number, ...durees: number[]): NoteADire[] => {
  let t = debut;
  return durees.map((d, i) => { const n = { debut: t, fin: t + d, midi: 50 + i }; t += d; return n; });
};
const egales = (debut: number, combien: number, duree = 0.4) => suite(debut, ...new Array<number>(combien).fill(duree));

describe("les syllabes", () => {
  it("SE COMPTENT SUR LES VOYELLES, l'accent et la nasale compris", () => {
    expect(noyaux([..."ʃjˈɛ̃"])).toEqual([[2, 4]]);
    expect(noyaux([..."naˈif"])).toHaveLength(2);
    expect(noyaux([..."swˈaʁ"])).toEqual([[2, 3]]);
    expect(motsDe([PHRASE]).reduce((s, m) => s + m.syllabes, 0)).toBe(16);
  });

  it("une consonne seule se dit avec le mot d'avant, ou avec le suivant en tête de ligne", () => {
    expect(motsDe(["ɑ̃fˈɑ̃ ʒw. wˈi"]).map((m) => m.ipa)).toEqual(["ɑ̃fˈɑ̃ ʒw.", "wˈi"]);
    expect(motsDe(["ʒ vˈwa"]).map((m) => m.ipa)).toEqual(["ʒ vˈwa"]);
    expect(motsDe(["", "ʒ", "."])).toEqual([]);
  });
});

describe("le texte entre les phrases", () => {
  const huit = { notes: 8, duree: 3.2 };

  it("tombe juste quand les comptes tombent juste", () => {
    const mots = motsDe([PHRASE]);
    const [a, b] = partager(mots, [huit, huit]);
    expect(mots.slice(0, a).map((m) => m.ipa).join(" ")).toBe("pˈɔl a pɛʁdˈy sɔ̃ ʃjˈɛ̃ lœ̃dˈi,");
    expect(a + b).toBe(mots.length);
  });

  it("UNE COUPE CHERCHE LA PONCTUATION, quitte à s'écarter du compte des notes", () => {
    // Six syllabes puis dix, sur huit et huit notes : le compte voudrait couper deux mots plus loin.
    const mots = motsDe(["la la la la la lˈa, la la lˈa la la lˈa la la la lˈa"]);
    expect(partager(mots, [huit, huit])).toEqual([6, 10]);
  });

  it("UN RETOUR À LA LIGNE L'EMPORTE sur le compte", () => {
    const mots = motsDe(["lˈa lˈa lˈa lˈa", "lˈa lˈa lˈa lˈa lˈa lˈa lˈa lˈa lˈa"]);
    expect(partager(mots, [huit, huit])).toEqual([4, 9]);
  });

  it("QUATRE LIGNES SUR QUATRE PHRASES : une chacune, même la ligne de deux syllabes", () => {
    const lignes = [2, 9, 6, 8].map((s) => new Array<string>(s).fill("lˈa").join(" "));
    const phrases = [8, 8, 10, 6].map((notes) => ({ notes, duree: 0.4 * notes }));
    expect(partager(motsDe(lignes), phrases)).toEqual([2, 9, 6, 8]);
  });

  it("UN ARTICLE NE RESTE PAS EN L'AIR", () => {
    const quatre = { notes: 4, duree: 1.6 };
    const coupe = (quatrieme: string) => partager(motsDe([`lˈa lˈa lˈa ${quatrieme} lˈa lˈa lˈa lˈa`]), [quatre, quatre])[0];
    expect(coupe("lˈa")).toBe(4);
    // La coupe au compte exact laisserait « lə- » seul avant le silence.
    expect(coupe("lə-")).not.toBe(4);
  });

  it("UN TEXTE COURT S'ARRÊTE, il ne tient pas ses voyelles jusqu'au bout", () => {
    // Six mots font les huit premières syllabes, huit mots les huit autres.
    expect(partager(motsDe([PHRASE]), [huit, huit, huit, huit])).toEqual([6, 8, 0, 0]);
  });

  it("reste rapide sur un long texte et une longue pièce", () => {
    const mots = motsDe(new Array<string>(200).fill("lə- pətˈi ʃˈa dˈɔʁ syʁ lə- tapˈi ʁˈuʒ."));
    const debut = performance.now();
    const parts = partager(mots, new Array(200).fill(huit));
    expect(parts.reduce((a, b) => a + b)).toBe(mots.length);
    expect(performance.now() - debut).toBeLessThan(5000);
  });
});

describe("les syllabes sur les notes", () => {
  it("une par note : chacune dure jusqu'à la suivante, la dernière garde sa durée", () => {
    const s = poserSyllabes([{ debut: 0, fin: 0.3, midi: 50 }, { debut: 0.4, fin: 0.7, midi: 52 }], 2);
    expect(s.map((x) => [x.t, x.fin])).toEqual([[0, 0.4], [0.4, 0.7]]);
  });

  it("TROP DE SYLLABES : la note la plus longue se partage, à la même hauteur", () => {
    const s = poserSyllabes(suite(0, 0.4, 1.2, 0.4), 5);
    expect(s.map((x) => Number(x.t.toFixed(3)))).toEqual([0, 0.4, 0.8, 1.2, 1.6]);
    expect(s.map((x) => x.points[0].midi)).toEqual([50, 51, 51, 51, 52]);
  });

  it("TROP DE NOTES : la plus courte rejoint la syllabe d'avant, qui passe par sa hauteur", () => {
    const s = poserSyllabes(suite(0, 0.4, 0.1, 0.4), 2);
    expect(s.map((x) => x.t)).toEqual([0, 0.5]);
    expect(s[0].points.map((p) => p.midi)).toEqual([50, 51]);
    expect(s[0].fin).toBeCloseTo(0.5);
  });

  it("LE DÉBUT ET LA FIN COÏNCIDENT TOUJOURS, quel que soit le compte", () => {
    const notes = suite(1, 0.2, 0.6, 0.3, 0.9, 0.4);
    for (let n = 1; n <= 12; n++) {
      const s = poserSyllabes(notes, n);
      expect(s).toHaveLength(n);
      expect(s[0].t).toBe(1);
      expect(s[n - 1].fin).toBeCloseTo(notes[4].fin);
      for (let i = 1; i < n; i++) expect(s[i].t).toBeCloseTo(s[i - 1].fin);
    }
  });
});

describe("la phrase à dire", () => {
  it("perd la ponctuation de sa fin, garde celle du milieu, et retombe où le texte s'achève", () => {
    const [seule] = repartir(motsDe([PHRASE]), [egales(0, 16)]);
    expect(seule.ipa).toBe(PHRASE);
    expect(seule.retombe).toBe(true);
    const deux = repartir(motsDe([PHRASE]), [egales(0, 8), egales(4, 8)]);
    expect(deux.map((p) => p.ipa)).toEqual(PHRASE.split(", "));
    expect(deux.map((p) => p.retombe)).toEqual([false, true]);
    expect(deux.map((p) => p.rang)).toEqual([0, 1]);
  });

  it("une question ne retombe pas", () => {
    expect(repartir(motsDe(["sa vˈa?"]), [egales(0, 2)])[0].retombe).toBe(false);
  });

  it("CHAQUE SYLLABE A SA VOYELLE : les deux comptes sont les mêmes, coupe d'un trait comprise", () => {
    const longue = new Array<string>(40).fill("lə- pətˈi ʃˈa").join(" ");
    const parts = repartir(motsDe([longue]), [egales(0, 160)]);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(noyaux([...p.ipa])).toHaveLength(p.syllabes.length);
      expect([...p.ipa].length).toBeLessThan(510);
      expect(p.rang).toBe(0);
    }
    expect(parts.reduce((s, p) => s + p.syllabes.length, 0)).toBe(160);
  });
});

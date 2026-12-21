// audio/parole-melodie/intonation.test.ts — Les durées et la hauteur qu'une phrase prend à la musique.
import { describe, expect, it } from "vitest";
import { attaque, courbeDeHauteur, poserLaPhrase, TRAME, type OptionsDePose } from "./intonation";
import { noyaux, type PhraseADire, type Syllabe } from "./repartition";

/** « pa ta ka », cinq trames muettes, deux par consonne, quatre par voyelle, cinq muettes. */
const SIGNES = ["$", "p", "a", "t", "a", "k", "a", "$"], NATURELLES = [5, 2, 4, 2, 4, 2, 4, 5];
const NOYAU = noyaux(SIGNES);
const syllabe = (t: number, fin: number, ...midi: number[]): Syllabe =>
  ({ t, fin, points: midi.map((m, i) => ({ t: t + (i * (fin - t)) / midi.length, midi: m })) });
const phrase = (syllabes: Syllabe[], retombe = false): PhraseADire => ({ rang: 0, ipa: "pataka", syllabes, retombe });
const REGULIERE = phrase([syllabe(1, 1.5, 50), syllabe(1.5, 2, 55), syllabe(2, 2.5, 52)]);
const LIBRE: OptionsDePose = { rythme: 1, libre: 0, limite: Infinity };
const depart = (p: ReturnType<typeof poserLaPhrase>, k: number) => p.origine + p.poses[k].debut * TRAME;

describe("les durées", () => {
  it("CHAQUE VOYELLE COMMENCE SUR SA NOTE, et les consonnes gardent leur durée", () => {
    const p = poserLaPhrase(REGULIERE, NATURELLES, NOYAU, LIBRE);
    expect([0, 1, 2].map((k) => depart(p, k))).toEqual([1, 1.5, 2].map((t) => expect.closeTo(t, 6)));
    expect(p.durees).toEqual([5, 2, 18, 2, 18, 2, 20, 5]);
    expect(p.fin).toBeCloseTo(2.5);
    expect(p.retard).toBeCloseTo(0);
  });

  it("À 0 %, LA VOIX GARDE SON DÉBIT, et seul le début suit la musique", () => {
    const p = poserLaPhrase(REGULIERE, NATURELLES, NOYAU, { ...LIBRE, rythme: 0 });
    expect(p.durees).toEqual(NATURELLES);
    expect(depart(p, 0)).toBeCloseTo(1);
  });

  it("à 50 %, à mi-chemin", () => {
    const p = poserLaPhrase(REGULIERE, NATURELLES, NOYAU, { ...LIBRE, rythme: 0.5 });
    // Six trames d'une voyelle à l'autre en parlant, vingt dans la musique : treize.
    expect(p.poses[1].debut - p.poses[0].debut).toBe(13);
  });

  it("UNE MÉLODIE QUI COMMENCE À ZÉRO laisse dire la première consonne, puis retrouve la musique", () => {
    const p = poserLaPhrase(phrase([syllabe(0, 0.5, 50), syllabe(0.5, 1, 50), syllabe(1, 1.5, 50)]), NATURELLES, NOYAU, LIBRE);
    expect(depart(p, 0)).toBeCloseTo(attaque(NATURELLES, NOYAU));
    expect(depart(p, 1)).toBeCloseTo(0.5);
  });

  it("LA PHRASE SUIVANTE BORNE LA DERNIÈRE VOYELLE, pour que sa consonne ait la place", () => {
    expect(poserLaPhrase(REGULIERE, NATURELLES, NOYAU, { ...LIBRE, limite: 2.4 }).fin).toBeCloseTo(2.4);
  });

  it("une dernière note piquée laisse la syllabe finir dans le silence", () => {
    const p = poserLaPhrase(phrase([syllabe(1, 1.5, 50), syllabe(1.5, 2, 50), syllabe(2, 2.05, 50)]), NATURELLES, NOYAU, LIBRE);
    expect(p.fin).toBeCloseTo(2 + 4 * TRAME);
  });

  it("TROP SERRÉ, les consonnes cèdent, puis la voix prend du retard et le dit", () => {
    const vite = phrase([syllabe(1, 1.05, 50), syllabe(1.05, 1.1, 50), syllabe(1.1, 1.6, 50)]);
    const p = poserLaPhrase(vite, NATURELLES, NOYAU, LIBRE);
    expect(p.durees.slice(1, 5)).toEqual([2, 2, 1, 2]);
    expect(p.retard).toBeCloseTo(0.05);
    expect(p.durees.every((d) => d >= 1)).toBe(true);
  });

  it("le noyau garde sa part d'accent et de nasale, et la somme tombe juste", () => {
    const signes = ["$", "ʃ", "j", "ˈ", "ɛ", "\u0303", "$"], nat = [5, 3, 2, 1, 4, 3, 5];
    const p = poserLaPhrase(phrase([syllabe(1, 1.5, 50)]), nat, noyaux(signes), LIBRE);
    expect(p.durees.slice(3, 6).reduce((a, b) => a + b)).toBe(20);
    expect(Math.min(...p.durees)).toBeGreaterThanOrEqual(1);
  });
});

describe("la hauteur", () => {
  const midi = (hz: number) => 69 + 12 * Math.log2(hz / 440);
  const pose = poserLaPhrase(REGULIERE, NATURELLES, NOYAU, LIBRE);
  const demi = 2 * pose.durees.reduce((a, b) => a + b);
  const voisee = new Float32Array(demi).fill(200);

  it("ATTEINT CHAQUE NOTE DANS SA VOYELLE, et glisse sans sauter", () => {
    const h = [...courbeDeHauteur(REGULIERE, pose, voisee)].map(midi);
    [50, 55, 52].forEach((m, k) => expect(h[2 * pose.poses[k].debut + 6]).toBeCloseTo(m, 0));
    for (let i = 1; i < h.length; i++) expect(Math.abs(h[i] - h[i - 1])).toBeLessThan(0.5);
  });

  it("passe par chaque note jointe à la syllabe", () => {
    const orne = phrase([syllabe(1, 1.5, 50, 62), syllabe(1.5, 2, 50), syllabe(2, 2.5, 50)]);
    const h = [...courbeDeHauteur(orne, pose, voisee)].map(midi), de = 2 * pose.poses[0].debut;
    expect(Math.max(...h.slice(de, de + 36))).toBeGreaterThan(61);
  });

  it("retombe de trois demi-tons au plus quand le texte s'achève, et tient sinon", () => {
    const fin = (r: boolean) => midi(courbeDeHauteur(phrase(REGULIERE.syllabes, r), pose, voisee)[demi - 1]);
    expect(fin(false)).toBeCloseTo(52);
    expect(fin(true)).toBeCloseTo(49);
  });

  it("LAISSE SES SILENCES AU MODÈLE", () => {
    const predite = voisee.slice();
    predite.fill(10, 0, 8);
    expect([...courbeDeHauteur(REGULIERE, pose, predite).slice(0, 8)]).toEqual(new Array(8).fill(10));
  });
});

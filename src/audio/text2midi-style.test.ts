// audio/text2midi-style.test.ts — Le style appris : sa vue des jetons, sa loi, et ce qu'il fait d'une composition.
import { describe, expect, it } from "vitest";
import {
  ajouterAuStyle, apprendreStyle, estStyleAppris, jetonsDeSequence, loiDuStyle, mesureEcrite, nouveauStyle, orienterParStyle,
  suivreLeStyle, vueDe,
} from "./text2midi-style";
import { composerJetons, DecodageContraint, type ChampsText2midi } from "./text2midi-composition";
import { VOCABULAIRE_TEXT2MIDI_ESSAI as NOMS } from "./text2midi-essai";

const id = (n: string) => NOMS.indexOf(n);
const note = (h: number, d = "Duration_1.0.4") => ["Program_19", `Pitch_${h}`, "Velocity_79", d];

/** Une mélodie de croches : do ré mi do, deux fois par mesure, sous l'orgue. */
function melodie(tonique: number, mesures = 4): string[] {
  const s = ["Bar_None", "TimeSig_4/4", "Position_0", "Tempo_60.32"];
  for (let m = 0; m < mesures; m++) {
    if (m > 0) s.push("Bar_None", "TimeSig_4/4");
    [0, 2, 4, 0, 0, 2, 4, 0].forEach((ecart, i) => {
      if (i > 0 || m > 0) s.push(`Position_${i * 6}`);
      s.push(...note(tonique + ecart, "Duration_0.6.12"));
    });
  }
  return s;
}

describe("la vue du style", () => {
  it("écrit une hauteur en intervalle depuis la dernière du même instrument, et les instruments sans leur numéro", () => {
    const vue = vueDe(["BOS_None", "Bar_None", "TimeSig_3/4", "Position_0", "Tempo_90.0",
      ...note(60), "Program_33", "Pitch_40", "Velocity_79", "Duration_1.0.4", ...note(67), "Program_-1", "PitchDrum_36"]);
    expect(vue).toEqual(["BOS_None", "Bar_None", "Mesure", "Position_0", "Tempo",
      "Programme", "Hauteur", "Velocity_79", "Duration_1.0.4",
      "Programme", "Hauteur", "Velocity_79", "Duration_1.0.4",
      "Programme", "Intervalle_+7", "Velocity_79", "Duration_1.0.4",
      "Batterie", "PitchDrum_36"]);
  });

  it("écrit aussi l'octave d'une hauteur quand on la lui demande, et rien d'autre ne change", () => {
    expect(vueDe(["Program_19", "Pitch_59", "Velocity_79", "Program_19", "Pitch_72"], true))
      .toEqual(["Programme", "Hauteur@4", "Velocity_79", "Programme", "Intervalle_+13@6"]);
  });
});

describe("la loi du style", () => {
  const style = apprendreStyle([melodie(60), melodie(65)], 6);

  it("se reconnaît à sa forme, et rien d'autre ne passe pour lui", () => {
    expect(estStyleAppris(style)).toBe(true);
    expect(estStyleAppris({ ...style, tables: style.tables.slice(1) })).toBe(false);
    expect(estStyleAppris({ ...style, format: "attic-modele-harmonique" })).toBe(false);
    expect(estStyleAppris(JSON.parse(JSON.stringify(style)))).toBe(false);
    expect([null, "style", 3, []].some(estStyleAppris)).toBe(false);
  });

  it("lit ses contextes dans l'ordre où ils ont été écrits : deux symboles en arrière tranchent ce qu'un seul laisse ouvert", () => {
    // Après la position 6 viennent 12 ou 24, autant de fois l'une que l'autre ; après 0 puis 6, toujours 12.
    const a = Array.from({ length: 10 }, () => ["Position_0", "Position_6", "Position_12"]).flat();
    const b = Array.from({ length: 10 }, () => ["Position_18", "Position_6", "Position_24"]).flat();
    const m = apprendreStyle([a, b], 3);
    const s = (n: string) => m.symboles.indexOf(n);
    const [p12, p24] = loiDuStyle(m, [s("Position_0"), s("Position_6")], [s("Position_12"), s("Position_24")]);
    expect(p12).toBeGreaterThan(0.9);
    expect(p24).toBeLessThan(0.05);
  });

  it("apprend pièce par pièce ce qu'il apprend d'un coup", () => {
    const m = nouveauStyle(6);
    ajouterAuStyle(m, melodie(60));
    ajouterAuStyle(m, melodie(65));
    expect(m).toEqual(style);
    expect([m.suites, m.jetons]).toEqual([2, 2 * melodie(60).length]);
  });

  it("somme à un sur tous les symboles, l'inconnu compris", () => {
    const tous = [...style.symboles.keys(), -1];
    const contexte = vueDe(["BOS_None", ...melodie(60).slice(0, 9)]).map((s) => style.symboles.indexOf(s));
    const p = loiDuStyle(style, contexte.slice(-5), tous);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(Math.min(...p)).toBeGreaterThan(0);
  });

  it("préfère ce que le corpus a écrit après le même contexte, dans une autre tonalité aussi", () => {
    // Le corpus est en do et en fa ; le début de la suite est en ré. Après ré, mi (+2) attendu.
    const suivre = suivreLeStyle(style, NOMS);
    const prefixe = ["BOS_None", "Bar_None", "TimeSig_4/4", "Position_0", "Tempo_60.32", ...note(62, "Duration_0.6.12"), "Position_6", "Program_19"].map(id);
    const l = suivre(prefixe);
    const meilleure = [...l.keys()].filter((i) => NOMS[i].startsWith("Pitch_")).sort((a, b) => l[b] - l[a])[0];
    expect(NOMS[meilleure]).toBe("Pitch_64");
    expect(l[id("Pitch_64")] - l[id("Pitch_70")]).toBeGreaterThan(3);
  });

  it("rend la même loi qu'on la suive pas à pas ou d'un coup", () => {
    const prefixe = ["BOS_None", ...melodie(62, 2)].map(id);
    const pasAPas = suivreLeStyle(style, NOMS);
    let derniere: Float32Array = new Float32Array();
    for (let n = 1; n <= prefixe.length; n++) derniere = pasAPas(prefixe.slice(0, n));
    expect([...derniere]).toEqual([...suivreLeStyle(style, NOMS)(prefixe)]);
  });
});

describe("une composition orientée par le style", () => {
  const CHAMPS: ChampsText2midi = {
    instruments: [19], batterie: false, mesure: "4/4", tempo: 60, classes: null, polyphonie: 1, finPermise: false,
  };
  /** Un modèle sans avis, qui suit seulement la grammaire REMI : tout ce qui est permis se vaut. */
  const sansAvis = async () => new Float32Array(NOMS.length);
  const hasard = (graine: number) => () => ((graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648);

  async function intervalles(poids: number): Promise<number[]> {
    const style = apprendreStyle([melodie(60, 8), melodie(67, 8)], 6);
    const contraintes = new DecodageContraint(NOMS, CHAMPS);
    const jetons = await composerJetons({
      pas: sansAvis, contraintes, longueur: 300, temperature: 1, aleatoire: hasard(7),
      ...(poids > 0 ? { orienter: orienterParStyle(style, NOMS, poids) } : {}),
    });
    const hauteurs = jetons.map((j) => NOMS[j]).filter((n) => n.startsWith("Pitch_")).map((n) => Number(n.slice(6)));
    return hauteurs.slice(1).map((h, i) => h - hauteurs[i]);
  }

  it("fait écrire au modèle les intervalles du corpus, et seulement eux, quand il n'a pas d'avis", async () => {
    const libres = await intervalles(0);
    const orientes = await intervalles(3);
    const duCorpus = (xs: number[]) => xs.filter((x) => [2, 2, -4, 0].includes(x)).length / xs.length;
    expect(duCorpus(libres)).toBeLessThan(0.2);
    expect(duCorpus(orientes)).toBeGreaterThan(0.9);
  });
});

describe("une séquence d'un corpus en jetons", () => {
  it("passe par l'encodeur, au tempo de la séquence, sous l'instrument donné", () => {
    const seq = { tempo: 60, notes: [
      { note: 64, velocite: 80, debut: 0, fin: 1 }, { note: 60, velocite: 80, debut: 0, fin: 1 }, { note: 67, velocite: 80, debut: 1, fin: 3 },
    ] };
    expect(jetonsDeSequence(seq, { programme: 19, mesure: "3/4" })).toEqual([
      "Bar_None", "TimeSig_3/4", "Position_0", "Tempo_60.32",
      "Program_19", "Pitch_60", "Velocity_79", "Duration_1.0.4", "Program_19", "Pitch_64", "Velocity_79", "Duration_1.0.4",
      "Position_12", "Program_19", "Pitch_67", "Velocity_79", "Duration_2.0.2",
    ]);
  });

  it("dit la mesure qu'elle écrira : 4/4 pour celle que le tokeniseur ne connaît pas, ou pour aucune", () => {
    expect(["3/2", "4/4, 3/4", "12/8", "7/4", "5/8", undefined, "n'importe quoi"].map(mesureEcrite))
      .toEqual(["6/4", "4/4", "12/8", "4/4", "4/4", "4/4", "4/4"]);
  });

  it("écrit une mesure à la blanche en noires, et prend la première d'une liste", () => {
    const seq = { tempo: 60, notes: [{ note: 60, velocite: 80, debut: 0, fin: 1 }] };
    expect(jetonsDeSequence(seq, { programme: 0, mesure: "3/2" }).slice(0, 2)).toEqual(["Bar_None", "TimeSig_6/4"]);
    expect(jetonsDeSequence(seq, { programme: 0, mesure: "4/4, 3/4" }).slice(0, 2)).toEqual(["Bar_None", "TimeSig_4/4"]);
  });
});

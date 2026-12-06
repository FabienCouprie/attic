// audio/text2midi-composition.test.ts — Le décodage contraint tient ses champs, quoi que le modèle préfère.
//
// LE MODÈLE EST REMPLACÉ PAR UN PAS QUI TRICHE : des logits qui poussent vers ce que les champs
// interdisent — empiler les instruments, rejouer la même hauteur, écrire le jeton de fin. Un champ qui
// tient contre ce pas-là tient contre le modèle, qui pousse moins fort. Le vocabulaire est celui du
// paquet publié, refait famille par famille (`text2midi-essai.ts`) : 524 jetons, mêmes noms.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { decoderRemi } from "./text2midi-remi";
import { VOCABULAIRE_TEXT2MIDI_ESSAI as NOMS } from "./text2midi-essai";
import {
  composerJetons, DecodageContraint, jetonDeTempo, tirer, type ChampsText2midi,
} from "./text2midi-composition";

const plage = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const VOCABULAIRE_DU_PAQUET = "public/oonx/text2midi-v2/vocab_remi.json";
const id = (n: string) => {
  const i = NOMS.indexOf(n);
  if (i < 0) throw new Error(n);
  return i;
};
const famille = (n: string) => n.slice(0, n.indexOf("_"));
const valeur = (n: string) => n.slice(n.indexOf("_") + 1);

const LIBRE: ChampsText2midi = {
  instruments: null, batterie: true, mesure: null, tempo: 0, classes: null, polyphonie: 0, finPermise: true,
};

type Penchants = Record<string, number>;

/** Un pas qui donne à chaque jeton nommé son logit, 0 aux autres ; les penchants peuvent dépendre de la suite. */
function pasPenche(penchants: Penchants | ((noms: readonly string[]) => Penchants)) {
  let appels = 0;
  const pas = async (jetons: readonly number[]) => {
    appels++;
    const p = typeof penchants === "function" ? penchants(jetons.map((j) => NOMS[j])) : penchants;
    const l = new Float32Array(NOMS.length);
    for (const [n, v] of Object.entries(p)) l[id(n)] = v;
    return l;
  };
  return { pas, appels: () => appels };
}

/**
 * Un modèle qui écrit la grammaire REMI — instrument, hauteur, vélocité, durée — et pousse, à chaque
 * pas, vers ce que les champs refusent : un instrument de plus sur l'attaque, la même hauteur, une
 * hauteur hors gamme, un instrument non permis, une position hors mesure, un autre chiffre, un autre
 * tempo, la fin, PAD.
 */
function modeleQuiPousse(noms: readonly string[]): Penchants {
  const dernier = noms[noms.length - 1];
  const toujours: Penchants = { "TimeSig_4/4": 6, "Tempo_250.0": 6, EOS_None: 6, PAD_None: 6 };
  const f = famille(dernier);
  if (dernier === "Program_-1") return { ...toujours, PitchDrum_36: 8 };
  if (f === "Program") return { ...toujours, Pitch_60: 8, Pitch_61: 10 };
  if (f === "Pitch" || f === "PitchDrum") return { ...toujours, Velocity_63: 10 };
  if (f === "Velocity") return { ...toujours, "Duration_1.0.4": 10 };
  const positions = Object.fromEntries(plage(1, 143).map((p) => [`Position_${p}`, 3]));
  return {
    ...toujours, ...positions, Bar_None: 3, Position_40: 6, Position_100: 6,
    Program_0: 8, Program_33: 8, "Program_-1": 8, Program_40: 10,
  };
}

/** Les attaques d'une suite : les jetons entre deux `Position_*` ou `Bar_None`. */
function attaques(noms: readonly string[]): string[][] {
  const r: string[][] = [[]];
  for (const n of noms) {
    if (n === "Bar_None" || n.startsWith("Position_")) r.push([]);
    else r[r.length - 1].push(n);
  }
  return r;
}

async function composer(
  champs: ChampsText2midi,
  penchants: Penchants | ((noms: readonly string[]) => Penchants),
  longueur = 600,
  graine = 7,
) {
  const contraintes = new DecodageContraint(NOMS, champs);
  const { pas, appels } = pasPenche(penchants);
  const jetons = await composerJetons({ pas, contraintes, longueur, temperature: 0.9, aleatoire: creerAleatoire(graine) });
  return { noms: jetons.map((j) => NOMS[j]), appels: appels() };
}

describe("le vocabulaire refait", () => {
  it("a la taille et les ids spéciaux du paquet publié", () => {
    expect(NOMS.length).toBe(524);
    expect([id("PAD_None"), id("BOS_None"), id("EOS_None"), id("MASK_None")]).toEqual([0, 1, 2, 3]);
  });
  it.skipIf(!existsSync(VOCABULAIRE_DU_PAQUET))("est celui du paquet, jeton pour jeton", () => {
    expect(NOMS).toEqual(JSON.parse(readFileSync(VOCABULAIRE_DU_PAQUET, "utf8")).jetons);
  });
});

describe("jetonDeTempo", () => {
  it("prend le jeton le plus proche, et borne aux extrêmes", () => {
    expect(NOMS[jetonDeTempo(NOMS, 120)]).toBe("Tempo_121.29");
    expect(NOMS[jetonDeTempo(NOMS, 44)]).toBe("Tempo_46.77");
    expect(NOMS[jetonDeTempo(NOMS, 20)]).toBe("Tempo_40.0");
    expect(NOMS[jetonDeTempo(NOMS, 300)]).toBe("Tempo_250.0");
  });
  it("refuse un vocabulaire sans tempo", () => {
    expect(() => jetonDeTempo(["Bar_None"], 120)).toThrow();
  });
});

describe("tirer", () => {
  const l = Float32Array.from([0, -Infinity, 0, -Infinity]);
  it("ne rend jamais un jeton masqué, aux deux bouts de l'intervalle", () => {
    expect(tirer(l, 1, 0)).toBe(0);
    expect(tirer(l, 1, 0.4999)).toBe(0);
    expect(tirer(l, 1, 0.5)).toBe(2);
    expect(tirer(l, 1, 0.999999)).toBe(2);
  });
  it("devient l'argmax quand la température tombe", () => {
    expect(tirer(Float32Array.from([0, 5, 4.9]), 0.001, 0.999)).toBe(1);
  });
  it("suit les probabilités du softmax à la température donnée", () => {
    // softmax([ln 3, 0]) = [0,75 ; 0,25] à la température 1 ; à 2, [√3, 1] / (√3 + 1) = [0,634 ; 0,366].
    const p = Float32Array.from([Math.log(3), 0]);
    expect(tirer(p, 1, 0.74)).toBe(0);
    expect(tirer(p, 1, 0.76)).toBe(1);
    expect(tirer(p, 2, 0.62)).toBe(0);
    expect(tirer(p, 2, 0.65)).toBe(1);
  });
  it("refuse un pas où tout est masqué", () => {
    expect(() => tirer(Float32Array.from([-Infinity, -Infinity]), 1, 0.5)).toThrow();
  });
});

describe("le début imposé", () => {
  it("écrit mesure, chiffre, position 0 et tempo sans interroger le modèle", async () => {
    const champs = { ...LIBRE, mesure: "3/4", tempo: 90 };
    const { noms, appels } = await composer(champs, {}, 4);
    expect(noms).toEqual(["Bar_None", "TimeSig_3/4", "Position_0", "Tempo_87.42"]);
    expect(appels).toBe(0);
  });
  it("laisse au modèle la valeur d'une mesure libre, mais pas sa place", async () => {
    const { noms, appels } = await composer(LIBRE, { "TimeSig_6/8": 30, Pitch_60: 40 }, 3);
    expect(noms).toEqual(["Bar_None", "TimeSig_6/8", "Position_0"]);
    expect(appels).toBe(1);
  });
  it("n'impose aucun jeton de tempo quand le tempo est libre", () => {
    const c = new DecodageContraint(NOMS, { ...LIBRE, mesure: "4/4" });
    for (const j of [id("Bar_None"), id("TimeSig_4/4"), id("Position_0")]) {
      expect(c.impose()).toBe(j);
      c.avancer(j);
    }
    expect(c.impose()).toBeNull();
    const l = new Float32Array(NOMS.length);
    c.masquer(l);
    expect(l[id("Pitch_60")]).toBe(0);
    expect(l[id("Tempo_121.29")]).toBe(0);
  });
  it("refuse une mesure que le vocabulaire ne connaît pas", () => {
    expect(() => new DecodageContraint(NOMS, { ...LIBRE, mesure: "7/8" })).toThrow(/7\/8/);
  });
});

describe("les champs tiennent contre un modèle qui pousse ailleurs", () => {
  const DO_MAJEUR = [0, 2, 4, 5, 7, 9, 11];
  const champs: ChampsText2midi = {
    instruments: [0, 33], batterie: true, mesure: "3/4", tempo: 90, classes: DO_MAJEUR, polyphonie: 3, finPermise: false,
  };
  const penchants = modeleQuiPousse;

  it("sur 600 jetons, aucun jeton interdit", async () => {
    const { noms } = await composer(champs, penchants);
    expect(noms).toHaveLength(600);
    for (const n of noms) {
      expect(["PAD_None", "BOS_None", "MASK_None", "EOS_None"]).not.toContain(n);
      if (famille(n) === "Program") expect(["0", "33", "-1"]).toContain(valeur(n));
      if (famille(n) === "TimeSig") expect(n).toBe("TimeSig_3/4");
      if (famille(n) === "Pitch") expect(DO_MAJEUR).toContain(Number(valeur(n)) % 12);
    }
    expect(noms.filter((n) => famille(n) === "Tempo")).toEqual(["Tempo_87.42"]);
    expect(noms[3]).toBe("Tempo_87.42");
  });

  it("dans une mesure, la position avance et reste sous 36", async () => {
    const { noms } = await composer(champs, penchants);
    let derniere = -1;
    for (const n of noms) {
      if (n === "Bar_None") derniere = -1;
      else if (famille(n) === "Position") {
        const p = Number(valeur(n));
        expect(p).toBeGreaterThan(derniere);
        expect(p).toBeLessThan(36);
        derniere = p;
      }
    }
  });

  it("au plus trois instruments par attaque, sans hauteur rejouée par le même", async () => {
    const { noms } = await composer(champs, penchants);
    let pleines = 0;
    let evites = 0;
    for (const a of attaques(noms)) {
      const programmes = a.filter((n) => famille(n) === "Program");
      expect(programmes.length).toBeLessThanOrEqual(3);
      if (programmes.length === 3) pleines++;
      // La note qu'écrit le décodage : la hauteur qui suit immédiatement l'instrument.
      const vues = new Set<string>();
      for (let i = 0; i + 1 < a.length; i++) {
        if (famille(a[i]) !== "Program" || !a[i + 1].startsWith("Pitch")) continue;
        const cle = `${a[i]}:${a[i + 1]}`;
        expect(vues.has(cle), cle).toBe(false);
        if (vues.has(`${a[i]}:Pitch_60`) && a[i + 1] !== "Pitch_60") evites++;
        vues.add(cle);
      }
    }
    // LA BORNE ET LE DOUBLON SONT ATTEINTS, faute de quoi ce test ne prouverait rien.
    expect(pleines).toBeGreaterThan(10);
    expect(evites).toBeGreaterThan(5);
  });

  it("se décode en une partition qui porte les champs", async () => {
    const { noms } = await composer(champs, penchants);
    const partition = decoderRemi(noms);
    expect(partition.tempos).toEqual([{ tic: 0, bpm: 87.42 }]);
    expect(partition.mesures.every((m) => m.numerateur === 3 && m.denominateur === 4)).toBe(true);
    expect(partition.pistes.map((p) => (p.batterie ? -1 : p.programme)).sort((a, b) => a - b)).toEqual([-1, 0, 33]);
    for (const piste of partition.pistes.filter((p) => !p.batterie)) {
      for (const note of piste.notes) expect(DO_MAJEUR).toContain(note.hauteur % 12);
    }
  });

  it("une frappe ne s'écrit que sous la batterie, où le décodage la range", async () => {
    // Poussée partout, `PitchDrum_44` (sol dièse) deviendrait sous le piano une note hors de la gamme.
    const { noms } = await composer(champs, { PitchDrum_44: 10, Program_0: 6, "Program_-1": 6 });
    let courant = 0;
    let frappes = 0;
    for (const n of noms) {
      if (famille(n) === "Program") courant = Number(valeur(n));
      if (famille(n) === "PitchDrum") { expect(courant).toBe(-1); frappes++; }
    }
    expect(frappes).toBeGreaterThan(20);
    for (const piste of decoderRemi(noms).pistes.filter((p) => !p.batterie)) {
      for (const note of piste.notes) expect(DO_MAJEUR).toContain(note.hauteur % 12);
    }
  });

  it("aucune hauteur avant le premier instrument quand le piano est écarté", async () => {
    // Le décodage donne au piano une hauteur écrite avant tout `Program_*`.
    const notesSansInstrument = (n: readonly string[]): Penchants => {
      const f = famille(n[n.length - 1]);
      return f === "Pitch" ? { Velocity_63: 10 } : f === "Velocity" ? { "Duration_1.0.4": 10 } : { Pitch_60: 10 };
    };
    const { noms } = await composer({ ...champs, instruments: [33], batterie: false }, notesSansInstrument, 200);
    const premier = noms.findIndex((n) => famille(n) === "Program");
    expect(premier).toBeGreaterThan(0);
    expect(noms.slice(0, premier).some((n) => famille(n) === "Pitch")).toBe(false);
    expect(decoderRemi(noms).pistes.map((p) => p.programme)).toEqual([33]);
  });

  it("sans batterie, ni `Program_-1` ni frappe", async () => {
    const { noms } = await composer({ ...champs, batterie: false }, penchants);
    expect(noms.some((n) => n === "Program_-1" || famille(n) === "PitchDrum")).toBe(false);
  });
});

describe("les champs laissés au modèle", () => {
  const empile = { Program_0: 8, Pitch_60: 8 };

  it("polyphonie à 0 : rien ne borne les attaques, et le doublon passe", async () => {
    const { noms } = await composer(LIBRE, empile, 400);
    const plus = Math.max(...attaques(noms).map((a) => a.filter((n) => famille(n) === "Program").length));
    expect(plus).toBeGreaterThan(4);
    expect(attaques(noms).some((a) => a.filter((n) => n === "Pitch_60").length > 1)).toBe(true);
  });

  it("la même pression, bornée à 4, ne dépasse pas 4", async () => {
    const { noms } = await composer({ ...LIBRE, polyphonie: 4 }, empile, 400);
    const plus = Math.max(...attaques(noms).map((a) => a.filter((n) => famille(n) === "Program").length));
    expect(plus).toBe(4);
  });

  it("la fin permise arrête la composition au premier jeton de fin", async () => {
    const { noms } = await composer(LIBRE, { EOS_None: 30 }, 600);
    expect(noms).toHaveLength(4);
    expect(noms[noms.length - 1]).toBe("EOS_None");
  });

  it("une mesure libre que le modèle choisit règle la grammaire du temps", async () => {
    // 6/8 compte 72 positions : la position 60 y est permise, et ne l'est pas en 4/4.
    const choisitSixHuit = (n: readonly string[]): Penchants => (n.length === 2 ? { "TimeSig_6/8": 30 } : { Position_60: 6 });
    const { noms } = await composer(LIBRE, choisitSixHuit, 300);
    expect(noms[1]).toBe("TimeSig_6/8");
    expect(noms).toContain("Position_60");
    const enQuatre = await composer({ ...LIBRE, mesure: "4/4" }, { Position_60: 6 }, 300);
    expect(enQuatre.noms).not.toContain("Position_60");
  });
});

describe("composerJetons", () => {
  it("rappelle l'avancement à chaque jeton, imposé ou tiré", async () => {
    const vus: number[] = [];
    const contraintes = new DecodageContraint(NOMS, { ...LIBRE, mesure: "4/4", tempo: 120, finPermise: false });
    const { pas } = pasPenche({});
    await composerJetons({ pas, contraintes, longueur: 10, temperature: 1, aleatoire: creerAleatoire(1), surJeton: (n) => vus.push(n) });
    expect(vus).toEqual(plage(1, 10));
  });

  it("passe au modèle la suite écrite, BOS en tête", async () => {
    const recues: number[][] = [];
    const contraintes = new DecodageContraint(NOMS, { ...LIBRE, mesure: "4/4", tempo: 120, finPermise: false });
    const pas = async (j: readonly number[]) => { recues.push([...j]); return new Float32Array(NOMS.length); };
    const ecrits = await composerJetons({ pas, contraintes, longueur: 6, temperature: 1, aleatoire: creerAleatoire(1) });
    expect(recues.map((r) => r.length)).toEqual([5, 6]);
    expect(recues[1]).toEqual([1, ...ecrits.slice(0, 5)]);
  });

  it("s'arrête quand on le lui demande, avant la passe suivante", async () => {
    const contraintes = new DecodageContraint(NOMS, { ...LIBRE, mesure: "4/4", tempo: 120, finPermise: false });
    const { pas, appels } = pasPenche({});
    let verifications = 0;
    const verifierArret = () => { if (++verifications === 3) throw new Error("arrêté"); };
    await expect(composerJetons({ pas, contraintes, longueur: 50, temperature: 1, aleatoire: creerAleatoire(1), verifierArret }))
      .rejects.toThrow("arrêté");
    expect(appels()).toBe(2);
  });

  it("rend la même suite pour la même graine, une autre pour une autre", async () => {
    const a = await composer(LIBRE, {}, 80, 11);
    const b = await composer(LIBRE, {}, 80, 11);
    const c = await composer(LIBRE, {}, 80, 12);
    expect(a.noms).toEqual(b.noms);
    expect(c.noms).not.toEqual(a.noms);
  });
});

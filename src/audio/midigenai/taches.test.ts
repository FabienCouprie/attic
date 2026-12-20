// audio/midigenai/taches.test.ts — Ce que le modèle lit d'un morceau, et ce que le morceau devient.
//
// LES TROIS DÉFAUTS TENUS FERMÉS, relevés le 2026-12-20 avec le vrai modèle : une suite repartait du début d'un long
// morceau et en jetait la fin, un accompagnement ne rendait qu'une piste sur neuf, et un fichier de seize instruments
// en perdait un. Le tokeniseur et les modules de l'auteur sont les vrais ; seul le modèle est faux, et écrit les
// jetons qu'on lui donne.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseMidi, writeMidi } from "midi-file";
import { creerMidigen, PassageTropDense, type PontMidigenai } from "./client";
import { loadTokenizer } from "./tokenizer.mjs";
import { ecrireLAccompagnement, ecrireLaSuite, ecrireLInsertion } from "./taches";

const TOKENISEUR = readFileSync(new URL("./tokenizer-v5.json", import.meta.url), "utf8");
const { vocab, vocabSize } = loadTokenizer(JSON.parse(TOKENISEUR));
const jetons = (noms: string): number[] => noms.split(" ").map((nom) => {
  const id = vocab.get(nom);
  if (id === undefined) throw new Error(`${nom} absent du tokeniseur`);
  return id;
});
const BARRE = jetons("Bar_None")[0], SEP = jetons("SEP_None")[0], EOS = jetons("EOS_None")[0];
const mesure = (programme: number, hauteur: string, position = 0) =>
  jetons(`Bar_None TimeSig_4/4 Position_${position} Program_${programme} ${hauteur} Velocity_95 Duration_1.0.8`);

/**
 * Un modèle qui écrit toujours ces jetons, puis plus de note, et retient les consignes qu'il a lues. `repli` : ceux
 * qu'il écrit à la place d'un jeton interdit.
 */
function modele(ecrit: number[], repli: number[] = []) {
  const consignes: number[][] = [];
  let rang = 0;
  const pont: PontMidigenai = {
    midigenaiOuvrir: async () => ({ ok: true, tokenizer: TOKENISEUR, fournisseur: "cpu", paquet: "midigenai-v5", dossier: "x" }),
    midigenaiDemarrer: async () => { rang = 0; return { ok: true, numero: 1 }; },
    midigenaiPas: async ({ ids }) => {
      if (rang === 0) consignes.push([...ids]);
      const logits = new Float32Array(vocabSize);
      // Rien de plus que la liste : des mesures vides tant que la fin est interdite, puis la fin.
      logits[BARRE] = 400;
      logits[EOS] = 500;
      for (const id of repli) logits[id] = 800;
      logits[ecrit[rang++] ?? EOS] = 1000;
      return { ok: true, logits };
    },
    midigenaiLiberer: async () => ({ ok: true }),
  };
  return { mg: creerMidigen(pont, TOKENISEUR).mg, consignes };
}

type Ev = { tic: number; type: string } & Record<string, unknown>;
const note = (tic: number, duree: number, noteNumber: number, channel = 0): Ev[] => [
  { tic, type: "noteOn", channel, noteNumber, velocity: 80 }, { tic: tic + duree, type: "noteOff", channel, noteNumber, velocity: 0 },
];
const programme = (tic: number, programNumber: number, channel = 0): Ev => ({ tic, type: "programChange", channel, programNumber });
const controle = (tic: number, controllerType: number, value: number, channel = 0): Ev => ({ tic, type: "controller", channel, controllerType, value });
const tempo = (tic: number, microsecondsPerBeat: number): Ev => ({ tic, type: "setTempo", meta: true, microsecondsPerBeat });

/** Des notes régulières sur un canal, `parMesure` par mesure de 4/4. */
const notes = (mesures: number, parMesure: number, channel = 0, depart = 0): Ev[] =>
  Array.from({ length: mesures * parMesure }, (_, k) => note(depart + (k * 1920) / parMesure, 1920 / parMesure - 10, 40 + (k % 40), channel)).flat();

function fichier(...pistes: Ev[][]): Uint8Array {
  const tracks = pistes.map((evs) => {
    let avant = 0;
    const piste = [...evs].sort((a, b) => a.tic - b.tic).map(({ tic, ...ev }) => { const deltaTime = tic - avant; avant = tic; return { deltaTime, ...ev }; });
    return [...piste, { deltaTime: 0, type: "endOfTrack", meta: true }];
  });
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: 480 }, tracks } as never));
}

/** Les événements d'un fichier à leur tic, sans la fin de ses pistes. */
function lire(octets: Uint8Array): Ev[] {
  return parseMidi(octets).tracks.flatMap((piste) => {
    let tic = 0;
    return piste.map(({ deltaTime, ...ev }) => { tic += deltaTime; return { ...ev, tic } as Ev; }).filter((e) => e.type !== "endOfTrack");
  });
}
const cle = (e: Ev) => JSON.stringify(Object.entries(e).sort(([a], [b]) => a.localeCompare(b)));
/** Ce que le second fichier a de plus que le premier, et ce qui lui manque. */
function ecart(avant: Uint8Array, apres: Uint8Array) {
  const reste = new Map<string, number>();
  for (const e of lire(avant)) reste.set(cle(e), (reste.get(cle(e)) ?? 0) + 1);
  const ajoutes = lire(apres).filter((e) => { const n = reste.get(cle(e)) ?? 0; reste.set(cle(e), n - 1); return n <= 0; });
  return { ajoutes, perdus: [...reste].filter(([, n]) => n > 0).map(([k]) => k) };
}
const attaques = (evs: Ev[]) => evs.filter((e) => e.type === "noteOn").map((e) => [e.tic, e.channel, e.noteNumber]);
const SUITE = { maxNewTokens: 512, seed: 1 };

describe("prolonger", () => {
  it("UN LONG MORCEAU EST GARDÉ ENTIER, et le modèle en lit la fin, autant qu'il en tient", async () => {
    const recu = fichier(notes(90, 32));
    const { mg, consignes } = modele(mesure(0, "Pitch_60"));
    const r = await ecrireLaSuite(mg, recu, SUITE);
    const { ajoutes, perdus } = ecart(recu, r.midi);
    expect(perdus).toEqual([]);
    expect(attaques(ajoutes)).toEqual([[90 * 1920, 0, 60]]);

    const lues = consignes[0].filter((id) => id === BARRE).length;
    expect(r).toMatchObject({ notes: 1, mesure: 90 - lues + 1, mesures: 90 });
    expect(lues).toBeGreaterThan(20);
    // Une mesure de trente-deux notes fait 4 jetons par note au plus, et 3 de plus : une mesure de plus ne tenait pas.
    expect(consignes[0].length + 512).toBeLessThanOrEqual(8192);
    expect(consignes[0].length + 512 + 32 * 4 + 3 + 13).toBeGreaterThan(8192);
    // La dernière note du morceau, 40 + 2879 % 40, finit la consigne.
    expect(consignes[0].slice(-3)[0]).toBe(jetons("Pitch_79")[0]);
  });

  it("un morceau qui tient est lu depuis sa première mesure", async () => {
    const { mg, consignes } = modele(mesure(0, "Pitch_60"));
    const r = await ecrireLaSuite(mg, fichier(notes(8, 8)), SUITE);
    expect(r.mesure).toBe(1);
    expect(consignes[0].filter((id) => id === BARRE)).toHaveLength(8);
  });

  it("UNE SUITE COMMENCÉE DANS LA DERNIÈRE MESURE s'y place, après sa dernière note", async () => {
    // La dernière mesure n'a qu'une note, sur son premier temps : le modèle écrit la suivante sur le troisième.
    const recu = fichier([...notes(3, 4), ...note(3 * 1920, 470, 72)]);
    const { mg } = modele(jetons("Position_16 Pitch_60 Velocity_95 Duration_1.0.8"));
    const r = await ecrireLaSuite(mg, recu, SUITE);
    expect(attaques(ecart(recu, r.midi).ajoutes)).toEqual([[3 * 1920 + 960, 0, 60]]);
  });

  it("NI LE RALENTI NI LE FONDU DE FIN NE PASSENT À LA SUITE, et la pédale tenue se relâche", async () => {
    const recu = fichier([
      tempo(0, 600000), tempo(19 * 1920, 900000), tempo(19 * 1920 + 960, 1500000),
      programme(0, 5), controle(0, 7, 90), controle(19 * 1920, 7, 30), controle(19 * 1920 + 1000, 7, 0), controle(19 * 1920, 64, 127),
      ...notes(20, 4),
    ], [programme(0, 48, 3), controle(0, 64, 127, 3), ...notes(20, 1, 3)]);
    const { mg } = modele(mesure(5, "Pitch_60"));
    const r = await ecrireLaSuite(mg, recu, SUITE);
    expect(r.bpm).toBe(100);
    const { ajoutes, perdus } = ecart(recu, r.midi);
    expect(perdus).toEqual([]);
    const suite = ajoutes.filter((e) => e.tic === 20 * 1920);
    expect(suite.filter((e) => e.type === "setTempo").map((e) => e.microsecondsPerBeat)).toEqual([600000]);
    expect(suite.filter((e) => e.controllerType === 7).map((e) => [e.channel, e.value])).toEqual([[0, 90]]);
    expect(suite.filter((e) => e.type === "programChange").map((e) => [e.channel, e.programNumber])).toEqual([[0, 5]]);
    // Le canal 3 ne joue pas dans la suite : sa pédale se relâche là où le morceau finit.
    const relaches = ajoutes.filter((e) => e.controllerType === 64 && e.value === 0).map((e) => [e.channel, e.tic]);
    expect(relaches).toContainEqual([3, 20 * 1920 - 10]);
    expect(relaches.some(([canal]) => canal === 0)).toBe(true);
  });

  it("UN INSTRUMENT NEUF prend un canal libre, remis à ses réglages de départ", async () => {
    // Le canal 1 n'a pas de note, mais un volume nul : la flûte de la suite ne doit pas en hériter.
    const recu = fichier([programme(0, 5), controle(0, 7, 0, 1), ...notes(4, 4)]);
    const { mg } = modele(mesure(73, "Pitch_70"));
    const r = await ecrireLaSuite(mg, recu, SUITE);
    const { ajoutes } = ecart(recu, r.midi);
    expect(attaques(ajoutes)).toEqual([[4 * 1920, 1, 70]]);
    expect(ajoutes.filter((e) => e.controllerType === 7).map((e) => [e.channel, e.value])).toEqual([[1, 100]]);
    expect(ajoutes.filter((e) => e.type === "programChange").map((e) => [e.channel, e.programNumber])).toEqual([[1, 73]]);
  });

  it("LA BATTERIE GARDE SON KIT, que le modèle ne connaît pas", async () => {
    const recu = fichier([programme(0, 25, 9), ...notes(4, 4, 9)]);
    const { mg } = modele(mesure(-1, "PitchDrum_38"));
    const r = await ecrireLaSuite(mg, recu, SUITE);
    const { ajoutes } = ecart(recu, r.midi);
    expect(attaques(ajoutes)).toEqual([[4 * 1920, 9, 38]]);
    expect(ajoutes.filter((e) => e.type === "programChange").map((e) => e.programNumber)).toEqual([25]);
  });

  it("une suite qui change de mesure l'écrit, et un morceau où rien ne s'écrit revient tel quel", async () => {
    const recu = fichier(notes(4, 4));
    const { mg } = modele(jetons("Bar_None TimeSig_3/4 Position_0 Program_0 Pitch_60 Velocity_95 Duration_1.0.8"));
    const r = await ecrireLaSuite(mg, recu, SUITE);
    expect(ecart(recu, r.midi).ajoutes.filter((e) => e.type === "timeSignature")).toMatchObject([{ tic: 4 * 1920, numerator: 3, denominator: 4 }]);
    const rien = await ecrireLaSuite(modele([]).mg, recu, { maxNewTokens: 3, seed: 1 });
    expect(rien).toMatchObject({ notes: 0, jetons: 0 });
    expect(rien.midi).toBe(recu);
  });

  it("UNE DERNIÈRE MESURE TROP DENSE se refuse, au lieu de se couper", async () => {
    const { mg, consignes } = modele([]);
    const dense = Array.from({ length: 2816 }, (_, k) => note((k % 32) * 60, 50, 21 + Math.floor(k / 32), 0)).flat();
    await expect(ecrireLaSuite(mg, fichier(dense), SUITE)).rejects.toBeInstanceOf(PassageTropDense);
    expect(consignes).toEqual([]);
  });
});

describe("accompagner", () => {
  const DEUX_MESURES = [...mesure(33, "Pitch_40"), ...mesure(33, "Pitch_43")];

  it("TOUTES LES PISTES RESTENT, le modèle les lit toutes, et la suite du morceau demeure", async () => {
    const recu = fichier([tempo(0, 400000), tempo(1920, 450000), programme(0, 0), ...notes(6, 8)],
      [programme(0, 48, 1), ...notes(6, 2, 1)], [programme(0, 73, 2), ...notes(6, 4, 2)]);
    const { mg, consignes } = modele(DEUX_MESURES);
    const r = await ecrireLAccompagnement(mg, recu, { mesures: 2, instrument: "Bass", seed: 1 });
    expect(r).toMatchObject({ mesures: 2, notes: 2, lues: 3, jouees: 3 });
    const { ajoutes, perdus } = ecart(recu, r.midi);
    expect(perdus).toEqual([]);
    expect(attaques(ajoutes)).toEqual([[0, 3, 40], [1920, 3, 43]]);
    expect(ajoutes.filter((e) => e.type === "programChange")).toMatchObject([{ channel: 3, programNumber: 33 }]);
    for (const nom of ["Program_0", "Program_48", "Program_73"]) expect(consignes[0], nom).toContain(jetons(nom)[0]);
    expect(consignes[0].at(-1)).toBe(SEP);
  });

  it("L'INSTRUMENT DEMANDÉ EST TENU, même quand le modèle en préfère un autre, et nul le laisse choisir", async () => {
    // Relevé avec le vrai modèle, « Bass » demandé : un tuba et un cor, un piano, une batterie et une guitare.
    const recu = fichier([programme(0, 0), ...notes(4, 4)]), trompette = mesure(56, "Pitch_70");
    const jouer = async (instrument: string | null) => {
      const r = await ecrireLAccompagnement(modele(trompette, jetons("Program_35")).mg, recu, { mesures: 1, instrument, seed: 1 });
      return ecart(recu, r.midi).ajoutes.filter((e) => e.type === "programChange").map((e) => e.programNumber);
    };
    expect(await jouer("Bass")).toEqual([35]);
    expect(await jouer(null)).toEqual([56]);
  });

  it("UN PASSAGE TROP FOURNI : le modèle lit les pistes qui tiennent, la plus fournie d'abord, et toutes restent", async () => {
    const recu = fichier([programme(0, 0), ...notes(32, 8)], [programme(0, 48, 1), ...notes(32, 16, 1)], [programme(0, 73, 2), ...notes(32, 2, 2)]);
    const { mg, consignes } = modele(DEUX_MESURES);
    const r = await ecrireLAccompagnement(mg, recu, { mesures: 32, instrument: null, seed: 1 });
    expect(r).toMatchObject({ lues: 2, jouees: 3 });
    expect(ecart(recu, r.midi).perdus).toEqual([]);
    expect(consignes[0]).toContain(jetons("Program_48")[0]);
    expect(consignes[0], "256 notes de plus ne tenaient pas").not.toContain(jetons("Program_0")[0]);
    expect(consignes[0], "64 notes de plus tenaient").toContain(jetons("Program_73")[0]);
    expect(consignes[0].at(-1)).toBe(SEP);
  });

  it("AUCUNE PISTE NE TIENT : le passage se refuse", async () => {
    const { mg, consignes } = modele([]);
    await expect(ecrireLAccompagnement(mg, fichier(notes(32, 32)), { mesures: 32, instrument: null, seed: 1 })).rejects.toBeInstanceOf(PassageTropDense);
    expect(consignes).toEqual([]);
  });

  it("UNE NOTE QUE SA PROPRE HAUTEUR RELANCE garde sa durée, et une note de durée nulle son rang", async () => {
    const recu = fichier([...note(0, 1500, 60), ...note(960, 900, 60), ...note(1920, 0, 64), ...note(2400, 400, 64)]);
    const r = await ecrireLAccompagnement(modele(DEUX_MESURES).mg, recu, { mesures: 2, instrument: "Bass", seed: 1 });
    const siens = (octets: Uint8Array) => lire(octets).filter((e) => e.channel === 0);
    expect(siens(r.midi)).toEqual(siens(recu));
  });

  it("LE SILENCE DU DÉBUT RESTE, et la partie entre avec la première note", async () => {
    const recu = fichier(notes(4, 4, 0, 960));
    const { mg } = modele(DEUX_MESURES);
    const r = await ecrireLAccompagnement(mg, recu, { mesures: 2, instrument: "Bass", seed: 1 });
    expect(ecart(recu, r.midi).perdus).toEqual([]);
    expect(attaques(ecart(recu, r.midi).ajoutes)).toEqual([[960, 1, 40], [2880, 1, 43]]);
  });
});

describe("un fichier de seize instruments", () => {
  const SEIZE = Array.from({ length: 16 }, (_, c) => c);
  const recu = fichier(...SEIZE.map((c) => [programme(0, c === 9 ? 0 : c * 8, c), ...notes(6, 2, c)]));
  const instrumentsDe = (octets: Uint8Array) => lire(octets).filter((e) => e.type === "programChange" && e.tic === 0).map((e) => [e.channel, e.programNumber]);

  it("LES GARDE TOUS, sur leurs canaux, dans les trois tâches", async () => {
    // La basse 33 n'a pas de canal libre : elle joue sur celui de la basse 32, sans lui changer son instrument.
    const accompagne = await ecrireLAccompagnement(modele(mesure(33, "Pitch_90")).mg, recu, { mesures: 1, instrument: "Bass", seed: 1 });
    expect(ecart(recu, accompagne.midi).perdus).toEqual([]);
    expect(attaques(ecart(recu, accompagne.midi).ajoutes)).toEqual([[0, 4, 90]]);
    const insere = await ecrireLInsertion(modele(mesure(33, "Pitch_41")).mg, recu, { debut: 2, mesures: 1, seed: 1 });
    const suite = await ecrireLaSuite(modele(mesure(32, "Pitch_42")).mg, recu, SUITE);
    expect(attaques(ecart(recu, suite.midi).ajoutes)).toEqual([[6 * 1920, 4, 42]]);
    for (const r of [accompagne, insere, suite]) expect(instrumentsDe(r.midi)).toEqual(instrumentsDe(recu));
  });
});

describe("insérer", () => {
  it("NE TOUCHE QU'AUX NOTES DU PASSAGE : tempos, contrôles et autres notes restent", async () => {
    const recu = fichier([
      tempo(0, 500000), tempo(2 * 1920, 400000), tempo(5 * 1920, 600000), programme(0, 5), controle(2 * 1920 + 100, 7, 77), ...notes(8, 4),
      ...note(1920 + 960, 1920, 20),
    ]);
    const { mg } = modele([...mesure(5, "Pitch_60"), ...mesure(33, "Pitch_41", 24)]);
    const r = await ecrireLInsertion(mg, recu, { debut: 2, mesures: 2, seed: 1 });
    expect(r.notes).toBe(2);
    const avant = lire(recu), apres = lire(r.midi);
    const dehors = (e: Ev) => !e.type.startsWith("note") || e.tic < 2 * 1920 || e.tic >= 4 * 1920;
    const { ajoutes, perdus } = ecart(recu, r.midi);
    // Perdu hors du passage : seulement la fin de la note tenue, ramenée à son début.
    expect(perdus.map((k) => Object.fromEntries(JSON.parse(k) as [string, unknown][]) as Ev).filter(dehors)).toEqual([]);
    expect(apres.filter((e) => e.type === "noteOff" && e.noteNumber === 20).map((e) => e.tic)).toEqual([2 * 1920]);
    expect(avant.filter((e) => e.type === "setTempo")).toEqual(apres.filter((e) => e.type === "setTempo"));
    // La même partie garde son canal et sa piste ; la basse, neuve, en prend un, et s'arrête au bord du passage.
    expect(attaques(ajoutes)).toEqual([[2 * 1920, 0, 60], [3 * 1920 + 1440, 1, 41]]);
    expect(ajoutes.find((e) => e.type === "noteOff" && e.noteNumber === 41)?.tic).toBe(4 * 1920);
  });
});

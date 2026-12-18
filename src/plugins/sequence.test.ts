// plugins/sequence.test.ts — Le rendu d'une séquence, et les deux réglages qui décident de ce qu'on entend.
//
// POURQUOI CES TESTS EXISTENT. Fabien a écouté ce nœud deux fois et entendu « une explosion » les
// deux fois. Le calcul était juste, et rien ne saturait : la crête tenait à 0,445. Ce sont les
// DÉFAUTS DU RENDU qui trahissaient l'agrégat, et il a fallu deux diagnostics parce que ma première
// mesure appelait le moteur directement au lieu de suivre le chemin du nœud.
//
// PREMIER DÉFAUT, le timbre : chaque note passait par une modulation d'indice trois, qui lui ajoute
// une huitaine de bandes latérales. SECOND DÉFAUT, et celui que la première correction masquait : le
// réglage de synthèse valait « Automatique », donc la SoundFont dès qu'un fichier SF2 est chargé, et
// la SoundFont ignore le timbre. Un échantillon de piano apporte à chaque partiel un spectre entier.
//
// Ces deux valeurs par défaut sont donc du domaine de la justesse et non du goût, et c'est pour cela
// qu'un test les tient. La mesure du son lui-même vit dans `audio/harmonie-spectrale.test.ts`.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { fiches } from "./sequence";
import { ctxDEssai } from "../core/contexte-essai";
import { parseMidi } from "midi-file";
import { notesVersFichierMidi } from "../audio";
import { analyserMidi, midiDuFichier } from "../audio/midi";

const fiche = fiches.find((f) => f.id === "rendu-sequence")!;
const reglage = (nom: string) => fiche.parametres.find((p) => p.nom === nom)!;

describe("les réglages qui décident de ce qu'on entend", () => {
  it("LA SYNTHÈSE LOCALE EST LE DÉFAUT, et non « Automatique » comme ailleurs", () => {
    // « Automatique » prend la SoundFont dès qu'un SF2 est chargé, et le réglage de timbre n'a
    // alors plus aucun effet : douze partiels deviennent douze instruments échantillonnés.
    expect(reglage("Synthèse").defaut).toBe("FM/Oscillateurs");
    expect(reglage("Synthèse").defaut).not.toBe("Automatique");
  });

  it("LE TIMBRE PAR DÉFAUT EST LA SINUSOÏDE, seule à ne rien ajouter à la hauteur", () => {
    expect(reglage("Timbre").defaut).toBe("Sinus");
    expect(reglage("Timbre").optionIds?.[0]).toBe("pur");
  });

  it("les quatre timbres restent offerts, l'agrégat n'étant pas le seul usage", () => {
    expect(reglage("Timbre").optionIds).toEqual(["pur", "douce", "brillante", "percutante"]);
  });
});

describe("la durée de la sortie audio", () => {
  // LE PLANCHER D'UNE DEMI-SECONDE. `rendreSequence` complétait toute séquence plus courte par du
  // silence final : une note de 0,2 s en rendait 0,5. Relevé par Fabien le 2026-12-15 sur « Point
  // d'écoute séquence ». DÉFAUT REPLANTÉ en remettant le plancher : les trois cas tombent.
  const contexte = (entrees: unknown[]) => ctxDEssai(entrees, {}, { ficheId: "rendu-sequence" });
  const bornes = (x: Float32Array, seuil = 1e-7) => {
    let debut = 0;
    while (debut < x.length && Math.abs(x[debut]) <= seuil) debut++;
    let fin = x.length - 1;
    while (fin >= 0 && Math.abs(x[fin]) <= seuil) fin--;
    return { debut, fin };
  };

  it("UNE SÉQUENCE COURTE N'EST PAS RALLONGÉE, et ne reçoit aucun silence ajouté", async () => {
    const res = await fiche.executer(contexte([{
      notes: [{ note: 69, velocite: 100, debut: 0.3, fin: 0.45 }],
    }]) as any);
    const audio = res.valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeCloseTo(0.45, 5);
    const { debut, fin } = bornes(audio.getChannelData(0));
    // Le silence de 0,3 s est celui de la séquence ; le signal commence à 0,3 s et tient jusqu'au
    // bout, sans silence initial ni final ajouté.
    expect(debut / audio.sampleRate).toBeCloseTo(0.3, 3);
    expect(fin).toBeGreaterThan(audio.length - 4);
  });

  it("UN SILENCE FINAL DÉCLARÉ EST GARDÉ, MÊME SOUS UNE DEMI-SECONDE", async () => {
    const res = await fiche.executer(contexte([{
      notes: [{ note: 69, velocite: 100, debut: 0, fin: 0.1 }], duree: 0.2,
    }]) as any);
    const audio = res.valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeCloseTo(0.2, 5);
  });

  it("UNE FRAPPE DE BATTERIE COURTE GARDE AUSSI SA DURÉE", async () => {
    const res = await fiche.executer(contexte([{
      notes: [{ note: 36, velocite: 100, debut: 0, fin: 0.1, canal: 9 }],
    }]) as any);
    const audio = res.valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeCloseTo(0.1, 5);
  });
});

describe("le message du nœud", () => {
  const sequence = {
    notes: [
      { note: 69, velocite: 100, debut: 0, fin: 1 },
      { note: 69.5, velocite: 80, debut: 0, fin: 1 },
    ],
    tempo: 120,
  };
  const contexte = (entrees: unknown[], params: Record<string, string | number> = {}) =>
    ctxDEssai(entrees, params, { ficheId: "rendu-sequence" });

  it("NOMME LE MOTEUR QUI A RENDU, et non le réglage", async () => {
    // « Automatique » ne dit pas lequel a servi, et deux écoutes ont été perdues à chercher dans le
    // calcul un défaut qui venait de là.
    const res = await fiche.executer(contexte([sequence]) as any);
    expect(res.message).toContain("Sinus");
  });

  // LA SORTIE MIDI ARRONDISSAIT, et le message le disait. Depuis le 2026-12-05, elle porte l'écart
  // par le pitch bend ; ce qu'elle ne peut pas porter, deux écarts sur une même molette, se dit.
  it("DIT CE QUE LA SORTIE MIDI PORTE PAR LE PITCH BEND, et combien de notes elle déplace", async () => {
    const res = await fiche.executer(contexte([sequence]) as any);
    expect(res.message).toContain("1 hauteurs hors du demi-ton, par le pitch bend dans le MIDI");
    // Le la et le la un quart de ton plus haut partent ensemble sur un seul canal : l'un est déplacé.
    expect(res.message).toContain("1 note déplacée");
    const ecarts = (await analyserMidi(await midiDuFichier(res.valeurs[1] as File))).notes.map((n) => n.ecart ?? 0);
    expect(ecarts.sort()).toEqual([-0.5, -0.5]);
    const seule = { notes: [{ note: 69.5, velocite: 100, debut: 0, fin: 1 }] };
    const resSeule = await fiche.executer(contexte([seule]) as any);
    expect(resSeule.message).not.toContain("déplacée");
    const entier = { notes: [{ note: 69, velocite: 100, debut: 0, fin: 1 }] };
    const sansEcart = await fiche.executer(contexte([entier]) as any);
    expect(sansEcart.message).toContain("toutes les hauteurs sur un demi-ton");
  });

  it("refuse ce qui n'est pas une séquence, sans faire semblant", async () => {
    const res = await fiche.executer(contexte([{ pasDesNotes: true }]) as any);
    expect(res.valeurs[0]).toBe(null);
  });
});

describe("le fichier MIDI d'une séquence à plusieurs voix", () => {
  // POURQUOI CE CAS EXISTE. Les quatre voix d'un choral partaient sur une seule piste et un seul
  // canal : fondues dans un séquenceur, et l'alto et le ténor à l'unisson n'y faisaient plus qu'une
  // note, un canal ne tenant qu'une note par hauteur. Relevé par Fabien le 2026-11-23, sur la sortie
  // de « Harmoniser à quatre voix ».
  // DÉFAUT REPLANTÉ en rendant le chemin d'une seule piste à toute séquence : les trois premiers cas
  // tombent.
  const choral = {
    notes: [
      { note: 72, velocite: 90, debut: 0, fin: 1, voix: 0 }, { note: 71, velocite: 90, debut: 1, fin: 2, voix: 0 },
      { note: 60, velocite: 90, debut: 0, fin: 1, voix: 1 }, { note: 62, velocite: 90, debut: 1, fin: 2, voix: 1 },
      { note: 60, velocite: 90, debut: 0, fin: 1, voix: 2 }, { note: 55, velocite: 90, debut: 1, fin: 2, voix: 2 },
      { note: 48, velocite: 90, debut: 0, fin: 1, voix: 3 }, { note: 43, velocite: 90, debut: 1, fin: 2, voix: 3 },
    ],
    tempo: 60,
  };
  const contexte = (entrees: unknown[]) => ctxDEssai(entrees, {}, { ficheId: "rendu-sequence" });
  const lire = async (f: unknown) => parseMidi(new Uint8Array(await (f as File).arrayBuffer()));
  const notesDe = (piste: any[]) => piste.filter((e) => e.type === "noteOn" && e.velocity > 0);

  it("CHAQUE VOIX A SA PISTE ET SON CANAL", async () => {
    const res = await fiche.executer(contexte([choral]) as any);
    const pistes = (await lire(res.valeurs[1])).tracks.map(notesDe).filter((p) => p.length > 0);
    expect(pistes.map((p) => p.map((e: any) => e.noteNumber))).toEqual([[72, 71], [60, 62], [60, 55], [48, 43]]);
    expect(pistes.map((p) => new Set(p.map((e: any) => e.channel)).size)).toEqual([1, 1, 1, 1]);
    expect(new Set(pistes.map((p) => p[0].channel)).size).toBe(4);
  });

  it("L'UNISSON DE L'ALTO ET DU TÉNOR GARDE SES DEUX NOTES", async () => {
    const res = await fiche.executer(contexte([choral]) as any);
    const attaques = (await lire(res.valeurs[1])).tracks.flatMap(notesDe);
    expect(attaques.filter((e: any) => e.noteNumber === 60 && e.deltaTime === 0)).toHaveLength(2);
    expect(attaques).toHaveLength(8);
  });

  it("LE MESSAGE DIT LE NOMBRE DE PISTES", async () => {
    const res = await fiche.executer(contexte([choral]) as any);
    expect(res.message).toContain("4 pistes MIDI");
  });

  it("LES FRAPPES DE BATTERIE PARTENT SUR LE DIXIÈME CANAL, dans une piste à elles", async () => {
    // Relevé le 2026-11-23 et réparé sur l'ordre de Fabien : l'écriture commune posait toute note sur
    // le canal du fichier, et une frappe partait sur celui de sa voix, jouée comme une hauteur.
    // DÉFAUT REPLANTÉ en écrivant les frappes sans leur canal : ce cas et les deux suivants tombent.
    const coups = [
      { note: 36, velocite: 100, debut: 0, fin: 0.1, canal: 9 },
      { note: 38, velocite: 100, debut: 1, fin: 1.1, canal: 9 },
    ];
    const melodie = [{ note: 67, velocite: 90, debut: 0, fin: 1 }, { note: 69, velocite: 90, debut: 1, fin: 2 }];
    const res = await fiche.executer(contexte([{ notes: [...melodie, ...coups], tempo: 60 }]) as any);
    const pistes = (await lire(res.valeurs[1])).tracks.map(notesDe).filter((p) => p.length > 0);
    expect(pistes.map((p) => p.map((e: any) => `${e.channel}:${e.noteNumber}`))).toEqual([["0:67", "0:69"], ["9:36", "9:38"]]);
    expect(res.message).toContain("2 pistes MIDI");
    expect(res.message).toContain("2 à la batterie");
  });

  it("une séquence de batterie seule s'écrit tout entière sur le dixième canal", async () => {
    const res = await fiche.executer(contexte([{ notes: [
      { note: 36, velocite: 100, debut: 0, fin: 0.1, canal: 9 }, { note: 42, velocite: 80, debut: 0.5, fin: 0.6, canal: 9 },
    ], tempo: 60 }]) as any);
    const attaques = (await lire(res.valeurs[1])).tracks.flatMap(notesDe);
    expect(attaques.map((e: any) => e.channel)).toEqual([9, 9]);
    expect(res.message).not.toContain("pistes");
  });

  it("les quatre voix et la batterie : une piste chacune, la batterie seule sur le dixième canal", async () => {
    const coup = { note: 36, velocite: 100, debut: 0, fin: 0.1, canal: 9, voix: 3 };
    const res = await fiche.executer(contexte([{ ...choral, notes: [...choral.notes, coup] }]) as any);
    const pistes = (await lire(res.valeurs[1])).tracks.map(notesDe).filter((p) => p.length > 0);
    expect(pistes.map((p) => p[0].channel)).toEqual([0, 1, 2, 3, 9]);
    expect(pistes[4].map((e: any) => e.noteNumber)).toEqual([36]);
    expect(res.message).toContain("5 pistes MIDI");
  });

  it("UNE SÉQUENCE D'UNE SEULE VOIX GARDE LE FICHIER D'AVANT, À L'OCTET", async () => {
    const seule = { notes: choral.notes.filter((n) => n.voix === 0).map(({ voix: _, ...n }) => n), tempo: 60 };
    const res = await fiche.executer(contexte([seule]) as any);
    const avant = notesVersFichierMidi(seule.notes, 60);
    expect(new Uint8Array(await (res.valeurs[1] as File).arrayBuffer())).toEqual(new Uint8Array(await avant.arrayBuffer()));
    expect(res.message).not.toContain("pistes");
  });
});

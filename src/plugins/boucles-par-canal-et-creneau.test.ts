// plugins/boucles-par-canal-et-creneau.test.ts — La boucle par canal MIDI et les trois fins par créneau, menées par le vrai moteur.
//
// DEMANDÉ PAR FABIEN LE 2026-12-19 : les trois types ont les mêmes boucles, avec « une attention soutenue
// aux boucles imbriquées de différents types ». Les modules de calcul ont leurs cas (`audio/`) ; ce fichier
// tient que le pilote mène ces boucles comme il faut, seules, emboîtées, à la suite et dans un méta.
//
// LE MOTEUR ET LE CATALOGUE SONT CEUX DE L'APPLICATION. Ce qui est jugé est la valeur que la dernière passe
// laisse sur un nœud, relue par les lecteurs d'Attic.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registre } from "../audio/adaptateur";
import { lireMidi } from "../audio/midi";
import type { Sequence } from "../audio/sequence";
import type { AreteG, MetaComposant, NoeudG } from "../core/meta";
import { valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { francais, virguleDecimale } from "../docs/detecteur-francais";
import { toutesLesFiches } from "./catalogue-pret";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
/** Des câbles « source > cible », chacun posé sur le premier port du type que les deux bouts partagent, ou du type donné après « : ». */
const relier = (noeuds: NoeudG[], cables: string[], metas: MetaComposant[] = []): AreteG[] => cables.map((c) => {
  const [chemin, voulu] = c.split(" : ");
  const [source, target] = chemin.split(" > ");
  const ports = (id: string, sens: "entrees" | "sorties") =>
    ([...toutesLesFiches, ...metas].find((f) => f.id === noeuds.find((x) => x.id === id)!.data.ficheId)![sens] as { type: string }[]).map((p) => p.type);
  const [s, e] = [ports(source, "sorties"), ports(target, "entrees")];
  const type = voulu ?? s.find((t) => e.includes(t));
  expect([s, e].every((p) => p.includes(type!)), `aucun type commun : ${c}`).toBe(true);
  return { id: c, source, target, sourceHandle: `out:${s.indexOf(type!)}`, targetHandle: `in:${e.indexOf(type!)}` };
});

/** Mène le graphe entier ; `semences` remplace la valeur d'un nœud source, que le banc ne sait pas charger. */
async function mener(noeuds: NoeudG[], cables: string[], metas: MetaComposant[] = []) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  const graphe = { noeuds, aretes: relier(noeuds, cables, metas), metas };
  const rendus = new Map<string, { valeurs?: unknown[]; message?: string }>();
  const statuts = new Map<string, string>();
  /** Les messages de chaque nœud, passe après passe. */
  const dits = new Map<string, string[]>();
  let passes = 0, refus: readonly unknown[] = [];
  const m = creerMoteur({
    questions: {
      graphe: () => graphe as never, priorite: () => null, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
      noeudsVisibles: () => noeuds as never, economieMemoire: () => true, demande: () => ({ t: (c: string) => c, repertoire: "" }) as never,
    },
    recepteur: (e) => {
      if (e.genre === "statut") statuts.set(e.id, e.statut);
      if (e.genre !== "bilan") return;
      passes++;
      refus = e.problemesDeBoucle;
      for (const [id, r] of e.rendus) {
        rendus.set(id, r as never);
        dits.set(id, [...(dits.get(id) ?? []), (r as { message?: string }).message ?? ""]);
      }
    },
    audio: async () => new OfflineAudioContext(1, 1, 44100) as never, canoniser: valeurCanoniqueChoix,
  });
  await m.envoyer({ genre: "lancer" } as never);
  return {
    passes: () => passes, refus: () => refus, valeur: (id: string) => rendus.get(id)?.valeurs?.[0], message: (id: string) => rendus.get(id)?.message ?? "",
    erreur: (id: string) => statuts.get(id) === "erreur", dits: (id: string) => dits.get(id) ?? [], relancer: () => m.envoyer({ genre: "lancer" } as never),
  };
}

const ms = (x: number) => Math.round(x * 1000) / 1000;
/** [hauteur, début, canal] de chaque note d'un fichier MIDI. */
const midiDe = async (v: unknown) => {
  expect(v).toBeInstanceOf(File);
  return (await lireMidi(v as File)).notes.map((x) => [x.note, ms(x.debut), x.canal]).sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
};
/** [hauteur, début, voix] de chaque note d'une séquence. */
const sequenceDe = (v: unknown) => (v as Sequence).notes.map((x) => [x.note, ms(x.debut), x.voix ?? 0]).sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
/** Les instants, au dixième de seconde, où un son reprend après un silence. */
const reprises = (v: unknown): number[] => {
  const son = v as AudioBuffer, x = son.getChannelData(0), pas = Math.round(son.sampleRate / 100);
  const instants: number[] = [];
  let muet = true;
  for (let i = 0; i < x.length; i += pas) {
    const joue = x.subarray(i, i + pas).some((y) => Math.abs(y) > 1e-3);
    if (joue && muet) instants.push(Math.round((i / son.sampleRate) * 10) / 10);
    muet = !joue;
  }
  return instants;
};

/** Une source MIDI : le lecteur, dont la valeur est donnée, une suite de noires à 120 par canal. */
function source(id: string, voix: Record<number, number[]>): NoeudG {
  const pistes = Object.entries(voix).map(([canal, notes]) => [
    ...notes.flatMap((noteNumber) => [
      { deltaTime: 0, type: "noteOn", channel: Number(canal), noteNumber, velocity: 100 },
      { deltaTime: 480, type: "noteOff", channel: Number(canal), noteNumber, velocity: 0 },
    ]),
    { deltaTime: 0, type: "endOfTrack" },
  ]);
  const f = new File([new Uint8Array(writeMidi({ header: { format: 1, numTracks: pistes.length, ticksPerBeat: 480 }, tracks: pistes } as never)) as BlobPart], "piece.mid");
  const lecteur = toutesLesFiches.find((x) => x.id === "lecteur-midi")!;
  vi.spyOn(lecteur, "executer").mockImplementation(async () => ({ valeurs: lecteur.sorties.map((s) => (s.type === "midi" ? f : null)) }));
  return n(id, "lecteur-midi");
}
/** Fait échouer le composant `ficheId` aux appels donnés, comptés à partir de 1. */
function echouerAuxAppels(ficheId: string, appels: number[]) {
  const fiche = toutesLesFiches.find((x) => x.id === ficheId)!;
  const vrai = fiche.executer;
  let k = 0;
  vi.spyOn(fiche, "executer").mockImplementation(async (ctx) => (appels.includes(++k) ? { valeurs: [null], erreur: true, message: "panne" } : vrai(ctx)));
}
afterEach(() => { vi.restoreAllMocks(); });

const creneaux = (id: string, combien: number, departs: string, r: Record<string, unknown> = {}) =>
  n(id, "boucle-creneau-debut", { Créneaux: combien, Départs: departs, Durées: "1", ...r });
const jouer = (id: string) => n(id, "rendu-sequence");
const finMidi = (id: string, r = {}) => n(id, "boucle-creneau-midi-fin", r);
const finSon = (id: string, r = {}) => n(id, "boucle-creneau-audio-fin", r);
const finSequence = (id: string, r = {}) => n(id, "boucle-creneau-fin", r);
const monter = (id: string, demiTons: number) => n(id, "transposeur-quantiseur-midi", { Transposition: demiTons });

describe("la boucle par canal MIDI", () => {
  const TROIS = { 0: [60, 62], 3: [48], 9: [36, 38] };

  it("UNE PASSE PAR CANAL, chacune transposée, et la réunion rend les canaux de départ", async () => {
    const r = await mener([source("s", TROIS), n("d", "boucle-canal-midi-debut"), monter("t", 1), n("f", "boucle-canal-midi-fin")], ["s > d", "d > t", "t > f"]);
    expect(r.passes()).toBe(3);
    expect(r.message("d")).toBe("canal 10 (3/3) · 2 notes");
    expect(r.message("f")).toMatch(/^3 canaux réunis · 5 notes · 1\.00 s/);
    expect((await midiDe(r.valeur("f"))).map((x) => [x[1], x[2]])).toEqual([[0, 0], [0, 3], [0, 9], [0.5, 0], [0.5, 9]]);
  });

  it("UNE CHAÎNE QUI RÉÉCRIT TOUT SUR LE CANAL 1 ne mélange pas les instruments, et relancer rend la même chose", async () => {
    const r = await mener([source("s", { 0: [60], 3: [48], 5: [72] }), n("d", "boucle-canal-midi-debut"), n("q", "midi-vers-sequence"), jouer("j"), n("f", "boucle-canal-midi-fin")],
      ["s > d", "d > q", "q > j", "j > f"]);
    const attendu = [[60, 0, 0], [48, 0, 3], [72, 0, 5]];
    expect(await midiDe(r.valeur("f"))).toEqual(attendu);
    await r.relancer();
    expect(await midiDe(r.valeur("f"))).toEqual(attendu);
    expect(r.message("f")).toMatch(/^3 canaux réunis/);
  });

  it("LA DERNIÈRE PASSE EN ÉCHEC NE PERD PAS LES AUTRES : elles sont réunies, et le canal manquant est nommé", async () => {
    const noeuds = [source("s", TROIS), n("d", "boucle-canal-midi-debut"), monter("t", 1), n("f", "boucle-canal-midi-fin")];
    echouerAuxAppels("transposeur-quantiseur-midi", [3]);
    const r = await mener(noeuds, ["s > d", "d > t", "t > f"]);
    expect(r.erreur("f")).toBe(false);
    expect(r.message("f")).toContain("2/3 canaux réunis");
    expect(r.message("f")).toContain("sans résultat : canal 10");
    expect((await midiDe(r.valeur("f"))).map((x) => x[2])).toEqual([0, 3, 0]);
  });

  it("TOUTES LES PASSES EN ÉCHEC, la fin le dit et ne rend rien", async () => {
    const noeuds = [source("s", TROIS), n("d", "boucle-canal-midi-debut"), monter("t", 1), n("f", "boucle-canal-midi-fin")];
    echouerAuxAppels("transposeur-quantiseur-midi", [1, 2, 3]);
    const r = await mener(noeuds, ["s > d", "d > t", "t > f"]);
    expect([r.erreur("f"), r.valeur("f"), r.message("f")]).toEqual([true, null, "Toutes les passes sont revenues vides."]);
  });
});

describe("les fins par créneau", () => {
  it("UNE CHAÎNE QUI CONSULTE SA PLACE : le MIDI et le son se posent au créneau, et non deux fois plus loin", async () => {
    const r = await mener([creneaux("d", 3, "0:4"), jouer("j"), finMidi("m"), finSon("a")], ["d > j", "j > m : midi", "j > a : audio"]);
    expect(r.passes()).toBe(3);
    expect((await midiDe(r.valeur("m"))).map((x) => x[1])).toEqual([0, 2, 4]);
    expect(reprises(r.valeur("a"))).toEqual([0, 2, 4]);
    for (const fin of ["m", "a"]) expect(r.message(fin)).toMatch(/^3 créneaux remplis .*comptés depuis le début de la pièce/);
  });

  it("UN CONTENU QUI NE LA CONSULTE PAS est posé à son créneau, plié ou non", async () => {
    const noeuds = [creneaux("d", 3, "0:4", { Durées: "2" }), source("s", { 0: [60, 62] }), finMidi("p"), finMidi("l", { Plier: "non" })];
    // Une seule fin pour un contenu sans lien avec le début : deux fins sur la même source en sont deux branches.
    const r = await mener(noeuds, ["s > p", "s > l"]);
    expect((await midiDe(r.valeur("p"))).map((x) => [x[0], x[1]])).toEqual([[60, 0], [62, 1], [60, 2], [62, 3], [60, 4], [62, 5]]);
    expect((await midiDe(r.valeur("l"))).map((x) => [x[0], x[1]])).toEqual([[60, 0], [62, 0.5], [60, 2], [62, 2.5], [60, 4], [62, 4.5]]);
    expect(r.message("p")).toContain("3 pliés");
  });

  it("TROIS FINS DE TROIS TYPES SUR UN MÊME DÉBUT : chacune réunit les siennes, sans prendre celles des autres", async () => {
    const r = await mener([creneaux("d", 3, "0:4"), jouer("j"), finSequence("q", { Plier: "non" }), finMidi("m"), finSon("a")],
      ["d > j", "d > q", "j > m : midi", "j > a : audio"]);
    expect((r.valeur("q") as Sequence).notes).toHaveLength(3);
    expect(await midiDe(r.valeur("m"))).toHaveLength(3);
    expect(reprises(r.valeur("a"))).toEqual([0, 2, 4]);
  });

  it("LES TROIS TYPES POSENT LA MÊME CHAÎNE AUX MÊMES INSTANTS, la séquence sous « Automatique »", async () => {
    const r = await mener([creneaux("d", 3, "0:4"), jouer("j"), finSequence("q", { Plier: "non", "Contenu compté depuis": "automatique" }), finSequence("v", { Plier: "non" }), finMidi("m"), finSon("a")],
      ["d > j", "d > q", "d > v", "j > m : midi", "j > a : audio"]);
    expect(sequenceDe(r.valeur("q")).map((x) => x[1])).toEqual([0, 2, 4]);
    expect((await midiDe(r.valeur("m"))).map((x) => x[1])).toEqual([0, 2, 4]);
    expect(reprises(r.valeur("a"))).toEqual([0, 2, 4]);
    expect(r.message("q")).toMatch(/comptés depuis le début de la pièce$/);
    // SANS LE RÉGLAGE, la fin de séquence garde son ancien compte : un graphe enregistré ne change pas.
    expect(sequenceDe(r.valeur("v")).map((x) => x[1])).toEqual([0, 4, 8]);
  });

  it("LA DERNIÈRE PASSE EN ÉCHEC laisse son créneau vide, et les autres se réunissent, pour les deux types", async () => {
    echouerAuxAppels("rendu-sequence", [3]);
    const r = await mener([creneaux("d", 3, "0:4"), jouer("j"), finMidi("m"), finSon("a")], ["d > j", "j > m : midi", "j > a : audio"]);
    expect((await midiDe(r.valeur("m"))).map((x) => x[1])).toEqual([0, 2]);
    expect(reprises(r.valeur("a"))).toEqual([0, 2]);
    for (const fin of ["m", "a"]) {
      expect(r.erreur(fin)).toBe(false);
      expect(r.message(fin)).toContain("2/3 créneaux remplis");
      expect(r.message(fin)).toContain("sans résultat : créneau 3");
    }
  });

  it("« CONTENU COMPTÉ DEPUIS » IMPOSE LE ZÉRO, « Plier » étire, et « Canaux » garde ceux de la chaîne", async () => {
    const noeuds = [creneaux("d", 3, "0:4", { Durées: "2" }), jouer("j"), finMidi("m", { Plier: "non", "Contenu compté depuis": "creneau" }), finSon("a", { "Contenu compté depuis": "creneau" })];
    const r = await mener(noeuds, ["d > j", "j > m : midi", "j > a : audio"]);
    // Le départ du créneau compte alors deux fois, dans la note que la chaîne joue et dans la pose.
    expect((await midiDe(r.valeur("m"))).map((x) => x[1])).toEqual([0, 4, 8]);
    expect(reprises(r.valeur("a"))).toEqual([0, 4, 8]);
    expect(r.message("a")).not.toContain("comptés");

    // Une seconde de son dans des créneaux de trois : pliée, elle les remplit ; laissée, elle s'arrête.
    const fini = (v: unknown) => Math.round((v as AudioBuffer).duration * 10) / 10;
    const s = await mener([creneaux("d", 2, "0 3", { Durées: "3" }), source("s", { 0: [60, 62] }), n("y", "poly-synth"), finSon("p", { Plier: "oui" }), finSon("l")], ["s > y", "y > p", "y > l"]);
    expect(fini(s.valeur("p"))).toBe(6);
    expect(s.message("p")).toContain("2 pliés");
    expect(s.message("l")).not.toContain("plié");
    expect(fini(s.valeur("l"))).not.toBe(6);

    const c = await mener([source("s", { 0: [60], 3: [48] }), n("d", "boucle-canal-midi-debut"), n("q", "midi-vers-sequence"), jouer("j"), n("f", "boucle-canal-midi-fin", { Canaux: "gardes" })],
      ["s > d", "d > q", "q > j", "j > f"]);
    expect((await midiDe(c.valeur("f"))).map((x) => x[2])).toEqual([0, 0]);
    expect(c.message("f")).toContain("des passes partagent un canal");
  });

  it("SANS DÉBUT, chaque fin laisse passer ce qu'elle reçoit, et le dit", async () => {
    const r = await mener([source("s", { 0: [60] }), finMidi("m"), n("c", "boucle-canal-midi-fin")], ["s > m", "s > c"]);
    expect(await midiDe(r.valeur("m"))).toEqual([[60, 0, 0]]);
    expect([r.message("m"), r.message("c")]).toEqual(Array(2).fill("aucune boucle ouverte, laissé tel quel"));
  });
});

describe("emboîtées, types mêlés", () => {
  it("DES CANAUX DANS DES CRÉNEAUX : chaque créneau porte tous les canaux, réunis avant d'être posés", async () => {
    const r = await mener([creneaux("d", 2, "0 3", { Durées: "1" }), source("s", { 0: [60], 4: [67] }), n("dc", "boucle-canal-midi-debut"), monter("t", 12), n("fc", "boucle-canal-midi-fin"), finMidi("m", { Plier: "non" })],
      ["s > dc", "dc > t", "t > fc", "fc > m"]);
    expect(await midiDe(r.valeur("m"))).toEqual([[72, 0, 0], [79, 0, 4], [72, 3, 0], [79, 3, 4]]);
    expect(r.passes()).toBe(4);
  });

  it("DES CRÉNEAUX DANS DES CANAUX : chaque canal est rejoué à chaque créneau, et revient sur le sien", async () => {
    const r = await mener([source("s", { 0: [60], 4: [67] }), n("dc", "boucle-canal-midi-debut"), creneaux("d", 3, "0:4"), monter("t", 12), finMidi("m", { Plier: "non" }), n("fc", "boucle-canal-midi-fin")],
      ["s > dc", "dc > t", "t > m", "m > fc"]);
    expect(await midiDe(r.valeur("fc"))).toEqual([[72, 0, 0], [79, 0, 4], [72, 2, 0], [79, 2, 4], [72, 4, 0], [79, 4, 4]]);
    expect(r.passes()).toBe(6);
  });

  it("DES CRÉNEAUX DE SON AUTOUR DE CRÉNEAUX DE MIDI : le motif du dedans est rendu en son, puis posé", async () => {
    const r = await mener([creneaux("de", 2, "0 4"), creneaux("di", 2, "0 1", { Durées: "0.5" }), jouer("j"), finMidi("fi"), n("y", "midi-vers-sequence"), jouer("k"), finSon("fe")],
      ["di > j", "j > fi : midi", "fi > y", "y > k", "k > fe : audio"]);
    expect(reprises(r.valeur("fe"))).toEqual([0, 1, 4, 5]);
    expect(r.passes()).toBe(4);
  });

  it("DES CRÉNEAUX DE MIDI AUTOUR DE CRÉNEAUX DE SÉQUENCE, dans les deux ordres de pose", async () => {
    const dedans = creneaux("di", 2, "0"), dehors = creneaux("de", 3, "0 4 8");
    const reste = [finSequence("fi", { Plier: "non", "Une voix par créneau": "oui" }), jouer("j"), finMidi("fe", { Plier: "non" })];
    for (const noeuds of [[dehors, dedans, ...reste], [dedans, dehors, ...reste]]) {
      const r = await mener(noeuds, ["di > fi", "fi > j", "j > fe : midi"]);
      expect((await midiDe(r.valeur("fe"))).map((x) => x[1])).toEqual([0, 0, 4, 4, 8, 8]);
      expect(r.passes()).toBe(6);
    }
  });

  it("DES CRÉNEAUX DE SÉQUENCE À LEUR PLACE DANS DES CRÉNEAUX DE MIDI : le motif du dedans garde ses instants", async () => {
    const r = await mener([creneaux("de", 2, "0 4"), creneaux("di", 2, "0 1", { Durées: "0.5" }), finSequence("fi", { "Contenu compté depuis": "automatique" }), jouer("j"), finMidi("fe", { Plier: "non" })],
      ["di > fi", "fi > j", "j > fe : midi"]);
    expect((await midiDe(r.valeur("fe"))).map((x) => x[1])).toEqual([0, 1, 4, 5]);
    expect(r.passes()).toBe(4);
  });

  it("DEUX BOUCLES DE MÊME SORTE ET DE MÊME TYPE L'UNE DANS L'AUTRE : chaque fin referme la sienne", async () => {
    // Trois créneaux de deux, sur des séquences : jusqu'au 2026-12-19, les deux fins relevaient de la même boucle, et il en sortait cinq notes.
    const reste = [finSequence("fi", { Plier: "non" }), finSequence("fe", { Plier: "non" })];
    const dedans = creneaux("di", 2, "0"), dehors = creneaux("de", 3, "0 4 8");
    for (const noeuds of [[dehors, dedans, ...reste], [dedans, dehors, ...reste]]) {
      const r = await mener(noeuds, ["di > fi", "fi > fe"]);
      expect(sequenceDe(r.valeur("fe")).map((x) => x[1])).toEqual([0, 0, 4, 4, 8, 8]);
    }
  });

  it("UNE BOUCLE PAR CRÉNEAU SUIVIE D'UNE BOUCLE PAR VOIX : toutes les voix sont traitées", async () => {
    // Jusqu'au 2026-12-19, la seconde passait pour contenir la première, et ne rendait qu'une voix sur trois.
    const r = await mener([n("dv", "boucle-voix-debut"), creneaux("d", 3, "0"), finSequence("f", { Plier: "non", "Une voix par créneau": "oui" }),
      n("t", "transposition-sequence", { Transposition: 1 }), n("fv", "boucle-voix-fin")], ["d > f", "f > dv", "dv > t", "t > fv"]);
    expect(sequenceDe(r.valeur("fv"))).toEqual([[61, 0, 0], [61, 0, 1], [61, 0, 2]]);
  });

  it("DES VOIX DANS DES CANAUX : une séquence par voix au dedans, un canal par passe au dehors", async () => {
    const r = await mener([source("s", { 1: [60, 62], 2: [48, 50] }), n("dc", "boucle-canal-midi-debut"), n("q", "midi-vers-sequence"), n("dv", "boucle-voix-debut"),
      n("t", "transposition-sequence", { Transposition: 12 }), n("fv", "boucle-voix-fin"), jouer("j"), n("fc", "boucle-canal-midi-fin")],
    ["s > dc", "dc > q", "q > dv", "dv > t", "t > fv", "fv > j", "j > fc"]);
    expect(await midiDe(r.valeur("fc"))).toEqual([[72, 0, 1], [60, 0, 2], [74, 0.5, 1], [62, 0.5, 2]]);
  });

  it("UNE BOUCLE DE GRAPHE MIDI DANS DES CANAUX se déplie, et chaque canal fait ses tours", async () => {
    const r = await mener([source("s", { 0: [60], 5: [48] }), n("dc", "boucle-canal-midi-debut"), n("dg", "boucle-graphe-midi-debut", { Tours: 3 }), monter("t", 2),
      n("fg", "boucle-graphe-midi-fin-a"), n("fc", "boucle-canal-midi-fin")], ["s > dc", "dc > dg", "dg > t", "t > fg", "fg > fc"]);
    expect(await midiDe(r.valeur("fc"))).toEqual([[62, 0, 0], [50, 0, 5], [64, 0.5, 0], [52, 0.5, 5], [66, 1, 0], [54, 1, 5]]);
    expect(r.passes()).toBe(2);
  });

  it("L'INVERSE EST REFUSÉ, et le début de la boucle de graphe dit pourquoi", async () => {
    const r = await mener([source("s", { 0: [60], 5: [48] }), n("dg", "boucle-graphe-midi-debut", { Tours: 2 }), n("dc", "boucle-canal-midi-debut"), monter("t", 2),
      n("fc", "boucle-canal-midi-fin"), n("fg", "boucle-graphe-midi-fin-a")], ["s > dg", "dg > dc", "dc > t", "t > fc", "fc > fg"]);
    expect(r.refus()).toEqual([["dg", "boucle.probleme.boucle-par-passe-dedans"]]);
  });

  it("UNE BOUCLE PAR CRÉNEAU SUIVIE D'UNE BOUCLE PAR CANAL : la seconde parcourt la réunion de la première", async () => {
    const r = await mener([creneaux("d", 3, "0:4"), jouer("j"), finMidi("m", { "Une piste par créneau": "oui" }), n("dc", "boucle-canal-midi-debut"), monter("t", 12), n("fc", "boucle-canal-midi-fin")],
      ["d > j", "j > m : midi", "m > dc", "dc > t", "t > fc"]);
    expect((await midiDe(r.valeur("fc"))).map((x) => [x[1], x[2]])).toEqual([[0, 0], [2, 1], [4, 2]]);
    expect(r.message("fc")).toMatch(/^3 canaux réunis/);
  });

  it("DANS UN MÉTA, la boucle se mène comme dehors", async () => {
    const interieur = [n("dc", "boucle-canal-midi-debut"), monter("t", 12), n("fc", "boucle-canal-midi-fin")];
    const meta = {
      id: "meta-canaux", nom: "Canaux", entrees: [{ nom: "MIDI", type: "midi" }], sorties: [{ nom: "MIDI", type: "midi" }],
      mapEntrees: [{ noeudInterne: "dc", portIndex: 0 }], mapSorties: [{ noeudInterne: "fc", portIndex: 0 }],
      sousNoeuds: interieur, sousAretes: relier(interieur, ["dc > t", "t > fc"]),
    } satisfies MetaComposant;
    const r = await mener([source("s", { 0: [60], 4: [67] }), n("boite", "meta-canaux"), monter("u", 1)], ["s > boite", "boite > u"], [meta]);
    expect((await midiDe(r.valeur("u"))).map((x) => [x[0], x[2]])).toEqual([[73, 0], [80, 4]]);
  });

  it("LA RÉUNION N'EST FAITE QU'UNE FOIS, à la toute dernière passe, même quand une boucle du dedans n'a pas fini", async () => {
    const r = await mener([creneaux("d", 2, "0 3"), source("s", { 0: [60], 4: [67], 7: [72] }), n("dc", "boucle-canal-midi-debut"), n("fc", "boucle-canal-midi-fin"), finMidi("m")],
      ["s > dc", "dc > fc", "fc > m"]);
    expect(r.passes()).toBe(6);
    expect(await midiDe(r.valeur("m"))).toHaveLength(6);
    expect(r.dits("m").map((x) => x.split(" · ")[0])).toEqual([...Array(3).fill("passe 1/2"), ...Array(2).fill("passe 2/2"), "2 créneaux remplis"]);
  });
});

describe("dans l'interface anglaise", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("AUCUN MESSAGE NE RESTE EN FRANÇAIS, à chaque passe, réunie, manquante ou hors d'une boucle", async () => {
    vi.stubGlobal("localStorage", { getItem: (c: string) => (c === "attic-lang" ? "en" : null), setItem: () => {} });
    const NEUVES = /^boucle-(canal|creneau-(midi|audio))/;
    const anglais = async (noeuds: NoeudG[], cables: string[]) => {
      const r = await mener(noeuds, cables);
      const dits = noeuds.filter((x) => NEUVES.test(x.data.ficheId)).flatMap((x) => r.dits(x.id));
      expect(dits.filter((x) => !x || francais(x) || virguleDecimale(x))).toEqual([]);
      return (id: string) => r.message(id);
    };
    const canal = await anglais([source("s", { 0: [60], 3: [48] }), n("d", "boucle-canal-midi-debut"), n("q", "midi-vers-sequence"), jouer("j"), n("f", "boucle-canal-midi-fin", { Canaux: "gardes" })],
      ["s > d", "d > q", "q > j", "j > f"]);
    expect([canal("d"), canal("f")]).toEqual(["channel 4 (2/2) · 1 note", expect.stringMatching(/^2 channels reunited · 2 notes · .* · passes share a channel$/)]);

    echouerAuxAppels("rendu-sequence", [2]);
    const creneau = await anglais([creneaux("d", 3, "0:4", { Durées: "0.5" }), jouer("j"), finMidi("m"), finSon("a", { Plier: "oui" })], ["d > j", "j > m : midi", "j > a : audio"]);
    expect(creneau("m")).toMatch(/^2\/3 slots filled · 2 notes · .* · counted from the start of the piece · no result: slot 2$/);
    expect(creneau("a")).toMatch(/^2\/3 slots filled · .* s · peak .* · no result: slot 2$/);
    vi.restoreAllMocks();

    const recouvrent = await anglais([creneaux("d", 2, "0 0.2"), source("s", { 0: [60, 62] }), finMidi("m", { Plier: "non" }), finMidi("p")], ["s > m", "s > p"]);
    expect(recouvrent("m")).toContain("overlapping slots share a channel");
    const seules = await anglais([source("s", { 0: [60] }), n("f", "boucle-canal-midi-fin"), finMidi("m")], ["s > f", "s > m"]);
    expect([seules("f"), seules("m")]).toEqual(["no loop open, passed through", "no loop open, passed through"]);
    echouerAuxAppels("transposeur-quantiseur-midi", [1]);
    const vide = await anglais([source("s", { 0: [60] }), n("d", "boucle-canal-midi-debut"), monter("t", 1), n("f", "boucle-canal-midi-fin")], ["s > d", "d > t", "t > f"]);
    expect(vide("f")).toBe("Every pass came back empty.");
  });
});

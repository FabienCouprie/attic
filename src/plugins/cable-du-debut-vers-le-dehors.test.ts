// plugins/cable-du-debut-vers-le-dehors.test.ts — Ce que reçoit un composant câblé sur un début de boucle
// sans mener à sa fin, pour les quatre débuts et dans des boucles emboîtées, par le vrai moteur.
//
// DÉCIDÉ PAR FABIEN LE 2026-12-19 : il reçoit ce dont part LE DERNIER TOUR. Un do (60) monté d'un demi-ton
// par tour donne 62 au bout de trois tours, là où un câble tiré de l'intérieur donne 63. Le dépliage
// retirait ce câble avec le début : le composant du dehors se disait « non connecté » sur une entrée
// obligatoire pourtant câblée, et sur une entrée facultative il se disait terminé, la valeur en moins.
//
// LES STATUTS DE LA PRÉPARATION SE LISENT AUSSI. Ils passent par l'événement `passeCommencee`, et non par
// `statut` : ne lire que ce dernier fait prendre pour un silence une erreur que l'application montre.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registre } from "../audio/adaptateur";
import { lireMidi } from "../audio/midi";
import type { Sequence } from "../audio/sequence";
import type { AreteG, NoeudG } from "../core/meta";
import type { StatutAPoser } from "../core/preparation-passe";
import { traduireDans, valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { toutesLesFiches } from "./catalogue-pret";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
const ficheDe = (id: string) => toutesLesFiches.find((f) => f.id === id)!;
/** Des câbles « source > cible », sur le premier port du type commun, ou sur l'entrée donnée après « @ ». */
const relier = (noeuds: NoeudG[], cables: string[]): AreteG[] => cables.map((c) => {
  const [chemin, rang] = c.split(" @");
  const [source, target] = chemin.split(" > ");
  const types = (id: string, sens: "entrees" | "sorties") => ficheDe(noeuds.find((x) => x.id === id)!.data.ficheId as string)[sens].map((p) => p.type as string);
  const [s, e] = [types(source, "sorties"), types(target, "entrees")];
  const type = s.find((t) => e.includes(t))!;
  expect(type, `aucun type commun : ${c}`).toBeDefined();
  return { id: c, source, target, sourceHandle: `out:${s.indexOf(type)}`, targetHandle: `in:${rang ?? e.indexOf(type)}` };
});

/** Mène le graphe, entier ou vers `cible`, et rend ce que chaque nœud visible montre à la fin. */
async function mener(noeuds: NoeudG[], cables: string[], cible: string | null = null) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  const graphe = { noeuds, aretes: relier(noeuds, cables), metas: [] };
  const rendus = new Map<string, { valeurs?: unknown[]; message?: string }>();
  const statuts = new Map<string, StatutAPoser>();
  let refus: readonly unknown[] = [];
  const m = creerMoteur({
    questions: {
      graphe: () => graphe as never, priorite: () => cible, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
      noeudsVisibles: () => noeuds as never, economieMemoire: () => true,
      demande: () => ({ t: (c: string) => traduireDans("fr", c as never), repertoire: "" }) as never,
    },
    recepteur: (e) => {
      if (e.genre === "passeCommencee") for (const s of e.statuts) statuts.set(s.id, s);
      if (e.genre === "statut") statuts.set(e.id, e);
      if (e.genre !== "bilan") return;
      refus = e.problemesDeBoucle;
      for (const [id, r] of e.rendus) rendus.set(id, r as never);
    },
    audio: async () => new OfflineAudioContext(1, 1, 44100) as never, canoniser: valeurCanoniqueChoix,
  });
  const lancer = () => m.envoyer({ genre: "lancer" });
  await lancer();
  expect(refus, "aucun problème de boucle").toEqual([]);
  expect([...statuts.values()].filter((s) => s.statut === "erreur").map((s) => `${s.id} : ${s.progression}`), "aucun nœud en erreur").toEqual([]);
  return {
    valeur: (id: string) => rendus.get(id)?.valeurs?.[0], message: (id: string) => rendus.get(id)?.message ?? "",
    statut: (id: string) => statuts.get(id)?.statut, dit: (id: string) => statuts.get(id)?.progression ?? "", relancer: lancer,
  };
}

/** Donne sa valeur à un composant, que le banc ne sait pas toujours charger, et rend l'espion qui compte ses appels. */
const imposer = (ficheId: string, type: string, valeur: () => unknown) => {
  const f = ficheDe(ficheId);
  return vi.spyOn(f, "executer").mockImplementation(async () => ({ valeurs: f.sorties.map((s) => (s.type === type ? valeur() : null)) }) as never);
};
afterEach(() => { vi.restoreAllMocks(); });

const D = "boucle-graphe-midi-debut", F = "boucle-graphe-midi-fin-b";
const monter = (id: string, demiTons: number) => n(id, "transposeur-quantiseur-midi", { Transposition: demiTons });
/** Un fichier MIDI d'une noire, un do. */
const leDo = () => {
  const piste = [
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 60, velocity: 100 }, { deltaTime: 480, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  const octets = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
  return new File([octets as BlobPart], "do.mid");
};
/** La source MIDI des graphes, qui rend ce do. */
const unDo = () => { imposer("lecteur-midi", "midi", leDo); return n("s", "lecteur-midi"); };
/** Les hauteurs d'un fichier MIDI ou d'une séquence, de la plus basse à la plus haute. */
const hauteurs = async (v: unknown) => (v instanceof File ? (await lireMidi(v)).notes : (v as Sequence).notes).map((x) => x.note).sort((a, b) => a - b);

describe("une boucle seule, trois tours d'un demi-ton", () => {
  const BOUCLE = ["s > d", "d > t", "t > f"];
  const boucle = () => [unDo(), n("d", D, { Tours: 3 }), monter("t", 1), n("f", F)];

  it("LE DEHORS REÇOIT CE DONT PART LE DERNIER TOUR, 62, et le début le dit", async () => {
    const r = await mener([...boucle(), monter("x", 0), monter("y", 0)], [...BOUCLE, "d > x", "t > y"]);
    expect(await hauteurs(r.valeur("x")), "tiré du début").toEqual([62]);
    expect(await hauteurs(r.valeur("y")), "tiré de l'intérieur").toEqual([63]);
    expect(await hauteurs(r.valeur("f"))).toEqual([63]);
    expect(r.dit("d")).toBe("Dépliée en 3 tours · 2 sortie(s) prise(s) au dernier tour seulement");
  });

  it("UNE ENTRÉE FACULTATIVE LE REÇOIT AUSSI : le mélangeur réunit les deux pistes", async () => {
    const r = await mener([...boucle(), n("x", "melangeur-midi")], [...BOUCLE, "d > x @0", "f > x @1"]);
    expect(await hauteurs(r.valeur("x"))).toEqual([62, 63]);
    expect(r.message("x")).toContain("2 pistes");
  });

  it("LANCÉ SEUL, il fait jouer les tours dont il a besoin", async () => {
    const r = await mener([...boucle(), monter("x", 12)], [...BOUCLE, "d > x"], "x");
    expect(await hauteurs(r.valeur("x"))).toEqual([74]);
    expect(r.statut("f"), "la fin n'est pas dans ce qu'il demande").toBeUndefined();
  });

  it("ET RELANCÉ SANS RIEN CHANGER, il garde la même valeur", async () => {
    const r = await mener([...boucle(), monter("x", 0)], [...BOUCLE, "d > x"]);
    await r.relancer();
    expect(await hauteurs(r.valeur("x"))).toEqual([62]);
  });
});

describe("les autres débuts", () => {
  it("DE SÉQUENCES : le dehors reçoit 62, et garde son rang devant la fin dans un mélangeur", async () => {
    imposer("rebond-sonore", "sequence", () => ({ notes: [{ note: 60, velocite: 90, debut: 0, fin: 1 }], tempo: 60, duree: 1 }));
    const r = await mener(
      [n("s", "rebond-sonore"), n("d", "boucle-graphe-sequence-debut", { Tours: 3 }), n("t", "transposition-sequence", { Transposition: 1 }),
        n("f", "boucle-graphe-sequence-fin-b"), n("x", "sequence-melangeur")],
      ["s > d", "d > t", "t > f", "d > x", "f > x"]);
    expect((r.valeur("x") as Sequence).notes.map((y) => [y.voix, y.note])).toEqual([[0, 62], [1, 63]]);
  });

  it("DE SON : le dehors reçoit le niveau du début du dernier tour", async () => {
    imposer("oscillateur", "audio", () => {
      const son = new AudioBuffer({ length: 4410, numberOfChannels: 1, sampleRate: 44100 });
      son.getChannelData(0).fill(0.8);
      return son;
    });
    const r = await mener(
      [n("s", "oscillateur"), n("d", "boucle-graphe-debut", { Tours: 3 }), n("t", "amplificateur", { Gain: -20 }), n("f", "boucle-graphe-fin-b"), n("x", "amplificateur", { Gain: 0 })],
      ["s > d", "d > t", "t > f", "d > x"]);
    const niveau = (id: string) => (r.valeur(id) as AudioBuffer).getChannelData(0)[2000];
    // Vingt décibels de moins par tour : 0,8 entre ; le troisième tour part de 0,008 et rend 0,0008.
    expect(niveau("x")).toBeCloseTo(0.008, 6);
    expect(niveau("f")).toBeCloseTo(0.0008, 6);
  });

  it("SUR UN PLAN : le dehors reçoit le plan, et la boucle inchangée ne se refait pas pour lui", async () => {
    imposer("source-texte", "texte", () => "couplet refrain");
    const tours = imposer("texte-vers-midi", "midi", leDo);
    const r = await mener(
      [n("s", "source-texte"), n("d", "boucle-plan-debut", { Tours: 3 }), n("t", "texte-vers-midi"), n("f", F), n("x", "sortie-texte")],
      ["s > d", "d > t", "t > f", "d > x"]);
    expect(r.valeur("x")).toBe("couplet refrain");
    expect(tours).toHaveBeenCalledTimes(3);
    await r.relancer();
    expect(tours, "aucun tour n'est rejoué").toHaveBeenCalledTimes(3);
  });
});

describe("des boucles emboîtées", () => {
  /** [dehors ×2 → +12 → [dedans ×3 → +1 → fin B] → j → fin B] : le dernier tour du dedans part de 89 et rend 90. */
  const emboite = (j: NoeudG) => [unDo(), n("de", D, { Tours: 2 }), monter("o", 12), n("di", D, { Tours: 3 }), monter("u", 1), n("fi", F), j, n("fe", F)];
  const CABLES = ["s > de", "de > o", "o > di", "di > u", "u > fi", "j > fe"];

  it("DU DÉBUT INTÉRIEUR VERS LE DEHORS DES DEUX, et du début extérieur de même", async () => {
    const r = await mener([...emboite(monter("j", 0)), monter("x", 0), monter("y", 0)], [...CABLES, "fi > j", "di > x", "de > y"]);
    expect(await hauteurs(r.valeur("fe"))).toEqual([90]);
    expect(await hauteurs(r.valeur("x")), "le dernier tour du dedans, au dernier tour du dehors").toEqual([89]);
    expect(await hauteurs(r.valeur("y")), "ce que le premier tour du dehors a rendu").toEqual([75]);
  });

  it("DU DÉBUT INTÉRIEUR VERS LE VENTRE DE L'EXTÉRIEUR, sur une entrée obligatoire comme sur une facultative", async () => {
    // Le premier tour du dehors rend 74 et 75 ; le second en part, et rend 88 et 89, puis 89 et 90.
    for (const fiche of ["jointure-midi", "melangeur-midi"]) {
      const r = await mener(emboite(n("j", fiche)), [...CABLES, "fi > j @0", "di > j @1"]);
      expect(await hauteurs(r.valeur("fe")), fiche).toEqual([88, 89, 89, 90]);
      vi.restoreAllMocks();
    }
  });

  it("UNE BOUCLE DE SÉQUENCES DANS UNE BOUCLE MIDI : chacune donne au dehors ce dont part son dernier tour", async () => {
    const r = await mener(
      [unDo(), n("de", D, { Tours: 2 }), n("ms", "midi-vers-sequence"), n("di", "boucle-graphe-sequence-debut", { Tours: 3 }), n("u", "transposition-sequence", { Transposition: 1 }),
        n("fi", "boucle-graphe-sequence-fin-b"), n("sm", "rendu-sequence"), n("fe", F), n("x", "transposition-sequence", { Transposition: 0 }), monter("y", 0)],
      ["s > de", "de > ms", "ms > di", "di > u", "u > fi", "fi > sm", "sm > fe", "di > x", "de > y"]);
    expect(await hauteurs(r.valeur("fe"))).toEqual([66]);
    expect(await hauteurs(r.valeur("x"))).toEqual([65]);
    expect(await hauteurs(r.valeur("y"))).toEqual([63]);
  });
});

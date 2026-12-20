// plugins/ordre-des-cables-d-un-instrument.test.ts — Ce que l'ordre des câbles d'une chaîne d'instrument change
// pour les composants qui lisent leurs entrées dans cet ordre, par le vrai moteur et les vraies fiches.
//
// DÉCIDÉ PAR FABIEN LE 2026-12-20, au dehors de la chaîne comme au dedans : l'ordre est celui où les câbles
// sont posés, et chaque « Fin d'instrument » joue ses propres notes. MESURÉ AVANT : deux fins sur une même
// chaîne, et les dix-huit touches de la première jouaient celle d'à côté, sous le message « 18 notes
// rendues » ; avec des bornes différentes, sa touche la plus grave jouait celle de l'autre ; les numéros de
// voix étaient inversés, et le tempo retenu était celui de l'autre séquence.
//
// « MÉLANGEUR DE CERCLES » N'Y EST PAS : aucun cercle ne peut sortir d'une chaîne d'instrument, et le dernier
// cas le tient.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registre } from "../audio/adaptateur";
import { racinesInstrument } from "../audio/instrument-depliage";
import { dispositionDe } from "../audio/multicanal";
import type { Banque } from "../audio/clavier-banque";
import type { Sequence } from "../audio/sequence";
import type { AreteG, NoeudG } from "../core/meta";
import type { StatutAPoser } from "../core/preparation-passe";
import { traduireDans, valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesApercu } from "../ui/services-apercu";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { APERCU_AUDIO } from "./apercu-domaine";
import { toutesLesFiches } from "./catalogue-pret";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
const ficheDe = (id: string) => toutesLesFiches.find((f) => f.id === id)!;
/** Des câbles « source > cible », sur le premier port du type commun. */
const relier = (noeuds: NoeudG[], cables: string[]): AreteG[] => cables.map((c) => {
  const [source, target] = c.split(" > ");
  const types = (id: string, sens: "entrees" | "sorties") => ficheDe(noeuds.find((x) => x.id === id)!.data.ficheId as string)[sens].map((p) => p.type as string);
  const [s, e] = [types(source, "sorties"), types(target, "entrees")];
  const type = s.find((t) => e.includes(t))!;
  expect(type, `aucun type commun : ${c}`).toBeDefined();
  return { id: c, source, target, sourceHandle: `out:${s.indexOf(type)}`, targetHandle: `in:${e.indexOf(type)}` };
});

/** Mène le graphe entier, et rend ce que chaque nœud visible montre à la fin. */
async function mener(noeuds: NoeudG[], cables: string[]) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  configurerServicesApercu(APERCU_AUDIO);
  const graphe = { noeuds, aretes: relier(noeuds, cables), metas: [] };
  const rendus = new Map<string, { valeurs?: unknown[]; message?: string }>();
  const statuts = new Map<string, StatutAPoser>();
  const m = creerMoteur({
    questions: {
      graphe: () => graphe as never, priorite: () => null, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
      noeudsVisibles: () => noeuds as never, economieMemoire: () => true,
      demande: () => ({ t: (c: string) => traduireDans("fr", c as never), repertoire: "" }) as never,
    },
    recepteur: (e) => {
      if (e.genre === "passeCommencee") for (const s of e.statuts) statuts.set(s.id, s);
      if (e.genre === "statut") statuts.set(e.id, e);
      if (e.genre === "bilan") for (const [id, r] of e.rendus) rendus.set(id, r as never);
    },
    audio: async () => new OfflineAudioContext(1, 1, 44100) as never, canoniser: valeurCanoniqueChoix,
  });
  await m.envoyer({ genre: "lancer" });
  expect([...statuts.values()].filter((s) => s.statut === "erreur").map((s) => `${s.id} : ${s.progression}`), "aucun nœud en erreur").toEqual([]);
  return { valeur: (id: string) => rendus.get(id)?.valeurs?.[0], message: (id: string) => rendus.get(id)?.message ?? "" };
}

/** Donne sa valeur à un composant, d'après l'identifiant du nœud. */
const imposer = (ficheId: string, valeur: (id: string) => unknown) =>
  vi.spyOn(ficheDe(ficheId), "executer").mockImplementation(async (ctx) => ({ valeurs: [valeur(ctx.noeud.id)] }) as never);
afterEach(() => { vi.restoreAllMocks(); });

/** La note jouée, en sinus : sa hauteur se lit dans le son. */
const note = () => n("note", "frontiere-note", { Forme: "sine", Durée: 0.5 });
/** Une fin de trois zones, de racines 54, 67 et 72, ou sur les bornes données. */
const fin = (id = "fin", basse = 48, haute = 72) =>
  n(id, "instrument-fin", { "Largeur de zone": 6, "Note basse": basse, "Note haute": haute, "Boucle de maintien": "Non" });
/** La hauteur d'un son sinusoïdal, en demi-tons, par ses passages à zéro montants. */
const hauteur = (son: AudioBuffer): number => {
  const c = son.getChannelData(0), passages: number[] = [];
  for (let i = Math.floor(c.length * 0.2); i < c.length * 0.6; i++) if (c[i] <= 0 && c[i + 1] > 0) passages.push(i - c[i] / (c[i + 1] - c[i]));
  return Math.round(69 + 12 * Math.log2(((passages.length - 1) * son.sampleRate) / (passages[passages.length - 1] - passages[0]) / 440));
};
/** Ce que joue chaque touche d'une banque : [racine, hauteur entendue]. */
const touches = (banque: unknown) => (banque as Banque).zones.map((z) => [z.racine, hauteur(z.audio)]);
const justes = (f: NoeudG) => racinesInstrument(f).map((r) => [r, r]);

describe("chaque « Fin d'instrument » joue ses notes", () => {
  const ampli = (id: string, gain: number) => n(id, "amplificateur", { Gain: gain });

  it("UNE BANQUE SÈCHE ET UNE TRAITÉE, sur la même chaîne", async () => {
    for (const fins of [[fin("f1"), fin("f2")], [fin("f2"), fin("f1")]]) {
      const r = await mener([note(), ampli("a", -1), ampli("b", -3), ...fins], ["note > a", "a > f1", "a > b", "b > f2"]);
      for (const f of fins) expect(touches(r.valeur(f.id)), `${f.id}, posées ${fins.map((x) => x.id).join(" puis ")}`).toEqual(justes(f));
      const crete = (id: string) => Math.max(...(r.valeur(id) as Banque).zones[0].audio.getChannelData(0));
      expect(20 * Math.log10(crete("f1") / crete("f2")), "la traitée a perdu trois décibels de plus").toBeCloseTo(3, 1);
    }
  });

  it("DES BORNES DIFFÉRENTES, la chaîne commune ou séparée dès la note", async () => {
    const fins = [fin("f1", 48, 72), fin("f2", 73, 98)];
    for (const cables of [["note > a", "a > f1", "a > b", "b > f2"], ["note > a", "note > b", "a > f1", "b > f2"]]) {
      const r = await mener([note(), ampli("a", -1), ampli("b", -3), ...fins], cables);
      expect(touches(r.valeur("f1")), cables.join(", ")).toEqual([[54, 54], [67, 67], [72, 72]]);
      expect(touches(r.valeur("f2")), cables.join(", ")).toEqual([[79, 79], [92, 92], [98, 98]]);
    }
  });
});

describe("le numéro de voix est celui du câble", () => {
  const REUNISSENT = ["reunir-voix", "sequence-melangeur"];
  /** La séquence du dehors : un do, 60, à quatre-vingt-dix à la noire. La note d'instrument, elle, est à 60. */
  const unDo = () => { imposer("rebond-sonore", () => ({ notes: [{ note: 60, velocite: 90, debut: 0, fin: 0.5 }], tempo: 90, duree: 0.5 })); return n("s", "rebond-sonore"); };
  const parVoix = (v: unknown) => [...(v as Sequence).notes].sort((a, b) => a.voix! - b.voix!).map((x) => x.note);

  it("AU DEHORS : la note la plus grave de la chaîne et ce qui vient d'ailleurs, et le tempo du premier câble", async () => {
    for (const fiche of REUNISSENT) {
      for (const [cables, voix, tempo] of [[["q", "s"], [54, 60], 60], [["s", "q"], [60, 54], 90]] as const) {
        const r = await mener([unDo(), note(), n("q", "midi-vers-sequence"), n("r", "rendu-sequence"), fin(), n("x", fiche)],
          ["note > q", "q > r", "r > fin", ...cables.map((c) => `${c} > x`)]);
        expect(parVoix(r.valeur("x")), `${fiche}, ${cables.join(" puis ")}`).toEqual(voix);
        expect((r.valeur("x") as Sequence).tempo, `${fiche}, ${cables.join(" puis ")}`).toBe(tempo);
      }
    }
  });

  it("DANS LA CHAÎNE : la voix 0 est ce que chaque touche joue", async () => {
    for (const fiche of REUNISSENT) {
      for (const [cables, joue] of [[["q", "s"], [54, 67, 72]], [["s", "q"], [60, 60, 60]], [["s", "q", "t"], [60, 60, 60]], [["t", "s", "q"], [66, 79, 84]]] as const) {
        const r = await mener([unDo(), note(), n("q", "midi-vers-sequence"), n("t", "transposition-sequence", { Transposition: 12 }), n("x", fiche),
          n("e", "extraire-voix", { Voix: 0 }), n("r", "rendu-sequence"), fin()],
        ["note > q", "q > t", ...cables.map((c) => `${c} > x`), "x > e", "e > r", "r > fin"]);
        expect(touches(r.valeur("fin")).map(([, h]) => h), `${fiche}, ${cables.join(" puis ")}`).toEqual(joue);
      }
    }
  });
});

describe("le son", () => {
  const ORDRES = [["a", "e"], ["e", "a"]];

  it("« MÉLANGEUR » : le même son dans les deux ordres, et la disposition du premier câble", async () => {
    const quatreCanaux = () => {
      const son = new AudioBuffer({ length: 4410, numberOfChannels: 4, sampleRate: 44100 });
      for (let c = 0; c < 4; c++) for (let i = 0; i < 4410; i++) son.getChannelData(c)[i] = 0.2 * Math.sin((i * (c + 1)) / 20);
      return son;
    };
    imposer("oscillateur", quatreCanaux);
    imposer("frontiere-note", quatreCanaux);
    const sons: AudioBuffer[] = [];
    for (const ordre of ORDRES) {
      const r = await mener(
        [n("s", "oscillateur"), n("e", "declarer-disposition", { Disposition: "quad" }), note(), n("a", "declarer-disposition", { Disposition: "foa" }),
          n("x", "melangeur"), fin(), n("y", "melangeur")],
        ["s > e", "note > a", ...ordre.map((c) => `${c} > x`), "x > fin", ...ordre.map((c) => `${c} > y`)]);
      const premier = ordre[0] === "a" ? "foa" : "quad";
      sons.push(r.valeur("y") as AudioBuffer);
      expect(dispositionDe(sons.at(-1))?.id, `au dehors, ${ordre.join(" puis ")}`).toBe(premier);
      expect(dispositionDe((r.valeur("fin") as Banque).zones[0].audio)?.id, `dans la chaîne, ${ordre.join(" puis ")}`).toBe(premier);
    }
    expect(Math.max(...sons[0].getChannelData(1)), "un son, et non un silence").toBeGreaterThan(0.1);
    for (let c = 0; c < 4; c++) expect(sons[0].getChannelData(c)).toEqual(sons[1].getChannelData(c));
  });

  it("« RENDU D'OBJETS » : les objets nommés dans l'ordre des câbles", async () => {
    imposer("oscillateur", () => new AudioBuffer({ length: 4410, numberOfChannels: 1, sampleRate: 44100 }));
    for (const ordre of ORDRES) {
      const r = await mener(
        [n("s", "oscillateur"), n("e", "objet-sonore", { Nom: "ailleurs" }), note(), n("a", "objet-sonore", { Nom: "dedans" }), n("r", "rendu-objets", { Disposition: "stereo" }),
          fin(), n("y", "rendu-objets", { Disposition: "stereo" })],
        ["s > e", "note > a", "a > r", "r > fin", ...ordre.map((c) => `${c} > y`)]);
      expect(r.message("y")).toContain(ordre[0] === "a" ? "dedans, ailleurs" : "ailleurs, dedans");
    }
  });
});

it("LES COMPOSANTS À ENTRÉE DYNAMIQUE SONT CEUX DE CE FICHIER, et aucun cercle ne sort d'une chaîne d'instrument", () => {
  expect(toutesLesFiches.filter((f) => f.entrees.some((e) => e.dynamique)).map((f) => f.id).sort())
    .toEqual(["cercle-melangeur", "instrument-fin", "melangeur", "rendu-objets", "reunir-voix", "sequence-melangeur"]);
  // Tous les types qu'un composant placé après la note peut rendre, de proche en proche.
  const joignables = new Set(ficheDe("frontiere-note").sorties.map((s) => s.type as string));
  for (let avant = 0; avant !== joignables.size;) {
    avant = joignables.size;
    for (const f of toutesLesFiches) if (f.entrees.some((e) => joignables.has(e.type))) for (const s of f.sorties) joignables.add(s.type);
  }
  expect([joignables.has("sequence"), joignables.has("objet"), joignables.has("cercle")]).toEqual([true, true, false]);
});

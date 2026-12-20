// plugins/ordre-des-cables-d-une-boucle.test.ts — Ce que l'ordre des câbles d'une boucle de graphe change pour
// les composants qui lisent leurs entrées dans cet ordre, par le vrai moteur et les vraies fiches.
//
// DÉCIDÉ PAR FABIEN LE 2026-12-20, au dehors de la boucle comme au dedans : l'ordre est celui où les câbles
// sont posés. Le dépliage mettait en dernier ceux qui sortent de l'intérieur, et rangeait par sorte ceux du
// ventre. MESURÉ : « Fin d'instrument » rendait six notes dont quatre fausses, et annonçait « 6 notes
// rendues » ; les numéros de voix étaient inversés, et le tempo retenu était celui de l'autre séquence.
//
// « MÉLANGEUR DE CERCLES » N'Y EST PAS : aucun composant placé après un début de boucle ne rend un cercle, et
// le dernier cas le tient.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registre } from "../audio/adaptateur";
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
  let refus: readonly unknown[] = [];
  const m = creerMoteur({
    questions: {
      graphe: () => graphe as never, priorite: () => null, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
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
  await m.envoyer({ genre: "lancer" });
  expect(refus, "aucun problème de boucle").toEqual([]);
  expect([...statuts.values()].filter((s) => s.statut === "erreur").map((s) => `${s.id} : ${s.progression}`), "aucun nœud en erreur").toEqual([]);
  return { valeur: (id: string) => rendus.get(id)?.valeurs?.[0], message: (id: string) => rendus.get(id)?.message ?? "" };
}

/** Donne sa valeur à un composant, d'après l'identifiant du nœud. */
const imposer = (ficheId: string, valeur: (id: string) => unknown) =>
  vi.spyOn(ficheDe(ficheId), "executer").mockImplementation(async (ctx) => ({ valeurs: [valeur(ctx.noeud.id)] }) as never);
afterEach(() => { vi.restoreAllMocks(); });

const DQ = "boucle-graphe-sequence-debut", FQ = "boucle-graphe-sequence-fin-b";
const monter = (id: string, demiTons: number) => n(id, "transposition-sequence", { Transposition: demiTons });
/** La source de séquences des graphes : un do, à soixante à la noire. */
const unDo = () => { imposer("rebond-sonore", () => ({ notes: [{ note: 60, velocite: 90, debut: 0, fin: 1 }], tempo: 60, duree: 1 })); return n("s", "rebond-sonore"); };
/** La note de chaque voix, dans l'ordre des numéros. */
const parVoix = (v: unknown) => [...(v as Sequence).notes].sort((a, b) => a.voix! - b.voix!).map((x) => x.note);
const REUNISSENT = ["reunir-voix", "sequence-melangeur"];

describe("le numéro de voix est celui du câble", () => {
  it("AU DEHORS : de l'intérieur, du début et de la fin, dans l'ordre où ils sont posés", async () => {
    // Trois tours d'un demi-ton puis d'une octave : le dernier part de 86, passe par 87 et rend 99.
    for (const fiche of REUNISSENT) {
      for (const [cables, attendu] of [[["t", "f"], [87, 99]], [["f", "t"], [99, 87]], [["t", "d", "f"], [87, 86, 99]]] as const) {
        const r = await mener([unDo(), n("d", DQ, { Tours: 3 }), monter("t", 1), monter("u", 12), n("f", FQ), n("x", fiche)],
          ["s > d", "d > t", "t > u", "u > f", ...cables.map((c) => `${c} > x`)]);
        expect(parVoix(r.valeur("x")), `${fiche}, ${cables.join(" puis ")}`).toEqual(attendu);
      }
    }
  });

  it("DANS LE VENTRE : l'original avant sa transposition, ou après, et ce qui vient du dehors", async () => {
    for (const fiche of REUNISSENT) {
      for (const [cables, attendu] of [[["d", "t"], [60, 61]], [["t", "d"], [61, 60]], [["e", "t", "d"], [84, 61, 60]]] as const) {
        const r = await mener([unDo(), monter("e", 24), n("d", DQ, { Tours: 1 }), monter("t", 1), n("x", fiche), n("f", FQ)],
          ["s > d", "s > e", "d > t", ...cables.map((c) => `${c} > x`), "x > f"]);
        expect(parVoix(r.valeur("f")), `${fiche}, ${cables.join(" puis ")}`).toEqual(attendu);
      }
    }
  });

  it("DANS DES BOUCLES EMBOÎTÉES : vers le ventre de l'extérieure, et vers le dehors des deux", async () => {
    // [D ×2 → +12 → [d ×2 → +1 → +2 → f] → F] : le dernier tour des deux passe par 88 et rend 90.
    const dedans = (tours: number) => [unDo(), n("D", DQ, { Tours: tours }), monter("o", 12), n("d", DQ, { Tours: 2 }), monter("t", 1), monter("u", 2), n("f", FQ), n("F", FQ)];
    const CABLES = ["s > D", "D > o", "o > d", "d > t", "t > u", "u > f"];
    const ventre = await mener([...dedans(1), n("j", "reunir-voix")], [...CABLES, "t > j", "o > j", "f > j", "j > F"]);
    expect(parVoix(ventre.valeur("F"))).toEqual([76, 72, 78]);
    const dehors = await mener([...dedans(2), n("x", "reunir-voix")], [...CABLES, "f > F", "t > x", "F > x"]);
    expect(parVoix(dehors.valeur("x"))).toEqual([94, 96]);
  });

  it("ET LE TEMPO est celui du premier câble, comme le dit la notice", async () => {
    imposer("transposition-sequence", (id) => ({ notes: [{ note: 60, velocite: 90, debut: 0, fin: 1 }], tempo: id.endsWith("t") ? 90 : 140, duree: 1 }));
    for (const fiche of REUNISSENT) {
      const r = await mener([unDo(), n("d", DQ, { Tours: 2 }), monter("t", 1), monter("u", 12), n("f", FQ), n("x", fiche)],
        ["s > d", "d > t", "t > u", "u > f", "t > x", "f > x"]);
      expect((r.valeur("x") as Sequence).tempo, fiche).toBe(90);
    }
  });
});

describe("une boucle dans un instrument", () => {
  /** La hauteur d'un son sinusoïdal, en demi-tons, par ses passages à zéro montants. */
  const hauteur = (son: AudioBuffer): number => {
    const c = son.getChannelData(0), passages: number[] = [];
    for (let i = Math.floor(c.length * 0.2); i < c.length * 0.6; i++) if (c[i] <= 0 && c[i + 1] > 0) passages.push(i - c[i] / (c[i + 1] - c[i]));
    return Math.round(69 + 12 * Math.log2(((passages.length - 1) * son.sampleRate) / (passages[passages.length - 1] - passages[0]) / 440));
  };

  it("CHAQUE TOUCHE JOUE SA NOTE, la fin recevant aussi l'intérieur de la boucle, dans un ordre ou dans l'autre", async () => {
    const noeuds = [n("note", "frontiere-note", { Forme: "sine", Durée: 0.5 }), n("d", "boucle-graphe-debut", { Tours: 2 }), n("t", "amplificateur", { Gain: -1 }),
      n("u", "amplificateur", { Gain: -1 }), n("f", "boucle-graphe-fin-b"),
      n("fin", "instrument-fin", { "Largeur de zone": 6, "Note basse": 40, "Note haute": 100, "Boucle de maintien": "Non" })];
    // Un décibel par composant : l'intérieur du second tour en a perdu trois, la fin quatre. La banque garde le premier.
    const cretes: number[] = [];
    for (const ordre of [["t > fin", "f > fin"], ["f > fin", "t > fin"]]) {
      const r = await mener(noeuds, ["note > d", "d > t", "t > u", "u > f", ...ordre]);
      const zones = (r.valeur("fin") as Banque).zones;
      expect(zones.map((z) => z.racine)).toEqual([46, 59, 72, 85, 98, 100]);
      expect(zones.map((z) => hauteur(z.audio)), ordre.join(" puis ")).toEqual([46, 59, 72, 85, 98, 100]);
      cretes.push(Math.max(...zones[0].audio.getChannelData(0)));
    }
    expect(20 * Math.log10(cretes[0] / cretes[1]), "le premier câble est celui que la banque garde").toBeCloseTo(1, 2);
  });
});

describe("le son", () => {
  it("« MÉLANGEUR » : le même son dans les deux ordres, et la disposition du premier câble", async () => {
    imposer("oscillateur", () => {
      const son = new AudioBuffer({ length: 4410, numberOfChannels: 4, sampleRate: 44100 });
      for (let c = 0; c < 4; c++) for (let i = 0; i < 4410; i++) son.getChannelData(c)[i] = 0.3 * Math.sin((i * (c + 1)) / 20);
      return son;
    });
    const rendu = async (ordre: string[]) => (await mener(
      [n("s", "oscillateur"), n("d", "boucle-graphe-debut", { Tours: 2 }), n("t", "declarer-disposition", { Disposition: "foa" }), n("g", "amplificateur", { Gain: -3 }),
        n("u", "declarer-disposition", { Disposition: "quad" }), n("f", "boucle-graphe-fin-b"), n("x", "melangeur")],
      ["s > d", "d > t", "t > g", "g > u", "u > f", ...ordre])).valeur("x") as AudioBuffer;
    const [un, deux] = [await rendu(["t > x", "f > x"]), await rendu(["f > x", "t > x"])];
    expect([dispositionDe(un)?.id, dispositionDe(deux)?.id]).toEqual(["foa", "quad"]);
    expect(Math.max(...un.getChannelData(1)), "un son, et non un silence").toBeGreaterThan(0.1);
    for (let c = 0; c < 4; c++) expect(un.getChannelData(c)).toEqual(deux.getChannelData(c));
  });

  it("« RENDU D'OBJETS » : les objets nommés dans l'ordre des câbles", async () => {
    imposer("oscillateur", () => new AudioBuffer({ length: 4410, numberOfChannels: 1, sampleRate: 44100 }));
    const r = await mener(
      [n("s", "oscillateur"), n("d", "boucle-graphe-debut", { Tours: 2 }), n("o", "objet-sonore", { Nom: "dedans" }), n("r", "rendu-objets", { Disposition: "stereo" }),
        n("f", "boucle-graphe-fin-b"), n("p", "objet-sonore", { Nom: "sortie" }), n("x", "rendu-objets", { Disposition: "stereo" })],
      ["s > d", "d > o", "o > r", "r > f", "f > p", "o > x", "p > x"]);
    expect(r.message("x")).toContain("dedans, sortie");
  });
});

it("LES COMPOSANTS À ENTRÉE DYNAMIQUE SONT CEUX DE CE FICHIER, et aucun cercle ne naît dans une boucle", () => {
  expect(toutesLesFiches.filter((f) => f.entrees.some((e) => e.dynamique)).map((f) => f.id).sort())
    .toEqual(["cercle-melangeur", "instrument-fin", "melangeur", "rendu-objets", "reunir-voix", "sequence-melangeur"]);
  // Une boucle ne porte pas de cercle, et rien n'en fabrique un à partir d'autre chose : s'il en naît un
  // jour, « Mélangeur de cercles » demande son cas ici.
  const rendentUnCercle = toutesLesFiches.filter((f) => f.sorties.some((s) => s.type === "cercle"));
  expect(rendentUnCercle.filter((f) => f.entrees.some((e) => e.type !== "cercle")).map((f) => f.id)).toEqual([]);
  expect(rendentUnCercle.filter((f) => f.debutDeBoucle).map((f) => f.id)).toEqual([]);
});

// plugins/boucles-imbriquees.test.ts — Les boucles du catalogue, l'une dans l'autre, types mêlés.
//
// DEMANDÉ PAR FABIEN LE 2026-12-19 : « Porte une attention soutenue aux boucles imbriquées de différents
// types. » `core/boucle-emboitement.test.ts` tient la règle sur des types d'essai ; ce fichier-ci tient
// que les VRAIES fiches la suivent, avec le vrai registre, et que les notes jouées sont les bonnes.
//
// LES GRAPHES SE PRÉPARENT COMME DANS L'APPLICATION, par `preparerLaPasse` : un câble dont les types ne
// s'accordent pas après le dépliage y poserait une erreur sur un nœud, et chaque cas exige qu'il n'y en
// ait aucune. Ceux qui ne portent que du MIDI, ou que des séquences, sont en plus exécutés, nœud par nœud.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { registre } from "../audio/adaptateur";
import { lireMidi } from "../audio/midi";
import type { Sequence } from "../audio/sequence";
import { ctxDEssai } from "../core/contexte-essai";
import type { AreteG, NoeudG } from "../core/meta";
import { preparerLaPasse } from "../core/preparation-passe";
import { traduireDans } from "../i18n";
import { toutesLesFiches } from "./catalogue-pret";

type Reglages = Record<string, string | number>;
const n = (id: string, ficheId: string, parametres: Reglages = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });

const portDe = (ficheId: string, sens: "entrees" | "sorties", type: string) =>
  toutesLesFiches.find((f) => f.id === ficheId)![sens].findIndex((p) => p.type === type);

/** Une chaîne de nœuds, chaque câble d'un type donné, posé sur le premier port de ce type à chaque bout. */
function chaine(noeuds: NoeudG[], types: string[]): AreteG[] {
  return types.map((type, i) => {
    const [a, b] = [noeuds[i], noeuds[i + 1]];
    const [s, t] = [portDe(a.data.ficheId as string, "sorties", type), portDe(b.data.ficheId as string, "entrees", type)];
    expect([s, t], `${a.id} → ${b.id} (${type})`).not.toContain(-1);
    return { id: `${a.id}>${b.id}`, source: a.id, target: b.id, sourceHandle: `out:${s}`, targetHandle: `in:${t}` };
  });
}

const preparer = (noeuds: NoeudG[], aretes: AreteG[]) => preparerLaPasse({
  noeuds, aretes, prioriteDemandee: null, versLAval: false, trouverMeta: () => undefined,
  trouverDef: (id) => registre.trouverDef(id), fluxCompatibles: registre.fluxCompatibles, depliagesDuDomaine: [], t: (c) => c,
});
type Passe = ReturnType<typeof preparer>;
const paires = (p: Passe) => p.deplie.depliees.map((d) => [d.debutId, d.finId, d.tours]);
const problemes = (p: Passe) => p.deplie.problemes.map((x) => [x.noeudId, x.code]).sort();
const enErreur = (p: Passe) => p.statuts.filter((s) => s.statut === "erreur").map((s) => `${s.id} : ${s.progression}`);

/** Exécute le graphe déplié, dans l'ordre que la préparation donne, et rend les valeurs de chaque nœud. */
async function jouer(p: Passe, semences: Record<string, unknown[]>): Promise<Map<string, unknown[]>> {
  const rendus = new Map<string, unknown[]>(Object.entries(semences));
  for (const id of p.ordreFiltre) {
    if (rendus.has(id)) continue;
    const noeud = p.nds.find((x) => x.id === id)!;
    const fiche = registre.trouverDef(noeud.data.ficheId as string)!;
    const recues = p.aretesG.filter((a) => a.target === id)
      .sort((a, b) => Number(a.targetHandle!.slice(3)) - Number(b.targetHandle!.slice(3)));
    const valeurs = recues.map((a) => rendus.get(a.source)?.[Number(a.sourceHandle!.slice(4))] ?? null);
    const r = await fiche.executer(ctxDEssai(valeurs, noeud.data.parametres as Reglages, { id, ficheId: fiche.id }) as never);
    expect(r.erreur ?? false, `${id} : ${r.message}`).toBe(false);
    rendus.set(id, r.valeurs);
  }
  return rendus;
}

/** Une noire do, à 120 : un tour dure une demi-seconde. */
function unDo(): File {
  const evts = [
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 60, velocity: 100 },
    { deltaTime: 480, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  return new File([new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [evts] } as never)) as BlobPart], "do.mid");
}
/** Les notes d'un fichier : [hauteur, début]. */
const notesDe = async (v: unknown) => (await lireMidi(v as File)).notes
  .map((x) => [x.note, Math.round(x.debut * 1000) / 1000]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);

const monter = (id: string, demiTons: number) => n(id, "transposeur-quantiseur-midi", { Transposition: demiTons });

describe("une boucle MIDI seule", () => {
  const boucle = async (fin: string, debut = "boucle-graphe-midi-debut") => {
    const noeuds = [n("s", debut === "boucle-plan-debut" ? "source-texte" : "lecteur-midi"), n("d", debut, { Tours: 3 }), monter("t", 2), n("f", fin)];
    const p = preparer(noeuds, chaine(noeuds, ["midi", "midi", "midi"]));
    expect(problemes(p)).toEqual([]);
    expect(enErreur(p)).toEqual([]);
    const depart = toutesLesFiches.find((f) => f.id === "lecteur-midi")!.sorties.map((s) => (s.type === "midi" ? unDo() : null));
    return notesDe((await jouer(p, { s: depart })).get("f")![0]);
  };

  it("A MET LES TOURS BOUT À BOUT, B GARDE LE DERNIER, C LES EMPILE, chaque tour partant du précédent", async () => {
    expect(await boucle("boucle-graphe-midi-fin-a")).toEqual([[62, 0], [64, 0.5], [66, 1]]);
    expect(await boucle("boucle-graphe-midi-fin-b")).toEqual([[66, 0]]);
    expect(await boucle("boucle-graphe-midi-fin-c")).toEqual([[62, 0], [64, 0], [66, 0]]);
  });
});

describe("une boucle MIDI dans une autre", () => {
  it("LES TOURS DU DEDANS S'ACCUMULENT DANS CEUX DU DEHORS, jusqu'aux notes", async () => {
    // [dehors ×2 → +12 → [dedans ×2 → +1 → fin A] → fin C]
    const noeuds = [n("s", "lecteur-midi"), n("de", "boucle-graphe-midi-debut", { Tours: 2 }), monter("o", 12),
      n("di", "boucle-graphe-midi-debut", { Tours: 2 }), monter("u", 1), n("fi", "boucle-graphe-midi-fin-a"), n("fe", "boucle-graphe-midi-fin-c")];
    const p = preparer(noeuds, chaine(noeuds, Array(6).fill("midi")));
    expect(paires(p)).toEqual([["di", "fi", 2], ["de", "fe", 2]]);
    const depart = toutesLesFiches.find((f) => f.id === "lecteur-midi")!.sorties.map((s) => (s.type === "midi" ? unDo() : null));
    const r = await jouer(p, { s: depart });
    // Premier tour du dehors : 60 + 12, puis +1 et encore +1, soit 73 et 74. Le second repart de ces deux
    // notes, montées à 85 et 86 : le dedans rend 86, 87, puis 87, 88.
    expect(await notesDe(r.get("fe")![0])).toEqual([[73, 0], [86, 0], [74, 0.5], [87, 0.5], [87, 1], [88, 1.5]]);
  });

  it("LES GRAINES SUIVENT LE RÉGLAGE DE CHAQUE DÉBUT : identiques, une par tour du dedans, ou toutes distinctes", () => {
    const numeros = (dehors: string, dedans: string) => {
      const noeuds = [n("s", "lecteur-midi"), n("de", "boucle-graphe-midi-debut", { Tours: 2, Graines: dehors }), monter("o", 12),
        n("di", "boucle-graphe-midi-debut", { Tours: 2, Graines: dedans }), monter("u", 1), n("fi", "boucle-graphe-midi-fin-a"), n("fe", "boucle-graphe-midi-fin-c")];
      const p = preparer(noeuds, chaine(noeuds, Array(6).fill("midi")));
      const copies = p.nds.filter((x) => x.id.endsWith("::u"));
      expect(copies).toHaveLength(4);
      return copies.map((x) => p.deplie.toursDesCopies.get(x.id)).sort();
    };
    expect(numeros("Identiques", "Identiques")).toEqual([undefined, undefined, undefined, undefined]);
    expect(numeros("Identiques", "Une par tour")).toEqual([0, 0, 1, 1]);
    expect(numeros("Une par tour", "Une par tour")).toEqual([0, 1, 2, 3]);
  });
});

describe("des boucles de types différents", () => {
  const ALLERS = { transcrire: "transcription-midi", jouer: "poly-synth" };

  it("UNE BOUCLE MIDI DANS UNE BOUCLE DE SON : chaque fin referme la sienne, aucun câble n'est refusé", () => {
    const noeuds = [n("s", "oscillateur"), n("ds", "boucle-graphe-debut", { Tours: 2 }), n("am", ALLERS.transcrire),
      n("dm", "boucle-graphe-midi-debut", { Tours: 3 }), monter("t", 2), n("fm", "boucle-graphe-midi-fin-a"), n("ma", ALLERS.jouer), n("fs", "boucle-graphe-fin")];
    const p = preparer(noeuds, chaine(noeuds, ["audio", "audio", "midi", "midi", "midi", "midi", "audio"]));
    expect(problemes(p)).toEqual([]);
    expect(paires(p)).toEqual([["dm", "fm", 3], ["ds", "fs", 2]]);
    expect(enErreur(p)).toEqual([]);
    expect(p.nds.filter((x) => x.data.ficheId === "transposeur-quantiseur-midi")).toHaveLength(6);
  });

  it("UNE BOUCLE DE SON DANS UNE BOUCLE MIDI, de même", () => {
    const noeuds = [n("s", "lecteur-midi"), n("dm", "boucle-graphe-midi-debut", { Tours: 2 }), n("ma", ALLERS.jouer),
      n("ds", "boucle-graphe-debut", { Tours: 3 }), n("g", "amplificateur"), n("fs", "boucle-graphe-fin-b"), n("am", ALLERS.transcrire), n("fm", "boucle-graphe-midi-fin-c")];
    const p = preparer(noeuds, chaine(noeuds, ["midi", "midi", "audio", "audio", "audio", "audio", "midi"]));
    expect(problemes(p)).toEqual([]);
    expect(paires(p)).toEqual([["ds", "fs", 3], ["dm", "fm", 2]]);
    expect(enErreur(p)).toEqual([]);
  });

  it("TROIS TYPES : un plan au dehors, un MIDI au milieu, un son au dedans", () => {
    const noeuds = [n("s", "source-texte"), n("dp", "boucle-plan-debut", { Tours: 2 }), n("tm", "texte-vers-midi"),
      n("dm", "boucle-graphe-midi-debut", { Tours: 2 }), n("ma", ALLERS.jouer), n("ds", "boucle-graphe-debut", { Tours: 2 }), n("g", "amplificateur"),
      n("fs", "boucle-graphe-fin-b"), n("am", ALLERS.transcrire), n("fm", "boucle-graphe-midi-fin-a"), n("fp", "boucle-graphe-midi-fin-a")];
    const p = preparer(noeuds, chaine(noeuds, ["texte", "texte", "midi", "midi", "audio", "audio", "audio", "audio", "midi", "midi"]));
    expect(problemes(p)).toEqual([]);
    expect(paires(p)).toEqual([["ds", "fs", 2], ["dm", "fm", 2], ["dp", "fp", 2]]);
    expect(enErreur(p)).toEqual([]);
    expect(p.nds.filter((x) => x.data.ficheId === "amplificateur")).toHaveLength(8);
  });

  it("UNE FIN MIDI REFERME UN PLAN, et chaque tour repart du même texte", () => {
    const noeuds = [n("s", "source-texte"), n("dp", "boucle-plan-debut", { Tours: 3 }), n("tm", "texte-vers-midi"), n("fm", "boucle-graphe-midi-fin-a")];
    const p = preparer(noeuds, chaine(noeuds, ["texte", "texte", "midi"]));
    expect(problemes(p)).toEqual([]);
    expect(enErreur(p)).toEqual([]);
    expect(p.aretesG.filter((a) => a.source === "s")).toHaveLength(3);
  });

  it("UN DÉBUT MIDI REFERMÉ PAR UNE FIN DE SON EST REFUSÉ SUR LES DEUX NŒUDS, avec un message", () => {
    const noeuds = [n("s", "lecteur-midi"), n("dm", "boucle-graphe-midi-debut"), n("ma", ALLERS.jouer), n("fs", "boucle-graphe-fin")];
    const p = preparer(noeuds, chaine(noeuds, ["midi", "midi", "audio"]));
    expect(problemes(p)).toEqual([["dm", "types-differents"], ["fs", "types-differents"]]);
    const cle = "boucle.probleme.types-differents";
    expect(traduireDans("fr", cle)).toContain("une fin de son type");
    expect(traduireDans("en", cle)).toContain("an end of its own type");
  });
});

describe("une boucle de séquences", () => {
  const hausser = (id: string, demiTons: number) => n(id, "transposition-sequence", { Transposition: demiTons });
  /** Un do d'une seconde, à 60 : la sortie 0 de la source que les graphes jouent. */
  const UN_DO = { notes: [{ note: 60, velocite: 90, debut: 0, fin: 1 }], tempo: 60, duree: 1 };
  /** [hauteur, début, voix] de chaque note. */
  const notes = (v: unknown) => (v as Sequence).notes.map((x) => [x.note, x.debut, x.voix ?? 0]);
  const DEBUT = "boucle-graphe-sequence-debut", FIN = "boucle-graphe-sequence-fin-";

  it("A, B ET C GARDENT CE QU'ELLES ANNONCENT, et le quart de ton s'accumule sans s'arrondir", async () => {
    const rendu = async (fin: string) => {
      const noeuds = [n("s", "rebond-sonore"), n("d", DEBUT, { Tours: 3 }), hausser("t", 0.5), n("f", FIN + fin)];
      const p = preparer(noeuds, chaine(noeuds, Array(3).fill("sequence")));
      expect([problemes(p), enErreur(p)]).toEqual([[], []]);
      return notes((await jouer(p, { s: [UN_DO] })).get("f")![0]);
    };
    expect(await rendu("a")).toEqual([[60.5, 0, 0], [61, 1, 0], [61.5, 2, 0]]);
    expect(await rendu("b")).toEqual([[61.5, 0, 0]]);
    expect(await rendu("c")).toEqual([[60.5, 0, 0], [61, 0, 1], [61.5, 0, 2]]);
  });

  it("L'UNE DANS L'AUTRE : les tours du dedans s'accumulent dans ceux du dehors, et chaque tour garde son nom", async () => {
    const noeuds = [n("s", "rebond-sonore"), n("de", DEBUT, { Tours: 2 }), hausser("o", 12), n("di", DEBUT, { Tours: 2 }), hausser("u", 1), n("fi", FIN + "a"), n("fe", FIN + "c")];
    const p = preparer(noeuds, chaine(noeuds, Array(6).fill("sequence")));
    expect(paires(p)).toEqual([["di", "fi", 2], ["de", "fe", 2]]);
    const r = (await jouer(p, { s: [UN_DO] })).get("fe")![0] as Sequence;
    expect(notes(r)).toEqual([[73, 0, 0], [86, 0, 1], [74, 1, 0], [87, 1, 1], [87, 2, 1], [88, 3, 1]]);
    expect(r.voix?.map((v) => v.nom)).toEqual(["Tour 1", "Tour 2"]);
    expect(r.duree).toBe(4);
  });

  it("DES SÉQUENCES EMPILÉES AU DEDANS, mises bout à bout au dehors, gardent leurs voix par rang", async () => {
    const noeuds = [n("s", "rebond-sonore"), n("de", DEBUT, { Tours: 2 }), n("di", DEBUT, { Tours: 2 }), hausser("u", 4), n("fi", FIN + "c"), n("fe", FIN + "a")];
    const p = preparer(noeuds, chaine(noeuds, Array(5).fill("sequence")));
    const r = (await jouer(p, { s: [UN_DO] })).get("fe")![0] as Sequence;
    // Le second tour du dehors repart de l'accord 64-68 : ses deux tours du dedans l'empilent à 68-72 et 72-76.
    expect(notes(r)).toEqual([[64, 0, 0], [68, 0, 1], [68, 1, 0], [72, 1, 1], [72, 1, 2], [76, 1, 3]]);
  });

  it("DANS UNE BOUCLE MIDI, ET L'INVERSE : chaque fin referme la sienne, aucun câble n'est refusé", () => {
    const dedans = [n("s", "lecteur-midi"), n("dm", "boucle-graphe-midi-debut", { Tours: 2 }), n("ms", "midi-vers-sequence"),
      n("dq", DEBUT, { Tours: 3 }), hausser("t", 1), n("fq", FIN + "a"), n("sm", "rendu-sequence"), n("fm", "boucle-graphe-midi-fin-c")];
    const p = preparer(dedans, chaine(dedans, ["midi", "midi", "sequence", "sequence", "sequence", "sequence", "midi"]));
    expect([problemes(p), enErreur(p), paires(p)]).toEqual([[], [], [["dq", "fq", 3], ["dm", "fm", 2]]]);
    const dehors = [n("s", "rebond-sonore"), n("dq", DEBUT, { Tours: 2 }), n("sm", "rendu-sequence"),
      n("dm", "boucle-graphe-midi-debut", { Tours: 3 }), monter("t", 1), n("fm", "boucle-graphe-midi-fin-a"), n("ms", "midi-vers-sequence"), n("fq", FIN + "b")];
    const q = preparer(dehors, chaine(dehors, ["sequence", "sequence", "midi", "midi", "midi", "midi", "sequence"]));
    expect([problemes(q), enErreur(q), paires(q)]).toEqual([[], [], [["dm", "fm", 3], ["dq", "fq", 2]]]);
  });

  it("LES QUATRE TYPES : plan, séquence, MIDI et son, du dehors au dedans", () => {
    const noeuds = [n("s", "source-texte"), n("dp", "boucle-plan-debut", { Tours: 2 }), n("tm", "texte-vers-midi"), n("ms", "midi-vers-sequence"),
      n("dq", DEBUT, { Tours: 2 }), n("sm", "rendu-sequence"), n("dm", "boucle-graphe-midi-debut", { Tours: 2 }), n("ma", "poly-synth"),
      n("ds", "boucle-graphe-debut", { Tours: 2 }), n("g", "amplificateur"), n("fs", "boucle-graphe-fin-b"), n("am", "transcription-midi"),
      n("fm", "boucle-graphe-midi-fin-a"), n("ms2", "midi-vers-sequence"), n("fq", FIN + "c"), n("fp", FIN + "a")];
    const p = preparer(noeuds, chaine(noeuds, ["texte", "texte", "midi", "sequence", "sequence", "midi", "midi", "audio", "audio", "audio",
      "audio", "midi", "midi", "sequence", "sequence"]));
    expect(problemes(p)).toEqual([]);
    expect(paires(p)).toEqual([["ds", "fs", 2], ["dm", "fm", 2], ["dq", "fq", 2], ["dp", "fp", 2]]);
    expect(enErreur(p)).toEqual([]);
    expect(p.nds.filter((x) => x.data.ficheId === "amplificateur")).toHaveLength(16);
  });

  it("REFERMÉE PAR UNE FIN D'UN AUTRE TYPE, elle est refusée sur les deux nœuds", () => {
    const noeuds = [n("s", "rebond-sonore"), n("dq", DEBUT), n("sm", "rendu-sequence"), n("fm", "boucle-graphe-midi-fin-a")];
    expect(problemes(preparer(noeuds, chaine(noeuds, ["sequence", "sequence", "midi"])))).toEqual([["dq", "types-differents"], ["fm", "types-differents"]]);
  });

  it("DANS UNE BOUCLE PAR VOIX, qui a le même type : elle s'y déplie, et les deux fins ne se confondent pas", () => {
    const noeuds = [n("s", "rebond-sonore"), n("dv", "boucle-voix-debut"), n("dq", DEBUT, { Tours: 2 }), hausser("t", 1), n("fq", FIN + "a"), n("fv", "boucle-voix-fin")];
    const p = preparer(noeuds, chaine(noeuds, Array(5).fill("sequence")));
    expect([problemes(p), paires(p)]).toEqual([[], [["dq", "fq", 2]]]);
    expect(p.nds.map((x) => x.id)).toEqual(expect.arrayContaining(["dv", "fv"]));
  });

  it("ET AUTOUR D'UNE BOUCLE PAR VOIX, ou refermée par sa fin, elle est refusée, et elle le dit", () => {
    const autour = [n("s", "rebond-sonore"), n("dq", DEBUT), n("dv", "boucle-voix-debut"), hausser("t", 1), n("fv", "boucle-voix-fin"), n("fq", FIN + "a")];
    expect(problemes(preparer(autour, chaine(autour, Array(5).fill("sequence"))))).toEqual([["dq", "boucle-par-passe-dedans"]]);
    const croisee = [n("s", "rebond-sonore"), n("dq", DEBUT), hausser("t", 1), n("fv", "boucle-voix-fin")];
    expect(problemes(preparer(croisee, chaine(croisee, Array(3).fill("sequence"))))).toEqual([["dq", "debut-sans-fin"]]);
  });
});

describe("une boucle MIDI et une boucle par passes", () => {
  const parVoix = (dedans: NoeudG[]) => [n("s", "lecteur-midi"), ...dedans];

  it("LA BOUCLE PAR VOIX AU DEHORS GARDE SES IDENTIFIANTS, et la boucle MIDI s'y déplie", () => {
    const noeuds = parVoix([n("ms", "midi-vers-sequence"), n("dv", "boucle-voix-debut"), n("sm", "rendu-sequence"),
      n("dm", "boucle-graphe-midi-debut", { Tours: 2 }), monter("t", 1), n("fm", "boucle-graphe-midi-fin-c"), n("ms2", "midi-vers-sequence"), n("fv", "boucle-voix-fin")]);
    const p = preparer(noeuds, chaine(noeuds, ["midi", "sequence", "sequence", "midi", "midi", "midi", "midi", "sequence"]));
    expect(problemes(p)).toEqual([]);
    expect(paires(p)).toEqual([["dm", "fm", 2]]);
    expect(p.nds.map((x) => x.id)).toEqual(expect.arrayContaining(["dv", "fv"]));
  });

  it("ET AU DEDANS, ELLE EST REFUSÉE, avec le message des boucles de son", () => {
    const noeuds = parVoix([n("dm", "boucle-graphe-midi-debut", { Tours: 2 }), n("ms", "midi-vers-sequence"), n("dv", "boucle-voix-debut"),
      n("fv", "boucle-voix-fin"), n("sm", "rendu-sequence"), n("fm", "boucle-graphe-midi-fin-a")]);
    const p = preparer(noeuds, chaine(noeuds, ["midi", "midi", "sequence", "sequence", "sequence", "midi"]));
    expect(problemes(p)).toEqual([["dm", "boucle-par-passe-dedans"]]);
  });
});

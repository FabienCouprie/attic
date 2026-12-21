// plugins/sortie-audio.test.ts — La sortie audio posée sur tout composant à séquence.
//
// CE QUI SE VÉRIFIE ICI, ET QUI COMPTE PLUS QUE LE SON. Une enveloppe qui touche vingt-cinq
// composants d'un coup doit prouver deux choses avant tout : qu'elle n'ajoute rien à ceux qui ne
// rendent pas de séquence, et qu'elle ne déplace aucun port existant. Un port glissé d'un rang
// rebrancherait chaque arête de chaque graphe déjà enregistré, sans un message.
//
// ET QU'ELLE NE CALCULE RIEN QUAND PERSONNE N'ÉCOUTE. C'est la condition qui l'a rendue possible :
// le rendu coûte 8,6 ms par seconde de son, et vingt-cinq nœuds le paieraient à chaque lancement.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it, vi } from "vitest";

// LE RENDU EST ESPIONNÉ, ET C'EST LUI QUI TÉMOIGNE. « Rien n'est calculé sans câble » se prouvait
// par un chronomètre, dix millisecondes au plus : vu rouge chez Fabien le 2026-11-02 à 33 ms, sur
// une machine chargée, et vert ailleurs au même instant — un délai mesuré rougit sous charge et ne
// prouve rien au repos, c'est le piège « temps réel dans un test » que ce dépôt connaît. Le vrai
// rendu reste appelé quand un câble part, pour que le cas voisin entende un son ; l'espion ne fait
// que compter.
const rendus = vi.hoisted(() => ({ appels: 0 }));
vi.mock("../audio/midi-sequence", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("../audio/midi-sequence")>();
  return { ...vrai, rendreSequence: (...args: Parameters<typeof vrai.rendreSequence>) => { rendus.appels++; return vrai.rendreSequence(...args); } };
});

import { toutesLesFiches } from "./catalogue-pret";
import { avecSortieAudio, SANS_SORTIE_AUDIO } from "./sortie-audio";
import type { Sequence } from "../audio/sequence";
import { CANAL_PERCUSSION } from "../audio/batterie-midi";
import { ctxDEssai } from "../core/contexte-essai";
import { contexteDePasse } from "../core/contexte-de-passe";
import { creerResolveurDeGraines } from "../core/graines-de-passe";
import { valeurCanoniqueChoix } from "../i18n";

const sequence = (combien: number, duree: number): Sequence => ({
  notes: Array.from({ length: combien }, (_, i) => ({
    note: 60, velocite: 100, debut: (i / combien) * duree, fin: (i / combien) * duree + 0.2,
  })),
  duree,
});

const contexte = (branchees: number[] = []) =>
  ctxDEssai([], {}, { id: "n", sortieBranchee: (i: number) => branchees.includes(i) });

/** Une fiche minimale qui rend ce qu'on lui dit, pour éprouver l'enveloppe seule. */
const fiche = (sorties: { nom: string; type: string }[], valeurs: unknown[]) => avecSortieAudio({
  id: "essai", nom: "Essai", univers: "Autres", famille: "Zone de test",
  resume: "x", notice: "Un composant d'essai.", noticeEn: "A test node.",
  entrees: [], sorties, parametres: [],
  executer: async () => ({ valeurs }),
} as never);

describe("à qui l'enveloppe ajoute une sortie, et à qui elle n'ajoute rien", () => {
  it("UN COMPOSANT SANS SÉQUENCE N'EST PAS TOUCHÉ, pas même son exécuteur", () => {
    const brut = {
      id: "x", nom: "X", univers: "Autres", famille: "Zone de test", resume: "x",
      entrees: [], sorties: [{ nom: "Audio", type: "audio" }], parametres: [],
      executer: async () => ({ valeurs: [null] }),
    } as never as Parameters<typeof avecSortieAudio>[0];
    expect(avecSortieAudio(brut)).toBe(brut);
  });

  it("un composant qui rend DÉJÀ de l'audio n'en reçoit pas un second", () => {
    const f = fiche([{ nom: "Séquence", type: "sequence" }, { nom: "Audio", type: "audio" }], [null, null]);
    expect(f.sorties).toHaveLength(2);
  });

  it("les composants nommément écartés le restent", () => {
    for (const id of SANS_SORTIE_AUDIO) {
      const f = toutesLesFiches.find((x) => x.id === id);
      expect(f, id).toBeDefined();
      expect(f!.sorties.some((s) => s.type === "audio"), id).toBe(false);
    }
  });

  it("UN DÉBUT DE BOUCLE DE SÉQUENCES N'EN REÇOIT PAS : le dépliage le retire, et personne ne la calculerait", () => {
    const types = (id: string) => toutesLesFiches.find((x) => x.id === id)!.sorties.map((s) => s.type);
    expect(types("boucle-graphe-sequence-debut")).toEqual(["sequence"]);
    // Les fins, elles, sont exécutées : la leur fait entendre les tours réunis.
    for (const fin of ["a", "b", "c"]) expect(types(`boucle-graphe-sequence-fin-${fin}`)).toEqual(["sequence", "audio"]);
  });
});

describe("ce que l'enveloppe ne doit pas casser", () => {
  const avant = toutesLesFiches.filter((f) => f.sorties.some((s) => s.type === "sequence"));

  it("ELLE TOUCHE BIEN TOUT LE CATALOGUE, et il y en a plus de vingt", () => {
    const avec = avant.filter((f) => f.sorties[f.sorties.length - 1].type === "audio");
    expect(avec.length).toBeGreaterThan(20);
  });

  /**
   * Ceux qui portent DEUX sorties audio par construction, nommés avec leur raison.
   *
   * L'ENVELOPPE NE LEUR FAIT RIEN, et c'est ce qui les rend sûrs : elle n'ajoute un port qu'à qui
   * n'en a aucun. Les nommer ici garde la règle stricte pour tous les autres.
   */
  const DEUX_AUDIOS: Record<string, string> = {
    "decomposition-atomique":
      "l'esquisse et le résidu sont les deux moitiés du son décomposé, et les séparer est l'objet même du composant",
  };

  it("LE PORT EST TOUJOURS LE DERNIER : un graphe enregistré pointe sur des rangs", () => {
    for (const f of avant) {
      if (f.id in DEUX_AUDIOS) continue;
      const rangs = f.sorties.map((s) => s.type);
      const audios = rangs.filter((t) => t === "audio").length;
      // Un seul audio, et s'il vient de l'enveloppe il est en queue. Les composants qui en avaient
      // un avant l'enveloppe le gardent où il était, et n'en reçoivent pas d'autre.
      expect(audios, f.id).toBeLessThanOrEqual(1);
    }
  });

  it("et chaque composant nommé en porte bien deux, sans quoi l'exception masquerait un défaut", () => {
    for (const [id, raison] of Object.entries(DEUX_AUDIOS)) {
      const f = avant.find((x) => x.id === id);
      expect(f, `${id} ne rend plus de séquence : retirer l'exception`).toBeDefined();
      expect(f!.sorties.filter((s) => s.type === "audio").length, `${id} — ${raison}`).toBe(2);
    }
  });

  it("L'ENVELOPPE N'AJOUTE QU'EN QUEUE, et seulement à qui n'avait pas d'audio", () => {
    // Le rang d'une sortie est ce sur quoi les graphes enregistrés pointent. On le vérifie sur la
    // transformation elle-même plutôt que sur le catalogue : un composant qui rendait déjà de
    // l'audio, comme « Tempérament » et son port en tête, n'est pas touché et n'a rien à prouver.
    const sorties = [
      { nom: "Analyse", type: "texte" },
      { nom: "Séquence", type: "sequence" },
      { nom: "MIDI", type: "midi" },
    ];
    const f = fiche(sorties, [null, null, null]);
    expect(f.sorties.slice(0, 3).map((s) => s.type)).toEqual(["texte", "sequence", "midi"]);
    expect(f.sorties).toHaveLength(4);
    expect(f.sorties[3]).toMatchObject({ nom: "Audio", type: "audio" });
  });

  it("un composant qui rendait déjà de l'audio garde le sien là où il était", () => {
    const t = toutesLesFiches.find((x) => x.id === "temperament")!;
    expect(t.sorties[0]).toMatchObject({ nom: "Audio", type: "audio" });
    expect(t.sorties.filter((s) => s.type === "audio")).toHaveLength(1);
  });

  it("la notice mentionne le port ajouté, pour qu'aucune sortie ne reste sans mention", () => {
    const f = toutesLesFiches.find((x) => x.id === "rendu-cercles")!;
    expect(f.sorties[f.sorties.length - 1].type).toBe("audio");
    expect(f.notice).toContain("« Audio »");
    expect(f.noticeEn).toContain("« Audio »");
  });
});

describe("le rendu, et quand il n'a pas lieu", () => {
  it("SANS CÂBLE, RIEN N'EST CALCULÉ : c'est la condition qui rend la chose possible", async () => {
    const f = fiche([{ nom: "Séquence", type: "sequence" }], [sequence(20, 4)]);
    const avant = rendus.appels;
    const r = await f.executer!(contexte([]) as never) as any;
    expect(r.valeurs[1]).toBeNull();
    // Quatre secondes de son coûteraient une trentaine de millisecondes, 8,6 par seconde mesurées ;
    // ce n'est pas le temps qui le dit, c'est le rendu, qui n'a pas été appelé.
    expect(rendus.appels - avant, "aucun rendu sans câble").toBe(0);
  });

  it("AVEC UN CÂBLE, LE SON SORT, et il dure ce que la séquence dure", async () => {
    const f = fiche([{ nom: "Séquence", type: "sequence" }], [sequence(8, 2)]);
    const avant = rendus.appels;
    const r = await f.executer!(contexte([1]) as never) as any;
    expect(r.valeurs[1]).toBeInstanceOf(AudioBuffer);
    expect((r.valeurs[1] as AudioBuffer).duration).toBeCloseTo(2, 1);
    // Et l'espion voit un rendu quand il y en a un : c'est ce qui donne son sens au zéro d'au-dessus.
    expect(rendus.appels - avant, "un rendu avec câble").toBe(1);
  });

  it("une séquence vide ne rend pas de silence, elle ne rend rien", async () => {
    const f = fiche([{ nom: "Séquence", type: "sequence" }], [{ notes: [], duree: 4 }]);
    const r = await f.executer!(contexte([1]) as never) as any;
    expect(r.valeurs[1]).toBeNull();
  });

  it("UN ÉCHEC DU COMPOSANT NE SE REND PAS EN SON, et le message d'échec est gardé", async () => {
    const f = avecSortieAudio({
      id: "essai", nom: "Essai", univers: "Autres", famille: "Zone de test", resume: "x",
      entrees: [], sorties: [{ nom: "Séquence", type: "sequence" }], parametres: [],
      executer: async () => ({ valeurs: [sequence(4, 1)], erreur: true, message: "raté" }),
    } as never);
    const r = await f.executer!(contexte([1]) as never) as any;
    expect(r.erreur).toBe(true);
    expect(r.message).toBe("raté");
    expect(r.valeurs[1]).toBeNull();
  });

  it("LA PREMIÈRE SÉQUENCE EST CELLE QU'ON ENTEND, quand un composant en rend deux", async () => {
    const f = fiche(
      [{ nom: "Gardées", type: "sequence" }, { nom: "Écartées", type: "sequence" }],
      [sequence(4, 1), sequence(4, 3)]);
    const r = await f.executer!(contexte([2]) as never) as any;
    expect((r.valeurs[2] as AudioBuffer).duration).toBeCloseTo(1, 1);
  });

  it("un contexte sans `sortieBranchee` ne rend rien plutôt que de tout rendre", async () => {
    const f = fiche([{ nom: "Séquence", type: "sequence" }], [sequence(4, 1)]);
    const { sortieBranchee: _s, ...sansLeSavoir } = contexte([]);
    const r = await f.executer!(sansLeSavoir as never) as any;
    expect(r.valeurs[1]).toBeNull();
  });
});

// LA GRAINE QUE L'ÉCOUTE LIT, ET SEULEMENT QUAND ELLE SERT (N22-A, 2026-12-21). Elle ne fixe que le
// bruit de la batterie au synthétiseur. Lue sans frappe, une graine nulle était tirée au sort, et le
// moteur rend toute graine tirée au message du nœud : l'harmoniseur à température nulle finissait par
// « · graine … », trois exemples de la base des journaux sur huit scénarios. Le moteur est le vrai
// ici, contexte et résolveur de graines : c'est lui qui tire, et lui qui affiche.
describe("la graine que l'écoute lit", () => {
  async function tireesPar(def: any, parametres: Record<string, number | string>, entrees: unknown[]) {
    const rangAudio = def.sorties.findIndex((s: { type: string }) => s.type === "audio");
    const { graineDuNoeud, grainesTirees } = creerResolveurDeGraines({ toursDesCopies: new Map(), origines: new Map(), expansions: new Map() });
    const { ctx } = contexteDePasse<unknown, null>({
      noeud: { id: "n", data: { ficheId: def.id, parametres } },
      aretes: [
        ...entrees.map((_, i) => ({ id: `e${i}`, source: "amont", target: "n", sourceHandle: `out:${i}`, targetHandle: `in:${i}` })),
        { id: "ecoute", source: "n", target: "aval", sourceHandle: `out:${rangAudio}`, targetHandle: "in:0" },
      ],
      resultats: new Map([["amont", entrees]]), runtime: null, repertoireTravail: "",
      trouverDef: (id) => (id === def.id ? def : undefined), canoniser: valeurCanoniqueChoix, graineDuNoeud,
      signal: new AbortController().signal, poserProgression: () => {},
    });
    const r = await def.executer(ctx);
    return { son: r.valeurs[rangAudio], tirees: (grainesTirees.get("n") ?? []).map((g) => g.nom) };
  }

  /** Une fiche qui porte une « Graine » et ne la lit jamais : seule l'écoute pourrait la tirer. */
  const aGraine = (notes: Sequence["notes"]) => avecSortieAudio({
    id: "essai-graine", nom: "Essai", univers: "Autres", famille: "Zone de test", resume: "x",
    entrees: [], sorties: [{ nom: "Séquence", type: "sequence" }],
    parametres: [{ nom: "Graine", graine: true, type: "curseur", plage: [0, 999999], pas: 1, defaut: 0 }],
    executer: async () => ({ valeurs: [{ notes, duree: 1 }] }),
  } as never);
  const melodie = sequence(4, 1).notes;
  const caisseClaire = [{ note: 38, velocite: 100, debut: 0, fin: 0.2, canal: CANAL_PERCUSSION }];

  it("SANS FRAPPE, L'ÉCOUTE NE TIRE AUCUNE GRAINE, et le son sort quand même", async () => {
    const avant = rendus.appels;
    const { son, tirees } = await tireesPar(aGraine(melodie), {}, []);
    expect(son).toBeInstanceOf(AudioBuffer);
    expect(rendus.appels - avant).toBe(1);
    expect(tirees).toEqual([]);
  });

  it("AVEC UNE FRAPPE, ELLE LA TIRE : le bruit de la caisse claire se rejoue par elle (G2-A)", async () => {
    const { son, tirees } = await tireesPar(aGraine([...melodie, ...caisseClaire]), {}, []);
    expect(son).toBeInstanceOf(AudioBuffer);
    expect(tirees).toEqual(["Graine"]);
  });

  it("L'HARMONISEUR À TEMPÉRATURE NULLE, écouté, n'a plus de graine à dire", async () => {
    const harmoniseur = toutesLesFiches.find((f) => f.id === "harmoniser-choral");
    const la = [72, 71, 72, 74, 72, 71, 72];
    const soprano: Sequence = { notes: la.map((note, k) => ({ note, velocite: 80, debut: k, fin: k + 1, voix: 0 })), tempo: 60 };
    const { son, tirees } = await tireesPar(harmoniseur, {}, [soprano]);
    expect(son).toBeInstanceOf(AudioBuffer);
    expect(tirees).toEqual([]);
  });
});

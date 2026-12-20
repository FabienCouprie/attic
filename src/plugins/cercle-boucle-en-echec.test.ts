// plugins/cercle-boucle-en-echec.test.ts — Une passe échoue dans une boucle par cercle, menée par le vrai moteur.
//
// MESURÉ LE 2026-12-20, trois rotations d'une place : la dernière en échec, la fin rendait `null` sans un mot et les
// deux cercles réussis étaient perdus ; celle du milieu en échec, la fin annonçait « 2 variations » sans nommer la
// manquante, et les deux cercles étaient les mêmes, la chaîne étant repartie du cercle d'entrée.
//
// CETTE BOUCLE RÉINJECTE, et c'est ce qui la sépare de celles de `fins-de-boucle-en-echec.test.ts` : la passe qui
// suit un échec repart du dernier cercle réussi (décision de Fabien, 2026-12-20).
//
// LES GRAPHES SANS ÉCHEC SONT TENUS TOUR PAR TOUR, cercles et messages : ce sont ceux que rendait le code d'avant la
// correction, relevés sur lui.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registre } from "../audio/adaptateur";
import { enSuite, type Cercle } from "../audio/cercle";
import { ctxDEssai } from "../core/contexte-essai";
import type { AreteG, NoeudG } from "../core/meta";
import { francais, virguleDecimale } from "../docs/detecteur-francais";
import { valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { publierBoucle, recoltePrecedentePour, type BoucleCourante } from "./boucleSequencesGlobal";
import { toutesLesFiches } from "./catalogue-pret";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });

/** Un tour vu par un nœud : son message, et les places de chaque cercle qu'il a rendu. */
type Tour = [message: string, cercles: number[][]];

/** Mène le graphe entier ; « source > cible » arrive sur la première entrée, « source > cible:1 » sur la deuxième. */
async function mener(noeuds: NoeudG[], cables: string[]) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  const aretes: AreteG[] = cables.map((c) => {
    const [source, cible] = c.split(" > ");
    const [target, port = "0"] = cible.split(":");
    return { id: c, source, target, sourceHandle: "out:0", targetHandle: `in:${port}` };
  });
  let rendus = new Map<string, { valeurs?: unknown[]; message?: string }>();
  const statuts = new Map<string, string>();
  const passes: (typeof rendus)[] = [];
  const m = creerMoteur({
    questions: {
      graphe: () => ({ noeuds, aretes, metas: [] }) as never, priorite: () => null, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
      noeudsVisibles: () => noeuds as never, economieMemoire: () => true, demande: () => ({ t: (c: string) => c, repertoire: "" }) as never,
    },
    recepteur: (e) => {
      if (e.genre === "statut") statuts.set(e.id, e.statut);
      if (e.genre !== "bilan") return;
      // UN NŒUD QUE LA PASSE N'A PAS LANCÉ N'A PAS DE RÉSULTAT : garder le précédent cacherait la perte.
      rendus = new Map([...e.rendus] as never);
      passes.push(rendus);
    },
    audio: async () => new OfflineAudioContext(1, 1, 44100) as never, canoniser: valeurCanoniqueChoix,
  });
  const lancer = () => m.envoyer({ genre: "lancer" } as never);
  await lancer();
  const lire = (r: typeof rendus, id: string): Tour =>
    [r.get(id)?.message ?? "", enSuite(r.get(id)?.valeurs?.[0]).map((c) => c.sommets.map((s) => s.position))];
  return {
    relancer: lancer, erreur: (id: string) => statuts.get(id) === "erreur",
    fin: (id = "f") => lire(rendus, id), tours: (id = "f") => passes.map((r) => lire(r, id)),
  };
}

/** Fait échouer « Tourner un cercle » aux appels donnés, comptés à partir de 1. */
function perturber(...echecs: number[]) {
  const fiche = toutesLesFiches.find((x) => x.id === "cercle-tourner")!;
  const vrai = fiche.executer;
  let k = 0;
  vi.spyOn(fiche, "executer").mockImplementation(async (ctx) =>
    (echecs.includes(++k) ? { valeurs: [null], erreur: true, message: "panne" } : vrai(ctx)));
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); publierBoucle(null); });

/** Cinq attaques sur seize places : 0, 3, 6, 10 et 12. */
const source = (id = "s", motif = "1001001000101000") => n(id, "cercle-rythmique", { Rythme: "libre", Motif: motif });
const debut = (id: string, variations: number) => n(id, "cercle-boucle-debut", { Variations: variations });
const tourner = (id = "t") => n(id, "cercle-tourner", { Pas: "1" });
const fin = (id = "f") => n(id, "cercle-boucle-fin");

/** Le cercle de la source, tourné de `k` places. */
const R = (k: number) => [0, 3, 6, 10, 12].map((p) => (p + k) % 16).sort((a, b) => a - b);
/** Le second cercle, quatre attaques sur douze places, tourné de `k` places. */
const Q = (k: number) => [0, 3, 6, 9].map((p) => (p + k) % 12).sort((a, b) => a - b);

const boucle = (variations = 3) =>
  mener([source(), debut("d", variations), tourner(), fin()], ["s > d", "d > t", "t > f"]);
/** La même, sur une suite de deux cercles de seize et de douze places : chaque passe en verse deux. */
const boucleDeDeux = (variations = 3) =>
  mener([source(), source("s2", "100100100100"), n("j", "cercle-jointure"), debut("d", variations), tourner(), fin()],
    ["s > j", "s2 > j:1", "j > d", "d > t", "t > f"]);
/** Deux variations de deux variations : la boucle du dedans tourne d'une place à chaque passe. */
const boucleDeBoucles = () =>
  mener([source(), debut("d", 2), debut("dd", 2), tourner(), fin("ff"), fin()], ["s > d", "d > dd", "dd > t", "t > ff", "ff > f"]);

describe("sans échec, rien ne change, tour après tour", () => {
  it("UNE BOUCLE SEULE rend le cercle de chaque passe, puis la suite", async () => {
    expect(R(1)).toEqual([1, 4, 7, 11, 13]);
    const r = await boucle();
    expect(r.tours()).toEqual([["passe 1/3", [R(1)]], ["passe 2/3", [R(2)]], ["3 variations · 16 places", [R(1), R(2), R(3)]]]);
    expect(r.tours("d")).toEqual([
      ["variation 1/3 · 5 attaques · 16 places", [R(0)]], ["variation 2/3 · 5 attaques · 16 places", [R(1)]],
      ["variation 3/3 · 5 attaques · 16 places", [R(2)]]]);
    expect((await boucle(1)).tours()).toEqual([["1 variations · 16 places", [R(1)]]]);
  });

  it("UNE PASSE QUI VERSE DEUX CERCLES les compte tous les deux", async () => {
    expect((await boucleDeDeux()).tours()).toEqual([["passe 1/3", [R(1), Q(1)]], ["passe 2/3", [R(2), Q(2)]],
      ["6 variations · 16 / 12 places", [R(1), Q(1), R(2), Q(2), R(3), Q(3)]]]);
  });

  it("EMBOÎTÉES, la fin du dehors réunit à chaque tour du dedans, dès sa dernière variation", async () => {
    const r = await boucleDeBoucles();
    expect(r.tours("ff").map((t) => t[0])).toEqual(["passe 1/2", "2 variations · 16 places", "passe 1/2", "4 variations · 16 places"]);
    expect(r.tours()).toEqual([["passe 1/2", [R(1)]], ["passe 1/2", [R(1), R(2)]],
      ["4 variations · 16 places", [R(1), R(2), R(2), R(3)]], ["6 variations · 16 places", [R(1), R(2), R(2), R(3), R(3), R(4)]]]);
  });

  it("HORS D'UNE BOUCLE, la fin laisse passer ce qu'elle reçoit", async () => {
    expect((await mener([source(), fin()], ["s > f"])).tours()).toEqual([["aucune boucle ouverte, laissé tel quel", [R(0)]]]);
  });
});

describe("une passe échoue", () => {
  for (const manque of [1, 2, 3]) {
    it(`LA VARIATION ${manque} SUR 3 : les deux autres sont rendues et se suivent, et le message la nomme`, async () => {
      perturber(manque);
      const r = await boucle();
      expect(r.erreur("f")).toBe(false);
      // Trois rotations dont une manque en font deux de suite : jamais deux fois le même cercle.
      expect(r.fin()).toEqual([`2/3 variations · 16 places · sans résultat : variation ${manque}`, [R(1), R(2)]]);
      if (manque < 3) expect(r.tours()[manque - 1]).toEqual([`passe ${manque}/3 · rien reçu`, []]);
    });
  }

  it("DEUX PASSES DE SUITE : la reprise remonte au dernier cercle réussi, et non au cercle d'entrée", async () => {
    perturber(2, 3);
    const r = await boucle(5);
    expect(r.tours("d").map((t) => t[1])).toEqual([[R(0)], [R(1)], [R(1)], [R(1)], [R(2)]]);
    expect(r.fin()).toEqual(["3/5 variations · 16 places · sans résultat : variation 2, variation 3", [R(1), R(2), R(3)]]);
  });

  it("DES ÉCHECS QUE COUPE UNE PASSE RÉUSSIE : la plage s'arrête à elle", async () => {
    perturber(2, 4, 5, 6);
    expect((await boucle(7)).fin()).toEqual(["3/7 variations · 16 places · sans résultat : variation 2, variations 4 à 6", [R(1), R(2), R(3)]]);
  });

  it("TOUTES LES PASSES : la fin le dit et ne rend rien", async () => {
    perturber(1, 2, 3);
    const r = await boucle();
    expect([r.erreur("f"), r.fin()]).toEqual([true, ["Toutes les passes sont revenues vides.", []]]);
  });

  it("UNE PASSE QUI AURAIT VERSÉ DEUX CERCLES : le message compte les cercles et les passes à part", async () => {
    perturber(2);
    expect((await boucleDeDeux()).fin()).toEqual(["4 variations en 2/3 passes · 16 / 12 places · sans résultat : passe 2", [R(1), Q(1), R(2), Q(2)]]);
  });

  it("UNE PASSE DU DEDANS : la boucle du dehors garde tout le reste", async () => {
    perturber(2);
    const r = await boucleDeBoucles();
    expect(r.tours("ff")[1]).toEqual(["1/2 variations · 16 places · sans résultat : variation 2", [R(1)]]);
    expect(r.fin()).toEqual(["3 variations · 16 places", [R(1), R(2), R(3)]]);
  });

  it("UN ÉCHEC APRÈS LA BOUCLE DU DEDANS : le morceau d'un tour ne passe pas pour la variation entière", async () => {
    // « Tourner » suit la fin du dedans : à la seconde variation, il a déjà rendu un cercle quand il échoue.
    perturber(4);
    const r = await mener([source(), debut("d", 2), debut("dd", 2), fin("ff"), tourner(), fin()], ["s > d", "d > dd", "dd > ff", "ff > t", "t > f"]);
    expect(r.fin()).toEqual(["2 variations en 1/2 passes · 16 places · sans résultat : passe 2", [R(1), R(1)]]);
  });

  it("UN ÉCHEC QUI NE DOIT RIEN À UNE PANNE SIMULÉE, et qui revient à chaque passe : la plage est nommée d'un coup", async () => {
    // Chaque passe allonge le cercle de huit places puis le superpose à seize autres : seize, puis quarante-huit. À la
    // troisième, la grille commune passerait le maximum, et toutes les suivantes repartent du même cercle.
    const r = await mener([
      source("s", "10010010"), source("huit", "10000000"), source("seize"), debut("d", 6),
      n("j", "cercle-jointure", { Assemblage: "cycle" }), n("m", "cercle-melangeur"), fin(),
    ], ["s > d", "d > j", "huit > j:1", "j > m", "seize > m", "m > f"]);
    expect(r.erreur("m")).toBe(true);
    expect(r.fin()[0]).toBe("2/6 variations · 16 / 48 places · sans résultat : variations 3 à 6");
    expect(r.fin()[1].map((c) => c.length)).toEqual([6, 11]);
  });

  it("RELANCÉ SANS LA PANNE, le graphe rend la suite entière", async () => {
    perturber(3);
    const r = await boucle();
    expect(r.fin()[1]).toHaveLength(2);
    await r.relancer();
    expect(r.fin()).toEqual(["3 variations · 16 places", [R(1), R(2), R(3)]]);
  });
});

describe("l'état de la boucle", () => {
  const cercle = (position: number): Cercle => ({ positions: 16, sorte: "percussion", sommets: [{ position, valeur: 36 }] });
  const etat = (plus: Partial<BoucleCourante>): BoucleCourante => ({ debutId: "d", finsIds: ["f"], index: 0, morceaux: [null, null, null, null], recoltes: new Map(), ...plus });

  it("DE DEUX FINS, la passe la plus proche répond d'abord, quelle que soit la fin", () => {
    publierBoucle(etat({ finsIds: ["f", "g"], index: 3, recoltes: new Map([["f", [cercle(1), null, null]], ["g", [cercle(5), cercle(6), null]]]) }));
    expect(recoltePrecedentePour("d")).toEqual(cercle(6));
    publierBoucle(etat({ finsIds: ["f", "g"], index: 1, recoltes: new Map([["f", [cercle(1)]], ["g", [cercle(5)]]]) }));
    expect(recoltePrecedentePour("d")).toEqual(cercle(1));
    publierBoucle(etat({ index: 2, recoltes: new Map([["f", [null, null]]]) }));
    expect(recoltePrecedentePour("d")).toBeNull();
  });

  it("LA BORNE DE PASSES ATTEINTE, la fin rend ce qui est fait et dit le nombre demandé", async () => {
    // À 300 variations, les 256 passes accordées rendaient « passe 256/300 » et le seul cercle de la dernière.
    const b = etat({ morceaux: [null, null, null] });
    publierBoucle(b);
    const laFin = toutesLesFiches.find((x) => x.id === "cercle-boucle-fin")!;
    await laFin.executer(ctxDEssai([cercle(1)], {}, { id: "f" }) as never);
    Object.assign(b, { index: 1, derniere: true });
    const r = await laFin.executer(ctxDEssai([cercle(2)], {}, { id: "f" }) as never);
    expect([r.message, r.valeurs[0]]).toEqual(["2/3 variations · 16 places", [cercle(1), cercle(2)]]);
  });
});

describe("dans l'interface anglaise", () => {
  it("AUCUN MESSAGE NE RESTE EN FRANÇAIS", async () => {
    vi.stubGlobal("localStorage", { getItem: (c: string) => (c === "attic-lang" ? "en" : null), setItem: () => {} });
    perturber(2, 3, 4);
    const r = await boucle(5);
    vi.restoreAllMocks();
    perturber(2);
    const deux = await boucleDeDeux();
    expect([r.fin()[0], r.tours()[1][0], deux.fin()[0]]).toEqual([
      "2/5 variations · 16 positions · no result: variations 2 to 4", "pass 2/5 · nothing received",
      "4 variations in 2/3 passes · 16 / 12 positions · no result: pass 2"]);
    expect([...r.tours(), ...deux.tours()].map((t) => t[0]).filter((x) => !x || francais(x) || virguleDecimale(x))).toEqual([]);
  });
});

// plugins/fins-de-boucle-en-echec.test.ts — Une passe échoue dans une boucle par voix ou par créneau, menée par le vrai moteur.
//
// MESURÉ LE 2026-12-19, trois passes, la chaîne contenant « Formule sur séquence » : la dernière en échec, la fin
// rendait `null` sans un mot et les deux passes réussies étaient perdues ; celle du milieu en échec, la fin
// annonçait « 2 voix réunies » sans dire laquelle manquait.
//
// LES GRAPHES SANS ÉCHEC SONT TENUS AU MOT PRÈS : leurs notes, leurs voix, leur durée et leur message sont ceux que
// rendait le code d'avant la correction, relevés sur lui.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registre } from "../audio/adaptateur";
import type { Sequence } from "../audio/sequence";
import type { AreteG, NoeudG } from "../core/meta";
import { francais, virguleDecimale } from "../docs/detecteur-francais";
import { valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { toutesLesFiches } from "./catalogue-pret";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });

/** Mène le graphe entier ; chaque câble « source > cible » relie les premières sortie et entrée, toutes de séquence ici. */
async function mener(noeuds: NoeudG[], cables: string[]) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  const aretes: AreteG[] = cables.map((c) => {
    const [source, target] = c.split(" > ");
    return { id: c, source, target, sourceHandle: "out:0", targetHandle: "in:0" };
  });
  const rendus = new Map<string, { valeurs?: unknown[]; message?: string }>();
  const statuts = new Map<string, string>();
  const dits = new Map<string, string[]>();
  const m = creerMoteur({
    questions: {
      graphe: () => ({ noeuds, aretes, metas: [] }) as never, priorite: () => null, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
      noeudsVisibles: () => noeuds as never, economieMemoire: () => true, demande: () => ({ t: (c: string) => c, repertoire: "" }) as never,
    },
    recepteur: (e) => {
      if (e.genre === "statut") statuts.set(e.id, e.statut);
      if (e.genre !== "bilan") return;
      // UN NŒUD QUE LA PASSE N'A PAS LANCÉ N'A PLUS DE RÉSULTAT : garder le précédent cacherait la perte.
      rendus.clear();
      for (const [id, r] of e.rendus) {
        rendus.set(id, r as never);
        dits.set(id, [...(dits.get(id) ?? []), (r as { message?: string }).message ?? ""]);
      }
    },
    audio: async () => new OfflineAudioContext(1, 1, 44100) as never, canoniser: valeurCanoniqueChoix,
  });
  const lancer = () => m.envoyer({ genre: "lancer" } as never);
  await lancer();
  return {
    relancer: lancer, valeur: (id: string) => (rendus.get(id)?.valeurs?.[0] ?? null) as Sequence | null,
    message: (id: string) => rendus.get(id)?.message ?? "", erreur: (id: string) => statuts.get(id) === "erreur", dits: (id: string) => dits.get(id) ?? [],
  };
}

const VIDE: Sequence = { notes: [], tempo: 120 };
/** Fait échouer « Formule sur séquence » aux appels donnés, comptés à partir de 1, et lui fait rendre `rendus` aux siens. */
function perturber(echecs: number[], rendus: Record<number, Sequence> = {}) {
  const fiche = toutesLesFiches.find((x) => x.id === "formule-sequence")!;
  const vrai = fiche.executer;
  let k = 0;
  vi.spyOn(fiche, "executer").mockImplementation(async (ctx) => {
    k++;
    if (echecs.includes(k)) return { valeurs: [null, null], erreur: true, message: "panne" };
    return rendus[k] ? { valeurs: [rendus[k], ""] } : vrai(ctx);
  });
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** Trois voix sans nom, de deux notes chacune, une par octave. */
function polyphonie(): NoeudG {
  const notes = [72, 60, 48].flatMap((h, voix) => [0, 0.5].map((debut, i) => ({ note: h + 2 * i, velocite: 90, debut, fin: debut + 0.5, voix })));
  const seq: Sequence = { notes, tempo: 120, duree: 1 };
  const fiche = toutesLesFiches.find((x) => x.id === "rythme-sur-hauteurs")!;
  vi.spyOn(fiche, "executer").mockImplementation(async () => ({ valeurs: fiche.sorties.map((s) => (s.type === "sequence" ? seq : null)) }));
  return n("s", "rythme-sur-hauteurs");
}
const creneaux = (id: string, combien: number, departs: string, r = {}) => n(id, "boucle-creneau-debut", { Créneaux: combien, Départs: departs, Durées: "1", ...r });
const formule = (id: string, hauteur = "note + 1") => n(id, "formule-sequence", { Hauteur: hauteur });

const parVoix = () =>
  mener([polyphonie(), n("d", "boucle-voix-debut"), formule("t"), n("f", "boucle-voix-fin")], ["s > d", "d > t", "t > f"]);
const parCreneau = (r: Record<string, unknown> = {}) =>
  mener([creneaux("d", 3, "0 2 4"), formule("t", "note + i"), n("f", "boucle-creneau-fin", { "Contenu compté depuis": "piece", ...r })], ["d > t", "t > f"]);

const ms = (x: number) => Math.round(x * 1000) / 1000;
/** [hauteur, début, fin, voix] de chaque note. */
const notesDe = (s: Sequence | null) => (s?.notes ?? []).map((x) => [x.note, ms(x.debut), ms(x.fin), x.voix ?? null]);
const voixDe = (s: Sequence | null) => (s?.voix ?? []).map((v) => [v.numero, v.nom]);

describe("sans échec, rien ne change", () => {
  it("LA BOUCLE PAR VOIX rend les mêmes notes, les mêmes voix, la même durée et le même message", async () => {
    const r = await parVoix();
    expect(notesDe(r.valeur("f"))).toEqual([[73, 0, 0.5, 0], [61, 0, 0.5, 1], [49, 0, 0.5, 2], [75, 0.5, 1, 0], [63, 0.5, 1, 1], [51, 0.5, 1, 2]]);
    expect(voixDe(r.valeur("f"))).toEqual([[0, "Voix 1"], [1, "Voix 2"], [2, "Voix 3"]]);
    expect([r.valeur("f")!.duree, r.valeur("f")!.tempo]).toEqual([1, 120]);
    expect(r.dits("f")).toEqual(["passe 1/3", "passe 2/3", "3 voix réunies · 6 notes · 1.00 s"]);
  });

  it("LA BOUCLE PAR CRÉNEAU aussi, en voix ou fondue", async () => {
    const r = await parCreneau({ "Une voix par créneau": "oui" });
    expect(notesDe(r.valeur("f"))).toEqual([[60, 0, 1, 0], [60, 2, 3, 1], [60, 4, 5, 2]]);
    expect(voixDe(r.valeur("f"))).toEqual([[0, "Créneau 1"], [1, "Créneau 2"], [2, "Créneau 3"]]);
    expect([r.valeur("f")!.duree, r.valeur("f")!.tempo]).toEqual([5, 120]);
    expect(r.dits("f")).toEqual(["passe 1/3", "passe 2/3", "3 créneaux remplis · 3 notes · 5.00 s · comptés depuis le début de la pièce"]);
    const fondue = await parCreneau({ "Contenu compté depuis": "creneau" });
    expect(notesDe(fondue.valeur("f"))).toEqual([[60, 0, 1, null], [60, 2.667, 3, null], [60, 4.8, 5, null]]);
    expect(fondue.message("f")).toBe("3 créneaux remplis · 3 notes · 5.00 s · 2 pliés");
  });

  it("EMBOÎTÉES, la fin du dehors réunit à chaque tour du dedans, dès son dernier morceau", async () => {
    // Ce que l'aval montre entre deux tours en dépend. Trouvé le 2026-12-20 par `journal-de-passe.spec.ts` : la fin
    // attendait le dernier tour du dedans, et disait « passe 2/2 » à la place. Le résultat final était le même.
    const r = await mener([creneaux("d", 2, "0 3"), polyphonie(), n("dv", "boucle-voix-debut"), n("fv", "boucle-voix-fin"), n("f", "boucle-creneau-fin")],
      ["s > dv", "dv > fv", "fv > f"]);
    expect(r.dits("f")).toEqual(["passe 1/2", "passe 1/2", "passe 1/2",
      "2 créneaux remplis · 8 notes · 4.00 s", "2 créneaux remplis · 8 notes · 4.00 s", "2 créneaux remplis · 12 notes · 4.00 s"]);
    vi.restoreAllMocks();
    const v = await mener([polyphonie(), n("dv", "boucle-voix-debut"), creneaux("d", 2, "0 3"), n("f", "boucle-creneau-fin"), n("r", "reunir-voix"), n("fv", "boucle-voix-fin")],
      ["s > dv", "d > f", "dv > r", "f > r", "r > fv"]);
    expect(v.dits("fv")).toEqual(["passe 1/3", "passe 1/3", "passe 2/3", "passe 2/3",
      "3 voix réunies · 11 notes · 4.00 s", "3 voix réunies · 12 notes · 4.00 s"]);
  });

  it("UNE PASSE VIDE, ou une boucle d'une seule passe, garde son message, et les voix leurs noms", async () => {
    perturber([], { 2: VIDE });
    const v = await parVoix();
    expect(v.message("f")).toBe("2 voix réunies · 4 notes · 1.00 s");
    expect(voixDe(v.valeur("f"))).toEqual([[0, "Voix 1"], [1, "Voix 2"]]);
    vi.restoreAllMocks();
    perturber([], { 2: VIDE });
    expect((await parCreneau()).message("f")).toBe("2 créneaux remplis · 2 notes · 5.00 s · comptés depuis le début de la pièce");
    vi.restoreAllMocks();
    const seule = await mener([creneaux("d", 1, "0"), n("dv", "boucle-voix-debut"), n("fv", "boucle-voix-fin"), n("f", "boucle-creneau-fin")], ["d > dv", "dv > fv", "fv > f"]);
    expect([seule.message("fv"), seule.message("f")]).toEqual(["1 voix réunies · 1 notes · 1.00 s", "1 créneaux remplis · 1 notes · 1.00 s"]);
  });
});

describe("une passe échoue", () => {
  for (const manque of [1, 2, 3]) {
    const reste = [1, 2, 3].filter((k) => k !== manque);

    it(`LA VOIX ${manque} : les deux autres sont réunies, et le message la nomme`, async () => {
      perturber([manque]);
      const r = await parVoix();
      expect(r.erreur("f")).toBe(false);
      expect(notesDe(r.valeur("f")).map((x) => x[0])).toEqual([...reste.map((k) => [73, 61, 49][k - 1]), ...reste.map((k) => [75, 63, 51][k - 1])]);
      // Chacune garde son nom, et les numéros se suivent sans trou.
      expect(voixDe(r.valeur("f"))).toEqual(reste.map((k, i) => [i, `Voix ${k}`]));
      expect([r.valeur("f")!.duree, r.valeur("f")!.tempo]).toEqual([1, 120]);
      expect(r.message("f")).toBe(`2/3 voix réunies · 4 notes · 1.00 s · sans résultat : voix ${manque}`);
    });

    it(`LE CRÉNEAU ${manque} : les deux autres restent à leur place, et le message le nomme`, async () => {
      perturber([manque]);
      const r = await parCreneau({ "Une voix par créneau": "oui" });
      expect(r.erreur("f")).toBe(false);
      expect(notesDe(r.valeur("f")).map((x) => x.slice(0, 3))).toEqual(reste.map((k) => [60, 2 * (k - 1), 2 * (k - 1) + 1]));
      expect(voixDe(r.valeur("f")).map((v) => v[1])).toEqual(reste.map((k) => `Créneau ${k}`));
      expect(r.message("f")).toMatch(/^2\/3 créneaux remplis · 2 notes · /);
      expect(r.message("f")).toMatch(new RegExp(`· sans résultat : créneau ${manque}$`));
    });
  }

  it("TOUTES LES PASSES : la fin le dit et ne rend rien", async () => {
    for (const boucle of [parVoix, parCreneau]) {
      vi.restoreAllMocks();
      perturber([1, 2, 3]);
      const r = await boucle();
      expect([r.erreur("f"), r.valeur("f"), r.message("f")]).toEqual([true, null, "Toutes les passes sont revenues vides."]);
    }
  });

  it("UN ÉCHEC ET UNE PASSE VIDE : chacune est nommée pour ce qu'elle est", async () => {
    perturber([3], { 1: VIDE });
    const v = await parVoix();
    expect(v.message("f")).toBe("1/3 voix réunies · 2 notes · 1.00 s · rien à jouer : voix 1 · sans résultat : voix 3");
    expect(voixDe(v.valeur("f"))).toEqual([[0, "Voix 2"]]);
    vi.restoreAllMocks();
    perturber([3], { 1: VIDE });
    expect((await parCreneau()).message("f")).toMatch(/^1\/3 créneaux remplis · 1 notes · .* · rien à jouer : créneau 1 · sans résultat : créneau 3$/);
  });

  it("UNE PASSE QUI REND DEUX VOIX, ou une voix nommée, garde les noms qu'elle aurait sans l'échec", async () => {
    const note = (note: number, voix: number) => ({ note, velocite: 90, debut: 0, fin: 1, voix });
    const deux: Sequence = { notes: [note(60, 0), note(64, 1)], tempo: 120 };
    const nommee: Sequence = { notes: [note(50, 0)], tempo: 120, titre: "Basse" };
    for (const [echecs, rendus, noms] of [
      [[], { 1: deux }, ["Voix 1", "Voix 2", "Voix 3", "Voix 4"]], [[2], { 1: deux }, ["Voix 1", "Voix 2", "Voix 4"]],
      [[2], { 3: nommee }, ["Voix 1", "Basse"]],
    ] as [number[], Record<number, Sequence>, string[]][]) {
      vi.restoreAllMocks();
      perturber(echecs, rendus);
      expect(voixDe((await parVoix()).valeur("f"))).toEqual(noms.map((nom, i) => [i, nom]));
    }
  });

  it("UNE PASSE DU DEDANS : la réunion du dehors garde tout le reste", async () => {
    // Deux créneaux de trois voix ; la formule échoue à la dernière voix du dernier créneau.
    perturber([6]);
    const r = await mener([creneaux("d", 2, "0 3"), polyphonie(), n("dv", "boucle-voix-debut"), formule("t"), n("fv", "boucle-voix-fin"), n("f", "boucle-creneau-fin")],
      ["s > dv", "dv > t", "t > fv", "fv > f"]);
    expect(r.message("fv")).toBe("2/3 voix réunies · 4 notes · 1.00 s · sans résultat : voix 3");
    expect(r.message("f")).toBe("2 créneaux remplis · 10 notes · 4.00 s");
  });

  it("UN ÉCHEC APRÈS LA BOUCLE DU DEDANS : le morceau d'une voix ne passe pas pour le créneau entier", async () => {
    // La formule suit la fin par voix : au second créneau, elle a déjà rendu deux morceaux quand elle échoue.
    perturber([6]);
    const r = await mener([creneaux("d", 2, "0 3"), polyphonie(), n("dv", "boucle-voix-debut"), n("fv", "boucle-voix-fin"), formule("t"), n("f", "boucle-creneau-fin")],
      ["s > dv", "dv > fv", "fv > t", "t > f"]);
    expect(r.message("f")).toBe("1/2 créneaux remplis · 6 notes · 1.00 s · sans résultat : créneau 2");
  });

  it("RELANCÉ SANS LA PANNE, le graphe rend la réunion entière", async () => {
    perturber([3]);
    const r = await parVoix();
    expect(notesDe(r.valeur("f"))).toHaveLength(4);
    await r.relancer();
    expect(r.message("f")).toBe("3 voix réunies · 6 notes · 1.00 s");
  });
});

describe("dans l'interface anglaise", () => {
  it("AUCUN MESSAGE NE RESTE EN FRANÇAIS", async () => {
    vi.stubGlobal("localStorage", { getItem: (c: string) => (c === "attic-lang" ? "en" : null), setItem: () => {} });
    perturber([2], { 3: VIDE });
    const v = await parVoix();
    expect(v.message("f")).toBe("1/3 voices reunited · 2 notes · 1.00 s · nothing to play: voice 3 · no result: voice 2");
    expect(v.dits("f")[1]).toBe("pass 2/3 · nothing received");
    vi.restoreAllMocks();
    perturber([2]);
    const c = await parCreneau();
    expect(c.message("f")).toMatch(/^2\/3 slots filled · 2 notes · .* · counted from the start of the piece · no result: slot 2$/);
    expect([...v.dits("f"), ...c.dits("f")].filter((x) => !x || francais(x) || virguleDecimale(x))).toEqual([]);
  });
});

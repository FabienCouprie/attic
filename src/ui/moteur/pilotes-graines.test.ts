// ui/moteur/pilotes-graines.test.ts — Les graines que le pilote transmet aux passes des boucles.
//
// LE VRAI PILOTE, UNE PASSE SIMULÉE. `creerPilotesDePasse` est mené pour de bon : il planifie les
// boucles sur le graphe, les avance et lance une passe par combinaison. La passe, elle, ne calcule
// rien : elle fait ce que feraient les nœuds de début, découvrir leurs morceaux, et garde les graines
// que le pilote lui a remises. Chaque graine est ensuite résolue comme `passe.ts` le fait, un
// résolveur neuf par passe, sur un nœud « g » posé dans le corps des boucles.
//
// Ce qui est tenu : les boucles par voix, par créneau et collection demandent leurs graines, une par
// passe par défaut, et « Identiques » leur donne la même ; deux boucles emboîtées mêlent leurs deux
// numéros ; une graine à zéro est tirée une fois pour tout le run, et la reposer le rejoue.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { creerPilotesDePasse } from "./pilotes";
import { creerCacheDuMoteur } from "./cache";
import { creerResolveurDeGraines, type GrainesDesPasses } from "../../core/graines-de-passe";
import type { AreteG, NoeudG } from "../../core";
import { decouvrirPour, grainesDeLaBoucle, GRAINES_PAR_PASSE } from "../../plugins/boucleSequencesGlobal";
import { GRAINES_PAR_TOUR, REGLAGE_GRAINES } from "../../core/boucle-graphe";
import { fiches as voix } from "../../plugins/boucle-voix";
import { fiches as canal } from "../../plugins/boucle-canal-midi";
import { fiches as creneau } from "../../plugins/boucle-creneau";
import { fiches as cercle } from "../../plugins/cercle-boucle";
import { fiches as collection } from "../../plugins/boucle-collection";
import { fiches as collectionMidi } from "../../plugins/boucle-collection-midi";
import { fiches as collectionSequence } from "../../plugins/boucle-collection-sequence";
import { fiches as collectionParNombre } from "../../plugins/boucle-collection-nombre";
import { configurerServicesOrchestration, oublierServicesOrchestration } from "../services-orchestration";

const noeud = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG =>
  ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
const chaine = (...ids: string[]): AreteG[] =>
  ids.slice(1).map((id, i) => ({ id: `${ids[i]}-${id}`, source: ids[i], target: id }));

/** Mène le graphe et rend, passe par passe, la graine du nœud « g ». */
async function graines(noeuds: NoeudG[], aretes: AreteG[], brut: number, tirer: (b: number) => number = (b) => b) {
  const recues: (GrainesDesPasses | undefined)[] = [];
  const { lancerLeLot } = creerPilotesDePasse({
    graphe: () => ({ noeuds, aretes, metas: [] }),
    cache: creerCacheDuMoteur(),
    arretDuLot: { current: false }, attendreLeCalme: async () => {},
    lancerUnePasse: async (_prio, _perimetre, _jeton, g) => {
      decouvrirPour("c", ["a", "b"]);
      decouvrirPour("v", ["x", "y", "z"]);
      recues.push(g);
      return "fin";
    },
  });
  await lancerLeLot();
  return recues.map((g) => creerResolveurDeGraines({
    toursDesCopies: new Map(), origines: new Map(), expansions: new Map(), tirer,
    passes: g?.passes, basesPartagees: g?.basesDeGraine,
  }).graineDuNoeud("g", "Graine", brut));
}

/** Un créneau qui enferme une voix, et « g » dans les deux corps. */
const emboitees = (voix: Record<string, unknown> = {}) => ({
  noeuds: [
    noeud("c", "boucle-creneau-debut"), noeud("v", "boucle-voix-debut", voix), noeud("g", "melodie-aleatoire"),
    noeud("vf", "boucle-voix-fin"), noeud("cf", "boucle-creneau-fin"),
  ],
  aretes: chaine("c", "v", "g", "vf", "cf"),
});

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { api: { lireDossier: async () => ["un.wav", "deux.wav", "trois.wav"] } };
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  oublierServicesOrchestration();
});

describe("les graines des boucles à passes, transmises par le pilote", () => {
  it("DEUX BOUCLES EMBOÎTÉES MÊLENT LEURS DEUX NUMÉROS : six passes, six graines, et le même run se rejoue", async () => {
    const { noeuds, aretes } = emboitees();
    const a = await graines(noeuds, aretes, 42);
    expect(a.length).toBe(6);
    expect(new Set(a).size).toBe(6);
    expect(await graines(noeuds, aretes, 42)).toEqual(a);
  });

  it("une graine à zéro est tirée une fois pour tout le run, et la reposer le rejoue", async () => {
    const { noeuds, aretes } = emboitees();
    let tirages = 0;
    const a = await graines(noeuds, aretes, 0, () => { tirages++; return 777; });
    expect(tirages).toBe(1);
    expect(new Set(a).size).toBe(6);
    expect(await graines(noeuds, aretes, 777)).toEqual(a);
  });

  it("« Identiques » sur la boucle intérieure : la graine ne change qu'avec le créneau", async () => {
    const { noeuds, aretes } = emboitees({ Graines: "Identiques" });
    const a = await graines(noeuds, aretes, 42);
    expect(a.length).toBe(6);
    expect(new Set(a).size).toBe(2);
  });

  it("LE LOT DEMANDE AUSSI SES GRAINES : une par fichier, et une boucle dedans mêle les deux numéros", async () => {
    configurerServicesOrchestration({
      dossiersALire: () => ["D"],
      fichiersUtiles: (contenu) => (contenu as string[]).map((nom) => ({ nom, chemin: `D/${nom}` })),
    });
    const seul = await graines(
      [noeud("L", "boucle-collection-debut", { Dossier: "D" }), noeud("g", "melodie-aleatoire"), noeud("F", "boucle-collection-fin")],
      chaine("L", "g", "F"), 42);
    expect(seul.length).toBe(3);
    expect(new Set(seul).size).toBe(3);

    const avecCreneau = await graines(
      [noeud("L", "boucle-collection-debut", { Dossier: "D" }), noeud("c", "boucle-creneau-debut"),
        noeud("g", "melodie-aleatoire"), noeud("cf", "boucle-creneau-fin"), noeud("F", "boucle-collection-fin")],
      chaine("L", "c", "g", "cf", "F"), 42);
    expect(avecCreneau.length).toBe(6);
    expect(new Set(avecCreneau).size).toBe(6);
  });

  it("« IDENTIQUES » SUR LE LOT : chaque fichier reçoit la même graine, et seul un créneau dedans la fait changer", async () => {
    // LE SEUL ENDROIT QUI TIENNE CETTE VALEUR. Le banc de croisement lance le début de boucle
    // collection seul, sans lot, et n'en obtient rien ; le lot forcé à « Une par passe » laissait les
    // six cas d'avant verts (relevé le 2026-12-12).
    configurerServicesOrchestration({
      dossiersALire: () => ["D"],
      fichiersUtiles: (contenu) => (contenu as string[]).map((nom) => ({ nom, chemin: `D/${nom}` })),
    });
    const lot = { Dossier: "D", Graines: "Identiques" };
    const seul = [noeud("L", "boucle-collection-debut", lot), noeud("g", "melodie-aleatoire"), noeud("F", "boucle-collection-fin")];
    expect(await graines(seul, chaine("L", "g", "F"), 42)).toEqual([42, 42, 42]);
    // Une graine à zéro : tirée une fois pour tous les fichiers, et non une fois par fichier.
    let tirages = 0;
    expect(await graines(seul, chaine("L", "g", "F"), 0, () => { tirages++; return 777; })).toEqual([777, 777, 777]);
    expect(tirages).toBe(1);

    const avecCreneau = await graines(
      [noeud("L", "boucle-collection-debut", lot), noeud("c", "boucle-creneau-debut"),
        noeud("g", "melodie-aleatoire"), noeud("cf", "boucle-creneau-fin"), noeud("F", "boucle-collection-fin")],
      chaine("L", "c", "g", "cf", "F"), 42);
    expect(avecCreneau.length).toBe(6);
    expect(new Set(avecCreneau).size).toBe(2);
    expect(avecCreneau.slice(2)).toEqual([...avecCreneau.slice(0, 2), ...avecCreneau.slice(0, 2)]);
  });
});

describe("le réglage « Graines » des débuts de boucle à passes", () => {
  const DEBUTS = ["boucle-voix-debut", "boucle-canal-midi-debut", "boucle-creneau-debut", "cercle-boucle-debut", "boucle-collection-debut",
    "boucle-collection-midi-debut", "boucle-collection-sequence-debut", "boucle-collection-nombre-debut"];

  it("chaque début le déclare, « Une par passe » par défaut", () => {
    const toutes = [...voix, ...canal, ...creneau, ...cercle, ...collection, ...collectionMidi, ...collectionSequence, ...collectionParNombre];
    for (const id of DEBUTS) {
      const reglage = toutes.find((f) => f.id === id)?.parametres.find((p) => p.nom === REGLAGE_GRAINES);
      expect(reglage?.defaut, id).toBe(GRAINES_PAR_PASSE);
      expect(reglage?.optionIds, id).toEqual([GRAINES_PAR_TOUR, "Identiques"]);
    }
  });

  it("il se lit brut : absent, identifiant ou libellé d'une langue, et « Identiques » seul garde la même", () => {
    const lire = (ficheId: string, valeur?: string) =>
      grainesDeLaBoucle({ data: { ficheId, parametres: valeur === undefined ? {} : { [REGLAGE_GRAINES]: valeur } } }, REGLAGE_GRAINES, GRAINES_PAR_TOUR);
    for (const id of DEBUTS) {
      for (const v of [undefined, GRAINES_PAR_TOUR, GRAINES_PAR_PASSE, "One per pass"]) expect(lire(id, v), `${id} ${v}`).toBe("par-passe");
      expect(lire(id, "Identiques")).toBe("identiques");
    }
    expect(lire("formule-sequence")).toBeNull();
  });
});

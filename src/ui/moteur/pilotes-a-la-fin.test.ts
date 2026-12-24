// ui/moteur/pilotes-a-la-fin.test.ts — Ce que le pilote du lot fait clore aux fins, à la sortie du lot.
//
// LE VRAI PILOTE, DES PASSES SIMULÉES. Une fin qui écrit un seul fichier pose dans `aLaFin` du lot de
// quoi clore son fichier de travail (D73-A) ; le pilote l'appelle à la sortie, avec `auBout` vrai quand
// toutes les passes ont tourné. Tenu : un lot complet, « Arrêter » entre deux passes et pendant la
// dernière, et une passe qui lève.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { creerPilotesDePasse } from "./pilotes";
import { creerCacheDuMoteur } from "./cache";
import type { NoeudG } from "../../core";
import { lotCourant } from "../../plugins/lotGlobal";
import { configurerServicesOrchestration, oublierServicesOrchestration } from "../services-orchestration";

const noeuds: NoeudG[] = [
  { id: "L", position: { x: 0, y: 0 }, data: { ficheId: "boucle-collection-debut", parametres: { Dossier: "D" } } },
  { id: "F", position: { x: 0, y: 0 }, data: { ficheId: "boucle-collection-fin-un-fichier", parametres: {} } },
];

/** Mène un lot de trois fichiers ; `pendant(index, arret)` joue dans chaque passe. Rend les clôtures. */
async function mener(pendant: (index: number, arret: { current: boolean }) => void = () => {}) {
  const clotures: boolean[] = [];
  const arretDuLot = { current: false };
  const { lancerLeLot } = creerPilotesDePasse({
    graphe: () => ({ noeuds, aretes: [{ id: "L-F", source: "L", target: "F" }], metas: [] }),
    cache: creerCacheDuMoteur(),
    arretDuLot, attendreLeCalme: async () => {},
    lancerUnePasse: async () => {
      const lot = lotCourant()!;
      // Ce que fait la fin à sa première passe : elle pose sa clôture, une fois.
      if (!lot.aLaFin.has("F")) lot.aLaFin.set("F", async (auBout) => { clotures.push(auBout); });
      pendant(lot.index, arretDuLot);
      return "fin";
    },
  });
  const erreur = await lancerLeLot().then(() => null, (e: unknown) => e);
  return { clotures, erreur };
}

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { api: { lireDossier: async () => ["un.wav", "deux.wav", "trois.wav"] } };
  configurerServicesOrchestration({
    dossiersALire: () => ["D"],
    fichiersUtiles: (contenu) => (contenu as string[]).map((nom) => ({ nom, chemin: `D/${nom}` })),
  });
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  oublierServicesOrchestration();
});

describe("la sortie du lot clôt ce que les fins ont ouvert", () => {
  it("UN LOT COMPLET : chaque clôture est appelée une fois, allée au bout", async () => {
    expect(await mener()).toEqual({ clotures: [true], erreur: null });
  });

  it("« ARRÊTER » ENTRE DEUX PASSES : la clôture dit que le lot n'est pas allé au bout", async () => {
    expect(await mener((i, arret) => { if (i === 0) arret.current = true; })).toEqual({ clotures: [false], erreur: null });
  });

  it("« ARRÊTER » PENDANT LA DERNIÈRE PASSE : elle finit, mais le lot n'est pas allé au bout", async () => {
    expect(await mener((i, arret) => { if (i === 2) arret.current = true; })).toEqual({ clotures: [false], erreur: null });
  });

  it("UNE PASSE QUI LÈVE : la clôture tourne quand même, et l'erreur remonte", async () => {
    const r = await mener((i) => { if (i === 1) throw new Error("panne"); });
    expect(r.clotures).toEqual([false]);
    expect(String(r.erreur)).toContain("panne");
  });

  it("une clôture qui échoue n'empêche pas les autres", async () => {
    const vues: string[] = [];
    const arretDuLot = { current: false };
    const { lancerLeLot } = creerPilotesDePasse({
      graphe: () => ({ noeuds, aretes: [], metas: [] }), cache: creerCacheDuMoteur(), arretDuLot, attendreLeCalme: async () => {},
      lancerUnePasse: async () => {
        const lot = lotCourant()!;
        lot.aLaFin.set("A", async () => { vues.push("A"); throw new Error("refus"); });
        lot.aLaFin.set("B", async () => { vues.push("B"); });
        return "fin";
      },
    });
    await lancerLeLot();
    expect(vues).toEqual(["A", "B"]);
  });
});

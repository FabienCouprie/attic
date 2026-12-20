// plugins/cables-intervertis-dans-une-boucle.test.ts — Deux câbles intervertis DANS une boucle de graphe
// la font refaire, et ce qu'elle rend est le câblage qu'on voit, par le vrai moteur.
//
// LE DÉFAUT, MESURÉ LE 2026-12-20. Une boucle inchangée se saute (`core/saut-de-boucle.ts`), et son
// empreinte triait ses câbles : l'ordre des câbles d'une même entrée n'y figurait pas. « Réunir des voix »
// fait pourtant de chaque câble une voix, dans cet ordre. Câblé « t puis u », deux tours rendent 62, 73,
// 73, 84 ; recâblé « u puis t » et relancé, le même moteur rendait encore 62, 73, 73, 84, au lieu de 84,
// 73, 73, 62.
//
// LE TÉMOIN DE CHAQUE CAS EST UN MOTEUR NEUF sur le câblage d'arrivée, et non l'état de départ : « le
// rendu a changé » ne prouverait pas qu'il est juste.
import "node-web-audio-api/polyfill.js";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

import { registre } from "../audio/adaptateur";
import type { Sequence } from "../audio/sequence";
import type { AreteG, NoeudG } from "../core/meta";
import { traduireDans, valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { toutesLesFiches } from "./catalogue-pret";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
const ficheDe = (id: string) => toutesLesFiches.find((f) => f.id === id)!;
/** Des câbles « source > cible », de la première sortie à la première entrée, ou à l'entrée donnée après « @ ». */
const relier = (cables: readonly string[]): AreteG[] => cables.map((c) => {
  const [chemin, rang] = c.split(" @");
  const [source, target] = chemin.split(" > ");
  return { id: c, source, target, sourceHandle: "out:0", targetHandle: `in:${rang ?? 0}` };
});

/** Un moteur et son cache : chaque passe mène le graphe câblé autrement, et rend les voix de la fin de boucle. */
function atelier(noeuds: NoeudG[]) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  let aretes: AreteG[] = [];
  let rendus = new Map<string, { valeurs?: unknown[] }>();
  const erreurs: string[] = [];
  const m = creerMoteur({
    questions: {
      graphe: () => ({ noeuds, aretes, metas: [] }) as never, priorite: () => null, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
      noeudsVisibles: () => noeuds as never, economieMemoire: () => true,
      demande: () => ({ t: (c: string) => traduireDans("fr", c as never), repertoire: "" }) as never,
    },
    recepteur: (e) => {
      if (e.genre === "passeCommencee") for (const s of e.statuts) if (s.statut === "erreur") erreurs.push(`${s.id} : ${s.progression}`);
      if (e.genre === "statut" && e.statut === "erreur") erreurs.push(`${e.id} : ${e.progression}`);
      if (e.genre === "bilan") rendus = new Map(e.rendus as never);
    },
    audio: async () => new OfflineAudioContext(1, 1, 44100) as never, canoniser: valeurCanoniqueChoix,
  });
  return async (cables: readonly string[]): Promise<number[]> => {
    aretes = relier(cables);
    await m.envoyer({ genre: "lancer" });
    expect(erreurs, "aucun nœud en erreur").toEqual([]);
    const { notes } = rendus.get("f")!.valeurs![0] as Sequence;
    return [...notes].sort((a, b) => (a.voix ?? 0) - (b.voix ?? 0)).map((x) => x.note);
  };
}

/** Donne sa note unique à une source : ce qu'elle rend d'ordinaire ne compte pas ici. */
const source = (ficheId: string, note: number) => vi.spyOn(ficheDe(ficheId), "executer")
  .mockImplementation(async () => ({ valeurs: ficheDe(ficheId).sorties.map((s) => (s.type === "sequence" ? { notes: [{ note, velocite: 90, debut: 0, fin: 1 }], tempo: 60, duree: 1 } : null)) }) as never);
/** Compte les tours joués : « Réunir des voix » tourne une fois par tour. */
let tours: MockInstance;
beforeEach(() => { source("rebond-sonore", 60); source("billard-sonore", 40); tours = vi.spyOn(ficheDe("reunir-voix"), "executer"); });
afterEach(() => { vi.restoreAllMocks(); });

const monter = (id: string, demiTons: number) => n(id, "transposition-sequence", { Transposition: demiTons });
/** Deux tours : `t` monte d'un demi-ton, `u` d'une octave, `x` réunit leurs voix. `z` est une source du dehors. */
const noeuds = () => [
  n("s", "rebond-sonore"), n("z", "billard-sonore"), n("d", "boucle-graphe-sequence-debut", { Tours: 2 }),
  monter("t", 1), monter("u", 12), n("x", "reunir-voix"), n("f", "boucle-graphe-sequence-fin-b"),
];
const BOUCLE = ["s > d", "d > t", "d > u", "x > f"];

describe("deux câbles intervertis sur un composant placé dans une boucle", () => {
  it("LA BOUCLE SE REFAIT, et rend ce que ce câblage rend de zéro", async () => {
    const lancer = atelier(noeuds());
    expect(await lancer([...BOUCLE, "t > x", "u > x"])).toEqual([62, 73, 73, 84]);
    expect(await atelier(noeuds())([...BOUCLE, "u > x", "t > x"]), "le témoin, de zéro").toEqual([84, 73, 73, 62]);
    expect(await lancer([...BOUCLE, "u > x", "t > x"]), "relancée après l'interversion").toEqual([84, 73, 73, 62]);
    expect(await lancer([...BOUCLE, "t > x", "u > x"]), "et remise comme elle était").toEqual([62, 73, 73, 84]);
  });

  it("DEUX SOURCES DU DEHORS INTERVERTIES SUR LA MÊME ENTRÉE la font refaire aussi", async () => {
    const cables = ["s > d", "d > t", "t > x", "x > f"];
    const sansU = () => noeuds().filter((x) => x.id !== "u");
    const lancer = atelier(sansU());
    const avant = await lancer([...cables, "s > x", "z > x"]);
    const attendu = await atelier(sansU())([...cables, "z > x", "s > x"]);
    expect(attendu, "l'ordre des deux sources s'entend").not.toEqual(avant);
    expect(await lancer([...cables, "z > x", "s > x"])).toEqual(attendu);
  });
});

describe("une boucle dont le câblage dit la même chose se saute toujours", () => {
  it("RELANCÉE SANS RIEN CHANGER, aucun tour n'est rejoué", async () => {
    const lancer = atelier(noeuds());
    const cables = [...BOUCLE, "t > x", "u > x"];
    await lancer(cables);
    expect(tours).toHaveBeenCalledTimes(2);
    expect(await lancer(cables)).toEqual([62, 73, 73, 84]);
    expect(tours, "aucun tour n'est rejoué").toHaveBeenCalledTimes(2);
  });

  it("UNE BOUCLE QUI EN CONTIENT UNE AUTRE, dont la fin recopiée reçoit un câble par tour, se saute aussi", async () => {
    const lancer = atelier([
      n("s", "rebond-sonore"), n("de", "boucle-graphe-sequence-debut", { Tours: 2 }), n("d", "boucle-graphe-sequence-debut", { Tours: 2 }),
      monter("t", 1), n("fi", "boucle-graphe-sequence-fin-b"), n("x", "reunir-voix"), n("f", "boucle-graphe-sequence-fin-b"),
    ]);
    const cables = ["s > de", "de > d", "d > t", "t > fi", "fi > x", "x > f"];
    expect(await lancer(cables)).toEqual([64]);
    expect(tours).toHaveBeenCalledTimes(2);
    expect(await lancer(cables)).toEqual([64]);
    expect(tours, "aucun tour n'est rejoué").toHaveBeenCalledTimes(2);
  });

  it("DES CÂBLES REPOSÉS DANS UN AUTRE ORDRE ENTRE DES ENTRÉES DIFFÉRENTES ne la font pas refaire", async () => {
    // Un câble retiré puis reposé passe en fin de tableau. Tous changent de place ici, sauf que celui de
    // `t` reste devant celui de `u` sur l'entrée de `x`, la seule qui en reçoive deux.
    const lancer = atelier(noeuds());
    await lancer([...BOUCLE, "t > x", "u > x"]);
    expect(await lancer(["t > x", "x > f", "d > u", "u > x", "d > t", "s > d"])).toEqual([62, 73, 73, 84]);
    expect(tours, "aucun tour n'est rejoué").toHaveBeenCalledTimes(2);
  });
});

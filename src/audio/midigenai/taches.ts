// audio/midigenai/taches.ts — Les trois tâches de midigenai sur un morceau reçu : prolonger, accompagner, insérer.
//
// CHACUNE DIT AU MODÈLE QUOI LIRE (`lecture.ts`), lui fait écrire ses jetons par les modules de l'auteur, et met les
// notes écrites dans le morceau reçu (`assemblage.ts`). Le fichier que ces modules composent eux-mêmes n'est pas
// rendu : il ne porte que ce que le modèle a lu, calé sur sa grille, avec un seul tempo.
import { lireLaReponse, prolonger, reecrire, superposer, type Assemble } from "./assemblage";
import { familyOf, headerForScore } from "./attributes.mjs";
import type { Generator, Tirage } from "./generator.mjs";
import { bornesDesNotes, lireLaFin, pistesLues } from "./lecture";
import { parseMidi, type Partition } from "./midi.mjs";
import { Midigen, planInfill, prepareWindow } from "./tasks.mjs";

export interface SuiteEcrite extends Assemble {
  /** Les jetons que le modèle a écrits, hors celui qui dit la fin. */
  jetons: number;
  /** La première mesure lue, à partir de un, sur combien. */
  mesure: number;
  mesures: number;
  /** Ce que le modèle a lu du morceau. */
  lu: Partition;
  bpm: number;
}

/** Écrit la suite du morceau. Sans aucune note écrite, rend le morceau tel quel et zéro note. */
export async function ecrireLaSuite(mg: Midigen, octets: Uint8Array, { maxNewTokens, ...tirage }: Tirage & { maxNewTokens: number }): Promise<SuiteEcrite> {
  const fin = lireLaFin(mg, octets, maxNewTokens);
  const bpm = 60_000_000 / fin.microsecondesParNoire;
  const ids = await mg.gen.continueIds(fin.jetons, {
    ...tirage, maxNewTokens,
    header: mg.gen.headerIdsFor(headerForScore(fin.partition, { tempo: bpm })),
    // Le minimum que l'auteur impose à une suite : sans lui, un morceau bien fini s'arrête au premier jeton.
    minNewTokens: Math.min(128, Math.floor(maxNewTokens / 4)),
  });
  const { parties, signatures } = lireLaReponse(mg, fin.jetons, ids, { depart: fin.tic, resolution: fin.partition.tpq });
  const ecrit = parties.length === 0
    ? { midi: octets, notes: 0 }
    : prolonger(octets, { parties, signatures, microsecondesParNoire: fin.microsecondesParNoire, repere: fin.repere });
  return {
    ...ecrit, jetons: ids.filter((id) => id !== mg.gen.eosId).length,
    mesure: fin.mesure + 1, mesures: fin.mesures, lu: fin.partition, bpm,
  };
}

/**
 * Le même générateur, à qui les instruments des autres familles sont interdits.
 *
 * NOMMER LA FAMILLE NE SUFFIT PAS : l'auteur la met en tête de la consigne, à côté de celles que le morceau joue, et le
 * modèle choisit dans l'ensemble. Relevé le 2026-12-20 sur quatre morceaux, « Bass » demandé : un tuba et un cor, un
 * piano, une batterie et une guitare, et une seule basse. Pour la batterie, l'auteur l'interdit déjà.
 */
function tenuA(mg: Midigen, famille: string): Midigen {
  if (famille === "Drums") return mg;
  const ailleurs = [...mg.tokenizer.vocab].filter(([nom]) => nom === "Program_-1" || nom.startsWith("PitchDrum_")
    || (nom.startsWith("Program_") && familyOf(Number(nom.slice("Program_".length)), false) !== famille)).map(([, id]) => id);
  const tenu: Generator = Object.create(mg.gen);
  tenu.accompany = (consigne, mesures, o) => mg.gen.accompany(consigne, mesures, { ...o, banIds: [...o.banIds, ...ailleurs] });
  return new Midigen(tenu);
}

export interface AccompagnementEcrit extends Assemble {
  mesures: number;
  /** Les pistes que le modèle a lues, et celles qui jouent dans ces mesures. */
  lues: number;
  jouees: number;
}

/**
 * Écrit une partie jouée avec les premières mesures du morceau, comptées depuis sa première note. `instrument` est une
 * famille du modèle, « Bass » ; nul, le modèle choisit.
 */
export async function ecrireLAccompagnement(mg: Midigen, octets: Uint8Array, { mesures, instrument, ...tirage }: Tirage & { mesures: number; instrument: string | null }): Promise<AccompagnementEcrit> {
  const { window: passage, bars } = prepareWindow(octets, mesures);
  const { lues, jouees } = pistesLues(mg, passage, bars);
  const r = await (instrument ? tenuA(mg, instrument) : mg).accompany(octets, { ...tirage, bars, instrument, track: lues });
  const { debut } = bornesDesNotes(parseMidi(octets));
  const { parties } = lireLaReponse(mg, [], r.ids[0], { depart: debut, resolution: passage.tpq });
  return { ...superposer(octets, parties), mesures: bars, lues: lues.length, jouees };
}

/** Réécrit `mesures` mesures du morceau à partir de la mesure `debut`, comptée depuis zéro. */
export async function ecrireLInsertion(mg: Midigen, octets: Uint8Array, { debut, mesures, ...tirage }: Tirage & { debut: number; mesures: number }): Promise<Assemble> {
  const plan = planInfill(octets, debut, mesures);
  const r = await mg.infill(octets, { ...tirage, start: debut, bars: mesures });
  const [de, a] = plan.spanTicks;
  const { parties } = lireLaReponse(mg, [], r.ids[0], { depart: de, resolution: plan.score.tpq, fin: a });
  return reecrire(octets, { de, a }, parties);
}

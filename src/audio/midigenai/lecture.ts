// audio/midigenai/lecture.ts — Ce que le modèle lit d'un morceau, quand le morceau entier n'y tient pas.
//
// LE MODÈLE LIT 8 192 JETONS, réponse comprise, soit environ deux mille notes. Les modules de l'auteur coupent une
// consigne trop longue PAR LA FIN : un morceau de 5 531 notes se prolongeait depuis sa 98e seconde sur 236. Et leur
// accompagnement ne lit, sauf demande, que la piste la plus fournie. Ici :
//   · une suite se lit depuis la première mesure d'où la FIN du morceau tient ;
//   · un accompagnement lit toutes les pistes, ou à défaut celles qui tiennent, la plus fournie d'abord.
// Ce que le modèle n'a pas lu reste dans le fichier rendu : `assemblage.ts` ajoute, il ne récrit pas.
import { PassageTropDense } from "./client";
import { accompanimentBudget } from "./generator.mjs";
import { noteCount, parseMidi, type Partition } from "./midi.mjs";
import { barEdges, subscore, window as mesuresEntre, type Midigen } from "./tasks.mjs";

/** Le tempo d'un fichier qui n'en dit aucun, en microsecondes par noire. */
export const TEMPO_PAR_DEFAUT = 500_000;
/** Ce que l'auteur ajoute à une consigne, au plus : BOS, la tâche, six instruments, quatre attributs et SEP. */
const EN_TETE = 13;
/** Les mesures où se lisent le tempo et les réglages d'une suite. */
const MESURES_DE_LA_FIN = 16;

/** La fin d'un morceau, telle que le modèle la lit. */
export interface FinLue {
  partition: Partition;
  jetons: number[];
  /** La première mesure lue, à partir de zéro, sur combien, et son tic dans le morceau reçu. */
  mesure: number;
  mesures: number;
  tic: number;
  /** Le tempo à donner à la suite, et le tic où lire les réglages des instruments. */
  microsecondesParNoire: number;
  repere: number;
}

/** La première attaque d'un morceau, et sa dernière fin de note. Infinies s'il n'a pas de note. */
export function bornesDesNotes(p: Partition): { debut: number; fin: number } {
  let debut = Infinity, fin = -Infinity;
  for (const piste of p.tracks) {
    for (const n of piste.notes) { debut = Math.min(debut, n.time); fin = Math.max(fin, n.time + n.duration); }
  }
  return { debut, fin };
}

/**
 * Le tempo médian, pondéré par sa durée, entre deux tics.
 *
 * NI LE DERNIER TEMPO, NI LE PREMIER : un morceau finit souvent par un ralenti, et une suite jouée au dernier tempo
 * lu ne sortirait jamais de ce ralenti. Le premier, lui, ignore une partie finale plus vive.
 */
function tempoMedian(p: Partition, de: number, a: number): number {
  const tempos = p.tempos.filter((t) => t.mspq > 0);
  const durees = [{ time: 0, mspq: TEMPO_PAR_DEFAUT }, ...tempos]
    .map((t, i) => ({ mspq: t.mspq, tics: Math.min(a, tempos[i]?.time ?? a) - Math.max(de, t.time) }))
    .filter((d) => d.tics > 0).sort((x, y) => x.mspq - y.mspq);
  let reste = durees.reduce((n, d) => n + d.tics, 0) / 2;
  for (const d of durees) { reste -= d.tics; if (reste <= 0) return d.mspq; }
  return TEMPO_PAR_DEFAUT;
}

/** Les dernières mesures du morceau, autant que le modèle en lit en gardant de quoi écrire `aEcrire` jetons. */
export function lireLaFin(mg: Midigen, octets: Uint8Array, aEcrire: number): FinLue {
  const p = parseMidi(octets);
  const barres = barEdges(p);
  const mesures = barres.length - 1;
  // UNE NOIRE AU-DELÀ DE LA DERNIÈRE BARRE : `mesuresEntre` écarte une note qui finit juste sur son bord.
  const depuis = (k: number) => mesuresEntre(p, barres[k], barres[mesures] + p.tpq);
  const tient = (k: number) => mg.tokenizer.encode(depuis(k)).length + EN_TETE + aEcrire <= mg.gen.maxSeqLen;
  let mesure = 0;
  if (!tient(0)) {
    let haut = mesures;
    while (mesure < haut) {
      const milieu = (mesure + haut) >> 1;
      if (tient(milieu)) haut = milieu; else mesure = milieu + 1;
    }
  }
  if (mesure === mesures) throw new PassageTropDense();
  const partition = depuis(mesure);
  if (noteCount(partition) === 0) throw new PassageTropDense();

  const { fin } = bornesDesNotes(p);
  // LA DERNIÈRE MESURE QUI SONNE, et non la dernière du fichier : un long silence final ne dit ni tempo ni nuance.
  const sonne = barres.findLastIndex((b) => b < fin);
  const repere = barres[Math.max(0, sonne + 1 - MESURES_DE_LA_FIN)];
  return {
    partition, jetons: mg.tokenizer.encode(partition), mesure, mesures, tic: barres[mesure],
    microsecondesParNoire: tempoMedian(p, repere, fin), repere,
  };
}

/**
 * Les pistes du passage que le modèle lit pour l'accompagner : toutes celles qui jouent si elles tiennent avec la
 * réponse, sinon les plus fournies qui tiennent. Vide si le passage n'a pas de note.
 */
export function pistesLues(mg: Midigen, passage: Partition, mesures: number): { lues: number[]; jouees: number } {
  const jouees = passage.tracks.flatMap((t, i) => (t.notes.length > 0 ? [i] : []))
    .sort((a, b) => passage.tracks[b].notes.length - passage.tracks[a].notes.length || a - b);
  const tient = (pistes: number[]) => {
    const ids = mg.tokenizer.encode(subscore(passage, pistes));
    // Les mesures vides de la fin s'écrivent en deux jetons chacune.
    const vides = Math.max(0, mesures - ids.filter((id) => id === mg.gen.barId).length);
    return ids.length + 2 * vides + EN_TETE + accompanimentBudget(ids.length, mesures) <= mg.gen.maxSeqLen;
  };
  const enOrdre = (pistes: number[]) => [...pistes].sort((a, b) => a - b);
  if (tient(jouees)) return { lues: enOrdre(jouees), jouees: jouees.length };
  const lues = jouees.reduce<number[]>((gardees, i) => (tient([...gardees, i]) ? [...gardees, i] : gardees), []);
  if (lues.length === 0) throw new PassageTropDense();
  return { lues: enOrdre(lues), jouees: jouees.length };
}

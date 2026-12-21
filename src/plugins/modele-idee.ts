// plugins/modele-idee.ts — L'idée d'une pièce, telle que les nœuds la demandent et la disent.
//
// TROIS FAÇONS D'AVOIR UNE IDÉE, dans « Composer avec un modèle » : la tirer d'un numéro ; la lire dans une pièce
// branchée ; se placer entre deux pièces, ou entre une pièce et une idée tirée. Voir `audio/apprentissage/idee.ts`.

import { etiqueter } from "../audio/apprentissage/etiquettes";
import { FORCE_DE_L_IDEE } from "../audio/apprentissage/idee";
import { sequenceDepuisMidiDInstruments } from "../audio/apprentissage/midi-corpus";
import type { ModeleQuiSait } from "../audio/apprentissage/modele";
import type { ChoixDeLIdee } from "../audio/apprentissage/usage";
import type { PieceDuCorpus } from "../audio/corpus";
import { tonaliteDesNotes } from "../audio/corpus-tonalite";
import { resoudreGraine } from "../core/hasard";
import { dire, nombre } from "./corpus-recu";
import { type ContexteQuiDeclare, lecteurDe } from "./fiche";

/** Sous ce nombre de bits, l'idée ne dit rien d'une pièce. À 0,9 bit déjà, deux idées donnaient des accords différents. */
const IDEE_MUETTE = 0.5;

/** Ce que l'idée porte à la fin d'un apprentissage, et ce qu'il faut en attendre. */
export const direLIdee = (bits: number): string => `${dire("idée", "idea")} : ${nombre(bits, 1)} ${dire("bits par pièce à la validation", "bits per piece on validation")}`
  + (bits < IDEE_MUETTE ? dire(" · le modèle s'en passe : deux idées donneront des pièces voisines", " · the model does without it: two ideas will give similar pieces") : "");

type ReglagesDeLIdee = "Graine de l'idée" | "Force de l'idée" | "De A à B";

export interface IdeeDemandee {
  choix?: ChoixDeLIdee;
  /** D'où elle vient, pour la fiche et le message. */
  dite?: string;
  /** Des pièces sont branchées à un modèle qui n'en fait rien. */
  vaine?: boolean;
}

/** L'idée que les réglages et les deux pièces branchées demandent. */
export async function ideeDemandee<N extends string>(ctx: ContexteQuiDeclare<N, ReglagesDeLIdee>, m: ModeleQuiSait, entrees: readonly unknown[]): Promise<IdeeDemandee | { refus: string }> {
  const lire = lecteurDe<ReglagesDeLIdee>(ctx), recues = entrees.map((x) => (x instanceof Blob ? x : null));
  if (!m.forme.idee) return recues.some(Boolean) ? { vaine: true } : {};
  const graine = resoudreGraine(lire.paramNombre("Graine de l'idée", 0)), force = Math.max(0, lire.paramNombre("Force de l'idée", FORCE_DE_L_IDEE)), part = Math.max(0, Math.min(1, lire.paramNombre("De A à B", 0) / 100)), pieces: PieceDuCorpus[] = [];
  for (const [i, f] of recues.entries()) {
    if (!f) continue;
    const nom = `${dire("Pièce", "Piece")} ${"AB"[i]}`;
    try {
      const { sequence, mesure } = sequenceDepuisMidiDInstruments(new Uint8Array(await f.arrayBuffer()));
      if (!sequence.notes.length) return { refus: dire(`« ${nom} » n'a aucune note.`, `« ${nom} » has no note.`) };
      pieces.push(etiqueter({ source: nom, sequence, metrique: mesure, tonalite: tonaliteDesNotes({ ...sequence, notes: sequence.notes.filter((n) => n.canal === undefined) }) }, m.appris.langue));
    } catch { return { refus: dire(`« ${nom} » n'est pas un MIDI lisible.`, `« ${nom} » is not a readable MIDI.`) }; }
  }
  if (!pieces.length) return { choix: { graine, force }, dite: String(graine) };
  const loin = `${Math.round(part * 100)} %`, seule = recues[0] ? "A" : "B";
  return {
    choix: { graine, force, pieces, part },
    dite: pieces.length === 2 ? dire(`à ${loin} du chemin de A à B`, `${loin} of the way from A to B`)
      : part === 0 ? dire(`de la pièce ${seule}`, `of piece ${seule}`)
        : dire(`à ${loin} du chemin de la pièce ${seule} à l'idée ${graine}`, `${loin} of the way from piece ${seule} to idea ${graine}`),
  };
}

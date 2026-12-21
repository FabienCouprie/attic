// audio/apprentissage/modele.ts — Ce qu'on calcule sur un modèle : sa taille, et les empreintes qui disent
// ce qu'il a lu. La valeur elle-même est dans `modele-valeur.ts`.

import type { PieceDuCorpus } from "../corpus";
import { empreinteCorpus } from "../corpus-fichier";
import { empreinteEntiere } from "../empreinte-de-corpus";
import { nombreDePoids } from "./configuration";
import type { PieceSurGrille } from "./grille";
import type { Capture, ModeleMidi, ModeleQuiSait } from "./modele-valeur";

export { estModeleMidi, saitQuelqueChose } from "./modele-valeur";
export type { CarteDuModele, ModeleAppris, ModeleMidi, ModeleQuiSait } from "./modele-valeur";

/** Ce qu'il faut garder pour reprendre un apprentissage là où il s'est arrêté. */
export interface ApprentissageEnCours {
  modele: ModeleQuiSait;
  capture: Capture;
}

/** Combien de nombres il a appris ; à blanc, combien il en aura sans compter ses mots. */
export const compteDesPoids = (m: ModeleMidi): number =>
  nombreDePoids(m.forme, m.appris?.vocabulaire.signes.length ?? 0);

/**
 * L'empreinte d'une pièce sur ses seules notes, ramenées à do : la même musique dans un autre ton, à un
 * autre tempo ou sous un autre nom a la même.
 */
export const empreinteDeGrille = (g: PieceSurGrille): string =>
  empreinteCorpus(g.barres.map((b) => b.map((n) => `${n.inst},${n.pos},${n.dur},${n.hauteur}`).join(";")).join("|"));

/** L'empreinte d'un apprentissage : son corpus entier, sa forme, son départ. */
export const identiteDe = (pieces: readonly PieceDuCorpus[], validation: readonly PieceDuCorpus[], m: ModeleMidi): string =>
  empreinteEntiere([
    // Ni le nom d'une pièce ni sa provenance ne changent ce qui s'apprend.
    ...[pieces, validation].map((l) => l.map((p) => [p.sequence.notes, p.sequence.voix ?? null, p.sequence.tempo ?? null, p.metrique ?? null, p.tonalite, p.etiquettes ?? null, p.phrases ?? null])),
    m.forme, m.graine, m.appris?.carte.identite ?? "", m.appris?.meilleur.pas ?? 0,
  ]);

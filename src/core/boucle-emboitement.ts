// core/boucle-emboitement.ts — Quel début une fin de boucle referme, quand plusieurs la précèdent.
//
// POURQUOI CE MODULE. Tant qu'une boucle de graphe ne portait que du son, le début le plus intérieur
// suffisait à désigner celui qu'une fin referme. Depuis qu'elle porte aussi du MIDI, deux boucles de
// types différents s'emboîtent : un son autour d'un MIDI, un MIDI autour d'un son. Demandé par Fabien le
// 2026-12-19 : « Porte une attention soutenue aux boucles imbriquées de différents types. »
//
// CE QU'UN TYPE INTERDIT. Un début qui REBOUCLE redonne à ses composants ce que la fin vient de
// recevoir : la fin et lui portent donc la même chose, ou le deuxième tour recevrait un son sur une
// entrée MIDI. Un début qui RÉPÈTE redonne toujours son entrée à lui, et n'importe quelle fin le referme.
//
// CE QU'UN TYPE TRANCHE. Deux débuts dont aucun ne descend de l'autre, en amont d'une même fin, étaient
// refusés : rien ne disait lequel elle referme. C'est pourtant un câblage licite, dès que la boucle du
// dehors entre dans celle du dedans par le côté, sur une entrée de plus. Ce qui suit la fin le dit
// parfois : si le début qu'elle laisserait de côté n'a plus aucune fin de son type en aval, elle ne peut
// pas le laisser. Quand les deux lectures tiennent, le graphe reste ambigu, et il reste refusé.
//
// RIEN NE CHANGE QUAND TOUT EST DU MÊME TYPE : les deux règles ne retirent alors aucun candidat.

/** Ce que le choix demande au graphe, sans savoir comment il est rangé. */
export interface Emboitement {
  /** Vrai quand ce début descend de cet autre, en suivant les câbles. */
  descendDe: (debutId: string, autreId: string) => boolean;
  /** Vrai quand cette fin peut refermer ce début, selon ce que chacun porte. */
  peutRefermer: (finId: string, debutId: string) => boolean;
  /** Les autres fins, en aval de celle-ci, qui n'ont encore rien refermé. */
  finsEnAval: readonly string[];
}

export type ChoixDuDebut =
  | { debutId: string }
  /** Le début que cette fin aurait refermé est d'un autre type, et n'a pas de fin à lui avant elle. */
  | { autreType: string }
  | { ambigu: true };

/**
 * Le début que `finId` referme, parmi les débuts encore ouverts en amont d'elle (un au moins).
 *
 * LE PLUS INTÉRIEUR D'ABORD, celui qui descend de tous les autres : c'est la forme normale d'une
 * imbrication. S'il est d'un autre type, on ne remonte PAS jusqu'au suivant : les fins se traitent du
 * dedans vers le dehors, donc ce début-là n'a reçu aucune fin à lui avant celle-ci, et le sauter
 * laisserait une boucle ouverte dans le ventre de l'autre. On le nomme, et l'on refuse.
 */
export function choisirLeDebut(finId: string, debuts: readonly string[], e: Emboitement): ChoixDuDebut {
  const interieur = debuts.find((c) => debuts.every((o) => o === c || e.descendDe(c, o)));
  if (interieur !== undefined) {
    return e.peutRefermer(finId, interieur) ? { debutId: interieur } : { autreType: interieur };
  }
  const admis = debuts.filter((c) => e.peutRefermer(finId, c));
  if (admis.length === 0) return { autreType: debuts[0] };
  // CE QUE LE CHOIX LAISSE OUVERT DOIT POUVOIR SE REFERMER PLUS LOIN, sans quoi ce n'est pas le bon.
  const tenables = admis.filter(
    (c) => debuts.every((o) => o === c || e.finsEnAval.some((g) => e.peutRefermer(g, o))),
  );
  return tenables.length === 1 ? { debutId: tenables[0] } : { ambigu: true };
}

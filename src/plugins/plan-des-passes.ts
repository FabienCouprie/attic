// plugins/plan-des-passes.ts — Quelle fin referme quel début, et quelle boucle par passes mène l'autre.
//
// SORTI DE `boucleSequencesGlobal.ts` LE 2026-12-19, quand un début par créneau a reçu trois fins, une par
// type. Chaque début prenait jusque-là toutes les fins de sa sorte, ce qui suffisait tant que deux boucles
// d'une même sorte ne se rencontraient pas. Mesuré ce jour-là sur le vrai moteur :
// • deux boucles par créneau l'une dans l'autre, trois créneaux de deux, rendaient cinq notes au lieu de
//   six : les deux fins relevaient de la même boucle, et celle du dehors recueillait des morceaux ;
// • une boucle par créneau SUIVIE d'une boucle par voix ne rendait qu'une voix sur trois. Chacune passait
//   pour contenir l'autre, et celle par voix menait, qui comptait ses voix sur un morceau.
//
// LE MODULE EST PUR : il reçoit le graphe par deux questions, l'aval et l'amont d'un nœud.

/** Un nœud qui ouvre ou referme une boucle par passes. */
export interface BoutDeBoucle {
  id: string;
  /** Ce que la boucle parcourt : une fin ne referme qu'un début de sa sorte. */
  sorte: string;
}

/** Une boucle repérée dans le graphe, avec ce qui la referme. */
export interface BouclePlanifiee {
  debutId: string;
  finsIds: string[];
}

export interface LiensDuGraphe {
  descendantsDe: (id: string) => readonly string[];
  ancetresDe: (id: string) => readonly string[];
}

/**
 * Rattache chaque fin à un début de sa sorte, un seul.
 *
 * DU DEDANS VERS LE DEHORS, comme des parenthèses : une fin referme, parmi les débuts de sa sorte qui
 * l'alimentent et qu'aucune fin en amont n'a refermés, le plus intérieur, celui qui descend des autres.
 * Un début peut avoir plusieurs fins, une par branche. Une seconde fin à la suite de la première ne
 * referme rien : la boucle l'est déjà, et elle laisse passer ce qu'elle reçoit.
 *
 * UN CONTENU QUI NE CONSULTE PAS SA PLACE n'est branché à aucun début. Sa fin prend alors un début de sa
 * sorte qu'aucune fin ne suit.
 *
 * QUAND DEUX DÉBUTS SE VALENT, que rien dans les câbles ne départage, le dernier posé est le plus
 * intérieur. Les deux lectures sont possibles ; celle-ci donne au moins une boucle à chaque fin.
 */
export function apparierLesFins(
  debuts: readonly BoutDeBoucle[], fins: readonly BoutDeBoucle[], { descendantsDe, ancetresDe }: LiensDuGraphe,
): BouclePlanifiee[] {
  const aval = new Map(debuts.map((d) => [d.id, new Set(descendantsDe(d.id))]));
  const amont = new Map(fins.map((f) => [f.id, new Set(ancetresDe(f.id))]));
  const finsDe = new Map<string, string[]>(debuts.map((d) => [d.id, []]));
  const finsEnAmont = (f: BoutDeBoucle) =>
    fins.filter((g) => g.id !== f.id && g.sorte === f.sorte && amont.get(f.id)!.has(g.id)).length;

  for (const f of [...fins].sort((a, b) => finsEnAmont(a) - finsEnAmont(b))) {
    const sien = amont.get(f.id)!;
    const ouverts = debuts.filter((d) => d.sorte === f.sorte && !finsDe.get(d.id)!.some((g) => sien.has(g)));
    let candidats = ouverts.filter((d) => sien.has(d.id));
    if (candidats.length === 0) {
      candidats = ouverts.filter((d) => !fins.some((g) => g.sorte === d.sorte && aval.get(d.id)!.has(g.id)));
    }
    if (candidats.length === 0) continue;
    const interieur = candidats.find((c) => candidats.every((o) => o === c || aval.get(o.id)!.has(c.id)));
    finsDe.get((interieur ?? candidats[candidats.length - 1]).id)!.push(f.id);
  }
  // L'ordre des fins d'un début est celui du graphe, et non celui où elles ont été traitées.
  return debuts.map((d) => ({
    debutId: d.id, finsIds: fins.filter((f) => finsDe.get(d.id)!.includes(f.id)).map((f) => f.id),
  }));
}

/**
 * Vrai quand `a` mène `b` : `b` fait tous ses tours à chaque tour de `a`.
 *
 * LE DÉBUT TRANCHE D'ABORD. Un début qui descend d'un autre reçoit ce que l'autre boucle produit, et doit
 * recompter ses morceaux à chaque tour d'elle : elle le mène, qu'il soit dans son ventre ou à sa suite.
 * Les fins ne parlent qu'à défaut, pour un contenu qui ne consulte pas sa place. Lues à égalité, elles
 * disaient le contraire dès que deux boucles se suivaient, la seconde fin descendant de la première.
 */
function mene(a: BouclePlanifiee, b: BouclePlanifiee, { descendantsDe, ancetresDe }: LiensDuGraphe): boolean {
  if (descendantsDe(a.debutId).includes(b.debutId)) return true;
  if (descendantsDe(b.debutId).includes(a.debutId)) return false;
  return a.finsIds.some((fa) => b.finsIds.some((fb) => fb !== fa && ancetresDe(fa).includes(fb)));
}

/**
 * Les boucles, de celle qui mène à celle qui est menée ; `independantes` quand deux n'ont aucun lien.
 *
 * CHACUNE SORT QUAND PLUS RIEN NE LA MÈNE, et non par un tri : un comparateur qui répond « égales » à deux
 * boucles sans lien n'est pas un ordre, et un tri laissait alors passer une boucle devant celle qui la
 * mène. Un cycle, qu'un vieux projet peut porter, rend la première du graphe et poursuit.
 */
export function ordonnerLesBoucles(
  brutes: readonly BouclePlanifiee[], liens: LiensDuGraphe,
): { boucles: BouclePlanifiee[]; independantes: boolean } {
  const independantes = brutes.some((a, i) => brutes.slice(i + 1).some((b) => !mene(a, b, liens) && !mene(b, a, liens)));
  const restantes = [...brutes];
  const boucles: BouclePlanifiee[] = [];
  while (restantes.length > 0) {
    const libre = restantes.findIndex((b) => !restantes.some((a) => a !== b && mene(a, b, liens)));
    boucles.push(...restantes.splice(Math.max(0, libre), 1));
  }
  return { boucles, independantes };
}

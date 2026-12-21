// audio/decibels.ts — Le décibel d'amplitude, dans les deux sens, écrit une fois.
//
// POURQUOI CE MODULE EXISTE. Le dépôt n'avait aucun canonique pour `20 · log10(x)` : la formule
// était écrite quatre-vingt-une fois dans trente-six fichiers (relevé du 2026-10-31, lot 4 de la
// revue), et sept fichiers tenaient chacun leur lambda `enDb` ou `dB`, avec chacun son plancher
// (`-120`, `-180`, `-240`, `-Infinity`, `1e-9`, `1e-12`, `PLANCHER_DB`). Les planchers ne sont pas
// ici, et c'est voulu : ils disent ce que CE site tient pour le silence, et les unifier changerait
// ce que chaque nœud affiche ou décide. Chaque appelant garde le sien, autour de ce seul calcul.
//
// C'EST L'AMPLITUDE, NON LA PUISSANCE : `10 · log10(x)`, qu'une trentaine de sites écrivent pour une
// énergie ou une puissance, n'est pas ce module.

/** Un rapport d'amplitude en décibels : `20 · log10(x)`. Zéro rend `-Infinity`, comme le logarithme. */
export const versDb = (x: number): number => 20 * Math.log10(x);

/** L'inverse : le rapport d'amplitude que vaut `db` décibels. */
export const depuisDb = (db: number): number => Math.pow(10, db / 20);

/**
 * Les rapports d'amplitude de décibels donnés échantillon par échantillon : `depuisDb`, une fois par palier.
 *
 * POURQUOI UNE BOUCLE, mesuré le 2026-12-21 dans la page d'Electron sur 3 min 56 à 44,1 kHz : écrite
 * `Float32Array.from(decibels, depuisDb)`, la conversion tenait le fil 1,85 s, et c'était le gel de l'« Amplificateur » ;
 * en boucle, 0,25 s, aux mêmes bits. PAR PALIER : un gain constant, le cas sans courbe branchée, ne calcule plus
 * qu'une puissance, et le même chemin sert la courbe.
 */
export function depuisDbParEchantillon(decibels: ArrayLike<number>): Float32Array<ArrayBuffer> {
  const rapports = new Float32Array(decibels.length);
  let db = Number.NaN;
  let rapport = Number.NaN;
  for (let i = 0; i < decibels.length; i++) {
    const v = decibels[i];
    if (v !== db) { db = v; rapport = depuisDb(v); }
    rapports[i] = rapport;
  }
  return rapports;
}

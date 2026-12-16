// audio/reverbes-niveau.ts — Une seule loi de mélange et un calage en énergie pour les réverbérations.
//
// POURQUOI CE MODULE. Le 2026-12-16, la comparaison des huit réverbérations sur le même son d'essai les
// a trouvées séparées de 8,5 LU à leurs réglages par défaut, alors qu'aucune ne porte de réglage de
// niveau. Deux causes se cumulaient : « Mix » valait un fondu croisé linéaire chez six d'entre elles
// et un ajout au son sec chez les deux dernières, et le chemin mouillé de chaque convolution dépendait
// de la normalisation propre au convolueur ou d'un calage sur la crête.
//
// DEUX RÈGLES, ICI, POUR QUE LES HUIT NE DIVERGENT PLUS :
// - le mélange est un fondu croisé à puissance constante : sec = cos(m·π/2), mouillé = sin(m·π/2).
//   À 0 % le son sec seul, à 100 % le mouillé seul ; à 50 %, deux signaux décorrélés gardent leur
//   énergie au lieu de perdre 3 dB comme un fondu linéaire ;
// - le mouillé rendu est calé sur l'énergie de l'entrée, et une réponse impulsionnelle est ramenée
//   à l'unité d'énergie par canal (somme des carrés = 1).
//
// Ce fichier ne porte QUE du calcul pur, sans `AudioBuffer` : les workers y accèdent et le calage
// des tampons rendus vit dans `reverbes-niveau-rendu.ts`.

/** Les gains d'un fondu croisé à puissance constante, pour une part de mouillé entre 0 et 1. */
export function gainsMelange(part: number): { sec: number; humide: number } {
  const m = Number.isFinite(part) ? Math.min(1, Math.max(0, part)) : 0;
  // Les bornes sont exactes : cos(π/2) vaut 6e-17 et laisserait fuir un souffle de son sec à 100 %.
  if (m === 0) return { sec: 1, humide: 0 };
  if (m === 1) return { sec: 0, humide: 1 };
  const angle = (m * Math.PI) / 2;
  return { sec: Math.cos(angle), humide: Math.sin(angle) };
}

/** Le facteur qui ramène une réponse à l'unité d'énergie ; zéro pour une réponse muette. */
export function facteurEnergie(h: ArrayLike<number>): number {
  let energie = 0;
  for (let i = 0; i < h.length; i++) energie += h[i] * h[i];
  return energie > 1e-18 ? 1 / Math.sqrt(energie) : 0;
}

/** Énergie d'un signal : la somme des carrés de ses échantillons. */
export function energieSignal(x: ArrayLike<number>, longueur = x.length): number {
  let e = 0;
  const n = Math.min(longueur, x.length);
  for (let i = 0; i < n; i++) e += x[i] * x[i];
  return e;
}

/**
 * Le facteur qui amène un mouillé à l'énergie de son entrée.
 *
 * L'énergie de la réponse ne suffit pas : une réponse unitaire peut favoriser les fréquences d'un
 * son tenu et le rendre cinq fois plus fort. On cale donc le mouillé rendu, comme le faisait déjà
 * la réverbération velours sur la crête, mais sur l'énergie et non sur le maximum.
 */
export function facteurCalageEnergie(mouille: ArrayLike<number>, longueur: number, energieEntree: number): number {
  const e = energieSignal(mouille, longueur);
  if (e <= 1e-20) return 1;
  return Math.sqrt(Math.max(0, energieEntree) / e);
}

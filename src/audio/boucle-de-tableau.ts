// audio/boucle-de-tableau.ts — Un tableau typé calculé élément par élément, en boucle, et non par `XxxArray.from`.
//
// POURQUOI CE MODULE, MESURÉ LE 2026-12-21 dans la page d'Electron sur 10,4 millions d'éléments (3 min 56 à 44,1 kHz).
// `Float32Array.from(source, fonction)` passe par le protocole d'itération et range chaque valeur avant de la
// convertir : 1,6 s pour `v * g`, 2,0 s pour `Math.pow(10, v / 20)`, 1,1 s pour la forme `{ length: n }`. La même
// boucle, appelée par des sites qui lui passent chacun leur fonction : 0,15 s, 0,37 s et 0,62 s, aux mêmes octets.
// C'était le gel de l'« Amplificateur », 1,96 s sur 3 min 56, et la tournure était écrite soixante fois.
//
// CE QUE CES BOUCLES GARDENT DE `from`, pour rendre les mêmes octets : la fonction reçoit la valeur et son rang, dans
// l'ordre, une fois chacun, et la valeur rendue est rangée par la même conversion qu'une affectation. Une longueur
// se lit comme `{ length: n }` la lisait : tronquée, et nulle si elle n'est pas positive.
//
// `audio/boucle-de-tableau.test.ts` refuse désormais `XxxArray.from(source, fonction)` dans `src/`.

/** La longueur qu'un `{ length: n }` donne à `XxxArray.from` : tronquée, et nulle si elle n'est pas positive. */
const longueurDe = (n: number): number => (n > 0 ? Math.trunc(n) : 0);

/** `Float32Array.from(source, f)`, en boucle. */
export function float32Depuis<T>(source: ArrayLike<T>, f: (v: T, i: number) => number): Float32Array<ArrayBuffer> {
  const n = source.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = f(source[i], i);
  return out;
}

/** `Float32Array.from({ length: longueur }, (_, i) => f(i))`, en boucle. */
export function float32Par(longueur: number, f: (i: number) => number): Float32Array<ArrayBuffer> {
  const n = longueurDe(longueur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = f(i);
  return out;
}

/** `Float64Array.from(source, f)`, en boucle. */
export function float64Depuis<T>(source: ArrayLike<T>, f: (v: T, i: number) => number): Float64Array<ArrayBuffer> {
  const n = source.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = f(source[i], i);
  return out;
}

/** `Float64Array.from({ length: longueur }, (_, i) => f(i))`, en boucle. */
export function float64Par(longueur: number, f: (i: number) => number): Float64Array<ArrayBuffer> {
  const n = longueurDe(longueur);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = f(i);
  return out;
}

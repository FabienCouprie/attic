// audio/parole-melodie/intonation.ts — Les durées et la hauteur d'une phrase dite, prises à la musique.
//
// LA VOYELLE COMMENCE SUR SA NOTE. C'est elle que l'oreille entend comme l'attaque d'une syllabe ; les
// consonnes qui la précèdent se disent avant, sur le temps de la voyelle d'avant, et gardent la durée
// qu'elles ont en parlant : une consonne étirée ne se comprend plus, une voyelle étirée, si.
//
// LA HAUTEUR GLISSE, ELLE NE SAUTE PAS. D'une note à la suivante, la voix passe par toutes les hauteurs
// intermédiaires, en demi-cosinus : c'est ce qui sépare une parole d'un chant, qui tient ses notes.
// À la fin d'une phrase du texte elle retombe, de trois demi-tons au plus.
//
// L'UNITÉ EST LA TRAME DU MODÈLE, 25 ms, avec deux points de hauteur par trame. Une voyelle tombe donc
// à 12,5 ms près dans la phrase ; la première, elle, est posée à l'échantillon par l'appelant.
//
// CE QUI NE TIENT PAS PREND DU RETARD, ET LE DIT. Une voyelle garde deux trames au moins : devant trop
// de syllabes, les consonnes cèdent d'abord, puis la phrase glisse après la musique et la rattrape dès
// qu'elle le peut. `retard` porte le plus grand écart.
import type { PhraseADire } from "./repartition";

/** Une trame du modèle, en secondes, et son nombre d'échantillons à 24 kHz. */
export const TRAME = 0.025;
export const ECHANTILLONS_PAR_TRAME = 600;

/** Une syllabe posée : la trame où sa voyelle commence, et son nombre de trames. */
interface Pose { debut: number; duree: number }

export interface PhrasePosee {
  /** Les trames de chaque signe, dans l'ordre des signes. */
  durees: number[];
  poses: Pose[];
  /** L'instant de la première trame, en secondes ; négatif, son début ne s'entend pas. */
  origine: number;
  /** L'instant où la parole s'arrête, dernière consonne comprise. */
  fin: number;
  retard: number;
}

export interface OptionsDePose {
  /** La part du rythme de la musique : 1 entière, 0 pour le débit de la parole. */
  rythme: number;
  /** L'instant avant lequel rien ne peut se dire : la fin de la phrase d'avant, ou zéro. */
  libre: number;
  /** L'instant où la phrase d'après commence à se dire. */
  limite: number;
}

const somme = (v: readonly number[], de = 0, a = v.length): number => {
  let s = 0;
  for (let i = de; i < a; i++) s += v[i];
  return s;
};

/** Ce que durent les consonnes qui précèdent la première voyelle, en secondes. */
export const attaque = (naturelles: readonly number[], noyau: readonly [number, number][]): number =>
  somme(naturelles, 1, noyau[0][0]) * TRAME;

/**
 * Les trames de chaque signe. `naturelles` sont celles que le modèle aurait prises ; le premier et le
 * dernier signe sont les bornes muettes du modèle, qui gardent les leurs.
 */
export function poserLaPhrase(
  phrase: PhraseADire, naturelles: readonly number[], noyau: readonly [number, number][], o: OptionsDePose,
): PhrasePosee {
  const d = [...naturelles], { syllabes } = phrase, dernier = syllabes.length - 1, bout = d.length - 1;
  const premiere = Math.max(syllabes[0].t, o.libre + attaque(naturelles, noyau));
  const t0 = somme(d, 0, noyau[0][0]);
  const origine = premiere - t0 * TRAME;
  /** Une trame visée, entre le débit de la parole et l'instant de la musique. */
  const viser = (naturelle: number, instant: number) =>
    Math.round((1 - o.rythme) * naturelle + o.rythme * (instant - origine) / TRAME);

  const coda = somme(d, noyau[dernier][1] + 1, bout);
  const finNaturelle = somme(naturelles, 0, bout);
  // Un silence qui suit laisse la dernière syllabe finir à sa longueur, sans la couper avec sa note.
  const s = syllabes[dernier], longueur = somme(naturelles, noyau[dernier][0], bout) * TRAME;
  const finMusicale = Math.min(o.limite, Math.max(s.fin, s.t + longueur));

  const poses: Pose[] = [];
  let ici = t0, retard = premiere - syllabes[0].t;
  noyau.forEach(([a, b], k) => {
    const consonnes: number[] = [];
    for (let i = b + 1; i < (k < dernier ? noyau[k + 1][0] : bout); i++) consonnes.push(i);
    const cible = k < dernier
      ? viser(somme(naturelles, 0, noyau[k + 1][0]), syllabes[k + 1].t)
      : viser(finNaturelle, finMusicale);
    const minimum = Math.max(2, b - a + 1);
    let place = cible - ici - (k < dernier ? somme(consonnes.map((i) => d[i])) : coda);
    while (place < minimum) {
      const longue = consonnes.filter((i) => d[i] > 1).sort((x, y) => d[y] - d[x])[0];
      if (longue === undefined) break;
      d[longue]--;
      place++;
    }
    place = Math.max(place, minimum);
    // Dans le noyau, l'accent et la nasale gardent leur part ; la voyelle, son dernier signe, prend le reste.
    const total = somme(naturelles, a, b + 1) || 1;
    let reste = place;
    for (let i = a; i <= b; i++) {
      d[i] = i === b ? reste : Math.max(1, Math.min(reste - (b - i), Math.round(place * naturelles[i] / total)));
      reste -= d[i];
    }
    poses.push({ debut: ici, duree: place });
    ici += place + somme(consonnes.map((i) => d[i]));
    if (k < dernier) retard = Math.max(retard, (ici - cible) * TRAME);
  });
  return { durees: d, poses, origine, fin: origine + ici * TRAME, retard };
}

/**
 * La hauteur de chaque demi-trame, en hertz.
 *
 * LE SILENCE RESTE CELUI DU MODÈLE : là où il n'annonce aucune voix, sa valeur est gardée. Une consonne
 * sourde, elle, reçoit la hauteur de la musique sans que cela s'entende.
 */
export function courbeDeHauteur(phrase: PhraseADire, pose: PhrasePosee, predite: ArrayLike<number>): Float32Array {
  const points: [demiTrame: number, midi: number][] = [];
  phrase.syllabes.forEach((s, k) => {
    const { debut, duree } = pose.poses[k];
    // La cible s'atteint dans la voyelle et non à son bord, où l'oreille n'entend encore que l'attaque.
    const entree = Math.min(duree * 0.45, 3);
    s.points.forEach((p, i) => {
      const place = 2 * (debut + entree + (i === 0 ? 0 : (duree - entree) * (p.t - s.t) / (s.fin - s.t)));
      points.push([Math.max(place, (points[points.length - 1]?.[0] ?? -1) + 1), p.midi]);
    });
  });
  const midi = new Float64Array(predite.length), fin = points[points.length - 1];
  let k = 0;
  for (let i = 0; i < midi.length; i++) {
    if (i <= points[0][0]) { midi[i] = points[0][1]; continue; }
    if (i >= fin[0]) { midi[i] = fin[1] - (phrase.retombe ? Math.min(3, 0.12 * (i - fin[0])) : 0); continue; }
    while (points[k + 1][0] <= i) k++;
    const [a, de] = points[k], [b, vers] = points[k + 1];
    midi[i] = de + (vers - de) * (0.5 - 0.5 * Math.cos(Math.PI * (i - a) / (b - a)));
  }
  const out = new Float32Array(predite.length);
  for (let i = 0; i < out.length; i++) {
    if (predite[i] < SANS_VOIX) { out[i] = predite[i]; continue; }
    const a = midi[Math.max(0, i - 1)], b = midi[Math.min(midi.length - 1, i + 1)];
    out[i] = 440 * 2 ** (((a + midi[i] + b) / 3 - 69) / 12);
  }
  return out;
}

/** Sous cette hauteur, en hertz, le modèle annonce un silence. */
const SANS_VOIX = 60;

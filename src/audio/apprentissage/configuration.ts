// audio/apprentissage/configuration.ts — Ce qu'est un modèle de composition : sa taille, ses poids, leur ordre.
//
// UN PETIT DÉCODEUR, et rien d'autre : une table de mots, des positions apprises, `couches` blocs faits
// d'une attention tournée vers le passé puis d'un étage dense quatre fois plus large, et la même table
// pour sortir. L'ordre des poids écrit ici est celui du fichier sur le disque, de la carte graphique
// et de la composition sur le processeur : un seul endroit le dit.
//
// LES POIDS DE DÉPART SONT TIRÉS D'UNE GRAINE, et non du hasard de la carte : le même modèle à blanc,
// posé sur le même corpus avec les mêmes réglages, repart du même point.

import { creerAleatoire } from "../../core/hasard";
import { COUCHES_DE_LECTURE } from "./idee";
import { normale, SORTIES_DU_JEU } from "./jeu";
import type { FormeModele, TailleModele } from "./modele-valeur";

export type { FormeModele, TailleModele } from "./modele-valeur";

/** Les trois tailles offertes. La moyenne est celle de l'essai du 2026-12-21. */
export const TAILLES: Record<TailleModele, Omit<FormeModele, "contexte">> = {
  petite: { largeur: 128, couches: 4, tetes: 4 },
  moyenne: { largeur: 192, couches: 4, tetes: 6 },
  grande: { largeur: 256, couches: 6, tetes: 8 },
};

/** Les mémoires offertes, en signes. L'attention de chaque signe à tous les autres coûte leur carré. */
export const CONTEXTES = [256, 512, 1024].map(String);

/** Un poids du modèle : son nom, son compte, l'écart de son tirage (0 : il part à un ; `RIEN` : à presque zéro), et s'il décroît. */
export interface PoidsDuModele {
  nom: string;
  nombre: number;
  ecart: number;
  decroit: boolean;
}

const RIEN = 1e-9;
/** Ce qui distingue, dans les noms, les couches qui lisent l'idée de celles qui composent. */
export const LECTURE = "lire.";

/** Tous les poids d'un modèle de `mots` jetons, dans l'ordre du fichier. */
export function poidsDuModele(f: FormeModele, mots: number): PoidsDuModele[] {
  const d = f.largeur, s = 0.02, sortie = s / Math.sqrt(2 * f.couches);
  const p = (nom: string, nombre: number, ecart: number, decroit: boolean): PoidsDuModele => ({ nom, nombre, ecart, decroit });
  const blocs = (n: number, avant = "") => Array.from({ length: n }, (_, i) => [
    p(`${avant}gainA.${i}`, d, 0, false),
    p(`${avant}question.${i}`, d * d, s, true),
    p(`${avant}cle.${i}`, d * d, s, true),
    p(`${avant}valeur.${i}`, d * d, s, true),
    p(`${avant}rendu.${i}`, d * d, sortie, true),
    p(`${avant}gainB.${i}`, d, 0, false),
    p(`${avant}monte.${i}`, 4 * d * d, s, true),
    p(`${avant}descend.${i}`, 4 * d * d, sortie, true),
  ]).flat();
  return [
    p("table", mots * d, s, false),
    p("places", f.contexte * d, s, false),
    p("gainFinal", d, 0, false),
    ...blocs(f.couches),
    // LES POIDS DU JEU VIENNENT EN DERNIER : le reste d'un modèle probabiliste a les poids de départ du simple.
    ...(f.jeu ? [p("jeuLu", 2 * d, s, false), p("jeuRendu", d * SORTIES_DU_JEU, s, false)] : []),
    // Le petit réseau qui lit l'idée dans la pièce, puis ce qui la résume, son échelle, et ce qui la rend aux notes.
    // L'IDÉE PART PRESQUE MUETTE. Rendue aussi fort que les signes, elle en couvrait la voix à chaque place, et le modèle
    // apprenait deux fois moins bien : 0,34 à la validation contre 0,14 pour le simple, mesuré le 2026-12-21.
    // L'ÉCHELLE ET CE QUE LA FICHE FAIT ATTENDRE NE S'APPRENNENT PAS : ils se relèvent lot après lot, et se gardent avec le reste.
    ...(f.idee ? [...blocs(COUCHES_DE_LECTURE, LECTURE), p("gainIdee", d, 0, false), p("ideeLue", d * f.idee, s, false), p("ideeEchelle", (1 + f.idee) * f.idee, 0, false), p("ideeAttendue", mots * f.idee, RIEN, false), p("ideeRendue", f.idee * d, s / 20, false)] : []),
  ];
}

/** Combien de nombres le modèle apprend. */
export const nombreDePoids = (f: FormeModele, mots: number): number =>
  poidsDuModele(f, mots).reduce((s, p) => s + p.nombre, 0);

/** Les poids d'un modèle, chacun sous son nom, sans copie : des vues sur le même tableau. */
export function vuesDesPoids(f: FormeModele, mots: number, tous: Float32Array): Map<string, Float32Array> {
  const vues = new Map<string, Float32Array>();
  let o = 0;
  for (const p of poidsDuModele(f, mots)) { vues.set(p.nom, tous.subarray(o, o + p.nombre)); o += p.nombre; }
  if (o !== tous.length) throw new Error(`ce modèle demande ${o} poids, il en porte ${tous.length}`);
  return vues;
}

/** Les poids de départ d'un modèle neuf, tirés de sa graine. */
export function poidsDeDepart(f: FormeModele, mots: number, graine: number): Float32Array {
  const tous = new Float32Array(nombreDePoids(f, mots));
  let o = 0;
  for (const [rang, p] of poidsDuModele(f, mots).entries()) {
    // UNE GRAINE PAR POIDS, et non une suite unique : le corps du modèle ne dépend pas du nombre de
    // mots du corpus, qui ne change que la table.
    const r = creerAleatoire((graine * 1000 + rang) >>> 0);
    for (let i = 0; i < p.nombre; i++) tous[o + i] = p.ecart > 0 ? normale(r) * p.ecart : 1;
    o += p.nombre;
  }
  return tous;
}

/**
 * Les poids d'un modèle porté à un vocabulaire plus grand, dont les premiers mots sont les siens.
 *
 * SERT À REPARTIR D'UN MODÈLE DÉJÀ APPRIS sur un autre corpus : ce qu'il sait reste, et les mots qu'il
 * n'a jamais vus reçoivent un poids de départ.
 */
export function etendreLesPoids(f: FormeModele, avant: number, apres: number, poids: Float32Array, graine: number): Float32Array {
  if (apres === avant) return poids.slice();
  const neufs = poidsDeDepart(f, apres, graine), places = vuesDesPoids(f, apres, neufs);
  for (const [nom, sus] of vuesDesPoids(f, avant, poids)) places.get(nom)!.set(sus);
  return neufs;
}

/** Le nombre de poids écrit pour être lu : « 1,9 M ». */
export function ecrireNombre(n: number, anglais: boolean): string {
  const [x, u] = n >= 1e6 ? [n / 1e6, " M"] : n >= 1e4 ? [n / 1e3, " k"] : [n, ""];
  const t = u ? x.toFixed(1) : String(Math.round(x));
  return (anglais ? t : t.replace(".", ",")) + u;
}

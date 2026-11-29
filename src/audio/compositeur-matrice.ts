// audio/compositeur-matrice.ts — Les comptes de la matrice d'activité que les voix présentes peuvent
// tenir : combien de voix jouent aux premières sections, aux dernières, et au milieu.
//
// LOT L0 DU PLAN DU 2026-11-29 (« Composer par styles »). LA FAUTE QU'IL RÉPARE, mesurée : retirer des
// voix laissait à la matrice des comptes qu'aucun choix de voix ne pouvait tenir, et la recherche
// exacte rendait « aucune matrice ». Le compositeur bornait déjà les comptes au NOMBRE de voix ; il ne
// regardait ni leurs fenêtres d'entrée et de sortie, ni leurs parts. Huit ensembles sur dix-huit
// tombaient avant la correction (`compositeur-matrice.test.ts`, cinq graines chacun), pour trois
// raisons :
//   · sans nappe, sans arpège ni batterie : « Entrée » 1,2,3,4 voulait quatre voix à la quatrième
//     section, quand la mélodie et le contrechant n'entrent qu'à la cinquième (`entree=5-`) ;
//   · l'accompagnement seul : une section ne descend jamais sous une voix, donc la voix seule joue
//     tout le morceau, et sa part de 30 à 70 % ne le permet pas ;
//   · la batterie et les claves seules : les claves n'entrent qu'à la cinquième section.
// Sur trente graines, un neuvième tombait aussi, et il tombait déjà avant : sans la basse, graine 25,
// bloqué sur la part de la mélodie. Ses parts faisaient 4,0 voix pour 3,75 voix tirées en moyenne.
//
// LES RÈGLES, dans l'ordre. Une section se compte depuis 0, une position de la fin depuis 1.
//   0. Quand aucune voix n'a le droit de jouer à la première section, la fenêtre d'entrée des voix qui
//      s'ouvre la première s'ouvre dès la première section ; de même à la dernière, pour la sortie. Un
//      ensemble réduit ne commence pas par des sections muettes parce que ses voix étaient écrites
//      pour entrer après d'autres : la batterie seule commence le morceau.
//   1. Le compte d'« Entrée » de la section k ne dépasse pas le nombre de voix qui ont le droit d'y
//      jouer, celles dont la fenêtre d'entrée s'ouvre au plus tard à k + 1.
//   2. Le compte de « Sortie » à la position j de la fin ne dépasse pas le nombre de voix qui ont le
//      droit d'y jouer, celles dont la sortie est permise à j ou plus près de la fin.
//   3. Le maximum du milieu ne dépasse pas le nombre de voix, et le minimum ne dépasse pas le maximum.
//   4. Les comptes d'« Entrée » se prolongent tant que la section qui suit a moins de voix permises que
//      ce maximum : chaque compte ajouté répète le dernier, borné comme à la règle 1. De même pour la
//      « Sortie », vers le début. Le milieu tire ses comptes jusqu'au maximum, sans regarder quelles
//      voix y ont le droit : une mélodie qui n'entre qu'à la sixième section laissait la cinquième
//      tirer deux voix quand la basse seule y était permise. Borner le seul minimum ne suffisait pas.
//   5. Les parts maximales couvrent, avec une marge de 1,2, le nombre moyen de voix que la matrice
//      tirera : sinon, elles s'élargissent toutes dans la même proportion, sans passer 100 %, jusqu'à
//      le couvrir. Des voix écrites pour un ensemble jouent plus quand il se réduit, chacune gardant
//      son rang, et la voix seule joue tout ce que sa fenêtre permet. Ce nombre moyen s'estime sur un
//      morceau de SEIZE sections, celui de la grille par défaut (64 mesures, une section toutes les
//      quatre) : les comptes d'entrée et de sortie, puis le milieu au centre de ses bornes. LA MARGE EST
//      MESURÉE : la grille par défaut a 4,9 voix de parts pour 4,5 voulues, le tutti 5,4 pour 5,25, et
//      les deux restent intacts ; sans la basse, 4,0 pour 4,5, s'élargit.
// UNE RÈGLE ÉCARTÉE, parce que rien ne la demandait : borner aussi le minimum à la somme des parts
// maximales, en voix entières. Retirée du module, le test est resté vert sur ses vingt ensembles et
// trente graines ; la règle 5 suffit, et une règle que rien ne prouve ne se garde pas.
// Ce sont des BORNES : un compte que les voix tiennent n'est jamais touché, et la grille par défaut à
// sept voix rend les mêmes comptes et les mêmes parts qu'avant.

import type { ContraintesVoix } from "./soundhelix-arrangement";

/** Les comptes d'une matrice : ceux des premières et des dernières sections, et les bornes du milieu. */
export interface ComptesMatrice {
  entree: number[];
  sortie: number[];
  min: number;
  max: number;
}

/** Les comptes que les voix tiennent, et les contraintes de voix qu'il a fallu ouvrir pour cela. */
export interface ComptesTenables extends ComptesMatrice {
  /** Les voix dont la fenêtre d'entrée s'ouvre dès la première section (règle 0). */
  entreesOuvertes: string[];
  /** Les voix dont la sortie est permise jusqu'à la dernière section (règle 0). */
  sortiesOuvertes: string[];
  /** La part maximale élargie de chaque voix qui en change (règle 5), en pour cent. */
  parts: Record<string, number>;
}

/** Le morceau sur lequel s'estime le nombre moyen de voix (règle 5) : celui de la grille par défaut. */
export const SECTIONS_DE_REFERENCE = 16;

/** Au plus autant de comptes prolongés (règle 4) que de sections dans le plus long morceau. */
const SECTIONS_MAX = 512;

/** Ce que les parts maximales doivent couvrir au-delà du nombre moyen de voix (règle 5). */
export const MARGE_DES_PARTS = 1.2;

/** Les voix dont la borne `cle` est la plus petite, quand aucune ne tombe à 1. */
function lesPlusPrecoces(voix: readonly ContraintesVoix[], cle: "entree" | "sortie"): string[] {
  if (voix.length === 0 || voix.some((v) => v[cle].min <= 1)) return [];
  const m = Math.min(...voix.map((v) => v[cle].min));
  return voix.filter((v) => v[cle].min === m).map((v) => v.nom);
}

/** Les parts maximales élargies dans la même proportion jusqu'à `voulue`, chacune bornée à 100. */
function elargir(voix: readonly ContraintesVoix[], voulue: number): Record<string, number> {
  const parts = new Map(voix.map((v) => [v.nom, Math.min(100, v.part.max)]));
  for (let tour = 0; tour < voix.length; tour++) {
    const somme = [...parts.values()].reduce((t, x) => t + x, 0);
    if (somme >= voulue || [...parts.values()].every((x) => x >= 100)) break;
    for (const [nom, p] of parts) parts.set(nom, Math.min(100, Math.ceil(p * (voulue / somme))));
  }
  return Object.fromEntries(voix.filter((v) => parts.get(v.nom)! !== Math.min(100, v.part.max)).map((v) => [v.nom, parts.get(v.nom)!]));
}

/**
 * Les comptes bornés à ce que les voix présentes peuvent tenir. Sans `ouvrir`, aucune contrainte de voix
 * ne s'ouvre (règles 0 et 5) : les lignes que la grille écrit elle-même ne sont pas récrites, et des
 * comptes calculés sur des fenêtres ouvertes ne leur correspondraient pas.
 */
export function comptesTenables(voix: readonly ContraintesVoix[], c: ComptesMatrice, ouvrir = true): ComptesTenables {
  const n = voix.length;
  const ouvreLeDebut = ouvrir && (c.entree.length > 0 ? c.entree[0] : c.min) > 0;
  const ouvreLaFin = ouvrir && (c.sortie.length > 0 ? c.sortie[c.sortie.length - 1] : c.min) > 0;
  const entreesOuvertes = ouvreLeDebut ? lesPlusPrecoces(voix, "entree") : [];
  const sortiesOuvertes = ouvreLaFin ? lesPlusPrecoces(voix, "sortie") : [];
  const ouvertes = voix.map((v) => ({
    ...v,
    entree: entreesOuvertes.includes(v.nom) ? { ...v.entree, min: 1 } : v.entree,
    sortie: sortiesOuvertes.includes(v.nom) ? { ...v.sortie, min: 1 } : v.sortie,
  }));
  const permisesAEntree = (k: number) => ouvertes.filter((v) => v.entree.min <= k + 1).length;
  const permisesALaFin = (j: number) => ouvertes.filter((v) => v.sortie.min <= j).length;
  const entree = c.entree.map((x, k) => Math.min(x, permisesAEntree(k)));
  const sortie = c.sortie.map((x, k) => Math.min(x, permisesALaFin(c.sortie.length - k)));
  const max = Math.min(c.max, n);
  const min = Math.min(c.min, max);
  while (entree.length < SECTIONS_MAX && permisesAEntree(entree.length) < max) {
    entree.push(Math.min(entree.at(-1) ?? max, permisesAEntree(entree.length)));
  }
  while (sortie.length < SECTIONS_MAX && permisesALaFin(sortie.length + 1) < max) {
    sortie.unshift(Math.min(sortie[0] ?? max, permisesALaFin(sortie.length + 1)));
  }
  const somme = (l: readonly number[]) => l.reduce((t, x) => t + x, 0);
  const auCentre = Math.max(0, SECTIONS_DE_REFERENCE - entree.length - sortie.length);
  const moyenne = (somme(entree) + somme(sortie) + ((min + max) / 2) * auCentre) / SECTIONS_DE_REFERENCE;
  const parts = ouvrir ? elargir(voix, 100 * Math.max(min, moyenne * MARGE_DES_PARTS)) : {};
  return { entree, sortie, min, max, entreesOuvertes, sortiesOuvertes, parts };
}

/** La borne `cle=a-b` d'une ligne de voix, récrite par `f` ; une ligne sans elle reste telle quelle. */
function recrire(ligne: string, cle: string, f: (a: string, b: string) => string): string {
  return ligne.replace(new RegExp(`\\b${cle}=(\\d*)(-?)(\\d*)`), (_, a: string, tiret: string, b: string) => `${cle}=${f(a, tiret ? b : a)}`);
}

/** La ligne d'une voix dans la matrice, ouverte comme les comptes tenables le demandent. */
export function ouvrirLaLigne(ligne: string, t: ComptesTenables): string {
  const nom = ligne.trim().split(/\s+/)[0];
  let out = ligne;
  if (t.entreesOuvertes.includes(nom)) out = recrire(out, "entree", (_, b) => `1-${b}`);
  if (t.sortiesOuvertes.includes(nom)) out = recrire(out, "sortie", (_, b) => `1-${b}`);
  const part = t.parts[nom];
  if (part !== undefined) out = recrire(out, "part", (a) => `${a === "" ? 0 : a}-${part}`);
  return out;
}

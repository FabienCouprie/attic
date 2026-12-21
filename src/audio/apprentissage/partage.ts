// audio/apprentissage/partage.ts — Partager un corpus en trois : apprendre, surveiller, éprouver.
//
// POURQUOI TROIS PARTS. Un modèle jugé sur les pièces qu'il a lues a toujours l'air bon : il peut les
// savoir par cœur. La VALIDATION, jamais apprise, dit pendant l'apprentissage quand s'arrêter. Mais on
// choisit le modèle sur elle, elle n'est donc plus neutre : le TEST, regardé une seule fois à la fin, dit
// ce qu'il vaut.
//
// CE QUI NE SE SÉPARE JAMAIS : deux versions d'une même œuvre, et deux pièces aux mêmes notes. Une sœur
// dans chaque part ferait réussir le test par la mémoire.
//
// LES ALLIANCES JAMAIS VUES sont le test le plus exigeant. Le modèle a entendu des valses, des airs
// lents, des airs à la trompette, mais aucune valse lente à la trompette : la jouer demande d'avoir
// compris chaque mot séparément.

import { creerAleatoire } from "../../core/hasard";
import type { Corpus, PieceDuCorpus } from "../corpus";
import { poserSurGrille } from "./grille";
import { empreinteDeGrille } from "./modele";

export type FaconDePartager = "hasard" | "alliances";
export type Part = "apprentissage" | "validation" | "test";

export interface Partage {
  parts: Record<Part, PieceDuCorpus[]>;
  /** Les alliances d'étiquettes gardées pour le test, écrites « lent · majeur · valse ». */
  alliances: string[];
  /** Les étiquettes dont les alliances sont faites. */
  cles: string[];
  /** Combien de lots de pièces inséparables comptent plus d'une pièce. */
  lies: number;
}

/** Les pièces qui ne se séparent pas : même groupe, ou mêmes notes. Chaque lot est rendu dans l'ordre du corpus. */
export function lotsInseparables(pieces: readonly PieceDuCorpus[]): PieceDuCorpus[][] {
  const chef = pieces.map((_, i) => i);
  const trouver = (i: number): number => { while (chef[i] !== i) i = chef[i] = chef[chef[i]]; return i; };
  const premier = new Map<string, number>();
  pieces.forEach((p, i) => {
    for (const cle of [`notes:${empreinteDeGrille(poserSurGrille(p))}`, ...(p.groupe?.trim() ? [`groupe:${p.groupe.trim()}`] : [])]) {
      const deja = premier.get(cle);
      if (deja === undefined) premier.set(cle, i);
      else chef[trouver(i)] = trouver(deja);
    }
  });
  const lots = new Map<number, PieceDuCorpus[]>();
  pieces.forEach((p, i) => { const c = trouver(i); lots.set(c, [...(lots.get(c) ?? []), p]); });
  return [...lots.values()];
}

/**
 * Les étiquettes dont on fait des alliances : celles qui varient, sans être presque un nom par pièce.
 * La mesure en est écartée : elle suit le genre dans presque tous les corpus, et n'ajouterait rien.
 */
export function clesDesAlliances(pieces: readonly PieceDuCorpus[]): string[] {
  const valeurs = new Map<string, Set<string>>();
  for (const p of pieces) for (const [k, v] of Object.entries(p.etiquettes ?? {})) valeurs.set(k, (valeurs.get(k) ?? new Set()).add(v));
  return [...valeurs].filter(([k, v]) => k !== "mesure" && v.size >= 2 && v.size <= Math.max(2, pieces.length / 8)).map(([k]) => k).sort();
}

export function partager(
  corpus: Corpus, { validation, test, facon, graine }: { validation: number; test: number; facon: FaconDePartager; graine: number },
): Partage {
  const r = creerAleatoire(graine), lots = lotsInseparables(corpus.pieces);
  for (let i = lots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [lots[i], lots[j]] = [lots[j], lots[i]]; }
  const n = corpus.pieces.length, vise = { test: Math.round(n * test), validation: Math.round(n * validation) };
  const compte = (l: readonly PieceDuCorpus[][]) => l.reduce((s, x) => s + x.length, 0);
  const lies = lots.filter((l) => l.length > 1).length;
  let reste = lots, duTest: PieceDuCorpus[][] = [], alliances: string[] = [], cles: string[] = [];

  if (facon === "alliances") {
    cles = clesDesAlliances(corpus.pieces);
    const alliance = (p: PieceDuCorpus) => cles.map((k) => p.etiquettes?.[k] ?? "?").join(" · ");
    const parAlliance = new Map<string, number>();
    for (const l of lots) for (const p of l) parAlliance.set(alliance(p), (parAlliance.get(alliance(p)) ?? 0) + 1);
    // CHAQUE VALEUR DOIT RESTER APPRISE : tenir à part toutes les valses ne serait plus une alliance
    // neuve, mais un mot que le modèle n'a jamais lu.
    const restantes = new Map<string, number>();
    const valeursDe = (a: string) => a.split(" · ").map((v, i) => `${i}:${v}`);
    for (const [a, c] of parAlliance) for (const v of valeursDe(a)) restantes.set(v, (restantes.get(v) ?? 0) + c);
    const tenues = new Set<string>();
    let deja = 0;
    for (const a of parAlliance.keys()) {
      const c = parAlliance.get(a)!;
      if (deja >= vise.test) break;
      if (valeursDe(a).some((v) => restantes.get(v)! - c < Math.max(3, c))) continue;
      for (const v of valeursDe(a)) restantes.set(v, restantes.get(v)! - c);
      tenues.add(a);
      deja += c;
    }
    alliances = [...tenues].sort();
    // Un lot inséparable part au test dès qu'une de ses pièces y est.
    duTest = lots.filter((l) => l.some((p) => tenues.has(alliance(p))));
    reste = lots.filter((l) => !duTest.includes(l));
  } else {
    let pris = 0;
    while (pris < reste.length - 2 && compte(reste.slice(0, pris)) < vise.test) pris++;
    duTest = reste.slice(0, pris);
    reste = reste.slice(pris);
  }
  let pris = 0;
  while (pris < reste.length - 1 && compte(reste.slice(0, pris)) < vise.validation) pris++;

  // L'ORDRE DU CORPUS EST RENDU À CHAQUE PART : deux graines qui tirent les mêmes pièces rendent la même part.
  const rang = new Map(corpus.pieces.map((p, i) => [p, i]));
  const ranger = (l: PieceDuCorpus[][]) => l.flat().sort((a, b) => rang.get(a)! - rang.get(b)!);
  return {
    parts: { test: ranger(duTest), validation: ranger(reste.slice(0, pris)), apprentissage: ranger(reste.slice(pris)) },
    alliances, cles, lies,
  };
}

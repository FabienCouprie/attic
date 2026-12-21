// audio/apprentissage/description.ts — Ce qu'un corpus contient, et ce qu'il ne pourra pas apprendre.
//
// UN MODÈLE NE SAIT QUE CE QUE SON CORPUS MONTRE, et assez de fois. Avant d'attendre des minutes, on peut
// déjà voir qu'une étiquette n'a que trois pièces, que deux pièces sur trois sont au piano, ou qu'un mot
// n'est dit qu'une fois. Cette lecture ne juge pas la musique : elle compte.

import type { Corpus, PieceDuCorpus } from "../corpus";
import { etiqueter, MESUREES, motsDe, type Langue } from "./etiquettes";
import { poserSurGrille } from "./grille";
import { empreinteDeGrille } from "./modele";

/** Sous ce nombre de pièces, une valeur est trop rare pour s'apprendre bien. */
export const PIECES_PAR_VALEUR = 30;
/** Sous ce nombre, un corpus entier est petit : le modèle le sait par cœur avant d'avoir compris. */
export const PIECES_POUR_APPRENDRE = 1000;

export interface CompteDEtiquette {
  cle: string;
  valeurs: { valeur: string; n: number }[];
  /** Les pièces qui n'ont pas cette étiquette. */
  sans: number;
}

export interface Description {
  pieces: number;
  notes: number;
  mesures: number;
  secondes: number;
  etiquettes: CompteDEtiquette[];
  phrases: number;
  sansPhrase: number;
  mots: number;
  /** Les mots dits une seule fois dans tout le corpus : le modèle n'en retiendra rien. */
  motsUniques: string[];
  /** Les pièces dont les notes sont celles d'une autre, au ton près. */
  doublons: number;
  /** Les valeurs trop rares, chacune avec son nombre de pièces. */
  rares: { cle: string; valeur: string; n: number }[];
}

/** Les étiquettes d'un corpus, valeur par valeur : celles de la personne d'abord, puis les mesurées. */
export function compterLesEtiquettes(pieces: readonly PieceDuCorpus[]): CompteDEtiquette[] {
  const comptes = new Map<string, Map<string, number>>();
  for (const p of pieces) for (const [k, v] of Object.entries(p.etiquettes ?? {})) {
    const c = comptes.get(k) ?? new Map<string, number>();
    comptes.set(k, c.set(v, (c.get(v) ?? 0) + 1));
  }
  const rang = (k: string) => (MESUREES as readonly string[]).indexOf(k);
  return [...comptes].sort(([a], [b]) => rang(a) - rang(b) || (a < b ? -1 : 1)).map(([cle, c]) => ({
    cle,
    valeurs: [...c].map(([valeur, n]) => ({ valeur, n })).sort((a, b) => b.n - a.n || (a.valeur < b.valeur ? -1 : 1)),
    sans: pieces.length - [...c.values()].reduce((s, n) => s + n, 0),
  }));
}

/** Étiquette chaque pièce, puis compte. Le corpus reçu ne change pas : ses pièces sont copiées. */
export function decrire(corpus: Corpus, l: Langue): { corpus: Corpus; description: Description } {
  const pieces = corpus.pieces.map((p) => etiqueter(p, l)), empreintes = new Set<string>(), fois = new Map<string, number>();
  let notes = 0, mesures = 0, secondes = 0, phrases = 0, sansPhrase = 0;
  for (const p of pieces) {
    const g = poserSurGrille(p);
    empreintes.add(empreinteDeGrille(g));
    notes += p.sequence.notes.length;
    mesures += g.barres.length;
    secondes += p.sequence.notes.reduce((m, n) => Math.max(m, n.fin), 0);
    phrases += p.phrases?.length ?? 0;
    if (!p.phrases?.length) sansPhrase++;
    for (const m of new Set((p.phrases ?? []).flatMap(motsDe))) fois.set(m, (fois.get(m) ?? 0) + 1);
  }
  const etiquettes = compterLesEtiquettes(pieces);
  return {
    corpus: { ...corpus, pieces, langue: l },
    description: {
      pieces: pieces.length, notes, mesures, secondes, etiquettes, phrases, sansPhrase, mots: fois.size,
      motsUniques: [...fois].filter(([, n]) => n === 1).map(([m]) => m).sort(),
      doublons: pieces.length - empreintes.size,
      rares: etiquettes.flatMap((e) => e.valeurs.filter((v) => v.n < PIECES_PAR_VALEUR).map((v) => ({ cle: e.cle, ...v }))),
    },
  };
}

/** Un ou des corpus en un seul. Chaque pièce garde d'où elle vient, et le nom d'une source prise deux fois se distingue. */
export function reunir(corpus: readonly Corpus[], nomDe: (i: number) => string): Corpus {
  const noms = corpus.map((c, i) => c.nom || nomDe(i)), pris = new Set<string>();
  return {
    pieces: corpus.flatMap((c, i) => c.pieces.map((p) => {
      let source = p.source;
      for (let k = 2; pris.has(source); k++) source = `${p.source}-${k}`;
      pris.add(source);
      // UN GROUPE NE VAUT QUE DANS SON CORPUS : « 1 » dans l'un et « 1 » dans l'autre sont deux œuvres.
      return { ...p, source, provenance: p.provenance ?? noms[i], ...(p.groupe ? { groupe: `${noms[i]} · ${p.groupe}` } : {}) };
    })),
    nom: noms.join(" + "),
    ...(corpus[0]?.langue ? { langue: corpus[0].langue } : {}),
  };
}

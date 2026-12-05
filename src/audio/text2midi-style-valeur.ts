// audio/text2midi-style-valeur.ts — La valeur du port « Style appris » : sa forme, et ce qui la reconnaît.
//
// À PART DE `text2midi-style.ts`, ET SANS AUCUN IMPORT : `types-domaine.ts` nomme ce type dans l'union
// des valeurs, et le garde de la frontière du moteur (`docs/frontiere-moteur.test.ts`) suit les imports
// de proche en proche, types compris. Le module du style atteint `i18n.tsx`, donc React, par
// l'encodeur et `text2midi-remi.ts` ; ce module-ci n'atteint rien.

/** Ce qui a suivi un contexte : combien de fois chaque symbole, et en tout. */
export interface Cellule { comptes: Map<number, number>; total: number }

/**
 * Un style appris : ses symboles, et pour chaque longueur de contexte, ce qui a suivi chaque contexte.
 * C'est la valeur du port « Style appris » (`style-appris`), qu'« Apprendre un style » rend.
 */
export interface ModeleDeStyle {
  format: "attic-style-text2midi";
  version: 1;
  ordre: number;
  /** La vue écrit aussi l'octave d'une hauteur (voir `symboleDe` dans `text2midi-style.ts`). */
  registre: boolean;
  symboles: string[];
  /** Le rang de chaque symbole dans `symboles`. */
  index: Map<string, number>;
  /** `tables[k]` : les contextes de k symboles, écrits « id,id,… ». */
  tables: Map<string, Cellule>[];
  /** Les suites et les jetons appris. */
  suites: number;
  jetons: number;
}

export function estStyleAppris(v: unknown): v is ModeleDeStyle {
  const m = v as ModeleDeStyle | null;
  return !!m && typeof m === "object" && m.format === "attic-style-text2midi" && m.version === 1
    && Array.isArray(m.symboles) && m.index instanceof Map && Array.isArray(m.tables) && m.tables.length === m.ordre;
}

// audio/apprentissage/lexique.ts — Ce que chaque mot veut dire dans un corpus.
//
// POURQUOI. Pour savoir si une demande est tenue, il faut savoir ce qu'elle demande : « un air vif à la
// flûte » parle du tempo et de l'instrument, et ne dit rien du mode. Personne n'a écrit ce dictionnaire ;
// il se lit dans le corpus. Si neuf pièces sur dix dont la phrase contient « vif » sont rapides, « vif »
// dit « tempo rapide ».
//
// IL SERT À DEUX ENDROITS : « Composer avec un modèle » montre ce qui a été compris, et « Éprouver un
// modèle » ne juge une étiquette que si la demande en parle. Le modèle, lui, ne le reçoit pas : il
// apprend la même chose tout seul, et c'est ce que l'épreuve vérifie.

import { motsDe, phraseDesEtiquettes } from "./etiquettes";
import type { Lexique, SensDUnMot } from "./modele-valeur";

export type { Lexique, SensDUnMot } from "./modele-valeur";

const SURETE = 0.9, FOIS = 8;
/** Un mot n'apprend rien s'il ne fait pas bouger les chances d'une étiquette déjà presque toujours vraie. */
const APPORT = 0.2;

export interface PieceEnMots { etiquettes: Record<string, string>; phrases?: readonly string[] }

export function lexiqueDuCorpus(pieces: readonly PieceEnMots[]): Lexique {
  const parMot = new Map<string, { fois: number; valeurs: Map<string, number> }>();
  const base = new Map<string, number>(), ecrites = new Map<string, number>(), propres = new Set<string>();
  const cleDe = (k: string, v: string) => `${k}\u0000${v}`;
  let phrases = 0;
  for (const p of pieces) {
    const etiquettes = Object.entries(p.etiquettes);
    for (const [k, v] of etiquettes) for (const m of motsDe(v)) propres.add(cleDe(m, cleDe(k, v)));
    for (const phrase of [...(p.phrases ?? []), phraseDesEtiquettes(p.etiquettes)]) {
      phrases++;
      for (const [k, v] of etiquettes) {
        base.set(cleDe(k, v), (base.get(cleDe(k, v)) ?? 0) + 1);
        ecrites.set(k, (ecrites.get(k) ?? 0) + 1);
      }
      for (const m of new Set(motsDe(phrase))) {
        const e = parMot.get(m) ?? { fois: 0, valeurs: new Map<string, number>() };
        e.fois++;
        for (const [k, v] of etiquettes) e.valeurs.set(cleDe(k, v), (e.valeurs.get(cleDe(k, v)) ?? 0) + 1);
        parMot.set(m, e);
      }
    }
  }
  const lexique: Lexique = {};
  for (const [mot, e] of parMot) {
    const sens = [...e.valeurs].flatMap(([kv, n]): SensDUnMot[] => {
      const surete = n / e.fois, dAvance = (base.get(kv) ?? 0) / Math.max(1, phrases);
      // Un mot de l'étiquette elle-même se passe du nombre : « tango » dit tango dès la première pièce.
      const assez = e.fois >= FOIS || propres.has(cleDe(mot, kv));
      if (!assez || surete < SURETE || surete - dAvance < APPORT * (1 - dAvance)) return [];
      const [cle, valeur] = kv.split("\u0000");
      return [{ cle, valeur, surete }];
    });
    if (sens.length) lexique[mot] = sens.sort((a, b) => b.surete - a.surete || (a.cle < b.cle ? -1 : 1));
  }
  return lexique;
}

/** Ce qu'une demande dit, étiquette par étiquette. Deux mots qui se contredisent : le plus sûr l'emporte. */
export function ceQueDit(lexique: Lexique, phrase: string): Record<string, string> {
  const dits = new Map<string, SensDUnMot>();
  for (const m of motsDe(phrase)) for (const s of lexique[m] ?? []) {
    if (s.surete > (dits.get(s.cle)?.surete ?? 0)) dits.set(s.cle, s);
  }
  return Object.fromEntries([...dits].map(([k, s]) => [k, s.valeur]));
}

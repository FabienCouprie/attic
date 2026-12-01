// audio/compositeur-tirages.ts — Le rythme qu'une voix tire mesure par mesure parmi les mesures que son
// style écrit.
//
// DÉCISION F4 DU 2026-12-01 (« Option 2 ») pour la mélodie. Les exemples officiels de SoundHelix tirent le
// rythme de leur mélodie, de 5 à 7,4 notes par mesure jouée et de 4 à 12 rythmes de mesure par morceau ;
// la nôtre reprenait à chaque section le motif régulier de son style, 4,4 notes par quatre temps en
// moyenne et un ou deux rythmes.
//
// DÉCISION F5 DU MÊME JOUR (« Arpège seul ») pour l'arpège. Celui des officiels court en doubles croches,
// de 15,3 à 17 départs par mesure, le nôtre en croches, 8,8 : il tire son groupe A dans le dense. Tiré
// aussi, le rythme de l'accompagnement et de la basse cassait la signature de chaque style, que tient
// `compositeur-styles-differents.test.ts` : ils gardent leur rythme écrit.
//
// LES GROUPES DE CHAQUE RÔLE sont dans `communs.json`, sous `tirages` : quels niveaux écrits forment les
// groupes A, B et C que le plan des « Variations » nomme (A1,A2,A1,B1 à « Moyenne », A1,B1,A2,C1 à
// « Forte »). Aucune mesure n'est inventée : toutes sont celles du style, coupées à la barre.

import type { NiveauRythme, VoixStyle } from "./compositeur-styles";
import { deplierMotif, evaluerFonctions, lireMotif, ticsDuMotif } from "./soundhelix-motifs";

/** Les niveaux écrits que chaque groupe du plan tire, par sa lettre. */
export type Groupes = Readonly<Record<string, readonly NiveauRythme[]>>;

/** Au-delà, un motif qu'il faudrait répéter pour tomber sur la barre est laissé tel quel. */
const REPRISES_MAX = 16;

const pgcd = (a: number, b: number): number => (b === 0 ? a : pgcd(b, a % b));

/**
 * Les mesures d'un motif écrit, chacune le texte de ses entrées. Les groupes `(x)*n` sont dépliés ; un
 * motif plus court qu'un nombre entier de mesures est répété jusqu'à la barre, comme le nœud le joue en
 * boucle. Null quand il n'est pas un texte d'une seule ligne, ne se lit pas, ou qu'une note passe la barre.
 */
export function mesuresDuMotif(motif: unknown, ticsParMesure: number): string[] | null {
  if (typeof motif !== "string" || motif.includes("\n")) return null;
  let entrees: { texte: string; tics: number }[];
  try {
    entrees = deplierMotif(evaluerFonctions(motif.trim())).split(",").map((e) => e.trim()).filter((e) => e !== "")
      .map((texte) => ({ texte, tics: ticsDuMotif(lireMotif(texte, { jokers: "+#*", velociteMax: 1000, ticsParTemps: 4 })) }));
  } catch {
    return null;
  }
  const total = entrees.reduce((t, e) => t + e.tics, 0);
  if (total === 0) return null;
  const reprises = ticsParMesure / pgcd(total, ticsParMesure);
  if (reprises > REPRISES_MAX) return null;
  const coupees: string[] = [];
  let mesure: string[] = [];
  let t = 0;
  for (let k = 0; k < reprises; k++) {
    for (const e of entrees) {
      mesure.push(e.texte);
      t += e.tics;
      if (t > ticsParMesure) return null;
      if (t === ticsParMesure) {
        // Une note liée à la suivante sur la barre serait déliée par le tirage.
        if (e.texte.includes("~")) return null;
        coupees.push(mesure.join(","));
        mesure = [];
        t = 0;
      }
    }
  }
  // Un reste qui ne fait pas une mesure entière ne se tire pas.
  return mesure.length === 0 && coupees.length > 0 ? coupees : null;
}

/**
 * Les fragments qu'une voix tire : pour chaque groupe, les mesures distinctes des niveaux qu'il nomme.
 * Null quand un de ces niveaux manque ou ne se coupe pas net : la voix joue alors son rythme écrit.
 */
export function fragmentsTires(rythmes: VoixStyle["rythmes"], ticsParMesure: number, groupes: Groupes): string | null {
  const lignes: string[] = [];
  for (const [lettre, niveaux] of Object.entries(groupes)) {
    const mesures: string[] = [];
    for (const n of niveaux) {
      const m = mesuresDuMotif(rythmes?.[n], ticsParMesure);
      if (!m) return null;
      mesures.push(...m);
    }
    lignes.push(`${lettre} : ${[...new Set(mesures)].join(" | ")}`);
  }
  return lignes.length > 0 ? lignes.join("\n") : null;
}

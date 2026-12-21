// audio/apprentissage/vocabulaire.ts — Les signes d'un modèle, et le passage d'une pièce à ces signes.
//
// UNE PIÈCE S'ÉCRIT EN UNE SEULE SUITE : la demande en mots, puis une FICHE d'étiquettes, le tempo, la
// mesure, puis les notes mesure par mesure. Le modèle apprend à prédire le signe suivant, et donc à
// écrire la fiche en lisant la demande, puis les notes en lisant la fiche.
//
// LA FICHE EST LA LEÇON DE L'ESSAI DU 2026-12-21 : sans elle, le modèle faisait de la musique et ignorait
// la demande. Chaque étiquette s'écrit en tête, et y pèse plus lourd que les notes (`suites.ts`).
//
// LE VOCABULAIRE VIENT DU CORPUS, et de lui seul : un instrument, une durée, un mot que le corpus ne
// contient pas n'existent pas pour le modèle, et l'application peut le dire au lieu de faire semblant.

import { BATTERIE, nuanceDe, type NoteSurGrille, type PieceSurGrille } from "./grille";
import { reduire, type JeuDeNote } from "./jeu";
import { motsDe, motsEtFormes } from "./etiquettes";
import type { Vocabulaire } from "./modele-valeur";

export type { Vocabulaire } from "./modele-valeur";

export const FIN = 0, MUSIQUE = 1, INCONNU = 2, SUITE = 3, BARRE = 4;
const FIXES = ["FIN", "MUSIQUE", "INCONNU", "SUITE", "BARRE"];
/** L'étiquette qu'une pièce n'a pas. */
export const SANS_VALEUR = "?";

/** Une pièce prête à s'écrire : ses étiquettes, et ses notes sur la grille. */
export interface PieceAEcrire { etiquettes: Record<string, string>; grille: PieceSurGrille }

export const signeDeFiche = (cle: string, valeur: string) => `fiche:${cle}=${valeur}`;

/**
 * Les signes d'une pièce en texte : l'en-tête, puis une liste par mesure.
 *
 * LA NUANCE SE REDIT À CHAQUE MESURE : une mesure se lit alors sans celles d'avant, ce qui permet de
 * couper une longue pièce à n'importe laquelle. Un transformeur probabiliste ne l'écrit pas : la force exacte
 * de chaque note voyage à côté des signes.
 */
export function signesDeLaPiece(p: PieceAEcrire, cles: readonly string[], jeu = false): { tete: string[]; barres: string[][] } {
  return {
    tete: [
      ...cles.map((k) => signeDeFiche(k, p.etiquettes[k] ?? SANS_VALEUR)),
      `TEMPO_${p.grille.tempo}`, `MESURE_${p.grille.mesure}`,
    ],
    barres: p.grille.barres.map((b) => signesDeLaBarre(b, jeu)),
  };
}

function signesDeLaBarre(barre: readonly NoteSurGrille[], jeu: boolean): string[] {
  const s = ["BARRE"];
  let pos = -1, inst: number | null = null, nuance = -1;
  for (const n of barre) {
    if (n.pos !== pos) { s.push(`POS_${n.pos}`); pos = n.pos; inst = null; }
    if (n.inst !== inst) { s.push(n.inst === BATTERIE ? "INST_batterie" : `INST_${n.inst}`); inst = n.inst; }
    if (!jeu && n.nuance !== nuance) { s.push(`NUANCE_${n.nuance}`); nuance = n.nuance; }
    if (n.inst === BATTERIE) s.push(`FRAPPE_${n.hauteur}`);
    else s.push(`H_${n.hauteur}`, `DUREE_${n.dur}`);
  }
  return s;
}

/** L'ordre des familles de signes dans un vocabulaire neuf. */
const FAMILLES = ["fiche", "TEMPO", "MESURE", "POS", "INST", "NUANCE", "H", "FRAPPE", "DUREE", "mot"];
const famille = (s: string) => /^([A-Za-z]+)/.exec(s)![1];
const nombre = (s: string) => Number(/_(-?\d+)$/.exec(s)?.[1] ?? NaN);

/**
 * Le vocabulaire d'un corpus. `avant` est celui d'un modèle dont on repart : ses signes gardent leur
 * numéro, et les neufs viennent après. `jeu` est celui de la forme du modèle.
 */
export function vocabulaireDuCorpus(pieces: readonly PieceAEcrire[], phrases: Iterable<string>, avant?: Vocabulaire, jeu = avant?.jeu): Vocabulaire {
  const cles = [...(avant?.cles ?? [])];
  const neuves = new Set(pieces.flatMap((p) => Object.keys(p.etiquettes)));
  // LA MESURE A DÉJÀ SON SIGNE, dont la grille a besoin : l'écrire deux fois ne servirait à rien.
  neuves.delete("mesure");
  cles.push(...[...neuves].filter((k) => !cles.includes(k)).sort());

  const vus = new Set<string>();
  for (const p of pieces) {
    const { tete, barres } = signesDeLaPiece(p, cles, jeu);
    for (const s of tete) vus.add(s);
    for (const b of barres) for (const s of b) vus.add(s);
    for (const v of Object.values(p.etiquettes)) for (const m of motsDe(v)) vus.add(`mot:${m}`);
  }
  for (const phrase of phrases) for (const m of motsDe(phrase)) vus.add(`mot:${m}`);
  const signes = [...(avant?.signes ?? FIXES)];
  const connus = new Set(signes);
  signes.push(...[...vus].filter((s) => !connus.has(s)).sort((a, b) =>
    FAMILLES.indexOf(famille(a)) - FAMILLES.indexOf(famille(b))
    || (nombre(a) - nombre(b) || 0) || (a < b ? -1 : a > b ? 1 : 0)));
  return { signes, cles, ...(jeu ? { jeu } : {}) };
}

/** Ce qu'un signe est : sa famille, et ce qu'il vaut. */
export interface Signe { famille: string; nombre: number; valeur: string; cle?: string }

/** Le vocabulaire en main : du texte aux numéros, et retour. */
export class Codeur {
  readonly voc: Vocabulaire;
  readonly signes: Signe[];
  private readonly rangs: Map<string, number>;

  constructor(voc: Vocabulaire) {
    this.voc = voc;
    this.rangs = new Map(voc.signes.map((s, i) => [s, i]));
    this.signes = voc.signes.map((s) => {
      if (s.startsWith("fiche:")) {
        const i = s.indexOf("=");
        return { famille: "fiche", nombre: NaN, cle: s.slice(6, i), valeur: s.slice(i + 1) };
      }
      if (s.startsWith("mot:")) return { famille: "mot", nombre: NaN, valeur: s.slice(4) };
      const i = s.indexOf("_");
      return i < 0 ? { famille: s, nombre: NaN, valeur: "" } : { famille: s.slice(0, i), nombre: Number(s.slice(i + 1)), valeur: s.slice(i + 1) };
    });
  }

  get taille(): number { return this.voc.signes.length; }
  rang(signe: string): number | undefined { return this.rangs.get(signe); }
  /** Le dernier signe d'une note : c'est après lui que le modèle rend son jeu. */
  finitUneNote(rang: number): boolean { const f = this.signes[rang].famille; return f === "DUREE" || f === "FRAPPE"; }

  /** La demande en signes, suivie de celui qui l'achève. Un mot inconnu a le signe des inconnus. */
  demande(phrase: string): number[] {
    return [...motsDe(phrase).map((m) => this.rangs.get(`mot:${m}`) ?? INCONNU), MUSIQUE];
  }

  /** Les mots d'une demande que le modèle n'a jamais vus, comme ils sont tapés, chacun une fois. */
  inconnus(phrase: string): string[] {
    return [...new Set(motsEtFormes(phrase).filter(([m]) => !this.rangs.has(`mot:${m}`)).map(([, forme]) => forme))];
  }

  /** Tous les mots que le modèle connaît, dans l'ordre alphabétique. */
  mots(): string[] {
    return this.signes.filter((s) => s.famille === "mot").map((s) => s.valeur).sort();
  }

  /** Les valeurs qu'une étiquette de la fiche peut prendre. */
  valeursDe(cle: string): string[] {
    return this.signes.filter((s) => s.famille === "fiche" && s.cle === cle && s.valeur !== SANS_VALEUR).map((s) => s.valeur);
  }

  /**
   * Les signes d'une pièce, en numéros. Un signe que le vocabulaire n'a pas fait tomber sa note ou sa
   * mesure, et se compte : une pièce de validation peut porter une durée jamais apprise.
   *
   * `jeux` porte, mesure par mesure, la force et le retard de chaque note, en unités réduites et dans l'ordre
   * des signes qui les finissent.
   */
  piece(p: PieceAEcrire): { tete: number[]; barres: number[][]; perdus: number; jeux?: number[][] } {
    const jeu = !!this.voc.jeu, { tete, barres } = signesDeLaPiece(p, this.voc.cles, jeu);
    let perdus = 0;
    const coder = (s: string[]) => s.flatMap((x) => {
      const i = this.rangs.get(x);
      if (i === undefined) { perdus++; return [] as number[]; }
      return [i];
    });
    const gardees = barres.map((b, i) => (b.every((s) => this.rangs.has(s)) ? p.grille.barres[i] : p.grille.barres[i].filter((n) => this.connait(n))));
    return {
      tete: coder(tete),
      barres: gardees.map((notes, i) => coder(notes === p.grille.barres[i] ? barres[i] : signesDeLaBarre(notes, jeu))),
      perdus,
      ...(jeu ? { jeux: gardees.map((b) => b.flatMap((n) => reduire(n.jeu ?? { force: n.nuance * 16 + 8, retard: 0 }))) } : {}),
    };
  }

  private connait(n: NoteSurGrille): boolean {
    return signesDeLaBarre([n], !!this.voc.jeu).every((s) => this.rangs.has(s));
  }

  /**
   * Relit une suite de signes : la fiche, le tempo, la mesure, les notes, et si la pièce est finie. `jeux` porte
   * le jeu de chaque note, au rang du signe qui la finit.
   */
  relire(suite: readonly number[], jeux?: readonly (JeuDeNote | undefined)[]): { etiquettes: Record<string, string>; grille: PieceSurGrille; finie: boolean } {
    const etiquettes: Record<string, string> = {};
    const grille: PieceSurGrille = { tempo: 120, mesure: "4/4", barres: [] };
    let pos = 0, inst = 0, nuance = 4, hauteur = -1;
    const poser = (n: NoteSurGrille, i: number) => {
      const jeu = jeux?.[i];
      grille.barres.at(-1)?.push(jeu ? { ...n, nuance: nuanceDe(jeu.force), jeu } : n);
    };
    for (const [i, rang] of suite.entries()) {
      const s = this.signes[rang];
      switch (s?.famille) {
        case "FIN": return { etiquettes, grille, finie: true };
        case "fiche": if (s.valeur !== SANS_VALEUR) etiquettes[s.cle!] = s.valeur; break;
        case "TEMPO": grille.tempo = s.nombre; break;
        case "MESURE": grille.mesure = s.valeur; break;
        case "BARRE": grille.barres.push([]); pos = 0; break;
        case "POS": pos = s.nombre; break;
        case "INST": inst = s.valeur === "batterie" ? BATTERIE : s.nombre; break;
        case "NUANCE": nuance = s.nombre; break;
        case "H": hauteur = s.nombre; break;
        case "FRAPPE": poser({ inst: BATTERIE, pos, dur: 1, hauteur: s.nombre, nuance }, i); break;
        case "DUREE": if (hauteur >= 0) poser({ inst, pos, dur: s.nombre, hauteur, nuance }, i); hauteur = -1; break;
        default: break;
      }
    }
    return { etiquettes, grille, finie: false };
  }
}

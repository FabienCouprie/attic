// audio/apprentissage/table-corpus.ts — `pieces.tsv`, la table qui dit ce qu'est chaque fichier d'un corpus.
//
// UNE TABLE, ET NON UN FORMAT À NOUS. La forme d'un corpus décide de ce qu'un modèle apprend : elle doit
// se lire, se corriger et se remplir dans un tableur, par quelqu'un qui n'a pas Attic. Une ligne par
// fichier MIDI, une colonne par étiquette :
//
//   fichier           genre    tempo   mode     phrase
//   midi/valse-1.mid  valse    lent    mineur   une valse lente et triste au piano
//
// QUATRE COLONNES ONT UN SENS PROPRE, toutes facultatives sauf la première : « fichier » ; « tonalité »,
// qui dispense de l'estimer ; « groupe », que portent les versions d'une même œuvre ; « phrase », répétée
// autant de fois qu'il y a de façons de demander la pièce. Toute autre colonne est une étiquette, du nom
// qu'on lui donne. La première case dit la langue : « fichier », ou « file ».
//
// CE QU'UN TABLEUR FAIT D'UN TEL FICHIER est accepté : la marque d'ordre des octets, l'UTF-16 du « texte
// Unicode » d'Excel, l'ancien codage de Windows, et les guillemets autour d'une case.

import { CLES } from "../cles";
import type { ModeLu, TonaliteLue } from "../corpus";
import { cleDuNom, nomDeCle, type Langue } from "./etiquettes";

export interface LigneDeTable {
  fichier: string;
  tonalite: TonaliteLue | null;
  groupe?: string;
  etiquettes: Record<string, string>;
  phrases: string[];
}

const NOMS = {
  fr: { fichier: "fichier", tonalite: "tonalité", groupe: "groupe", phrase: "phrase" },
  en: { fichier: "file", tonalite: "key", groupe: "group", phrase: "phrase" },
} as const;
const MODES: Record<ModeLu, string> = { majeur: "major", mineur: "minor", dorien: "dorian", phrygien: "phrygian", mixolydien: "mixolydian" };

/** Une tonalité en toutes lettres : « La mineur », « A minor ». */
export const nommerTonalite = (t: Pick<TonaliteLue, "tonique" | "mode">, l: Langue): string =>
  `${CLES[((t.tonique % 12) + 12) % 12][l]} ${l === "en" ? MODES[t.mode] : t.mode}`;

const SANS_ALTERATION: Record<string, number> = { do: 0, c: 0, re: 2, d: 2, mi: 4, e: 4, fa: 5, f: 5, sol: 7, g: 7, la: 9, a: 9, si: 11, b: 11 };

/** Relit une tonalité écrite dans l'une ou l'autre langue, dièse ou bémol, en signe ou en toutes lettres. */
export function lireTonalite(texte: string): TonaliteLue | null {
  const nu = texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const m = /^(do|re|mi|fa|sol|la|si|[a-g])\s*(#|♯|b|♭|dieses?|bemols?|sharp|flat)?(?:\s+|$)([a-z]*)$/.exec(nu);
  if (!m) return null;
  const alteration = !m[2] ? 0 : /^(#|♯|d|s)/.test(m[2]) ? 1 : -1;
  const mode = m[3] === "" ? "majeur" : (Object.keys(MODES) as ModeLu[]).find((k) => k === m[3] || MODES[k] === m[3]);
  return mode ? { tonique: (SANS_ALTERATION[m[1]] + alteration + 12) % 12, mode, origine: "armure" } : null;
}

const propre = (x: string) => x.replace(/[\t\r\n]+/g, " ").trim();
const enCase = (x: string) => (x.includes('"') ? `"${propre(x).replace(/"/g, '""')}"` : propre(x));

/** Écrit la table. La marque en tête fait lire les accents à Excel. */
export function ecrireTable(lignes: readonly LigneDeTable[], l: Langue): string {
  const cles = [...new Set(lignes.flatMap((x) => Object.keys(x.etiquettes)))];
  const phrases = Math.max(0, ...lignes.map((x) => x.phrases.length)), n = NOMS[l];
  const groupes = lignes.some((x) => x.groupe);
  const entete = [n.fichier, ...cles.map((k) => nomDeCle(k, l)), n.tonalite, ...(groupes ? [n.groupe] : []), ...new Array<string>(phrases).fill(n.phrase)];
  const corps = lignes.map((x) => [
    x.fichier, ...cles.map((k) => x.etiquettes[k] ?? ""), x.tonalite ? nommerTonalite(x.tonalite, l) : "",
    ...(groupes ? [x.groupe ?? ""] : []), ...Array.from({ length: phrases }, (_, i) => x.phrases[i] ?? ""),
  ]);
  return "\ufeff" + [entete, ...corps].map((c) => c.map(enCase).join("\t")).join("\r\n") + "\r\n";
}

/** Le texte d'une table, quel que soit le codage que le tableur lui a donné. */
export function texteDeTable(octets: Uint8Array): string {
  if (octets[0] === 0xff && octets[1] === 0xfe) return new TextDecoder("utf-16le").decode(octets);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder("windows-1252").decode(octets);
  }
}

/** Découpe le texte en lignes de cases. Une case entre guillemets peut contenir une tabulation ou un retour. */
function cases(texte: string): string[][] {
  const lignes: string[][] = [[]];
  let courante = "", ouverte = false;
  const fermer = () => { lignes.at(-1)!.push(courante.trim()); courante = ""; };
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (ouverte) {
      if (c !== '"') courante += c;
      else if (texte[i + 1] === '"') { courante += '"'; i++; } else ouverte = false;
    } else if (c === '"' && courante.trim() === "") { ouverte = true; courante = ""; }
    else if (c === "\t") fermer();
    else if (c === "\n") { fermer(); lignes.push([]); }
    else if (c !== "\r") courante += c;
  }
  fermer();
  return lignes.filter((l) => l.some((x) => x !== ""));
}

export class TableIllisible extends Error {
  readonly raison: "sans-fichier" | "vide";
  constructor(raison: TableIllisible["raison"]) { super(raison); this.raison = raison; }
}

export interface TableLue { lignes: LigneDeTable[]; langue: Langue; /** Les tonalités écrites qu'on n'a pas su lire. */ tonalitesPerdues: string[] }

export function lireTable(texte: string): TableLue {
  const [entete, ...corps] = cases(texte.replace(/^\ufeff/, ""));
  if (!entete || corps.length === 0) throw new TableIllisible("vide");
  const noms = entete.map((x) => x.toLowerCase()), nu = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "");
  const iFichier = noms.findIndex((x) => x === "fichier" || x === "file");
  if (iFichier < 0) throw new TableIllisible("sans-fichier");
  const langue: Langue = noms[iFichier] === "file" ? "en" : "fr", tonalitesPerdues: string[] = [];
  const lignes = corps.filter((c) => c[iFichier]).map((c): LigneDeTable => {
    const ligne: LigneDeTable = { fichier: c[iFichier].replace(/\\/g, "/"), tonalite: null, etiquettes: {}, phrases: [] };
    entete.forEach((nom, i) => {
      const valeur = c[i] ?? "", quoi = nu(noms[i]);
      if (i === iFichier || !valeur || !nom) return;
      if (quoi === "tonalite" || quoi === "key") {
        ligne.tonalite = lireTonalite(valeur);
        if (!ligne.tonalite) tonalitesPerdues.push(valeur);
      } else if (quoi === "groupe" || quoi === "group") ligne.groupe = valeur;
      else if (/^phrase( ?\d+)?$/.test(quoi)) ligne.phrases.push(valeur);
      else ligne.etiquettes[cleDuNom(nom)] = valeur;
    });
    return ligne;
  });
  return { lignes, langue, tonalitesPerdues };
}

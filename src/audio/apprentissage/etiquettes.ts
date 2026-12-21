// audio/apprentissage/etiquettes.ts — Ce qui se lit dans les notes d'une pièce : tempo, mesure, mode,
// instrument, batterie ; et la phrase qu'on en fait quand personne n'en a écrit.
//
// LES MÊMES FONCTIONS SERVENT DEUX FOIS, et il le faut : elles étiquettent le corpus avant
// l'apprentissage, puis relisent ce que le modèle compose pour dire si la demande est tenue. Deux
// lectures différentes compareraient deux définitions, et non deux musiques.
//
// UNE ÉTIQUETTE LIBRE NE SE MESURE PAS : « valse » ou « mélancolique » viennent de la personne. Le juge
// de `juge.ts` apprend à les reconnaître sur le corpus, et dit avec quelle justesse.

import type { PieceDuCorpus } from "../corpus";
import { PROGRAMMES_GM } from "../programmes-gm";
import { BATTERIE, mesureDeLaPiece, pasDeLaMesure, poserSurGrille, type PieceSurGrille } from "./grille";
import type { Langue } from "./modele-valeur";

export type { Langue } from "./modele-valeur";

/** Les étiquettes qu'Attic mesure, dans l'ordre où elles s'écrivent. Ce sont aussi des noms de colonnes. */
export const MESUREES = ["tempo", "mesure", "mode", "instrument", "batterie"] as const;
export type Mesuree = (typeof MESUREES)[number];
export const estMesuree = (cle: string): cle is Mesuree => (MESUREES as readonly string[]).includes(cle);

const DIRE = {
  fr: { tempo: ["lent", "modéré", "rapide"], mode: { majeur: "majeur", mineur: "mineur" }, batterie: ["sans batterie", "avec batterie"] },
  en: { tempo: ["slow", "moderate", "fast"], mode: { majeur: "major", mineur: "minor" }, batterie: ["without drums", "with drums"] },
} as const;

/** Les deux bornes du tempo : lent sous la première, rapide à partir de la seconde. */
export const BORNES_TEMPO = [88, 125] as const;

export const nomDuTempo = (bpm: number, l: Langue): string =>
  DIRE[l].tempo[bpm < BORNES_TEMPO[0] ? 0 : bpm < BORNES_TEMPO[1] ? 1 : 2];

export const nomDeBatterie = (presente: boolean, l: Langue): string => DIRE[l].batterie[presente ? 1 : 0];

export const nomDuMode = (mode: string, l: Langue): string =>
  (DIRE[l].mode as Record<string, string>)[mode] ?? mode;

const CLES_EN: Record<string, string> = { mesure: "meter", batterie: "drums" };

/** Le nom d'une étiquette dans une table ou un rapport. Celles de la personne gardent le leur. */
export const nomDeCle = (cle: string, l: Langue): string => (l === "en" ? CLES_EN[cle] ?? cle : cle);

/** L'inverse : « meter » et « mesure » désignent la même étiquette, dans une table de l'une ou l'autre langue. */
export function cleDuNom(nom: string): string {
  const bas = nom.toLowerCase();
  return Object.keys(CLES_EN).find((k) => CLES_EN[k] === bas) ?? (estMesuree(bas) ? bas : nom);
}

/** Le nom d'un instrument, tel qu'une demande le dit : en minuscules. */
export const nomDInstrument = (inst: number, l: Langue): string =>
  inst === BATTERIE ? (l === "en" ? "drums" : "batterie") : (PROGRAMMES_GM[inst]?.[l] ?? String(inst)).toLowerCase();

/**
 * L'instrument qui tient le dessus : celui dont la note est la plus haute le plus longtemps.
 *
 * LE TEMPS COMPTE, ET NON LES ATTAQUES : une basse qui égrène ses croches sous une longue note de flûte
 * attaque plus souvent qu'elle, et n'est pas pour autant la mélodie.
 */
export function instrumentDuDessus(p: PieceSurGrille): number | null {
  const pas = pasDeLaMesure(p.mesure) ?? 48, dessus: { inst: number; hauteur: number }[] = [];
  p.barres.forEach((barre, m) => {
    for (const n of barre) {
      if (n.inst === BATTERIE) continue;
      const debut = m * pas + n.pos;
      for (let i = debut; i < debut + n.dur; i++) if (n.hauteur > (dessus[i]?.hauteur ?? -1)) dessus[i] = n;
    }
  });
  const temps = new Map<number, number>();
  for (const n of dessus) if (n) temps.set(n.inst, (temps.get(n.inst) ?? 0) + 1);
  return [...temps].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

/**
 * Le mode d'une pièce ramenée à do, lu à sa tierce, puis à sa sixte.
 *
 * LA TONIQUE EST CONNUE, ce qui rend la question facile : il reste à savoir si la pièce emploie plutôt
 * mi ou mi bémol. `null` quand elle n'emploie ni l'un ni l'autre, ni la ni la bémol.
 */
export function modeEnDo(p: PieceSurGrille): "majeur" | "mineur" | null {
  const c = new Array<number>(12).fill(0);
  for (const barre of p.barres) for (const n of barre) if (n.inst !== BATTERIE) c[n.hauteur % 12] += n.dur;
  const ecart = c[4] - c[3] || c[9] - c[8];
  return ecart > 0 ? "majeur" : ecart < 0 ? "mineur" : null;
}

/** Les étiquettes lues dans une pièce de la grille. `mode` s'impose quand la pièce dit le sien. */
export function mesurerSurGrille(p: PieceSurGrille, l: Langue, mode?: string | null): Record<string, string> {
  const dessus = instrumentDuDessus(p), m = mode === undefined ? modeEnDo(p) : mode;
  return {
    tempo: nomDuTempo(p.tempo, l),
    mesure: p.mesure,
    ...(m ? { mode: nomDuMode(m, l) } : {}),
    ...(dessus === null ? {} : { instrument: nomDInstrument(dessus, l) }),
    batterie: nomDeBatterie(p.barres.some((b) => b.some((n) => n.inst === BATTERIE)), l),
  };
}

/** La même pièce avec ses étiquettes mesurées. Ce que la personne a déjà donné n'est jamais récrit. */
export function etiqueter(p: PieceDuCorpus, l: Langue): PieceDuCorpus {
  const mesurees = mesurerSurGrille(poserSurGrille(p), l, p.tonalite?.mode ?? null);
  return { ...p, metrique: p.metrique ?? mesureDeLaPiece(p), etiquettes: { ...mesurees, ...p.etiquettes } };
}

/**
 * Une phrase faite des seules étiquettes : « valse, lent, mineur, flûte, avec batterie ».
 *
 * ELLE NE FAIT PAS SEMBLANT D'ÊTRE UNE PHRASE. Un modèle ne connaît que les mots de son corpus : ceux
 * des étiquettes doivent y être, pour qu'une demande faite d'eux soit toujours comprise.
 */
export const phraseDesEtiquettes = (e: Record<string, string>, cles: readonly string[] = Object.keys(e)): string =>
  cles.filter((k) => e[k]).map((k) => e[k]).join(", ");

/**
 * Des étiquettes écrites à la main : « genre : valse ; époque : baroque », ou une par ligne. Un mot seul
 * est un genre : c'est l'étiquette que les notes ne disent pas.
 */
export function lireEtiquettes(texte: string): Record<string, string> {
  const lues: Record<string, string> = {};
  for (const bout of texte.split(/[\n;]/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^([^:=]+)[:=](.+)$/.exec(bout), valeur = (m ? m[2] : bout).trim();
    if (valeur) lues[m ? cleDuNom(m[1].trim()) : "genre"] = valeur;
  }
  return lues;
}

/** Les mots d'une phrase : sans majuscule, ni accent, ni ponctuation ; une élision fait un mot. */
export function motsDe(phrase: string): string[] {
  return motsEtFormes(phrase).map(([mot]) => mot);
}

/** Les mots d'une phrase, chacun avec sa forme tapée, pour nommer ceux qu'un modèle ne connaît pas. */
export function motsEtFormes(phrase: string): [mot: string, forme: string][] {
  return [...phrase.normalize("NFC").replace(/[’ʼ]/g, "'").matchAll(/[\p{L}\p{N}]+(?:\/\p{N}+)?'?/gu)]
    .map(([forme]) => [forme.toLowerCase().normalize("NFD").replace(/\p{M}/gu, ""), forme]);
}

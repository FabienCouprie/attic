// audio/sf2-repli.ts — Le preset qui joue un rang absent du SoundFont.
//
// LE DÉFAUT, RELEVÉ LE 2026-12-04 SUR FLUIDR3. Un fichier MIDI qui demandait un rang absent du
// SoundFont jouait le premier preset du fichier, sans rien dire. Dans FluidR3, ce premier preset est
// 0.127 « Gun Shot » : la nappe 64.64 d'un graphe, une variation 1.0 ou 8.1 sonnaient en coups de feu.
//
// LA RÈGLE, RETENUE PAR FABIEN LE MÊME JOUR, est celle d'un lecteur General MIDI :
// - un rang mélodique absent joue le même programme en banque 0 ;
// - un kit absent (banque 128 ou plus) joue le kit 128.0, sinon le premier kit de la banque 128 ;
// - à défaut, le premier preset du fichier, pour un SoundFont qui ne suit pas le General MIDI.
// Chaque remplacement est rendu à l'appelant, qui le dit : voir `messageRangsRemplaces`.

import type { PresetSF2 } from "./soundfont";

/** La banque que la norme SF2 réserve aux kits de percussion. */
const BANQUE_KITS = 128;

/** Ce qui a remplacé un rang absent : le même programme en banque 0, un kit, ou le premier preset. */
export type Repli = "banque-0" | "kit-0" | "premier-kit" | "premier";

export interface PresetDuRang<P> {
  /** Le preset qui joue ; absent seulement d'un SoundFont sans preset. */
  preset: P | undefined;
  /** Nul quand le rang demandé est dans le SoundFont. */
  repli: Repli | null;
}

/** Le preset qui joue le rang `banque`.`programme`, et le repli qui l'a choisi. */
export function presetDuRang<P extends Pick<PresetSF2, "programme" | "banque">>(
  presets: readonly P[], programme: number, banque: number,
): PresetDuRang<P> {
  const trouver = (prog: number, bq: number) => presets.find((p) => p.programme === prog && p.banque === bq);
  const exact = trouver(programme, banque);
  if (exact) return { preset: exact, repli: null };
  if (presets.length === 0) return { preset: undefined, repli: null };
  if (banque >= BANQUE_KITS) {
    const standard = trouver(0, BANQUE_KITS);
    if (standard) return { preset: standard, repli: "kit-0" };
    const kits = presets.filter((p) => p.banque === BANQUE_KITS);
    if (kits.length > 0) {
      const premier = kits.reduce((a, b) => (b.programme < a.programme ? b : a));
      return { preset: premier, repli: "premier-kit" };
    }
  } else {
    const memeProgramme = trouver(programme, 0);
    if (memeProgramme) return { preset: memeProgramme, repli: "banque-0" };
  }
  return { preset: presets[0], repli: "premier" };
}

/**
 * Un rang demandé par un canal et absent du SoundFont, et ce qui l'a joué : un preset, ou, pour un
 * canal dix sans aucun kit, le synthétiseur de percussions (`midi-canal-percussion.ts`).
 */
export type RangRemplace = { canal: number; banque: number; programme: number } & (
  | { repli: Repli; joue: Pick<PresetSF2, "programme" | "banque" | "nom"> }
  | { repli: "synthetiseur"; joue: null }
);

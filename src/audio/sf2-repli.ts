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
//
// LE MOTEUR DIT CHAQUE REMPLACEMENT, et non chaque nœud, décision de Fabien du même jour : le rendu le
// note dans le recueil du nœud qui tourne (`ouvrirRecueilDesRangs`), et le moteur ajoute la ligne de
// `messageRangsRemplaces` au message du nœud. Trois endroits notent, ceux qui connaissent le rang
// DEMANDÉ : `rendreAvecSF2`, pour tout rang qu'on lui demande ; et, pour le canal dix, dont le kit
// est résolu avant le rendu, le rendu d'un fichier MIDI (`midi-montage.ts`) et celui des frappes
// d'une séquence (`midi-sequence.ts`).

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
 * Un rang demandé et absent du SoundFont, et ce qui l'a joué : un preset, ou, pour un canal dix sans
 * aucun kit, le synthétiseur de percussions (`midi-canal-percussion.ts`). Le canal, compté de 0, est
 * celui d'un fichier MIDI ; une séquence n'en a pas.
 */
export type RangRemplace = { canal?: number; banque: number; programme: number } & (
  | { repli: Repli; joue: Pick<PresetSF2, "programme" | "banque" | "nom"> }
  | { repli: "synthetiseur"; joue: null }
);

/**
 * Les recueils ouverts, du plus ancien au plus récent. Le moteur n'exécute qu'un nœud à la fois : le
 * dernier ouvert est celui du nœud qui tourne. Un rendu fait hors d'un nœud ne trouve aucun recueil.
 *
 * LA LIMITE, ET ELLE EST DITE PARCE QU'ELLE NE SE VOIT PAS. Rien ne relie un rendu au nœud qui l'a
 * demandé, sinon l'instant : un clavier joué au SoundFont PENDANT une passe (`vues-domaine/
 * vues-claviers.tsx`) noterait son rang au nœud qui tourne alors. Le son n'en change pas, seul le
 * message du nœud porterait une ligne de trop.
 */
const recueils: RangRemplace[][] = [];

/** Ouvre le recueil d'un nœud ; la fonction rendue le ferme et rend ce qu'il a reçu. */
export function ouvrirRecueilDesRangs(): () => readonly RangRemplace[] {
  const recueil: RangRemplace[] = [];
  recueils.push(recueil);
  return () => {
    const i = recueils.lastIndexOf(recueil);
    if (i >= 0) recueils.splice(i, 1);
    return recueil;
  };
}

/**
 * Note un remplacement dans le recueil du nœud qui tourne, une fois par rang et par canal. SANS
 * CANAL, IL NE S'AJOUTE PAS À UN RANG DÉJÀ NOTÉ : le rendu d'un fichier note le rang avec son canal,
 * puis `rendreAvecSF2`, qui ne connaît pas le canal, le noterait une seconde fois.
 */
function noter(r: RangRemplace): void {
  const recueil = recueils[recueils.length - 1];
  if (!recueil) return;
  const meme = (x: RangRemplace) => x.banque === r.banque && x.programme === r.programme && (r.canal === undefined || x.canal === r.canal);
  if (!recueil.some(meme)) recueil.push(r);
}

/** Note le rang demandé, s'il est absent du SoundFont, et le preset que la règle joue à sa place. */
export function noterRang(
  presets: readonly Pick<PresetSF2, "programme" | "banque" | "nom">[], demande: { programme: number; banque: number }, canal?: number,
): void {
  const { preset, repli } = presetDuRang(presets, demande.programme, demande.banque);
  if (preset && repli) noter({ canal, ...demande, repli, joue: preset });
}

/** Note un kit demandé que le synthétiseur de percussions joue, le SoundFont n'en ayant aucun. */
export function noterSynthetiseur(demande: { programme: number; banque: number }, canal?: number): void {
  noter({ canal, ...demande, repli: "synthetiseur", joue: null });
}

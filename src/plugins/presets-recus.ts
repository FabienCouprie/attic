// plugins/presets-recus.ts — Le SoundFont qu'un point d'écoute MIDI joue, presets reçus compris.
//
// LOT 3 DU CHANTIER « LES SONS D'ATTIC DANS LE SOUNDFONT » (2026-12-04). Un câble « SoundFont » porte
// des presets faits de sons d'Attic, ou un fichier `.sf2` tel qu'il est (`audio/soundfont-attic.ts`,
// lot 2 de la fusion). Le point d'écoute qui le reçoit les
// joue avec le SoundFont chargé, POUR SON RENDU SEULEMENT : la fusion rend une structure neuve
// (`audio/sf2-fusion.ts`), et `__attic_sf2__` ne change pas. Un graphe ouvert ensuite ne trouve donc
// pas les presets d'un autre, et le cache n'a rien à savoir de plus que ce câble.
//
// UN PRESET REÇU PREND LA PLACE d'un preset chargé de même banque et de même programme. Le MIDI les
// désigne par ses changements de banque (CC 0 et CC 32) et de programme ; le canal 10 joue un kit de
// la banque 128, le programme du fichier ou du réglage « Instrument » le choisissant
// (`audio/midi-canal-percussion.ts`).
//
// UN RANG QUE LE MIDI DEMANDE ET QUE LE SOUNDFONT N'A PAS joue son remplaçant General MIDI
// (`audio/sf2-repli.ts`), et le moteur le dit, pour tout nœud qui rend au SoundFont, par la ligne de
// `messageRangsRemplaces` : le rang absent, son canal, ce qui le joue.
import { langueCourante } from "../i18n";
import { fusionnerSF2 } from "../audio/sf2-fusion";
import type { RangRemplace } from "../audio/sf2-repli";
import type { StructureSF2 } from "../audio/soundfont";
import { estSoundFontAttic, estVide, nomDeRang, rangsDe, type SoundFontAttic } from "../audio/soundfont-attic";
import { structureDe } from "../audio/soundfont-attic-ecrit";
import { sf2Chargee } from "./soundfontGlobal";

/** Les presets reçus, quand le câble en porte, et le SoundFont que le rendu jouera. */
export function soundFontDuRendu(recu: unknown): { recus: SoundFontAttic | null; sf2: StructureSF2 | null } {
  const recus = estSoundFontAttic(recu) && !estVide(recu) ? recu : null;
  return { recus, sf2: recus ? fusionnerSF2(sf2Chargee(), structureDe(recus)) : sf2Chargee() };
}

/** Au-delà, une liste de presets s'arrête et dit combien elle en tait : un fichier en porte des centaines. */
const LISTES_AU_PLUS = 8;

/** Les premiers éléments d'une liste, joints, et le nombre de ceux qu'elle tait. */
export function listeCoupee(elements: readonly string[], separateur = ", "): string {
  const tus = elements.length - LISTES_AU_PLUS;
  const suite = tus <= 0 ? "" : langueCourante() === "en" ? `${separateur}and ${tus} more` : `${separateur}et ${tus} autre${tus > 1 ? "s" : ""}`;
  return elements.slice(0, LISTES_AU_PLUS).join(separateur) + suite;
}

/** Ce que le message dit des presets reçus : leur rang et leur nom, ou qu'ils ne servent pas en FM. */
export function messagePresetsRecus(recus: SoundFontAttic, enFM: boolean): string {
  const en = langueCourante() === "en";
  const rangs = rangsDe(recus);
  const n = rangs.length, s = n > 1 ? "s" : "";
  const liste = listeCoupee(rangs.map((p) => `${nomDeRang(p)} « ${p.nom} »`));
  if (enFM) {
    return en ? `FM: ${n === 1 ? "the received preset is" : `the ${n} received presets are`} not played (${liste})`
      : `FM : ${n === 1 ? "le preset reçu ne sert" : `les ${n} presets reçus ne servent`} pas (${liste})`;
  }
  return en ? `${n} received preset${s}: ${liste}` : `${n} preset${s} reçu${s} : ${liste}`;
}

/**
 * La ligne que le moteur ajoute au message d'un nœud dont le rendu a remplacé des rangs absents du
 * SoundFont : chacun, son canal compté de 1 quand c'est celui d'un fichier MIDI, et ce qui l'a joué.
 * L'adaptateur du domaine la passe au moteur (`audio/adaptateur.ts`, `ouvrirRecueil`).
 */
export function messageRangsRemplaces(remplaces: readonly RangRemplace[]): string {
  const en = langueCourante() === "en";
  const parQui = (r: RangRemplace) => {
    if (r.repli === "synthetiseur") return en ? "the drum synthesizer" : "le synthétiseur de percussions";
    const preset = `${nomDeRang(r.joue)} « ${r.joue.nom} »`;
    if (r.repli !== "premier") return preset;
    return en ? `the file's first preset, ${preset}` : `le premier preset du fichier, ${preset}`;
  };
  const canal = (r: RangRemplace) => (r.canal === undefined ? "" : en ? ` on channel ${r.canal + 1}` : ` au canal ${r.canal + 1}`);
  const elements = remplaces.map((r) => en
    ? `${nomDeRang(r)}${canal(r)}, played by ${parQui(r)}`
    : `${nomDeRang(r)}${canal(r)}, joué par ${parQui(r)}`);
  const s = remplaces.length > 1 ? "s" : "";
  const liste = listeCoupee(elements, en ? "; " : " ; ");
  return en ? `Rank${s} missing from the SoundFont: ${liste}` : `Rang${s} absent${s} du SoundFont : ${liste}`;
}

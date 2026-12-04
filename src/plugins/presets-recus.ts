// plugins/presets-recus.ts — Le SoundFont qu'un point d'écoute MIDI joue, presets reçus compris.
//
// LOT 3 DU CHANTIER « LES SONS D'ATTIC DANS LE SOUNDFONT » (2026-12-04). Un câble « SoundFont » porte
// des presets faits de sons d'Attic (`audio/soundfont-attic.ts`). Le point d'écoute qui le reçoit les
// joue avec le SoundFont chargé, POUR SON RENDU SEULEMENT : la fusion rend une structure neuve
// (`audio/sf2-fusion.ts`), et `__attic_sf2__` ne change pas. Un graphe ouvert ensuite ne trouve donc
// pas les presets d'un autre, et le cache n'a rien à savoir de plus que ce câble.
//
// UN PRESET REÇU PREND LA PLACE d'un preset chargé de même banque et de même programme. Le MIDI les
// désigne par ses changements de banque (CC 0 et CC 32) et de programme ; le canal 10 joue un kit de
// la banque 128, le programme du fichier ou du réglage « Instrument » le choisissant
// (`audio/midi-canal-percussion.ts`).
import { langueCourante } from "../i18n";
import { fusionnerSF2 } from "../audio/sf2-fusion";
import type { StructureSF2 } from "../audio/soundfont";
import { estSoundFontAttic, nomDeRang, type SoundFontAttic } from "../audio/soundfont-attic";
import { structureDe } from "../audio/soundfont-attic-ecrit";
import { sf2Chargee } from "./soundfontGlobal";

/** Les presets reçus, quand le câble en porte, et le SoundFont que le rendu jouera. */
export function soundFontDuRendu(recu: unknown): { recus: SoundFontAttic | null; sf2: StructureSF2 | null } {
  const recus = estSoundFontAttic(recu) && recu.presets.length > 0 ? recu : null;
  return { recus, sf2: recus ? fusionnerSF2(sf2Chargee(), structureDe(recus)) : sf2Chargee() };
}

/** Ce que le message dit des presets reçus : leur rang et leur nom, ou qu'ils ne servent pas en FM. */
export function messagePresetsRecus(recus: SoundFontAttic, enFM: boolean): string {
  const en = langueCourante() === "en";
  const liste = recus.presets.map((p) => `${nomDeRang(p)} « ${p.nom} »`).join(", ");
  const n = recus.presets.length, s = n > 1 ? "s" : "";
  if (enFM) {
    return en ? `FM: ${n === 1 ? "the received preset is" : `the ${n} received presets are`} not played (${liste})`
      : `FM : ${n === 1 ? "le preset reçu ne sert" : `les ${n} presets reçus ne servent`} pas (${liste})`;
  }
  return en ? `${n} received preset${s}: ${liste}` : `${n} preset${s} reçu${s} : ${liste}`;
}

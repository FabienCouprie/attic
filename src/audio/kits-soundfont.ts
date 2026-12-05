// audio/kits-soundfont.ts — Les kits de batterie de la banque 128 qu'Attic offre, par leur programme, nommés en
// français et en anglais.
//
// UNE SEULE LISTE, le 2026-12-05, sur l'ordre de Fabien. « Batterie à motifs » (`plugins/batterie-soundhelix.ts`)
// et « Composer à la SoundHelix » (`plugins/compositeur-reglages.ts`) en portaient chacun une copie, recopiée
// l'une de l'autre : un kit ajouté à l'une pouvait manquer à l'autre. Les libellés et l'ordre sont ceux des
// deux copies, identiques, pour qu'aucun choix ne change à l'écran ni dans un graphe enregistré.
//
// Sur le canal 10, le programme choisit le kit de la banque 128, et la note le son (`audio/batterie-midi.ts`).
// Le kit 0, Standard, est celui que le rendu joue sans programme.

/** Un kit de la banque 128 : son programme, et son nom dans les deux langues. */
export interface KitSoundFont { programme: number; fr: string; en: string }

/** Les kits offerts, dans l'ordre de leur programme. */
export const KITS_SOUNDFONT: readonly KitSoundFont[] = ([
  [0, "Standard", "Standard"], [8, "Pièce", "Room"], [16, "Puissance", "Power"], [24, "Électronique", "Electronic"],
  [25, "TR-808", "TR-808"], [32, "Jazz", "Jazz"], [40, "Balais", "Brush"], [48, "Orchestre", "Orchestra"],
  // LE KIT FAIT DE SONS DU GRAPHE (lot 4 des sons d'Attic dans le SoundFont, 2026-12-04) : le programme 64,
  // celui que « Preset SoundFont » donne par défaut à un kit. Un point d'écoute MIDI le joue quand il le
  // reçoit sur son câble « SoundFont » ; sans lui, le canal 10 retombe sur le kit Standard.
  [64, "Kit Attic", "Attic kit"],
] as const).map(([programme, fr, en]) => ({ programme, fr, en }));

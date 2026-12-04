// audio/croisement-preset-soundfont.ts — Les inerties et les coïncidences de « Preset SoundFont ».
//
// RELEVÉES LE 2026-11-29 par la passe de croisement bornée au nœud, deux sons branchés sur « Son 1 »
// et « Son 2 » (`croisement-entrees.ts`), en partant d'un kit (`croisement-bases.ts`). Trois natures,
// toutes voulues par la forme du nœud et grisées par l'inspecteur :
//
//  1. EN « MÉLODIQUE », AUCUNE « NOTE DU SON » N'AGIT : chaque son se pose à la touche de sa hauteur.
//  2. EN « BATTERIE », NI « NUMÉRO DE BANQUE » NI « RELÂCHEMENT » N'AGIT : un kit va à la banque 128,
//     et chaque frappe sonne jusqu'à la fin de son échantillon.
//  3. UNE « NOTE DU SON » DONT LE PORT EST LIBRE N'A RIEN À PLACER. Le banc ne branche que deux sons,
//     et les six autres réglages n'y agissent sous aucune valeur : chacune coïncide avec chaque autre.
//     L'inspecteur ne les montre que port branché. Tenu par `plugins/preset-soundfont.test.ts`, où une
//     note déplacée déplace son son.
import type { CoincidenceInscrite, InertieConditionnee } from "./croisement-registre";
import { PERCUSSIONS_JOUABLES } from "./batterie-midi";

const ID = "preset-soundfont";
const MELODIQUE = "en « Mélodique », chaque son se pose à la touche de sa hauteur mesurée, et non sur une note de percussion ; dit dans sa documentation";
const BATTERIE = "en « Batterie », le preset est un kit de la banque 128, dont chaque frappe sonne jusqu'à la fin de son échantillon ; dit dans sa documentation";
const PORT_LIBRE = "le son de ce port n'est pas branché, et la note n'a rien à placer ; l'inspecteur ne montre le réglage que port branché";
/** Les ports que le banc laisse libres, et leur réglage. */
const LIBRES = [3, 4, 5, 6, 7, 8] as const;

export const INERTIES_DU_PRESET_SF2: InertieConditionnee[] = [
  ...[1, 2].map((k) => ({ ou: `${ID}·Note du son ${k}`, quand: { reglage: "Mode", valeurs: ["melodique"] }, raison: MELODIQUE })),
  ...LIBRES.map((k) => ({
    ou: `${ID}·Note du son ${k}`, quand: { une: [{ reglage: "Mode", valeurs: ["melodique"] }, { port: `Son ${k}` }] }, raison: `${PORT_LIBRE} ; ${MELODIQUE}`,
  })),
  ...["Numéro de banque", "Relâchement"].map((nom) => ({ ou: `${ID}·${nom}`, quand: { reglage: "Mode", valeurs: ["batterie"] }, raison: BATTERIE })),
];

export const COINCIDENCES_DU_PRESET_SF2: CoincidenceInscrite[] = LIBRES.map((k) => ({
  ou: `${ID}·Note du son ${k}`, valeurs: PERCUSSIONS_JOUABLES.map((p) => String(p.note)), raison: PORT_LIBRE,
}));

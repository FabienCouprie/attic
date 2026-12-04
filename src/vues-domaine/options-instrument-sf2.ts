// vues-domaine/options-instrument-sf2.ts — Ce que le sélecteur d'instrument offre, et ce qu'il affiche.
//
// TROIS ORIGINES, ET LE SÉLECTEUR LES DIT TOUTES. Les presets du SoundFont chargé ; ceux que les
// nœuds « Preset SoundFont » du graphe déclarent (`plugins/presets-declares.ts`), qu'un point d'écoute
// MIDI joue quand il les reçoit sur son câble ; et la valeur enregistrée quand elle ne désigne ni l'un
// ni l'autre.
//
// UN PRESET DU GRAPHE PREND LA PLACE d'un preset chargé au même rang, comme au rendu
// (`audio/sf2-fusion.ts`) : le sélecteur montre ce que le point d'écoute jouera.
//
// LA VALEUR ABSENTE SE MONTRE ABSENTE. Le sélecteur affichait jusque-là le premier preset de la liste
// quand la valeur enregistrée n'y était pas, et laissait croire qu'il était choisi.
import type { PresetDeclare } from "../plugins/presets-declares";

export type OrigineOption = "suivre" | "sf2" | "graphe" | "absent";

export interface OptionInstrument { valeur: number; banque: number; programme: number; nom: string; origine: OrigineOption }

/** Les options du sélecteur, « Suivre le MIDI » en tête, et la valeur à montrer. */
export function optionsDuSelecteur(
  chargees: ReadonlyArray<{ valeur: number; banque: number; programme: number; nom: string }>,
  declarees: readonly PresetDeclare[],
  valeur: number,
): { options: OptionInstrument[]; choisie: number } {
  const parRang = new Map<number, OptionInstrument>();
  for (const p of chargees) parRang.set(p.valeur, { ...p, origine: "sf2" });
  for (const p of declarees) {
    const rang = p.banque * 128 + p.programme;
    parRang.set(rang, { valeur: rang, banque: p.banque, programme: p.programme, nom: p.nom, origine: "graphe" });
  }
  const options: OptionInstrument[] = [
    { valeur: -1, banque: -1, programme: -1, nom: "", origine: "suivre" },
    ...[...parRang.values()].sort((a, b) => a.banque - b.banque || a.programme - b.programme),
  ];
  if (!options.some((o) => o.valeur === valeur) && valeur >= 0) {
    options.push({ valeur, banque: Math.floor(valeur / 128), programme: valeur % 128, nom: "", origine: "absent" });
  }
  return { options, choisie: valeur };
}

// audio/midi-programmes.ts — L'instrument qu'un canal MIDI joue, au fil du morceau.
//
// LE DÉFAUT, RELEVÉ LE 2026-12-19. La lecture ne gardait qu'un programme par canal, le dernier lu, et
// les rendus au SoundFont jouaient donc tout le canal avec lui : un quatuor écrit au saxophone, puis à
// la trompette, puis au violon sonnait au violon d'un bout à l'autre, et un fichier qui remet ses
// programmes à zéro à la fin sonnait tout entier au piano. Sur 4 433 fichiers du Lakh MIDI Dataset,
// 805 ont au moins deux programmes différents sur un canal qui joue.
//
// LA RÈGLE, RETENUE PAR FABIEN LE MÊME JOUR : chaque note joue l'instrument en vigueur à son attaque,
// toutes pistes confondues, dans l'ordre du temps, sans réglage neuf et dans les graphes déjà faits.
//
// UN CANAL QUI REÇOIT AU PLUS UN PROGRAMME N'A PAS D'ENTRÉE ICI. L'instrument du canal, celui de
// `canauxInstrument`, y vaut pour toutes ses notes, comme avant : un fichier à un seul instrument par
// canal rend donc exactement le même son, quel que soit l'ordre où il écrit sa banque et son programme.
//
// QUATRE POINTS DE LA RÈGLE NE VONT PAS DE SOI :
// - LES NOTES D'AVANT LE PREMIER PROGRAMME JOUENT CE PREMIER PROGRAMME, décision de Fabien. Un lecteur
//   General MIDI les jouerait au piano, ce qui changerait le son d'un fichier à un seul programme.
// - UN PROGRAMME DU MÊME TICK QUE LA NOTE S'APPLIQUE À ELLE, où qu'il soit écrit : c'est l'ordre de
//   `midi-ordre.ts` et celui du pitch bend (`ecartAuTick`).
// - LA BANQUE N'AGIT QU'AVEC UN PROGRAMME, comme le veut la norme MIDI et comme le fait FluidSynth :
//   CC 0 et CC 32 préparent le programme qui les suit, et les notes jouées entre les deux gardent
//   l'instrument d'avant. Une banque du même tick que le programme lui appartient.
// - UNE BANQUE ÉCRITE APRÈS LE DERNIER PROGRAMME S'APPLIQUE À LUI : c'est ce que la lecture fait d'un
//   canal à un seul programme.

import type { InstrumentCanal } from "./midi";

/** Un événement qui règle l'instrument d'un canal : un programme, ou l'un des deux octets de la banque. */
export interface ReglageInstrument {
  tick: number;
  canal: number;
  genre: "programme" | "msb" | "lsb";
  valeur: number;
}

/** L'instrument d'un canal à partir d'un tick. */
export interface InstrumentAuTick {
  tick: number;
  instrument: InstrumentCanal;
}

/**
 * Par canal qui reçoit au moins deux programmes, ses instruments dans l'ordre du temps.
 *
 * Le tri est stable : deux réglages du même tick et du même genre gardent l'ordre dans lequel on les a
 * donnés, qui est celui des pistes puis des événements.
 *
 * @param banqueDe la banque que désignent CC 0 et CC 32 (`banqueDesControleurs`, `midi.ts`).
 */
export function instrumentsParCanal(
  reglages: readonly ReglageInstrument[],
  banqueDe: (msb: number, lsb: number) => number,
): Map<number, InstrumentAuTick[]> {
  const programmes = new Map<number, number>();
  for (const r of reglages) if (r.genre === "programme") programmes.set(r.canal, (programmes.get(r.canal) ?? 0) + 1);

  const rang = (r: ReglageInstrument) => (r.genre === "programme" ? 1 : 0);
  const instruments = new Map<number, InstrumentAuTick[]>();
  for (const [canal, nombre] of programmes) {
    if (nombre < 2) continue;
    const octets = { msb: 0, lsb: 0 };
    const liste: InstrumentAuTick[] = [];
    for (const r of reglages.filter((x) => x.canal === canal).sort((a, b) => a.tick - b.tick || rang(a) - rang(b))) {
      if (r.genre === "programme") {
        liste.push({ tick: r.tick, instrument: { programme: r.valeur, banque: banqueDe(octets.msb, octets.lsb) } });
      } else octets[r.genre] = r.valeur;
    }
    liste[liste.length - 1].instrument.banque = banqueDe(octets.msb, octets.lsb);
    instruments.set(canal, liste);
  }
  return instruments;
}

/**
 * Les notes d'un canal, rangées par l'instrument qu'elles jouent, dans l'ordre où chacun paraît.
 *
 * @param duCanal l'instrument des notes qui n'en portent pas : celui de `canauxInstrument`.
 */
export function notesParInstrument<N extends { instrument?: InstrumentCanal }>(
  notes: readonly N[], duCanal: InstrumentCanal,
): { instrument: InstrumentCanal; notes: N[] }[] {
  const groupes = new Map<string, { instrument: InstrumentCanal; notes: N[] }>();
  for (const n of notes) {
    const instrument = n.instrument ?? duCanal;
    const cle = `${instrument.banque}.${instrument.programme}`;
    const groupe = groupes.get(cle);
    if (groupe) groupe.notes.push(n); else groupes.set(cle, { instrument, notes: [n] });
  }
  return [...groupes.values()];
}

/** L'instrument en vigueur à un tick : le dernier reçu à ce tick ou avant, le premier du canal à défaut. */
export function instrumentAuTick(liste: readonly InstrumentAuTick[], tick: number): InstrumentCanal {
  let bas = 0, haut = liste.length - 1;
  while (bas < haut) {
    const milieu = (bas + haut + 1) >> 1;
    if (liste[milieu].tick <= tick) bas = milieu; else haut = milieu - 1;
  }
  return liste[bas].instrument;
}

// audio/sf2-hauteur.ts — Ce qui fait bouger la hauteur d'une voix SoundFont : deux LFO et une enveloppe.
//
// ═══ CE QUI MANQUAIT, MESURÉ CONTRE FLUIDSYNTH ═══
//
// Trois générateurs d'une zone modulent sa hauteur, et aucun n'était lu avant le 2026-12-24 : 5, la part du LFO de
// modulation ; 6, celle du LFO de vibrato ; 7, celle de l'enveloppe de modulation. 22 presets de FluidR3 sur 189 et 76
// de Timbres of Heaven sur 366 en écrivent un. Le palier de l'enveloppe étant au plein par défaut, un 7 seul TRANSPOSE
// toute la note : « 808 Tom » sonnait 1,5 demi-ton trop bas, « Synth Drum » perdait sa chute d'une octave.
//
// ═══ LA RÈGLE, MESURÉE SUR FLUIDSYNTH 2.6.3, 116 CAS ═══
//
//   cents = LFO de modulation × [5] + LFO de vibrato × [6] + enveloppe de modulation × [7]
//
//   · recalculés à chaque bloc de 64 échantillons, et tenus sur le bloc ;
//   · un LFO est un TRIANGLE qui part de zéro en montant, un par voix, sa phase comptée depuis l'attaque et après son
//     retard. 21 et 22 règlent le retard et la fréquence du premier, 23 et 24 ceux du second ; ni la touche ni la
//     vélocité n'y changent rien, et il continue quand la touche est rendue ;
//   · l'enveloppe est celle du filtre, générateurs 25 à 32 : voir `sf2-filtre.ts` ;
//   · 5, 6 et 7 sont bornés à ±12 000 cents, sur la somme de l'instrument et du preset.
//
// FLUIDSYNTH AVANCE D'UN BLOC AVANT DE LIRE : la valeur d'un bloc est celle de l'instant où il finit. Lue à son début,
// l'enveloppe de « 808 Tom », sans attaque écrite, laisserait le premier bloc à la mauvaise hauteur.
//
// DEUX ÉCARTS À FLUIDSYNTH, DITS. Il tronque la hauteur d'une voix au cent inférieur, Attic non. Il compte les temps de
// l'enveloppe en blocs entiers, Attic en échantillons : une chute peut arriver jusqu'à un bloc plus tôt, 1,45 ms.

import { additionner, borne, deZone, lireDans, secondes, type Champs } from "./sf2-generateurs";
import type { CourseModulation } from "./sf2-filtre";
import { BLOC_HAUTEUR } from "./molette";

/** Ce qui module la hauteur d'une zone, dans les unités du fichier. */
export interface GenerateursHauteur {
  /** 5, modLfoToPitch : cents au sommet du LFO de modulation. */
  duLfo: number;
  /** 6, vibLfoToPitch : cents au sommet du LFO de vibrato. */
  duVibrato: number;
  /** 7, modEnvToPitch : cents, pour l'enveloppe de modulation au plein. */
  deLEnveloppe: number;
  /** 21 et 22, delayModLFO et freqModLFO : timecents, et cents absolus. */
  retardLfo: number;
  frequenceLfo: number;
  /** 23 et 24, delayVibLFO et freqVibLFO : de même. */
  retardVibrato: number;
  frequenceVibrato: number;
}

const CHAMPS: Champs<GenerateursHauteur> = {
  5: "duLfo", 6: "duVibrato", 7: "deLEnveloppe", 21: "retardLfo", 22: "frequenceLfo", 23: "retardVibrato", 24: "frequenceVibrato",
};

/** Une zone de preset décale ce que l'instrument écrit, et ne décale rien par défaut. */
export const AUCUN_DECALAGE_HAUTEUR: Readonly<GenerateursHauteur> = {
  duLfo: 0, duVibrato: 0, deLEnveloppe: 0, retardLfo: 0, frequenceLfo: 0, retardVibrato: 0, frequenceVibrato: 0,
};
/** Les défauts de la norme : rien ne bouge, et deux LFO sans retard à 8,18 Hz. */
export const HAUTEUR_PAR_DEFAUT: Readonly<GenerateursHauteur> = { ...AUCUN_DECALAGE_HAUTEUR, retardLfo: -12000, retardVibrato: -12000 };

export const lireGenerateurHauteur = (cible: Partial<GenerateursHauteur>, type: number, brut: number): boolean =>
  lireDans(CHAMPS, cible, type, brut);
export const hauteurDeZone = (globale: Partial<GenerateursHauteur>, locale: Partial<GenerateursHauteur>, defaut: Readonly<GenerateursHauteur>) =>
  deZone(globale, locale, defaut);
export const additionnerHauteurs = (instrument: Readonly<GenerateursHauteur>, preset: Readonly<GenerateursHauteur> | undefined) =>
  additionner(CHAMPS, instrument, preset);

/** Une hauteur que rien ne fait bouger : la voix garde le pas de son attaque, au bit près. */
export const hauteurFixe = (h: Readonly<GenerateursHauteur>) => h.duLfo === 0 && h.duVibrato === 0 && h.deLEnveloppe === 0;

/** Zéro cent absolu en hertz : la touche 0 du clavier, celle que `fluid_ct2hz` emploie. */
const HERTZ_DE_ZERO = 8.1757989156;

/**
 * Un LFO de la norme, de −1 à 1, lu à un nombre d'échantillons compté depuis l'attaque.
 *
 * Son retard se compte en blocs entamés, comme dans FluidSynth : le défaut, un millième de seconde, tient le premier
 * bloc à zéro.
 */
function lfo(retard: number, frequence: number, sr: number): (i: number) => number {
  const attente = Math.ceil(Math.floor(secondes(retard, -12000, 5000) * sr) / BLOC_HAUTEUR) * BLOC_HAUTEUR;
  const quartsParEchantillon = (4 * HERTZ_DE_ZERO * 2 ** (borne(frequence, -16000, 4500) / 1200)) / sr;
  return (i) => {
    if (i <= attente) return 0;
    const quarts = ((i - attente) * quartsParEchantillon) % 4;
    return quarts <= 1 ? quarts : quarts <= 3 ? 2 - quarts : quarts - 4;
  };
}

/**
 * Le rapport de la hauteur modulée d'une voix à celle qu'elle aurait sans modulation, pour le bloc qui commence à
 * l'échantillon `i` de la voix : ce que `RapportParBlocs` multiplie à la molette. `enveloppe` ne sert que si 7 n'est pas nul.
 */
export function modulationDeHauteur(h: Readonly<GenerateursHauteur>, sr: number, enveloppe: CourseModulation | null): (i: number) => number {
  const duLfo = borne(h.duLfo, -12000, 12000), duVibrato = borne(h.duVibrato, -12000, 12000), deLEnveloppe = borne(h.deLEnveloppe, -12000, 12000);
  const modulation = lfo(h.retardLfo, h.frequenceLfo, sr), vibrato = lfo(h.retardVibrato, h.frequenceVibrato, sr);
  return (i) => {
    const fin = i + BLOC_HAUTEUR;
    let cents = deLEnveloppe !== 0 && enveloppe ? deLEnveloppe * enveloppe.valeur(fin) : 0;
    if (duLfo !== 0) cents += duLfo * modulation(fin);
    if (duVibrato !== 0) cents += duVibrato * vibrato(fin);
    return 2 ** (cents / 1200);
  };
}

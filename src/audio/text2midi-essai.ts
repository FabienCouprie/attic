// audio/text2midi-essai.ts — Le vocabulaire de text2midi, refait famille par famille, pour les tests.
//
// LE VRAI VOCABULAIRE VOYAGE AVEC LE PAQUET (`vocab_remi.json`), que la CI n'a pas : les tests de la
// boucle et du nœud en ont besoin sans lui. Celui-ci le refait de ses familles, dans son ordre ; un cas
// de `text2midi-composition.test.ts` le compare au fichier du paquet quand il est sur le disque, si bien
// que les deux ne peuvent pas diverger sans qu'un test le dise.
import { mesuresDuTokeniseur } from "./text2midi-remi";

const plage = (a: number, b: number, pas = 1) => Array.from({ length: Math.floor((b - a) / pas) + 1 }, (_, i) => a + i * pas);

/** Les trente-deux tempos du tokeniseur publié, en BPM, tels que ses jetons les écrivent. */
export const TEMPOS_TEXT2MIDI = ["40.0", "46.77", "53.55", "60.32", "67.1", "73.87", "80.65", "87.42", "94.19",
  "100.97", "107.74", "114.52", "121.29", "128.06", "134.84", "141.61", "148.39", "155.16", "161.94", "168.71",
  "175.48", "182.26", "189.03", "195.81", "202.58", "209.35", "216.13", "222.9", "229.68", "236.45", "243.23",
  "250.0"] as const;

const DUREES = ["0.1.12", "0.2.12", "0.3.12", "0.4.12", "0.5.12", "0.6.12", "0.7.12", "0.8.12", "0.9.12",
  "0.10.12", "0.11.12", "1.0.4", "1.1.4", "1.2.4", "1.3.4", "2.0.2", "2.1.2", "3.0.2", "3.1.2", "4.0.1",
  "5.0.1", "6.0.1", "7.0.1", "8.0.1"];

/** Les 524 jetons, par leur nom, à l'id du paquet publié. */
export const VOCABULAIRE_TEXT2MIDI_ESSAI: readonly string[] = [
  "PAD_None", "BOS_None", "EOS_None", "MASK_None", "Bar_None",
  ...plage(21, 108).map((h) => `Pitch_${h}`),
  ...plage(3, 127, 4).map((v) => `Velocity_${v}`),
  ...DUREES.map((d) => `Duration_${d}`),
  ...plage(0, 143).map((p) => `Position_${p}`),
  ...plage(27, 87).map((h) => `PitchDrum_${h}`),
  ...TEMPOS_TEXT2MIDI.map((t) => `Tempo_${t}`),
  ...plage(-1, 127).map((p) => `Program_${p}`),
  ...mesuresDuTokeniseur().map((m) => `TimeSig_${m}`),
];

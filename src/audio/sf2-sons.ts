// audio/sf2-sons.ts — Des sons branchés, faits banque : un par touche de kit, ou répartis par hauteur.
//
// Ce module fabrique la `Banque` que « Preset SoundFont » écrit en preset (`sf2-presets.ts`). Il ne
// fait que choisir les touches ; rien n'y est transposé, le rendu SoundFont s'en charge.
//
// UN KIT : chaque son sur la note de percussion qu'on lui donne, une touche à lui, sans transposition,
// et d'un coup, jusqu'à la fin de son échantillon. Une banque branchée en plus garde ses zones, sauf
// celles qui couvrent une touche qu'un son prend : c'est ce qui permet de partir d'un kit et d'en
// remplacer une frappe.
//
// DES HAUTEURS : chaque son à la touche la plus proche de sa hauteur mesurée, l'écart en cents porté
// par l'accord de la zone, de sorte que la touche de la racine fasse entendre la hauteur tempérée.
// Le clavier se partage à mi-chemin entre deux racines voisines, la touche du milieu allant à la plus
// grave ; la première zone descend jusqu'à 0, la dernière monte jusqu'à 127. Un son seul couvre donc
// tout le clavier.
import type { Banque, Zone } from "./clavier-banque";
import { noteMidiDeFrequence } from "./commun";
import { hauteurMediane, suivreHauteur } from "./hauteur";

/** La touche où se pose un son dont la hauteur ne se mesure pas. */
export const RACINE_SANS_HAUTEUR = 60;

/** La hauteur d'un son, en note MIDI fractionnaire, ou `null` quand le suiveur n'en trouve pas. */
export function hauteurDuSon(audio: AudioBuffer): number | null {
  const hz = hauteurMediane(suivreHauteur(audio.getChannelData(0), audio.sampleRate, { cadence: 100 }));
  return hz > 0 ? noteMidiDeFrequence(hz) : null;
}

/** Une banque vide de zones, aux bornes du clavier MIDI. */
const banqueDe = (zones: Zone[], kit: boolean): Banque => ({
  zones, racineSource: zones[0]?.racine ?? RACINE_SANS_HAUTEUR, largeur: 0, noteBasse: 0, noteHaute: 127, ...(kit ? { kit } : {}),
});

/**
 * Un kit : chaque son sur sa note, et les zones de `base` qui ne couvrent aucune de ces notes.
 *
 * Rend aussi combien de zones de la base ont été remplacées. Les notes doivent être distinctes ;
 * l'appelant les départage avant.
 */
export function banqueDeKit(sons: ReadonlyArray<{ note: number; audio: AudioBuffer }>, base?: Banque | null): { banque: Banque; remplacees: number } {
  const prises = new Set(sons.map((s) => s.note));
  const gardees = (base?.zones ?? []).filter((z) => ![...prises].some((n) => n >= z.basse && n <= z.haute));
  const neuves: Zone[] = sons.map((s) => ({ racine: s.note, basse: s.note, haute: s.note, audio: s.audio, suitLaTouche: false, unCoup: true }));
  const zones = [...gardees, ...neuves].sort((a, b) => a.basse - b.basse);
  return { banque: banqueDe(zones, true), remplacees: (base?.zones.length ?? 0) - gardees.length };
}

/**
 * Des hauteurs : chaque son à sa racine, le clavier partagé entre elles.
 *
 * `hauteur` est la hauteur mesurée, en note MIDI fractionnaire. Deux sons dont les racines tombent
 * sur la même touche ne peuvent se partager le clavier ; l'appelant les départage avant
 * (`racinesEnDouble`).
 */
export function banqueDeHauteurs(sons: ReadonlyArray<{ hauteur: number; audio: AudioBuffer }>): Banque {
  const tries = [...sons].sort((a, b) => a.hauteur - b.hauteur);
  const racines = tries.map((s) => racineDe(s.hauteur));
  const zones: Zone[] = tries.map((s, i) => {
    const racine = racines[i];
    const accord = Math.round((racine - s.hauteur) * 100);
    return {
      racine, audio: s.audio,
      basse: i === 0 ? 0 : Math.floor((racines[i - 1] + racine) / 2) + 1,
      haute: i === tries.length - 1 ? 127 : Math.floor((racine + racines[i + 1]) / 2),
      ...(accord !== 0 ? { accord } : {}),
    };
  });
  return banqueDe(zones, false);
}

/** La touche d'une hauteur, dans le clavier MIDI. */
export const racineDe = (hauteur: number) => Math.max(0, Math.min(127, Math.round(hauteur)));

/** Les touches que plusieurs hauteurs prennent, dans l'ordre croissant. */
export function racinesEnDouble(hauteurs: readonly number[]): number[] {
  const vues = new Map<number, number>();
  for (const h of hauteurs) vues.set(racineDe(h), (vues.get(racineDe(h)) ?? 0) + 1);
  return [...vues].filter(([, n]) => n > 1).map(([r]) => r).sort((a, b) => a - b);
}

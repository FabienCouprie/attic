// audio/panoramique-midi.ts — Une place dans l'espace stéréo, écrite dans un fichier MIDI.
//
// LE PANORAMIQUE EST LE CONTRÔLEUR 10 D'UN CANAL. Le module l'écrit au tic zéro de chaque canal qui
// porte une note, en tête de la première piste où ce canal joue, avant tout autre événement : un
// lecteur l'a donc lu quand la première note part. Il RETIRE les panoramiques que le fichier écrivait
// déjà, sur tous les canaux, pour que la position annoncée soit celle qu'on entend. Tout le reste
// traverse à son tic : notes, programmes, autres contrôleurs, tempo, noms de pistes.
//
// LA POSITION VA DE −100, TOUT À GAUCHE, À 100, TOUT À DROITE, et 0 est la valeur 64, le centre où le
// General MIDI pose un canal neuf. Les deux moitiés n'ont pas le même nombre de pas, 64 vers la gauche
// et 63 vers la droite : −100 écrit 0, −50 écrit 32, 50 écrit 96, 100 écrit 127.
//
// Décision de Fabien du 2026-11-30 : le placement des voix passe par le MIDI, par un nœud posé à la
// fin de la chaîne de chaque voix, qu'on garde ou qu'on retire.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";

/** Le numéro du contrôleur de panoramique. */
export const CONTROLEUR_PANORAMIQUE = 10;

/** La valeur du contrôleur 10 pour une position de −100 à 100, bornée. */
export function valeurDePanoramique(position: number): number {
  const p = Math.max(-100, Math.min(100, position));
  return Math.round(64 + ((p < 0 ? 64 : 63) * p) / 100);
}

/** Ce que le placement a fait : le fichier, les canaux placés, la valeur écrite, ce qui a été retiré. */
export interface Placement {
  octets: Uint8Array;
  /** Les canaux placés, de 0 à 15, dans l'ordre. */
  canaux: number[];
  valeur: number;
  /** Les panoramiques que le fichier écrivait et qui ont été retirés. */
  retires: number;
}

type Evt = { deltaTime: number; type: string; channel?: number; velocity?: number; controllerType?: number; [k: string]: unknown };

const estNote = (e: Evt) => e.type === "noteOn" && (e.velocity ?? 0) > 0;
const estPanoramique = (e: Evt) => e.type === "controller" && e.controllerType === CONTROLEUR_PANORAMIQUE;

/** Écrit une position sur tous les canaux joués d'un fichier MIDI. */
export function placerMidi(octets: Uint8Array, position: number): Placement {
  const midi = parseMidi(octets);
  const valeur = valeurDePanoramique(position);
  const places = new Set<number>();
  let retires = 0;
  const pistes = (midi.tracks as unknown as Evt[][]).map((piste) => {
    let tick = 0;
    const gardes: { tick: number; e: Evt }[] = [];
    for (const e of piste) {
      tick += e.deltaTime;
      if (estPanoramique(e)) { retires++; continue; }
      gardes.push({ tick, e });
    }
    const ici = [...new Set(gardes.filter((g) => estNote(g.e)).map((g) => g.e.channel!))]
      .filter((c) => !places.has(c)).sort((a, b) => a - b);
    for (const c of ici) places.add(c);
    const tete = ici.map((channel) => ({
      tick: 0, e: { deltaTime: 0, type: "controller", channel, controllerType: CONTROLEUR_PANORAMIQUE, value: valeur } as Evt,
    }));
    let precedent = 0;
    return [...tete, ...gardes].map(({ tick: t, e }) => {
      const deltaTime = t - precedent;
      precedent = t;
      return { ...e, deltaTime };
    });
  });
  const sortie = new Uint8Array(writeMidi({ header: midi.header, tracks: pistes } as never));
  return { octets: sortie, canaux: [...places].sort((a, b) => a - b), valeur, retires };
}

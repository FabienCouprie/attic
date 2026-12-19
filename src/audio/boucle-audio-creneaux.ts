// audio/boucle-audio-creneaux.ts — Poser chaque passe sonore à l'instant de son créneau, et faire la somme.
//
// LOT 4 DU PLAN « LES MÊMES BOUCLES POUR L'AUDIO, LA SÉQUENCE ET LE MIDI », validé par Fabien le 2026-12-19.
// Le module ne connaît ni React, ni i18n, ni contexte de nœud. La fiche est dans
// `plugins/boucle-creneau-fins.ts`, et la règle qui dit où une passe se pose est partagée avec le MIDI
// (`creneaux.ts`).
//
// LES SONS SE SUPERPOSENT, ILS NE SE CHASSENT PAS : la résonance d'un créneau passe sous le suivant, comme
// sur une table de montage. La somme peut donc dépasser 1, et la crête est rendue pour que la fiche le dise.
//
// LA POSE SE FAIT À L'ÉCHANTILLON PRÈS, par une addition, et non par un contexte hors ligne : rien n'y est
// interpolé, et une passe laissée à sa durée ressort telle qu'elle est entrée.

import { convertirVersFrequence } from "./convertir-frequence";
import { compteDepuisLaPiece, poserLaPasse, type DepartDuContenu } from "./creneaux";

/** Ce qu'une passe a rendu, et le créneau qu'elle remplit, en secondes. */
export interface PasseSonore {
  son: AudioBuffer;
  debut: number;
  largeur: number;
}

export interface CreneauxSonores {
  son: AudioBuffer;
  crete: number;
  /** Combien de passes ont été étirées ou resserrées. */
  plies: number;
  /** Vrai quand les passes comptaient depuis le début de la pièce : voir `creneaux.ts`. */
  depuisLaPiece: boolean;
  /** Les rangs des passes silencieuses de bout en bout. */
  vides: number[];
}

/** Sous ce niveau, −80 dB, un échantillon est du silence : un bruit de quantification ne commence pas une passe. */
const SILENCE = 1e-4;

/** L'instant du premier échantillon audible, en secondes, ou `null` quand il n'y en a pas. */
function premierSon(son: AudioBuffer): number | null {
  let premier = son.length;
  for (let c = 0; c < son.numberOfChannels; c++) {
    const voie = son.getChannelData(c);
    for (let i = 0; i < premier; i++) if (Math.abs(voie[i]) > SILENCE) { premier = i; break; }
  }
  return premier < son.length ? premier / son.sampleRate : null;
}

/** Le son à partir de l'échantillon `depuis`. */
function couperLeDebut(son: AudioBuffer, depuis: number): AudioBuffer {
  if (depuis <= 0) return son;
  const reste = new AudioBuffer({ numberOfChannels: son.numberOfChannels, length: son.length - depuis, sampleRate: son.sampleRate });
  for (let c = 0; c < son.numberOfChannels; c++) reste.copyToChannel(son.getChannelData(c).slice(depuis), c);
  return reste;
}

/**
 * Pose les passes et les additionne. `etirer` change la durée d'un son sans changer sa hauteur ; il n'est
 * appelé que pour une passe pliée. Rend `null` quand toutes les passes sont silencieuses.
 *
 * LA FRÉQUENCE EST LA PLUS HAUTE DES PASSES, et les canaux les plus nombreux, la règle du mélangeur de
 * pistes : rien de ce qu'une passe porte n'est perdu. Dans l'application, elles ont toutes celle du projet.
 */
export async function reunirCreneauxAudio(
  passes: readonly PasseSonore[], o: { plier: boolean; depart: DepartDuContenu; etirer: (son: AudioBuffer, facteur: number) => AudioBuffer },
): Promise<CreneauxSonores | null> {
  const premiers = passes.map((p) => premierSon(p.son));
  const pleines = passes.flatMap((p, i) => {
    const premier = premiers[i];
    return premier === null ? [] : [{ ...p, premier }];
  });
  if (pleines.length === 0) return null;
  const depuisLaPiece = o.depart === "piece" || (o.depart === "automatique" && compteDepuisLaPiece(passes.map((p) => p.debut), premiers));
  const frequence = Math.max(...pleines.map((p) => p.son.sampleRate));
  const canaux = Math.max(...pleines.map((p) => p.son.numberOfChannels));

  let plies = 0;
  const posees: { son: AudioBuffer; depart: number }[] = [];
  for (const p of pleines) {
    const pose = poserLaPasse(p, p.son.duration, { depuisLaPiece, plier: o.plier });
    const porte = await convertirVersFrequence(p.son, frequence, canaux);
    if (pose.facteur === 1) {
      posees.push({ son: porte, depart: Math.round((pose.debut - pose.origine) * frequence) });
      continue;
    }
    // LE SILENCE QUI PRÉCÈDE LE CRÉNEAU NE S'ÉTIRE PAS : il n'est pas de la passe, et le plier déplacerait
    // l'attaque. Une attaque un peu en avance, elle, en est.
    const coupe = Math.max(0, Math.floor(Math.min(pose.origine, p.premier) * frequence));
    posees.push({
      son: o.etirer(couperLeDebut(porte, coupe), pose.facteur),
      depart: Math.round((pose.debut + (coupe / frequence - pose.origine) * pose.facteur) * frequence),
    });
    plies++;
  }

  const longueur = Math.max(1, ...posees.map((p) => p.depart + p.son.length));
  const somme = new AudioBuffer({ numberOfChannels: canaux, length: longueur, sampleRate: frequence });
  let crete = 0;
  for (let c = 0; c < canaux; c++) {
    const voie = somme.getChannelData(c);
    for (const { son, depart } of posees) {
      const source = son.getChannelData(c);
      for (let i = Math.max(0, -depart); i < source.length; i++) voie[depart + i] += source[i];
    }
    for (let i = 0; i < voie.length; i++) crete = Math.max(crete, Math.abs(voie[i]));
  }
  return { son: somme, crete, plies, depuisLaPiece, vides: premiers.flatMap((p, i) => (p === null ? [i] : [])) };
}

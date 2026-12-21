// audio/midi-lecture-sequence.ts — Lire un fichier MIDI en séquence, une seule fois dans le dépôt.
//
// POURQUOI CETTE FONCTION EXISTE. Deux composants doivent lire un fichier MIDI en notes : celui qui
// ouvre le flux de séquence, et celui qui joue sur une banque, dont l'entrée MIDI a été demandée par
// Fabien pour raccourcir la chaîne la plus fréquente. Deux exécuteurs qui liraient chacun le format
// seraient deux lectures qui peuvent diverger, et c'est la classe de défaut que ce dépôt a passé sa
// journée à retirer : deux mises en œuvre d'une même boucle, deux règles de banque, trois pilotes.
// La lecture est donc ICI, et les deux portes l'appellent.
//
// LE NOM DIT « LECTURE », et il le faut : `midi-sequence.ts` existe déjà et rend l'inverse, une
// séquence en son. Les deux sens ne se rangent pas sous le même nom.
//
// LES CENTS VIENNENT DU PITCH BEND. Le numéro de note d'un fichier MIDI est entier ; l'écart que le
// pitch bend de son canal porte au départ de la note (`Note.ecart`, lu depuis le 2026-12-05) entre
// dans la hauteur, puisqu'une séquence porte ses hauteurs fractionnaires telles quelles. Sans bend,
// les hauteurs qui sortent sont entières, comme avant. Une frappe du canal de batterie garde sa
// touche, qui désigne un tambour, et son écart à part.

import type { Note } from "./note";
import { ecartTransforme } from "./molette";
import type { Sequence } from "./sequence";
import { estFrappe } from "./sequence-percussion";

/**
 * Une note lue dans un MIDI, sa hauteur de séquence faite : touche plus écart, sauf pour une frappe.
 * Sa molette (`Note.molette`) la suit, chaque changement compté désormais depuis cette hauteur-là.
 */
function enHauteurDeSequence(n: Note): Note {
  if (!n.ecart || estFrappe(n)) return n;
  const { ecart, ...reste } = n;
  // L'écart rangé dans la touche, la transformation rend un écart d'attaque nul, donc aucun.
  return { ...reste, note: n.note + ecart, ...ecartTransforme(n, (e) => e - ecart) };
}

export interface LectureMidi {
  /** La séquence lue, ou rien quand aucune note ne répond au canal demandé. */
  sequence: Sequence | null;
  /** Le tempo retenu : celui du fichier s'il en porte un, celui qu'on a proposé sinon. */
  tempo: number;
  /** Le nombre de canaux rencontrés parmi les notes gardées. */
  canaux: number;
  /** La fin de la dernière note, en secondes. */
  duree: number;
}

/**
 * Lit un fichier MIDI et rend ses notes.
 *
 * `canal` à moins un prend tous les canaux ensemble ; de zéro à quinze, il ne garde que celui-là.
 * C'est ce qui sépare les voix d'une partition à plusieurs voix, chacune écrite sur son canal.
 */
export async function lireMidiEnSequence(
  fichier: File, canal = -1, tempoParDefaut = 120,
): Promise<LectureMidi> {
  const { analyserMidi, midiDuFichier } = await import("./midi");
  const lu = await midiDuFichier(fichier);
  const { notes } = analyserMidi(lu);
  const rang = Math.round(canal);
  const gardees = (rang < 0 ? notes : notes.filter((n: any) => n.canal === rang)).map(enHauteurDeSequence);

  // LE TEMPO DU FICHIER L'EMPORTE SUR CELUI QU'ON PROPOSE : il est écrit par celui qui a produit la
  // pièce, alors que le nôtre n'est qu'un défaut pour les fichiers qui n'en portent pas.
  let tempo = tempoParDefaut;
  for (const piste of lu.tracks) {
    let trouve = false;
    for (const evt of piste) {
      if ((evt as any).type === "setTempo" && (evt as any).microsecondsPerBeat) {
        tempo = Math.round(60 / ((evt as any).microsecondsPerBeat / 1_000_000));
        trouve = true;
        break;
      }
    }
    if (trouve) break;
  }

  const duree = gardees.reduce((m: number, n: any) => Math.max(m, n.fin), 0);
  return {
    sequence: gardees.length === 0 ? null : { notes: gardees, tempo, titre: fichier.name },
    tempo,
    canaux: new Set(gardees.map((n: any) => n.canal ?? 0)).size,
    duree,
  };
}

/** Un changement de tempo à son instant en secondes, avec sa noire exacte : ce que `notesVersFichierMidi` écrit. */
export interface ChangementDeTempo { debut: number; bpm: number; usParNoire: number }

/**
 * La carte des tempos d'un fichier MIDI, chaque changement à son instant en secondes ; rien quand la
 * valeur n'est pas un fichier ou que le fichier ne porte aucun tempo.
 *
 * POURQUOI ENTIÈRE, ET POURQUOI ICI. Une transformation de notes lit son entrée en secondes, ce qui
 * laisse tomber le tempo ; pour réécrire un fichier sur la grille de celui qu'elle a reçu, elle doit en
 * rendre les tempos tels quels, changements compris. Relevé le 2026-11-26 : « Harmonie négative »
 * réécrivait à 120 un morceau reçu à 90, ses accords aux ticks 0, 320, 640 et 1120 au lieu de 0, 480,
 * 960 et 1440. Trois modules tiennent chacun une carte privée de même forme, `melange-midi.ts`,
 * `midi-arpege.ts` et `corpus-midi.ts` ; ils ne sont pas repris ici.
 */
export async function temposDuFichier(fichier: unknown): Promise<ChangementDeTempo[] | null> {
  if (!(fichier instanceof File)) return null;
  const { midiDuFichier } = await import("./midi");
  const lu = await midiDuFichier(fichier);
  const tpq = lu.header.ticksPerBeat ?? 480;
  const lus: { tick: number; us: number }[] = [];
  for (const piste of lu.tracks) {
    let tick = 0;
    for (const e of piste as { deltaTime: number; type: string; microsecondsPerBeat?: number }[]) {
      tick += e.deltaTime;
      if (e.type === "setTempo" && (e.microsecondsPerBeat ?? 0) > 0) lus.push({ tick, us: e.microsecondsPerBeat! });
    }
  }
  if (lus.length === 0) return null;
  // À tick égal, le dernier lu l'emporte ; avant le premier tempo écrit, la noire vaut 500 000 µs,
  // comme le format le veut.
  lus.sort((a, b) => a.tick - b.tick);
  for (let k = lus.length - 1; k > 0; k--) if (lus[k - 1].tick === lus[k].tick) lus.splice(k - 1, 1);
  if (lus[0].tick > 0) lus.unshift({ tick: 0, us: 500_000 });
  const carte: ChangementDeTempo[] = [];
  let debut = 0;
  for (let k = 0; k < lus.length; k++) {
    if (k > 0) debut += ((lus[k].tick - lus[k - 1].tick) / tpq) * (lus[k - 1].us / 1e6);
    carte.push({ debut, bpm: 6e7 / lus[k].us, usParNoire: lus[k].us });
  }
  return carte;
}

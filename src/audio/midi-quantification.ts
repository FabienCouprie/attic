// audio/midi-quantification.ts — Transposer et quantifier.
//
// Une part de ce qui tenait dans un seul fichier, decoupee selon ses dependances. Aucune ligne
// de calcul n'a ete retouchee au passage. La transposition au centième et le canal 10 laissé en
// place datent du 2026-12-05 : voir `transposerEtQuantifier`.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";
import { comparerEvenementsMidi } from "./midi-ordre";
import { CANAL_PERCUSSIONS, desaccorderParBend, type Desaccord, type EvenementMidi } from "./midi-pitch-bend-ecriture";

// ─── Transposition + quantification MIDI ───

// Grilles de quantification en divisions par beat. UNE DIVISION PEUT ÊTRE UNE FRACTION : le pas de
// la grille est `ticksParTemps / divisions`, arrondi, de sorte qu'une ronde fait un quart de
// division et une croche pointée quatre tiers. Toute valeur de la table des valeurs de note y est.
const GRILLES: Record<string, number> = {
  "Aucune": 0,
  "None": 0,
  "none": 0,
  "1/1": 1 / 4,
  "1/2": 1 / 2,
  "1/4.": 2 / 3,
  "1/4": 1,
  "1/4t": 3 / 2,
  "1/8.": 4 / 3,
  "1/8": 2,
  "1/8 triplet": 3,
  "1/8t": 3,
  "1/16.": 8 / 3,
  "1/16": 4,
  "1/16 triplet": 6,
  "1/16t": 6,
  "1/32": 8,
  "1/32t": 12,
};

/** Les divisions du temps d'une grille, ou zéro s'il n'y en a pas. */
export const divisionsParTemps = (grilleNom: string): number => GRILLES[grilleNom] ?? 0;

/** Le pas d'une grille en ticks, ou zéro s'il n'y a pas de grille. */
export const pasDeGrille = (grilleNom: string, ticksParTemps: number): number => {
  const divisions = divisionsParTemps(grilleNom);
  return divisions > 0 ? Math.round(ticksParTemps / divisions) : 0;
};

/** Ce qu'une transposition a fait, pour le message du composant. */
export interface BilanTransposition {
  /** Les notes du canal 10, laissées en place. */
  percussions: number;
  /** Les notes que la transposition sortait du clavier, ramenées entre 0 et 127. */
  bornees: number;
  /** Le désaccord par le pitch bend, quand la transposition n'est pas un nombre entier de demi-tons. */
  desaccord: Desaccord | null;
}

export async function transposerQuantifierMidi(
  fichier: File,
  demiTons: number,
  grilleNom: string,
  quantifierFin: boolean,
): Promise<File> {
  return (await transposerEtQuantifier(fichier, demiTons, grilleNom, quantifierFin)).fichier;
}

/**
 * Transpose, puis quantifie, et dit ce que la transposition a fait.
 *
 * AU CENTIÈME DE DEMI-TON depuis le 2026-12-05 : la partie entière, arrondie au plus proche, va aux
 * numéros de note, et le reste, de −0,5 à 0,5, au pitch bend de chaque canal (`midi-pitch-bend-ecriture.ts`).
 * Le canal 10 n'est ni transposé ni désaccordé : un numéro de note y choisit un instrument, et le
 * transposer changeait la caisse claire en tom.
 */
export async function transposerEtQuantifier(
  fichier: File,
  demiTons: number,
  grilleNom: string,
  quantifierFin: boolean,
): Promise<{ fichier: File; bilan: BilanTransposition }> {
  const bytes = new Uint8Array(await fichier.arrayBuffer());
  const midi = parseMidi(bytes);
  const tpm = midi.header.ticksPerBeat ?? 480;
  const pasGrille = pasDeGrille(grilleNom, tpm);
  const entier = Math.round(demiTons);
  // Au millionième : 2,38 − 2 vaut 0,37999… en flottant.
  const fraction = Math.round((demiTons - entier) * 1e6) / 1e6;
  const bilan: BilanTransposition = { percussions: 0, bornees: 0, desaccord: null };

  for (const piste of midi.tracks) {
    for (const evt of piste) {
      if (evt.type === "noteOn" || evt.type === "noteOff") {
        if (evt.channel === CANAL_PERCUSSIONS) {
          if (evt.type === "noteOn" && evt.velocity > 0 && demiTons !== 0) bilan.percussions++;
          continue;
        }
        const visee = evt.noteNumber + entier;
        evt.noteNumber = Math.max(0, Math.min(127, visee));
        if (evt.noteNumber !== visee && evt.type === "noteOn" && evt.velocity > 0) bilan.bornees++;
      }
    }
  }
  if (fraction !== 0) bilan.desaccord = desaccorderParBend(midi.tracks as unknown as EvenementMidi[][], fraction);

  if (pasGrille > 0) {
    for (const piste of midi.tracks) {
      let tickAbsolu = 0;
      const eventsAbsolus: { tick: number; evt: any }[] = [];
      for (const evt of piste) {
        tickAbsolu += evt.deltaTime;
        eventsAbsolus.push({ tick: tickAbsolu, evt });
      }

      // Piste des noteOn actifs pour s'assurer fin >= debut + 1
      const noteOnTick = new Map<string, number>();

      for (const ea of eventsAbsolus) {
        if (ea.evt.type === "noteOn" && ea.evt.velocity > 0) {
          ea.tick = Math.round(ea.tick / pasGrille) * pasGrille;
          noteOnTick.set(`${ea.evt.channel}-${ea.evt.noteNumber}`, ea.tick);
        } else if (ea.evt.type === "noteOff" || (ea.evt.type === "noteOn" && ea.evt.velocity === 0)) {
          if (quantifierFin) {
            ea.tick = Math.round(ea.tick / pasGrille) * pasGrille;
          }
          const cle = `${ea.evt.channel}-${ea.evt.noteNumber}`;
          const debut = noteOnTick.get(cle);
          if (debut !== undefined && ea.tick <= debut) {
            ea.tick = debut + pasGrille;
          }
        }
      }

      // Un note-on de vélocité nulle vaut un note-off : `comparerEvenementsMidi` le range comme tel
      // dès lors qu'on lui passe la vélocité, et la règle vit maintenant là-bas plutôt qu'ici.
      // `endOfTrack` reste le dernier événement quoi qu'il arrive : son rang le ferait passer avant
      // un note-off de même tick, et la piste finirait avant sa dernière note.
      const fin = eventsAbsolus.filter((ea) => ea.evt.type === "endOfTrack");
      const corps = eventsAbsolus.filter((ea) => ea.evt.type !== "endOfTrack");
      corps.sort((a, b) =>
        comparerEvenementsMidi(
          { tick: a.tick, type: a.evt.type, velocity: (a.evt as any).velocity },
          { tick: b.tick, type: b.evt.type, velocity: (b.evt as any).velocity },
        ),
      );
      const ordonnes = [...corps, ...fin];
      let prevTick = 0;
      for (const ea of ordonnes) {
        ea.evt.deltaTime = Math.max(0, ea.tick - prevTick);
        prevTick = ea.tick;
      }
      // LE TRI DOIT ÊTRE APPLIQUÉ À LA PISTE, pas au seul tableau d'enveloppes : `writeMidi`
      // sérialise `midi.tracks`, qui gardait l'ordre d'origine. Les deltas étaient donc calculés
      // pour un ordre et écrits dans un autre. Comme `endOfTrack` précède un note-off de même tick,
      // et qu'il partage ce tick avec le dernier note-off, celui-ci recevait le delta zéro : il se
      // posait sur son propre note-on, la note sortait à durée nulle, et `rendreAvecSF2` écarte tout
      // ce qui dure moins d'une milliseconde. La dernière note de tout fichier quantifié
      // disparaissait, sans message ni trace.
      piste.length = 0;
      for (const ea of ordonnes) piste.push(ea.evt);
    }
  }

  const nomBase = fichier.name.replace(/\.mid$/i, "");
  const nouvBytes = new Uint8Array(writeMidi(midi as any));
  return { fichier: new File([nouvBytes], `${nomBase}_tq.mid`, { type: "audio/midi" }), bilan };
}


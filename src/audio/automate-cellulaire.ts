// audio/automate-cellulaire.ts — Génération musicale par automate cellulaire.
// Supporte les automates 1D (règles 0–255) et 2D (Conway, Highlife) avec
// plusieurs topologies, modes de voix et mappings.

import { DEMI_TONS_CLE } from "./commun";
// Les sept normaliseurs de réglages vivent à côté : ils ne parlent que de chaînes de caractères.
import {
  normaliserCle, normaliserGamme, normaliserMapping, normaliserModeVoix, normaliserTopologie,
} from "./automate-cellulaire-reglages";
import { notesVersFichierMidi } from "./midi-ecriture";
import { rendreSequence, type NoteEvenement } from "./midi-sequence";
import { degresGammeMelodie } from "./generation-melodie";
import { creerAleatoire } from "../core/hasard";
import type { RenduCoopératif } from "./souffle-de-rendu";

const REGLES_1D_NOMS: Record<number, string> = {
  18: "18",
  22: "22",
  26: "26",
  30: "30",
  45: "45",
  54: "54",
  60: "60",
  62: "62",
  73: "73",
  90: "90",
  102: "102",
  105: "105",
  110: "110",
  122: "122",
  126: "126",
  150: "150",
  160: "160",
  184: "184",
  204: "204",
  225: "225",
  232: "232",
  240: "240",
  250: "250",
};

export const REGLES_1D = Object.keys(REGLES_1D_NOMS).map(Number).sort((a, b) => a - b);

const REGLES_2D: Record<string, { naitre: number[]; survie: number[] }> = {
  "Conway": { naitre: [3], survie: [2, 3] },
  "Highlife": { naitre: [3, 6], survie: [2, 3] },
};

export type Topologie = "1D" | "2D Conway" | "2D Highlife";
/** « Roulé » joue la polyphonie, ses notes parties l'une après l'autre sur le pas et tenues. */
export type ModeVoix = "Polyphonie" | "Mélodie" | "Arpège" | "Roulé";
export type Mapping = "Hauteur" | "Vélocité" | "Durée" | "Hauteur + vélocité";

export interface OptionsAutomateCellulaire {
  regle: number;
  reglePersonnalisee: number;
  topologie: Topologie;
  modeVoix: ModeVoix;
  mapping: Mapping;
  largeur: number;
  hauteur: number;
  generations: number;
  graine: number;
  cle: string;
  gamme: string;
  octave: number;
  dureeNote: number;
  velocite: number;
  volume: number;
  timbre: "FM/Oscillateurs" | "SoundFont";
  instrument: number;
  probabilite: number;
  densiteMax: number;
}

function decodeInstrument(valeur: number): { programme: number; banque: number } {
  if (valeur < 0) return { programme: -1, banque: -1 };
  const programme = Math.max(0, Math.min(127, Math.round(valeur % 128)));
  const banque = Math.max(0, Math.floor(valeur / 128));
  return { programme, banque };
}


function randomSeed(seed: number): () => number {
  return creerAleatoire(seed);
}

function appliquerRegle1D(ligne: number[], regle: number): number[] {
  const n = ligne.length;
  const suivante = Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const l = ligne[(i - 1 + n) % n];
    const c = ligne[i];
    const r = ligne[(i + 1) % n];
    const idx = (l << 2) | (c << 1) | r;
    suivante[i] = (regle >> idx) & 1;
  }
  return suivante;
}

function compterVoisins(grille: number[][], x: number, y: number): number {
  const h = grille.length;
  const w = grille[0]?.length ?? 0;
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const yy = (y + dy + h) % h;
      const xx = (x + dx + w) % w;
      count += grille[yy][xx];
    }
  }
  return count;
}

function appliquerRegle2D(grille: number[][], regle: { naitre: number[]; survie: number[] }): number[][] {
  const h = grille.length;
  const w = grille[0]?.length ?? 0;
  const suivante: number[][] = Array.from({ length: h }, () => Array<number>(w).fill(0));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = compterVoisins(grille, x, y);
      if (grille[y][x]) {
        suivante[y][x] = regle.survie.includes(v) ? 1 : 0;
      } else {
        suivante[y][x] = regle.naitre.includes(v) ? 1 : 0;
      }
    }
  }
  return suivante;
}

function regleEffective(options: OptionsAutomateCellulaire): number | { naitre: number[]; survie: number[] } {
  if (normaliserTopologie(options.topologie) === "1D") {
    // La règle arrive déjà résolue par le nœud (le choix du menu, ou la valeur personnalisée quand
    // le menu dit « Personnalisée »). Elle l'était déjà, mais une « Règle personnalisée » non nulle
    // — 90 par défaut — reprenait ici la main et le menu n'était jamais suivi.
    return Math.max(0, Math.min(255, Math.round(options.regle)));
  }
  return REGLES_2D[normaliserTopologie(options.topologie) === "2D Highlife" ? "Highlife" : "Conway"];
}

function initialiserLigne1D(largeur: number, graine: number, rnd: () => number): number[] {
  const ligne = Array<number>(largeur).fill(0);
  if (graine === 0) {
    ligne[Math.floor(largeur / 2)] = 1;
  } else {
    for (let i = 0; i < largeur; i++) ligne[i] = rnd() < 0.3 ? 1 : 0;
  }
  return ligne;
}

function initialiserGrille2D(largeur: number, hauteur: number, graine: number, rnd: () => number, highlife = false): number[][] {
  const grille: number[][] = Array.from({ length: hauteur }, () => Array<number>(largeur).fill(0));
  if (graine === 0) {
    const cy = Math.floor(hauteur / 2);
    const cx = Math.floor(largeur / 2);
    // LE R-PENTOMINO, et non plus le clignotant. Le clignotant — trois cellules qui basculent entre
    // l'horizontale et la verticale — ne donnait qu'un accord de trois notes ou une seule note
    // répétée. Le R-pentomino est la plus petite configuration de Conway qui évolue longtemps avant
    // de se stabiliser (plus de mille générations sur un plan infini) : cinq cellules, déterministes,
    // qui se déploient en une activité riche.
    //   . X X
    //   X X .
    //   . X .
    const poser = (dx: number, dy: number) => { grille[(cy + dy + hauteur) % hauteur][(cx + dx + largeur) % largeur] = 1; };
    if (highlife) {
      // Sous la règle Highlife, le R-pentomino s'éteint vite. Son motif propre est le RÉPLICATEUR
      // (Nathan Thompson, 1994) : douze cellules qui se recopient le long d'une diagonale — la
      // configuration qui a fait connaître cette règle.
      //   . . X X X
      //   . X . . X
      //   X . . . X
      //   X . . X .
      //   X X X . .
      const motif = ["..XXX", ".X..X", "X...X", "X..X.", "XXX.."];
      motif.forEach((ligne, dy) => [...ligne].forEach((c, dx) => { if (c === "X") poser(dx - 2, dy - 2); }));
    } else {
      poser(0, -1); poser(1, -1); poser(-1, 0); poser(0, 0); poser(0, 1);
    }
  } else {
    for (let y = 0; y < hauteur; y++) {
      for (let x = 0; x < largeur; x++) {
        grille[y][x] = rnd() < 0.3 ? 1 : 0;
      }
    }
  }
  return grille;
}

function muterCellules(ligne: number[], probabilite: number, rnd: () => number): number[] {
  if (probabilite <= 0) return ligne;
  return ligne.map((c) => (rnd() < probabilite ? 1 - c : c));
}

function muterGrille(grille: number[][], probabilite: number, rnd: () => number): number[][] {
  if (probabilite <= 0) return grille;
  return grille.map((ligne) => ligne.map((c) => (rnd() < probabilite ? 1 - c : c)));
}

/**
 * La note d'une colonne : sa position sur la ligne donne son DEGRÉ, sur deux octaves de la gamme.
 *
 * L'ÉTENDUE SE COMPTE EN DEGRÉS, décision de Fabien du 2026-11-21. Elle se comptait en demi-tons, puis
 * se ramenait sur la gamme : treize demi-tons sous une gamme à sept degrés, neuf sous une
 * pentatonique, quand ce commentaire promettait déjà deux octaves de la gamme. `base` porte la tonique.
 */
function indexMidiPourX(x: number, base: number, degres: number[], largeur: number): number {
  const n = degres.length;
  const k = Math.min(2 * n - 1, Math.floor((x / Math.max(1, largeur - 1)) * (2 * n - 1)));
  return Math.max(0, Math.min(127, base + degres[k % n] + 12 * Math.floor(k / n)));
}

function velocitePourDensite(densite: number, max: number, velociteBase: number): number {
  if (max <= 0) return velociteBase;
  return Math.max(1, Math.min(127, Math.round(velociteBase * (0.5 + 0.5 * (densite / max)))));
}

/**
 * Les notes d'une génération à une dimension.
 *
 * LA DENSITÉ SE COMPTE SUR LA LARGEUR DE LA LIGNE, et c'est la réparation du 2026-11-14. Le nombre de
 * cellules actives était passé à la fois comme densité et comme son maximum : leur rapport valait
 * toujours un, et en mélodie comme en arpège le mapping par vélocité ou par durée ne changeait rien.
 */
function construireNotesDepuisLigne(
  options: OptionsAutomateCellulaire,
  temps: number,
  actives: number[],
  densite: number,
  largeur: number,
  base: number,
  degres: number[],
  rnd: () => number,
  arpegeIndex: number,
): { notes: NoteEvenement[]; arpegeIndex: number } {
  const notes: NoteEvenement[] = [];
  if (actives.length === 0) return { notes, arpegeIndex };
  const dureeBase = options.dureeNote;
  const mode = normaliserModeVoix(options.modeVoix);
  const mapping = normaliserMapping(options.mapping);
  const densiteMax = Math.max(1, options.densiteMax || actives.length);

  if (mode === "Arpège") {
    const idx = actives[arpegeIndex % actives.length];
    const midi = indexMidiPourX(idx, base, degres, largeur);
    const vel = mapping === "Vélocité" || mapping === "Hauteur + vélocité"
      ? velocitePourDensite(densite, largeur, options.velocite)
      : options.velocite;
    const duree = mapping === "Durée" || mapping === "Hauteur + vélocité"
      ? dureeBase * (0.5 + 0.5 * (densite / Math.max(1, largeur)))
      : dureeBase;
    notes.push({ note: midi, velocite: vel, debut: temps, fin: temps + duree });
    return { notes, arpegeIndex: arpegeIndex + 1 };
  }

  if (mode === "Mélodie") {
    const idx = actives[Math.floor(rnd() * actives.length)];
    const midi = indexMidiPourX(idx, base, degres, largeur);
    const vel = mapping === "Vélocité" || mapping === "Hauteur + vélocité"
      ? velocitePourDensite(densite, largeur, options.velocite)
      : options.velocite;
    const duree = mapping === "Durée" || mapping === "Hauteur + vélocité"
      ? dureeBase * (0.5 + 0.5 * (densite / Math.max(1, largeur)))
      : dureeBase;
    notes.push({ note: midi, velocite: vel, debut: temps, fin: temps + duree });
    return { notes, arpegeIndex };
  }

  // Polyphonie : limiter le nombre de voix.
  const selection = actives.length > densiteMax
    ? actives.filter((_, i) => i % Math.ceil(actives.length / densiteMax) === 0).slice(0, densiteMax)
    : actives;
  // Roulé : les départs se répartissent sur le pas, et chaque note tient jusqu'à sa fin.
  const ecart = mode === "Roulé" ? dureeBase / selection.length : 0;
  for (let i = 0; i < selection.length; i++) {
    const x = selection[i];
    const midi = mapping === "Hauteur"
      ? indexMidiPourX(x, base, degres, options.largeur)
      : indexMidiPourX(x, base, degres, options.largeur);
    const vel = mapping === "Vélocité" || mapping === "Hauteur + vélocité"
      ? velocitePourDensite(selection.length - i, selection.length, options.velocite)
      : options.velocite;
    const duree = mapping === "Durée" || mapping === "Hauteur + vélocité"
      ? dureeBase * (0.5 + 0.5 * ((selection.length - i) / Math.max(1, selection.length)))
      : dureeBase;
    const debut = temps + i * ecart;
    notes.push({ note: midi, velocite: vel, debut, fin: Math.max(temps + duree, debut + ecart) });
  }
  return { notes, arpegeIndex };
}

function genererDepuis1D(options: OptionsAutomateCellulaire): NoteEvenement[] {
  const largeur = Math.max(4, Math.min(64, options.largeur));
  const generations = Math.max(4, Math.min(256, options.generations));
  const dureeNote = options.dureeNote;
  const degres = degresGammeMelodie(normaliserGamme(options.gamme));
  const base = 12 + (options.octave * 12) + (DEMI_TONS_CLE[normaliserCle(options.cle)] ?? 0);
  const rnd = randomSeed(options.graine);
  const regle = regleEffective(options) as number;
  const probabilite = Math.max(0, Math.min(1, options.probabilite ?? 0));

  let ligne = initialiserLigne1D(largeur, options.graine, rnd);
  ligne = muterCellules(ligne, probabilite, rnd);

  const notes: NoteEvenement[] = [];
  let arpegeIndex = 0;
  for (let g = 0; g < generations; g++) {
    const actives = ligne.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    if (actives.length > 0) {
      const t = g * dureeNote;
      const { notes: n, arpegeIndex: ai } = construireNotesDepuisLigne(
        options,
        t,
        actives,
        actives.length,
        largeur,
        base,
        degres,
        rnd,
        arpegeIndex,
      );
      notes.push(...n);
      arpegeIndex = ai;
    }
    ligne = appliquerRegle1D(ligne, regle);
    ligne = muterCellules(ligne, probabilite, rnd);
  }
  return notes;
}

/** Nombre d'octaves sur lesquelles s'étagent les rangées de la grille, du bas (grave) au haut (aigu). */
const OCTAVES_2D = 3;

/**
 * La hauteur d'une cellule vivante : sa colonne donne le degré dans la gamme (sur deux octaves, comme
 * en 1D), sa rangée le registre — le haut de la grille sonne à l'aigu.
 */
export function hauteurCellule2D(x: number, y: number, largeur: number, hauteur: number, base: number, degres: number[]): number {
  const bande = Math.min(OCTAVES_2D - 1, Math.floor(((hauteur - 1 - y) * OCTAVES_2D) / Math.max(1, hauteur)));
  return indexMidiPourX(x, base + 12 * bande, degres, largeur);
}

/**
 * LE 2D S'ENTEND DANS LE TEMPS, GÉNÉRATION APRÈS GÉNÉRATION. Chaque génération de la grille est un pas
 * de la séquence, exactement comme en 1D, et chaque cellule vivante y sonne : sa colonne donne le
 * degré, sa rangée le registre. Les cellules qui tombent sur la même note s'additionnent : leur
 * nombre fait la vélocité quand le mapping le demande.
 *
 * Auparavant la grille évoluait en silence et seule sa DERNIÈRE génération était lue, rangée par
 * rangée — un instantané, jamais l'évolution. Avec la graine 0, cet instantané était un clignotant
 * de trois cellules : un seul accord, ou une seule note répétée.
 */
function genererDepuis2D(options: OptionsAutomateCellulaire): NoteEvenement[] {
  const largeur = Math.max(4, Math.min(64, options.largeur));
  const hauteur = Math.max(4, Math.min(64, options.hauteur ?? 16));
  const generations = Math.max(4, Math.min(256, options.generations));
  const dureeNote = options.dureeNote;
  const degres = degresGammeMelodie(normaliserGamme(options.gamme));
  const base = 12 + (options.octave * 12) + (DEMI_TONS_CLE[normaliserCle(options.cle)] ?? 0);
  const rnd = randomSeed(options.graine);
  const regle = regleEffective(options) as { naitre: number[]; survie: number[] };
  const probabilite = Math.max(0, Math.min(1, options.probabilite ?? 0));
  const mode = normaliserModeVoix(options.modeVoix);
  const mapping = normaliserMapping(options.mapping);
  const parVelocite = mapping === "Vélocité" || mapping === "Hauteur + vélocité";
  const parDuree = mapping === "Durée" || mapping === "Hauteur + vélocité";

  let grille = initialiserGrille2D(largeur, hauteur, options.graine, rnd, normaliserTopologie(options.topologie) === "2D Highlife");
  grille = muterGrille(grille, probabilite, rnd);

  const notes: NoteEvenement[] = [];
  let arpegeIndex = 0;
  for (let g = 0; g < generations; g++) {
    // Les notes de cette génération, et combien de cellules chacune rassemble.
    const poids = new Map<number, number>();
    for (let y = 0; y < hauteur; y++) {
      for (let x = 0; x < largeur; x++) {
        if (!grille[y][x]) continue;
        const note = hauteurCellule2D(x, y, largeur, hauteur, base, degres);
        poids.set(note, (poids.get(note) ?? 0) + 1);
      }
    }
    if (poids.size > 0) {
      const t = g * dureeNote;
      const hauteurs = [...poids.keys()].sort((a, b) => a - b);
      const plusDense = Math.max(...poids.values());
      const jouer = (note: number, decalage = 0, ecart = 0) => {
        const w = poids.get(note) ?? 1;
        notes.push({
          note,
          velocite: parVelocite ? velocitePourDensite(w, plusDense, options.velocite) : options.velocite,
          debut: t + decalage,
          fin: Math.max(t + (parDuree ? dureeNote * (0.5 + 0.5 * (w / plusDense)) : dureeNote), t + decalage + ecart),
        });
      };
      if (mode === "Arpège") { jouer(hauteurs[arpegeIndex % hauteurs.length]); arpegeIndex++; }
      else if (mode === "Mélodie") jouer(hauteurs[Math.floor(rnd() * hauteurs.length)]);
      else {
        const max = Math.max(1, options.densiteMax || hauteurs.length);
        const pas = Math.ceil(hauteurs.length / max);
        const choisies = hauteurs.filter((_, i) => i % pas === 0).slice(0, max);
        // Roulé : les départs se répartissent sur le pas, et chaque note tient jusqu'à sa fin.
        const ecart = mode === "Roulé" ? dureeNote / choisies.length : 0;
        choisies.forEach((note, i) => jouer(note, i * ecart, ecart));
      }
    }
    grille = appliquerRegle2D(grille, regle);
    grille = muterGrille(grille, probabilite, rnd);
  }
  return notes;
}

export function genererNotesAutomateCellulaire(options: OptionsAutomateCellulaire): NoteEvenement[] {
  const topologie = normaliserTopologie(options.topologie);
  if (topologie === "1D") {
    return genererDepuis1D(options);
  }
  return genererDepuis2D(options);
}

/**
 * Les notes de l'automate, leur fichier et leur rendu.
 *
 * LE REPLI EN FM SE DIT. Demandé au SoundFont sans qu'aucun soit chargé, le rendu passe en FM, et
 * `repliFm` le rend à l'appelant : ce passage était muet, et le nœud sonnait autrement que son
 * réglage sans qu'un mot l'annonce.
 */
export async function genererAutomateCellulaire(options: OptionsAutomateCellulaire, cooperatif: RenduCoopératif | undefined): Promise<{ audio: AudioBuffer; midi: File; notes: NoteEvenement[]; repliFm: boolean }> {
  const notes = genererNotesAutomateCellulaire(options);
  const tempo = notes.length > 0 ? 60 / options.dureeNote : 120;
  const { programme, banque } = decodeInstrument(options.instrument ?? 0);
  const midiFile = notesVersFichierMidi(notes, tempo, 0, banque, programme);
  let audio: AudioBuffer;
  let repliFm = false;
  try {
    audio = await rendreSequence(notes, options.timbre, options.volume, cooperatif, programme, banque);
  } catch (e) {
    if (options.timbre === "SoundFont") {
      audio = await rendreSequence(notes, "FM/Oscillateurs", options.volume, cooperatif, programme, banque);
      repliFm = true;
    } else {
      throw e;
    }
  }
  return { audio, midi: midiFile, notes, repliFm };
}

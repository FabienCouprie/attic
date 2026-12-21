// plugins/pitch-bend-midi-midi.test.ts — Le pitch bend d'un fichier traverse-t-il chaque composant qui
// reçoit un MIDI et en rend un ?
//
// DÉCISION 7 DE FABIEN, DU 2026-12-05, « réécrire le bend ». Un composant qui recopie les événements garde
// les bends et l'étendue ; un composant qui relit les notes puis les réécrit rend l'écart de chacune par
// `notesVersFichierMidi`, qui le pose sur la molette (`audio/midi-pitch-bend-ecriture.ts`). Sans cela, un
// fichier transposé de 2,38 demi-tons ressortait de tout traitement transposé de 2.
//
// LA MESURE EST À LA LECTURE. Un la de deux secondes, désaccordé de 0,38 demi-ton par un bend, entre dans
// le composant ; chaque note de son MIDI de sortie, relue, doit porter ce même écart, au signe près pour
// qui réfléchit les hauteurs. La lecture est ce qu'entendent tous les rendus : `pitch-bend-rendus.test.ts`
// le tient.
//
// LE PÉRIMÈTRE SE LIT AUX PORTS : tout composant à entrée MIDI et sortie MIDI est soit éprouvé ici, soit
// exempté avec sa raison.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { lireMidi } from "../audio/midi";
import { ctxDEssai } from "../core/contexte-essai";
import { toutesLesFiches } from "./catalogue-pret";

const BEND = 1556;
const ECART = BEND / 4096;

/** Un la de deux secondes sur le canal 0, précédé d'un bend de 0,38 demi-ton. */
function fichier(): File {
  const evts = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
    { deltaTime: 0, type: "pitchBend", channel: 0, value: BEND },
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 100 },
    { deltaTime: 1920, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  const octets = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [evts] } as never));
  return new File([octets as BlobPart], "la.mid", { type: "audio/midi" });
}

interface Cas {
  /** Les entrées autres que le MIDI, par rang de port. */
  autres?: Record<number, () => unknown>;
  reglages?: Record<string, string | number>;
  /** Le sens de l'écart : moins un pour un composant qui réfléchit les hauteurs. */
  sens?: 1 | -1;
}

/** Une harmonie de quatre mesures, deux secondes chacune : celle du test du masque. */
async function harmonie(): Promise<unknown> {
  const f = toutesLesFiches.find((x) => x.id === "harmonie-motifs")!;
  const r = await f.executer(ctxDEssai([], { "Motifs d'accords": "Am/4,+F/4,+C/4,+G/4", Mesures: 4, "Tics par temps": "4", Tempo: 120 }, { ficheId: f.id }) as never);
  return r.valeurs[0];
}

/** Les composants éprouvés. Les réglages laissés à leur défaut sont ceux d'un graphe neuf. */
const EPROUVES: Record<string, Cas> = {
  "motif-imposer-rythme": {}, "motif-echo-notes": {}, "motif-eclaircir": {}, "motif-retrograde": {}, "motif-repeter-tourner": {},
  "transposeur-quantiseur-midi": {}, "arpegiateur-midi": {}, "jointure-midi": {}, "boucle-midi": {},
  "boucle-canal-midi-debut": {}, "boucle-canal-midi-fin": {}, "boucle-creneau-midi-fin": {},
  "boucle-graphe-midi-debut": {}, "boucle-graphe-midi-fin-a": {}, "boucle-graphe-midi-fin-b": {}, "boucle-graphe-midi-fin-c": {},
  "sortie-midi": {}, "point-ecoute-midi": {}, "groove-midi": {}, "sampler-midi": {}, "clavier-apprentissage": {},
  "vitesse-midi": {}, "midi-vers-sequence": {}, "sampler-multizones": {}, "repartiteur-midi": {}, "melangeur-midi": {},
  "separateur-midi-canaux": {}, "panoramique-midi": {}, "drum-synth": {}, "voicings-accords": {}, "midi-envers": {},
  "harmonie-negative": { sens: -1 },
  // La première mesure joue : le la, qui y part, est gardé.
  "masque-activite": { autres: { 1: harmonie, 2: () => "v  x.x." }, reglages: { Voix: "v" } },
  // La zone commence après le bend, au milieu du la : le bend n'arrive que par le rappel de l'état,
  // et le la, rattaqué au début de la zone, par « Coupées aux bords ».
  "extraire-zones-midi": { autres: { 1: () => [{ debut: 0.5, duree: 1 }] }, reglages: { "Notes à cheval": "coupees" } },
  // Il rend le fichier reçu tel quel : l'épreuve tient qu'il le reste.
  "selecteur-multi-zones-midi": {},
};

/** Les composants dont les notes sorties ne viennent pas d'une note reçue, et pourquoi. */
const EXEMPTES: Record<string, string> = {
  "composer-modele": "il compose des notes neuves ; une pièce branchée n'y donne que son caractère",
  "markov-midi": "il engendre des notes neuves, dont la hauteur ne vient pas d'une note reçue",
  "serie-dodecaphonique": "il engendre une série neuve des classes de hauteurs reçues",
  "tonnetz": "le MIDI n'y sert qu'à reconnaître l'accord de départ ; les notes jouées sont neuves",
  "voix-sur-accord": "il lit des accords dans l'harmonie et pose des notes neuves sur eux, par degrés",
  "arpege-duree-accord": "il lit des accords dans l'harmonie et les arpège en notes neuves, par degrés",
  "nappe-accords": "il lit des accords dans l'harmonie et en tient des notes neuves, par degrés",
  "melodie-harmonie": "il tire une mélodie neuve sur la gamme et l'accord de l'harmonie",
  "batterie-motifs": "une batterie, sur le canal 10, qui n'est ni transposé ni désaccordé",
  "motif-conditionnel": "il écrit un motif dans une batterie, sur le canal 10",
  "python-processor": "le fichier passe tel quel au script, bends compris, et le script décide de ce qu'il rend",
  "julia-processor": "le fichier passe tel quel au script, comme au précédent",
  "magenta-continuation": "un modèle engendre les notes, et il demande un Worker, que Node n'a pas",
  "magenta-generer-melodie": "un modèle engendre les notes, comme au précédent",
  "magenta-interpoler-midi": "un modèle engendre les notes entre deux fichiers, comme au précédent",
  "magenta-generer-batterie": "un modèle engendre une batterie, sur le canal 10",
  "magenta-humaniser-groove": "un modèle rejoue une batterie, sur le canal 10",
  "continuer-midi-skytnt": "un modèle écrit la suite en jetons neufs, sans pitch bend",
  "continuer-midi-midigenai": "un modèle écrit la suite en jetons neufs, sans pitch bend",
  "accompagner-midi-midigenai": "un modèle écrit une partie neuve en jetons, sans pitch bend",
  "inserer-midi-midigenai": "un modèle réécrit les mesures en jetons, sans pitch bend",
};

const fichesMidiMidi = () => toutesLesFiches.filter((f) =>
  f.entrees.some((p) => p.type === "midi") && f.sorties.some((p) => p.type === "midi"));

describe("le pitch bend d'un fichier traverse chaque composant MIDI → MIDI", () => {
  it("chaque composant MIDI → MIDI est éprouvé ou exempté avec sa raison", () => {
    const ids = fichesMidiMidi().map((f) => f.id).sort();
    expect(ids).toEqual([...Object.keys(EPROUVES), ...Object.keys(EXEMPTES)].sort());
  });

  for (const f of fichesMidiMidi()) {
    if (EXEMPTES[f.id]) continue;
    const cas = EPROUVES[f.id] ?? {};
    it(`${f.id} : chaque note sortie garde l'écart de 0,38 demi-ton`, async () => {
      const entrees = await Promise.all(f.entrees.map(async (p, i) => (cas.autres?.[i] ? cas.autres[i]() : p.type === "midi" ? fichier() : null)));
      const graines = Object.fromEntries((f.parametres ?? []).filter((p) => p.graine).map((p) => [p.nom, 1]));
      const r = await f.executer(ctxDEssai(entrees, { ...graines, ...cas.reglages }, { ficheId: f.id }) as never);
      const k = f.sorties.findIndex((p) => p.type === "midi");
      const sortie = r.valeurs[k];
      expect(sortie instanceof File, `${f.id} : pas de MIDI en sortie (${r.message})`).toBe(true);
      const { notes } = await lireMidi(sortie as File);
      const melodiques = notes.filter((n) => n.canal !== 9);
      expect(melodiques.length, `${f.id} : aucune note`).toBeGreaterThan(0);
      const ecarts = melodiques.map((n) => Math.round((n.ecart ?? 0) * 1000) / 1000);
      const attendu = Math.round((cas.sens ?? 1) * ECART * 1000) / 1000;
      expect(ecarts.filter((e) => e !== attendu), `${f.id} : écarts ${[...new Set(ecarts)].join(", ")}`).toEqual([]);
    }, 60_000);
  }
});

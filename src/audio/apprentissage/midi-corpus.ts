// audio/apprentissage/midi-corpus.ts — Une pièce d'apprentissage en MIDI, dans les deux sens.
//
// POURQUOI À CÔTÉ DE `corpus-midi.ts`. Celui-là sert l'harmonie : une voix par piste, et rien d'autre. Un
// modèle qui compose a besoin de ce qu'il laisse tomber : quel instrument joue, ce qui est de la batterie,
// combien de temps dure une mesure. Ici, une voix est un instrument d'une piste.
//
// LE TEMPO EST RAMENÉ À UN SEUL, celui qui dure le plus. Un ralenti de fin de phrase n'est pas un autre
// tempo : sur la grille des mesures, les notes gardent leur place, et c'est la place que le modèle lit.

import { writeMidi } from "midi-file";
import { CANAL_PERCUSSION } from "../batterie-midi";
import type { TonaliteLue } from "../corpus";
import { parseMidi } from "../lire-midi";
import type { Note } from "../note";
import { sansRecouvrementDeHauteur } from "../recouvrement-hauteur";
import type { InfoVoix, Sequence } from "../sequence";
import { lireSignature } from "../signatures";
import { BATTERIE, instrumentsDesVoix } from "./grille";

const RESOLUTION = 480;
interface Evenement { deltaTime: number; type: string; [cle: string]: unknown }

/** Quintes et mode d'une tonalité, tels qu'un fichier MIDI les écrit. */
function armure(t: TonaliteLue): { key: number; scale: number } {
  const degre = { majeur: 0, dorien: 2, phrygien: 4, mixolydien: 7, mineur: 9 }[t.mode] ?? 0;
  const majeure = (t.tonique - degre + 12) % 12, quintes = (majeure * 7) % 12;
  return { key: quintes > 6 ? quintes - 12 : quintes, scale: t.mode === "mineur" ? 1 : 0 };
}

/**
 * Écrit une séquence : une piste de tempo, de mesure et d'armure, puis une piste par voix, avec son
 * instrument. La batterie va au canal dix. Une hauteur entre deux touches est arrondie au demi-ton.
 */
export function sequenceVersMidiDInstruments(s: Sequence, mesure: string, tonalite: TonaliteLue | null): Uint8Array {
  const tempo = s.tempo && s.tempo > 0 ? s.tempo : 120, parSeconde = (tempo / 60) * RESOLUTION;
  const instrument = instrumentsDesVoix(s), signature = lireSignature(mesure) ?? { num: 4, den: 4 };
  const noms = new Map((s.voix ?? []).map((v) => [v.numero, v.nom]));
  const parVoix = new Map<string, Note[]>();
  for (const n of s.notes) {
    const cle = `${n.voix ?? 0}:${instrument(n)}`, deja = parVoix.get(cle);
    if (deja) deja.push(n); else parVoix.set(cle, [n]);
  }
  const tete: Evenement[] = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: Math.round(6e7 / tempo) },
    { deltaTime: 0, type: "timeSignature", numerator: signature.num, denominator: signature.den, metronome: 24, thirtyseconds: 8 },
    ...(tonalite ? [{ deltaTime: 0, type: "keySignature", ...armure(tonalite) }] : []),
    { deltaTime: 0, type: "endOfTrack" },
  ];
  let libre = 0;
  // Quinze canaux mélodiques, le dixième sauté ; au-delà, on recommence.
  const canalLibre = () => { const c = libre % 15; libre++; return c >= CANAL_PERCUSSION ? c + 1 : c; };
  const parties = [...parVoix].map(([cle, notes]) => ({ voix: Number(cle.split(":")[0]), inst: Number(cle.split(":")[1]), notes }));
  const pistes = parties.sort((a, b) => a.voix - b.voix).map(({ voix, inst, notes }): Evenement[] => {
    const tambours = inst === BATTERIE;
    const canal = tambours ? CANAL_PERCUSSION : canalLibre(), nom = noms.get(voix);
    const lignes = sansRecouvrementDeHauteur(notes.map((n) => ({ ...n, canal }))).flatMap((n) => {
      const debut = Math.max(0, Math.round(n.debut * parSeconde)), fin = Math.max(debut + 1, Math.round(n.fin * parSeconde));
      const noteNumber = Math.max(0, Math.min(127, Math.round(n.note)));
      return [
        { tick: debut, ordre: 1, e: { type: "noteOn", channel: canal, noteNumber, velocity: Math.max(1, Math.min(127, Math.round(n.velocite))) } },
        { tick: fin, ordre: 0, e: { type: "noteOff", channel: canal, noteNumber, velocity: 0 } },
      ];
    }).sort((a, b) => a.tick - b.tick || a.ordre - b.ordre);
    const piste: Evenement[] = [
      ...(nom ? [{ deltaTime: 0, type: "trackName", text: enOctets(nom) }] : []),
      ...(tambours ? [] : [{ deltaTime: 0, type: "programChange", channel: canal, programNumber: inst }]),
    ];
    let tick = 0;
    for (const l of lignes) { piste.push({ deltaTime: l.tick - tick, ...l.e }); tick = l.tick; }
    return [...piste, { deltaTime: 0, type: "endOfTrack" }];
  });
  const tracks = [tete, ...pistes];
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: RESOLUTION }, tracks } as never));
}

/** Un nom en UTF-8, un caractère par octet, seule écriture que la bibliothèque sache faire. */
const enOctets = (nom: string) => [...new TextEncoder().encode(nom)].map((o) => String.fromCharCode(o)).join("");
/** Et sa relecture ; un nom écrit autrement reste tel quel. */
function depuisOctets(nom: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from([...nom].map((c) => c.charCodeAt(0))));
  } catch {
    return nom;
  }
}

export interface MidiDInstruments {
  sequence: Sequence;
  /** La mesure qui dure le plus, « 4/4 » si le fichier n'en dit rien. */
  mesure: string;
  /** Combien de mesures différentes le fichier porte. */
  mesures: number;
}

/** De plusieurs valeurs posées dans le temps, celle qui dure le plus. */
function laPlusLongue<T>(poses: { tick: number; valeur: T }[], fin: number, defaut: T): T {
  if (poses.length === 0) return defaut;
  const ordre = [...poses].sort((a, b) => a.tick - b.tick), durees = new Map<T, number>();
  ordre.forEach((p, i) => {
    // Ce qui précède la première valeur lui revient : un tempo écrit au deuxième temps vaut dès le premier.
    const debut = i === 0 ? 0 : p.tick, jusqua = ordre[i + 1]?.tick ?? Math.max(fin, p.tick);
    durees.set(p.valeur, (durees.get(p.valeur) ?? 0) + jusqua - debut);
  });
  return [...durees].sort((a, b) => b[1] - a[1])[0][0];
}

/** Lit un fichier MIDI : une voix par piste, canal et programme, à tempo constant. */
export function sequenceDepuisMidiDInstruments(octets: Uint8Array): MidiDInstruments {
  const midi = parseMidi(octets), noire = midi.header.ticksPerBeat ?? 480;
  const tempos: { tick: number; valeur: number }[] = [], signatures: { tick: number; valeur: string }[] = [];
  const voix: (InfoVoix & { cle: string })[] = [], brutes: { debut: number; fin: number; note: number; velocite: number; voix: number; canal: number }[] = [];
  let derniere = 0;
  midi.tracks.forEach((piste, rang) => {
    let tick = 0, nom: string | undefined;
    const programmes = new Array<number>(16).fill(0), ouvertes = new Map<number, { tick: number; velocite: number; voix: number }[]>();
    for (const e of piste as unknown as Evenement[]) {
      tick += e.deltaTime ?? 0;
      const canal = Number(e.channel ?? 0), touche = Number(e.noteNumber ?? 0), cle = canal * 128 + touche;
      if (e.type === "setTempo") tempos.push({ tick, valeur: Number(e.microsecondsPerBeat) });
      else if (e.type === "timeSignature") signatures.push({ tick, valeur: `${Number(e.numerator)}/${Number(e.denominator)}` });
      else if (e.type === "trackName" && typeof e.text === "string" && e.text.trim()) nom = depuisOctets(e.text.trim());
      else if (e.type === "programChange") programmes[canal] = Number(e.programNumber);
      else if (e.type === "noteOn" && Number(e.velocity) > 0) {
        const batterie = canal === CANAL_PERCUSSION, qui = `${rang}:${canal}:${batterie ? "" : programmes[canal]}`;
        let v = voix.findIndex((x) => x.cle === qui);
        if (v < 0) v = voix.push({ cle: qui, numero: voix.length, ...(nom ? { nom } : {}), ...(batterie ? { batterie } : { programme: programmes[canal] }) }) - 1;
        ouvertes.set(cle, [...(ouvertes.get(cle) ?? []), { tick, velocite: Number(e.velocity), voix: v }]);
      } else if (e.type === "noteOff" || e.type === "noteOn") {
        const d = ouvertes.get(cle)?.shift();
        if (!d) continue;
        brutes.push({ debut: d.tick, fin: tick, note: touche, velocite: d.velocite, voix: d.voix, canal });
        derniere = Math.max(derniere, tick);
      }
    }
  });
  const uspn = laPlusLongue(tempos.filter((t) => t.valeur > 0), derniere, 500_000), mesure = laPlusLongue(signatures, derniere, "4/4");
  const secondes = uspn / 1e6 / noire;
  const notes = brutes.map(({ debut, fin, canal, ...n }): Note => ({
    ...n, debut: debut * secondes, fin: fin * secondes, ...(canal === CANAL_PERCUSSION ? { canal } : {}),
  })).sort((a, b) => a.debut - b.debut || (a.voix ?? 0) - (b.voix ?? 0));
  return {
    sequence: { notes, tempo: Math.round(6e9 / uspn) / 100, voix: voix.map(({ cle: _, ...v }) => v) },
    mesure, mesures: Math.max(1, new Set(signatures.map((s) => s.valeur)).size),
  };
}

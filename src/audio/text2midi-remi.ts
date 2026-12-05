// audio/text2midi-remi.ts — Les jetons REMI de text2midi, décodés en partition, puis écrits en MIDI.
//
// LE DÉCODAGE EST CELUI DE MIDITOK 3.0.3, RÈGLE PAR RÈGLE : `REMI._tokens_to_score`, dans la
// configuration que porte le tokeniseur publié avec text2midi (`vocab_remi.pkl`, commit 9bc9147) — un
// seul flux pour tous les instruments, des jetons `Program` devant chaque note, des tempos et des
// mesures, ni silences, ni pédales, ni courbures. Ces trois dernières familles n'ont aucun jeton dans
// le vocabulaire publié, et ne sont pas décodées ici. Le garde est `text2midi-remi.test.ts`, qui
// compare ce décodage à celui de miditok sur des suites réelles du modèle et des suites tirées au
// hasard dans le vocabulaire entier (`text2midi-remi.miditok.json`).
//
// LE MODÈLE N'ÉCRIT PAS TOUJOURS UNE SUITE BIEN FORMÉE, et miditok la décode quand même : une hauteur
// qui n'est pas suivie d'une vélocité puis d'une durée ne fait pas de note, une position peut reculer,
// une note peut précéder la première mesure. Ce module fait exactement de même, faute de quoi le MIDI
// d'Attic s'écarterait de celui que le code de référence aurait rendu pour les mêmes jetons.

import { writeMidi } from "midi-file";
import { CANAL_PERCUSSION } from "./batterie-midi";
import { comparerEvenementsMidi } from "./midi-ordre";
import { sansRecouvrementDeHauteur } from "./recouvrement-hauteur";

/** Les tics par noire de la partition décodée : `time_division` du tokeniseur publié. */
export const TICS_PAR_NOIRE_REMI = 24;

/** Les positions par temps (`max_num_pos_per_beat`), soit la plus fine des résolutions de `beat_res`. */
const POSITIONS_PAR_TEMPS = 12;

/** Le tempo du tokeniseur (`default_tempo`) : celui de ses 32 qui est le plus proche de 120. */
const TEMPO_PAR_DEFAUT = 121.29;

/** La tessiture que le décodage accepte (`pitch_range`, bornes comprises). */
const HAUTEUR_MIN = 21;
const HAUTEUR_MAX = 109;

export interface NoteRemi {
  /** En tics, à 24 par noire. */
  debut: number;
  duree: number;
  hauteur: number;
  velocite: number;
}

export interface PisteRemi {
  /** Le programme General MIDI, 0 pour la batterie. */
  programme: number;
  batterie: boolean;
  notes: NoteRemi[];
}

export interface PartitionRemi {
  /** Dans l'ordre où le décodage les rencontre, comme miditok les crée. */
  pistes: PisteRemi[];
  tempos: { tic: number; bpm: number }[];
  mesures: { tic: number; numerateur: number; denominateur: number }[];
}

/** Les tics d'un temps : la noire en x/4, la croche en x/8 (`_tpb_per_ts`). */
const ticsParTemps = (denominateur: number): number => (TICS_PAR_NOIRE_REMI * 4) / denominateur;

/** `compute_ticks_per_bar`. */
const ticsParMesure = (numerateur: number, denominateur: number): number =>
  Math.trunc(ticsParTemps(denominateur) * numerateur);

/** Une durée « temps.position.résolution » en tics : 1.2.4 dure un temps et deux quarts. */
export function dureeEnTics(valeur: string, ticsDuTemps: number): number {
  const [temps, position, resolution] = valeur.split(".").map(Number);
  return Math.floor(((temps * resolution + position) * ticsDuTemps) / resolution);
}

/**
 * Les mesures du tokeniseur publié, numérateurs par dénominateur, dans l'ordre de ses jetons
 * `TimeSig_*` : `TIME_SIGNATURE_RANGE` de miditok, que text2midi garde tel quel.
 */
export const MESURES_DU_TOKENISEUR: ReadonlyArray<readonly [number, readonly number[]]> = [[8, [3, 12, 6]], [4, [5, 6, 3, 2, 1, 4]]];

/** Les mêmes, écrites « num/den », dans l'ordre des jetons. */
export const mesuresDuTokeniseur = (): string[] =>
  MESURES_DU_TOKENISEUR.flatMap(([d, ns]) => ns.map((n) => `${n}/${d}`));

/** Le type et la valeur d'un jeton : « Program_-1 » rend « Program » et « -1 ». */
function lire(jeton: string): [string, string] {
  const i = jeton.indexOf("_");
  return i < 0 ? [jeton, ""] : [jeton.slice(0, i), jeton.slice(i + 1)];
}

/** La première mesure : celle d'un `TimeSig` placé avant toute note, sinon 4/4 (`TIME_SIGNATURE`). */
function premiereMesure(jetons: readonly string[]): [number, number] {
  for (const j of jetons) {
    const [type, valeur] = lire(j);
    if (type === "TimeSig") {
      const [n, d] = valeur.split("/").map(Number);
      return [n, d];
    }
    if (["Pitch", "PitchDrum", "Velocity", "Duration", "PitchBend", "Pedal"].includes(type)) break;
  }
  return [4, 4];
}

/** Des jetons REMI, par leur nom, en partition. */
export function decoderRemi(jetons: readonly string[]): PartitionRemi {
  const [n0, d0] = premiereMesure(jetons);
  const mesures = [{ tic: 0, numerateur: n0, denominateur: d0 }];
  const tempos: PartitionRemi["tempos"] = [];
  const pistes = new Map<number, PisteRemi>();

  let mesure = { numerateur: n0, denominateur: d0 };
  let ticsDeMesure = ticsParMesure(n0, d0);
  let ticsDuTemps = ticsParTemps(d0);
  let ticsDePosition = Math.floor(ticsDuTemps / POSITIONS_PAR_TEMPS);
  let tic = 0;
  let ticDeLaMesure = 0;
  let numeroDeMesure = -1;
  let programme = 0;

  for (let i = 0; i < jetons.length; i++) {
    const [type, valeur] = lire(jetons[i]);
    if (type === "Bar") {
      numeroDeMesure += 1;
      if (numeroDeMesure > 0) tic = ticDeLaMesure + ticsDeMesure;
      ticDeLaMesure = tic;
    } else if (type === "Position") {
      // UNE POSITION AVANT TOUTE MESURE OUVRE LA PREMIÈRE, sans la compter deux fois au `Bar` suivant.
      if (numeroDeMesure === -1) numeroDeMesure = 0;
      tic = ticDeLaMesure + Number(valeur) * ticsDePosition;
    } else if (type === "Pitch" || type === "PitchDrum") {
      const hauteur = Number(valeur);
      if (hauteur < HAUTEUR_MIN || hauteur > HAUTEUR_MAX) continue;
      // UNE NOTE EST UNE HAUTEUR SUIVIE D'UNE VÉLOCITÉ PUIS D'UNE DURÉE, et rien d'autre : miditok lit
      // les deux jetons suivants sans les consommer, et n'écrit rien s'ils ne sont pas de ces types.
      if (i + 2 >= jetons.length) continue;
      const [typeV, velocite] = lire(jetons[i + 1]);
      const [typeD, duree] = lire(jetons[i + 2]);
      if (typeV !== "Velocity" || typeD !== "Duration") continue;
      let piste = pistes.get(programme);
      if (!piste) {
        piste = { programme: programme === -1 ? 0 : programme, batterie: programme === -1, notes: [] };
        pistes.set(programme, piste);
      }
      piste.notes.push({ debut: tic, duree: dureeEnTics(duree, ticsDuTemps), hauteur, velocite: Number(velocite) });
    } else if (type === "Program") {
      programme = Number(valeur);
    } else if (type === "Tempo") {
      tempos.push({ tic, bpm: Number(valeur) });
    } else if (type === "TimeSig") {
      const [n, d] = valeur.split("/").map(Number);
      if (n !== mesure.numerateur || d !== mesure.denominateur) {
        mesure = { numerateur: n, denominateur: d };
        mesures.push({ tic, numerateur: n, denominateur: d });
        ticsDeMesure = ticsParMesure(n, d);
        ticsDuTemps = ticsParTemps(d);
        ticsDePosition = Math.floor(ticsDuTemps / POSITIONS_PAR_TEMPS);
      }
    }
    // Les jetons spéciaux (PAD, BOS, EOS, MASK) et les durées ou vélocités isolées ne font rien.
  }
  // UNE PARTITION COMMENCE PAR UN TEMPO : `decode` place celui du tokeniseur à l'instant 0 quand les
  // jetons n'en donnent aucun là, devant ceux qu'ils donnent plus loin.
  if (tempos.length === 0 || tempos[0].tic !== 0) tempos.unshift({ tic: 0, bpm: TEMPO_PAR_DEFAUT });
  return { pistes: [...pistes.values()], tempos, mesures };
}

/** Les microsecondes par noire d'un tempo, arrondies comme symusic les écrit. */
export const microsecondesParNoire = (bpm: number): number => Math.round(60_000_000 / bpm);

/** Les tics par noire du fichier écrit : ceux de tout MIDI d'Attic (`notesVersFichierMidi`). */
const TICS_PAR_NOIRE_FICHIER = 480;
const FACTEUR = TICS_PAR_NOIRE_FICHIER / TICS_PAR_NOIRE_REMI;

/** Les canaux des instruments mélodiques, dans l'ordre : tous sauf celui de la batterie. */
const CANAUX_MELODIQUES = Array.from({ length: 16 }, (_, c) => c).filter((c) => c !== CANAL_PERCUSSION);

/**
 * Une partition décodée, en fichier MIDI de format 1.
 *
 * UNE PISTE PAR INSTRUMENT, SUR SON CANAL, AVEC SON PROGRAMME, et une première piste pour les tempos et
 * les mesures. La batterie va au canal dix ; les instruments mélodiques prennent les quinze autres dans
 * l'ordre où le modèle les fait entendre. Au-delà de quinze, ils les reprennent en boucle : deux
 * instruments partagent alors un canal, et le second programme l'emporte. Le décodage contraint du
 * nœud n'en laisse passer que quelques-uns.
 *
 * LE TEMPO S'ÉCRIT EN MICROSECONDES PAR NOIRE ARRONDIES, comme symusic : 121,29 BPM donne 494 682.
 */
export function partitionVersMidi(partition: PartitionRemi): Uint8Array {
  type Ligne = { tick: number; type: string; [cle: string]: unknown };
  const conducteur: Ligne[] = [
    ...partition.tempos.map((t) => ({ tick: t.tic * FACTEUR, type: "setTempo", microsecondsPerBeat: microsecondesParNoire(t.bpm) })),
    ...partition.mesures.map((m) => ({
      tick: m.tic * FACTEUR, type: "timeSignature", numerator: m.numerateur, denominator: m.denominateur,
      metronome: 24, thirtyseconds: 8,
    })),
  ];
  const pistes: Ligne[][] = [conducteur];
  let melodiques = 0;
  for (const piste of partition.pistes) {
    const canal = piste.batterie ? CANAL_PERCUSSION : CANAUX_MELODIQUES[melodiques++ % CANAUX_MELODIQUES.length];
    const lignes: Ligne[] = [{ tick: 0, type: "programChange", channel: canal, programNumber: piste.programme }];
    // DEUX NOTES DE MÊME HAUTEUR QUI SE RECOUVRENT sont résolues comme partout dans Attic : un canal
    // n'a qu'une voix par hauteur, et le fichier doit sonner comme le rendu. Voir `recouvrement-hauteur.ts`.
    const notes = sansRecouvrementDeHauteur(piste.notes.map((n) => ({ ...n, note: n.hauteur, fin: n.debut + n.duree })));
    for (const n of notes) {
      const debut = n.debut * FACTEUR;
      lignes.push({ tick: debut, type: "noteOn", channel: canal, noteNumber: n.hauteur, velocity: Math.max(1, n.velocite) });
      lignes.push({ tick: Math.max(debut + 1, n.fin * FACTEUR), type: "noteOff", channel: canal, noteNumber: n.hauteur, velocity: 0 });
    }
    pistes.push(lignes);
  }
  const tracks = pistes.map((lignes) => {
    lignes.sort(comparerEvenementsMidi);
    let precedent = 0;
    const evenements = lignes.map(({ tick, ...reste }) => {
      const e = { deltaTime: tick - precedent, ...reste };
      precedent = tick;
      return e;
    });
    return [...evenements, { deltaTime: 0, type: "endOfTrack" }];
  });
  return new Uint8Array(writeMidi({
    header: { format: 1, numTracks: tracks.length, ticksPerBeat: TICS_PAR_NOIRE_FICHIER },
    tracks,
  } as never));
}

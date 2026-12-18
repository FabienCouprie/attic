// audio/skytnt/tokeniseur.ts — MIDITokenizerV2 de SkyTNT, porté du Python de référence.
//
// Le port suit `midi_tokenizer.py`, classe MIDITokenizerV2, avec l'option `optimise_midi` de
// tv2o-medium. Les deux fonctions publiques sont `tokeniserScore` (un score MIDI vers les suites de
// jetons, BOS et EOS compris) et `detokeniserJetons` (l'inverse, tics de 480 par noire). La parité
// est mesurée contre le code de l'auteur par les fixtures de `tokeniseur.test.ts`.
import {
  BOS_ID, EOS_ID, EVENEMENTS, IDS_PARAMETRE, ID_EVENEMENT, ID_EVENEMENT_PAR_ID, MAX_TOKEN_SEQ,
  ORDRE_EVENEMENTS, PAD_ID, TAILLES_PARAMETRES, TAILLE_VOCABULAIRE,
  type EvenementScore, type NomEvenement, type NomParametre, type Score,
} from "./constantes";

/** Le nom de chaque événement et ses paramètres, dans l'ordre du code de référence. */
export function parametresDe(nom: NomEvenement): readonly NomParametre[] {
  return EVENEMENTS[nom];
}

export function nombreJetons(): number {
  return TAILLE_VOCABULAIRE;
}

/** Python `round` : au plus proche, le pair l'emporte sur le demi. */
const roundPair = (x: number): number => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};

const cle = (valeurs: (string | number)[]): string => valeurs.join("|");

function retirerParReference(liste: EvenementScore[], cible: EvenementScore): void {
  const i = liste.indexOf(cible);
  if (i >= 0) liste.splice(i, 1);
}

export function tempo2bpm(tempo: number): number {
  return 60 / (tempo / 1e6);
}

export function bpm2tempo(bpm: number): number {
  const b = bpm === 0 ? 1 : bpm;
  return Math.trunc((60 / b) * 1e6);
}

export function key2sf(k: number, mi: number): number {
  let sf = (k * 7) % 12;
  if (sf > 6 || (mi === 1 && sf >= 5)) sf -= 12;
  return sf;
}

/** Détection d'armure du code de référence ; rend la tonique (0 à 11) ou `null`. */
export function detecterArmure(histogramme: number[], seuil = 0.7): number | null {
  if (histogramme.length !== 12) return null;
  const total = histogramme.reduce((s, x) => s + x, 0);
  if (total === 0) return null;
  const tries = [...histogramme].sort((a, b) => b - a).slice(0, 7).reduce((s, x) => s + x, 0);
  if (tries / total < seuil) return null;
  const indices = histogramme.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v).slice(0, 7).map((x) => x.i);
  indices.sort((a, b) => a - b);
  const demiTons: number[] = [];
  for (let i = 0; i < indices.length; i++) {
    const precedent = indices[(i - 1 + indices.length) % indices.length];
    const dis = indices[i] - precedent;
    if (dis === 1 || dis === -11) demiTons.push(indices[i]);
  }
  if (demiTons.length !== 2) return null;
  const ecart = demiTons[1] - demiTons[0];
  if (ecart === 5) return demiTons[0];
  if (ecart === 7) return demiTons[1];
  return null;
}

/** Un événement de score vers sa suite de jetons, complétée par PAD jusqu'à `MAX_TOKEN_SEQ`. */
export function evenementVersJetons(event: EvenementScore): number[] {
  const nom = String(event[0]) as NomEvenement;
  if (!(nom in EVENEMENTS)) return [];
  const params = parametresDe(nom);
  for (let i = 0; i < params.length; i++) {
    const p = params[i];
    const v = Number(event[1 + i]);
    if (!Number.isInteger(v) || v < 0 || v >= TAILLES_PARAMETRES[p]) return [];
  }
  const jetons = [ID_EVENEMENT[nom], ...params.map((p, i) => IDS_PARAMETRE[p][Number(event[1 + i])])];
  while (jetons.length < MAX_TOKEN_SEQ) jetons.push(PAD_ID);
  return jetons;
}

/** Une suite de jetons vers l'événement qu'elle désigne, ou `null` si elle ne le porte pas. */
export function jetonsVersEvenement(jetons: number[]): EvenementScore | null {
  const nom = ID_EVENEMENT_PAR_ID[jetons[0]];
  if (!nom) return null;
  const params = parametresDe(nom);
  if (jetons.length <= params.length) return null;
  const valeurs = params.map((p, i) => jetons[1 + i] - IDS_PARAMETRE[p][0]);
  for (let i = 0; i < params.length; i++) {
    if (!(valeurs[i] >= 0 && valeurs[i] < TAILLES_PARAMETRES[params[i]])) return null;
  }
  return [nom, ...valeurs] as EvenementScore;
}

export interface OptionsTokenisation {
  addBosEos?: boolean;
  ccEps?: number;
  tempoEps?: number;
  remapTrackChannel?: boolean;
  addDefaultInstr?: boolean;
  removeEmptyChannels?: boolean;
  optimiseMidi?: boolean;
}

const comparerEvenements = (a: EvenementScore, b: EvenementScore): number => {
  const ka = [a[1], a[2], a[3] ?? 0, ORDRE_EVENEMENTS[String(a[0]) as NomEvenement] ?? 0];
  const kb = [b[1], b[2], b[3] ?? 0, ORDRE_EVENEMENTS[String(b[0]) as NomEvenement] ?? 0];
  for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  return 0;
};

/** Le score MIDI vers les suites de jetons, comme `MIDITokenizerV2.tokenize`. */
export function tokeniserScore(score: Score, options: OptionsTokenisation = {}): number[][] {
  const optimise = options.optimiseMidi ?? true;
  const addBosEos = options.addBosEos ?? true;
  const ccEps = options.ccEps ?? 4;
  const tempoEps = options.tempoEps ?? 4;
  const remapTrackChannel = options.remapTrackChannel ?? optimise;
  const addDefaultInstr = options.addDefaultInstr ?? optimise;
  const removeEmptyChannels = options.removeEmptyChannels ?? optimise;

  const ticksPerBeat = Number(score[0]) || 480;
  const eventList = new Map<string, EvenementScore>();
  const trackIdxMap: Map<number, number>[] = Array.from({ length: 16 }, () => new Map());
  let trackIdxDict: Record<number, number> = {};
  let channels: number[] = [];
  let patchChannels: number[] = [];
  const emptyChannels = new Array<boolean>(16).fill(true);
  const channelNoteTracks: number[][] = Array.from({ length: 16 }, () => []);
  const noteKeyHist = new Array<number>(12).fill(0);
  let keySigs: EvenementScore[] = [];
  let trackToChannels = new Map<number, number[]>();
  const pistes = score.slice(1, 129) as EvenementScore[][];

  for (let trackIdx = 0; trackIdx < pistes.length; trackIdx++) {
    const piste = pistes[trackIdx];
    const lastNotes = new Map<string, [string, EvenementScore]>();
    const patchDict = new Map<number, number | null>();
    const controlDict = new Map<string, number>();
    let lastBpm = 0;
    const trackChannels: number[] = [];
    trackToChannels.set(trackIdx, trackChannels);
    for (const event of piste) {
      const name = String(event[0]) as NomEvenement;
      if (!(name in EVENEMENTS)) continue;
      let c = -1;
      const t = roundPair((16 * Number(event[1])) / ticksPerBeat);
      const newEvent: EvenementScore = [name, Math.floor(t / 16), t % 16, trackIdx];
      if (name === "note") {
        const duree = Number(event[2]);
        c = Number(event[3]);
        const p = Number(event[4]);
        const v = Number(event[5]);
        if (!(0 <= c && c <= 15)) continue;
        const d = Math.max(1, roundPair((16 * duree) / ticksPerBeat));
        newEvent.push(c, p, v, d);
        emptyChannels[c] = false;
        if (!(c in trackIdxDict)) trackIdxDict[c] = trackIdx;
        const noteTracks = channelNoteTracks[c];
        if (!noteTracks.includes(trackIdx)) noteTracks.push(trackIdx);
        if (c !== 9) noteKeyHist[((p % 12) + 12) % 12]++;
        if (!trackChannels.includes(c)) trackChannels.push(c);
      } else if (name === "patch_change") {
        c = Number(event[2]);
        const p = Number(event[3]);
        if (!(0 <= c && c <= 15)) continue;
        newEvent.push(c, p);
        const lastP = patchDict.has(c) ? patchDict.get(c) : null;
        if (lastP === p) continue;
        patchDict.set(c, p);
        if (!patchChannels.includes(c)) patchChannels.push(c);
      } else if (name === "control_change") {
        c = Number(event[2]);
        const cc = Number(event[3]);
        const v = Number(event[4]);
        if (!(0 <= c && c <= 15)) continue;
        newEvent.push(c, cc, v);
        const k = `${c}:${cc}`;
        const lastV = controlDict.has(k) ? controlDict.get(k)! : 0;
        if (Math.abs(lastV - v) < ccEps) continue;
        controlDict.set(k, v);
      } else if (name === "set_tempo") {
        const tempo = Number(event[2]);
        if (tempo === 0) continue;
        const bpm = Math.min(Math.trunc(tempo2bpm(tempo)), 383);
        newEvent.push(bpm);
        if (Math.abs(lastBpm - bpm) < tempoEps) continue;
        lastBpm = bpm;
      } else if (name === "time_signature") {
        let nn = Number(event[2]);
        let dd = Number(event[3]);
        if (!(1 <= nn && nn <= 16 && 1 <= dd && dd <= 4)) continue;
        nn -= 1;
        dd -= 1;
        newEvent.push(nn, dd);
      } else if (name === "key_signature") {
        let sf = Number(event[2]);
        const mi = Number(event[3]);
        if (!(-7 <= sf && sf <= 7 && 0 <= mi && mi <= 1)) continue;
        sf += 7;
        newEvent.push(sf, mi);
        keySigs.push(newEvent);
      }

      const k = name === "note" || name === "time_signature" || name === "key_signature"
        ? cle(newEvent.slice(0, -2))
        : cle(newEvent.slice(0, -1));

      if (c !== -1) {
        if (!channels.includes(c)) channels.push(c);
        const trMap = trackIdxMap[c];
        if (!trMap.has(trackIdx)) trMap.set(trackIdx, 0);
      }
      if (name === "note") {
        const cp = `${newEvent[4]}:${newEvent[5]}`;
        const precedent = lastNotes.get(cp);
        if (precedent) {
          const [lastNoteKey, lastNote] = precedent;
          const lastT = Number(lastNote[1]) * 16 + Number(lastNote[2]);
          lastNote[lastNote.length - 1] = Math.max(0, Math.min(Number(lastNote[lastNote.length - 1]), t - lastT));
          if (lastNote[lastNote.length - 1] === 0) eventList.delete(lastNoteKey);
        }
        lastNotes.set(cp, [k, newEvent]);
      }
      eventList.set(k, newEvent);
    }
  }

  let events = [...eventList.values()];
  const emptyList = channels.filter((c) => emptyChannels[c]);

  if (remapTrackChannel) {
    patchChannels = [];
    let channelsCount = 0;
    const channelsMap = new Map<number, number>();
    if (channels.includes(9)) channelsMap.set(9, 9);
    if (removeEmptyChannels) {
      const vides = new Set(emptyList);
      channels = [...channels].sort((a, b) => (vides.has(a) ? 1 : 0) - (vides.has(b) ? 1 : 0));
    }
    for (const c of channels) {
      if (c === 9) continue;
      channelsMap.set(c, channelsCount);
      channelsCount++;
      if (channelsCount === 9) channelsCount = 10;
    }
    channels = [...channelsMap.values()];
    let trackCount = 0;
    const order = [...channelsMap.entries()].sort((a, b) => a[1] - b[1]).map(([c]) => c);
    for (const c of order) {
      if (removeEmptyChannels && emptyList.includes(c)) continue;
      const trMap = trackIdxMap[c];
      for (const trackIdx of [...trMap.keys()]) {
        const noteTracks = channelNoteTracks[c];
        if (noteTracks.length !== 0 && !noteTracks.includes(trackIdx)) continue;
        trackCount++;
        trMap.set(trackIdx, trackCount);
      }
    }
    for (const c of order) {
      if (!(removeEmptyChannels && emptyList.includes(c))) continue;
      const trMap = trackIdxMap[c];
      for (const trackIdx of [...trMap.keys()]) {
        const noteTracks = channelNoteTracks[c];
        if (!(noteTracks.length !== 0 && !noteTracks.includes(trackIdx))) continue;
        trackCount++;
        trMap.set(trackIdx, trackCount);
      }
    }
    const emptyMapped = emptyList.map((c) => channelsMap.get(c)!);
    trackIdxDict = {};
    keySigs = [];
    const keySigsToAdd: EvenementScore[] = [];
    const keySigsToRemove: EvenementScore[] = [];
    for (const event of events) {
      const name = String(event[0]);
      const trackIdx = Number(event[3]);
      if (name === "note") {
        const c = Number(event[4]);
        event[4] = channelsMap.get(c)!;
        event[3] = trackIdxMap[c].get(trackIdx)!;
        if (!(Number(event[4]) in trackIdxDict)) trackIdxDict[Number(event[4])] = Number(event[3]);
      } else if (name === "set_tempo" || name === "time_signature") {
        event[3] = 0;
      } else if (name === "key_signature") {
        const jalons: [number, number][] = [];
        for (let c = 0; c < 16; c++) {
          const trMap = trackIdxMap[c];
          if (!trMap.has(trackIdx)) continue;
          const newTrackIdx = trMap.get(trackIdx)!;
          if (newTrackIdx === 0) continue;
          const cc = channelsMap.get(c)!;
          if (!jalons.some(([a, b]) => a === cc && b === newTrackIdx)) jalons.push([cc, newTrackIdx]);
        }
        if (jalons.length === 0) {
          if (Number(event[3]) === 0) {
            keySigs.push(event);
            continue;
          }
          event[3] = -1;
          keySigsToRemove.push(event);
          continue;
        }
        const [c0, nt0] = jalons[0];
        event[3] = nt0;
        keySigs.push(event);
        if (c0 === 9) event[4] = 7;
        for (const [c, nt] of jalons.slice(1)) {
          const copie = [...event] as EvenementScore;
          copie[3] = nt;
          if (c === 9) copie[4] = 7;
          keySigs.push(copie);
          keySigsToAdd.push(copie);
        }
      } else if (name === "control_change" || name === "patch_change") {
        const c = Number(event[4]);
        event[4] = channelsMap.get(c)!;
        const trMap = trackIdxMap[c];
        const noteTracks = channelNoteTracks[c];
        let trIdx = trackIdx;
        if (noteTracks.length !== 0 && !noteTracks.includes(trIdx)) trIdx = noteTracks[0];
        event[3] = trMap.get(trIdx)!;
        if (name === "patch_change" && !patchChannels.includes(Number(event[4]))) patchChannels.push(Number(event[4]));
      }
    }
    for (const keySig of keySigsToRemove) retirerParReference(events, keySig);
    events.push(...keySigsToAdd);
    trackToChannels = new Map();
    for (let c = 0; c < 16; c++) {
      if (!channelsMap.has(c)) continue;
      const trMap = trackIdxMap[c];
      const cc = channelsMap.get(c)!;
      for (const trackIdx of trMap.values()) {
        const cs = trackToChannels.get(trackIdx) ?? [];
        if (!cs.includes(cc)) cs.push(cc);
        trackToChannels.set(trackIdx, cs);
      }
    }
    // `emptyChannels` redevient la liste des canaux vides remappés, pour le filtre plus bas.
    emptyList.splice(0, emptyList.length, ...emptyMapped);
  }

  if (addDefaultInstr) {
    for (const c of channels) {
      if (!patchChannels.includes(c) && c in trackIdxDict) {
        events.push(["patch_change", 0, 0, trackIdxDict[c], c, 0]);
      }
    }
  }

  if (keySigs.every((k) => k[4] === 7)) {
    const tonique = detecterArmure(noteKeyHist);
    if (tonique !== null) {
      const sf = key2sf(tonique, 0);
      if (keySigs.length === 0) {
        for (const [tr, cs] of trackToChannels) {
          if (remapTrackChannel && tr === 0) continue;
          events.push(["key_signature", 0, 0, tr, (cs.length === 1 && cs[0] === 9 ? 0 : sf) + 7, 0]);
        }
      } else {
        for (const keySig of keySigs) {
          const tr = Number(keySig[3]);
          if (trackToChannels.has(tr)) {
            const cs = trackToChannels.get(tr)!;
            if (cs.length === 1 && cs[0] === 9) continue;
          }
          keySig[4] = sf + 7;
          keySig[5] = 0;
        }
      }
    } else {
      for (const keySig of keySigs) retirerParReference(events, keySig);
    }
  }

  events = [...events].sort(comparerEvenements);

  const setupEvents = new Map<string, EvenementScore>();
  let notesInSetup = false;
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    const newEvent = [...event] as EvenementScore;
    if (event[0] !== "note" && event[0] !== "time_signature") {
      newEvent[1] = 0;
      newEvent[2] = 0;
    }
    let hasNext = false;
    let hasPre = false;
    if (i < events.length - 1) {
      const next = events[i + 1];
      hasNext = Number(event[1]) + Number(event[2]) === Number(next[1]) + Number(next[2]);
    }
    if (notesInSetup && i > 0) {
      const pre = events[i - 1];
      hasPre = Number(event[1]) + Number(event[2]) === Number(pre[1]) + Number(pre[2]);
    }
    if ((event[0] === "note" && !hasNext) || (notesInSetup && !hasPre)) {
      const tete = [...setupEvents.values()].sort(comparerEvenements);
      events = [...tete, ...events.slice(i)];
      break;
    }
    if (event[0] === "note") notesInSetup = true;
    const k = event[0] === "note" || event[0] === "time_signature" || event[0] === "key_signature"
      ? cle([event[0], ...event.slice(3, -2)])
      : cle([event[0], ...event.slice(3, -1)]);
    setupEvents.set(k, newEvent);
  }

  let lastT1 = 0;
  const sequence: number[][] = [];
  for (const event of events) {
    if (removeEmptyChannels && (event[0] === "control_change" || event[0] === "patch_change")
      && emptyList.includes(Number(event[4]))) continue;
    const curT1 = Number(event[1]);
    event[1] = Number(event[1]) - lastT1;
    const jetons = evenementVersJetons(event);
    if (jetons.length === 0) continue;
    sequence.push(jetons);
    lastT1 = curT1;
  }
  if (addBosEos) {
    const bos = [BOS_ID, ...new Array(MAX_TOKEN_SEQ - 1).fill(PAD_ID)];
    const eos = [EOS_ID, ...new Array(MAX_TOKEN_SEQ - 1).fill(PAD_ID)];
    return [bos, ...sequence, eos];
  }
  return sequence;
}

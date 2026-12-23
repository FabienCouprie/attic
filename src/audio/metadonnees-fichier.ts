// audio/metadonnees-fichier.ts — Lire les métadonnées d'un fichier WAV ou MP3 sans le décoder.
//
// POURQUOI LIRE LES OCTETS ET NON UN AUDIOBUFFER. `decodeAudioData` rend des échantillons et perd
// tout ce que le fichier disait de lui-même : titre, artiste, date, origine d'un enregistrement de
// terrain, qualité du flux. Ce module lit donc les en-têtes, les blocs et les étiquettes directement,
// par tranches bornées : un fichier de plusieurs gigaoctets n'est jamais chargé entier pour en lire
// quelques champs.
//
// Ce qu'il lit, sans dépendance externe : les blocs RIFF d'un WAV (fmt, data, LIST/INFO, bext, iXML,
// id3), les étiquettes ID3v2 et ID3v1 d'un MP3, et l'en-tête MPEG de la première trame audio (ou
// l'en-tête Xing/Info pour une durée exacte en VBR). Il ne lit jamais au-delà de la taille du fichier
// et refuse une taille de bloc incohérente plutôt que de boucler ou de lire hors bornes.

import { lireBloc } from "./bext";
import { lireId3v1, lireId3v2, nettoyerTexte, type EtiquetteLue } from "./metadonnees-id3";

export type CodeErreurMetadonnees = "format" | "tronque" | "wav" | "mp3";

export class ErreurMetadonnees extends Error {
  readonly code: CodeErreurMetadonnees;
  constructor(code: CodeErreurMetadonnees, detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "ErreurMetadonnees";
    this.code = code;
  }
}

export interface Renseignement {
  cle: string;
  valeur: string;
}

export interface MetadonneesAudio {
  format: "WAV" | "MP3";
  technique: Renseignement[];
  etiquettes: Renseignement[];
}

interface Source {
  taille: number;
  lire(debut: number, fin: number): Promise<Uint8Array>;
}

function commeSource(entree: Blob | Uint8Array | ArrayBuffer): Source {
  if (entree instanceof Uint8Array || entree instanceof ArrayBuffer) {
    const octets = entree instanceof Uint8Array ? entree : new Uint8Array(entree);
    return {
      taille: octets.byteLength,
      lire: async (debut, fin) => octets.subarray(Math.max(0, debut), Math.min(octets.byteLength, fin)),
    };
  }
  return {
    taille: entree.size,
    lire: async (debut, fin) =>
      new Uint8Array(await entree.slice(Math.max(0, debut), Math.min(entree.size, fin)).arrayBuffer()),
  };
}

const ascii = (o: Uint8Array, p: number, n: number): string => {
  let s = "";
  for (let i = p; i < p + n && i < o.length; i++) s += String.fromCharCode(o[i]);
  return s;
};
const vue = (o: Uint8Array): DataView => new DataView(o.buffer, o.byteOffset, o.byteLength);
const synchsafe = (o: Uint8Array, p: number): number =>
  ((o[p] & 0x7f) << 21) | ((o[p + 1] & 0x7f) << 14) | ((o[p + 2] & 0x7f) << 7) | (o[p + 3] & 0x7f);

function decoderOctets(o: Uint8Array): string {
  if (!o.length) return "";
  try {
    return nettoyerTexte(new TextDecoder("utf-8", { fatal: true }).decode(o));
  } catch {
    let s = "";
    for (let i = 0; i < o.length; i++) s += String.fromCharCode(o[i]);
    return nettoyerTexte(s);
  }
}

function poser(liste: Renseignement[], cle: string, valeur: string, remplacer = false): void {
  const v = nettoyerTexte(valeur);
  if (!v) return;
  const i = liste.findIndex((x) => x.cle === cle);
  if (i < 0) liste.push({ cle, valeur: v });
  else if (remplacer) liste[i] = { cle, valeur: v };
}

const MAX_TEXTE = 4 * 1024 * 1024;
const MAX_ID3 = 16 * 1024 * 1024;

const INFO: Record<string, string> = {
  INAM: "titre", IART: "artiste", IPRD: "album", ICRD: "annee", IGNR: "genre",
  ICMT: "commentaire", ISFT: "logiciel", ICOP: "copyright", ITRK: "piste", IPRT: "piste",
  IMUS: "compositeur", IENG: "ingenieur", ISBJ: "sujet", IKEY: "motsCles",
};

function lireInfo(payload: Uint8Array, etiquettes: Renseignement[]): void {
  if (payload.length < 4 || ascii(payload, 0, 4) !== "INFO") return;
  const dv = vue(payload);
  for (let p = 4; p + 8 <= payload.length; ) {
    const id = ascii(payload, p, 4);
    const taille = dv.getUint32(p + 4, true);
    if (taille <= 0 || p + 8 + taille > payload.length) break;
    if (id !== "IGRF") {
      const valeur = decoderOctets(payload.subarray(p + 8, p + 8 + taille));
      poser(etiquettes, INFO[id] ?? `info.${id}`, valeur);
    }
    p += 8 + taille + (taille % 2);
  }
}

function ajouterBext(bloc: Uint8Array, etiquettes: Renseignement[]): void {
  const b = lireBloc(bloc);
  if (!b) return;
  poser(etiquettes, "description", b.description);
  poser(etiquettes, "origine", b.origine);
  poser(etiquettes, "referenceOrigine", b.referenceOrigine);
  if (/^\d{4}-\d{2}-\d{2}$/.test(b.dateOrigine) && b.dateOrigine !== "0000-00-00") poser(etiquettes, "dateOrigine", b.dateOrigine);
  if (/^\d{2}:\d{2}:\d{2}$/.test(b.heureOrigine) && b.heureOrigine !== "00:00:00") poser(etiquettes, "heureOrigine", b.heureOrigine);
  if (b.umid) poser(etiquettes, "umid", b.umid);
  poser(etiquettes, "historique", b.historique);
  if (b.sonie) poser(etiquettes, "sonie", `${b.sonie.sonie} LUFS, ${b.sonie.plage} LU, ${b.sonie.cretteVraie} dBTP`);
}

function decoderXml(texte: string): string {
  return texte
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

/** Le texte d'un fragment XML, balises écartées par lecture caractère par caractère. */
function texteHorsBalises(xml: string): string {
  let texte = "";
  let dansBalise = false;
  for (let i = 0; i < xml.length; i++) {
    const c = xml[i];
    if (c === "<") { dansBalise = true; continue; }
    if (c === ">") { dansBalise = false; continue; }
    if (!dansBalise) texte += c;
  }
  return texte;
}

function baliseXml(xml: string, nom: string): string {
  const m = new RegExp(`<${nom}(?:\\s[^>]*)?>([\\s\\S]*?)</${nom}>`).exec(xml);
  return m ? nettoyerTexte(decoderXml(texteHorsBalises(m[1]))) : "";
}

function lireIxml(xml: string, etiquettes: Renseignement[]): void {
  if (!xml.trim()) return;
  const champs: [string, string][] = [
    ["NOTE", "note"], ["FILE_UID", "uid"], ["ORIGINAL_FILENAME", "fichierOrigine"],
    ["PARENT_FILENAME", "fichierParent"], ["PROJECT", "projet"], ["SCENE", "scene"],
    ["TAKE", "prise"], ["TAPE", "bande"],
  ];
  for (const [tag, cle] of champs) {
    const v = baliseXml(xml, tag);
    if (v) poser(etiquettes, cle, v);
  }
  const pistes: string[] = [];
  for (const m of xml.matchAll(/<TRACK(?:\s[^>]*)?>([\s\S]*?)<\/TRACK>/g)) {
    const nom = baliseXml(m[1], "NAME");
    if (nom) pistes.push(nom);
  }
  if (pistes.length) poser(etiquettes, "pistes", pistes.join(", "));
}

function appliquerEtiquette(tag: EtiquetteLue, etiquettes: Renseignement[], remplacer: boolean): void {
  for (const [cle, valeur] of Object.entries(tag.champs)) poser(etiquettes, cle, valeur, remplacer);
  for (const [description, valeur] of Object.entries(tag.txxx)) {
    if (description.toLowerCase() === "ixml") lireIxml(valeur, etiquettes);
    else poser(etiquettes, `txxx:${description}`, valeur, remplacer);
  }
  if (tag.pochette) poser(etiquettes, "pochette", tag.pochette, remplacer);
}

function nomEncodageWav(code: number): string {
  if (code === 1) return "PCM";
  if (code === 3) return "IEEE float";
  if (code === 6) return "A-law";
  if (code === 7) return "mu-law";
  if (code === 0x55) return "MP3";
  return `format 0x${code.toString(16)}`;
}

async function lireWav(src: Source, entete: Uint8Array): Promise<MetadonneesAudio> {
  if (ascii(entete, 0, 4) !== "RIFF" && ascii(entete, 0, 4) !== "RF64") throw new ErreurMetadonnees("wav", "entete");
  if (ascii(entete, 8, 4) !== "WAVE") throw new ErreurMetadonnees("wav", "wave");
  const technique: Renseignement[] = [];
  const etiquettes: Renseignement[] = [];
  let fmt: { code: number; canaux: number; freq: number; byteRate: number; blockAlign: number; bits: number } | null = null;
  let dataSize: number | null = null;
  let dataSize64: number | null = null;
  let etiquetteId3: string | undefined;
  for (let pos = 12, n = 0; pos + 8 <= src.taille && n < 10000; n++) {
    const h = await src.lire(pos, pos + 8);
    if (h.length < 8) break;
    const id = ascii(h, 0, 4);
    let taille = vue(h).getUint32(4, true);
    const reste = src.taille - (pos + 8);
    if (id === "ds64" && taille >= 24) {
      const d = await src.lire(pos + 8, pos + 8 + Math.min(taille, 28));
      if (d.length >= 24) {
        const dv = vue(d);
        dataSize64 = dv.getUint32(8, true) + dv.getUint32(12, true) * 2 ** 32;
      }
    }
    if (id === "data" && taille === 0xffffffff && dataSize64 !== null) taille = dataSize64;
    if (id === "fmt " && taille >= 12) {
      const d = await src.lire(pos + 8, pos + 8 + Math.min(taille, 40));
      if (d.length >= 16) {
        const dv = vue(d);
        let code = dv.getUint16(0, true);
        if (code === 0xfffe && d.length >= 40) code = dv.getUint16(24, true);
        fmt = {
          code, canaux: dv.getUint16(2, true), freq: dv.getUint32(4, true),
          byteRate: dv.getUint32(8, true), blockAlign: dv.getUint16(12, true), bits: dv.getUint16(14, true),
        };
      }
    } else if (id === "data") {
      dataSize = Math.min(taille, Math.max(0, reste));
    } else if (id === "LIST" && taille >= 4) {
      const d = await src.lire(pos + 8, pos + 8 + Math.min(taille, MAX_TEXTE));
      lireInfo(d, etiquettes);
    } else if (id === "bext") {
      const d = await src.lire(pos + 8, pos + 8 + Math.min(taille, 65536));
      ajouterBext(d, etiquettes);
    } else if (id === "iXML") {
      const d = await src.lire(pos + 8, pos + 8 + Math.min(taille, MAX_TEXTE));
      lireIxml(decoderOctets(d), etiquettes);
    } else if (id === "id3 " || id === "ID3 ") {
      const d = await src.lire(pos + 8, pos + 8 + Math.min(taille, MAX_ID3));
      const tag = lireId3v2(d);
      if (tag) {
        etiquetteId3 = tag.version;
        appliquerEtiquette(tag, etiquettes, true);
      }
    }
    const pas = 8 + taille + (taille % 2);
    if (!Number.isFinite(pas) || pas <= 8 || taille > reste) break;
    pos += pas;
  }
  if (!fmt) throw new ErreurMetadonnees("wav", "fmt");
  poser(technique, "format", "WAV");
  poser(technique, "encodage", nomEncodageWav(fmt.code));
  poser(technique, "frequence", `${fmt.freq} Hz`);
  poser(technique, "canaux", String(fmt.canaux));
  if (fmt.bits > 0) poser(technique, "profondeur", `${fmt.bits} bits`);
  const octetsParSeconde = fmt.byteRate > 0 ? fmt.byteRate : fmt.blockAlign * fmt.freq;
  if (dataSize !== null && octetsParSeconde > 0) {
    poser(technique, "duree", `${(dataSize / octetsParSeconde).toFixed(3)} s`);
    poser(technique, "debit", `${((octetsParSeconde * 8) / 1000).toFixed(1)} kbit/s`);
  }
  if (etiquetteId3) poser(technique, "etiquette", etiquetteId3);
  return { format: "WAV", technique, etiquettes };
}

export interface EnteteMpeg {
  version: number;
  layer: number;
  bitrate: number;
  sampleRate: number;
  channels: number;
  samplesPerFrame: number;
  frameLength: number;
}

const DEBITS_MPEG1_L1 = [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448];
const DEBITS_MPEG1_L2 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384];
const DEBITS_MPEG1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const DEBITS_MPEG2_L1 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256];
const DEBITS_MPEG2_L23 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** L'en-tête de la trame MPEG qui commence en `p`, ou null s'il n'est pas valide. */
export function enteteMpeg(o: Uint8Array, p: number): EnteteMpeg | null {
  if (p + 4 > o.length || o[p] !== 0xff || (o[p + 1] & 0xe0) !== 0xe0) return null;
  const versionBits = (o[p + 1] >> 3) & 3;
  const layerBits = (o[p + 1] >> 1) & 3;
  const bitrateIdx = (o[p + 2] >> 4) & 0x0f;
  const srIdx = (o[p + 2] >> 2) & 3;
  if (versionBits === 1 || layerBits === 0 || bitrateIdx === 0 || bitrateIdx === 15 || srIdx === 3) return null;
  const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;
  const layer = layerBits === 3 ? 1 : layerBits === 2 ? 2 : 3;
  const base = [44100, 48000, 32000][srIdx];
  const sampleRate = version === 1 ? base : version === 2 ? base / 2 : base / 4;
  const table = layer === 1
    ? (version === 1 ? DEBITS_MPEG1_L1 : DEBITS_MPEG2_L1)
    : layer === 2
      ? (version === 1 ? DEBITS_MPEG1_L2 : DEBITS_MPEG2_L23)
      : (version === 1 ? DEBITS_MPEG1_L3 : DEBITS_MPEG2_L23);
  const bitrate = table[bitrateIdx];
  if (!bitrate || !sampleRate) return null;
  const padding = (o[p + 2] >> 1) & 1;
  const channels = ((o[p + 3] >> 6) & 3) === 3 ? 1 : 2;
  const samplesPerFrame = layer === 1 ? 384 : layer === 2 ? 1152 : version === 1 ? 1152 : 576;
  const frameLength = layer === 1
    ? Math.floor((12 * bitrate * 1000) / sampleRate + padding) * 4
    : layer === 3 && version !== 1
      ? Math.floor((72 * bitrate * 1000) / sampleRate + padding)
      : Math.floor((144 * bitrate * 1000) / sampleRate + padding);
  if (frameLength < 24 || frameLength > 16384) return null;
  return { version, layer, bitrate, sampleRate, channels, samplesPerFrame, frameLength };
}

function nomMpeg(version: number, layer: number): string {
  const v = version === 1 ? "MPEG-1" : version === 2 ? "MPEG-2" : "MPEG-2.5";
  const l = layer === 1 ? "Layer I" : layer === 2 ? "Layer II" : "Layer III";
  return `${v} ${l}`;
}

async function lireMp3(src: Source, entete: Uint8Array): Promise<MetadonneesAudio> {
  const technique: Renseignement[] = [];
  const etiquettes: Renseignement[] = [];
  let debutAudio = 0;
  let versionId3: string | undefined;
  let tagId3: EtiquetteLue | null = null;
  if (ascii(entete, 0, 3) === "ID3") {
    if (entete.length < 10) throw new ErreurMetadonnees("tronque", "id3");
    const tailleTag = synchsafe(entete, 6);
    const total = 10 + tailleTag + ((entete[5] & 0x10) ? 10 : 0);
    if (!Number.isFinite(total) || total < 10) throw new ErreurMetadonnees("mp3", "taille-id3");
    const octetsTag = await src.lire(0, Math.min(total, MAX_ID3));
    tagId3 = lireId3v2(octetsTag);
    if (tagId3) {
      versionId3 = tagId3.version;
      appliquerEtiquette(tagId3, etiquettes, false);
    }
    debutAudio = Math.min(total, src.taille);
  }
  let etiquetteV1: EtiquetteLue | null = null;
  if (src.taille >= 128) {
    etiquetteV1 = lireId3v1(await src.lire(src.taille - 128, src.taille));
    if (etiquetteV1) {
      appliquerEtiquette(etiquetteV1, etiquettes, false);
      versionId3 = versionId3 ? `${versionId3} + ID3v1` : "ID3v1";
    }
  }
  const finAudio = src.taille - (etiquetteV1 ? 128 : 0);
  const fenetre = await src.lire(debutAudio, Math.min(finAudio, debutAudio + 256 * 1024));
  let frame: EnteteMpeg | null = null;
  let frameOffset = -1;
  for (let i = 0; i + 4 <= fenetre.length; i++) {
    const f = enteteMpeg(fenetre, i);
    if (!f) continue;
    const suivant = i + f.frameLength;
    if (suivant + 4 <= fenetre.length && !enteteMpeg(fenetre, suivant)) continue;
    frame = f;
    frameOffset = i;
    break;
  }
  if (!frame) {
    if (tagId3) throw new ErreurMetadonnees("mp3", "trame");
    throw new ErreurMetadonnees("format");
  }
  poser(technique, "format", "MP3");
  poser(technique, "encodage", nomMpeg(frame.version, frame.layer));
  poser(technique, "frequence", `${frame.sampleRate} Hz`);
  poser(technique, "canaux", String(frame.channels));
  let duree: number | null = null;
  if (frame.layer === 3) {
    const side = frame.version === 1 ? (frame.channels === 1 ? 17 : 32) : (frame.channels === 1 ? 9 : 17);
    const x = frameOffset + 4 + side;
    if (x + 8 <= fenetre.length) {
      const marque = ascii(fenetre, x, 4);
      if (marque === "Xing" || marque === "Info") {
        const dv = vue(fenetre);
        const drapeaux = dv.getUint32(x + 4, false);
        let q = x + 8;
        let frames = 0;
        let octets = 0;
        if ((drapeaux & 1) && q + 4 <= fenetre.length) { frames = dv.getUint32(q, false); q += 4; }
        if ((drapeaux & 2) && q + 4 <= fenetre.length) { octets = dv.getUint32(q, false); q += 4; }
        if (frames > 0) duree = (frames * frame.samplesPerFrame) / frame.sampleRate;
        if (duree && octets > 0) poser(technique, "debitMoyen", `${((octets * 8) / duree / 1000).toFixed(0)} kbit/s`);
      }
    }
  }
  if (duree === null && frame.bitrate > 0) {
    const octetsAudio = Math.max(0, finAudio - debutAudio);
    duree = (octetsAudio * 8) / (frame.bitrate * 1000);
  }
  poser(technique, "debit", `${frame.bitrate} kbit/s`);
  if (duree !== null && Number.isFinite(duree) && duree > 0) poser(technique, "duree", `${duree.toFixed(3)} s`);
  if (versionId3) poser(technique, "etiquette", versionId3);
  return { format: "MP3", technique, etiquettes };
}

/** Lit les métadonnées d'un fichier WAV ou MP3, depuis un `File`, un `Blob` ou des octets. */
export async function lireMetadonneesAudio(entree: Blob | Uint8Array | ArrayBuffer): Promise<MetadonneesAudio> {
  const src = commeSource(entree);
  if (src.taille < 12) throw new ErreurMetadonnees("tronque");
  const entete = await src.lire(0, 12);
  if (entete.length < 12) throw new ErreurMetadonnees("tronque");
  const tete = ascii(entete, 0, 4);
  if ((tete === "RIFF" || tete === "RF64") && ascii(entete, 8, 4) === "WAVE") return lireWav(src, entete);
  if (ascii(entete, 0, 3) === "ID3" || (entete[0] === 0xff && (entete[1] & 0xe0) === 0xe0)) return lireMp3(src, entete);
  throw new ErreurMetadonnees("format");
}

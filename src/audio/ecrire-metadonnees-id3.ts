// audio/ecrire-metadonnees-id3.ts — Réécrire une étiquette ID3v2 sans perdre ses trames.
//
// LE PRINCIPE : on relit l'étiquette existante trame par trame, on remplace uniquement celles des
// champs qui figurent dans le texte corrigé, et on recopie les autres telles quelles. La pochette
// (`APIC`), les champs personnalisés (`TXXX`) et les trames inconnues traversent donc l'écriture
// sans être touchés. Une étiquette ID3v2.2 ou 2.3 est convertie en 2.4 ; les trames de texte
// gardent leur contenu et deviennent des trames de 2.4 à taille synchsafe.
//
// Référence : spécification ID3v2.4.0, id3.org.

import { CHAMPS_ECRITS } from "./metadonnees-champs";

export interface TrameId3 {
  id: string;
  contenu: Uint8Array;
}

export interface TagId3Lu {
  version: number;
  frames: TrameId3[];
  /** Taille de l'étiquette entière, en-tête et pied de page compris. */
  taille: number;
}

const ascii = (o: Uint8Array, p: number, n: number): string => {
  let s = "";
  for (let i = p; i < p + n && i < o.length; i++) s += String.fromCharCode(o[i]);
  return s;
};

const synchsafeLecture = (o: Uint8Array, p: number): number =>
  ((o[p] & 0x7f) << 21) | ((o[p + 1] & 0x7f) << 14) | ((o[p + 2] & 0x7f) << 7) | (o[p + 3] & 0x7f);

const synchsafeOctets = (n: number): [number, number, number, number] =>
  [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];

const tailleV3 = (o: Uint8Array, p: number): number =>
  ((o[p] << 24) | (o[p + 1] << 16) | (o[p + 2] << 8) | o[p + 3]) >>> 0;

function desUnsynchroniser(o: Uint8Array): Uint8Array {
  const out = new Uint8Array(o.length);
  let n = 0;
  for (let i = 0; i < o.length; i++) {
    out[n++] = o[i];
    if (o[i] === 0xff && o[i + 1] === 0x00) i++;
  }
  return out.subarray(0, n);
}

/** Les identifiants de trois lettres d'ID3v2.2, ramenés à leur forme de 2.4. */
const V22_VERS_V24: Record<string, string> = {
  TT2: "TIT2", TP1: "TPE1", TP2: "TPE2", TAL: "TALB", TYE: "TDRC", TCO: "TCON",
  TRK: "TRCK", TPA: "TPOS", TCM: "TCOM", TSS: "TSSE", TBP: "TBPM", TLA: "TLAN",
  TCR: "TCOP", TPU: "TPUB", TT3: "TIT3", TT1: "TIT1", TP3: "TPE3", TP4: "TPE4",
  TOA: "TOPE", TEN: "TENC", TXT: "TEXT", TRC: "TSRC", TSA: "TSOA", TST: "TSOT",
  TMO: "TMOO", COM: "COMM", TXX: "TXXX",
};

/** Une trame PIC de 2.2 devient une trame APIC de 2.4, en-tête MIME compris. */
function picVersApic(o: Uint8Array): Uint8Array | null {
  if (o.length < 5) return null;
  const encodage = o[0];
  const format = ascii(o, 1, 3).toUpperCase();
  const mime = format === "JPG" ? "image/jpeg" : format === "PNG" ? "image/png" : `image/${format.toLowerCase()}`;
  const mimeOctets = new TextEncoder().encode(mime);
  const type = o[4];
  const reste = o.subarray(5); // description terminée, puis octets de l'image
  const out = new Uint8Array(1 + mimeOctets.length + 1 + 1 + reste.length);
  out[0] = encodage;
  out.set(mimeOctets, 1);
  out[1 + mimeOctets.length] = 0;
  out[2 + mimeOctets.length] = type;
  out.set(reste, 3 + mimeOctets.length);
  return out;
}

function lireTrames(zone: Uint8Array, version: number, drapeaux: number): TrameId3[] {
  let p = 0;
  if ((drapeaux & 0x40) && zone.length >= 4) {
    // En-tête étendu : sa taille ne comprend pas ses quatre octets en 2.3, elle les comprend en 2.4.
    const taille = version === 3 ? tailleV3(zone, 0) + 4 : synchsafeLecture(zone, 0);
    p = Math.min(zone.length, Math.max(4, taille));
  }
  const frames: TrameId3[] = [];
  let n = 0;
  while (n++ < 4096 && p < zone.length) {
    if (zone[p] === 0) break;
    let id: string;
    let taille: number;
    let debut: number;
    let drapeauxTrame = 0;
    if (version === 2) {
      if (p + 6 > zone.length) break;
      id = ascii(zone, p, 3);
      taille = (zone[p + 3] << 16) | (zone[p + 4] << 8) | zone[p + 5];
      debut = p + 6;
    } else if (version === 4) {
      if (p + 10 > zone.length) break;
      id = ascii(zone, p, 4);
      taille = synchsafeLecture(zone, p + 4);
      drapeauxTrame = (zone[p + 8] << 8) | zone[p + 9];
      debut = p + 10;
    } else {
      if (p + 10 > zone.length) break;
      id = ascii(zone, p, 4);
      taille = tailleV3(zone, p + 4);
      drapeauxTrame = (zone[p + 8] << 8) | zone[p + 9];
      debut = p + 10;
    }
    if (!/^[A-Z0-9]{3,4}$/.test(id) || taille <= 0 || debut + taille > zone.length) break;
    let contenu = zone.subarray(debut, debut + taille);
    p = debut + taille;
    if (version === 4) {
      if (drapeauxTrame & 0x01) {
        if (contenu.length < 4) continue;
        contenu = contenu.subarray(4);
      }
      if (drapeauxTrame & 0x02) contenu = desUnsynchroniser(contenu);
    }
    if (version === 2) {
      if (id === "PIC") {
        const converti = picVersApic(contenu);
        if (converti) frames.push({ id: "APIC", contenu: converti });
        continue;
      }
      const cible = V22_VERS_V24[id];
      if (cible) frames.push({ id: cible, contenu });
      continue;
    }
    frames.push({ id, contenu });
  }
  return frames;
}

/** Lit l'étiquette ID3v2 au début de `octets`, ou `null` si elle n'y est pas ou est tronquée. */
export function lireTagId3(octets: Uint8Array): TagId3Lu | null {
  if (octets.length < 10 || ascii(octets, 0, 3) !== "ID3") return null;
  const version = octets[3];
  if (version < 2 || version > 4) return null;
  const drapeaux = octets[5];
  const tailleTag = synchsafeLecture(octets, 6);
  if (!Number.isFinite(tailleTag)) return null;
  const pied = version === 4 && (drapeaux & 0x10) ? 10 : 0;
  const total = 10 + tailleTag + pied;
  if (total > octets.length) return null;
  let zone = octets.subarray(10, 10 + tailleTag);
  if ((drapeaux & 0x80) && version === 3) zone = desUnsynchroniser(zone);
  return { version, frames: lireTrames(zone, version, drapeaux), taille: total };
}

function trame(id: string, contenu: Uint8Array): Uint8Array {
  const out = new Uint8Array(10 + contenu.length);
  for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
  out.set(synchsafeOctets(contenu.length), 4);
  out.set(contenu, 10);
  return out;
}

function contenuTexte(texte: string): Uint8Array {
  const octets = new TextEncoder().encode(texte);
  const out = new Uint8Array(1 + octets.length);
  out[0] = 3; // UTF-8, ID3v2.4
  out.set(octets, 1);
  return out;
}

function contenuCommentaire(texte: string): Uint8Array {
  const octets = new TextEncoder().encode(texte);
  // Encodage, langue « eng », description vide terminée, puis le commentaire.
  const out = new Uint8Array(5 + octets.length);
  out[0] = 3;
  out[1] = 0x65; out[2] = 0x6e; out[3] = 0x67;
  out[4] = 0;
  out.set(octets, 5);
  return out;
}

/** Remplace les trames des champs mis à jour, garde toutes les autres dans leur ordre. */
export function fusionnerId3(frames: readonly TrameId3[], misesAJour: ReadonlyMap<string, string>): TrameId3[] {
  const remplacees = new Set<string>();
  const nouvelles: TrameId3[] = [];
  for (const c of CHAMPS_ECRITS) {
    if (!c.id3) continue;
    const valeur = misesAJour.get(c.cle);
    if (valeur === undefined) continue;
    remplacees.add(c.id3);
    for (const autre of c.id3Remplaces ?? []) remplacees.add(autre);
    nouvelles.push({
      id: c.id3,
      contenu: c.id3 === "COMM" ? contenuCommentaire(valeur) : contenuTexte(valeur),
    });
  }
  return [...frames.filter((f) => !remplacees.has(f.id)), ...nouvelles];
}

/** Construit une étiquette ID3v2.4 complète, prête à être posée en tête d'un MP3 ou dans un WAV. */
export function construireTagId3(frames: readonly TrameId3[]): Uint8Array {
  const trames = frames.map((f) => trame(f.id, f.contenu));
  const taille = trames.reduce((n, t) => n + t.length, 0);
  if (taille > 0x0fffffff) {
    throw new Error(`étiquette ID3v2 de ${taille} octets, au-delà des 256 Mio que la norme permet`);
  }
  const out = new Uint8Array(10 + taille);
  out.set([0x49, 0x44, 0x33, 0x04, 0x00, 0x00], 0);
  out.set(synchsafeOctets(taille), 6);
  let p = 10;
  for (const t of trames) { out.set(t, p); p += t.length; }
  return out;
}

/** Réécrit l'étiquette d'un MP3 sans toucher aux trames audio ni à l'ID3v1 finale. */
export function ecrireMetadonneesMp3(
  octets: Uint8Array, misesAJour: ReadonlyMap<string, string>,
): Uint8Array {
  const lu = lireTagId3(octets);
  const debutAudio = lu ? lu.taille : 0;
  const audio = octets.subarray(debutAudio);
  const tag = construireTagId3(fusionnerId3(lu ? lu.frames : [], misesAJour));
  const out = new Uint8Array(tag.length + audio.length);
  out.set(tag, 0);
  out.set(audio, tag.length);
  return out;
}

/** Met à jour un bloc RIFF `id3 ` existant, ou en crée un s'il n'y en avait pas. */
export function ecrireBlocId3Wav(
  etiquette: Uint8Array | null, misesAJour: ReadonlyMap<string, string>,
): Uint8Array {
  const lu = etiquette ? lireTagId3(etiquette) : null;
  return construireTagId3(fusionnerId3(lu ? lu.frames : [], misesAJour));
}

// audio/metadonnees-id3.ts — Lire une étiquette ID3v2 ou ID3v1 dans ses octets.
//
// POURQUOI CE LECTEUR EST ÉCRIT ICI. Le dépôt n'installe ni `music-metadata` ni `mutagen`, et une
// étiquette est un format public, documenté (ID3v2.2, 2.3, 2.4 et ID3v1). Ce module lit les trames
// de texte, les commentaires, les champs personnalisés et la seule présence d'une pochette. Il ne
// devine pas une taille au-delà de l'étiquette : une trame qui déborde ou un identifiant illisible
// arrête la lecture de l'étiquette sans lever, pour que le son reste lisible même si ses étiquettes
// sont abîmées.

export interface EtiquetteLue {
  /** « ID3v2.2 », « ID3v2.3 », « ID3v2.4 » ou « ID3v1 ». */
  version?: string;
  /** Les champs normalisés : titre, artiste, album, annee, genre… */
  champs: Record<string, string>;
  /** Les trames TXXX, par leur description. */
  txxx: Record<string, string>;
  /** Le type MIME de la pochette et son type déclaré, sans les octets de l'image. */
  pochette?: string;
}

const ID3V2_ID: Record<string, string> = {
  TIT2: "titre", TT2: "titre",
  TPE1: "artiste", TP1: "artiste",
  TPE2: "artisteAlbum", TP2: "artisteAlbum",
  TALB: "album", TAL: "album",
  TDRC: "annee", TYER: "annee", TYE: "annee",
  TCON: "genre", TCO: "genre",
  TRCK: "piste", TRK: "piste",
  TPOS: "disque", TPA: "disque",
  TCOM: "compositeur", TCM: "compositeur",
  TSSE: "logiciel", TSS: "logiciel",
  TBPM: "bpm", TBP: "bpm",
  TLAN: "langue", TLA: "langue",
  TCOP: "copyright", TCR: "copyright",
  TPUB: "editeur", TPU: "editeur",
  TIT3: "sousTitre", TT3: "sousTitre",
  TIT1: "groupe", TT1: "groupe",
  TPE3: "chefOrchestre", TP3: "chefOrchestre",
  TPE4: "remixeur", TP4: "remixeur",
  TOPE: "artisteOriginal", TOA: "artisteOriginal",
  TENC: "encodeur", TEN: "encodeur",
  TEXT: "parolier", TXT: "parolier",
  TSRC: "isrc", TRC: "isrc",
  TSOA: "albumSortie", TSA: "albumSortie",
  TSOT: "titreSortie", TST: "titreSortie",
  TMOO: "humeur", TMO: "humeur",
};

const GENRES_V1 = [
  "Blues", "Classic Rock", "Country", "Dance", "Disco", "Funk", "Grunge", "Hip-Hop", "Jazz",
  "Metal", "New Age", "Oldies", "Other", "Pop", "R&B", "Rap", "Reggae", "Rock", "Techno",
  "Industrial", "Alternative", "Ska", "Death Metal", "Pranks", "Soundtrack", "Euro-Techno",
  "Ambient", "Trip-Hop", "Vocal", "Jazz+Funk", "Fusion", "Trance", "Classical", "Instrumental",
  "Acid", "House", "Game", "Sound Clip", "Gospel", "Noise", "AlternRock", "Bass", "Soul", "Punk",
  "Space", "Meditative", "Instrumental Pop", "Instrumental Rock", "Ethnic", "Gothic", "Darkwave",
  "Techno-Industrial", "Electronic", "Pop-Folk", "Eurodance", "Dream", "Southern Rock", "Comedy",
  "Cult", "Gangsta", "Top 40", "Christian Rap", "Pop/Funk", "Jungle", "Native American", "Cabaret",
  "New Wave", "Psychadelic", "Rave", "Showtunes", "Trailer", "Lo-Fi", "Tribal", "Acid Punk",
  "Acid Jazz", "Polka", "Retro", "Musical", "Rock & Roll", "Hard Rock",
];

const ascii = (o: Uint8Array, p: number, n: number): string => {
  let s = "";
  for (let i = p; i < p + n && i < o.length; i++) s += String.fromCharCode(o[i]);
  return s;
};

const synchsafe = (o: Uint8Array, p: number): number =>
  ((o[p] & 0x7f) << 21) | ((o[p + 1] & 0x7f) << 14) | ((o[p + 2] & 0x7f) << 7) | (o[p + 3] & 0x7f);

/** Défait l'échappement d'ID3v2.3 : un octet nul est retiré après chaque 0xFF. */
function desUnsynchroniser(o: Uint8Array): Uint8Array {
  const out = new Uint8Array(o.length);
  let n = 0;
  for (let i = 0; i < o.length; i++) {
    out[n++] = o[i];
    if (o[i] === 0xff && o[i + 1] === 0x00) i++;
  }
  return out.subarray(0, n);
}

/** Les caractères de contrôle et les zéros de remplissage ne sortent jamais dans un champ. */
export function nettoyerTexte(texte: string): string {
  // eslint-disable-next-line no-control-regex
  return texte.replace(/\u0000+/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function latin1(o: Uint8Array): string {
  let s = "";
  for (let i = 0; i < o.length; i++) s += String.fromCharCode(o[i]);
  return s;
}

/** Décode le texte d'une trame selon l'octet d'encodage d'ID3v2. */
export function decoderTexte(o: Uint8Array, encodage: number): string {
  if (o.length === 0) return "";
  let texte: string;
  if (encodage === 0) texte = latin1(o);
  else if (encodage === 1) {
    if (o.length >= 2 && o[0] === 0xfe && o[1] === 0xff) {
      texte = new TextDecoder("utf-16be").decode(o.subarray(2));
    } else if (o.length >= 2 && o[0] === 0xff && o[1] === 0xfe) {
      texte = new TextDecoder("utf-16le").decode(o.subarray(2));
    } else {
      texte = new TextDecoder("utf-16le").decode(o);
    }
  } else if (encodage === 2) texte = new TextDecoder("utf-16be").decode(o);
  else texte = new TextDecoder("utf-8").decode(o);
  return nettoyerTexte(texte);
}

/** Une chaîne terminée par un zéro, sur un ou deux octets selon l'encodage. */
function chaineTerminee(o: Uint8Array, debut: number, encodage: number): { texte: string; fin: number } {
  const large = encodage === 1 || encodage === 2;
  let i = debut;
  if (large) {
    while (i + 1 < o.length && !(o[i] === 0 && o[i + 1] === 0)) i += 2;
    return { texte: decoderTexte(o.subarray(debut, i), encodage), fin: Math.min(o.length, i + 2) };
  }
  while (i < o.length && o[i] !== 0) i++;
  return { texte: decoderTexte(o.subarray(debut, i), encodage), fin: Math.min(o.length, i + 1) };
}

function poserChamp(champs: Record<string, string>, cle: string, valeur: string): void {
  const v = nettoyerTexte(valeur);
  if (!v) return;
  champs[cle] = champs[cle] && !champs[cle].includes(v) ? `${champs[cle]} / ${v}` : v;
}

function lireCommentaire(o: Uint8Array): string {
  if (o.length < 4) return "";
  const encodage = o[0];
  const desc = chaineTerminee(o, 4, encodage);
  const texte = decoderTexte(o.subarray(desc.fin), encodage);
  return texte || desc.texte;
}

function lireTxxx(o: Uint8Array, etiquette: EtiquetteLue): void {
  if (o.length < 2) return;
  const encodage = o[0];
  const desc = chaineTerminee(o, 1, encodage);
  const valeur = decoderTexte(o.subarray(desc.fin), encodage);
  const cle = desc.texte || "TXXX";
  if (valeur) etiquette.txxx[cle] = valeur;
}

function lireApic(id: string, o: Uint8Array, etiquette: EtiquetteLue): void {
  if (etiquette.pochette || o.length < 3) return;
  if (id === "APIC") {
    let q = 1;
    while (q < o.length && o[q] !== 0) q++;
    const mime = ascii(o, 1, Math.max(0, q - 1));
    const type = o[q + 1] ?? 0;
    etiquette.pochette = `${mime || "image"} (type ${type})`;
  } else {
    const format = ascii(o, 1, 3).toUpperCase();
    const type = o[4] ?? 0;
    const mime = format === "JPG" ? "image/jpeg" : format === "PNG" ? "image/png" : `image/${format.toLowerCase() || "inconnu"}`;
    etiquette.pochette = `${mime} (type ${type})`;
  }
}

function traiterTrame(id: string, contenu: Uint8Array, etiquette: EtiquetteLue): void {
  if (!contenu.length) return;
  if (id === "TXXX" || id === "TXX") return lireTxxx(contenu, etiquette);
  if (id === "COMM" || id === "COM") {
    const texte = lireCommentaire(contenu);
    if (texte) poserChamp(etiquette.champs, "commentaire", texte);
    return;
  }
  if (id === "APIC" || id === "PIC") return lireApic(id, contenu, etiquette);
  const cle = ID3V2_ID[id];
  if (!cle) return;
  const texte = decoderTexte(contenu.subarray(1), contenu[0]);
  if (texte) poserChamp(etiquette.champs, cle, texte);
}

/** Lit une étiquette ID3v2.2, 2.3 ou 2.4 commençant par « ID3 ». */
export function lireId3v2(octets: Uint8Array): EtiquetteLue | null {
  if (octets.length < 10 || ascii(octets, 0, 3) !== "ID3") return null;
  const version = octets[3];
  if (version < 2 || version > 4) return null;
  const drapeaux = octets[5];
  const taille = synchsafe(octets, 6);
  const fin = Math.min(octets.length, 10 + taille);
  const etiquette: EtiquetteLue = { version: `ID3v2.${version}`, champs: {}, txxx: {} };
  let zone = octets.subarray(10, fin);
  if ((drapeaux & 0x80) && version === 3) zone = desUnsynchroniser(zone);
  let p = 0;
  if (drapeaux & 0x40 && zone.length >= 4) {
    const dv = new DataView(zone.buffer, zone.byteOffset, zone.byteLength);
    p = version === 3 ? 4 + dv.getUint32(0, false) : version === 4 ? synchsafe(zone, 0) : 0;
  }
  if (p < 0 || p > zone.length) p = zone.length;
  let n = 0;
  while (n++ < 4096 && p < zone.length) {
    let id: string;
    let tailleTrame: number;
    let debut: number;
    let drapeauxTrame = 0;
    if (version === 2) {
      if (p + 6 > zone.length || zone[p] === 0) break;
      id = ascii(zone, p, 3);
      tailleTrame = (zone[p + 3] << 16) | (zone[p + 4] << 8) | zone[p + 5];
      debut = p + 6;
    } else {
      if (p + 10 > zone.length || zone[p] === 0) break;
      id = ascii(zone, p, 4);
      tailleTrame = version === 4
        ? synchsafe(zone, p + 4)
        : new DataView(zone.buffer, zone.byteOffset, zone.byteLength).getUint32(p + 4, false);
      drapeauxTrame = zone[p + 9];
      debut = p + 10;
    }
    if (!/^[A-Z0-9]{3,4}$/.test(id) || tailleTrame <= 0) break;
    if (debut + tailleTrame > zone.length) break;
    let contenu = zone.subarray(debut, debut + tailleTrame);
    if (version === 4 && (drapeauxTrame & 0x01) && contenu.length >= 4) contenu = contenu.subarray(4);
    if (version === 4 && (drapeauxTrame & 0x02)) contenu = desUnsynchroniser(contenu);
    if (!(version === 3 && (drapeauxTrame & 0xc0))) traiterTrame(id, contenu, etiquette);
    p = debut + tailleTrame;
  }
  return etiquette;
}

/** Lit l'étiquette ID3v1 des 128 derniers octets, ou null s'il n'y en a pas. */
export function lireId3v1(octets: Uint8Array): EtiquetteLue | null {
  if (octets.length < 128 || ascii(octets, 0, 3) !== "TAG") return null;
  const etiquette: EtiquetteLue = { version: "ID3v1", champs: {}, txxx: {} };
  const champ = (debut: number, longueur: number) =>
    // eslint-disable-next-line no-control-regex
    nettoyerTexte(latin1(octets.subarray(debut, debut + longueur)).replace(/\u0000/g, " "));
  poserChamp(etiquette.champs, "titre", champ(3, 30));
  poserChamp(etiquette.champs, "artiste", champ(33, 30));
  poserChamp(etiquette.champs, "album", champ(63, 30));
  poserChamp(etiquette.champs, "annee", champ(93, 4));
  const avecPiste = octets[125] === 0 && octets[126] !== 0;
  poserChamp(etiquette.champs, "commentaire", champ(97, avecPiste ? 28 : 30));
  if (avecPiste) poserChamp(etiquette.champs, "piste", String(octets[126]));
  const genre = GENRES_V1[octets[127]];
  if (genre) poserChamp(etiquette.champs, "genre", genre);
  return etiquette;
}

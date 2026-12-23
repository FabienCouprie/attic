// audio/effacer-metadonnees-mp3.test.ts — Effacer un MP3 : toutes les étiquettes partent, les trames restent à l'octet.
//
// LE SON EST ENCODÉ PAR L'EXPORT RÉEL, `bufferVersMp3Blob` (lamejs), avec son étiquette ID3v2.4 qui
// porte le logiciel, le titre, l'iXML et le graphe. Autour de lui, d'après leurs normes : une
// étiquette ID3v2.3 en tête avec une pochette et une trame privée, des octets perdus avant la
// première trame, une trame Info et son en-tête LAME (spécification LAME 3.90 et suivantes), puis en
// fin de fichier une ID3v2.4 à pied de page, une APEv2, des paroles Lyrics3 v2, l'extension `TAG+` et
// une ID3v1. lamejs n'écrit pas lui-même la trame Info : `Mp3Encoder` la désactive.
//
// LA SOMME DE CONTRÔLE DU TAG LAME est recalculée ici par une écriture bit à bit de CRC-16/ARC,
// étalonnée sur la valeur de contrôle de la norme : 0xBB3D pour « 123456789 ».
import "node-web-audio-api/polyfill.js";

import { describe, expect, it } from "vitest";
import { effacerMetadonneesAudio } from "./effacer-metadonnees";
import { crc16Lame } from "./effacer-metadonnees-mp3";
import { bufferVersMp3Blob, extraireGrapheMp3 } from "./io";
import { lireMetadonneesAudio } from "./metadonnees-fichier";
import { pngDEssai } from "./png-essai";

const enc = new TextEncoder();
const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function concat(...parties: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parties.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const partie of parties) { out.set(partie, p); p += partie.length; }
  return out;
}

const be32 = (n: number) => Uint8Array.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const le32 = (n: number) => Uint8Array.from([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const synch = (n: number) => Uint8Array.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
const fixe = (texte: string, n: number) => { const o = new Uint8Array(n); o.set(latin(texte).subarray(0, n)); return o; };

/** CRC-16/ARC bit à bit : polynôme 0x8005 réfléchi, valeur initiale nulle. */
function crcBitABit(o: Uint8Array): number {
  let crc = 0;
  for (const b of o) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

const GRAPHE = JSON.stringify({ nodes: [{ id: "n1", data: { chemin: "C:/Users/quelqu-un/prise.wav" } }], edges: [] });

/** L'export réel : son étiquette ID3v2.4, puis les trames de lamejs. */
async function mp3Exporte(): Promise<{ etiquette: Uint8Array; trames: Uint8Array; exporte: Uint8Array }> {
  const tampon = new AudioBuffer({ numberOfChannels: 1, length: 13230, sampleRate: 44100 });
  const v = tampon.getChannelData(0);
  for (let i = 0; i < v.length; i++) v[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / 44100);
  const blob = await bufferVersMp3Blob(tampon, 192, GRAPHE, { titre: "Prise", ixml: "<BWFXML><NOTE>Chez Paul</NOTE></BWFXML>" });
  const exporte = new Uint8Array(await blob.arrayBuffer());
  const fin = 10 + ((exporte[6] << 21) | (exporte[7] << 14) | (exporte[8] << 7) | exporte[9]);
  return { etiquette: exporte.subarray(0, fin), trames: exporte.subarray(fin), exporte };
}

const LONGUEUR_TRAME = 626; // MPEG-1 couche III, 192 kbit/s, 44,1 kHz, sans bourrage

/** Une trame Info au format de la première trame de lamejs, avec son en-tête LAME. */
function trameInfo(modele: Uint8Array, longueurMusique: number): { trame: Uint8Array; qualite: number; lame: number } {
  const t = new Uint8Array(LONGUEUR_TRAME);
  t.set(modele.subarray(0, 4));
  t[2] &= ~0x02;
  let p = 4 + ((t[3] >> 6) === 3 ? 17 : 32);
  t.set(latin("Info"), p); t.set(be32(0x0f), p + 4); t.set(be32(23), p + 8); t.set(be32(longueurMusique), p + 12);
  for (let i = 0; i < 100; i++) t[p + 16 + i] = Math.floor((i * 255) / 100);
  const qualite = p + 116;
  t.set(be32(100), qualite);
  const lame = qualite + 4;
  t.set(latin("LAME3.100"), lame);
  t.set([0x01, 0xaa, 0x3f, 0x40, 0x00, 0x00, 0x2c, 0x12, 0x00, 0x00, 0x0f, 0xc0], lame + 9);
  const delais = (576 << 12) | 1234;
  t.set([(delais >> 16) & 255, (delais >> 8) & 255, delais & 255], lame + 21);
  t.set([0x48, 0x05, 0x01, 0xf4], lame + 24);
  t.set(be32(longueurMusique), lame + 28);
  t.set([0xbe, 0xef], lame + 32);
  const crc = crcBitABit(t.subarray(0, lame + 34));
  t.set([crc >> 8, crc & 255], lame + 34);
  return { trame: t, qualite, lame };
}

function trameV23(id: string, contenu: Uint8Array): Uint8Array {
  return concat(latin(id), be32(contenu.length), new Uint8Array(2), contenu);
}

function tete23(): Uint8Array {
  const corps = concat(
    trameV23("TIT2", concat(new Uint8Array([0]), latin("Ancien titre"))),
    trameV23("PRIV", concat(latin("com.vendeur\0"), Uint8Array.from([1, 2, 3, 4]))),
    trameV23("APIC", concat(new Uint8Array([0]), latin("image/png\0"), new Uint8Array([3, 0]), pngDEssai())),
  );
  return concat(latin("ID3"), Uint8Array.from([3, 0, 0]), synch(corps.length), corps);
}

function queue(): Uint8Array {
  const tit2 = concat(latin("TIT2"), synch(13), new Uint8Array(2), new Uint8Array([3]), latin("Titre de fin"));
  const id3Pied = concat(latin("ID3"), Uint8Array.from([4, 0, 0x10]), synch(tit2.length), tit2,
    latin("3DI"), Uint8Array.from([4, 0, 0x10]), synch(tit2.length));
  const item = concat(le32(9), le32(0), latin("Artist\0"), latin("Quelqu'un"));
  const apeTete = (drapeaux: number) => concat(latin("APETAGEX"), le32(2000), le32(item.length + 32), le32(1), le32(drapeaux), new Uint8Array(8));
  const ape = concat(apeTete(0xa0000000), item, apeTete(0x80000000));
  const champs = concat(latin("IND00002"), latin("10"), latin("LYR00012"), latin("Une chanson!"));
  const lyrics = concat(latin("LYRICSBEGIN"), champs);
  const lyrics3 = concat(lyrics, latin(String(lyrics.length).padStart(6, "0")), latin("LYRICS200"));
  const tagPlus = concat(latin("TAG+"), fixe("Titre etendu", 223));
  const v1 = concat(latin("TAG"), fixe("Titre v1", 125));
  return concat(id3Pied, ape, lyrics3, tagPlus, v1);
}

async function mp3Rempli() {
  const { etiquette, trames, exporte } = await mp3Exporte();
  const info = trameInfo(trames, LONGUEUR_TRAME + trames.length);
  const source = concat(tete23(), etiquette, latin("\0garbage"), info.trame, trames, queue());
  return { source, trames, exporte, ...info };
}

const memes = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));
const contient = (o: Uint8Array, texte: string) => Buffer.from(o).indexOf(Buffer.from(enc.encode(texte))) >= 0;
const nuls = (o: Uint8Array) => o.every((x) => x === 0);

describe("effacer les métadonnées d'un MP3", () => {
  it("la somme de contrôle du tag LAME est CRC-16/ARC, étalonnée sur la valeur de la norme", () => {
    expect(crcBitABit(latin("123456789"))).toBe(0xbb3d);
    expect(crc16Lame(latin("123456789"), 0, 9)).toBe(0xbb3d);
  });

  it("ne garde que la trame Info et les trames de son, celles-ci octet pour octet", async () => {
    const { source, trames, trame } = await mp3Rempli();
    // MPEG-1 couche III à 192 kbit/s et 44,1 kHz : ce que suppose `LONGUEUR_TRAME`.
    expect([trames[0], trames[1] & 0xfe, trames[2] >> 4, (trames[2] >> 2) & 3]).toEqual([0xff, 0xfa, 0xb, 0]);
    const r = await effacerMetadonneesAudio(source);
    expect(r.format).toBe("MP3");
    expect(r.octets.length).toBe(trame.length + trames.length);
    expect(memes(r.octets.subarray(trame.length), trames)).toBe(true);
    for (const texte of ["Ancien titre", "com.vendeur", "ATTIC_GRAPH", "quelqu-un", "Chez Paul", "Titre de fin",
      "APETAGEX", "Quelqu'un", "LYRICSBEGIN", "Titre etendu", "Titre v1", "garbage", "LAME3.100"]) {
      expect(contient(source, texte), `témoin : ${texte}`).toBe(true);
      expect(contient(r.octets, texte), texte).toBe(false);
    }
  });

  it("garde de l'en-tête LAME le délai, le bourrage, la longueur et la somme du son, et recalcule la sienne", async () => {
    const { source, trame, qualite, lame } = await mp3Rempli();
    const r = await effacerMetadonneesAudio(source);
    const t = r.octets.subarray(0, trame.length);
    expect(memes(t.subarray(0, qualite), trame.subarray(0, qualite))).toBe(true);
    expect(nuls(t.subarray(qualite, qualite + 4))).toBe(true);
    expect(String.fromCharCode(...t.subarray(lame, lame + 4))).toBe("LAME");
    expect(nuls(t.subarray(lame + 4, lame + 21))).toBe(true);
    expect(memes(t.subarray(lame + 21, lame + 24), trame.subarray(lame + 21, lame + 24))).toBe(true);
    expect(nuls(t.subarray(lame + 24, lame + 28))).toBe(true);
    expect(memes(t.subarray(lame + 28, lame + 34), trame.subarray(lame + 28, lame + 34))).toBe(true);
    expect((t[lame + 34] << 8) | t[lame + 35]).toBe(crcBitABit(t.subarray(0, lame + 34)));
    expect((trame[lame + 34] << 8) | trame[lame + 35]).toBe(crcBitABit(trame.subarray(0, lame + 34)));
    const changes = t.reduce((n, x, i) => n + (x !== trame[i] ? 1 : 0), 0);
    expect(r.retraits.find((x) => x.bloc === "LAME")).toEqual({ bloc: "LAME", octets: changes, partiel: true });
  });

  it("nomme chaque étiquette retirée, et leurs tailles font exactement ce que le fichier a perdu", async () => {
    const { source } = await mp3Rempli();
    const r = await effacerMetadonneesAudio(source);
    expect(r.retraits.map((x) => x.bloc).sort()).toEqual([
      "#tete", "APEv2", "ID3v1", "ID3v2.3", "ID3v2.4", "ID3v2.4", "LAME", "Lyrics3v2", "TAG+",
    ]);
    const entieres = r.retraits.filter((x) => !x.partiel);
    expect(entieres.reduce((n, x) => n + x.octets, 0)).toBe(source.length - r.octets.length);
  });

  it("« Métadonnées audio » ne lit plus aucune étiquette, et la durée reste celle de la trame Info", async () => {
    const { source, exporte } = await mp3Rempli();
    expect(extraireGrapheMp3(exporte.slice().buffer)).toContain("quelqu-un");
    const avant = await lireMetadonneesAudio(source);
    expect(avant.etiquettes.length).toBeGreaterThan(1);
    const r = await effacerMetadonneesAudio(source);
    const apres = await lireMetadonneesAudio(r.octets);
    expect(apres.etiquettes).toEqual([]);
    expect(apres.technique).toEqual(avant.technique.filter((t) => t.cle !== "etiquette"));
    expect(extraireGrapheMp3(r.octets.slice().buffer)).toBeNull();
  });

  it("un second effacement ne retire plus rien et rend les mêmes octets", async () => {
    const une = await effacerMetadonneesAudio((await mp3Rempli()).source);
    const deux = await effacerMetadonneesAudio(une.octets);
    expect(deux.retraits).toEqual([]);
    expect(memes(deux.octets, une.octets)).toBe(true);
  });
});

describe("la fin du son et les autres trames d'en-tête", () => {
  it("retire les octets qui suivent la dernière trame, et garde une dernière trame coupée", async () => {
    const { trames } = await mp3Exporte();
    const avecTexte = await effacerMetadonneesAudio(concat(trames, latin("Encoded by Someone Corp.")));
    expect(memes(avecTexte.octets, trames)).toBe(true);
    expect(avecTexte.retraits).toEqual([{ bloc: "#fin", octets: 24 }]);
    const coupees = trames.subarray(0, trames.length - 100);
    const r = await effacerMetadonneesAudio(coupees);
    expect(memes(r.octets, coupees)).toBe(true);
    expect(r.retraits).toEqual([]);
  });

  it("efface la qualité d'une trame VBRI et ce qui suit les champs d'une trame Xing sans en-tête LAME", async () => {
    const { trames } = await mp3Exporte();
    const vbri = new Uint8Array(LONGUEUR_TRAME);
    vbri.set(trames.subarray(0, 4)); vbri[2] &= ~0x02;
    vbri.set(latin("VBRI"), 36); vbri.set([0, 1, 0x02, 0x40, 0, 75], 40);
    const r = await effacerMetadonneesAudio(concat(vbri, trames));
    expect(r.retraits).toEqual([{ bloc: "VBRI", octets: 1, partiel: true }]);
    expect([r.octets[42], r.octets[43], r.octets[44], r.octets[45]]).toEqual([0x02, 0x40, 0, 0]);

    const xing = new Uint8Array(LONGUEUR_TRAME);
    xing.set(trames.subarray(0, 4)); xing[2] &= ~0x02;
    const x = 4 + ((xing[3] >> 6) === 3 ? 17 : 32);
    xing.set(latin("Xing"), x); xing.set(be32(0x03), x + 4); xing.set(be32(23), x + 8); xing.set(be32(9999), x + 12);
    xing.set(latin("FhG encodeur 1.0"), x + 16);
    const s = await effacerMetadonneesAudio(concat(xing, trames));
    expect(s.retraits).toEqual([{ bloc: "Xing", octets: 16, partiel: true }]);
    expect(memes(s.octets.subarray(0, x + 16), xing.subarray(0, x + 16))).toBe(true);
    expect(nuls(s.octets.subarray(x + 16, LONGUEUR_TRAME))).toBe(true);
  });
});

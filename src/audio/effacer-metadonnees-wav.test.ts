// audio/effacer-metadonnees-wav.test.ts — Effacer un WAV : tout bloc de métadonnées part, le son reste à l'octet.
//
// LE TÉMOIN EST ÉCRIT PAR L'EXPORT RÉEL, `bufferVersWavBlob` : `fmt `, `bext`, `fact`, `data`, `iXML`,
// `id3 ` avec sa pochette, et le graphe embarqué dans `LIST/INFO`. Les blocs qu'aucun écrivain du
// dépôt ne produit y sont ajoutés d'après leurs normes : `LIST/INFO` et `LIST/adtl` (RIFF, Microsoft
// 1991), `cue `, `smpl`, `inst`, `plst`, `acid`, `_PMX` (XMP), `cart` (AES46), `axml` et `chna`
// (EBU), `DISP`, `PEAK`, `umid`, le bourrage `JUNK`, `PAD `, `FLLR`, un bloc inconnu `CDif` (celui
// que portent les sons de Windows), et une étiquette ID3v1 collée après la fin du RIFF.
//
// LE RÉSULTAT EST RELU PAR `blocsRiff` de `lecteur-pochette-essai.ts`, écrit d'après la norme sans rien
// emprunter au module éprouvé, et qui jette sur une taille RIFF fausse ou une chaîne qui ne tombe pas
// sur la fin du fichier.
import "node-web-audio-api/polyfill.js";

import { describe, expect, it } from "vitest";
import { effacerMetadonneesAudio } from "./effacer-metadonnees";
import { bufferVersWavBlob, extraireGrapheWav } from "./io";
import { blocsRiff } from "./lecteur-pochette-essai";
import { decrire } from "./metadonnees";
import { ErreurMetadonnees, lireMetadonneesAudio } from "./metadonnees-fichier";
import { pngDEssai } from "./png-essai";
import { racineDuWav } from "./wav-racine";

const enc = new TextEncoder();
const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function concat(...parties: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parties.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const partie of parties) { out.set(partie, p); p += partie.length; }
  return out;
}

function u32(n: number): Uint8Array {
  const o = new Uint8Array(4);
  new DataView(o.buffer).setUint32(0, n >>> 0, true);
  return o;
}

/** Un bloc RIFF : identifiant, taille, contenu, et l'octet de bourrage d'une taille impaire. */
function bloc(id: string, donnees: Uint8Array): Uint8Array {
  return concat(latin(id), u32(donnees.length), donnees, new Uint8Array(donnees.length % 2));
}

const sous = (id: string, texte: string) => bloc(id, enc.encode(`${texte}\0`));

function fmt16(): Uint8Array {
  const d = new Uint8Array(16);
  const v = new DataView(d.buffer);
  v.setUint16(0, 1, true); v.setUint16(2, 1, true); v.setUint32(4, 8000, true);
  v.setUint32(8, 16000, true); v.setUint16(12, 2, true); v.setUint16(14, 16, true);
  return d;
}

const GRAPHE = JSON.stringify({ nodes: [{ id: "n1", data: { chemin: "C:/Users/quelqu-un/prise.wav" } }], edges: [] });

/** Un WAV stéréo en 32 bits flottants, tel que l'écrit l'export avec ses métadonnées implicites. */
async function wavExporte(): Promise<Uint8Array> {
  const tampon = new AudioBuffer({ numberOfChannels: 2, length: 4410, sampleRate: 44100 });
  for (let c = 0; c < 2; c++) {
    const v = tampon.getChannelData(c);
    for (let i = 0; i < v.length; i++) v[i] = 0.4 * Math.sin((2 * Math.PI * (440 + 110 * c) * i) / 44100);
  }
  const d = decrire(tampon, { noeud: "Sortie audio", source: "prise.wav", nomFichier: "prise-propre.wav" }, 32);
  const blob = bufferVersWavBlob(tampon, GRAPHE, false, {
    bits: 32, ixml: d.ixml, bext: d.bext, pochette: { mime: "image/png", octets: pngDEssai() },
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function smpl(): Uint8Array {
  const d = new Uint8Array(36 + 24 + 8);
  const v = new DataView(d.buffer);
  v.setUint32(0, 0x01000047, true);  // fabricant
  v.setUint32(4, 0x1234, true);      // produit
  v.setUint32(8, 22675, true);       // période d'échantillon, en nanosecondes
  v.setUint32(12, 64, true);         // note racine
  v.setUint32(20, 25, true);         // format SMPTE
  v.setUint32(24, 0x01020304, true); // décalage SMPTE
  v.setUint32(28, 1, true);          // une boucle
  v.setUint32(32, 8, true);          // huit octets propres au fabricant
  v.setUint32(44, 100, true);        // début de la boucle
  v.setUint32(48, 900, true);        // fin de la boucle
  d.set(latin("VENDOR!!"), 60);
  return bloc("smpl", d);
}

function cue(): Uint8Array {
  const d = new Uint8Array(4 + 24);
  const v = new DataView(d.buffer);
  v.setUint32(0, 1, true); v.setUint32(4, 1, true);
  d.set(latin("data"), 12);
  v.setUint32(24, 100, true);
  return bloc("cue ", d);
}

function inst(): Uint8Array {
  return bloc("inst", Uint8Array.from([64, 0, 0, 0, 127, 1, 127]));
}

function acid(): Uint8Array {
  const d = new Uint8Array(24);
  const v = new DataView(d.buffer);
  v.setUint32(0, 2, true); v.setUint16(4, 64, true); v.setUint32(12, 4, true);
  v.setUint16(16, 4, true); v.setUint16(18, 4, true); v.setFloat32(20, 120, true);
  return bloc("acid", d);
}

function plst(): Uint8Array {
  return bloc("plst", concat(u32(1), u32(1), u32(800), u32(1)));
}

/** Les blocs ajoutés devant `data`, puis derrière les blocs de l'export, puis après la fin du RIFF. */
function blocsAjoutes() {
  const avant = [
    bloc("LIST", concat(latin("INFO"), sous("INAM", "Prise du matin"), sous("IART", "Quelqu'un"),
      sous("ISFT", "Enregistreur 2.1"), sous("ICMT", "Chez Paul"))),
    cue(), smpl(), inst(), acid(), plst(),
    bloc("JUNK", concat(latin("ancien contenu"), new Uint8Array(14))),
    bloc("PAD ", new Uint8Array(6)), bloc("FLLR", new Uint8Array(4)),
    bloc("_PMX", enc.encode("<x:xmpmeta><dc:creator>Quelqu'un</dc:creator></x:xmpmeta>")),
    bloc("cart", concat(latin("0101Titre de cart"), new Uint8Array(111))),
    bloc("DISP", concat(u32(1), enc.encode("Titre affiché\0"))),
    bloc("PEAK", new Uint8Array(24).fill(7)),
    bloc("umid", new Uint8Array(64).fill(9)),
  ];
  const apres = [
    bloc("LIST", concat(latin("adtl"), bloc("labl", concat(u32(1), latin("Refrain\0"))),
      bloc("note", concat(u32(1), latin("a couper\0"))))),
    bloc("axml", enc.encode("<ebuCoreMain><title>Prise</title></ebuCoreMain>")),
    bloc("chna", new Uint8Array(44).fill(3)),
    bloc("CDif", new Uint8Array(68).fill(5)),
  ];
  const queue = concat(latin("TAGTitre v1"), new Uint8Array(117));
  return { avant, apres, queue };
}

/** Le WAV exporté, les blocs ajoutés devant `data` et après le dernier bloc, l'ID3v1 hors du RIFF. */
function recomposer(wav: Uint8Array): Uint8Array {
  const { avant, apres, queue } = blocsAjoutes();
  const morceaux: Uint8Array[] = [];
  for (const b of blocsRiff(wav)) {
    if (b.id === "data") morceaux.push(...avant);
    morceaux.push(wav.subarray(b.debut - 8, b.debut + b.taille + (b.taille % 2)));
  }
  const corps = concat(latin("WAVE"), ...morceaux, ...apres);
  return concat(latin("RIFF"), u32(corps.length), corps, queue);
}

function contenu(o: Uint8Array, id: string): Uint8Array {
  const b = blocsRiff(o).find((x) => x.id === id);
  if (!b) throw new Error(`bloc ${id} absent`);
  return o.subarray(b.debut, b.debut + b.taille);
}

const memes = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));
const contient = (o: Uint8Array, texte: string) => Buffer.from(o).indexOf(Buffer.from(enc.encode(texte))) >= 0;

const TEXTES_PLANTES = [
  "Prise du matin", "Chez Paul", "Enregistreur 2.1", "Refrain", "VENDOR!!", "ancien contenu",
  "x:xmpmeta", "Titre de cart", "ebuCoreMain", "Titre v1", "quelqu-un", "BWFXML", "Titre affich",
];

describe("effacer les métadonnées d'un WAV", () => {
  it("ne garde que fmt, fact et data, et le son reste le même octet pour octet", async () => {
    const exporte = await wavExporte();
    const source = recomposer(exporte);
    const r = await effacerMetadonneesAudio(source);
    expect(r.format).toBe("WAV");
    expect(blocsRiff(r.octets).map((b) => b.id)).toEqual(["fmt ", "fact", "data"]);
    for (const id of ["fmt ", "fact", "data"]) expect(memes(contenu(r.octets, id), contenu(exporte, id)), id).toBe(true);
    for (const texte of TEXTES_PLANTES) {
      expect(contient(source, texte), `témoin : ${texte}`).toBe(true);
      expect(contient(r.octets, texte), texte).toBe(false);
    }
  });

  it("nomme chaque bloc retiré, et leurs tailles font exactement ce que le fichier a perdu", async () => {
    const source = recomposer(await wavExporte());
    const r = await effacerMetadonneesAudio(source);
    expect(r.retraits.map((x) => x.bloc).sort()).toEqual([
      "#fin", "CDif", "DISP", "FLLR", "JUNK", "LIST/INFO", "LIST/INFO", "LIST/adtl", "PAD", "PEAK",
      "_PMX", "acid", "axml", "bext", "cart", "chna", "cue", "iXML", "id3", "inst", "plst", "smpl", "umid",
    ]);
    expect(r.retraits.every((x) => !x.partiel)).toBe(true);
    expect(r.retraits.reduce((n, x) => n + x.octets, 0)).toBe(source.length - r.octets.length);
  });

  it("« Métadonnées audio » ne lit plus aucune étiquette, et la description du flux reste", async () => {
    const source = recomposer(await wavExporte());
    const avant = await lireMetadonneesAudio(source);
    expect(avant.etiquettes.length).toBeGreaterThan(10);
    const apres = await lireMetadonneesAudio((await effacerMetadonneesAudio(source)).octets);
    expect(apres.etiquettes).toEqual([]);
    expect(apres.technique.map((t) => t.cle)).toEqual(["format", "encodage", "frequence", "canaux", "profondeur", "duree", "debit"]);
    expect(apres.technique).toEqual(avant.technique.filter((t) => t.cle !== "etiquette"));
  });

  it("le graphe embarqué par l'export ne se relit plus, ni la note racine du bloc smpl", async () => {
    const source = recomposer(await wavExporte());
    expect(extraireGrapheWav(source.slice().buffer)).toContain("quelqu-un");
    expect(racineDuWav(source)).toBe(64);
    const r = await effacerMetadonneesAudio(source);
    expect(extraireGrapheWav(r.octets.slice().buffer)).toBeNull();
    expect(racineDuWav(r.octets)).toBeNull();
  });

  it("garde les repères et les boucles sur demande, sans le fabricant ni ses données propres", async () => {
    const source = recomposer(await wavExporte());
    const r = await effacerMetadonneesAudio(source, { garderReperes: true });
    expect(blocsRiff(r.octets).map((b) => b.id)).toEqual(["fmt ", "fact", "cue ", "smpl", "inst", "acid", "plst", "data"]);
    for (const id of ["cue ", "inst", "acid", "plst"]) {
      expect(memes(contenu(r.octets, id), contenu(source.subarray(0, source.length - 128), id)), id).toBe(true);
    }
    const s = contenu(r.octets, "smpl");
    const v = new DataView(s.buffer, s.byteOffset, s.byteLength);
    expect(s.length).toBe(36 + 24);
    expect([v.getUint32(0, true), v.getUint32(4, true), v.getUint32(32, true)]).toEqual([0, 0, 0]);
    expect([v.getUint32(12, true), v.getUint32(28, true), v.getUint32(44, true), v.getUint32(48, true)]).toEqual([64, 1, 100, 900]);
    expect(racineDuWav(r.octets)).toBe(64);
    expect(r.retraits.find((x) => x.bloc === "smpl")).toEqual({ bloc: "smpl", octets: 13, partiel: true });
    expect(r.retraits.some((x) => x.bloc === "LIST/adtl")).toBe(true);
    expect(contient(r.octets, "VENDOR!!")).toBe(false);
  });

  it("un second effacement ne retire plus rien et rend les mêmes octets", async () => {
    const une = await effacerMetadonneesAudio(recomposer(await wavExporte()), { garderReperes: true });
    const deux = await effacerMetadonneesAudio(une.octets, { garderReperes: true });
    expect(deux.retraits).toEqual([]);
    expect(memes(deux.octets, une.octets)).toBe(true);
  });
});

describe("les formes de WAV moins courantes", () => {
  it("un RF64 garde son en-tête, son ds64 mis à la nouvelle taille, et son son", async () => {
    const son = Uint8Array.from({ length: 400 }, (_, i) => (i * 13) & 255);
    const ds64 = new Uint8Array(28);
    const v = new DataView(ds64.buffer);
    v.setUint32(8, son.length, true);
    v.setUint32(16, son.length / 2, true);
    const corps = concat(latin("WAVE"), bloc("ds64", ds64), bloc("fmt ", fmt16()),
      latin("data"), u32(0xffffffff), son, bloc("LIST", concat(latin("INFO"), sous("INAM", "Titre RF64"))));
    const source = concat(latin("RF64"), u32(0xffffffff), corps);
    new DataView(source.buffer).setUint32(20, source.length - 8, true);
    const r = await effacerMetadonneesAudio(source);
    const o = r.octets;
    const w = new DataView(o.buffer, o.byteOffset, o.byteLength);
    expect(o.length).toBe(12 + 36 + 24 + 8 + son.length);
    expect(String.fromCharCode(...o.subarray(0, 4))).toBe("RF64");
    expect(w.getUint32(4, true)).toBe(0xffffffff);
    expect(w.getUint32(20, true)).toBe(o.length - 8);
    expect(w.getUint32(28, true)).toBe(son.length);
    expect(String.fromCharCode(...o.subarray(72, 76))).toBe("data");
    expect(w.getUint32(76, true)).toBe(0xffffffff);
    expect(memes(o.subarray(80), son)).toBe(true);
    expect(r.retraits).toEqual([{ bloc: "LIST/INFO", octets: 8 + 4 + 8 + 12 }]);
    expect((await lireMetadonneesAudio(o)).etiquettes).toEqual([]);
  });

  it("des données de taille impaire gardent leur octet de bourrage, même en fin de fichier", async () => {
    const son = Uint8Array.from({ length: 101 }, (_, i) => 255 - i);
    const corps = concat(latin("WAVE"), bloc("fmt ", fmt16()), bloc("data", son), bloc("LIST", concat(latin("INFO"), sous("IART", "X"))));
    const r = await effacerMetadonneesAudio(concat(latin("RIFF"), u32(corps.length), corps));
    expect(blocsRiff(r.octets).map((b) => b.id)).toEqual(["fmt ", "data"]);
    expect(r.octets.length).toBe(12 + 24 + 8 + 102);
    expect(memes(contenu(r.octets, "data"), son)).toBe(true);
  });

  it("des données coupées avant leur taille déclarée sont gardées telles qu'elles sont", async () => {
    const son = Uint8Array.from({ length: 100 }, (_, i) => i);
    const corps = concat(latin("WAVE"), bloc("fmt ", fmt16()), bloc("LIST", concat(latin("INFO"), sous("IART", "X"))),
      latin("data"), u32(1000), son);
    const r = await effacerMetadonneesAudio(concat(latin("RIFF"), u32(corps.length), corps));
    expect(blocsRiff(r.octets).map((b) => b.id)).toEqual(["fmt ", "data"]);
    expect(memes(contenu(r.octets, "data"), son)).toBe(true);
  });

  it("refuse un format qu'il ne sait pas lire, par une erreur qui le dit", async () => {
    const refus = async (o: Uint8Array) => {
      try { await effacerMetadonneesAudio(o); } catch (e) { return e instanceof ErreurMetadonnees ? e.code : String(e); }
      return "accepté";
    };
    const remplissage = new Uint8Array(64);
    expect(await refus(concat(latin("fLaC"), remplissage))).toBe("format");
    expect(await refus(concat(latin("OggS"), remplissage))).toBe("format");
    expect(await refus(concat(latin("FORM"), u32(64), latin("AIFF"), remplissage))).toBe("format");
    expect(await refus(latin("RIFF"))).toBe("tronque");
    const sansFmt = concat(latin("WAVE"), bloc("data", new Uint8Array(8)));
    expect(await refus(concat(latin("RIFF"), u32(sansFmt.length), sansFmt))).toBe("wav");
  });
});

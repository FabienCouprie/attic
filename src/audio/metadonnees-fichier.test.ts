// audio/metadonnees-fichier.test.ts — Ce que le lecteur rend d'un WAV et d'un MP3, et ce qu'il refuse.
//
// Les témoins sont fabriqués octet par octet ici : aucune dépendance, aucun modèle, et chaque taille
// de bloc est connue du test. On éprouve les champs que le fichier porte, pas ceux qu'il ne porte
// pas, et on vérifie qu'un fichier abîmé échoue sans boucler.
import { describe, expect, it } from "vitest";
import { ErreurMetadonnees, lireMetadonneesAudio, type MetadonneesAudio } from "./metadonnees-fichier";
import { blocBext } from "./bext";

const enc = new TextEncoder();

function concat(...parties: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parties.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const partie of parties) { out.set(partie, p); p += partie.length; }
  return out;
}

function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function blocWav(id: string, contenu: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + contenu.length + (contenu.length % 2));
  out.set(ascii(id), 0);
  new DataView(out.buffer).setUint32(4, contenu.length, true);
  out.set(contenu, 8);
  return out;
}

function wav(blocs: [string, Uint8Array][]): Uint8Array {
  const corps = concat(...blocs.map(([id, c]) => blocWav(id, c)));
  const out = new Uint8Array(12 + corps.length);
  out.set(ascii("RIFF"), 0);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  out.set(ascii("WAVE"), 8);
  out.set(corps, 12);
  return out;
}

function fmtWav(canaux = 1, freq = 8000, bits = 16, format = 1): Uint8Array {
  const d = new Uint8Array(16);
  const v = new DataView(d.buffer);
  v.setUint16(0, format, true);
  v.setUint16(2, canaux, true);
  v.setUint32(4, freq, true);
  v.setUint32(8, (freq * canaux * bits) / 8, true);
  v.setUint16(12, (canaux * bits) / 8, true);
  v.setUint16(14, bits, true);
  return d;
}

function info(entrees: Record<string, string>): Uint8Array {
  const sous = Object.entries(entrees).map(([id, texte]) => {
    const t = enc.encode(texte);
    return blocWav(id, concat(t, new Uint8Array([0])));
  });
  return concat(enc.encode("INFO"), ...sous);
}

function synchsafe(n: number): number[] {
  return [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];
}

function trameId3(id: string, contenu: Uint8Array, version: number): Uint8Array {
  if (version === 2) {
    const out = new Uint8Array(6 + contenu.length);
    out.set(ascii(id), 0);
    out[3] = (contenu.length >> 16) & 0xff; out[4] = (contenu.length >> 8) & 0xff; out[5] = contenu.length & 0xff;
    out.set(contenu, 6);
    return out;
  }
  const out = new Uint8Array(10 + contenu.length);
  out.set(ascii(id), 0);
  if (version === 4) out.set(synchsafe(contenu.length), 4);
  else new DataView(out.buffer).setUint32(4, contenu.length, false);
  out.set(contenu, 10);
  return out;
}

function texteId3(texte: string, encodage: 0 | 3 = 3): Uint8Array {
  const octets = enc.encode(texte);
  return concat(new Uint8Array([encodage]), octets);
}

function id3v2(version: number, trames: [string, Uint8Array][]): Uint8Array {
  const corps = concat(...trames.map(([id, c]) => trameId3(id, c, version)));
  const out = new Uint8Array(10 + corps.length);
  out.set(ascii("ID3"), 0);
  out[3] = version; out[4] = 0; out[5] = 0;
  out.set(synchsafe(corps.length), 6);
  out.set(corps, 10);
  return out;
}

function xing(octets: Uint8Array, frames: number, bytes: number): Uint8Array {
  const copie = octets.slice();
  const dv = new DataView(copie.buffer);
  const x = 4 + 32; // MPEG-1 stéréo : 32 octets de side information
  copie.set(ascii("Xing"), x);
  dv.setUint32(x + 4, 3, false);
  dv.setUint32(x + 8, frames, false);
  dv.setUint32(x + 12, bytes, false);
  return copie;
}

function trameMpeg1L3(): Uint8Array {
  const longueur = Math.floor((144 * 128 * 1000) / 44100);
  const f = new Uint8Array(longueur);
  f.set([0xff, 0xfb, 0x90, 0x00]);
  return f;
}

function champ(metadonnees: MetadonneesAudio, cle: string): string | undefined {
  return [...metadonnees.technique, ...metadonnees.etiquettes].find((r) => r.cle === cle)?.valeur;
}

describe("les métadonnées d'un WAV", () => {
  const wavComplet = wav([
    ["fmt ", fmtWav()],
    ["LIST", info({ INAM: "Prise", IART: "Fabien", IPRD: "Album", ICRD: "2026", IGNR: "Ambiance", ICMT: "Commentaire", ISFT: "Attic", IGRF: '{"nodes":[]}' })],
    ["bext", blocBext({ description: "Prise de terrain", origine: "Enregistreur", referenceOrigine: "REF-7", horodatage: new Date(2026, 11, 15, 10, 30, 0) }).subarray(8)],
    ["iXML", enc.encode("<BWFXML><NOTE>Attic 5 · test</NOTE><FILE_UID>abc</FILE_UID><TRACK_LIST><TRACK><NAME>M</NAME></TRACK></TRACK_LIST></BWFXML>")],
    ["data", new Uint8Array(16000)],
    ["id3 ", id3v2(4, [["TIT2", texteId3("Titre étiquette")], ["TSSE", texteId3("Attic 5.1")]])],
  ]);

  it("lit le flux, les blocs d'information, bext, iXML et l'étiquette ID3", async () => {
    const m = await lireMetadonneesAudio(wavComplet);
    expect(m.format).toBe("WAV");
    expect(champ(m, "encodage")).toBe("PCM");
    expect(champ(m, "frequence")).toBe("8000 Hz");
    expect(champ(m, "canaux")).toBe("1");
    expect(champ(m, "profondeur")).toBe("16 bits");
    expect(champ(m, "duree")).toBe("1.000 s");
    expect(champ(m, "debit")).toBe("128.0 kbit/s");
    expect(champ(m, "etiquette")).toBe("ID3v2.4");
    expect(champ(m, "titre")).toBe("Titre étiquette");
    expect(champ(m, "artiste")).toBe("Fabien");
    expect(champ(m, "album")).toBe("Album");
    expect(champ(m, "annee")).toBe("2026");
    expect(champ(m, "genre")).toBe("Ambiance");
    expect(champ(m, "commentaire")).toBe("Commentaire");
    expect(champ(m, "logiciel")).toBe("Attic 5.1");
    expect(champ(m, "description")).toBe("Prise de terrain");
    expect(champ(m, "origine")).toBe("Enregistreur");
    expect(champ(m, "referenceOrigine")).toBe("REF-7");
    expect(champ(m, "dateOrigine")).toBe("2026-12-15");
    expect(champ(m, "heureOrigine")).toBe("10:30:00");
    expect(champ(m, "note")).toBe("Attic 5 · test");
    expect(champ(m, "uid")).toBe("abc");
    expect(champ(m, "pistes")).toBe("M");
    expect(m.etiquettes.some((r) => r.cle === "info.IGRF")).toBe(false);
  });

  const enBlob = (u: Uint8Array) => new Blob([u.slice().buffer as ArrayBuffer], { type: "audio/wav" });

  it("donne le même résultat depuis un Blob que depuis ses octets", async () => {
    const a = await lireMetadonneesAudio(wavComplet);
    const b = await lireMetadonneesAudio(enBlob(wavComplet));
    expect(b).toEqual(a);
  });

  it("extrait le texte iXML en écartant les balises imbriquées", async () => {
    const octets = wav([
      ["fmt ", fmtWav()],
      ["iXML", enc.encode("<BWFXML><NOTE>prise <b>importante</b> du soir</NOTE></BWFXML>")],
    ]);
    const m = await lireMetadonneesAudio(octets);
    expect(champ(m, "note")).toBe("prise importante du soir");
  });

  it("refuse un WAV sans bloc fmt et ne boucle pas sur une taille aberrante", async () => {
    const sansFmt = wav([["data", new Uint8Array(4)]]);
    await expect(lireMetadonneesAudio(sansFmt)).rejects.toMatchObject({ code: "wav" });
    const tronque = wav([["fmt ", fmtWav()], ["data", new Uint8Array(4)]]);
    new DataView(tronque.buffer).setUint32(12 + 8 + 16 + 4, 0xfffffff0, true);
    const lu = await lireMetadonneesAudio(tronque);
    expect(champ(lu, "duree")).toBe("0.000 s");
    expect(() => new ErreurMetadonnees("format")).not.toThrow();
  });
});

describe("les métadonnées d'un MP3", () => {
  const txxxIxml = concat(new Uint8Array([3]), enc.encode("iXML"), new Uint8Array([0]), enc.encode("<BWFXML><NOTE>depuis MP3</NOTE></BWFXML>"));
  const comm = concat(new Uint8Array([3]), ascii("eng"), new Uint8Array([0]), enc.encode("Une prise"));
  const apic = concat(new Uint8Array([0]), ascii("image/jpeg"), new Uint8Array([0, 3, 0, 0xff, 0xd8]));

  it("lit ID3v2.4, les trames TXXX et APIC, et les caractéristiques de la trame MPEG", async () => {
    const tag = id3v2(4, [
      ["TIT2", texteId3("Chanson")],
      ["TPE1", texteId3("Artiste")],
      ["TALB", texteId3("Album")],
      ["TDRC", texteId3("2025")],
      ["TCON", texteId3("Pop")],
      ["TRCK", texteId3("3/12")],
      ["COMM", comm],
      ["TXXX", txxxIxml],
      ["APIC", apic],
    ]);
    const octets = concat(tag, trameMpeg1L3(), trameMpeg1L3());
    const m = await lireMetadonneesAudio(new File([octets.slice().buffer as ArrayBuffer], "chanson.mp3", { type: "audio/mpeg" }));
    expect(m.format).toBe("MP3");
    expect(champ(m, "encodage")).toBe("MPEG-1 Layer III");
    expect(champ(m, "frequence")).toBe("44100 Hz");
    expect(champ(m, "canaux")).toBe("2");
    expect(champ(m, "debit")).toBe("128 kbit/s");
    expect(champ(m, "etiquette")).toBe("ID3v2.4");
    expect(champ(m, "titre")).toBe("Chanson");
    expect(champ(m, "artiste")).toBe("Artiste");
    expect(champ(m, "album")).toBe("Album");
    expect(champ(m, "annee")).toBe("2025");
    expect(champ(m, "genre")).toBe("Pop");
    expect(champ(m, "piste")).toBe("3/12");
    expect(champ(m, "commentaire")).toBe("Une prise");
    expect(champ(m, "note")).toBe("depuis MP3");
    expect(champ(m, "pochette")).toBe("image/jpeg (type 3)");
    expect(champ(m, "duree")).toBe("0.052 s");
  });

  it("lit l'en-tête Xing pour une durée en VBR", async () => {
    const trame = xing(trameMpeg1L3(), 100, 41700);
    const octets = concat(trame, trame.slice());
    const m = await lireMetadonneesAudio(octets);
    expect(champ(m, "duree")).toBe("2.612 s");
    expect(champ(m, "debitMoyen")).toBe("128 kbit/s");
  });

  it("lit ID3v2.3 en UTF-16 et ID3v2.2 à trames de trois lettres", async () => {
    const texte = "Été";
    const utf16 = new Uint8Array(1 + 2 + texte.length * 2);
    utf16[0] = 1; utf16[1] = 0xff; utf16[2] = 0xfe;
    for (let i = 0; i < texte.length; i++) {
      const c = texte.charCodeAt(i);
      utf16[3 + i * 2] = c & 0xff; utf16[4 + i * 2] = c >> 8;
    }
    const v23 = concat(id3v2(3, [["TIT2", utf16]]), trameMpeg1L3(), trameMpeg1L3());
    expect(champ(await lireMetadonneesAudio(v23), "titre")).toBe("Été");
    const v22 = concat(id3v2(2, [["TT2", texteId3("Court")], ["TP1", texteId3("Auteur")]]), trameMpeg1L3(), trameMpeg1L3());
    const m = await lireMetadonneesAudio(v22);
    expect(champ(m, "etiquette")).toBe("ID3v2.2");
    expect(champ(m, "titre")).toBe("Court");
    expect(champ(m, "artiste")).toBe("Auteur");
  });

  it("reprend l'ID3v1 en dernier recours, y compris la piste dans le commentaire", async () => {
    const v1 = new Uint8Array(128);
    v1.set(ascii("TAG"), 0);
    v1.set(ascii("Titre v1"), 3);
    v1.set(ascii("Artiste v1"), 33);
    v1[127] = 17; // Rock dans la table ID3v1
    v1[125] = 0; v1[126] = 7;
    const octets = concat(trameMpeg1L3(), trameMpeg1L3(), v1);
    const m = await lireMetadonneesAudio(octets);
    expect(champ(m, "etiquette")).toBe("ID3v1");
    expect(champ(m, "titre")).toBe("Titre v1");
    expect(champ(m, "artiste")).toBe("Artiste v1");
    expect(champ(m, "genre")).toBe("Rock");
    expect(champ(m, "piste")).toBe("7");
  });
});

describe("ce que le lecteur refuse", () => {
  it("refuse un format étranger et un fichier trop court", async () => {
    await expect(lireMetadonneesAudio(enc.encode("fLaC\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000"))).rejects.toMatchObject({ code: "format" });
    await expect(lireMetadonneesAudio(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: "tronque" });
  });

  it("refuse une étiquette ID3 sans aucune trame audio", async () => {
    const tag = id3v2(4, [["TIT2", texteId3("Sans son")]]);
    await expect(lireMetadonneesAudio(tag)).rejects.toMatchObject({ code: "mp3" });
  });
});

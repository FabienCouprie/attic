// audio/ecrire-metadonnees.test.ts — L'écriture des métadonnées dans un WAV ou un MP3, audio intact.
import { describe, expect, it } from "vitest";

import { blocBext } from "./bext";
import { ecrireMetadonneesAudio } from "./ecrire-metadonnees";
import { lireTagId3 } from "./ecrire-metadonnees-id3";
import { ecrireMetadonneesWav } from "./ecrire-metadonnees-wav";
import { etiquetteId3 } from "./metadonnees";
import { ErreurMetadonnees, lireMetadonneesAudio, type MetadonneesAudio } from "./metadonnees-fichier";
import { lireChampsMetadonnees } from "./metadonnees-champs";

const enc = new TextEncoder();

function concat(...parties: Uint8Array[]): Uint8Array {
  const total = parties.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const partie of parties) { out.set(partie, p); p += partie.length; }
  return out;
}

function bloc(id: string, donnees: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + donnees.length + (donnees.length % 2));
  for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, donnees.length, true);
  out.set(donnees, 8);
  return out;
}

function sousInfo(id: string, texte: string): Uint8Array {
  const octets = enc.encode(texte);
  const donnees = new Uint8Array(octets.length + 1);
  donnees.set(octets);
  return bloc(id, donnees);
}

function assemblerOeuvre(octets: Uint8Array): Uint8Array {
  const v = new DataView(octets.buffer);
  if (String.fromCharCode(...octets.subarray(0, 4)) !== "RIFF") return octets;
  const morceaux: Uint8Array[] = [];
  let p = 12;
  while (p + 8 <= octets.length) {
    const taille = v.getUint32(p + 4, true);
    morceaux.push(octets.subarray(p, p + 8 + taille + (taille % 2)));
    p += 8 + taille + (taille % 2);
  }
  return concat(octets.subarray(0, 12), ...morceaux);
}

function wavDepuisBlocs(...blocs: Uint8Array[]): Uint8Array {
  const fmt = new Uint8Array(16);
  const v = new DataView(fmt.buffer);
  v.setUint16(0, 1, true); v.setUint16(2, 1, true); v.setUint32(4, 8000, true);
  v.setUint32(8, 16000, true); v.setUint16(12, 2, true); v.setUint16(14, 16, true);
  return assemblerOeuvre(concat(
    enc.encode("RIFF"), new Uint8Array(4), enc.encode("WAVE"),
    bloc("fmt ", fmt), ...blocs,
  ));
}

const COUVERTURE_WAV = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function wavRempli(): { octets: Uint8Array; audio: Uint8Array; junk: Uint8Array; ixml: Uint8Array } {
  const audio = Uint8Array.from({ length: 320 }, (_, i) => (i * 7) & 255);
  const junk = Uint8Array.from({ length: 5 }, (_, i) => 40 + i);
  const ixml = enc.encode("<BWFXML><SCENE>Prise</SCENE></BWFXML>");
  const info = concat(enc.encode("INFO"),
    sousInfo("INAM", "Ancien titre"), sousInfo("IART", "Ancien artiste"),
    sousInfo("IGNR", "Jazz"), sousInfo("ICMT", "Ancien commentaire"),
    sousInfo("IGRF", "{\"x\":1}"));
  const bext = blocBext({
    description: "Ancienne description", origine: "Origine gardee", referenceOrigine: "Ref-gardee",
    horodatage: new Date(2020, 0, 2, 3, 4, 5), historique: "A=PCM\r\n",
  });
  const etiquette = etiquetteId3({
    titre: "Ancien titre",
    pochette: { mime: "image/png", octets: COUVERTURE_WAV },
  });
  const octets = wavDepuisBlocs(
    bloc("JUNK", junk), bloc("LIST", info), bext, bloc("data", audio),
    bloc("iXML", ixml), bloc("id3 ", etiquette),
  );
  return { octets, audio, junk, ixml };
}

function champ(m: MetadonneesAudio, cle: string): string | undefined {
  return [...m.technique, ...m.etiquettes].find((r) => r.cle === cle)?.valeur;
}

function blocsDe(octets: Uint8Array): { id: string; donnees: Uint8Array }[] {
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  const out: { id: string; donnees: Uint8Array }[] = [];
  let p = 12;
  while (p + 8 <= octets.length) {
    const id = String.fromCharCode(...octets.subarray(p, p + 4));
    const taille = v.getUint32(p + 4, true);
    out.push({ id, donnees: octets.subarray(p + 8, p + 8 + taille) });
    p += 8 + taille + (taille % 2);
  }
  return out;
}

function memeOctets(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// ── MP3 de test ──────────────────────────────────────────────────────────────────────────────

const synch = (n: number) => [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];

function trameV24(id: string, contenu: Uint8Array): Uint8Array {
  const out = new Uint8Array(10 + contenu.length);
  for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
  out.set(synch(contenu.length), 4);
  out.set(contenu, 10);
  return out;
}

function texteId3(texte: string): Uint8Array {
  return concat(new Uint8Array([3]), enc.encode(texte));
}

function tagV24(...trames: Uint8Array[]): Uint8Array {
  const corps = concat(...trames);
  const out = new Uint8Array(10 + corps.length);
  out.set([0x49, 0x44, 0x33, 4, 0, 0], 0);
  out.set(synch(corps.length), 6);
  out.set(corps, 10);
  return out;
}

const IMAGE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7, 6]);
const APIC = trameV24("APIC", concat(new Uint8Array([0]), enc.encode("image/png"), new Uint8Array([0, 3, 0]), IMAGE));
const TXXX = trameV24("TXXX", concat(new Uint8Array([3]), enc.encode("MonChamp"), new Uint8Array([0]), enc.encode("Valeur gardée")));

function mp3DeTest(): { octets: Uint8Array; audio: Uint8Array; tag: Uint8Array } {
  const tag = tagV24(
    trameV24("TIT2", texteId3("Ancien titre")), trameV24("TPE1", texteId3("Ancien artiste")),
    trameV24("TCON", texteId3("Jazz")), APIC, TXXX,
  );
  const audio = new Uint8Array(417);
  audio.set([0xff, 0xfb, 0x90, 0x00], 0);
  const v1 = new Uint8Array(128);
  v1.set(enc.encode("TAG"), 0);
  v1.set(enc.encode("Titre v1"), 3);
  return { octets: concat(tag, audio, v1), audio, tag };
}

describe("la lecture du texte des métadonnées", () => {
  it("reconnaît les libellés des deux langues et ignore le technique, l'inconnu et le vide", () => {
    const lus = lireChampsMetadonnees([
      "Titre : Éte", "Artist : Fabien", "Fréquence : 8000 Hz", "Format : WAV",
      "Inconnu : chose", "Commentaire :   ", "ALBUM : Un", "Album : Deux",
    ].join("\n"));
    expect(Object.fromEntries(lus)).toEqual({ titre: "Éte", artiste: "Fabien", album: "Deux" });
    expect(lireChampsMetadonnees("Rien\nTitre sans deux-points").size).toBe(0);
  });

  it("écrit un champ dans un WAV sans toucher à l'audio, aux blocs inconnus ni à la pochette", async () => {
    const base = wavRempli();
    const texte = [
      "Titre : Nouveau titre", "Artiste : Nouvel artiste", "Album : Nouvel album",
      "Année : 2026", "Disque : 2/3", "Commentaire : Bonjour",
      "Description : Nouvelle description", "BPM : 120",
    ].join("\n");
    const r = await ecrireMetadonneesAudio(base.octets, texte);
    expect(r.format).toBe("WAV");
    expect(r.champs).toEqual(["titre", "artiste", "album", "annee", "disque", "commentaire", "bpm", "description"]);

    const m = await lireMetadonneesAudio(r.octets);
    expect(champ(m, "titre")).toBe("Nouveau titre");
    expect(champ(m, "artiste")).toBe("Nouvel artiste");
    expect(champ(m, "album")).toBe("Nouvel album");
    expect(champ(m, "annee")).toBe("2026");
    expect(champ(m, "disque")).toBe("2/3");
    expect(champ(m, "commentaire")).toBe("Bonjour");
    expect(champ(m, "bpm")).toBe("120");
    expect(champ(m, "description")).toBe("Nouvelle description");
    // Les champs absents du texte sont conservés, ainsi que les blocs qui les portent.
    expect(champ(m, "genre")).toBe("Jazz");
    expect(champ(m, "origine")).toBe("Origine gardee");
    expect(champ(m, "referenceOrigine")).toBe("Ref-gardee");
    expect(champ(m, "dateOrigine")).toBe("2020-01-02");
    expect(champ(m, "heureOrigine")).toBe("03:04:05");
    expect(champ(m, "historique")).toBe("A=PCM");
    expect(champ(m, "pochette")).toBe("image/png (type 3)");
    expect(champ(m, "etiquette")).toBe("ID3v2.4");

    const avant = blocsDe(base.octets), apres = blocsDe(r.octets);
    const blocDe = (liste: typeof avant, id: string) => liste.find((b) => b.id === id)!.donnees;
    expect(memeOctets(blocDe(apres, "data"), base.audio)).toBe(true);
    expect(memeOctets(blocDe(apres, "fmt "), blocDe(avant, "fmt "))).toBe(true);
    expect(memeOctets(blocDe(apres, "JUNK"), base.junk)).toBe(true);
    expect(memeOctets(blocDe(apres, "iXML"), base.ixml)).toBe(true);
    expect(blocDe(apres, "id3 ").some((_, i) => i + COUVERTURE_WAV.length <= blocDe(apres, "id3 ").length
      && COUVERTURE_WAV.every((v, k) => blocDe(apres, "id3 ")[i + k] === v))).toBe(true);
    // Le graphe LIST/INFO est conservé lui aussi.
    const info = blocDe(apres, "LIST");
    expect(new TextDecoder().decode(info)).toContain("IGRF");
    expect(blocDe(apres, "bext").length).toBe(blocDe(avant, "bext").length);
  });

  it("crée les blocs manquants d'un WAV minimal et y range les champs ID3 et bext", async () => {
    const audio = Uint8Array.from({ length: 100 }, (_, i) => i);
    const base = wavDepuisBlocs(bloc("data", audio));
    const r = ecrireMetadonneesWav(base, lireChampsMetadonnees("Titre : Seul\nBPM : 120\nDescription : Prise"));
    const m = await lireMetadonneesAudio(r);
    expect(champ(m, "titre")).toBe("Seul");
    expect(champ(m, "bpm")).toBe("120");
    expect(champ(m, "description")).toBe("Prise");
    const blocs = blocsDe(r);
    expect(blocs.find((b) => b.id === "bext")).toBeDefined();
    expect(memeOctets(blocs.find((b) => b.id === "data")!.donnees, audio)).toBe(true);
    const ids = blocs.map((b) => b.id);
    expect(ids.indexOf("bext")).toBe(ids.indexOf("fmt ") + 1);
  });

  it("rend le fichier inchangé quand aucun champ reconnu ne suit le format", async () => {
    const base = wavRempli().octets;
    const r = await ecrireMetadonneesAudio(base, "Fréquence : 8000 Hz\nInconnu : x");
    expect(r.champs).toEqual([]);
    expect(r.octets).toBe(base);
  });

  it("refuse un fichier qui n'est ni un WAV ni un MP3", async () => {
    await expect(ecrireMetadonneesAudio(enc.encode("fLaC"), "Titre : x")).rejects.toBeInstanceOf(ErreurMetadonnees);
  });
});

describe("l'écriture des métadonnées dans un MP3", () => {
  it("remplace les trames des champs du texte et garde les autres, la pochette et l'ID3v1", async () => {
    const base = mp3DeTest();
    const r = await ecrireMetadonneesAudio(base.octets, [
      "Titre : Nouveau titre", "Artiste : Nouvel artiste", "Album : Nouvel album", "BPM : 120",
    ].join("\n"));
    expect(r.format).toBe("MP3");
    expect(r.champs).toEqual(["titre", "artiste", "album", "bpm"]);
    const m = await lireMetadonneesAudio(r.octets);
    expect(champ(m, "titre")).toBe("Nouveau titre");
    expect(champ(m, "artiste")).toBe("Nouvel artiste");
    expect(champ(m, "album")).toBe("Nouvel album");
    expect(champ(m, "bpm")).toBe("120");
    expect(champ(m, "genre")).toBe("Jazz");
    expect(champ(m, "pochette")).toBe("image/png (type 3)");
    expect(m.etiquettes.find((x) => x.cle === "txxx:MonChamp")?.valeur).toBe("Valeur gardée");
    // L'audio et l'ID3v1 final sont intacts, octet pour octet.
    expect(r.octets.slice(r.octets.length - 128).every((v, i) => v === base.octets[base.octets.length - 128 + i])).toBe(true);
    const lu = lireTagId3(r.octets)!;
    const audioApres = r.octets.subarray(lu.taille, r.octets.length - 128);
    expect(memeOctets(audioApres, base.audio)).toBe(true);
    const apic = lu.frames.find((f) => f.id === "APIC");
    expect(apic).toBeDefined();
    expect(apic!.contenu.some((_, i) => i + IMAGE.length <= apic!.contenu.length
      && IMAGE.every((v, k) => apic!.contenu[i + k] === v))).toBe(true);
  });

  it("ajoute une étiquette en tête d'un MP3 qui n'en avait pas, sans toucher aux trames audio", async () => {
    const audio = new Uint8Array(417);
    audio.set([0xff, 0xfb, 0x90, 0x00], 0);
    const r = await ecrireMetadonneesAudio(audio, "Titre : Ajouté\nGenre : Ambient");
    const m = await lireMetadonneesAudio(r.octets);
    expect(champ(m, "titre")).toBe("Ajouté");
    expect(champ(m, "genre")).toBe("Ambient");
    const lu = lireTagId3(r.octets)!;
    expect(memeOctets(r.octets.subarray(lu.taille), audio)).toBe(true);
  });

  it("ignore les champs qui n'ont pas de trame ID3, comme les champs bext", async () => {
    const base = mp3DeTest();
    const r = await ecrireMetadonneesAudio(base.octets, "Description : sans effet sur un MP3");
    expect(r.champs).toEqual([]);
    expect(r.octets).toBe(base.octets);
  });

  it("convertit une étiquette ID3v2.3 en 2.4 sans perdre ses trames", async () => {
    const contenu = texteId3("Titre 2.3");
    const trame = new Uint8Array(10 + contenu.length);
    trame.set(enc.encode("TIT2"), 0);
    new DataView(trame.buffer).setUint32(4, contenu.length, false);
    trame.set(contenu, 10);
    const tag = new Uint8Array(10 + trame.length);
    tag.set([0x49, 0x44, 0x33, 3, 0, 0], 0);
    tag.set(synch(trame.length), 6);
    tag.set(trame, 10);
    const audio = new Uint8Array(417);
    audio.set([0xff, 0xfb, 0x90, 0x00], 0);
    const r = await ecrireMetadonneesAudio(concat(tag, audio), "Titre : Titre 2.4");
    const m = await lireMetadonneesAudio(r.octets);
    expect(champ(m, "titre")).toBe("Titre 2.4");
    expect(champ(m, "etiquette")).toContain("ID3v2.4");
    const lu = lireTagId3(r.octets)!;
    expect(memeOctets(r.octets.subarray(lu.taille), audio)).toBe(true);
  });
});

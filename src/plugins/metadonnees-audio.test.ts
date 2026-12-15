// plugins/metadonnees-audio.test.ts — Le composant, son texte et ses refus.
import { describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { fiches, formaterMetadonnees } from "./metadonnees-audio";

const enc = new TextEncoder();
const fiche = fiches[0];

function bloc(id: string, contenu: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + contenu.length + (contenu.length % 2));
  out.set(enc.encode(id), 0);
  new DataView(out.buffer).setUint32(4, contenu.length, true);
  out.set(contenu, 8);
  return out;
}

function petitWav(): Uint8Array {
  const fmt = new Uint8Array(16);
  const v = new DataView(fmt.buffer);
  v.setUint16(0, 1, true); v.setUint16(2, 1, true); v.setUint32(4, 8000, true);
  v.setUint32(8, 16000, true); v.setUint16(12, 2, true); v.setUint16(14, 16, true);
  const info: number[] = [...enc.encode("INFO")];
  const sous = (id: string, texte: string) => {
    const b = enc.encode(texte);
    const c = new Uint8Array(8 + b.length + 1 + ((b.length + 1) % 2));
    c.set(enc.encode(id), 0);
    new DataView(c.buffer).setUint32(4, b.length + 1, true);
    c.set(b, 8);
    return c;
  };
  const i1 = sous("INAM", "Prise"), i2 = sous("IART", "Fabien");
  const list = new Uint8Array(info.length + i1.length + i2.length);
  list.set(info, 0); list.set(i1, info.length); list.set(i2, info.length + i1.length);
  const blocs = [bloc("fmt ", fmt), bloc("LIST", list), bloc("data", new Uint8Array(8000))];
  const total = 12 + blocs.reduce((n, b) => n + b.length, 0);
  const out = new Uint8Array(total);
  out.set(enc.encode("RIFF"), 0);
  new DataView(out.buffer).setUint32(4, total - 8, true);
  out.set(enc.encode("WAVE"), 8);
  let p = 12;
  for (const b of blocs) { out.set(b, p); p += b.length; }
  return out;
}

const fichier = (octets: Uint8Array, nom: string) =>
  new File([octets.slice().buffer as ArrayBuffer], nom, { type: "audio/wav" });

describe("le composant Métadonnées audio", () => {
  it("lit un WAV chargé et rend son texte", async () => {
    const r = await fiche.executer(ctxDEssai([], {}, {
      data: { ficheId: "metadonnees-audio", audioFichier: fichier(petitWav(), "prise.wav") },
    }) as never);
    expect(r.erreur).toBeUndefined();
    const texte = String(r.valeurs[0]);
    expect(texte).toContain("Format : WAV");
    expect(texte).toContain("Fréquence : 8000 Hz");
    expect(texte).toContain("Durée : 0.500 s");
    expect(texte).toContain("Titre : Prise");
    expect(texte).toContain("Artiste : Fabien");
    expect(r.message).toMatch(/^WAV : \d+ renseignement\(s\) lu\(s\)\.$/);
  });

  it("traduit les libellés en anglais", async () => {
    const { lireMetadonneesAudio } = await import("../audio/metadonnees-fichier");
    const m = await lireMetadonneesAudio(petitWav());
    const texte = formaterMetadonnees(m, "en");
    expect(texte).toContain("Format : WAV");
    expect(texte).toContain("Sample rate : 8000 Hz");
    expect(texte).toContain("Title : Prise");
    expect(texte).not.toContain("Fréquence :");
  });

  it("refuse sans fichier, et nomme un fichier perdu quand le projet en garde le chemin", async () => {
    const r = await fiche.executer(ctxDEssai([], {}, {
      data: { ficheId: "metadonnees-audio", parametres: {} },
    }) as never);
    expect(r.erreur).toBe(true);
    expect(r.message).toBe("Aucun fichier chargé.");
    expect(r.valeurs).toEqual([null]);
    const perdu = await fiche.executer(ctxDEssai([], { Chemin: "D:/sons/prise.wav" }, {
      data: { ficheId: "metadonnees-audio", audioNom: "prise.wav" },
    }) as never);
    expect(perdu.erreur).toBe(true);
    expect(perdu.message).toContain("D:/sons/prise.wav");
  });

  it("refuse un format étranger et un fichier abîmé", async () => {
    const etranger = await fiche.executer(ctxDEssai([], {}, {
      data: { ficheId: "metadonnees-audio", audioFichier: fichier(enc.encode("fLaC\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000"), "x.flac") },
    }) as never);
    expect(etranger.erreur).toBe(true);
    expect(etranger.message).toContain("seuls les fichiers WAV et MP3");
    const tronque = await fiche.executer(ctxDEssai([], {}, {
      data: { ficheId: "metadonnees-audio", audioFichier: fichier(new Uint8Array([1, 2, 3]), "court.wav") },
    }) as never);
    expect(tronque.erreur).toBe(true);
    expect(tronque.valeurs).toEqual([null]);
  });
});

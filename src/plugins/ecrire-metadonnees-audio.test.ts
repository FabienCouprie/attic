// plugins/ecrire-metadonnees-audio.test.ts — La fiche « Écrire les métadonnées » et ses refus.
import { describe, expect, it } from "vitest";

import { ctxDEssai } from "../core/contexte-essai";
import { lireMetadonneesAudio } from "../audio/metadonnees-fichier";
import { fiches } from "./ecrire-metadonnees-audio";

const enc = new TextEncoder();
const fiche = fiches.find((f) => f.id === "ecrire-metadonnees-audio")!;

function bloc(id: string, donnees: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + donnees.length + (donnees.length % 2));
  out.set(enc.encode(id), 0);
  new DataView(out.buffer).setUint32(4, donnees.length, true);
  out.set(donnees, 8);
  return out;
}

function petitWav(): Uint8Array {
  const fmt = new Uint8Array(16);
  const v = new DataView(fmt.buffer);
  v.setUint16(0, 1, true); v.setUint16(2, 1, true); v.setUint32(4, 8000, true);
  v.setUint32(8, 16000, true); v.setUint16(12, 2, true); v.setUint16(14, 16, true);
  const audio = new Uint8Array(160);
  for (let i = 0; i < audio.length; i++) audio[i] = i & 0xff;
  const elements = [bloc("fmt ", fmt), bloc("data", audio)];
  const total = 12 + elements.reduce((n, b) => n + b.length, 0);
  const out = new Uint8Array(total);
  out.set(enc.encode("RIFF"), 0);
  new DataView(out.buffer).setUint32(4, total - 8, true);
  out.set(enc.encode("WAVE"), 8);
  let p = 12;
  for (const b of elements) { out.set(b, p); p += b.length; }
  return out;
}

const fichier = (octets: Uint8Array, nom = "prise.wav") =>
  new File([octets.slice().buffer as ArrayBuffer], nom, { type: "audio/wav" });

const TAMPON_AUDIO = { marque: "audio" } as unknown as AudioBuffer;
let dernierDecode: Uint8Array | undefined;
const runtime = {
  sampleRate: 8000,
  decodeAudioData: async (ab: ArrayBuffer) => {
    dernierDecode = new Uint8Array(ab.slice(0));
    return TAMPON_AUDIO;
  },
} as unknown as AudioContext;

const lancer = (
  entrees: unknown[], data: Record<string, unknown>, reglages: Record<string, number | string> = {},
  ctx: AudioContext = runtime,
) =>
  fiche.executer!(ctxDEssai(entrees, reglages, { ficheId: fiche.id, data, runtime: ctx }) as never) as Promise<{
    valeurs: unknown[]; message?: string; erreur?: boolean; affichage?: { url?: string; nom?: string; octets?: number };
  }>;

const champ = (m: Awaited<ReturnType<typeof lireMetadonneesAudio>>, cle: string) =>
  [...m.technique, ...m.etiquettes].find((r) => r.cle === cle)?.valeur;

describe("Écrire les métadonnées", () => {
  it("porte le nom, les ports, la sortie Audio et le réglage caché du chemin", () => {
    expect(fiche.nom).toBe("Écrire les métadonnées");
    expect(fiche.nomEn).toBe("Write Metadata");
    expect(fiche.entrees.map((e) => e.type)).toEqual(["texte"]);
    expect(fiche.sorties.map((s) => s.type)).toEqual(["audio"]);
    expect(fiche.sorties[0].nom).toBe("Audio");
    expect(fiche.parametres.filter((p) => !p.hidden)).toEqual([]);
    expect(fiche.parametres.find((p) => p.nom === "Chemin")?.hidden).toBe(true);
    expect(fiche.jamaisCache).toBe(true);
  });

  it("écrit le texte reçu dans le WAV chargé, garde l'audio et rend son signal", async () => {
    const source = petitWav();
    dernierDecode = undefined;
    const r = await lancer(["Titre : Prise\nArtiste : Fabien"], { audioFichier: fichier(source) });
    expect(r.erreur).toBeUndefined();
    expect(r.valeurs[0]).toBe(TAMPON_AUDIO);
    const octets = dernierDecode!;
    const m = await lireMetadonneesAudio(octets);
    expect(champ(m, "titre")).toBe("Prise");
    expect(champ(m, "artiste")).toBe("Fabien");
    // Le bloc data est intact : on relit les blocs RIFF et on compare celui de l'original.
    const blocs = (o: Uint8Array) => {
      const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
      const trouves: { id: string; donnees: Uint8Array }[] = [];
      for (let p = 12; p + 8 <= o.length;) {
        const id = String.fromCharCode(...o.subarray(p, p + 4));
        const taille = v.getUint32(p + 4, true);
        trouves.push({ id, donnees: o.subarray(p + 8, p + 8 + taille) });
        p += 8 + taille + (taille % 2);
      }
      return trouves;
    };
    expect(blocs(octets).find((b) => b.id === "data")!.donnees).toEqual(blocs(source).find((b) => b.id === "data")!.donnees);
    expect(r.message).toBe("2 champ(s) écrit(s) dans WAV.");
    expect(r.affichage?.nom).toBe("prise.wav");
    expect(r.affichage?.octets).toBe(octets.length);
    expect(r.affichage?.url).toMatch(/^blob:/);
    if (r.affichage?.url) URL.revokeObjectURL(r.affichage.url);
  });

  it("rend le fichier inchangé si le texte ne porte aucun champ reconnu", async () => {
    const source = petitWav();
    dernierDecode = undefined;
    const r = await lancer(["Fréquence : 8000 Hz\nInconnu : x"], { audioFichier: fichier(source) });
    expect(r.erreur).toBeUndefined();
    expect(r.valeurs[0]).toBe(TAMPON_AUDIO);
    expect(dernierDecode).toEqual(source);
    expect(r.message).toBe("Aucun champ textuel reconnu : le fichier est rendu inchangé.");
    if (r.affichage?.url) URL.revokeObjectURL(r.affichage.url);
  });

  it("échoue proprement quand le son du fichier ne se décode pas", async () => {
    const runtimeMulet = {
      sampleRate: 8000,
      decodeAudioData: async () => { throw new Error("décodage impossible"); },
    } as unknown as AudioContext;
    const r = await lancer(["Titre : Prise"], { audioFichier: fichier(petitWav()) }, {}, runtimeMulet);
    expect(r.erreur).toBe(true);
    expect(r.message).toBe("Impossible de décoder l'audio de ce fichier.");
    expect(r.valeurs).toEqual([null]);
    expect(r.affichage).toBeUndefined();
  });

  it("refuse sans fichier, sans texte, sur un format étranger ou un fichier abîmé", async () => {
    const sansFichier = await lancer(["Titre : x"], {});
    expect(sansFichier.erreur).toBe(true);
    expect(sansFichier.message).toBe("Aucun fichier chargé.");
    expect(sansFichier.valeurs).toEqual([null]);

    const perdu = await lancer(["Titre : x"], { audioNom: "prise.wav" }, { Chemin: "D:/sons/prise.wav" });
    expect(perdu.erreur).toBe(true);
    expect(perdu.message).toContain("D:/sons/prise.wav");

    const sansTexte = await lancer([], { audioFichier: fichier(petitWav()) });
    expect(sansTexte.erreur).toBe(true);
    expect(sansTexte.message).toBe("Aucune métadonnée textuelle en entrée.");
    expect(sansTexte.valeurs).toEqual([null]);

    const etranger = await lancer(["Titre : x"], {
      audioFichier: new File([enc.encode("fLaC\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000")], "x.flac", { type: "audio/flac" }),
    });
    expect(etranger.erreur).toBe(true);
    expect(etranger.message).toContain("seuls les fichiers WAV et MP3");

    const court = await lancer(["Titre : x"], { audioFichier: new File([new Uint8Array([1, 2, 3])], "court.wav") });
    expect(court.erreur).toBe(true);
    expect(court.valeurs).toEqual([null]);
  });
});

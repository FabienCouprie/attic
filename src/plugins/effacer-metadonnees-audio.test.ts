// plugins/effacer-metadonnees-audio.test.ts — La fiche « Effacer les métadonnées », ses sorties et ses refus.
import { describe, expect, it } from "vitest";

import { ctxDEssai } from "../core/contexte-essai";
import { lireMetadonneesAudio } from "../audio/metadonnees-fichier";
import { fiches, formaterRetraits } from "./effacer-metadonnees-audio";

const enc = new TextEncoder();
const fiche = fiches.find((f) => f.id === "effacer-metadonnees-audio")!;

function bloc(id: string, donnees: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + donnees.length + (donnees.length % 2));
  out.set(enc.encode(id), 0);
  new DataView(out.buffer).setUint32(4, donnees.length, true);
  out.set(donnees, 8);
  return out;
}

function concat(...parties: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parties.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const partie of parties) { out.set(partie, p); p += partie.length; }
  return out;
}

const AUDIO = Uint8Array.from({ length: 160 }, (_, i) => (i * 3) & 0xff);

/** Un WAV mono 16 bits qui porte un titre, un repère et une boucle. */
function wavEtiquete(): Uint8Array {
  const fmt = new Uint8Array(16);
  const v = new DataView(fmt.buffer);
  v.setUint16(0, 1, true); v.setUint16(2, 1, true); v.setUint32(4, 8000, true);
  v.setUint32(8, 16000, true); v.setUint16(12, 2, true); v.setUint16(14, 16, true);
  const smpl = new Uint8Array(36);
  new DataView(smpl.buffer).setUint32(12, 60, true);
  const corps = concat(enc.encode("WAVE"), bloc("fmt ", fmt),
    bloc("LIST", concat(enc.encode("INFO"), bloc("INAM", enc.encode("Prise du matin\0")))),
    bloc("smpl", smpl), bloc("data", AUDIO));
  const tete = new Uint8Array(8);
  tete.set(enc.encode("RIFF"));
  new DataView(tete.buffer).setUint32(4, corps.length, true);
  return concat(tete, corps);
}

const fichier = (octets: Uint8Array, nom = "prise.wav", type = "audio/wav") =>
  new File([octets.slice().buffer as ArrayBuffer], nom, { type });

const TAMPON_AUDIO = { marque: "audio" } as unknown as AudioBuffer;
let dernierDecode: Uint8Array | undefined;
const runtime = {
  sampleRate: 8000,
  decodeAudioData: async (ab: ArrayBuffer) => {
    dernierDecode = new Uint8Array(ab.slice(0));
    return TAMPON_AUDIO;
  },
} as unknown as AudioContext;

type Resultat = {
  valeurs: unknown[]; message?: string; erreur?: boolean; affichage?: { url?: string; nom?: string; octets?: number };
};
const lancer = (data: Record<string, unknown>, reglages: Record<string, number | string> = {}, ctx: AudioContext = runtime) =>
  fiche.executer!(ctxDEssai([], reglages, { ficheId: fiche.id, data, runtime: ctx }) as never) as Promise<Resultat>;

describe("Effacer les métadonnées", () => {
  it("porte le nom, aucune entrée, les sorties Audio et Retiré, et le réglage des repères", () => {
    expect([fiche.nom, fiche.nomEn]).toEqual(["Effacer les métadonnées", "Erase Metadata"]);
    expect(fiche.entrees).toEqual([]);
    expect(fiche.sorties.map((s) => [s.nom, s.type])).toEqual([["Audio", "audio"], ["Retiré", "texte"]]);
    expect(fiche.parametres.filter((p) => !p.hidden).map((p) => p.nom)).toEqual(["Repères et boucles"]);
    expect(fiche.jamaisCache).toBe(true);
  });

  it("rend le son du fichier nettoyé, la liste de ce qui est parti, et le fichier à enregistrer", async () => {
    dernierDecode = undefined;
    const source = wavEtiquete();
    const r = await lancer({ audioFichier: fichier(source) });
    expect(r.erreur).toBeUndefined();
    expect(r.valeurs[0]).toBe(TAMPON_AUDIO);
    const m = await lireMetadonneesAudio(dernierDecode!);
    expect(m.etiquettes).toEqual([]);
    expect(Buffer.from(dernierDecode!.subarray(dernierDecode!.length - AUDIO.length)).equals(Buffer.from(AUDIO))).toBe(true);
    expect(r.valeurs[1]).toBe("LIST/INFO : 36 octet(s) retiré(s)\nsmpl : 44 octet(s) retiré(s)");
    expect(r.message).toBe(`2 élément(s) retiré(s) ou vidé(s) dans WAV, ${source.length - dernierDecode!.length} octet(s) en moins.`);
    expect(r.affichage?.nom).toBe("prise.wav");
    expect(r.affichage?.octets).toBe(dernierDecode!.length);
    expect(r.affichage?.url).toMatch(/^blob:/);
    if (r.affichage?.url) URL.revokeObjectURL(r.affichage.url);
  });

  it("« Garder » laisse les repères et les boucles d'un WAV, « Retirer » les ôte", async () => {
    const garde = await lancer({ audioFichier: fichier(wavEtiquete()) }, { "Repères et boucles": "garder" });
    expect(garde.valeurs[1]).toBe("LIST/INFO : 36 octet(s) retiré(s)");
    const retire = await lancer({ audioFichier: fichier(wavEtiquete()) }, { "Repères et boucles": "retirer" });
    expect(retire.valeurs[1]).toContain("smpl");
    for (const r of [garde, retire]) if (r.affichage?.url) URL.revokeObjectURL(r.affichage.url);
  });

  it("dit un fichier déjà propre, et nomme les octets hors de tout bloc", async () => {
    const propre = await lancer({ audioFichier: fichier(wavEtiquete()) });
    const encore = await lancer({ audioFichier: fichier(dernierDecode!) });
    expect(encore.message).toBe("Aucune métadonnée à retirer : le fichier est rendu inchangé.");
    expect(encore.valeurs[1]).toBe("Rien à retirer.");
    expect(formaterRetraits([{ bloc: "#tete", octets: 8 }, { bloc: "#fin", octets: 3 }, { bloc: "LAME", octets: 20, partiel: true }]))
      .toBe("Octets hors de tout bloc, en tête de fichier : 8 octet(s) retiré(s)\n"
        + "Octets hors de tout bloc, en fin de fichier : 3 octet(s) retiré(s)\nLAME : 20 octet(s) effacé(s), bloc gardé");
    for (const r of [propre, encore]) if (r.affichage?.url) URL.revokeObjectURL(r.affichage.url);
  });

  it("refuse sans fichier, sur un format étranger, ou quand le son ne se décode pas", async () => {
    const sansFichier = await lancer({});
    expect([sansFichier.erreur, sansFichier.message, sansFichier.valeurs]).toEqual([true, "Aucun fichier chargé.", [null, null]]);

    const perdu = await lancer({ audioNom: "prise.wav" }, { Chemin: "D:/sons/prise.wav" });
    expect(perdu.erreur).toBe(true);
    expect(perdu.message).toContain("D:/sons/prise.wav");
    expect(perdu.valeurs).toEqual([null, null]);

    const flac = await lancer({ audioFichier: fichier(concat(enc.encode("fLaC"), new Uint8Array(60)), "son.flac", "audio/flac") });
    expect([flac.erreur, flac.message, flac.valeurs]).toEqual([true, "Format non pris en charge : seuls les fichiers WAV et MP3 sont lus.", [null, null]]);

    const muet = { sampleRate: 8000, decodeAudioData: async () => { throw new Error("non"); } } as unknown as AudioContext;
    const indecodable = await lancer({ audioFichier: fichier(wavEtiquete()) }, {}, muet);
    expect([indecodable.erreur, indecodable.message, indecodable.affichage]).toEqual([true, "Impossible de décoder l'audio de ce fichier.", undefined]);
  });

  it("déclare le réglage des repères sans effet quand le fichier chargé est un MP3", () => {
    const reglage = fiche.parametres.find((p) => p.nom === "Repères et boucles")!;
    expect(reglage.inerte?.({ audioFichier: fichier(new Uint8Array(4), "chanson.mp3", "audio/mpeg") })).toBe(true);
    expect(reglage.inerte?.({ audioNom: "Chanson.MP3" })).toBe(true);
    expect(reglage.inerte?.({ audioFichier: fichier(wavEtiquete()) })).toBe(false);
    expect(reglage.inerte?.({})).toBe(false);
  });
});

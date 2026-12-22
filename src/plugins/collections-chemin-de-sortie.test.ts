// plugins/collections-chemin-de-sortie.test.ts — Une conversion par dossier écrit DANS le dossier de sortie.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// Les trois conversions de la famille « Collections » collaient le nom du fichier à leur dossier de
// sortie par « \ » écrit en dur. Sous Windows, rien ne se voyait. Sous Linux et sous macOS,
// « /home/moi/mp3\a.mp3 » est un seul nom de fichier : chaque conversion s'écrivait à côté du dossier
// choisi, sous ce nom, et le dossier restait vide.
//
// LES SONS SONT VRAIS, ET LE DISQUE EST UN TÉMOIN : ce qui est jugé est le chemin que chaque
// conversion demande au pont d'écrire, entier.
import "node-web-audio-api/polyfill.js";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import { sequenceVersMidiParVoix } from "../audio/corpus-midi";
import { bufferVersMp3Blob, bufferVersWavBlob } from "../audio/io";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import "./catalogue-pret";

/** Un dixième de seconde d'une sinusoïde, de quoi faire un vrai fichier. */
function son(): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 1, length: 4410, sampleRate: 44100 });
  const v = b.getChannelData(0);
  for (let i = 0; i < v.length; i++) v[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / 44100);
  return b;
}

let ecrits: string[] = [];
let sources: Record<string, Uint8Array> = {};

beforeEach(() => {
  ecrits = [];
  sources = {};
  (globalThis as any).window = { api: {
    lireDossier: async (d: string) => Object.keys(sources).map((nom) => ({ nom, chemin: `${d}/${nom}` })),
    lireFichierAudio: async (c: string) => {
      const nom = c.split("/").pop()!;
      return { url: `data:application/octet-stream;base64,${Buffer.from(sources[nom]).toString("base64")}`, nom };
    },
    ecrireFichier: async (c: string) => { ecrits.push(c); return c; },
  } };
});
afterEach(() => { delete (globalThis as any).window; });

const lancer = (id: string, sortie: string) =>
  lancerFiche(registre.trouverDef(id) as unknown as FicheLancable, { "Dossier entrée": "/entree", "Dossier sortie": sortie }, { entrees: [] });

/** Les dossiers de sortie, et ce que chacun doit donner pour un fichier `a.<ext>`. */
const DOSSIERS: [string, (nom: string) => string][] = [
  ["/home/moi/sortie", (nom) => `/home/moi/sortie/${nom}`],
  ["/home/moi/sortie/", (nom) => `/home/moi/sortie/${nom}`],
  ["D:\\sortie", (nom) => `D:\\sortie\\${nom}`],
  ["D:\\sortie\\", (nom) => `D:\\sortie\\${nom}`],
];

describe("une conversion par dossier écrit dans son dossier de sortie, avec le séparateur de ce dossier", () => {
  it("« Conversion WAV→MP3 »", async () => {
    sources = { "a.wav": new Uint8Array(await bufferVersWavBlob(son()).arrayBuffer()) };
    for (const [dossier, attendu] of DOSSIERS) {
      ecrits = [];
      const r = await lancer("collection-vers-mp3", dossier);
      expect(r.message, dossier).toBe("Terminé : 1 converti(s).");
      expect(ecrits, dossier).toEqual([attendu("a.mp3")]);
    }
  });

  it("« Conversion MP3→WAV »", async () => {
    sources = { "a.mp3": new Uint8Array(await (await bufferVersMp3Blob(son(), 128)).arrayBuffer()) };
    for (const [dossier, attendu] of DOSSIERS) {
      ecrits = [];
      const r = await lancer("collection-mp3-vers-wav", dossier);
      expect(r.message, dossier).toBe("Terminé : 1 converti(s).");
      expect(ecrits, dossier).toEqual([attendu("a.wav")]);
    }
  });

  it("« Conversion MIDI→MP3 »", async () => {
    sources = { "a.mid": await sequenceVersMidiParVoix({ notes: [{ note: 60, debut: 0, fin: 0.2, velocite: 80 }], tempo: 120, duree: 0.2 }) };
    for (const [dossier, attendu] of DOSSIERS.slice(0, 1).concat(DOSSIERS.slice(2, 3))) {
      ecrits = [];
      // SANS SOUNDFONT CHARGÉE, la synthèse « Automatique » rend par les oscillateurs.
      const r = await lancer("collection-midi-vers-mp3", dossier);
      expect(r.message, dossier).toBe("Terminé : 1 converti(s).");
      expect(ecrits, dossier).toEqual([attendu("a.mp3")]);
    }
  }, 60000);
});

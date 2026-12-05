// plugins/transposition-fractionnaire-midi.test.ts — Une transposition de 2,38 demi-tons arrive-t-elle
// au son par le câble MIDI ?
//
// LE CHEMIN ENTIER, pour les trois composants passés au centième le 2026-12-05 (décision 6 de Fabien,
// « Mélangeur et Sampler », avec le Transposeur/Quantiseur MIDI) : le réglage passe par le calage de
// l'inspecteur, le composant écrit la fraction, et un lecteur du dépôt rend le son. Le Transposeur et le
// Mélangeur l'écrivent par le pitch bend du fichier, que « Point d'écoute MIDI » relit ; le Sampler
// multi-zones l'ajoute à l'écart de rendu de la note, après le choix de la zone.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import type { Banque } from "../audio/clavier-banque";
import { picEnCents } from "../audio/pic-en-cents-essai";
import { ctxDEssai } from "../core/contexte-essai";
import { calerParametre } from "../ui/caler-parametre";
import { toutesLesFiches } from "./catalogue-pret";

const fiche = (id: string) => toutesLesFiches.find((f) => f.id === id)!;
const executer = (id: string, entrees: unknown[], reglages: Record<string, string | number>) =>
  fiche(id).executer(ctxDEssai(entrees, reglages, { ficheId: id }) as never);

/** Une note de deux secondes sur `canal`, la touche 69 par défaut. */
function la(canal = 0, touche = 69): File {
  const evts = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
    { deltaTime: 0, type: "noteOn", channel: canal, noteNumber: touche, velocity: 100 },
    { deltaTime: 1920, type: "noteOff", channel: canal, noteNumber: touche, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  const octets = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [evts] } as never));
  return new File([octets as BlobPart], "la.mid", { type: "audio/midi" });
}

/** La hauteur du son, en cents au-dessus du la à 440 Hz, cherchée entre `bas` et `haut`. */
function hauteur(son: AudioBuffer, bas = 178, haut = 298): number {
  const x = son.getChannelData(0).slice(Math.floor(0.5 * son.sampleRate), Math.floor(1.5 * son.sampleRate));
  return picEnCents(x, son.sampleRate, 440, bas, haut);
}

/** « Point d'écoute MIDI » à son timbre par défaut. */
async function ecouter(midi: unknown): Promise<AudioBuffer> {
  const r = await executer("point-ecoute-midi", [midi], {});
  return r.valeurs.find((v): v is AudioBuffer => v instanceof AudioBuffer)!;
}

describe("la transposition au centième par le câble MIDI", () => {
  it("les trois réglages rendent 2,38 tel quel au calage de l'inspecteur", () => {
    for (const [id, nom] of [["transposeur-quantiseur-midi", "Transposition"], ["melangeur-midi", "Transposition 1"], ["sampler-multizones", "Transposition"]]) {
      const p = fiche(id).parametres.find((x) => x.nom === nom)!;
      expect(calerParametre(p, 2.38), id).toBe(2.38);
    }
  });

  it("Transposeur/Quantiseur MIDI : le la transposé de 2,38 sonne à 238 cents, et le message dit la molette", async () => {
    const r = await executer("transposeur-quantiseur-midi", [la()], { Transposition: 2.38, Quantisation: "none" });
    expect(r.message).toContain("+2.38");
    expect(r.message).toMatch(/0\.38 .*pitch bend/);
    const mesure = hauteur(await ecouter(r.valeurs[0]));
    expect(Math.abs(mesure - 238), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });

  it("Mélangeur MIDI : l'entrée transposée de 2,38 sonne à 238 cents", async () => {
    const r = await executer("melangeur-midi", [la()], { "Transposition 1": 2.38 });
    expect(r.message).toContain("bend +0.38");
    const mesure = hauteur(await ecouter(r.valeurs[0]));
    expect(Math.abs(mesure - 238), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });

  it("Sampler multi-zones : la zone du la, désaccordée de 2,38, sonne à 238 cents ; le canal 10 ne bouge pas", async () => {
    const sr = 44100;
    const audio = new AudioBuffer({ numberOfChannels: 1, length: 3 * sr, sampleRate: sr });
    const d = audio.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
    const banque: Banque = { zones: [{ racine: 69, basse: 0, haute: 127, audio }], racineSource: 69, largeur: 127, noteBasse: 0, noteHaute: 127 };
    const r = await executer("sampler-multizones", [la(), banque], { Transposition: 2.38 });
    expect(r.message).toContain("+2.38");
    const mesure = hauteur(r.valeurs[0] as AudioBuffer);
    expect(Math.abs(mesure - 238), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
    const frappe = await executer("sampler-multizones", [la(9), banque], { Transposition: 2.38 });
    const surPlace = hauteur(frappe.valeurs[0] as AudioBuffer, -60, 60);
    expect(Math.abs(surPlace), `${surPlace.toFixed(3)} cents`).toBeLessThan(0.5);
  });
});

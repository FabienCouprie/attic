// audio/midi-soundfont-longueur.test.ts — Un rendu plus long qu'un tampon audio se refuse, et le dit.
//
// LE DÉFAUT QUE CE FICHIER TIENT FERMÉ, mesuré dans Electron 43 le 2026-12-20 : Chromium ramène la longueur
// d'un `AudioBuffer` sur 32 bits. Une note qu'un fichier MIDI abîmé place à la 27e heure demandait un tampon
// d'une seconde, sans une erreur, et le rendu sortait vide. Placée à la 12e, elle faisait lever le
// constructeur, en anglais.
//
// LE TAMPON EST SIMULÉ : il dit la longueur qu'on lui demande, au lieu de réserver 34 Go si la garde manque.
import { afterEach, describe, expect, it, vi } from "vitest";
import { rendreAvecSF2, rendreAvecSF2Async } from "./midi-soundfont";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: new Int16Array(44100), taux: 44100, noteOriginale: 69 }],
  [{ nom: "Sinus", zones: [[[53, 0]]] }],
  [{ nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] }],
));
const noteA = (heures: number) => [{ note: 69, velocite: 100, debut: heures * 3600, fin: heures * 3600 + 1 }];
class TamponSimule { constructor(o: { length: number }) { throw new Error(`tampon demandé : ${o.length}`); } }

afterEach(() => { vi.unstubAllGlobals(); });

describe("un rendu SoundFont plus long qu'un tampon audio", () => {
  it.each([12, 27.1])("UNE NOTE À LA %s HEURE SE REFUSE AVANT TOUT TAMPON, en disant pourquoi", async (heures) => {
    vi.stubGlobal("AudioBuffer", TamponSimule);
    expect(() => rendreAvecSF2(SF2, noteA(heures), 100)).toThrow("plus long que ce qu'un tampon audio peut tenir");
    await expect(rendreAvecSF2Async(SF2, noteA(heures), 100, 0, 0, [], { respirer: async () => {} }))
      .rejects.toThrow("plus long que ce qu'un tampon audio peut tenir");
  });

  it("une note à la 6e heure demande encore son tampon", () => {
    vi.stubGlobal("AudioBuffer", TamponSimule);
    expect(() => rendreAvecSF2(SF2, noteA(6), 100)).toThrow(/tampon demandé : 9\d{8}$/);
  });
});

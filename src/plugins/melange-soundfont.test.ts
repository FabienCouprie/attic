// plugins/melange-soundfont.test.ts — La fiche « Mélange SoundFont » : trois couches et leur mélange.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import { ecrireSF2, plage } from "../audio/sf2-essai";
import { analyserSF2, type StructureSF2 } from "../audio/soundfont";
import { fiches } from "./melange-soundfont";
import type { DesigneMelangeSoundFont } from "./formes-des-canaux";

const fiche = fiches.find((f) => f.id === "melange-soundfont")!;
const g = globalThis as { __attic_sf2__?: StructureSF2 | null; __attic_sf2_nom__?: string };

afterEach(() => {
  g.__attic_sf2__ = null;
  g.__attic_sf2_nom__ = "";
});

/** Un SoundFont d'essai à trois presets : 441 Hz, 882 Hz et 1764 Hz pour la note 69. */
function chargerSoundFont(): StructureSF2 {
  const sinus = (periode: number) => Int16Array.from({ length: 44100 }, (_, i) =>
    Math.round(4096 * Math.sin((2 * Math.PI * i) / periode)));
  const echantillons = [
    { nom: "Grave", donnees: sinus(100), taux: 44100, noteOriginale: 69 },
    { nom: "Mediane", donnees: sinus(50), taux: 44100, noteOriginale: 69 },
    { nom: "Aigue", donnees: sinus(25), taux: 44100, noteOriginale: 69 },
  ];
  const instruments = [
    { nom: "Piano", zones: [[[43, plage(0, 127)], [53, 0]] as [number, number][]] },
    { nom: "Cordes", zones: [[[43, plage(0, 127)], [53, 1]] as [number, number][]] },
    { nom: "Flute", zones: [[[43, plage(0, 127)], [53, 2]] as [number, number][]] },
  ];
  const presets = [
    { nom: "Piano", programme: 0, banque: 0, zones: [[[41, 0]] as [number, number][]] },
    { nom: "Cordes", programme: 48, banque: 0, zones: [[[41, 1]] as [number, number][]] },
    { nom: "Flute", programme: 73, banque: 0, zones: [[[41, 2]] as [number, number][]] },
  ];
  const sf2 = analyserSF2(ecrireSF2(echantillons, instruments, presets));
  g.__attic_sf2__ = sf2;
  g.__attic_sf2_nom__ = "essai-triple";
  return sf2;
}

const midi = () => notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 0.2 }], 120);

async function lancer(parametres: Record<string, string | number> = {}) {
  return fiche.executer(ctxDEssai([midi()], parametres, { ficheId: "melange-soundfont" }) as never);
}

/** La fréquence d'un son pur, par ses passages à zéro montants, entre deux instants. */
function frequence(audio: AudioBuffer, debut = 0.03, fin = 0.15): number {
  const x = audio.getChannelData(0), sr = audio.sampleRate, passages: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.round(fin * sr); i++) {
    if (x[i] <= 0 && x[i + 1] > 0) passages.push(i + x[i] / (x[i] - x[i + 1]));
  }
  return ((passages.length - 1) * sr) / (passages[passages.length - 1] - passages[0]);
}

const crete = (audio: AudioBuffer): number => {
  let max = 0;
  for (let c = 0; c < audio.numberOfChannels; c++) {
    for (const v of audio.getChannelData(c)) max = Math.max(max, Math.abs(v));
  }
  return max;
};

describe("la fiche Mélange SoundFont", () => {
  it("déclare une entrée MIDI, une sortie audio et ses réglages, Position cachée", () => {
    expect(fiche.nom).toBe("Mélange SoundFont");
    expect(fiche.nomEn).toBe("SoundFont Blend");
    expect(fiche.entrees.map((e) => e.type)).toEqual(["midi"]);
    expect(fiche.sorties.map((s) => s.type)).toEqual(["audio"]);
    expect(fiche.parametres.filter((p) => !p.hidden).map((p) => p.nom)).toEqual(["Son 1", "Son 2", "Son 3", "Volume"]);
    const position = fiche.parametres.find((p) => p.nom === "Position")!;
    expect(position.hidden).toBe(true);
    expect(position.type).toBe("texte");
    expect(position.defaut).toBe("50:50");
    for (const nom of ["Son 1", "Son 2", "Son 3", "Volume", "Position"]) expect(fiche.notice).toContain(nom);
    for (const nom of ["Sound 1", "Sound 2", "Sound 3", "Volume", "Position"]) expect(fiche.noticeEn).toContain(nom);
  });

  it("refuse un MIDI absent et un SoundFont non chargé", async () => {
    g.__attic_sf2__ = null;
    const sansMidi = await fiche.executer(ctxDEssai([null], {}, { ficheId: "melange-soundfont" }) as never);
    expect(sansMidi.erreur).toBe(true);
    expect(sansMidi.message).toBe("Aucun MIDI.");
    const sansSf2 = await lancer();
    expect(sansSf2.erreur).toBe(true);
    expect(sansSf2.message).toBe("SoundFont non chargé (barre du haut).");
  });

  it("rend trois couches distinctes et un mélange égal à leur moyenne au centre", async () => {
    chargerSoundFont();
    const r = await lancer();
    expect(r.erreur).toBeUndefined();
    const audio = r.valeurs[0] as AudioBuffer;
    const designe = r.designe as DesigneMelangeSoundFont;
    expect(designe.couches).toHaveLength(3);
    expect(designe.reglages).toEqual({ sons: [0, 48, 73], volume: 80 });
    expect(typeof designe.signature).toBe("string");
    expect(r.message).toBe(`Mélange SoundFont · ${audio.duration.toFixed(1)} s`);

    const couches = designe.couches!;
    expect(frequence(couches[0])).toBeCloseTo(441, 0);
    expect(frequence(couches[1])).toBeCloseTo(882, 0);
    expect(frequence(couches[2])).toBeCloseTo(1764, 0);
    expect(audio.length).toBe(Math.max(...couches.map((c) => c.length)));
    for (let canal = 0; canal < 2; canal++) {
      const sortie = audio.getChannelData(canal);
      const canaux = couches.map((c) => c.getChannelData(canal));
      for (let i = 0; i < sortie.length; i += 7) {
        const attendu = ((canaux[0][i] ?? 0) + (canaux[1][i] ?? 0) + (canaux[2][i] ?? 0)) / 3;
        expect(sortie[i]).toBeCloseTo(attendu, 6);
      }
    }
  });

  it("rend une seule couche quand le point rouge atteint son point jaune", async () => {
    chargerSoundFont();
    const r = await lancer({ Position: "50:14" });
    const audio = r.valeurs[0] as AudioBuffer;
    const couches = (r.designe as DesigneMelangeSoundFont).couches!;
    const sortie = audio.getChannelData(0), premiere = couches[0].getChannelData(0);
    for (let i = 0; i < sortie.length; i++) {
      expect(sortie[i]).toBe(i < premiere.length ? premiere[i] : 0);
    }
  });

  it("déplace la position sans changer la signature, et change bien le mélange", async () => {
    chargerSoundFont();
    const centre = await lancer({ Position: "50:50" });
    const sommet = await lancer({ Position: "81.18:68" });
    const dCentre = centre.designe as DesigneMelangeSoundFont;
    const dSommet = sommet.designe as DesigneMelangeSoundFont;
    expect(dCentre.signature).toBe(dSommet.signature);
    expect(dSommet.couches).toBe(dCentre.couches);
    expect([...((centre.valeurs[0] as AudioBuffer).getChannelData(0))])
      .not.toEqual([...((sommet.valeurs[0] as AudioBuffer).getChannelData(0))]);
    expect(frequence(sommet.valeurs[0] as AudioBuffer)).toBeCloseTo(1764, 0);
  });

  it("annonce les trois couches et laisse la main entre elles, puis les réutilise au relancement", async () => {
    chargerSoundFont();
    const progres: string[] = [];
    const options = { ficheId: "melange-soundfont", id: "noeud-progres", onProgress: (m: string) => progres.push(m) };
    const premier = await fiche.executer(ctxDEssai([midi()], { Position: "50:50" }, options) as never);
    for (const couche of ["Couche 1/3", "Couche 2/3", "Couche 3/3"]) {
      expect(progres.some((m) => m.startsWith(couche))).toBe(true);
    }
    progres.length = 0;
    const second = await fiche.executer(ctxDEssai([midi()], { Position: "81.18:68" }, options) as never);
    expect(progres).toEqual([]);
    expect((second.designe as DesigneMelangeSoundFont).couches)
      .toBe((premier.designe as DesigneMelangeSoundFont).couches);
  });

  it("lit Son 1, Son 2, Son 3 et Volume au run : chacun change les couches ou leur niveau", async () => {
    chargerSoundFont();
    const base = await lancer();
    const dBase = base.designe as DesigneMelangeSoundFont;
    const autreSon1 = await lancer({ "Son 1": 48 });
    expect((autreSon1.designe as DesigneMelangeSoundFont).signature).not.toBe(dBase.signature);
    expect(frequence((autreSon1.designe as DesigneMelangeSoundFont).couches![0])).toBeCloseTo(882, 0);

    const autreSon2 = await lancer({ "Son 2": 73 });
    expect(frequence((autreSon2.designe as DesigneMelangeSoundFont).couches![1])).toBeCloseTo(1764, 0);

    const autreSon3 = await lancer({ "Son 3": 0 });
    expect(frequence((autreSon3.designe as DesigneMelangeSoundFont).couches![2])).toBeCloseTo(441, 0);

    const doux = await lancer({ Volume: 20 });
    expect((doux.designe as DesigneMelangeSoundFont).signature).not.toBe(dBase.signature);
    expect(crete(doux.valeurs[0] as AudioBuffer)).toBeLessThan(crete(base.valeurs[0] as AudioBuffer) * 0.5);
  });
});

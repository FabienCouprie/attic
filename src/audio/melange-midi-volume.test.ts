// audio/melange-midi-volume.test.ts — « Volume k » et « Réverbe k » du mélangeur MIDI : le CC 7 et le
// CC 91 qu'ils écrivent, et ce que le rendu en fait.
//
// Lot 3 du plan du mélangeur MIDI, décision 1 de Fabien du 2026-12-03 (« Option A »). Ce que ce
// fichier garde :
// - à 0 dB et à 0 %, rien n'est écrit ;
// - le volume suit la loi du rendu, v × 10^(g/40), et non 10^(g/20) ;
// - il s'écrit sur le canal du fichier rendu, après le changement de canal ;
// - un canal sans CC 7 au départ en reçoit un ;
// - le plafond de 127 se compte ;
// - l'envoi remplace les CC 91 de l'entrée ;
// - un canal partagé se dit ;
// - au rendu du SoundFont, −6 dB se mesurent, et une piste réverbérée laisse sa voisine sèche.
import "node-web-audio-api/polyfill.js";
import { beforeAll, describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { melangerMidis, type EntreeMelange } from "./melange-midi";
import { analyserMidi } from "./midi";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { SALLE_PAR_DEFAUT } from "./reverbe-de-bus";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
const sinus = (secondes: number) => Int16Array.from({ length: Math.round(secondes * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));
const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: sinus(1.2), taux: SR, noteOriginale: 69 }],
  [{ nom: "Sinus", zones: [[[53, 0]]] }],
  [{ nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] }],
));
beforeAll(() => {
  (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = SF2;
});

type Cc = { tick: number; canal: number; numero: number; valeur: number };
const cc = (tick: number, numero: number, valeur: number, canal = 0): Cc => ({ tick, canal, numero, valeur });

/**
 * Une partie d'une piste, à 480 ticks par noire : une noire par hauteur, la i-ième sur le canal
 * `canaux[i % canaux.length]`, et ses contrôleurs.
 */
function partie(hauteurs: number[], ccs: Cc[] = [], canaux: number[] = [0], microsecondes = 500_000): Uint8Array {
  const evts: { tick: number; rang: number; e: Record<string, unknown> }[] = [];
  hauteurs.forEach((h, i) => {
    const channel = canaux[i % canaux.length];
    evts.push({ tick: i * 480, rang: 2, e: { type: "noteOn", channel, noteNumber: h, velocity: 100 } });
    evts.push({ tick: (i + 1) * 480, rang: 1, e: { type: "noteOff", channel, noteNumber: h, velocity: 0 } });
  });
  for (const c of ccs) evts.push({ tick: c.tick, rang: 0, e: { type: "controller", channel: c.canal, controllerType: c.numero, value: c.valeur } });
  evts.sort((a, b) => a.tick - b.tick || a.rang - b.rang);
  let avant = 0;
  const piste: unknown[] = [{ deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: microsecondes }];
  for (const { tick, e } of evts) {
    piste.push({ deltaTime: tick - avant, ...e });
    avant = tick;
  }
  piste.push({ deltaTime: 0, meta: true, type: "endOfTrack" });
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
}

const entree = (rang: number, octets: Uint8Array, reglage: Partial<EntreeMelange> = {}): EntreeMelange =>
  ({ rang, octets, velocite: 1, transposition: 0, canal: "auto", ...reglage });

/** Les contrôleurs d'un numéro dans un fichier, toutes pistes, rangés par instant puis par canal. */
function controleursDe(octets: Uint8Array, numero: number): Cc[] {
  const lus: Cc[] = [];
  for (const piste of parseMidi(octets).tracks) {
    let tick = 0;
    for (const e of piste as { deltaTime: number; type: string; channel?: number; controllerType?: number; value?: number }[]) {
      tick += e.deltaTime;
      if (e.type === "controller" && e.controllerType === numero) lus.push({ tick, canal: e.channel!, numero, valeur: e.value! });
    }
  }
  return lus.sort((a, b) => a.tick - b.tick || a.canal - b.canal);
}

const efficace = (b: AudioBuffer, debut: number, fin: number) => {
  const c = b.getChannelData(0).subarray(Math.round(debut * b.sampleRate), Math.round(fin * b.sampleRate));
  return Math.sqrt(c.reduce((s, x) => s + x * x, 0) / c.length);
};

describe("le volume et la réverbe d'une entrée du mélange", () => {
  it("À 0 dB ET À 0 %, RIEN N'EST ÉCRIT : les contrôleurs rendus sont ceux des entrées, le fichier le même", () => {
    const cas: EntreeMelange[][] = [
      [entree(0, partie([60, 64])), entree(1, partie([48], [cc(0, 7, 90), cc(0, 91, 30), cc(480, 7, 70)]))],
      [entree(0, partie([60, 48, 62], [cc(0, 7, 110, 3), cc(0, 91, 20)], [0, 3]), { canal: "garder" })],
      [entree(0, partie([60])), entree(1, partie([67, 69], [cc(0, 7, 80)], [0], 600_000), { canal: 4 })],
    ];
    for (const entrees of cas) {
      const sans = melangerMidis(entrees).octets;
      const aZero = melangerMidis(entrees.map((e) => ({ ...e, gain: 0, envoi: 0 }))).octets;
      expect(aZero).toEqual(sans);
      const ecrits = (n: number) => controleursDe(aZero, n).map((c) => c.valeur).sort((a, b) => a - b);
      const recus = (n: number) => entrees.flatMap((e) => controleursDe(e.octets, n)).map((c) => c.valeur).sort((a, b) => a - b);
      expect([ecrits(7), ecrits(91)]).toEqual([recus(7), recus(91)]);
    }
  });

  it("LE VOLUME SUIT LA LOI DU SOUNDFONT, v × 10^(g/40), sur le canal du fichier rendu", () => {
    // L'entrée 2, jouée sur le canal 1, passe sur le canal 2 : ses CC 7 la suivent.
    const m = melangerMidis([entree(1, partie([60, 62, 64], [cc(0, 7, 100), cc(960, 7, 64)]), { gain: -6 })]);
    expect(controleursDe(m.octets, 7)).toEqual([cc(0, 7, 71, 1), cc(960, 7, 45, 1)]);
    const haut = melangerMidis([entree(0, partie([60], [cc(0, 7, 80)]), { gain: 2.5 })]);
    expect(controleursDe(haut.octets, 7).map((c) => c.valeur)).toEqual([92]);
  });

  it("UN CANAL SANS CC 7 AU DÉPART EN REÇOIT UN, 100 × 10^(g/40), sur son canal du fichier rendu", () => {
    expect(controleursDe(melangerMidis([entree(1, partie([60]), { gain: -6 })]).octets, 7)).toEqual([cc(0, 7, 71, 1)]);
    // Un CC 7 plus tard ne vaut pas pour le départ : le canal y joue à 100 jusqu'à lui.
    expect(controleursDe(melangerMidis([entree(1, partie([60, 62], [cc(960, 7, 64)]), { gain: -6 })]).octets, 7))
      .toEqual([cc(0, 7, 71, 1), cc(960, 7, 45, 1)]);
    // Chaque canal d'une entrée qui en garde plusieurs, la batterie du canal 10 comprise.
    expect(controleursDe(melangerMidis([entree(0, partie([60, 48, 36], [], [0, 3, 9]), { gain: -12, canal: "garder" })]).octets, 7))
      .toEqual([cc(0, 7, 50, 0), cc(0, 7, 50, 3), cc(0, 7, 50, 9)]);
    expect(controleursDe(melangerMidis([entree(2, partie([36], [], [9]), { gain: -6 })]).octets, 7)).toEqual([cc(0, 7, 71, 9)]);
  });

  it("LE PLAFOND DE 127 SE COMPTE : les dB perdus au plus fort des CC 7 de l'entrée", () => {
    const m = melangerMidis([entree(0, partie([60, 62, 64], [cc(0, 7, 127), cc(960, 7, 120)]), { gain: 4 })]);
    expect(controleursDe(m.octets, 7).map((c) => c.valeur)).toEqual([127, 127]);
    expect(m.bilans[0].plafond).toBeCloseTo(4, 6);
    // Le CC 7 de départ, 100 × 10^(4/40) = 125,9, tient sous le plafond.
    const depart = melangerMidis([entree(0, partie([60]), { gain: 4 })]);
    expect([controleursDe(depart.octets, 7)[0].valeur, depart.bilans[0].plafond]).toEqual([126, 0]);
    expect(melangerMidis([entree(0, partie([60], [cc(0, 7, 127)]), { gain: -3 })]).bilans[0].plafond).toBe(0);
  });

  it("LA RÉVERBE ÉCRIT UN CC 91 AU DÉPART DE CHAQUE CANAL, et retire ceux de l'entrée", () => {
    const ccs = [cc(0, 91, 40), cc(480, 91, 100), cc(0, 10, 30)];
    const m = melangerMidis([entree(1, partie([60, 62], ccs), { envoi: 50 })]);
    expect(controleursDe(m.octets, 91)).toEqual([cc(0, 91, 64, 1)]);
    expect(controleursDe(m.octets, 10)).toEqual([cc(0, 10, 30, 1)]);
    expect(controleursDe(melangerMidis([entree(1, partie([60, 62], ccs))]).octets, 91)).toEqual([cc(0, 91, 40, 1), cc(480, 91, 100, 1)]);
    const plusieurs = melangerMidis([entree(0, partie([60, 48], [], [0, 3]), { envoi: 100, canal: "garder" })]);
    expect(controleursDe(plusieurs.octets, 91)).toEqual([cc(0, 91, 127, 0), cc(0, 91, 127, 3)]);
  });

  it("DEUX ENTRÉES SUR UN MÊME CANAL N'Y ONT QU'UN VOLUME, celui de la plus haute, et le mélange le dit", () => {
    const deux = (g1: number, g2: number, c2: number) => melangerMidis([
      entree(0, partie([60]), { canal: 2, gain: g1 }), entree(1, partie([64]), { canal: c2, gain: g2 }),
    ]);
    const m = deux(-10, -20, 2);
    expect(m.partages).toEqual([{ canal: 2, rangs: [0, 1], reglage: true, molette: false }]);
    const auDepart = analyserMidi(parseMidi(m.octets) as never).controleurs.get(2)!.filter((c) => c.controleur === 7 && c.instant === 0);
    expect(auDepart.map((c) => c.valeur)).toEqual([56, 32]);
    expect(deux(-10, 0, 2).partages).toEqual([{ canal: 2, rangs: [0, 1], reglage: true, molette: false }]);
    expect(deux(0, 0, 2).partages).toEqual([]);
    expect(deux(-10, -20, 5).partages).toEqual([]);
    const envoi = melangerMidis([entree(0, partie([60]), { canal: 2, envoi: 30 }), entree(1, partie([64]), { canal: 2 })]);
    expect(envoi.partages).toEqual([{ canal: 2, rangs: [0, 1], reglage: true, molette: false }]);
  });

  it("AU RENDU DU SOUNDFONT, LE GAIN DEMANDÉ SE MESURE, à l'arrondi du CC 7 près", async () => {
    const rendu = (octets: Uint8Array, gain: number) => rendreMidiDepuisBytes(melangerMidis([entree(0, octets, { gain })]).octets, "SoundFont", 100);
    // Un canal sans CC 7, qui part à 100, et un canal à 127, que +4 dB ne peuvent plus monter.
    const cas: [Uint8Array, number[]][] = [[partie([69]), [-6, -20, 4]], [partie([69], [cc(0, 7, 127)]), [-6, -20]]];
    for (const [octets, gains] of cas) {
      const reference = efficace(await rendu(octets, 0), 0.1, 0.35);
      for (const g of gains) {
        const mesure = 20 * Math.log10(efficace(await rendu(octets, g), 0.1, 0.35) / reference);
        expect(Math.abs(mesure - g)).toBeLessThan(0.25);
      }
    }
  });

  it("UNE PISTE RÉVERBÉRÉE LAISSE SA VOISINE SÈCHE : le retour de la salle est celui de la seule piste qui envoie", async () => {
    const salle = { ...SALLE_PAR_DEFAUT, duree: 1 };
    const retour = async (octets: Uint8Array) => {
      const avec = await rendreMidiDepuisBytes(octets, "SoundFont", 100, undefined, undefined, salle);
      const sans = (await rendreMidiDepuisBytes(octets, "SoundFont", 100)).getChannelData(0);
      return Float32Array.from(avec.getChannelData(0), (x, i) => x - (i < sans.length ? sans[i] : 0));
    };
    const reverberee = entree(0, partie([69, 72]), { envoi: 60 });
    const melange = await retour(melangerMidis([reverberee, entree(1, partie([64, 65]))]).octets);
    const seule = await retour(melangerMidis([reverberee]).octets);
    expect(melange.length).toBe(seule.length);
    expect(melange.reduce((e, x) => e + x * x, 0)).toBeGreaterThan(1e-3);
    expect(melange.reduce((m, x, i) => Math.max(m, Math.abs(x - seule[i])), 0)).toBeLessThan(1e-6);
    // Les deux pistes envoyées, le retour n'est plus celui de la première seule.
    const toutes = await retour(melangerMidis([reverberee, entree(1, partie([64, 65]), { envoi: 60 })]).octets);
    expect(toutes.reduce((m, x, i) => Math.max(m, Math.abs(x - seule[i])), 0)).toBeGreaterThan(1e-3);
  });
});

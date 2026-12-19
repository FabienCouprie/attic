// audio/boucle-audio-creneaux.test.ts — Des passes sonores posées chacune à son créneau, et additionnées.
//
// LA POSE SE JUGE À L'ÉCHANTILLON : une passe laissée à sa durée doit ressortir telle qu'elle est entrée, au
// rang exact de son créneau.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it, vi } from "vitest";

import { reunirCreneauxAudio, type PasseSonore } from "./boucle-audio-creneaux";
import { compteDepuisLaPiece, poserLaPasse } from "./creneaux";

const SR = 48000;
/** Un son de `duree` secondes, silencieux jusqu'à `silence`, puis constant à `niveau`. */
function son(duree: number, niveau: number, o: { silence?: number; canaux?: number; sr?: number } = {}): AudioBuffer {
  const sr = o.sr ?? SR;
  const b = new AudioBuffer({ numberOfChannels: o.canaux ?? 1, length: Math.round(duree * sr), sampleRate: sr });
  for (let c = 0; c < b.numberOfChannels; c++) b.getChannelData(c).fill(niveau, Math.round((o.silence ?? 0) * sr));
  return b;
}
/** Le niveau à l'instant `t`, en secondes. */
const a = (b: AudioBuffer, t: number, canal = 0) => Math.round(b.getChannelData(canal)[Math.round(t * b.sampleRate)] * 1000) / 1000;
/** Un étireur d'essai : il rejoue chaque échantillon au bon endroit, sans filtre. */
const etirer = vi.fn((b: AudioBuffer, f: number): AudioBuffer => {
  const r = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: Math.round(b.length * f), sampleRate: b.sampleRate });
  for (let c = 0; c < b.numberOfChannels; c++) {
    const [de, vers] = [b.getChannelData(c), r.getChannelData(c)];
    for (let i = 0; i < vers.length; i++) vers[i] = de[Math.min(de.length - 1, Math.floor(i / f))];
  }
  return r;
});
const reunir = async (passes: PasseSonore[], o: { plier?: boolean; depart?: "automatique" | "creneau" | "piece" } = {}) =>
  (await reunirCreneauxAudio(passes, { plier: false, depart: "automatique", etirer, ...o }))!;

describe("la pose", () => {
  it("CHAQUE PASSE À SON CRÉNEAU, les recouvrements additionnés, rien d'étiré", async () => {
    etirer.mockClear();
    const r = await reunir([{ son: son(1.5, 0.25), debut: 0, largeur: 1 }, { son: son(1, 0.5), debut: 1, largeur: 1 }]);
    expect([0, 0.99, 1.25, 1.75].map((t) => a(r.son, t))).toEqual([0.25, 0.25, 0.75, 0.5]);
    expect(r.son.length).toBe(2 * SR);
    expect(r.son.getChannelData(0)[SR - 1]).toBe(0.25);
    expect(r.son.getChannelData(0)[SR]).toBe(0.75);
    expect(r).toMatchObject({ plies: 0, depuisLaPiece: false, vides: [] });
    expect(r.crete).toBeCloseTo(0.75, 6);
    expect(etirer).not.toHaveBeenCalled();
  });

  it("UNE CHAÎNE QUI JOUE DÉJÀ À L'INSTANT DU CRÉNEAU N'EST PAS DÉCALÉE, et le message peut le dire", async () => {
    const passes = [0, 2, 4].map((debut, i) => ({ son: son(debut + 1, (i + 1) / 10, { silence: debut }), debut, largeur: 1 }));
    const r = await reunir(passes);
    expect([0.5, 1.5, 2.5, 3.5, 4.5].map((t) => a(r.son, t))).toEqual([0.1, 0, 0.2, 0, 0.3]);
    expect(r.depuisLaPiece).toBe(true);
    const decalee = await reunir(passes, { depart: "creneau" });
    expect([2.5, 4.5, 8.5].map((t) => a(decalee.son, t))).toEqual([0, 0.2, 0.3]);
  });

  it("PLIER NE TOUCHE QUE LA PASSE, et non le silence qui la précède", async () => {
    etirer.mockClear();
    // Une seconde de son dans un créneau de deux, à trois secondes du début.
    const r = await reunir([{ son: son(4, 0.5, { silence: 3 }), debut: 3, largeur: 2 }], { plier: true });
    expect(etirer).toHaveBeenCalledOnce();
    expect(etirer.mock.calls[0][0].length).toBe(SR);
    expect(etirer.mock.calls[0][1]).toBeCloseTo(2, 9);
    expect([2.99, 3.01, 4.99].map((t) => a(r.son, t))).toEqual([0, 0.5, 0.5]);
    expect(r.son.duration).toBeCloseTo(5, 6);
    expect(r.plies).toBe(1);
  });

  it("UNE ATTAQUE UN PEU EN AVANCE EST GARDÉE, pliée ou non", async () => {
    const avance = [{ son: son(3, 0.5, { silence: 1.97 }), debut: 2, largeur: 2 }];
    const r = await reunir(avance);
    expect([1.95, 1.98].map((t) => a(r.son, t))).toEqual([0, 0.5]);
    const p = await reunir(avance, { plier: true });
    // L'avance de 30 ms est étirée avec le reste, deux fois : le son part 60 ms avant le créneau.
    expect([1.93, 1.95].map((t) => a(p.son, t))).toEqual([0, 0.5]);
  });

  it("UNE PASSE DÉJÀ À LA BONNE DURÉE N'EST PAS ÉTIRÉE pour un échantillon d'écart", async () => {
    etirer.mockClear();
    const presque = new AudioBuffer({ numberOfChannels: 1, length: SR + 1, sampleRate: SR });
    presque.getChannelData(0).fill(0.5);
    expect((await reunir([{ son: presque, debut: 0, largeur: 1 }], { plier: true })).plies).toBe(0);
    expect(etirer).not.toHaveBeenCalled();
  });
});

describe("ce que les passes ont de différent", () => {
  it("MONO ET STÉRÉO, 24 ET 48 kHz : le plus riche l'emporte, et chaque passe garde sa durée", async () => {
    const r = await reunir([{ son: son(1, 0.5, { sr: 24000 }), debut: 0, largeur: 1 }, { son: son(1, 0.25, { canaux: 2 }), debut: 1, largeur: 1 }]);
    expect([r.son.numberOfChannels, r.son.sampleRate]).toEqual([2, SR]);
    expect([0, 1].map((c) => a(r.son, 0.5, c))).toEqual([0.5, 0.5]);
    expect([0, 1].map((c) => a(r.son, 1.5, c))).toEqual([0.25, 0.25]);
    expect(r.son.duration).toBeCloseTo(2, 4);
  });

  it("UNE PASSE SILENCIEUSE LAISSE SON CRÉNEAU VIDE, et n'allonge pas le son ; toutes, il n'y a rien à rendre", async () => {
    const muette = { son: son(30, 0), debut: 5, largeur: 1 };
    const r = await reunir([{ son: son(1, 0.5), debut: 0, largeur: 1 }, muette]);
    expect(r.vides).toEqual([1]);
    expect(r.son.duration).toBeCloseTo(1, 6);
    expect(await reunirCreneauxAudio([muette], { plier: false, depart: "automatique", etirer })).toBeNull();
  });
});

describe("la règle commune au son et au MIDI", () => {
  it("DEPUIS LA PIÈCE QUAND TOUTES SE TAISENT JUSQU'À LEUR CRÉNEAU, une seule exception suffisant à dire non", () => {
    expect(compteDepuisLaPiece([0, 2, 4], [0, 2, 4])).toBe(true);
    expect(compteDepuisLaPiece([0, 2, 4], [0, 1.97, 4.5])).toBe(true);
    expect(compteDepuisLaPiece([0, 2, 4], [0, 2, 0])).toBe(false);
    expect(compteDepuisLaPiece([2, 4], [null, 4])).toBe(true);
  });

  it("RIEN À RECONNAÎTRE quand tous les créneaux commencent à zéro, ou qu'aucune passe ne joue", () => {
    expect(compteDepuisLaPiece([0, 0], [0, 3])).toBe(false);
    expect(compteDepuisLaPiece([2, 4], [null, null])).toBe(false);
  });

  it("UN CONTENU PLUS COURT QUE SON ORIGINE NE SE PLIE PAS : il n'y a rien à étirer", () => {
    expect(poserLaPasse({ debut: 4, largeur: 2 }, 3, { depuisLaPiece: true, plier: true })).toEqual({ debut: 4, origine: 4, facteur: 1 });
    expect(poserLaPasse({ debut: 4, largeur: 2 }, 1, { depuisLaPiece: false, plier: true })).toEqual({ debut: 4, origine: 0, facteur: 2 });
  });
});

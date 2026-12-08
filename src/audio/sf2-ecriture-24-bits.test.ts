// audio/sf2-ecriture-24-bits.test.ts — Les sons d'Attic s'écrivent en SoundFont sur vingt-quatre bits.
//
// CE QUE CE FICHIER TIENT (décision de Fabien du 2026-12-07, « Oui, en 24 bits »).
//  · L'écrivain range les huit bits bas dans un `sm24` que FluidSynth entend : version 2.04, un octet
//    par point, nuls de fin d'échantillon compris, et un de plus quand leur nombre est impair. Un
//    échantillon sans bits bas y reçoit des zéros ; un fichier sans aucun reste en 2.01, sans `sm24`.
//  · Un preset fait d'un son garde chaque point sur vingt-quatre bits : `sf2-presets.test.ts`.
//  · Un son plus faible que le pas de seize bits, que l'arrondi effaçait, s'entend au rendu.
import { describe, expect, it } from "vitest";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2, plage } from "./sf2-ecriture";
import { ecrirePresetsAttic, type PresetAttic } from "./sf2-presets";
import { analyserSF2 } from "./soundfont";

const SR = 44100;

/** Les chunks du fichier, par identifiant, à toute profondeur : leur taille et leurs octets. */
function chunks(o: ArrayBuffer): Map<string, Uint8Array> {
  const v = new DataView(o), b = new Uint8Array(o), trouves = new Map<string, Uint8Array>();
  const parcourir = (debut: number, fin: number) => {
    for (let p = debut; p + 8 <= fin;) {
      const id = String.fromCharCode(...b.subarray(p, p + 4)), t = v.getUint32(p + 4, true);
      if (id === "RIFF" || id === "LIST") parcourir(p + 12, p + 8 + t);
      else trouves.set(id, b.subarray(p + 8, p + 8 + t));
      p += 8 + t + (t % 2);
    }
  };
  parcourir(0, b.length);
  return trouves;
}

/** Un fichier d'un preset 0.0 par échantillon donné, chacun sur toutes les touches. */
const fichier = (echs: Array<{ donnees: Int16Array; bas?: Uint8Array }>) => ecrireSF2(
  echs.map((e, i) => ({ nom: `E${i}`, ...e, taux: SR, noteOriginale: 69 })),
  echs.map((_, i) => ({ nom: `I${i}`, zones: [[[43, plage(0, 127)], [53, i]]] })),
  echs.map((_, i) => ({ nom: `P${i}`, programme: i, banque: 0, zones: [[[41, i]]] })),
);

function sinus(crete: number, secondes = 0.5): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = crete * Math.sin((2 * Math.PI * 441 * i) / SR);
  return a;
}
const preset = (crete: number): PresetAttic => ({
  nom: "Sinus", banque: 64, programme: 0, relachement: 0.1,
  source: { zones: [{ racine: 69, basse: 0, haute: 127, audio: sinus(crete) }], racineSource: 69, largeur: 2, noteBasse: 0, noteHaute: 127 },
});
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

describe("l'écrivain", () => {
  it("RANGE LES BITS BAS EN sm24 : version 2.04, un octet par point, arrondi au pair", () => {
    const bas = Uint8Array.of(0x80, 0x01, 0xff);
    const o = fichier([{ donnees: Int16Array.of(1, -2, 3), bas }, { donnees: Int16Array.of(4, 5, 6, 7) }]);
    const c = chunks(o), lu = analyserSF2(o);
    const points = 3 + 46 + 4 + 46;
    expect([...c.get("ifil")!]).toEqual([2, 0, 4, 0]);
    expect([lu.smpl.length, c.get("sm24")!.length]).toEqual([points, points + 1]);
    const [e0, e1] = lu.echantillons;
    expect([...lu.sm24!.subarray(e0.debut, e0.fin)]).toEqual([...bas]);
    expect([...lu.sm24!.subarray(e1.debut, e1.fin)]).toEqual([0, 0, 0, 0]);
    expect(lu.sm24!.subarray(e0.fin, e1.debut).every((x) => x === 0)).toBe(true);

    const pair = chunks(fichier([{ donnees: Int16Array.of(1, 2, 3, 4), bas: Uint8Array.of(9, 9, 9, 9) }]));
    expect(pair.get("sm24")!.length).toBe(4 + 46);
  });

  it("ÉCRIT UN FICHIER SANS BITS BAS EN 2.01, sans sm24", () => {
    const o = fichier([{ donnees: Int16Array.of(1, 2, 3) }]);
    expect([[...chunks(o).get("ifil")!], chunks(o).has("sm24"), analyserSF2(o).sm24]).toEqual([[2, 0, 1, 0], false, undefined]);
  });
});

describe("un preset fait d'un son", () => {
  it("FAIT ENTENDRE UN SON PLUS FAIBLE QUE LE PAS DE SEIZE BITS, que seize bits ne rendent pas", () => {
    const note = [{ note: 69, velocite: 100, debut: 0, fin: 0.3 }];
    const rendu = (crete: number, seize = false) => {
      const sf = analyserSF2(ecrirePresetsAttic([preset(crete)], "Essai").octets);
      return rendreAvecSF2(seize ? { ...sf, sm24: undefined } : sf, note, 100, 0, 64).getChannelData(0);
    };
    // Un quart du pas de seize bits. Le même son plus fort, ramené à ce niveau, est ce qu'il faut entendre.
    const faible = 2 ** -17, fort = rendu(0.5);
    const attendu = fort.map((x) => x * (faible / 0.5));
    const ecart = (x: Float32Array) => rms(x.map((v, i) => v - attendu[i])) / rms(attendu);
    expect(rms(attendu)).toBeGreaterThan(0);
    expect(ecart(rendu(faible))).toBeLessThan(0.02);
    // Les seize bits hauts seuls, ceux qu'un lecteur sans `sm24` joue, n'en rendent rien de juste.
    expect(ecart(rendu(faible, true))).toBeGreaterThan(0.5);
  });
});

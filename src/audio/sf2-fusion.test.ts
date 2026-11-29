// audio/sf2-fusion.test.ts — Le SoundFont chargé, augmenté de presets faits de sons d'Attic.
//
// CE QUE CE FICHIER TIENT. Un preset ajouté se joue, dans la structure fusionnée, EXACTEMENT comme il
// se joue seul : c'est la seule preuve que les indices décalés désignent bien ses instruments et ses
// échantillons, et non ceux de la base. La base ressort intacte, gelée pendant la fusion : une
// écriture sur elle lèverait. Un preset de la base garde son son, et sa place dans la liste.
//
// LA BASE EST UN FICHIER ÉCRIT PUIS RELU, comme dans les autres tests du rendu SoundFont, et non
// FluidR3 : ses cent quarante-huit mégaoctets ne sont pas versionnés.
import { describe, expect, it } from "vitest";
import type { Banque, Zone } from "./clavier-banque";
import { voieDuCanal } from "./midi-canal-percussion";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2, plage } from "./sf2-essai";
import { fusionnerSF2 } from "./sf2-fusion";
import { ecrirePresetsAttic, type PresetAttic } from "./sf2-presets";
import { analyserSF2, chercherZonesInstrument, type StructureSF2 } from "./soundfont";

const SR = 44100;
const sinusInt = (periode: number, secondes: number) =>
  Int16Array.from({ length: Math.round(secondes * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / periode)));

/** La base : un piano en 0.0 et un kit Standard en 128.0, chacun sa sinusoïde. */
const base = () => analyserSF2(ecrireSF2(
  [
    { nom: "Piano", donnees: sinusInt(100, 0.5), taux: SR, noteOriginale: 69 },
    { nom: "Grosse caisse", donnees: sinusInt(441, 0.4), taux: SR, noteOriginale: 36 },
  ],
  [
    { nom: "Piano", zones: [[[43, plage(0, 127)], [53, 0]]] },
    { nom: "Kick", zones: [[[43, plage(36, 36)], [38, 2000], [53, 1]]] },
  ],
  [
    { nom: "Piano", programme: 0, banque: 0, zones: [[[41, 0]]] },
    { nom: "Standard", programme: 0, banque: 128, zones: [[[41, 1]]] },
  ],
));

function sinus(hz: number, secondes: number): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.4 * Math.sin((2 * Math.PI * hz * i) / SR);
  return a;
}
const kit = (notes: Array<[number, number]>): Banque => ({
  zones: notes.map(([racine, hz]): Zone => ({ racine, basse: racine, haute: racine, suitLaTouche: false, audio: sinus(hz, 0.3) })),
  racineSource: 36, largeur: 0, noteBasse: 0, noteHaute: 127, kit: true,
});
const presetsAttic: PresetAttic[] = [
  { nom: "Nappe", banque: 64, programme: 0, relachement: 0.1,
    source: { zones: [{ racine: 62, basse: 0, haute: 127, audio: sinus(293.66, 0.6) }], racineSource: 62, largeur: 2, noteBasse: 0, noteHaute: 127 } },
  { nom: "Kit Attic", banque: 128, programme: 64, relachement: 0.05, source: kit([[36, 80], [38, 190]]) },
  { nom: "Standard Attic", banque: 128, programme: 0, relachement: 0.05, source: kit([[36, 120]]) },
];
const ajout = () => analyserSF2(ecrirePresetsAttic(presetsAttic, "Sons d'Attic").octets);

/** Gèle la structure entière, tampons exceptés, qu'on ne peut geler : une écriture lèverait. */
function geler<T>(x: T): T {
  if (x === null || typeof x !== "object" || ArrayBuffer.isView(x) || x instanceof ArrayBuffer) return x;
  for (const v of Object.values(x)) geler(v);
  return Object.freeze(x);
}

const note = (n: number, fin = 0.25) => [{ note: n, velocite: 100, debut: 0, fin }];
const pareil = (a: AudioBuffer, b: AudioBuffer) => {
  expect(a.length).toBe(b.length);
  for (let c = 0; c < 2; c++) expect(a.getChannelData(c)).toEqual(b.getChannelData(c));
};

describe("la fusion", () => {
  it("JOUE UN PRESET AJOUTÉ EXACTEMENT COMME IL SE JOUE SEUL", () => {
    const seul = ajout(), f = fusionnerSF2(base(), seul);
    for (const [n, programme, banque] of [[62, 0, 64], [74, 0, 64], [36, 64, 128], [38, 64, 128], [36, 0, 128]]) {
      pareil(rendreAvecSF2(f, note(n), 100, programme, banque), rendreAvecSF2(seul, note(n), 100, programme, banque));
    }
    const [m] = chercherZonesInstrument(f, 38, 100, 64, 128);
    expect(m.echantillon.nom).toBe("Kit Attic 38");
    expect(m.donnees).toBe(seul.smpl);
  });

  it("NE TOUCHE PAS LA BASE, qui joue ensuite ce qu'elle jouait", () => {
    const b = geler(base());
    const avant = rendreAvecSF2(b, note(69), 100, 0, 0);
    const f = fusionnerSF2(b, ajout());
    expect(b.presets.length).toBe(2);
    pareil(rendreAvecSF2(b, note(69), 100, 0, 0), avant);
    pareil(rendreAvecSF2(f, note(69), 100, 0, 0), avant);
    expect(chercherZonesInstrument(f, 69, 100, 0, 0)[0].donnees).toBe(b.smpl);
  });

  it("MET UN PRESET DE MÊME BANQUE ET MÊME PROGRAMME À LA PLACE DE CELUI DE LA BASE, et à sa place", () => {
    const b = base(), f = fusionnerSF2(b, ajout());
    expect(f.presets.map((p) => `${p.banque}.${p.programme} ${p.nom}`)).toEqual([
      "0.0 Piano", "128.0 Standard Attic", "64.0 Nappe", "128.64 Kit Attic",
    ]);
    expect(chercherZonesInstrument(f, 36, 100, 0, 128)[0].echantillon.nom).toBe("Standard Att 36");
    // Le repli sur le premier preset, pour un preset absent, reste celui de la base.
    expect(chercherZonesInstrument(f, 69, 100, 99, 99)[0].echantillon.nom).toBe("Piano");
  });

  it("DONNE AU CANAL DIX LE KIT AJOUTÉ que le réglage désigne", () => {
    const f = fusionnerSF2(base(), ajout());
    expect(voieDuCanal(f.presets, 9, { programme: 0, banque: 0 }, { programme: 64, banque: 128 })).toEqual({ voie: "soundfont", programme: 64, banque: 128 });
    expect(voieDuCanal(base().presets, 9, { programme: 0, banque: 0 }, { programme: 64, banque: 128 })).toEqual({ voie: "soundfont", programme: 0, banque: 128 });
  });

  it("REND L'AJOUT SEUL quand aucun SoundFont n'est chargé", () => {
    const a: StructureSF2 = ajout();
    expect(fusionnerSF2(null, a)).toBe(a);
  });
});

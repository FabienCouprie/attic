// audio/sf2-presets.test.ts — Une banque du sampler écrite en preset SoundFont, puis relue et jouée.
//
// CE QUE CE FICHIER TIENT. Le fichier est écrit par `ecrirePresetsAttic`, relu par `analyserSF2` et
// joué par `rendreAvecSF2`, le chemin que l'application prend. Chaque champ de la banque est relu ;
// la hauteur qu'une touche fait entendre est comparée à celle que le sampler lui donne
// (`hauteurJouee`), et non à un nombre écrit à côté ; un kit doit sonner jusqu'à la fin de son
// échantillon quelle que soit la durée de sa note.
//
// LES SONS SONT DES SINUSOÏDES, dont la fréquence se mesure par les passages à zéro : sur un son
// tenu et pur, c'est une mesure au millième de cent, que le suiveur de hauteur ne donnerait pas.
import { describe, expect, it } from "vitest";
import { hauteurJouee, type Banque, type Zone } from "./clavier-banque";
import { frequenceDeNoteMidi } from "./commun";
import { rendreAvecSF2 } from "./midi-soundfont";
import { RELACHEMENT_UN_COUP, doublonsDePresets, ecrirePresetsAttic, type PresetAttic } from "./sf2-presets";
import { analyserSF2 } from "./soundfont";

const SR = 44100;

function sinus(hz: number, secondes: number, crete = 0.5, voies = 1): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: voies, length: Math.round(secondes * SR), sampleRate: SR });
  for (let c = 0; c < voies; c++) {
    const d = a.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = crete * (c === 0 ? 1 : 0.5) * Math.sin((2 * Math.PI * hz * i) / SR);
  }
  return a;
}

const banque = (zones: Zone[], kit = false): Banque => ({ zones, racineSource: 60, largeur: 2, noteBasse: 0, noteHaute: 127, ...(kit ? { kit } : {}) });
const preset = (source: Banque, o: Partial<PresetAttic> = {}): PresetAttic => ({ nom: "Essai", banque: 64, programme: 0, source, relachement: 0.2, ...o });
const relire = (presets: PresetAttic[], nom = "Sons d'Attic") => analyserSF2(ecrirePresetsAttic(presets, nom).octets);

/** La fréquence d'un son pur, par ses passages à zéro montants, interpolés, entre deux instants. */
function frequenceMesuree(audio: AudioBuffer, debut: number, fin: number): number {
  const x = audio.getChannelData(0), sr = audio.sampleRate;
  const passages: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.min(x.length - 1, Math.round(fin * sr)); i++) {
    if (x[i] <= 0 && x[i + 1] > 0) passages.push(i + x[i] / (x[i] - x[i + 1]));
  }
  return ((passages.length - 1) * sr) / (passages[passages.length - 1] - passages[0]);
}

const cents = (f: number, ref: number) => 1200 * Math.log2(f / ref);
const efficace = (audio: AudioBuffer, debut: number, fin: number, voie = 0) => {
  const x = audio.getChannelData(voie), sr = audio.sampleRate;
  let s = 0, n = 0;
  for (let i = Math.round(debut * sr); i < Math.min(x.length, Math.round(fin * sr)); i++) { s += x[i] * x[i]; n++; }
  return n ? Math.sqrt(s / n) : 0;
};

/** Les sous-chunks de la liste `INFO`, lus dans les octets mêmes : elle suit l'en-tête RIFF. */
function listeInfo(octets: ArrayBuffer): Map<string, Uint8Array> {
  const v = new DataView(octets), cc = (p: number) => String.fromCharCode(...new Uint8Array(octets, p, 4));
  expect(cc(12)).toBe("LIST");
  expect(cc(20)).toBe("INFO");
  const fin = 20 + v.getUint32(16, true), champs = new Map<string, Uint8Array>();
  for (let p = 24; p + 8 <= fin;) {
    const t = v.getUint32(p + 4, true);
    champs.set(cc(p), new Uint8Array(octets, p + 8, t));
    p += 8 + t + (t % 2);
  }
  return champs;
}
const texte = (o: Uint8Array) => String.fromCharCode(...o).split(String.fromCharCode(0))[0];

describe("le fichier", () => {
  it("PORTE SA LISTE INFO : la version 2.04, celle des vingt-quatre bits, le moteur, le nom de la banque et l'outil", () => {
    const { octets } = ecrirePresetsAttic([preset(banque([{ racine: 69, basse: 0, haute: 127, audio: sinus(440, 0.2) }]))], "Sons d'Attic");
    const info = listeInfo(octets);
    expect([...info.get("ifil")!]).toEqual([2, 0, 4, 0]);
    expect(texte(info.get("isng")!)).toBe("EMU8000");
    expect(texte(info.get("INAM")!)).toBe("Sons d'Attic");
    expect(texte(info.get("ISFT")!)).toBe("Attic");
    for (const [, o] of info) expect(o.length % 2).toBe(0);
    expect(analyserSF2(octets).nom).toBe("Sons d'Attic");
  });

  it("REFUSE deux presets sur la même banque et le même programme, et les nomme", () => {
    const b = banque([{ racine: 69, basse: 0, haute: 127, audio: sinus(440, 0.1) }]);
    const deux = [preset(b), preset(b, { nom: "Autre" }), preset(b, { programme: 1 })];
    expect(doublonsDePresets(deux)).toEqual(["64.0"]);
    expect(() => ecrirePresetsAttic(deux, "x")).toThrow(RangeError);
  });
});

describe("une banque de hauteurs", () => {
  const grave: Zone = { racine: 48, basse: 21, haute: 59, audio: sinus(frequenceDeNoteMidi(48), 1) };
  const aigu: Zone = { racine: 72, basse: 60, haute: 108, accord: -130, audio: sinus(frequenceDeNoteMidi(72), 1), boucle: { debut: 20000, fin: 40000 } };
  const sf = relire([preset(banque([grave, aigu]), { nom: "Deux zones", programme: 3, relachement: 0.5 })]);

  it("SE RELIT ZONE POUR ZONE : touches, racine, accord, boucle, relâchement", () => {
    expect(sf.presets.map((p) => [p.nom, p.banque, p.programme])).toEqual([["Deux zones", 64, 3]]);
    const [zg, za] = sf.instruments[sf.presets[0].zones[0].instrumentIdx].zones;
    expect([zg.noteMin, zg.noteMax, zg.rootKey, zg.coarseTune, zg.fineTune, zg.boucleActive]).toEqual([21, 59, 48, 0, 0, false]);
    expect([za.noteMin, za.noteMax, za.rootKey, za.coarseTune, za.fineTune, za.boucleActive]).toEqual([60, 108, 72, -1, -30, true]);
    expect(zg.enveloppe!.relachement).toBe(Math.round(1200 * Math.log2(0.5)));
    const ech = sf.echantillons[za.echantillonId];
    expect([ech.debutBoucle - ech.debut, ech.finBoucle - ech.debut, ech.taux, ech.noteOriginale]).toEqual([20000, 40000, SR, 72]);
  });

  it("GARDE LES POINTS du son, sur vingt-quatre bits : les seize hauts en smpl, les huit bas en sm24", () => {
    const ech = sf.echantillons[sf.instruments[0].zones[0].echantillonId];
    const lus = sf.smpl.subarray(ech.debut, ech.fin), bas = sf.sm24!.subarray(ech.debut, ech.fin), source = grave.audio.getChannelData(0);
    expect(lus.length).toBe(source.length);
    for (let i = 0; i < source.length; i += 97) expect(lus[i] * 256 + bas[i]).toBe(Math.round(source[i] * 0x7fffff));
  });

  it("FAIT ENTENDRE À CHAQUE TOUCHE LA HAUTEUR QUE LE SAMPLER LUI DONNE, accord compris", () => {
    const b = banque([grave, aigu]);
    for (const note of [40, 48, 59, 64, 72, 80]) {
      const rendu = rendreAvecSF2(sf, [{ note, velocite: 100, debut: 0, fin: 0.4 }], 100, 3, 64);
      const attendue = frequenceDeNoteMidi(hauteurJouee(b, note)!);
      expect(Math.abs(cents(frequenceMesuree(rendu, 0.05, 0.35), attendue)), `touche ${note}`).toBeLessThan(0.5);
    }
  });

  it("ÉCRIT TOUCHE PAR TOUCHE une zone d'un autre tempérament, sur la hauteur du sampler", () => {
    const z: Zone = { racine: 60, basse: 58, haute: 63, centsParTouche: 50, audio: sinus(frequenceDeNoteMidi(60), 0.5) };
    const lu = relire([preset(banque([z]))]);
    expect(lu.instruments[0].zones.map((x) => [x.noteMin, x.noteMax])).toEqual([[58, 58], [59, 59], [60, 60], [61, 61], [62, 62], [63, 63]]);
    for (const note of [58, 61, 63]) {
      const rendu = rendreAvecSF2(lu, [{ note, velocite: 100, debut: 0, fin: 0.4 }], 100, 0, 64);
      const attendue = frequenceDeNoteMidi(hauteurJouee(banque([z]), note)!);
      expect(Math.abs(cents(frequenceMesuree(rendu, 0.05, 0.35), attendue)), `touche ${note}`).toBeLessThan(0.5);
    }
  });

  it("FAIT D'UN SON STÉRÉO DEUX ÉCHANTILLONS, gauche et droite, placés de part et d'autre", () => {
    const lu = relire([preset(banque([{ racine: 69, basse: 0, haute: 127, audio: sinus(440, 0.3, 0.5, 2) }]))]);
    const zones = lu.instruments[0].zones;
    expect(zones.map((z) => [lu.echantillons[z.echantillonId].type, z.pan])).toEqual([[4, -500], [2, 500]]);
    const rendu = rendreAvecSF2(lu, [{ note: 69, velocite: 100, debut: 0, fin: 0.25 }], 100, 0, 64);
    // La voie gauche porte le son entier, la droite sa moitié : le rendu garde ce rapport.
    expect(efficace(rendu, 0.05, 0.2, 1) / efficace(rendu, 0.05, 0.2, 0)).toBeCloseTo(0.5, 2);
  });

  it("RAMÈNE SOUS LA PLEINE ÉCHELLE un son qui la dépasse, et le relevé le dit", () => {
    const z: Zone = { racine: 69, basse: 0, haute: 127, gain: 2, audio: sinus(440, 0.2, 0.8) };
    const { octets, releve } = ecrirePresetsAttic([preset(banque([z]))], "x");
    expect([releve.ramenes, releve.echantillons, releve.zones]).toEqual([1, 1, 1]);
    expect(releve.reductionMaxDb).toBeCloseTo(20 * Math.log10(1.6), 3);
    expect(Math.max(...analyserSF2(octets).smpl)).toBe(32767);
  });
});

describe("un kit", () => {
  const frappe = (hz: number, secondes: number) => sinus(hz, secondes, 0.6);
  const zones: Zone[] = [[36, 60], [38, 200], [42, 3000], [46, 2500]].map(([racine, hz]) => (
    { racine, basse: racine, haute: racine, suitLaTouche: false, unCoup: true, audio: frappe(hz, 0.6) }));
  const sf = relire([preset(banque(zones, true), { nom: "Kit Attic", banque: 128, programme: 64, relachement: 0.05 })]);

  it("POSE LE RELÂCHEMENT LE PLUS LONG sur chaque frappe, et une classe aux charleys", () => {
    const lues = sf.instruments[0].zones;
    expect(lues.map((z) => [z.noteMin, z.rootKey, z.enveloppe!.relachement, z.classeExclusive])).toEqual([
      [36, 36, RELACHEMENT_UN_COUP, 0], [38, 38, RELACHEMENT_UN_COUP, 0], [42, 42, RELACHEMENT_UN_COUP, 1], [46, 46, RELACHEMENT_UN_COUP, 1],
    ]);
  });

  it("SONNE JUSQU'À LA FIN DE SON ÉCHANTILLON, la note MIDI fût-elle de vingt millisecondes", () => {
    const rendu = rendreAvecSF2(sf, [{ note: 38, velocite: 127, debut: 0, fin: 0.02 }], 100, 64, 128);
    expect(rendu.duration).toBeGreaterThan(0.59);
    // Un décibel par seconde de relâchement : sur six dixièmes, la fin est au niveau du début.
    expect(efficace(rendu, 0.5, 0.58) / efficace(rendu, 0.02, 0.1)).toBeGreaterThan(0.85);
    expect(Math.abs(cents(frequenceMesuree(rendu, 0.05, 0.5), 200))).toBeLessThan(0.5);
  });

  it("LAISSE MUETTE une touche sans son", () => {
    const rendu = rendreAvecSF2(sf, [{ note: 40, velocite: 127, debut: 0, fin: 0.2 }], 100, 64, 128);
    expect(efficace(rendu, 0, 0.2)).toBe(0);
  });
});

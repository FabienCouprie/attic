// audio/sf2-fusion-octets.test.ts — Deux fichiers .sf2 réunis sur leurs octets, sans rien perdre.
//
// CE QUE CE FICHIER TIENT (lot 2 de la fusion de SoundFont, 2026-12-04).
//  · Chaque preset retenu joue, dans le fichier réuni, EXACTEMENT ce qu'il jouait dans le sien : c'est
//    la preuve que les points, les en-têtes d'échantillon, le lien stéréo, l'instrument et
//    l'échantillon désignés ont été décalés juste.
//  · Ce que l'analyseur ne lit pas traverse : un générateur d'envoi de réverbe (32) est recopié tel
//    quel, et seuls les générateurs 41 et 53 du second fichier changent de valeur.
//  · Un preset écarté par la règle disparaît, avec ses sacs ; la liste INFO porte le nom donné, et
//    garde le copyright, l'auteur et le commentaire de chaque fichier.
//  · Le sm24 se garde quand chaque fichier le porte ; un indice qui passerait seize bits fait refuser.
import { describe, expect, it } from "vitest";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2, plage } from "./sf2-essai";
import { fusionnerOctetsSF2, rangsDuFichier, renommerOctetsSF2 } from "./sf2-fusion-octets";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
const sinus = (periode: number, s: number, crete = 8192) => Int16Array.from({ length: Math.round(s * SR) }, (_, i) => Math.round(crete * Math.sin((2 * Math.PI * i) / periode)));

/** Le premier fichier : un piano en 0.0, son instrument portant un envoi de réverbe (32). */
const premier = () => ecrireSF2(
  [{ nom: "Piano", donnees: sinus(100, 0.5), taux: SR, noteOriginale: 69 }],
  [{ nom: "Piano", zones: [[[43, plage(0, 127)], [32, 200], [53, 0]]] }],
  [{ nom: "Piano", programme: 0, banque: 0, zones: [[[41, 0]]] }],
  { nom: "Premier" },
);
/** Le second : une nappe stéréo en 0.0 (doublon du premier) et un kit en 128.0, deux instruments. */
const second = () => ecrireSF2(
  [
    { nom: "Nappe L", donnees: sinus(150, 0.6), taux: SR, noteOriginale: 60, type: 4, lien: 1 },
    { nom: "Nappe R", donnees: sinus(150, 0.6, 4096), taux: SR, noteOriginale: 60, type: 2, lien: 0 },
    { nom: "Kick", donnees: sinus(441, 0.4), taux: SR, noteOriginale: 36 },
  ],
  [
    { nom: "Nappe", zones: [[[43, plage(0, 127)], [17, -500], [53, 0]], [[43, plage(0, 127)], [17, 500], [53, 1]]] },
    { nom: "Kick", zones: [[[38, 2000]], [[43, plage(36, 36)], [53, 2]]] },
  ],
  [
    { nom: "Nappe", programme: 0, banque: 0, zones: [[[41, 0]]] },
    { nom: "Standard", programme: 0, banque: 128, zones: [[[41, 1]]] },
  ],
  { nom: "Second" },
);

const note = (n: number) => [{ note: n, velocite: 100, debut: 0, fin: 0.3 }];
const pareil = (a: AudioBuffer, b: AudioBuffer) => {
  expect(a.length).toBe(b.length);
  for (let c = 0; c < 2; c++) expect(a.getChannelData(c)).toEqual(b.getChannelData(c));
};

describe("la fusion de deux fichiers sur leurs octets", () => {
  it("FAIT JOUER À CHAQUE PRESET RETENU CE QU'IL JOUAIT DANS SON FICHIER", () => {
    const { octets } = fusionnerOctetsSF2(premier(), second(), { nom: "Réunion" });
    const reunie = analyserSF2(octets), a = analyserSF2(premier()), b = analyserSF2(second());
    expect(reunie.presets.map((p) => `${p.banque}.${p.programme} ${p.nom}`)).toEqual(["0.0 Piano", "0.0 Nappe", "128.0 Standard"]);
    // Le premier 0.0 est celui que `chercherZonesInstrument` trouve : le piano, comme dans son fichier.
    pareil(rendreAvecSF2(reunie, note(69), 100, 0, 0), rendreAvecSF2(a, note(69), 100, 0, 0));
    pareil(rendreAvecSF2(reunie, note(36), 100, 0, 128), rendreAvecSF2(b, note(36), 100, 0, 128));
    expect(reunie.nom).toBe("Réunion");
  });

  it("ÉCARTE LE PRESET QUE LA RÈGLE ÉCARTE, et la nappe stéréo garde ses deux voies liées", () => {
    const sansPiano = fusionnerOctetsSF2(premier(), second(), { nom: "x", ecartesDuPremier: new Set(["0.0"]) });
    const reunie = analyserSF2(sansPiano.octets), b = analyserSF2(second());
    expect(rangsDuFichier(sansPiano.octets).map((r) => `${r.banque}.${r.programme} ${r.nom}`)).toEqual(["0.0 Nappe", "128.0 Standard"]);
    pareil(rendreAvecSF2(reunie, note(60), 100, 0, 0), rendreAvecSF2(b, note(60), 100, 0, 0));
    const nappe = reunie.echantillons.filter((e) => e.nom.startsWith("Nappe"));
    expect(nappe.map((e) => e.type)).toEqual([4, 2]);
  });

  it("RECOPIE CE QUE L'ANALYSEUR NE LIT PAS, et ne change que les générateurs 41 et 53 du second", () => {
    const { octets } = fusionnerOctetsSF2(premier(), second(), { nom: "x" });
    const gens = (o: ArrayBuffer) => {
      const v = new Uint8Array(o);
      let p = 0;
      while (!(v[p] === 0x69 && v[p + 1] === 0x67 && v[p + 2] === 0x65 && v[p + 3] === 0x6e)) p++;
      const t = v[p + 4] | (v[p + 5] << 8) | (v[p + 6] << 16);
      return Array.from({ length: t / 4 - 1 }, (_, k) => [v[p + 8 + 4 * k] | (v[p + 9 + 4 * k] << 8), (v[p + 10 + 4 * k] | (v[p + 11 + 4 * k] << 8)) << 16 >> 16]);
    };
    const avant = [...gens(premier()), ...gens(second()).map(([t, x]) => [t, t === 53 ? x + 1 : x])];
    expect(gens(octets)).toEqual(avant);
    expect(gens(octets)).toContainEqual([32, 200]);
  });

  it("REFUSE ce qui n'est pas un SoundFont 2, et ne laisse aucun sm24 entre deux fichiers qui n'en ont pas", () => {
    expect(() => fusionnerOctetsSF2(new ArrayBuffer(64), second(), { nom: "x" })).toThrow();
    expect(fusionnerOctetsSF2(premier(), second(), { nom: "x" }).sm24Laisse).toBe(false);
  });

  it("GARDE LA DATE, L'AUTEUR, LE COPYRIGHT ET LE COMMENTAIRE, joints quand les deux fichiers diffèrent", () => {
    const a = avecInfo(avecInfo(premier(), "ICOP", "(c) Un"), "IENG", "Moi");
    const b = avecInfo(avecInfo(second(), "ICOP", "(c) Deux"), "IENG", "Moi");
    const lue = info(fusionnerOctetsSF2(a, avecInfo(b, "ICMT", "Une note"), { nom: "Réunion" }).octets);
    expect([lue.get("INAM"), lue.get("ICOP"), lue.get("IENG"), lue.get("ICMT")]).toEqual(["Réunion", "(c) Un ; (c) Deux", "Moi", "Une note"]);
    // Renommer ne change que le nom.
    const renomme = info(renommerOctetsSF2(a, "Autre"));
    expect([renomme.get("INAM"), renomme.get("ICOP"), renomme.get("IENG")]).toEqual(["Autre", "(c) Un", "Moi"]);
  });

  it("GARDE LE sm24 QUAND CHAQUE FICHIER LE PORTE, et dit qu'il le laisse sinon", () => {
    const points = (o: ArrayBuffer) => analyserSF2(o).smpl.length;
    const deux = fusionnerOctetsSF2(avecSm24(premier()), avecSm24(second()), { nom: "x" });
    expect([deux.sm24Laisse, tailleDe(deux.octets, "sm24")]).toEqual([false, points(premier()) + points(second())]);
    const un = fusionnerOctetsSF2(avecSm24(premier()), second(), { nom: "x" });
    expect([un.sm24Laisse, tailleDe(un.octets, "sm24")]).toEqual([true, null]);
    expect(tailleDe(renommerOctetsSF2(avecSm24(premier()), "x"), "sm24")).toBe(points(premier()));
  });

  it("REFUSE UNE FUSION QUI PASSERAIT 65 535 enregistrements d'une table, au lieu de replier ses indices", () => {
    const large = ecrireSF2(
      [{ nom: "Un", donnees: sinus(100, 0.01), taux: SR, noteOriginale: 60 }],
      [{ nom: "Large", zones: Array.from({ length: 32768 }, () => [[53, 0]] as Array<[number, number]>) }],
      [{ nom: "Large", programme: 0, banque: 0, zones: [[[41, 0]]] }],
    );
    expect(() => fusionnerOctetsSF2(large, large, { nom: "x" })).toThrow(/65536 enregistrements ibag/);
  });
});

// ─── De quoi poser sur un fichier d'essai ce que l'écrivain n'écrit pas ───

const lu32 = (v: Uint8Array, p: number) => (v[p] | (v[p + 1] << 8) | (v[p + 2] << 16) | (v[p + 3] << 24)) >>> 0;
const idA = (v: Uint8Array, p: number) => String.fromCharCode(v[p], v[p + 1], v[p + 2], v[p + 3]);

/** Un chunk : son identifiant, sa taille, son corps et l'octet de remplissage d'une taille impaire. */
function chunk(id: string, corps: Uint8Array): Uint8Array {
  const c = new Uint8Array(8 + corps.length + (corps.length % 2));
  c.set(Array.from(id, (x) => x.charCodeAt(0)));
  new DataView(c.buffer).setUint32(4, corps.length, true);
  c.set(corps, 8);
  return c;
}

/** Le fichier, un chunk inséré en `p`, la taille du RIFF et celle de la liste qui l'englobe allongées. */
function inserer(octets: ArrayBuffer, p: number, ajout: Uint8Array, tailleDeLaListe: number): ArrayBuffer {
  const v = new Uint8Array(octets), r = new Uint8Array(v.length + ajout.length);
  r.set(v.subarray(0, p)); r.set(ajout, p); r.set(v.subarray(p), p + ajout.length);
  const d = new DataView(r.buffer);
  for (const q of [4, tailleDeLaListe]) d.setUint32(q, d.getUint32(q, true) + ajout.length, true);
  return r.buffer;
}

/** La liste INFO est le premier chunk du RIFF, en 12 ; elle finit après sa taille, lue en 16. */
const finInfo = (o: ArrayBuffer) => 20 + lu32(new Uint8Array(o), 16);
const avecInfo = (o: ArrayBuffer, id: string, texte: string) =>
  inserer(o, finInfo(o), chunk(id, Uint8Array.from([...Array.from(texte, (c) => c.charCodeAt(0)), 0])), 16);

/** Un sm24 d'un octet par point, posé juste après `smpl`, premier chunk de la liste sdta. */
function avecSm24(o: ArrayBuffer): ArrayBuffer {
  const sdta = finInfo(o), tailleSmpl = lu32(new Uint8Array(o), sdta + 16);
  return inserer(o, sdta + 20 + tailleSmpl, chunk("sm24", new Uint8Array(tailleSmpl / 2).fill(0x7f)), sdta + 4);
}

/** La taille d'un chunk, cherché par son identifiant d'un bout à l'autre du fichier ; null s'il manque. */
function tailleDe(o: ArrayBuffer, id: string): number | null {
  const v = new Uint8Array(o);
  for (let p = 12; p + 8 <= v.length; p++) if (idA(v, p) === id) return lu32(v, p + 4);
  return null;
}

/** Les champs texte de la liste INFO, par identifiant. */
function info(o: ArrayBuffer): Map<string, string> {
  const v = new Uint8Array(o), m = new Map<string, string>();
  for (let p = 24; p < finInfo(o);) {
    const t = lu32(v, p + 4);
    m.set(idA(v, p), new TextDecoder("latin1").decode(v.subarray(p + 8, p + 8 + t)).split(String.fromCharCode(0))[0]);
    p += 8 + t + (t % 2);
  }
  return m;
}

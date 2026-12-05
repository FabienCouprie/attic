// audio/sf2-essai.ts — Un fichier SoundFont 2 écrit en mémoire, pour les tests.
//
// POURQUOI UN FICHIER ET NON UNE STRUCTURE. Les tests du rendu SoundFont bâtissaient une
// `StructureSF2` à la main : une zone par preset, aucune zone globale, rien de ce que l'analyseur lit
// d'un vrai fichier. Deux défauts sont passés par là. Le 2026-11-24, un kit dont la première zone ne
// sonnait pas, que seule l'application a montré ; le 2026-11-28, l'enveloppe de volume que FluidR3
// range dans la zone globale de ses instruments, et que l'analyseur jetait. Un test qui écrit le
// fichier, puis le relit par `analyserSF2`, exerce ce que l'application exerce.
//
// L'ÉCRIVAIN VIT DANS `sf2-ecriture.ts` DEPUIS LE 2026-11-29, où l'application l'emploie pour faire
// entrer ses propres sons dans un SoundFont. Ce module en garde les noms que les tests emploient :
// les tests écrivent donc leurs fichiers par le même code que l'application.

export { ecrireSF2, plage } from "./sf2-ecriture";
export type {
  EchantillonEcrit as EchantillonEssai, ZoneEcrite as ZoneEssai,
  InstrumentEcrit as InstrumentEssai, PresetEcrit as PresetEssai,
} from "./sf2-ecriture";

const idA = (v: Uint8Array, p: number) => String.fromCharCode(v[p], v[p + 1], v[p + 2], v[p + 3]);

/**
 * LE MÊME FICHIER EN 24 BITS, ce que l'écrivain d'Attic n'écrit pas (2026-12-05) : `bas` posé en chunk
 * `sm24` juste après `smpl`, et la version `ifil` réécrite en 2.`mineur`. La taille du chunk est celle de
 * `bas`, si bien qu'un test peut en poser une fausse ; un octet de remplissage suit une taille impaire.
 */
export function en24Bits(octets: ArrayBuffer, bas: Uint8Array, mineur = 4): ArrayBuffer {
  const v = new Uint8Array(octets.slice(0)), d = new DataView(v.buffer);
  let sdta = -1;
  for (let p = 12; p + 12 <= v.length;) {
    const t = d.getUint32(p + 4, true);
    if (idA(v, p) === "LIST" && idA(v, p + 8) === "INFO") {
      for (let q = p + 12; q < p + 8 + t;) {
        const u = d.getUint32(q + 4, true);
        if (idA(v, q) === "ifil") d.setUint16(q + 10, mineur, true);
        q += 8 + u + (u % 2);
      }
    }
    if (idA(v, p) === "LIST" && idA(v, p + 8) === "sdta") sdta = p;
    p += 8 + t + (t % 2);
  }
  const apres = sdta + 20 + d.getUint32(sdta + 16, true);
  const ajout = new Uint8Array(8 + bas.length + (bas.length % 2));
  ajout.set(Array.from("sm24", (c) => c.charCodeAt(0)));
  new DataView(ajout.buffer).setUint32(4, bas.length, true);
  ajout.set(bas, 8);
  const r = new Uint8Array(v.length + ajout.length), e = new DataView(r.buffer);
  r.set(v.subarray(0, apres)); r.set(ajout, apres); r.set(v.subarray(apres), apres + ajout.length);
  for (const q of [4, sdta + 4]) e.setUint32(q, e.getUint32(q, true) + ajout.length, true);
  return r.buffer;
}

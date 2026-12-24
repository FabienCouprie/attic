// audio/soundfont-bornes.test.ts — Où une voix lit-elle son échantillon quand la zone en déplace les bornes ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-12-22 contre FluidSynth. Une zone d'instrument peut déplacer
// la boucle de son échantillon (générateurs 2 et 3, en points, 45 et 50, par pas de 32 768) et ses bornes (0
// et 4 pour le début, 1 et 12 pour la fin). Aucun n'était lu : 48 presets de Timbres of Heaven et un de
// FluidR3 tournaient sur la boucle du fichier et non sur la leur, dont « Shamisen » (106), 8 dB trop fort.
//
// L'ÉCHANTILLON EST UNE RAMPE : la valeur d'un point DIT SA POSITION. Le son rendu donne donc le parcours de la
// voix, point par point, et c'est lui qui se compare : un champ bien lu que le rendu n'emploierait pas
// laisserait ce fichier rouge.
//
// LES PARCOURS ATTENDUS SONT CEUX QUE FLUIDSYNTH 2.6.3 JOUE sur le même fichier, relevés les 2026-12-23 et
// 2026-12-24 en points flottants, réverbération et chœur coupés. La règle : locale et globale comme partout,
// générateur par générateur ; les huit sont IGNORÉS au preset ; une boucle fausse dans le fichier se corrige
// AVANT d'être déplacée ; ce qui sort de l'échantillon après le déplacement y est ramené.
import { describe, expect, it } from "vitest";
import { frequenceDeTravail } from "./frequence-de-travail";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2, type ZoneEssai } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const N = 60000, MILIEU = 30000, BOUCLE: Paire = [10000, 20000];
type Paire = [number, number];

/** Le parcours : d'où la voix part, puis la boucle où elle tourne, ou le point où elle s'arrête ; `null`, muette. */
type Parcours = { depart: number; boucle: Paire } | { depart: number; fin: number } | null;
interface Cas { nom: string; instrument: ZoneEssai[]; preset: ZoneEssai[]; shdr: Paire; attendu: Parcours }

const B: [number, number] = [54, 1];
const enBoucle = (a: number, b: number, depart = 0): Parcours => ({ depart, boucle: [a, b] });
const jusquA = (fin: number, depart = 0): Parcours => ({ depart, fin });
const instrument = (nom: string, zones: ZoneEssai[], attendu: Parcours): Cas => ({ nom, instrument: zones, preset: [[]], shdr: BOUCLE, attendu });
const preset = (nom: string, zone: ZoneEssai, zones: ZoneEssai[], attendu: Parcours): Cas => ({ nom, instrument: [zone], preset: zones, shdr: BOUCLE, attendu });
const fichier = (nom: string, shdr: Paire, deplacements: ZoneEssai, attendu: Parcours): Cas => ({ nom, instrument: [[B, ...deplacements]], preset: [[]], shdr, attendu });

const CAS: readonly Cas[] = [
  instrument("le témoin sans boucle", [[]], jusquA(N)),
  instrument("le témoin en boucle", [[B]], enBoucle(10000, 20000)),

  instrument("DÉBUT DE BOUCLE (2), en avant", [[B, [2, 500]]], enBoucle(10500, 20000)),
  instrument("DÉBUT DE BOUCLE (2), en arrière", [[B, [2, -500]]], enBoucle(9500, 20000)),
  instrument("FIN DE BOUCLE (3), en avant", [[B, [3, 500]]], enBoucle(10000, 20500)),
  instrument("FIN DE BOUCLE (3), en arrière", [[B, [3, -500]]], enBoucle(10000, 19500)),
  instrument("LES PAS DE 32 768 (45 et 50)", [[B, [45, 1], [50, 1]]], enBoucle(42768, 52768)),
  instrument("LES POINTS ET LES PAS S'ADDITIONNENT", [[B, [45, 1], [2, -500], [50, 1], [3, -200]]], enBoucle(42268, 52568)),
  instrument("DÉBUT DE L'ÉCHANTILLON (0)", [[[0, 500]]], jusquA(N, 500)),
  instrument("début de l'échantillon (0), la boucle ne bouge pas", [[B, [0, 500]]], enBoucle(10000, 20000, 500)),
  instrument("DÉBUT DE L'ÉCHANTILLON, par pas (4)", [[[4, 1]]], jusquA(N, 32768)),
  instrument("FIN DE L'ÉCHANTILLON (1)", [[[1, -500]]], jusquA(59500)),
  instrument("FIN DE L'ÉCHANTILLON, par pas (12)", [[[12, -1]]], jusquA(27232)),

  instrument("LA GLOBALE VAUT pour une zone qui n'écrit pas la sienne", [[B, [2, 500]], []], enBoucle(10500, 20000)),
  instrument("LA LOCALE REMPLACE", [[B, [2, 500]], [[2, 100]]], enBoucle(10100, 20000)),
  instrument("un zéro local remplace, au début", [[B, [2, 500]], [[2, 0]]], enBoucle(10000, 20000)),
  instrument("la locale remplace, à la fin", [[B, [3, -500]], [[3, -100]]], enBoucle(10000, 19900)),
  instrument("un zéro local remplace les pas", [[B, [45, 1], [50, 1]], [[45, 0], [50, 0]]], enBoucle(10000, 20000)),
  instrument("CHAQUE GÉNÉRATEUR POUR SOI : des points en global, des pas en local", [[B, [2, 500]], [[45, 1], [50, 1]]], enBoucle(43268, 52768)),
  instrument("la globale vaut aussi pour l'échantillon", [[[0, 500], [1, -500]], []], jusquA(59500, 500)),
  instrument("un zéro local remplace, pour l'échantillon", [[[0, 500], [1, -500], [4, 1], [12, -1]], [[0, 0], [1, 0], [4, 0], [12, 0]]], jusquA(N)),

  preset("au preset, la boucle ne se déplace pas", [B], [[[2, 500], [3, 500], [45, 1], [50, 1]]], enBoucle(10000, 20000)),
  preset("ni par sa zone globale", [B], [[[2, 500]], []], enBoucle(10000, 20000)),
  preset("NI PAR-DESSUS CELLE DE L'INSTRUMENT", [B, [2, 500]], [[[2, 300]]], enBoucle(10500, 20000)),
  preset("au preset, l'échantillon non plus", [], [[[0, 500], [1, -500], [4, 1], [12, -1]]], jusquA(N)),

  instrument("UN DÉBUT DE BOUCLE AVANT L'ÉCHANTILLON y est ramené", [[B, [2, -12000]]], enBoucle(0, 20000)),
  instrument("UNE FIN DE BOUCLE APRÈS L'ÉCHANTILLON y est ramenée", [[B, [50, 1], [3, 9000]]], enBoucle(10000, N)),
  instrument("UNE FIN DE BOUCLE HORS DE smpl aussi", [[B, [50, 2]]], enBoucle(10000, N)),
  instrument("UN DÉBUT APRÈS LA FIN s'échange avec elle", [[B, [2, 15000]]], enBoucle(20000, 25000)),
  instrument("UNE BOUCLE D'UN POINT ne boucle pas", [[B, [2, 9999]]], jusquA(N)),
  instrument("début et fin de l'échantillon au-delà de lui", [[[0, -100], [1, 100]]], jusquA(N)),
  instrument("L'ÉCHANTILLON RETOURNÉ se lit à l'endroit", [[[0, 10000], [1, -30000], [12, -1]]], jusquA(10000)),
  instrument("UN ÉCHANTILLON VIDE SE TAIT", [[[0, 27232], [4, 1]]], null),
  instrument("UN ÉCHANTILLON VIDE SE TAIT, même en boucle", [[B, [0, 27232], [4, 1]]], null),
  instrument("UN DÉPART DANS LA BOUCLE", [[B, [0, 15000]]], enBoucle(10000, 20000, 15000)),
  instrument("UN DÉPART À LA FIN EXACTE DE LA BOUCLE repart de son début", [[B, [0, 20000]]], enBoucle(10000, 20000, 10000)),
  instrument("UN DÉPART APRÈS LA BOUCLE repart de son début", [[B, [0, 25000]]], enBoucle(10000, 20000, 10000)),
  instrument("une fin de l'échantillon dans la boucle ne la coupe pas", [[B, [1, -12232], [12, -1]]], enBoucle(10000, 20000)),

  fichier("UNE BOUCLE NULLE DANS LE FICHIER, que la zone écrit", [0, 0], [[2, 10000], [3, 20000]], enBoucle(10000, 20000)),
  fichier("UNE BOUCLE HORS DE L'ÉCHANTILLON se corrige, puis se déplace", [-3046, -3046], [[2, 500]], enBoucle(500, N)),
  fichier("UNE BOUCLE INVERSÉE s'échange, puis se déplace", [20000, 10000], [[2, 500]], enBoucle(10500, 20000)),
  fichier("UNE FIN DANS LE BOURRAGE se déplace avant d'être ramenée", [10000, 60020], [[3, -500]], enBoucle(10000, 59520)),
  fichier("UN DÉBUT HORS DE smpl se corrige, puis se déplace", [900000, 20000], [[2, 500]], enBoucle(20500, N)),
];

// La rampe entre deux échantillons constants : une lecture hors d'elle se verrait. Le premier fait trois mille
// points, plus les quarante-six nuls qui suivent chaque échantillon : le point 0 de `smpl` est donc à −3046.
const SR = frequenceDeTravail();
const RAMPE = Int16Array.from({ length: N }, (_, i) => i - MILIEU);
const plein = (v: number) => new Int16Array(3000).fill(v);
const SORTES = [...new Map(CAS.map((c) => [String(c.shdr), c.shdr])).values()];
const finir = (zones: ZoneEssai[], dernier: [number, number]): ZoneEssai[] => zones.map((z, k) => (k === zones.length - 1 ? [...z, dernier] : z));
const SF2 = analyserSF2(ecrireSF2(
  [
    { nom: "Avant", donnees: plein(32000), taux: SR, noteOriginale: 69 },
    ...SORTES.map((boucle, k) => ({ nom: `Rampe${k}`, donnees: RAMPE, taux: SR, noteOriginale: 69, boucle })),
    { nom: "Apres", donnees: plein(-32000), taux: SR, noteOriginale: 69 },
  ],
  CAS.map((c, i) => ({ nom: `I${i}`, zones: finir(c.instrument, [53, 1 + SORTES.findIndex((s) => String(s) === String(c.shdr))]) })),
  CAS.map((c, i) => ({ nom: `P${i}`, programme: i, banque: 0, zones: finir(c.preset, [41, i]) })),
));

/** La note de l'échantillon, deux secondes et demie : deux tours de la boucle la plus longue. */
const TENUE = 2.5;
const ecouter = (programme: number) =>
  rendreAvecSF2(SF2, [{ note: 69, velocite: 127, debut: 0, fin: TENUE }], 100, programme, 0, [{ instant: 0, controleur: 7, valeur: 127 }]).getChannelData(0);

/** Le point que la voix lit après `t` points, ou rien une fois qu'elle s'est tue. */
function positionA(p: Exclude<Parcours, null>, t: number): number | null {
  const x = p.depart + t;
  // Le dernier point n'est pas joué : l'interpolateur s'arrête quand il n'a plus de voisin, comme FluidSynth.
  if ("fin" in p) return x < p.fin - 1 ? x : null;
  const [a, b] = p.boucle;
  return x < b ? x : a + ((x - a) % (b - a));
}

/** Le plus grand écart, en points, entre le parcours entendu et l'attendu, l'attaque passée. */
function ecartAuParcours(son: Float32Array, gain: number, attendu: Parcours): number {
  let pire = 0;
  for (let t = 200; t < Math.round((TENUE - 0.05) * SR); t++) {
    const position = attendu && positionA(attendu, t), v = son[t] ?? 0;
    pire = Math.max(pire, position === null ? (v === 0 ? 0 : N) : Math.abs(v / gain + MILIEU - position));
  }
  return pire;
}

describe("les bornes de l'échantillon et de sa boucle, déplacées comme dans FluidSynth", () => {
  const temoin = ecouter(0), gain = (temoin[9000] - temoin[1000]) / 8000;
  it.each(CAS.map((c, i) => [c.nom, c.attendu, i] as const))("%s", (_nom, attendu, programme) => {
    expect(ecartAuParcours(ecouter(programme), gain, attendu)).toBeLessThan(0.1);
  });
});

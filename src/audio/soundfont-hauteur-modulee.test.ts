// audio/soundfont-hauteur-modulee.test.ts — La hauteur d'une voix bouge-t-elle comme la zone le demande ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-12-22 contre FluidSynth. Une zone module sa hauteur par trois
// générateurs : 5, le LFO de modulation ; 6, le LFO de vibrato ; 7, l'enveloppe de modulation. Aucun n'était lu. Le
// palier de l'enveloppe étant au plein par défaut, un 7 seul TRANSPOSE toute la note : « 808 Tom » de FluidR3 sonnait
// 1,5 demi-ton trop bas, et « StarShip » de Timbres of Heaven 11.
//
// LES CENTS ATTENDUS SONT CEUX QUE FLUIDSYNTH 2.6.3 JOUE sur les mêmes zones, relevés le 2026-12-24 bloc de 64
// échantillons par bloc de 64. La règle :
//   cents = LFO de modulation × [5] + LFO de vibrato × [6] + enveloppe de modulation × [7]
// Les générateurs 21 et 22 règlent le retard et la fréquence du premier LFO, 23 et 24 ceux du second. Tous suivent les
// niveaux communs : la locale remplace la globale, même par un zéro, et le preset S'AJOUTE à l'instrument.
//
// FLUIDSYNTH TRONQUE LA HAUTEUR AU CENT INFÉRIEUR, Attic non : le son d'Attic est donc de zéro à un cent au-dessus.
//
// CE QUI SE COMPARE EST LE SON. Deux fichiers portent les mêmes zones, l'un sur une constante, qui dit le gain, l'autre
// sur une rampe : leur rapport dit la POSITION LUE, et son avance dans un bloc, le pas de lecture de ce bloc.
import { describe, expect, it } from "vitest";
import { frequenceDeTravail } from "./frequence-de-travail";
import { rendreAvecSF2 } from "./midi-soundfont";
import type { NoteEvenement } from "./midi-sequence";
import { ecrireSF2, type ZoneEssai } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

/**
 * Les blocs où la hauteur se compare, jusqu'à 1,16 s. `null`, un bloc qui ne se compare pas : FluidSynth y sort de la rampe, ou
 * la voix, à pas très lent, y lit encore le premier point de l'échantillon, où la courbe entre deux points n'est pas une droite.
 */
const BLOCS = [0, 1, 10, 43, 120, 400, 800] as const;
type Cents = readonly (number | null)[];
interface Cas { nom: string; instrument: ZoneEssai[]; preset: ZoneEssai[]; note: number; fin: number; attendu: Cents; marge: number }

const cas = (nom: string, instrument: ZoneEssai[], attendu: Cents, reste: Partial<Cas> = {}): Cas =>
  ({ nom, instrument, preset: [[]], note: 69, fin: 2, attendu, marge: 0.1, ...reste });
const partout = (cents: number): Cents => BLOCS.map(() => cents);

// Un LFO de 100 cents aux réglages par défaut, 8,18 Hz, puis les mêmes réglés autrement.
const RIEN = partout(0);
const LFO: Cents = [0, 4, 47, -5, 30, -99, 3];
const LFO_RENVERSE: Cents = [0, -5, -48, 4, -31, 98, -4];
const LFO_A_40: Cents = [0, 1, 18, -2, 12, -40, 1];
const LFO_A_140: Cents = [0, 6, 66, -6, 42, -138, 4];
const RETARD_D_UNE_SECONDE: Cents = [0, 0, 0, 0, 0, 0, 73];
const RETARD_D_UNE_DEMIE: Cents = [0, 0, 0, 0, 0, -66, 35];
const A_2_HERTZ: Cents = [0, 1, 11, 51, 57, 74, 50];
const A_5_HERTZ: Cents = [0, 2, 28, 78, -62, -72, -58];
const A_1_HERTZ: Cents = [0, 0, 7, 30, null, -83, 35];

/** L'enveloppe d'Attic se compte en échantillons, celle de FluidSynth en blocs entiers : un bloc d'écart au plus, ici deux cents. */
const ENVELOPPE = { marge: 2 };
/** Un relâchement de volume de huit secondes, pour entendre ce que la hauteur fait après la touche rendue. */
const VOLUME_LONG: [number, number] = [38, 3600];

const REGLE: readonly Cas[] = [
  cas("le témoin : rien d'écrit, rien ne bouge", [[]], RIEN),
  cas("LE LFO DE MODULATION (5) part de zéro en montant", [[[5, 100]]], LFO),
  cas("LE LFO DE VIBRATO (6), de même", [[[6, 100]]], LFO),
  cas("le 5 négatif part en descendant", [[[5, -100]]], LFO_RENVERSE),
  cas("le 6 négatif, de même", [[[6, -100]]], LFO_RENVERSE),
  cas("LE RETARD ET LA FRÉQUENCE DU PREMIER (21, 22)", [[[5, 100], [21, 0], [22, -2400]]], [0, 0, 0, 0, 0, 0, 68]),
  cas("LE RETARD ET LA FRÉQUENCE DU SECOND (23, 24)", [[[6, 100], [23, 0], [24, -2400]]], [0, 0, 0, 0, 0, 0, 68]),
  cas("23 et 24 ne règlent pas le 5", [[[5, 100], [23, 0], [24, -2400]]], LFO),
  cas("21 et 22 ne règlent pas le 6", [[[6, 100], [21, 0], [22, -2400]]], LFO),
  cas("la touche n'y change rien", [[[5, 100]]], LFO, { note: 45 }),
  cas("LES DEUX LFO S'ADDITIONNENT", [[[5, 70], [6, 50], [24, 900]]], [0, 7, 73, -32, 42, -73, -6]),
  cas("LES LFO CONTINUENT après la touche rendue", [[[5, 100], [22, -2400], VOLUME_LONG]], A_2_HERTZ, { fin: 1 }),

  cas("UN 7 SEUL TRANSPOSE TOUTE LA NOTE, dès le premier bloc", [[[7, 600]]], partout(600)),
  cas("vers le bas aussi", [[[7, -600]]], partout(-600)),
  cas("le retard de l'enveloppe (25)", [[[7, 600], [25, 0]]], [0, 0, 0, 0, 0, 0, 600], ENVELOPPE),
  // Au pied de l'attaque, FluidSynth lit une table de 128 points et Attic la courbe elle-même : deux blocs ne se comparent pas.
  cas("son attaque convexe (26)", [[[7, 600], [26, 0]]], [null, null, 150, 301, 410, 541, 600], ENVELOPPE),
  cas("son maintien et sa chute (27, 28, 29)", [[[7, 600], [27, 0], [28, 0], [29, 1000]]], [600, 600, 600, 600, 600, 600, 503], ENVELOPPE),
  cas("son palier (29)", [[[7, 600], [28, 0], [29, 400]]], [600, 600, 592, 563, 496, 360, 360], ENVELOPPE),
  cas("ses réglages par touche (31, 32)", [[[7, 600], [27, -1200], [28, -1200], [29, 1000], [31, 50], [32, -50]]],
    [600, 600, 600, 600, 600, 600, 0], { ...ENVELOPPE, note: 48 }),
  cas("ELLE REDESCEND quand la touche est rendue (30)", [[[7, 600], [30, 0], VOLUME_LONG]], [600, 600, 600, 600, 600, 600, 502], { ...ENVELOPPE, fin: 1 }),
  cas("depuis son palier aussi", [[[7, 600], [28, -2400], [29, 400], [30, 0], VOLUME_LONG]], [600, 600, 568, 453, 360, 360, 262], { fin: 1, marge: 3.5 }), // une chute de 3,5 cents par bloc
  cas("LES TROIS S'ADDITIONNENT, avec l'accord de la zone", [[[5, 100], [6, 80], [24, -1200], [7, 300], [28, 0], [29, 500], [52, 20]]],
    [320, 326, 382, 376, 230, 112, 94], ENVELOPPE),

  cas("LE 7 EST BORNÉ À 12 000", [[[7, 13000]]], partout(12000), { note: 21 }),
  cas("le 7 est borné à −12 000", [[[7, -13000]]], [null, ...partout(-12000).slice(1)], { note: 117, marge: 1 }),
  cas("LA BORNE VAUT POUR LA SOMME de l'instrument et du preset", [[[7, 8000]]], partout(12000), { note: 21, preset: [[[7, 8000]]] }),
  cas("LE 5 EST BORNÉ À 12 000", [[[5, 13000], [22, -4800]]], [null, 35, 355, 1530, 4271, null, -4477], { note: 21, marge: 1 }),
  cas("LE 6 EST BORNÉ À −12 000", [[[6, -13000], [24, -4800]]], [0, -36, -356, -1531, -4272, -9762, null], { note: 117, marge: 1 }),
  cas("LA FRÉQUENCE EST BORNÉE À 4 500 (22)", [[[5, 100], [22, 5500]]], [0, 63, -39, -55, 62, -59, -84]),
  cas("et à −16 000", [[[5, 12000], [22, -20000]]], [0, 0, 0, 2, 6, 22, 44]),
  cas("la fréquence est bornée à 4 500 (24)", [[[6, 100], [24, 5500]]], [0, 63, -39, -55, 62, -59, -84]),
  cas("LE RETARD EST BORNÉ À −12 000 (21)", [[[5, 100], [21, -32768]]], LFO),
  cas("le retard est borné à −12 000 (23)", [[[6, 100], [23, -32768]]], LFO),
];

/** Un générateur aux deux niveaux : sa valeur `a`, puis `b`, ce que chacune fait entendre, et ce que le défaut rend. */
interface Niveau { g: number; fixe: ZoneEssai; defaut: number; a: number; b: number; auPreset: [number, number]; sonA: Cents; sonB: Cents; sonDefaut: Cents; ajout: number; sonSomme: Cents }
const NIVEAUX: readonly Niveau[] = [
  ...[5, 6].map((g) => ({ g, fixe: [], defaut: 0, a: 100, b: 40, auPreset: [100, 40] as [number, number], sonA: LFO, sonB: LFO_A_40, sonDefaut: RIEN, ajout: 40, sonSomme: LFO_A_140 })),
  { g: 7, fixe: [], defaut: 0, a: 600, b: 250, auPreset: [600, 250], sonA: partout(600), sonB: partout(250), sonDefaut: RIEN, ajout: 250, sonSomme: partout(850) },
  ...[21, 23].map((g) => ({ g, fixe: [[g === 21 ? 5 : 6, 100]] as ZoneEssai, defaut: -12000, a: 0, b: -1200, auPreset: [12000, 10800] as [number, number], sonA: RETARD_D_UNE_SECONDE, sonB: RETARD_D_UNE_DEMIE, sonDefaut: LFO, ajout: 1000, sonSomme: RIEN })),
  ...[22, 24].map((g) => ({ g, fixe: [[g === 22 ? 5 : 6, 100]] as ZoneEssai, defaut: 0, a: -2400, b: -900, auPreset: [-2400, -900] as [number, number], sonA: A_2_HERTZ, sonB: A_5_HERTZ, sonDefaut: LFO, ajout: -900, sonSomme: A_1_HERTZ })),
];
const DE_NIVEAU: readonly Cas[] = NIVEAUX.flatMap(({ g, fixe, defaut, a, b, auPreset: [pa, pb], sonA, sonB, sonDefaut, ajout, sonSomme }) => [
  cas(`${g} : LA GLOBALE VAUT`, [[...fixe, [g, a]], []], sonA),
  cas(`${g} : LA LOCALE REMPLACE`, [[...fixe, [g, a]], [[g, b]]], sonB),
  cas(`${g} : la locale remplace, même par le défaut`, [[...fixe, [g, a]], [[g, defaut]]], sonDefaut),
  cas(`${g} : AU PRESET, IL S'AJOUTE`, [fixe], sonA, { preset: [[[g, pa]]] }),
  cas(`${g} : au preset, la globale vaut`, [fixe], sonA, { preset: [[[g, pa]], []] }),
  cas(`${g} : au preset, la locale remplace`, [fixe], sonB, { preset: [[[g, pa]], [[g, pb]]] }),
  cas(`${g} : au preset, un zéro local remplace`, [fixe], sonDefaut, { preset: [[[g, pa]], [[g, 0]]] }),
  cas(`${g} : L'INSTRUMENT ET LE PRESET S'ADDITIONNENT`, [[...fixe, [g, a]]], sonSomme, { preset: [[[g, ajout]]] }),
  cas(`${g} : une somme au défaut rend le défaut`, [[...fixe, [g, a]]], sonDefaut, { preset: [[[g, defaut - a]]] }),
]);

const SR = frequenceDeTravail(), BLOC = 64;
/** Huit unités par point, la plus grande pente que la rampe tienne : la position s'y lit au dix-millième de point. */
const N = 8000, PENTE = 8, BOUCLE: [number, number] = [100, N - 100], TOUR = N - 200;
const CONSTANTE = new Int16Array(N).fill(16000);
const RAMPE = Int16Array.from({ length: N }, (_, i) => (i - N / 2) * PENTE);

const finir = (zones: ZoneEssai[], dernier: ZoneEssai): ZoneEssai[] => zones.map((z, k) => (k === zones.length - 1 ? [...z, ...dernier] : z));
type Zones = Pick<Cas, "instrument" | "preset">;
/** Les mêmes zones sur la constante et sur la rampe, un programme par cas. */
const fichiers = (liste: readonly Zones[], boucle: boolean) => [CONSTANTE, RAMPE].map((donnees) => analyserSF2(ecrireSF2(
  [{ nom: "Essai", donnees, taux: SR, noteOriginale: 69, boucle: BOUCLE }],
  liste.map((c, i) => ({ nom: `I${i}`, zones: finir(c.instrument, boucle ? [[54, 1], [53, 0]] : [[53, 0]]) })),
  liste.map((c, i) => ({ nom: `P${i}`, programme: i, banque: 0, zones: finir(c.preset, [[41, i]]) })),
)));

/** La position lue à chaque échantillon du rendu, en points, là où la voix sonne. */
function positions([constante, rampe]: ReturnType<typeof fichiers>, programme: number, note: NoteEvenement): Float64Array {
  const [g, r] = [constante, rampe].map((sf) => rendreAvecSF2(sf, [note], 100, programme).getChannelData(0));
  return Float64Array.from(g, (x, i) => (x === 0 ? NaN : (16000 * r[i]) / x / PENTE + N / 2));
}

/** La hauteur entendue dans le bloc `b`, en cents au-dessus de la touche : l'avance de la position, la boucle déroulée. */
function centsDuBloc(p: Float64Array, b: number, touche: number): number {
  const de = b * BLOC + 4, a = (b + 1) * BLOC - 1;
  const avance = (((p[a] - p[de]) % TOUR) + TOUR) % TOUR;
  return 1200 * Math.log2(avance / (a - de)) - 100 * (touche - 69);
}

describe.each([["la modulation de la hauteur, comme FluidSynth", REGLE], ["ses générateurs aux deux niveaux", DE_NIVEAU]])("%s", (_titre, liste) => {
  const sf = fichiers(liste, true);
  it.each(liste.map((c, i) => [c.nom, c, i] as const))("%s", (_nom, c, programme) => {
    const p = positions(sf, programme, { note: c.note, velocite: 127, debut: 0, fin: c.fin });
    c.attendu.forEach((joue, k) => {
      if (joue === null) return;
      const cents = centsDuBloc(p, BLOCS[k], c.note);
      expect(Math.abs(cents - joue - 0.5), `bloc ${BLOCS[k]} : ${cents.toFixed(2)} cents, FluidSynth ${joue}`).toBeLessThan(0.5 + c.marge);
    });
  });
});

describe("la hauteur modulée et le reste de la voix", () => {
  const AUTRES: Zones[] = [
    { instrument: [[]], preset: [[]] },
    { instrument: [[[21, 0], [22, -2400], [23, 0], [24, 900], [26, 0], [28, 0], [29, 700]]], preset: [[]] },
    { instrument: [[[7, 600]]], preset: [[]] },
    { instrument: [[[7, -1200]]], preset: [[]] },
    { instrument: [[[7, 1200], [28, -3600], [29, 1000]]], preset: [[]] },
    { instrument: [[[5, 100]]], preset: [[]] },
  ];
  const enBoucle = fichiers(AUTRES, true), sansBoucle = fichiers(AUTRES, false);
  const NOTE: NoteEvenement = { note: 69, velocite: 127, debut: 0, fin: 1 };

  it("UNE ZONE QUI N'ÉCRIT NI 5, NI 6, NI 7 REND LE MÊME SON, au bit près, quoi que disent ses LFO", () => {
    for (const sf of [...enBoucle, ...sansBoucle]) {
      const [temoin, reglee] = [0, 1].map((k) => rendreAvecSF2(sf, [NOTE], 100, k).getChannelData(0));
      expect(Buffer.from(reglee.buffer).equals(Buffer.from(temoin.buffer))).toBe(true);
    }
  });

  it("LA MOLETTE DE LA NOTE S'Y AJOUTE : 600 cents, puis 800 quand elle monte de deux demi-tons", () => {
    const p = positions(enBoucle, 2, { ...NOTE, molette: [{ instant: 0.5, ecart: 2 }] });
    expect(centsDuBloc(p, 100, 69)).toBeCloseTo(600, 1);
    expect(centsDuBloc(p, 500, 69)).toBeCloseTo(800, 1);
  });

  it("LA PHASE SE COMPTE DEPUIS L'ATTAQUE : une note plus tard dans le tampon joue la même chose", () => {
    const debut = 10 * BLOC, p = positions(enBoucle, 5, { ...NOTE, debut: debut / SR, fin: 1 + debut / SR });
    LFO.slice(0, 6).forEach((joue, k) => {
      const cents = centsDuBloc(p, BLOCS[k] + 10, 69);
      expect(Math.abs(cents - joue! - 0.5), `bloc ${BLOCS[k]} : ${cents.toFixed(2)} cents, FluidSynth ${joue}`).toBeLessThan(0.6);
    });
  });

  // L'octave au-dessous dure deux fois l'échantillon ; la glissade part une octave au-dessus, et en dure moins d'une.
  it.each([["une octave au-dessous", 3, 2 * N - 8, 2 * N], ["une glissade d'une octave", 4, 0.6 * N, 0.8 * N]])(
    "SANS BOUCLE, LA VOIX LIT SON ÉCHANTILLON JUSQU'AU BOUT : %s", (_nom, k, auMoins, auPlus) => {
      const p = positions(sansBoucle, k, NOTE);
      const derniere = p.findLastIndex((x) => Number.isFinite(x));
      expect(p[derniere]).toBeGreaterThan(N - 4);
      expect(derniere).toBeGreaterThan(auMoins);
      expect(derniere).toBeLessThan(auPlus);
    });
});

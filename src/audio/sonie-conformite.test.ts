// audio/sonie-conformite.test.ts — Les deux mesures de sonie intégrée du dépôt rendent le même
// nombre, et ce nombre est celui de la norme.
//
// POURQUOI CE TEST EXISTE. Attic mesurait la sonie intégrée deux fois : `mesurerNiveau` de
// `vumetre.ts`, qu'emploient le VU-mètre, le normaliseur et le recalage du niveau, et
// `sonieEtPlage` de `sonie-bs1770.ts`. Relevé le 2026-11-30 sur cinq rendus de « Composer à la
// SoundHelix » en 44,1 kHz, la première lisait de 0,3 à 1,6 LU plus bas que la seconde, l'écart
// dépendant du spectre : rock −18,16 contre −16,67, jazz −22,14 contre −20,51. La seconde
// s'accordait avec un portage indépendant de pyloudnorm. La cause était le filtre de la première,
// dont l'« étage en plateau » faisait une bosse vers un kilohertz au lieu de monter de quatre
// décibels dans l'aigu.
//
// LES RÉFÉRENCES NE SORTENT D'AUCUNE DES DEUX MESURES. La première est le jeu de conformité de
// l'EBU Tech 3341, cas 1 à 5, dont la norme donne le résultat attendu à ±0,1 LU. La seconde est la
// réponse en fréquence des deux biquads publiés dans l'annexe 1 de l'UIT-R BS.1770-4 pour 48 kHz,
// évaluée ici sur le cercle unité : la sonie d'un sinus stéréo d'amplitude A, de fréquence f, vaut
// −0,691 + 10 log10(A² |H(f)|²). Les cas EBU sont tous à un kilohertz, où l'ancien filtre ne
// s'écartait que de 0,35 dB ; ce sont les sinus de 3 à 15 kHz qui disent l'écart de spectre.
//
// À 44,1 KHZ, la norme ne publie pas de coefficients. Ceux que `ponderationK` y calcule depuis le
// prototype analogique redonnent la réponse de 48 kHz à moins de 0,006 dB de 50 Hz à 20 kHz, relevé
// le 2026-11-30 en régime établi : la même référence vaut donc aux deux fréquences, avec la
// tolérance de la norme.
import { describe, expect, it } from "vitest";
import { mesurerNiveau } from "./vumetre";
import { sonieEtPlage } from "./sonie-bs1770";

/** La tolérance de l'EBU Tech 3341 sur la sonie intégrée. */
const TOLERANCE = 0.1;

/** Les deux biquads de l'annexe 1 de BS.1770-4, à 48 kHz : le plateau, puis le passe-haut. */
const PLATEAU = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] };
const PASSE_HAUT = { b: [1.0, -2.0, 1.0], a: [-1.99004745483398, 0.99007225036621] };

/** Le carré du module d'un biquad en `w` radians par échantillon. */
function gain2(f: { b: number[]; a: number[] }, w: number): number {
  const re = (c: number[]) => c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w);
  const im = (c: number[]) => -(c[1] * Math.sin(w) + c[2] * Math.sin(2 * w));
  const den = [1, f.a[0], f.a[1]];
  return (re(f.b) ** 2 + im(f.b) ** 2) / (re(den) ** 2 + im(den) ** 2);
}

/** La sonie attendue d'un sinus stéréo d'amplitude `a`, à `hz`, d'après les coefficients publiés. */
function sonieAttendue(hz: number, a: number): number {
  const w = (2 * Math.PI * hz) / 48000;
  const h2 = gain2(PLATEAU, w) * gain2(PASSE_HAUT, w);
  return -0.691 + 10 * Math.log10(2 * ((a * a) / 2) * h2);
}

/** Un sinus stéréo par segments : chaque segment a son niveau en dBFS crête et sa durée. */
function sinusParSegments(fe: number, hz: number, segments: readonly [number, number][]): Float32Array[] {
  const n = segments.reduce((s, [, sec]) => s + Math.round(sec * fe), 0);
  const x = new Float32Array(n);
  let i = 0;
  for (const [dbfs, sec] of segments) {
    const a = 10 ** (dbfs / 20);
    const fin = i + Math.round(sec * fe);
    for (; i < fin; i++) x[i] = a * Math.sin((2 * Math.PI * hz * i) / fe);
  }
  return [x, x.slice()];
}

/** La sonie intégrée de ces canaux, par les deux mesures. */
function deuxMesures(canaux: Float32Array[], fe: number): { vumetre: number; bs1770: number } {
  const b = new AudioBuffer({ numberOfChannels: canaux.length, length: canaux[0].length, sampleRate: fe });
  canaux.forEach((c, k) => b.getChannelData(k).set(c));
  return { vumetre: mesurerNiveau(b).lufs, bs1770: sonieEtPlage(canaux, fe).integree };
}

// L'EBU Tech 3341, cas 1 à 5 : sinus stéréo à 1 kHz, niveaux en dBFS crête, durées en secondes.
// Le cas 6 est en cinq canaux, le cas 7 un programme réel qu'aucun fichier du dépôt ne porte.
const CAS_EBU: { nom: string; segments: [number, number][]; attendu: number }[] = [
  { nom: "cas 1, −23 dBFS", segments: [[-23, 20]], attendu: -23 },
  { nom: "cas 2, −33 dBFS", segments: [[-33, 20]], attendu: -33 },
  { nom: "cas 3, −36/−23/−36", segments: [[-36, 10], [-23, 60], [-36, 10]], attendu: -23 },
  { nom: "cas 4, −72/−36/−23/−36/−72", segments: [[-72, 10], [-36, 10], [-23, 60], [-36, 10], [-72, 10]], attendu: -23 },
  { nom: "cas 5, −26/−20/−26", segments: [[-26, 20], [-20, 20.1], [-26, 20]], attendu: -23 },
];

const FREQUENCES = [50, 100, 500, 1000, 2000, 3000, 5000, 8000, 12000, 15000];
const NIVEAU_SINUS = -20;

describe("la conformité EBU Tech 3341, à 48 kHz", () => {
  it.each(CAS_EBU)("$nom : les deux mesures rendent $attendu LUFS à 0,1 près", ({ segments, attendu }) => {
    const m = deuxMesures(sinusParSegments(48000, 1000, segments), 48000);
    expect(Math.abs(m.bs1770 - attendu)).toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(m.vumetre - attendu)).toBeLessThanOrEqual(TOLERANCE);
  });
});

describe.each([48000, 44100])("la pondération K de la norme, sinus stéréo à %i Hz", (fe) => {
  it.each(FREQUENCES)("à %i Hz, les deux mesures rendent la sonie que donnent les coefficients publiés", (hz) => {
    const attendu = sonieAttendue(hz, 10 ** (NIVEAU_SINUS / 20));
    const m = deuxMesures(sinusParSegments(fe, hz, [[NIVEAU_SINUS, 5]]), fe);
    expect(Math.abs(m.bs1770 - attendu)).toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(m.vumetre - attendu)).toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(m.vumetre - m.bs1770)).toBeLessThanOrEqual(TOLERANCE);
  });
});

it("le relevé porte sur les cas qu'il annonce : cinq de l'EBU et vingt sinus", () => {
  // Un test de conformité qui n'exercerait plus rien passerait au vert : le compte est tenu ici.
  expect(CAS_EBU.length).toBe(5);
  expect(FREQUENCES.length * 2).toBe(20);
});

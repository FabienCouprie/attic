// audio/synthe-prereglages.test.ts — Les préréglages du synthé soustractif, tenus sur ce qu'ils rendent.
//
// DÉCISION 6 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option A ») : les préréglages vivent dans le
// compositeur, dans la table `synthes` de `communs.json`, et le compositeur pose TOUS leurs réglages sur
// chaque voix jouée au synthé. C'est le lot 2 du plan : la table seule, que le lot 3 branchera.
//
// DÉCISION 8 : chaque pièce mesurée sur ce que le synthé rend. Le garde lance le nœud comme le moteur le
// lance, le préréglage pour réglages, sur une phrase écrite comme la voix qu'il jouera, aux vélocités des
// rôles de `communs.json` : la mélodie en croches, la basse en croches piquées, la nappe en accords d'une
// mesure, l'arpège en doubles croches, le supersaw en accords plaqués sur chaque temps.
//
// CE QUE CHAQUE PRÉRÉGLAGE PROMET, relevé le 2026-12-02, puis borné avec de la marge :
//   · le lead est mono, clair (centroïde 1 634 Hz) et tenu (0,7 dB de l'attaque au maintien) ;
//   · la basse est mono, grave (centroïde 136 Hz) et s'éteint net (rien 0,1 s après la note) ;
//   · la nappe monte lentement (−24,9 dB dans le premier dixième de seconde), traîne (−16,6 dB entre
//     0,2 et 0,4 s après la note) et s'étale (corrélation des deux côtés 0,764) ;
//   · l'arpège est pincé (13,6 dB de l'attaque au maintien) et mono ;
//   · le supersaw s'étale le plus (corrélation 0,670) et tient (−3,0 dB de l'attaque au maintien).
//
// LA SONIE COMMUNE : chaque phrase sonne à −27 LUFS, à 1 LU près, par le « Volume » du préréglage. Le
// dosage entre les voix reste au compositeur, qui part ainsi d'un même niveau. La crête d'un accord de
// six notes à pleine vélocité reste sous 0,95 : le plafond du nœud, à 0,99, n'y agit jamais.

import { describe, expect, it } from "vitest";
import { COMMUNS, PREREGLAGES_SYNTHE, type PrereglageSynthe, type Role } from "./compositeur-styles";
import { fiches } from "../plugins/synthe-soustractif";
import { NOMS_DE_LA_SALLE } from "../plugins/reglages-de-la-salle";
import { lancerFiche, type FicheLancable } from "./lancer-fiche";
import { notesVersFichierMidi } from "./midi-ecriture";
import { sonieEtPlage } from "./sonie-bs1770";
import { fft } from "./fft";
import type { ParametreDef } from "../core/types";

const ficheBrute = fiches.find((f) => f.id === "synthe-soustractif")!;
const fiche = ficheBrute as unknown as FicheLancable;
// LA SALLE N'EST PAS DU TIMBRE : ses trois réglages viennent du style (lot 5 du plan du mélangeur MIDI, du
// 2026-12-03), et un préréglage ne les écrit pas.
const PARAMETRES = (ficheBrute.parametres as readonly ParametreDef[]).filter((p) => !(NOMS_DE_LA_SALLE as readonly string[]).includes(p.nom));
const TEMPO = 130, TEMPS = 60 / TEMPO, MESURE = 4 * TEMPS;
type Note = { note: number; velocite: number; debut: number; fin: number };

/** Le rôle dont chaque préréglage prend la vélocité : le supersaw plaque les accords. */
const ROLE: Readonly<Record<PrereglageSynthe, Role>> = { lead: "melodie", basse: "basse", nappe: "nappe", arpege: "arpege", supersaw: "accomp" };
const velociteDu = (id: PrereglageSynthe) => Number(COMMUNS.roles[ROLE[id]].reglages["Vélocité"]);

/** Deux mesures de la voix que le préréglage jouera. */
function phrase(id: PrereglageSynthe): Note[] {
  const out: Note[] = [], v = velociteDu(id);
  const n = (note: number, debut: number, duree: number) => out.push({ note, velocite: v, debut, fin: debut + duree });
  for (let m = 0; m < 2; m++) {
    const t0 = m * MESURE;
    if (id === "lead") [76, 79, 81, 79, 76, 74, 72, 74].forEach((h, k) => n(h, t0 + (k * TEMPS) / 2, 0.45 * TEMPS));
    if (id === "basse") [45, 45, 57, 45, 41, 41, 53, 43].forEach((h, k) => n(h, t0 + (k * TEMPS) / 2, 0.2));
    if (id === "nappe") (m === 0 ? [57, 60, 64] : [53, 57, 60]).forEach((h) => n(h, t0, MESURE));
    if (id === "arpege") for (let k = 0; k < 16; k++) n([72, 76, 79, 84][k % 4], t0 + (k * TEMPS) / 4, 0.1);
    if (id === "supersaw") for (let k = 0; k < 4; k++) [60, 64, 67].forEach((h) => n(h, t0 + k * TEMPS, 0.4));
  }
  return out;
}
/** La note tenue deux secondes sur laquelle se lisent l'attaque, le maintien et la traîne, dans le registre de la voix. */
const NOTE_LONGUE: Readonly<Record<PrereglageSynthe, number>> = { lead: 76, basse: 45, nappe: 60, arpege: 76, supersaw: 64 };
const DUREE = 2;

async function rendre(id: PrereglageSynthe, notes: Note[]): Promise<AudioBuffer> {
  const r = await lancerFiche(fiche, { ...COMMUNS.synthes[id] }, { entrees: [notesVersFichierMidi(notes, TEMPO)] });
  expect(r.levee, `${id} : le nœud a levé`).toBeNull();
  expect(r.erreurRendue, `${id} : ${r.message}`).toBeFalsy();
  return r.valeurs[0] as AudioBuffer;
}
const rendrePhrase = (id: PrereglageSynthe) => rendre(id, phrase(id));
const rendreNoteLongue = (id: PrereglageSynthe) => rendre(id, [{ note: NOTE_LONGUE[id], velocite: velociteDu(id), debut: 0, fin: DUREE }]);

const crete = (b: AudioBuffer) => Math.max(...[0, 1].map((c) => b.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
const sonie = (b: AudioBuffer) => sonieEtPlage([b.getChannelData(0), b.getChannelData(1)], b.sampleRate).integree;
function correlation(b: AudioBuffer): number {
  const g = b.getChannelData(0), d = b.getChannelData(1);
  let gd = 0, gg = 0, dd = 0;
  for (let i = 0; i < g.length; i++) { gd += g[i] * d[i]; gg += g[i] * g[i]; dd += d[i] * d[i]; }
  return gd / Math.sqrt(gg * dd);
}
/** Le centroïde du spectre moyen, par fenêtres de Hann de 4 096 échantillons recouvertes de moitié. */
function centroide(b: AudioBuffer): number {
  const N = 4096, g = b.getChannelData(0), d = b.getChannelData(1), p = new Float64Array(N / 2);
  for (let o = 0; o + N <= g.length; o += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = ((g[o + i] + d[o + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im, false);
    for (let k = 0; k < N / 2; k++) p[k] += re[k] * re[k] + im[k] * im[k];
  }
  let s = 0, sf = 0;
  for (let k = 0; k < N / 2; k++) { s += p[k]; sf += p[k] * ((k * b.sampleRate) / N); }
  return sf / s;
}
/**
 * Le niveau moyen entre deux instants, en décibels, les deux côtés ensemble ; le silence au-delà du rendu.
 * UNE MOYENNE SUR UN INTERVALLE ET NON UNE FENÊTRE DE 10 ms : deux oscillateurs désaccordés battent, et
 * l'unisson se réaligne par moments ; une fenêtre courte y lisait des écarts de 10 dB sur une note tenue.
 */
function niveau(b: AudioBuffer, de: number, a: number): number {
  const g = b.getChannelData(0), d = b.getChannelData(1), i0 = Math.round(de * b.sampleRate), i1 = Math.round(a * b.sampleRate);
  let s = 0;
  for (let i = i0; i < Math.min(i1, g.length); i++) s += g[i] * g[i] + d[i] * d[i];
  return 10 * Math.log10(Math.max(s / (2 * (i1 - i0)), 1e-30));
}
/** Les écarts de la note longue au niveau tenu, entre 1 et 1,9 s. */
function forme(b: AudioBuffer) {
  const tenu = niveau(b, 1, 1.9);
  return {
    debut: niveau(b, 0, 0.1) - tenu,
    attaque: niveau(b, 0, 0.05) - niveau(b, 0.3, 1.9),
    traine: niveau(b, DUREE + 0.2, DUREE + 0.4) - tenu,
    queue: niveau(b, DUREE + 0.1, DUREE + 0.2) - tenu,
  };
}

describe("les préréglages du synthé soustractif", () => {
  it("CE SONT LES CINQ DE LA DÉCISION 6, dans son ordre", () => {
    expect(Object.keys(COMMUNS.synthes)).toEqual([...PREREGLAGES_SYNTHE]);
  });

  it("CHACUN ÉCRIT TOUS LES RÉGLAGES DU NŒUD HORS DE LA SALLE, ET AUCUN AUTRE, chacun dans sa plage, sur son pas ou parmi ses choix", () => {
    const noms = PARAMETRES.map((p) => p.nom).sort();
    for (const id of PREREGLAGES_SYNTHE) {
      const pre = COMMUNS.synthes[id];
      expect(Object.keys(pre).sort(), id).toEqual(noms);
      for (const p of PARAMETRES) {
        const v = pre[p.nom], ou = `${id} · ${p.nom} = ${v}`;
        if (p.type === "choix") {
          expect(p.optionIds, ou).toContain(v);
          continue;
        }
        expect(typeof v, ou).toBe("number");
        const x = Number(v), [bas, haut] = p.plage!, pas = p.pas ?? 1;
        expect(x >= bas && x <= haut, `${ou} hors de [${bas}, ${haut}]`).toBe(true);
        expect(Math.abs(Math.round(x / pas) * pas - x), `${ou} hors du pas ${pas}`).toBeLessThan(1e-9);
      }
    }
  });

  it("CHAQUE PHRASE SONNE À −27 LUFS, À 1 LU PRÈS", async () => {
    for (const id of PREREGLAGES_SYNTHE) expect(Math.abs(sonie(await rendrePhrase(id)) + 27), id).toBeLessThanOrEqual(1);
  });

  it("UN ACCORD DE SIX NOTES À PLEINE VÉLOCITÉ RESTE SOUS 0,95 DE CRÊTE : le plafond du nœud n'agit pas", async () => {
    const accord = [48, 55, 60, 64, 67, 72].map((note) => ({ note, velocite: 127, debut: 0, fin: 1.5 }));
    for (const id of PREREGLAGES_SYNTHE) expect(crete(await rendre(id, accord)), id).toBeLessThan(0.95);
  });

  it("LE LEAD EST MONO, CLAIR ET TENU", async () => {
    const p = await rendrePhrase("lead");
    expect(correlation(p)).toBeGreaterThan(0.999);
    expect(centroide(p)).toBeGreaterThan(1000);
    expect(Math.abs(forme(await rendreNoteLongue("lead")).attaque)).toBeLessThan(3);
  });

  it("LA BASSE EST MONO, GRAVE, ET S'ÉTEINT NET", async () => {
    const p = await rendrePhrase("basse");
    expect(correlation(p)).toBeGreaterThan(0.999);
    expect(centroide(p)).toBeLessThan(250);
    expect(forme(await rendreNoteLongue("basse")).queue).toBeLessThan(-40);
  });

  it("LA NAPPE MONTE LENTEMENT, TRAÎNE ET S'ÉTALE", async () => {
    expect(correlation(await rendrePhrase("nappe"))).toBeLessThan(0.85);
    const f = forme(await rendreNoteLongue("nappe"));
    expect(f.debut).toBeLessThan(-15);
    expect(f.traine).toBeGreaterThan(-30);
  });

  it("L'ARPÈGE EST PINCÉ ET MONO", async () => {
    expect(correlation(await rendrePhrase("arpege"))).toBeGreaterThan(0.999);
    expect(forme(await rendreNoteLongue("arpege")).attaque).toBeGreaterThan(8);
  });

  it("LE SUPERSAW S'ÉTALE ET TIENT", async () => {
    expect(correlation(await rendrePhrase("supersaw"))).toBeLessThan(0.75);
    expect(forme(await rendreNoteLongue("supersaw")).attaque).toBeLessThan(3);
  });
});

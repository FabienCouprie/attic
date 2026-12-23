// audio/batterie-prereglages.test.ts — Les préréglages « 808 » et « 909 » de la batterie synthétisée, tenus
// sur ce qu'ils rendent.
//
// DÉCISION 6 DU PLAN DE LA BATTERIE (Fabien, 2026-12-03, « Option A ») : deux préréglages dans une table de
// `communs.json`, qui écrivent les vingt-sept réglages ; le compositeur les pose ; leur « Volume » est dosé
// au niveau du kit du SoundFont qu'ils remplacent. DÉCISION 8 : chaque pièce mesurée, le 808 et le 909
// distincts à la mesure, leur niveau dosé face au kit du SoundFont sur FluidR3. C'est le lot 2 : la table
// seule, que le lot 3 branchera.
//
// LE NIVEAU, RELEVÉ LE 2026-12-03 sur la moitié centrale de la batterie et des percussions que chaque style
// joue (graine 7, longueur courte), FluidR3 au volume 80 du point d'écoute, le kit du style. Le 909 sous la
// techno, la house et la trance, à la place de leurs kits TR-808 et Électronique : −0,95, −0,22 et −0,06 dB
// du synthé au SoundFont, −0,41 en moyenne. Le 808 sous l'électro-pop, à la place du kit Électronique :
// 0,00 dB. Le 909 a demandé son Volume et ses niveaux presque au plus haut : à 80 partout, il sonnait 4,1 dB
// sous les kits. LEUR VOLUME EST DESCENDU LE 2026-12-23, de 96 à 62 et de 100 à 67, avec le gain général du
// SoundFont (`GAIN_GENERAL_SF2`) : ils sortaient de 3,8 et 3,5 dB au-dessus de lui.

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { fiches as fichesBatterie } from "../plugins/batterie-synthetisee";
import { NOMS_DE_LA_SALLE } from "../plugins/reglages-de-la-salle";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange } from "./compositeur-jeu";
import { COMMUNS, PREREGLAGES_BATTERIE, type PrereglageBatterie } from "./compositeur-styles";
import { fft } from "./fft";
import { lancerFiche, type FicheLancable } from "./lancer-fiche";
import { lireMidi } from "./midi";
import { notesVersFichierMidi } from "./midi-ecriture";
import { rendreAvecSF2 } from "./midi-soundfont";
import { sonieEtPlage } from "./sonie-bs1770";
import { analyserSF2 } from "./soundfont";

const FLUIDR3 = fileURLToPath(new URL("../../public/sf2/FluidR3_GM.sf2", import.meta.url));
const ficheBrute = fichesBatterie.find((f) => f.id === "batterie-synthetisee")!;
const fiche = ficheBrute as unknown as FicheLancable;
// LA SALLE N'EST PAS DU KIT : ses trois réglages viennent du style (lot 5 du plan du mélangeur MIDI, du
// 2026-12-03), et un préréglage ne les écrit pas.
const PARAMETRES = (ficheBrute.parametres as readonly ParametreDef[]).filter((p) => !(NOMS_DE_LA_SALLE as readonly string[]).includes(p.nom));
const SR = 44100;

/** Un coup seul, joué par le nœud sur un préréglage. */
async function coup(id: PrereglageBatterie, note: number): Promise<Float32Array> {
  const r = await lancerFiche(fiche, { ...COMMUNS.batteries[id] }, { entrees: [notesVersFichierMidi([{ note, velocite: 127, debut: 0, fin: 0.1 }], 120, 9)] });
  expect(r.erreurRendue, `${id} ${note} : ${r.message}`).toBe(false);
  const b = r.valeurs[0] as AudioBuffer;
  // La moyenne des deux côtés : les places du kit ne comptent pas ici.
  return Float32Array.from(b.getChannelData(0), (x, i) => (x + b.getChannelData(1)[i]) / 2);
}
function hauteur(x: Float32Array, de: number, a: number): number {
  const p: number[] = [];
  for (let i = Math.round(de * SR); i < Math.min(x.length - 1, Math.round(a * SR)); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
  return ((p.length - 1) * SR) / (p[p.length - 1] - p[0]);
}
/** Le temps de 60 dB, par la pente entre 6 et 36 dB sous le plus fort, en fenêtres de 20 ms. */
function t60(x: Float32Array): number {
  const n = Math.round(0.02 * SR), l: { t: number; db: number }[] = [];
  for (let i = 0; i + n <= x.length; i += n) {
    let s = 0;
    for (let k = i; k < i + n; k++) s += x[k] * x[k];
    l.push({ t: (i + n / 2) / SR, db: 10 * Math.log10(s / n + 1e-30) });
  }
  const haut = Math.max(...l.map((p) => p.db)), i0 = l.findIndex((p) => p.db === haut);
  const pts = l.slice(i0).filter((p) => p.db <= haut - 6 && p.db >= haut - 36);
  const mt = pts.reduce((s, p) => s + p.t, 0) / pts.length, md = pts.reduce((s, p) => s + p.db, 0) / pts.length;
  return -60 / (pts.reduce((s, p) => s + (p.t - mt) * (p.db - md), 0) / pts.reduce((s, p) => s + (p.t - mt) ** 2, 0));
}
/** Le spectre d'un début de son, fenêtré en Hann : la part au-dessus d'une fréquence, et le centroïde. */
function spectre(x: Float32Array, longueur: number) {
  const N = 8192, n = Math.min(N, longueur, x.length), re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < n; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  fft(re, im, false);
  const e = Array.from({ length: N / 2 }, (_, k) => ({ f: (k * SR) / N, e: re[k] ** 2 + im[k] ** 2 }));
  const tout = e.reduce((s, p) => s + p.e, 0);
  return {
    au: (f: number) => e.filter((p) => p.f >= f).reduce((s, p) => s + p.e, 0) / tout,
    centroide: e.reduce((s, p) => s + p.f * p.e, 0) / tout,
  };
}

describe("les préréglages de la batterie synthétisée", () => {
  it("DEUX PRÉRÉGLAGES, « 808 » ET « 909 », dans l'ordre de la décision 6", () => {
    expect(Object.keys(COMMUNS.batteries)).toEqual([...PREREGLAGES_BATTERIE]);
    expect([...PREREGLAGES_BATTERIE]).toEqual(["808", "909"]);
  });

  it("CHACUN ÉCRIT LES VINGT-SEPT RÉGLAGES DU KIT, et aucun autre, chacun dans sa plage et sur son pas", () => {
    for (const id of PREREGLAGES_BATTERIE) {
      const p = COMMUNS.batteries[id];
      expect(Object.keys(p).sort(), id).toEqual(PARAMETRES.map((d) => d.nom).sort());
      for (const d of PARAMETRES) {
        const v = p[d.nom];
        expect(typeof v, `${id} « ${d.nom} »`).toBe("number");
        expect(v, `${id} « ${d.nom} »`).toBeGreaterThanOrEqual(d.plage![0]);
        expect(v, `${id} « ${d.nom} »`).toBeLessThanOrEqual(d.plage![1]);
        const pas = (v - d.plage![0]) / d.pas!;
        expect(Math.abs(pas - Math.round(pas)), `${id} « ${d.nom} » sur son pas`).toBeLessThan(1e-6);
      }
    }
  });

  it("LE 808 ET LE 909 SE DISTINGUENT À LA MESURE : grosse caisse plus grave et plus longue au 808, plus frappée au 909 ; caisse claire plus bruitée et charleys plus brillants au 909", async () => {
    const [k808, k909] = await Promise.all([coup("808", 36), coup("909", 36)]);
    expect(hauteur(k808, 0.25, 0.5)).toBeLessThan(hauteur(k909, 0.25, 0.5) * 0.95);
    expect(t60(k808)).toBeGreaterThan(1.3 * t60(k909));
    // LA PART AIGUË DES CINQ PREMIÈRES MILLISECONDES dépend aussi du sinus qui l'accompagne : à clic égal,
    // le 909 en garde 2,25 fois plus que le 808 ; à son clic, 26 fois plus (relevé le 2026-12-03).
    const clic = (x: Float32Array) => spectre(x, Math.round(0.005 * SR)).au(2000);
    expect(clic(k909)).toBeGreaterThan(5 * clic(k808));
    const [s808, s909] = await Promise.all([coup("808", 38), coup("909", 38)]);
    expect(spectre(s909, 8192).au(1000)).toBeGreaterThan(spectre(s808, 8192).au(1000));
    const [h808, h909] = await Promise.all([coup("808", 42), coup("909", 42)]);
    expect(spectre(h909, 4096).centroide).toBeGreaterThan(spectre(h808, 4096).centroide);
  });

  it("SUR UN KIT ENTIER FRAPPÉ ENSEMBLE À PLEINE VÉLOCITÉ, la crête est ramenée à 0,99 au plus", async () => {
    for (const id of PREREGLAGES_BATTERIE) {
      const tout = Array.from({ length: 47 }, (_, k) => ({ note: 35 + k, velocite: 127, debut: 0, fin: 0.2 }));
      const r = await lancerFiche(fiche, { ...COMMUNS.batteries[id] }, { entrees: [notesVersFichierMidi(tout, 120, 9)] });
      const b = r.valeurs[0] as AudioBuffer;
      const crete = Math.max(...[0, 1].map((c) => b.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
      expect(crete, id).toBeLessThanOrEqual(Math.fround(0.99));
    }
  });
});

/** Les styles qui jouent chaque préréglage au lot 3 (décision 7), et le kit du SoundFont qu'il y remplace. */
const REMPLACE: Readonly<Record<PrereglageBatterie, readonly string[]>> = { "808": ["electropop"], "909": ["techno", "house", "trance"] };

describe.skipIf(!existsSync(FLUIDR3))("le niveau des préréglages face aux kits du SoundFont", () => {
  it("CHAQUE PRÉRÉGLAGE SONNE, EN MOYENNE SUR LES STYLES QUI LE JOUENT, À 1 dB DU KIT QU'IL Y REMPLACE", async () => {
    const sf2 = analyserSF2(readFileSync(FLUIDR3).buffer as ArrayBuffer);
    const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
    const cat: Catalogue = { parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };
    const sonie = (b: AudioBuffer) => sonieEtPlage([b.getChannelData(0), b.getChannelData(1)], b.sampleRate).integree;
    for (const id of PREREGLAGES_BATTERIE) {
      const ecarts: number[] = [];
      for (const style of REMPLACE[id]) {
        const c = composer(retoucher(reglagesDuStyle(style, 7), { longueur: "courte" }));
        const g = batirGraphe(c.lecture, cat, c.titre.fr, [], { graineDe: c.graineDe });
        const jeu = await jouerJusquAuMelange(g, fiches);
        const kit = Number(g.noeuds.find((n) => n.cle === "batterie")?.parametres["Kit"] ?? 0);
        const coups = [];
        for (const role of ["batterie", "percussions"]) {
          const f = jeu.valeurs.get(`${role}.place`)?.[0];
          if (f instanceof File) coups.push(...(await lireMidi(f)).notes.filter((n) => n.canal === 9));
        }
        const fin = Math.max(...coups.map((n) => n.fin));
        const milieu = coups.filter((n) => n.debut >= fin / 4 && n.debut < (3 * fin) / 4)
          .map((n) => ({ note: n.note, velocite: n.velocite, debut: n.debut - fin / 4, fin: n.fin - fin / 4 }));
        const tempo = Number(g.noeuds.find((n) => n.cle === "harmonie")!.parametres["Tempo"]);
        const synthe = await lancerFiche(fiche, { ...COMMUNS.batteries[id] }, { entrees: [notesVersFichierMidi(milieu, tempo, 9)] });
        ecarts.push(sonie(synthe.valeurs[0] as AudioBuffer) - sonie(rendreAvecSF2(sf2, milieu, 80, kit, 128)));
      }
      const moyenne = ecarts.reduce((s, x) => s + x, 0) / ecarts.length;
      expect(Math.abs(moyenne), `${id} : ${moyenne.toFixed(2)} dB du synthé au SoundFont (${ecarts.map((x) => x.toFixed(2)).join(", ")})`).toBeLessThanOrEqual(1);
    }
  }, 600_000);
});

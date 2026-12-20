// plugins/graine-des-percussions.test.ts — Un composant qui joue une caisse claire rejoue-t-il la même ?
//
// LE COMPILATEUR EXIGE UNE GRAINE, IL NE SAIT PAS LAQUELLE. Le rendu de batterie refuse désormais un
// appel sans graine, mais un composant qui porte un réglage « Graine » pourrait y passer la graine fixe
// et rester muet sur la sienne. C'est ce que ce fichier tient (décision G2-A de Fabien, 2026-12-20) :
// trois composants avaient une « Graine » que leurs percussions ne recevaient pas.
//
// LES CAS SONT CHOISIS POUR QUE LA GRAINE NE DÉCIDE QUE DU BRUIT : proportion nulle, déplacement sans
// trou, cercle dont une séquence reçue dicte les instants. Deux graines donnent alors les mêmes frappes, et
// un son différent ne peut venir que de la caisse claire.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";

import { CANAL_PERCUSSION } from "../audio/batterie-midi";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import type { Sequence } from "../audio/sequence";
import type { ValeurAudio } from "../audio/types-domaine";
import { ctxDEssai } from "../core/contexte-essai";
import { toutesLesFiches } from "./catalogue-pret";

const CAISSE_CLAIRE = 38;
const notes = [0, 0.5].map((debut) => ({
  note: CAISSE_CLAIRE, velocite: 100, debut, fin: debut + 0.2, canal: CANAL_PERCUSSION,
}));
const sequence: Sequence = { notes, duree: 1 };
const midi = () => notesVersFichierMidi(notes, 120, CANAL_PERCUSSION);

interface Cas {
  id: string;
  entree?: () => ValeurAudio;
  reglages: Record<string, string | number>;
}

const FM = { Synthèse: "FM/Oscillateurs" };

/** Ceux qui portent une « Graine » : elle va jusqu'au bruit. */
const A_GRAINE: Cas[] = [
  { id: "motif-eclaircir", entree: midi, reglages: { ...FM, Proportion: 0 } },
  { id: "cantor-deplacement", entree: () => sequence, reglages: { Profondeur: 0 } },
  { id: "cercle-pulsant", entree: () => sequence, reglages: { ...FM, Mode: "rythme", Percussion: String(CAISSE_CLAIRE) } },
];

/** Ceux qui n'en ont pas, un par chemin de rendu : la graine fixe. */
const SANS_GRAINE: Cas[] = [
  { id: "motif-retrograde", entree: midi, reglages: FM },
  { id: "rendu-sequence", entree: () => sequence, reglages: FM },
  { id: "rythme-euclidien", reglages: { Percussion: String(CAISSE_CLAIRE), Répétitions: 1 } },
  { id: "resultante-schillinger", reglages: { Percussion: String(CAISSE_CLAIRE) } },
  { id: "drum-synth", entree: midi, reglages: {} },
];

async function rendre(cas: Cas, graine?: number): Promise<Float32Array> {
  const fiche = toutesLesFiches.find((f) => f.id === cas.id);
  if (!fiche) throw new Error(`fiche absente : ${cas.id}`);
  const reglages = graine === undefined ? cas.reglages : { ...cas.reglages, Graine: graine };
  const r = await fiche.executer(ctxDEssai(
    cas.entree ? [cas.entree()] : [], reglages, { ficheId: cas.id, sortieBranchee: () => true },
  ) as never);
  const audio = r.valeurs.find((v): v is AudioBuffer => v instanceof AudioBuffer);
  if (!audio) throw new Error(`${cas.id} n'a rendu aucun son : ${r.message}`);
  return new Float32Array(audio.getChannelData(0));
}

/** Combien d'échantillons diffèrent, ceux que l'un des deux n'a pas compris. */
function differents(a: Float32Array, b: Float32Array): number {
  let n = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) n++;
  return n;
}

describe("la graine des percussions au synthétiseur", () => {
  it.each(A_GRAINE)("$id : SA GRAINE FIXE LE BRUIT, et une autre le change", async (cas) => {
    const premier = await rendre(cas, 5);
    const autre = await rendre(cas, 6);
    const encore = await rendre(cas, 5);
    expect(autre.length, "les mêmes frappes, donc la même longueur").toBe(premier.length);
    expect(differents(premier, autre)).toBeGreaterThan(1000);
    expect(differents(premier, encore)).toBe(0);
  });

  it("TOUTE FICHE À SÉQUENCE NOMME SA GRAINE « Graine » : c'est sous ce nom que la sortie « Audio » la lit", () => {
    const aGraine = toutesLesFiches.filter((f) => f.sorties.some((s) => s.type === "sequence") && f.parametres.some((p) => p.graine));
    expect(aGraine.length, "un relevé vide ne dirait rien").toBeGreaterThan(5);
    expect(aGraine.filter((f) => !f.parametres.some((p) => p.graine && p.nom === "Graine")).map((f) => f.id)).toEqual([]);
  });

  it.each(SANS_GRAINE)("$id, SANS GRAINE, rend deux fois le même son", async (cas) => {
    const premier = await rendre(cas);
    expect(premier.some((v) => Math.abs(v) > 0.02), "la caisse claire doit s'entendre").toBe(true);
    expect(differents(premier, await rendre(cas))).toBe(0);
  });
});

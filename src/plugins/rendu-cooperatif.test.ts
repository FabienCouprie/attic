// plugins/rendu-cooperatif.test.ts — La fenêtre répond-elle pendant qu'un composant rend un MIDI ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé par Fabien et mesuré le 2026-12-20 : le « Lecteur MIDI » figeait
// l'application pendant tout son rendu, une minute sur un morceau de cinq mille notes. Le moteur savait
// rendre la main, et le composant ne le lui demandait pas.
//
// L'HORLOGE EST FEINTE : chaque lecture avance de cinquante millisecondes, si bien que le rendu cède à chaque
// regard, quelle que soit la charge de la machine. Ce qu'on compte, c'est le tour que la page a pu prendre.
import "node-web-audio-api/polyfill.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { estAnnulation } from "../core/annulation";
import { fusionnerMidis, notesVersFichierMidi } from "../audio/midi-ecriture";
import { rendreMidiDepuisBytes } from "../audio/midi-montage";
import type { StructureSF2 } from "../audio/soundfont";
import type { FicheAudio } from "../audio/types-domaine";
import { renduCooperatif } from "./rendu-cooperatif";
import { fiches as sorties } from "./sorties";
import { fiches as zones } from "./zones-midi";
import { fiches as texte } from "./texte-vers-midi";
import { fiches as gamme } from "./gamme-jouee";
import { fiches as accords } from "./accords-joues";
import { fiches as abc } from "./abc-vers-midi";
import { fiches as reprise } from "./abc-reprise";

const NOTES = 40;
const ABC = `X:1\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\n${'"C"C D "G"E F | '.repeat(4)}\n`;

/** Un SoundFont d'un seul preset, qui joue sur toutes les touches un échantillon bouclé. */
function sf2Factice(): StructureSF2 {
  const smpl = new Int16Array(4410).map((_, i) => Math.round(24000 * Math.sin((2 * Math.PI * i * 10) / 4410)));
  return {
    programme: 0, nom: "factice", smpl, bufferOriginal: new ArrayBuffer(0),
    echantillons: [{ nom: "La", debut: 0, fin: 4410, debutBoucle: 0, finBoucle: 4410, taux: 44100, noteOriginale: 60, correction: 0, type: 1 }],
    instruments: [{ nom: "La", zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, echantillonId: 0, boucleActive: true, rootKey: 60 }] }],
    presets: [{ nom: "La", programme: 0, banque: 0, zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, instrumentIdx: 0 }] }],
  };
}

const poserSF2 = (sf: StructureSF2 | null) => { (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = sf; };

/** Des notes qui se suivent, un quart de seconde chacune. */
const suite = (canal = 0, hauteur = 60, combien = NOTES) => notesVersFichierMidi(
  Array.from({ length: combien }, (_, i) => ({ note: hauteur + (i % 12), velocite: 120, debut: i / 4, fin: (i + 1) / 4 })), 120, canal);

/** Le nombre de tours que la page a pris pendant le travail : ce qu'un clic ou une image demande. */
async function toursPendant(travail: () => Promise<unknown>): Promise<number> {
  let tours = 0, fini = false;
  const tic = () => { tours++; if (!fini) setTimeout(tic, 0); };
  setTimeout(tic, 0);
  try { await travail(); } finally { fini = true; }
  return tours;
}

const fiche = (liste: readonly FicheAudio[], id: string) => liste.find((f) => f.id === id)!;

let heure = 0;
beforeEach(() => { vi.spyOn(Date, "now").mockImplementation(() => (heure += 50)); });
afterEach(() => { vi.restoreAllMocks(); poserSF2(null); });

describe("le Lecteur MIDI pendant son rendu", () => {
  it.each(["SoundFont", "FM/Oscillateurs"])("LA PAGE PREND UN TOUR PAR NOTE AU MOINS, en %s, et le nœud dit son avancement", async (mode) => {
    poserSF2(sf2Factice());
    const dits: string[] = [];
    const tours = await toursPendant(() => fiche(sorties, "lecteur-midi").executer(
      ctxDEssai([], { "Synthèse": mode }, { onProgress: (m) => dits.push(m), data: { midiFichier: suite() } }) as never));
    expect(tours).toBeGreaterThanOrEqual(NOTES);
    expect(dits.length).toBeGreaterThan(3);
    expect(dits.every((m) => /^Rendu audio \d+ %$/.test(m))).toBe(true);
  });
});

describe("« Arrêter » atteint le rendu", () => {
  const midi = suite();
  it.each<[string, FicheAudio, unknown[], Record<string, string>]>([
    ["sortie-midi", fiche(sorties, "sortie-midi"), [midi], {}],
    ["lecteur-midi", fiche(sorties, "lecteur-midi"), [midi], {}],
    ["point-ecoute-midi", fiche(sorties, "point-ecoute-midi"), [midi], {}],
    ["selecteur-multi-zones-midi", fiche(zones, "selecteur-multi-zones-midi"), [midi], {}],
    ["texte-vers-midi", fiche(texte, "texte-vers-midi"), ["C4 1\nD4 1\nE4 1"], {}],
    ["gamme-jouee", fiche(gamme, "gamme-jouee"), [], {}],
    ["accords-joues", fiche(accords, "accords-joues"), [], {}],
    ["abc-vers-midi", fiche(abc, "abc-vers-midi"), [ABC], {}],
    ["reprise-abc", fiche(reprise, "reprise-abc"), [ABC], {}],
  ])("%s s'arrête au lieu d'aller au bout", async (_id, f, entrees, reglages) => {
    const arret = new AbortController();
    arret.abort();
    const issue = await Promise.resolve(f.executer(ctxDEssai(entrees, reglages, { signal: arret.signal, data: { midiFichier: midi } }) as never))
      .then((r) => `rendu : ${r?.message ?? ""}`, (e: unknown) => (estAnnulation(e) ? "arrêté" : `levé : ${String(e)}`));
    expect(issue).toBe("arrêté");
  });
});

describe("le son n'en sait rien", () => {
  const troisCanaux = async () => fusionnerMidis([
    new Uint8Array(await suite(0, 60, 8).arrayBuffer()), new Uint8Array(await suite(1, 64, 8).arrayBuffer()), new Uint8Array(await suite(2, 67, 8).arrayBuffer()),
  ]);

  // Deux secondes, donc deux tranches de mélange ; trois canaux ensemble passent la pleine échelle en
  // SoundFont, et la normalisation multiplie donc aussi.
  it.each(["SoundFont", "FM/Oscillateurs"] as const)("AU BIT PRÈS LE MÊME QUE D'UN SEUL TENANT, en %s, sec et avec une salle", async (mode) => {
    poserSF2(sf2Factice());
    const octets = await troisCanaux();
    for (const salle of [undefined, { reverbe: 30, taille: 50, duree: 0.8 }]) {
      const dUnTenant = await rendreMidiDepuisBytes(octets, mode, 100, undefined, undefined, salle);
      const coupe = await rendreMidiDepuisBytes(octets, mode, 100, undefined, undefined, salle, undefined, renduCooperatif({}));
      expect(coupe.length).toBe(dUnTenant.length);
      expect(coupe.length).toBeGreaterThan(65_536);
      for (let c = 0; c < 2; c++) {
        const a = Buffer.from(dUnTenant.getChannelData(c).slice().buffer), b = Buffer.from(coupe.getChannelData(c).slice().buffer);
        expect(a.equals(b)).toBe(true);
      }
    }
  });
});

// audio/salle-des-synthes.test.ts — La salle des trois synthés qui rendent un MIDI : le synthé soustractif,
// la batterie synthétisée et « FM à six opérateurs », lancés comme le moteur les lance.
//
// LOT 2 DU PLAN DU MÉLANGEUR MIDI, sur les décisions 2 et 4 de Fabien du 2026-12-03 : chaque nœud qui rend
// le son porte la salle, « Taille de la salle » et « Durée de la réverbe », et une « Réverbe », l'envoi de
// départ de chaque canal, qu'un CC 91 du fichier remplace. CE QUE CE FICHIER GARDE :
// - sans envoi, la salle ne tourne pas : sa taille et sa durée ne changent rien au bit près, un CC 91 nul au
//   départ remplace la « Réverbe », et un CC 91 hors des canaux joués n'ouvre rien ;
// - la « Réverbe » envoie, la queue allonge le rendu de la « Durée de la réverbe », la taille change le son ;
// - seul le canal qui envoie entre dans la salle, et rien n'y entre avant l'instant de son CC 91 ;
// - le retour passe avant le plafond de la crête ;
// - sans MIDI, la FM rend le son d'avant, quelle que soit la salle.
// Le son d'avant, au bit près, aux défauts, a été vérifié le 2026-12-03 contre les trois fiches de HEAD par
// une sonde jetable : 18 cas identiques. `reverbe-de-bus.test.ts` tient la salle elle-même.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { lancerFiche, type FicheLancable, type Reglages } from "./lancer-fiche";
import { BLOC } from "./sf2-controleurs";
import { avecLaSalle, BusDeReverbe, SALLE_PAR_DEFAUT, type Salle } from "./reverbe-de-bus";
import { fiches as fichesSynthe } from "../plugins/synthe-soustractif";
import { fiches as fichesBatterie } from "../plugins/batterie-synthetisee";
import { fiches as fichesFm } from "../plugins/fm-operateurs";

/** Un événement du fichier, en secondes : 960 ticks par seconde, à 120 à la noire et 480 par noire. */
type Ev = { s: number; canal: number; quoi: "on" | "off" | "cc"; a: number; b: number };
const note = (canal: number, debut: number, fin: number, hauteur: number): Ev[] => [
  { s: debut, canal, quoi: "on", a: hauteur, b: 100 }, { s: fin, canal, quoi: "off", a: hauteur, b: 0 },
];
const cc = (canal: number, s: number, numero: number, valeur: number): Ev => ({ s, canal, quoi: "cc", a: numero, b: valeur });

function fichier(evts: Ev[]): File {
  // Les contrôleurs d'abord à tick égal, puis les fins, puis les débuts.
  const rang = { cc: 0, off: 1, on: 2 } as const;
  const tries = [...evts].sort((x, y) => x.s - y.s || rang[x.quoi] - rang[y.quoi]);
  let avant = 0;
  const piste: unknown[] = tries.map((e) => {
    const tick = Math.round(e.s * 960);
    const deltaTime = tick - avant;
    avant = tick;
    if (e.quoi === "cc") return { deltaTime, type: "controller", channel: e.canal, controllerType: e.a, value: e.b };
    return { deltaTime, type: e.quoi === "on" ? "noteOn" : "noteOff", channel: e.canal, noteNumber: e.a, velocity: e.b };
  });
  piste.push({ deltaTime: 0, type: "endOfTrack", meta: true });
  const octets = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
  return new File([octets], "essai.mid", { type: "audio/midi" });
}

/** Deux canaux de notes, avec un volume et un panoramique : ce que jouent le synthé et la FM. */
const MELODIE = [...note(0, 0, 0.5, 60), ...note(0, 0.5, 1, 64), ...note(1, 0, 1.5, 48), ...note(1, 0.7, 1.2, 55), cc(1, 0.3, 7, 90), cc(0, 0.2, 10, 30)];
/** Quatre coups sur le canal 10 et une note sur le canal 1, que la batterie ne joue pas. */
const KIT = [...note(9, 0, 0.1, 36), ...note(9, 0.25, 0.35, 42), ...note(9, 0.5, 0.6, 38), ...note(9, 0.75, 0.85, 46), ...note(0, 0, 1, 60), cc(9, 0.4, 11, 80)];

interface Cas { nom: string; fiche: FicheLancable; evts: Ev[]; joues: number[]; horsJeu: number }
const ficheDe = (liste: readonly { id: string }[], id: string) => liste.find((f) => f.id === id) as unknown as FicheLancable;
const CAS: Cas[] = [
  { nom: "synthé soustractif", fiche: ficheDe(fichesSynthe, "synthe-soustractif"), evts: MELODIE, joues: [0, 1], horsJeu: 9 },
  { nom: "batterie synthétisée", fiche: ficheDe(fichesBatterie, "batterie-synthetisee"), evts: KIT, joues: [9], horsJeu: 0 },
  { nom: "FM à six opérateurs", fiche: ficheDe(fichesFm, "fm-six-operateurs"), evts: MELODIE, joues: [0, 1], horsJeu: 9 },
];

async function lancer(fiche: FicheLancable, reglages: Reglages, evts: Ev[] | null): Promise<AudioBuffer> {
  const r = await lancerFiche(fiche, reglages, { entrees: [evts ? fichier(evts) : null] });
  expect(r.levee, "le nœud a levé").toBeNull();
  expect(r.erreurRendue, r.message).toBeFalsy();
  return r.valeurs[0] as AudioBuffer;
}

const identiques = (a: AudioBuffer, b: AudioBuffer) =>
  a.length === b.length && [0, 1].every((c) => {
    const x = a.getChannelData(c), y = b.getChannelData(c);
    return x.every((v, i) => v === y[i]);
  });
const crete = (b: AudioBuffer) => Math.max(...[0, 1].map((c) => b.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));

/** Ce que la salle a ajouté, voie par voie : le rendu avec elle moins le rendu sans elle. */
function retour(avec: AudioBuffer, sans: AudioBuffer): Float32Array[] {
  return [0, 1].map((c) => {
    const a = avec.getChannelData(c), s = sans.getChannelData(c);
    return a.map((v, i) => v - (i < s.length ? s[i] : 0));
  });
}
const efficace = (x: Float32Array, debut = 0) => {
  let e = 0;
  for (let i = debut; i < x.length; i++) e += x[i] * x[i];
  return Math.sqrt(e / Math.max(1, x.length - debut));
};

describe.each(CAS)("la salle du $nom", ({ fiche, evts, joues, horsJeu }) => {
  it("SANS ENVOI, ELLE NE TOURNE PAS : sa taille et sa durée ne changent rien, au bit près", async () => {
    const sec = await lancer(fiche, {}, evts);
    expect(identiques(await lancer(fiche, { "Taille de la salle": 100, "Durée de la réverbe": 10 }, evts), sec)).toBe(true);
    // UN CC 91 NUL AU DÉPART remplace la « Réverbe » du nœud avant qu'elle ait servi.
    const nuls = joues.map((c) => cc(c, 0, 91, 0));
    expect(identiques(await lancer(fiche, { Réverbe: 100 }, [...evts, ...nuls]), sec)).toBe(true);
    // UN CC 91 HORS DES CANAUX JOUÉS n'ouvre rien.
    expect(identiques(await lancer(fiche, {}, [...evts, cc(horsJeu, 0, 91, 127)]), sec)).toBe(true);
  }, 120_000);

  it("LA « RÉVERBE » ENVOIE, la queue allonge le rendu de la « Durée de la réverbe », et la taille change le son", async () => {
    const sec = await lancer(fiche, {}, evts);
    const sr = sec.sampleRate;
    const court = await lancer(fiche, { Réverbe: 50, "Durée de la réverbe": 1 }, evts);
    const long = await lancer(fiche, { Réverbe: 50, "Durée de la réverbe": 4 }, evts);
    expect(court.length - sec.length).toBe(Math.round(sr));
    expect(long.length - court.length).toBe(Math.round(3 * sr));
    expect(efficace(retour(court, sec)[0])).toBeGreaterThan(1e-3);
    const petite = await lancer(fiche, { Réverbe: 50, "Taille de la salle": 0 }, evts);
    const grande = await lancer(fiche, { Réverbe: 50, "Taille de la salle": 100 }, evts);
    expect(petite.length).toBe(grande.length);
    expect(Math.max(...retour(petite, grande).map((x) => efficace(x)))).toBeGreaterThan(1e-3);
  }, 120_000);

  it("RIEN N'ENTRE DANS LA SALLE AVANT L'INSTANT DU CC 91, et ce qui suit y entre", async () => {
    const sec = await lancer(fiche, {}, evts);
    const debut = Math.floor(0.6 * sec.sampleRate) - BLOC;
    const r = retour(await lancer(fiche, {}, [...evts, cc(joues[0], 0.6, 91, 127)]), sec);
    for (const x of r) expect(x.subarray(0, debut).every((v) => v === 0)).toBe(true);
    expect(efficace(r[0], debut)).toBeGreaterThan(1e-3);
  }, 120_000);

  it("LE RETOUR PASSE AVANT LE PLAFOND : à volume et envoi pleins, la crête reste sous 0,99", async () => {
    expect(crete(await lancer(fiche, { Volume: 100, Réverbe: 100, "Durée de la réverbe": 6 }, evts))).toBeLessThanOrEqual(Math.fround(0.99));
  }, 120_000);
});

describe.each(CAS.filter((c) => c.joues.length > 1))("plusieurs canaux sous le $nom", ({ fiche, evts }) => {
  it("SEUL LE CANAL QUI ENVOIE ENTRE DANS LA SALLE : son retour est celui de ce canal joué seul", async () => {
    const seul = evts.filter((e) => e.canal === 1);
    const avec = await lancer(fiche, {}, [...evts, cc(1, 0, 91, 64)]);
    const avecSeul = await lancer(fiche, {}, [...seul, cc(1, 0, 91, 64)]);
    // SOUS LE PLAFOND, sans quoi le rendu entier serait abaissé et la soustraction ne dirait plus rien.
    expect(Math.max(crete(avec), crete(avecSeul))).toBeLessThan(0.99);
    const r = retour(avec, await lancer(fiche, {}, evts));
    const r1 = retour(avecSeul, await lancer(fiche, {}, seul));
    expect(r[0].length).toBe(r1[0].length);
    let ecart = 0;
    for (let c = 0; c < 2; c++) for (let i = 0; i < r[c].length; i++) ecart = Math.max(ecart, Math.abs(r[c][i] - r1[c][i]));
    expect(ecart).toBeLessThan(1e-5);
    expect(efficace(r1[0])).toBeGreaterThan(1e-3);
  }, 120_000);
});

describe("FM à six opérateurs sans MIDI", () => {
  it("LA SALLE N'AGIT PAS : le son d'une note seule ne change pas d'un bit", async () => {
    const fm = CAS[2].fiche;
    const sec = await lancer(fm, {}, null);
    expect(identiques(await lancer(fm, { Réverbe: 100, "Durée de la réverbe": 6 }, null), sec)).toBe(true);
  });
});

describe("le retour sur deux voies", () => {
  const SR = 44100;
  const salle: Salle = { ...SALLE_PAR_DEFAUT, reverbe: 60, duree: 0.8 };
  const bruit = (graine: number) => Float32Array.from({ length: 9000 }, (_, i) => Math.sin(i * 0.37 + graine) * Math.sin(i * 0.011 * graine));

  it("EST CELUI QUE `retourner` AJOUTE À UN AUDIOBUFFER, voie par voie, queue comprise", async () => {
    const g = bruit(1), d = bruit(2);
    const a = new BusDeReverbe(salle, SR), b = new BusDeReverbe(salle, SR);
    a.ajouter(0, g, d);
    b.ajouter(0, g, d);
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: g.length, sampleRate: SR });
    buffer.copyToChannel(g, 0);
    buffer.copyToChannel(d, 1);
    const attendu = await a.retourner(buffer);
    const obtenu = await b.retournerDans({ gauche: g.slice(), droite: d.slice() });
    expect(obtenu.gauche.length).toBe(attendu.length);
    expect([obtenu.gauche, obtenu.droite].every((x, c) => x.every((v, i) => v === attendu.getChannelData(c)[i]))).toBe(true);
  });

  it("SANS ENVOI, `avecLaSalle` REND LE RENDU LUI-MÊME, sans rendre aucun canal de nouveau", async () => {
    const rendu = { gauche: bruit(1), droite: bruit(2) };
    let rendus = 0;
    const r = await avecLaSalle(rendu, [0, 1], SALLE_PAR_DEFAUT, SR, new Map(), async () => { rendus++; return rendu; });
    expect([r === rendu, rendus]).toEqual([true, 0]);
  });
});

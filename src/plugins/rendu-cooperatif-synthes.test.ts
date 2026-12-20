// plugins/rendu-cooperatif-synthes.test.ts — La fenêtre répond-elle pendant qu'un synthé joue un MIDI ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, mesuré dans Electron le 2026-12-20 : « FM à six opérateurs » tenait le fil de
// la page deux minutes pour un morceau de 711 notes longues, « Synthé soustractif » trente-six secondes pour un
// de 5 531, la corde pincée et la batterie synthétisée plusieurs secondes. « Arrêter » n'arrêtait pas le calcul.
//
// LE SON A ÉTÉ COMPARÉ AU CODE D'AVANT par une sonde jetable, le même jour : dix-sept rendus de fichiers entiers,
// les huit branchements de la FM compris, identiques au bit près. Ce qui reste ici compare un rendu coupé à chaque
// tranche au même rendu d'un seul tenant, que `audio/souffle-de-rendu.test.ts` garantit sans tranche.
//
// L'HORLOGE EST FEINTE, comme dans `rendu-cooperatif.test.ts` : chaque lecture avance de cinquante millisecondes,
// si bien que le rendu cède à chaque regard, quelle que soit la charge de la machine.
//
// LE RÉSEAU DE LA SALLE PART DANS UN OUVRIER, par `parUneFois`, que ce fichier compte. Node n'a pas d'ouvrier :
// le même calcul s'y fait sur le fil, par le repli de `hors-lot.ts`, et c'est lui que le son compare.
import "node-web-audio-api/polyfill.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { estAnnulation } from "../core/annulation";
import { ctxDEssai } from "../core/contexte-essai";
import { creerAleatoire } from "../core/hasard";
import { DECLINS, GROUPES, type Groupe, type ReglagesGroupe } from "../audio/batterie-frappes";
import { rendreBatterie } from "../audio/batterie-synthetisee";
import { rendreFmMidi } from "../audio/fm-midi";
import type { ChangementControleur, NoteMidi } from "../audio/midi";
import { notesVersFichierMidi, fusionnerMidis } from "../audio/midi-ecriture";
import { avecLaSalle, type DeuxVoies, rendreAvecLaSalle, type Salle } from "../audio/reverbe-de-bus";
import { SouffleDeRendu } from "../audio/souffle-de-rendu";
import { rendreSynthe, type ReglagesSynthe } from "../audio/synthe-soustractif";
import { genererPluckSynth } from "../audio/tone-synths";
import type { FicheAudio } from "../audio/types-domaine";
import { enTamponPlafonne, jouerLeMidi } from "./instruments-communs";
import { renduCooperatif } from "./rendu-cooperatif";
import { fiches as batterie } from "./batterie-synthetisee";
import { fiches as fm } from "./fm-operateurs";
import { fiches as synthe } from "./synthe-soustractif";
import { fiches as tone } from "./tone-synths-fm";

const horsDuFil = vi.hoisted(() => ({ appels: 0 }));
vi.mock("./hors-lot", async (original) => {
  const m = await original<typeof import("./hors-lot")>();
  return { ...m, parUneFois: (reglages: never, h: never) => { horsDuFil.appels++; return m.parUneFois(reglages, h); } };
});
/** Les calculs partis hors du fil pendant le travail. */
async function calculsHorsDuFil(travail: () => Promise<unknown>): Promise<number> {
  const avant = horsDuFil.appels;
  await travail();
  return horsDuFil.appels - avant;
}

const SR = 44100;
const NOTES = 12;
const fiche = (liste: readonly FicheAudio[], id: string) => liste.find((f) => f.id === id)!;
const FM = fiche(fm, "fm-six-operateurs"), SYNTHE = fiche(synthe, "synthe-soustractif");
const BATTERIE = fiche(batterie, "batterie-synthetisee"), CORDE = fiche(tone, "pluck-synth");

/** Des notes brèves qui se suivent, sur un canal. */
const suite = (canal: number, hauteur: number, combien = NOTES, duree = 0.1) => notesVersFichierMidi(
  Array.from({ length: combien }, (_, i) => ({ note: hauteur + (i % 8), velocite: 120, debut: i * duree, fin: (i + 1) * duree })), 120, canal);
/** La même suite sur deux canaux : la salle les rejoue tous les deux. */
const deuxCanaux = async () => new File([fusionnerMidis([
  new Uint8Array(await suite(0, 60).arrayBuffer()), new Uint8Array(await suite(1, 67).arrayBuffer())]) as BlobPart], "deux.mid", { type: "audio/midi" });

/** Le nombre de tours que la page a pris pendant le travail : ce qu'un clic ou une image demande. */
async function toursPendant(travail: () => Promise<unknown>): Promise<number> {
  let tours = 0, fini = false;
  const tic = () => { tours++; if (!fini) setTimeout(tic, 0); };
  setTimeout(tic, 0);
  try { await travail(); } finally { fini = true; }
  return tours;
}

let heure = 0;
beforeEach(() => { vi.spyOn(Date, "now").mockImplementation(() => (heure += 50)); });
afterEach(() => { vi.restoreAllMocks(); });

describe("un synthé pendant qu'il joue un MIDI", () => {
  it.each<[string, FicheAudio, File]>([
    ["FM à six opérateurs", FM, suite(0, 60)], ["Synthé soustractif", SYNTHE, suite(0, 60)],
    ["Batterie synthétisée", BATTERIE, suite(9, 36)], ["Corde pincée", CORDE, suite(0, 60)],
  ])("%s : LA PAGE PREND UN TOUR PAR NOTE AU MOINS, et le nœud dit son avancement", async (_nom, f, midi) => {
    const dits: string[] = [];
    const tours = await toursPendant(() => f.executer(ctxDEssai([midi], {}, { onProgress: (m) => dits.push(m) }) as never) as Promise<unknown>);
    expect(tours).toBeGreaterThanOrEqual(NOTES);
    expect(dits.length).toBeGreaterThan(1);
    expect(dits.every((m) => /^Rendu audio \d+ %$/.test(m))).toBe(true);
  });

  it.each<[string, FicheAudio]>([["FM à six opérateurs", FM], ["Synthé soustractif", SYNTHE]])(
    "%s : UNE SEULE NOTE LONGUE REND LA MAIN EN ROUTE", async (_nom, f) => {
      // Quatre secondes : une note tenue coûte au-delà du délai, et une cession par note ne suffirait pas.
      const tours = await toursPendant(() => f.executer(ctxDEssai([suite(0, 60, 1, 4)]) as never) as Promise<unknown>);
      expect(tours).toBeGreaterThanOrEqual(15);
    });

  it.each<[string, FicheAudio]>([["FM à six opérateurs", FM], ["Synthé soustractif", SYNTHE]])(
    "%s : L'AVANCEMENT COMPTE LES CANAUX QUE LA SALLE REJOUE, sans jamais revenir en arrière", async (_nom, f) => {
      const dits: number[] = [];
      const lire = (m: string) => { dits.push(Number(/(\d+) %/.exec(m)![1])); };
      await f.executer(ctxDEssai([await deuxCanaux()], { "Réverbe": 40 }, { onProgress: lire }) as never);
      // Deux canaux de douze notes, joués ensemble puis un à un : quarante-huit notes, et non vingt-quatre.
      expect(dits.some((p) => p > 50 && p < 75)).toBe(true);
      expect(dits).toEqual([...dits].sort((a, b) => a - b));
      expect(Math.max(...dits)).toBeLessThanOrEqual(100);
    });

  it.each<[string, FicheAudio, () => Promise<File>]>([
    ["FM à six opérateurs", FM, deuxCanaux], ["Synthé soustractif", SYNTHE, deuxCanaux],
    ["Batterie synthétisée", BATTERIE, async () => suite(9, 36)],
  ])("%s : LA SALLE SE CALCULE HORS DU FIL, une fois pour tout le rendu, et pas du tout sans elle", async (_nom, f, midi) => {
    const jouer = async (reverbe: number) => calculsHorsDuFil(async () => f.executer(ctxDEssai([await midi()], { "Réverbe": reverbe }) as never));
    expect(await jouer(40)).toBe(1);
    expect(await jouer(0)).toBe(0);
  });
});

describe("« Arrêter » atteint le rendu d'un synthé", () => {
  const issueDe = (f: FicheAudio, midi: File, reglages: Record<string, number>, options: Record<string, unknown>) =>
    Promise.resolve(f.executer(ctxDEssai([midi], reglages, options) as never))
      .then((r) => `rendu : ${r?.message ?? ""}`, (e: unknown) => (estAnnulation(e) ? "arrêté" : `levé : ${String(e)}`));

  it.each<[string, FicheAudio, File]>([
    ["FM à six opérateurs", FM, suite(0, 60)], ["Synthé soustractif", SYNTHE, suite(0, 60)],
    ["Batterie synthétisée", BATTERIE, suite(9, 36)], ["Corde pincée", CORDE, suite(0, 60)],
  ])("%s S'ARRÊTE EN ROUTE, et ne dit pas une panne", async (_nom, f, midi) => {
    const arret = new AbortController();
    expect(await issueDe(f, midi, {}, { signal: arret.signal, onProgress: () => arret.abort() })).toBe("arrêté");
  });

  it.each<[string, FicheAudio]>([["FM à six opérateurs", FM], ["Synthé soustractif", SYNTHE]])(
    "%s S'ARRÊTE AUSSI PENDANT QUE LA SALLE REJOUE SES CANAUX", async (_nom, f) => {
      const arret = new AbortController();
      let dernier = 0;
      const onProgress = (m: string) => { dernier = Number(/(\d+) %/.exec(m)![1]); if (dernier > 50) arret.abort(); };
      expect(await issueDe(f, await deuxCanaux(), { "Réverbe": 40 }, { signal: arret.signal, onProgress })).toBe("arrêté");
      expect(dernier).toBeLessThan(75);
    });
});

describe("le son n'en sait rien", () => {
  const SALLE: Salle = { reverbe: 40, taille: 50, duree: 0.5 };
  /** Quatre notes qui se chevauchent sur deux canaux, plus longues qu'une tranche, et qui partent hors d'un bloc. */
  const PARTITION: NoteMidi[] = [
    { note: 45, velocite: 127, debut: 0, fin: 1.1, canal: 0 }, { note: 45, velocite: 127, debut: 0.0137, fin: 1, canal: 1 },
    { note: 57, velocite: 90, debut: 0.2111, fin: 0.9, canal: 0 }, { note: 64, velocite: 60, debut: 0.3333, fin: 1.6, canal: 1, ecart: 0.31 },
  ];
  const CONTROLEURS = new Map<number, ChangementControleur[]>([
    [0, [{ instant: 0.1, controleur: 7, valeur: 90 }, { instant: 0.5, controleur: 10, valeur: 20 }]],
    [1, [{ instant: 0.4, controleur: 91, valeur: 100 }, { instant: 0.7, controleur: 11, valeur: 60 }]],
    [9, [{ instant: 0.3, controleur: 10, valeur: 100 }]],
  ]);
  const operateurs = [1, 2, 3.01, 1, 2, 7].map((rapport, k) => ({ rapport, niveau: 1 - k / 10, declin: 2 - k / 4 }));
  const enveloppe = { attaque: 0.02, declin: 0.3, maintien: 0.6, relachement: 0.3 };
  const SOUSTRACTIF: ReglagesSynthe = {
    onde1: "sawtooth", onde2: "square", largeurImpulsion: 0.3, famille: "sinus-scie", position: 0.5, octave2: 0, desaccord2: 7,
    melange: 0.4, bruit: 0.3, unisson: 1, desaccordUnisson: 20, largeur: 0.6, coupure: 3000, resonance: 0.4, pente: 24, suivi: 0.5, quantite: 2,
    enveloppeFiltre: enveloppe, enveloppeVolume: enveloppe, velociteVolume: 0.6, velociteFiltre: 0.4,
    lfoOnde: "sine", lfoVitesse: 5, lfoHauteur: 10, lfoCoupure: 0.5, volume: 1,
  };
  const rendreFm = (algorithme: string, retroaction: number) => (n: readonly NoteMidi[], s: SouffleDeRendu) =>
    rendreFmMidi(n, CONTROLEURS, { algorithme, operateurs, retroaction, relachement: 0.3, velociteVolume: 0.5, velociteIndice: 0.5, volume: 1 }, SR, s);
  const rendreSoustractif = (r: Partial<ReglagesSynthe>) => (n: readonly NoteMidi[], s: SouffleDeRendu) =>
    rendreSynthe(n, CONTROLEURS, { ...SOUSTRACTIF, ...r }, SR, creerAleatoire(5), s);
  const KIT: NoteMidi[] = [36, 42, 38, 46, 42, 49, 81].map((note, k) => ({ note, velocite: 127 - 9 * k, debut: k * 0.137, fin: k * 0.137 + 0.05, canal: 9 }));

  const octets = (b: AudioBuffer) => [0, 1].map((c) => Buffer.from(b.getChannelData(c).slice().buffer));
  /**
   * Un rendu sans options, donc d'un seul tenant et la salle sur le fil, puis le même, coupé à chaque tranche, la
   * salle par le réseau des composants. Rend le premier, et le nombre de réseaux que le second a demandés.
   */
  async function comparer(rendre: (souffle: SouffleDeRendu) => Promise<AudioBuffer>) {
    const dUnTenant = await rendre(new SouffleDeRendu(undefined));
    let pauses = 0, coupe: AudioBuffer | undefined;
    const reseaux = await calculsHorsDuFil(async () => {
      coupe = await rendre(new SouffleDeRendu({ ...renduCooperatif({}), respirer: async () => { pauses++; }, delaiMs: 0 }));
    });
    expect(pauses).toBeGreaterThan(10);
    expect(coupe!.length).toBe(dUnTenant.length);
    const a = octets(dUnTenant), b = octets(coupe!);
    expect(a[0].some((v) => v !== 0)).toBe(true);
    expect([0, 1].map((c) => a[c].equals(b[c]))).toEqual([true, true]);
    return { dUnTenant, reseaux };
  }

  it.each<[string, (n: readonly NoteMidi[], s: SouffleDeRendu) => Promise<DeuxVoies>]>([
    ["la FM, deux piles, sans rétroaction", rendreFm("deux-piles", 0)],
    ["la FM, six porteuses, avec rétroaction", rendreFm("additif", 0.7)],
    ["le synthé soustractif, une voix et du bruit", rendreSoustractif({})],
    ["le synthé soustractif, cinq voix en largeur, pente de 12 dB", rendreSoustractif({ unisson: 5, pente: 12 })],
  ])("AU BIT PRÈS LE MÊME QUE D'UN SEUL TENANT, sec et dans la salle : %s", async (_nom, rendre) => {
    const reseaux: number[] = [];
    for (const salle of [{ ...SALLE, reverbe: 0 }, SALLE]) {
      reseaux.push((await comparer(async (s) => enTamponPlafonne(await rendreAvecLaSalle(PARTITION, salle, SR, CONTROLEURS, (n) => rendre(n, s), s), SR, s))).reseaux);
    }
    // Le canal 1 envoie par son CC 91 même quand le réglage est à zéro : les deux rendus ont leur salle.
    expect(reseaux).toEqual([1, 1]);
  });

  it("AU BIT PRÈS LE MÊME QUE D'UN SEUL TENANT : la batterie synthétisée, dans la salle et plafonnée", async () => {
    const reglages = {
      groupes: Object.fromEntries(GROUPES.map((g) => [g, { niveau: 1, accord: 0, declin: DECLINS[g] }])) as Record<Groupe, ReglagesGroupe>,
      glissement: 1.5, clic: 0.4, timbre: 0.55, largeur: 0.6, velocite: 1, volume: 4,
    };
    const { dUnTenant: b, reseaux } = await comparer(async (s) => {
      const rendu = await rendreBatterie(KIT, CONTROLEURS, reglages, SR, creerAleatoire(3), s);
      return enTamponPlafonne(await avecLaSalle(rendu, [9], SALLE, SR, CONTROLEURS, async () => rendu, s), SR, s);
    });
    expect(reseaux).toBe(1);
    // LE PLAFOND A SERVI : sans lui, ce cas ne comparerait pas la multiplication coupée.
    expect(Math.max(...[0, 1].map((c) => b.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)))).toBeCloseTo(0.99, 5);
  });

  it("AU BIT PRÈS LE MÊME QUE D'UN SEUL TENANT : la corde pincée", async () => {
    const jouer = (cooperatif?: ReturnType<typeof renduCooperatif>) => {
      const aleatoire = creerAleatoire(7);
      return jouerLeMidi(PARTITION, (n, note) => genererPluckSynth({ note, duree: n.fin - n.debut + 1, volume: 80, resonance: 0.95, sampleRate: SR, aleatoire }), SR, cooperatif);
    };
    const a = octets(await jouer()), b = octets(await jouer(renduCooperatif({})));
    expect([0, 1].map((c) => a[c].equals(b[c]))).toEqual([true, true]);
  });
});

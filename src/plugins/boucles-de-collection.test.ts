// plugins/boucles-de-collection.test.ts — Les lots sur un dossier ou par nombre, types mêlés, menés par le vrai moteur.
//
// DEMANDÉ PAR FABIEN LE 2026-12-19 : les trois types ont les mêmes boucles, « y compris pour les boucles
// de collection », avec une attention soutenue aux boucles imbriquées de types différents.
//
// LE MOTEUR EST CELUI DE L'APPLICATION, et le catalogue aussi : ce qui est éprouvé est le pilotage des
// passes autant que les fiches. Seul le disque est simulé, avec les règles du pont réel ; ce qui est jugé
// est ce qui s'y trouve à la fin, relu par les lecteurs d'Attic.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { registre } from "../audio/adaptateur";
import { sequenceDepuisMidiParPiste } from "../audio/corpus-midi";
import { bufferVersWavBlob } from "../audio/io";
import { lireMidi } from "../audio/midi";
import { sequenceVersMusicXMLParVoix } from "../audio/musicxml-parties";
import { creerMeta, type AreteG, type MetaComposant, type NoeudG } from "../core/meta";
import { valeurCanoniqueChoix } from "../i18n";
import { creerMoteur } from "../ui/moteur";
import { configurerRegistreUI } from "../ui/registre-actif";
import { configurerServicesOrchestration } from "../ui/services-orchestration";
import { toutesLesFiches } from "./catalogue-pret";
import { lirePartitionSource } from "./partition-source";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";

const ENTREE = "C:\\entree";
const SORTIE = "C:\\sortie";
const nomDe = (c: string) => c.slice(c.lastIndexOf("\\") + 1);

/** Un disque en mémoire, et le pont qui le lit et l'écrit avec les règles des canaux réels. */
function disque(depart: Record<string, Uint8Array> = {}) {
  const fichiers = new Map(Object.entries(depart));
  const lots = new Map<string, { cible: string; travail: string }>();
  const dits: { lectures: string[]; passes: number[]; clotures: string[]; ecrits: string[] } = { lectures: [], passes: [], clotures: [], ecrits: [] };
  const surEcriture: { f: (chemin: string) => void } = { f: () => {} };
  const api = {
    // SANS OPTION, le pont rend l'audio et le MIDI ; avec, ce qu'on lui demande (`electron/lister-dossier.cjs`).
    lireDossier: async (d: string, o?: { extensions?: string[] }) => {
      dits.lectures.push(`${d} ${o?.extensions?.join(",") ?? "par défaut"}`);
      const voulues = o?.extensions ?? [".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".wma", ".mid", ".midi"];
      return [...fichiers.keys()].filter((c) => c.startsWith(`${d}\\`) && voulues.some((x) => c.toLowerCase().endsWith(x)))
        .map((c) => ({ nom: nomDe(c), chemin: c }));
    },
    lireBinaire: async (c: string) => fichiers.get(c) ?? null,
    lireTexte: async (c: string) => (fichiers.has(c) ? new TextDecoder().decode(fichiers.get(c)) : null),
    lireFichierAudio: async (c: string) => (fichiers.has(c) ? { url: `data:audio/wav;base64,${Buffer.from(fichiers.get(c)!).toString("base64")}` } : null),
    ecrireFichier: async (c: string, o: ArrayBuffer | Uint8Array) => {
      fichiers.set(c, new Uint8Array(o as ArrayBuffer).slice()); dits.ecrits.push(nomDe(c)); surEcriture.f(c); return c;
    },
    ajouterAuFichier: async (c: string, o: Uint8Array) => {
      const f = fichiers.get(c);
      if (!f) return null;
      const g = new Uint8Array(f.length + o.length); g.set(f); g.set(o, f.length); fichiers.set(c, g);
      return c;
    },
    reecrireDansFichier: async (c: string, p: number, o: Uint8Array) => { fichiers.get(c)!.set(o, p); return c; },
    ouvrirLot: async (cible: string) => {
      const travail = cible.replace(/(\.[^.]+)$/, ".attic-lot$1");
      const id = `lot${lots.size + 1}`;
      lots.set(id, { cible, travail });
      return { id, travail };
    },
    avancerLot: async (_id: string, passes: number) => { dits.passes.push(passes); return true; },
    cloreLot: async (id: string, achever: boolean) => {
      const l = lots.get(id)!;
      const etat = !fichiers.has(l.travail) ? "vide" : achever ? "acheve" : "arrete";
      if (etat === "acheve") { fichiers.set(l.cible, fichiers.get(l.travail)!); fichiers.delete(l.travail); }
      dits.clotures.push(etat);
      return { etat };
    },
  };
  return { fichiers, api, dits, surEcriture, sortis: () => [...fichiers.keys()].filter((c) => c.startsWith(SORTIE)).map(nomDe).sort(), lire: (nom: string) => fichiers.get(`${SORTIE}\\${nom}`)! };
}
type Disque = ReturnType<typeof disque>;

/** Un fichier MIDI : une piste par voix, des noires à 120. */
function midi(...voix: number[][]): Uint8Array {
  const pistes = voix.map((notes, canal) => [
    ...notes.flatMap((noteNumber) => [
      { deltaTime: 0, type: "noteOn", channel: canal, noteNumber, velocity: 100 },
      { deltaTime: 480, type: "noteOff", channel: canal, noteNumber, velocity: 0 },
    ]),
    { deltaTime: 0, type: "endOfTrack" },
  ]);
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: pistes.length, ticksPerBeat: 480 }, tracks: pistes } as never));
}
/** Une partition d'une note. */
const partition = (note: number) => new TextEncoder().encode(
  sequenceVersMusicXMLParVoix({ notes: [{ note, debut: 0, fin: 0.5, velocite: 80 } as never], tempo: 120, duree: 0.5 }));
/** Un son d'une demi-seconde. */
async function son(hauteur: number): Promise<Uint8Array> {
  const b = new AudioBuffer({ numberOfChannels: 1, length: 22050, sampleRate: 44100 });
  const v = b.getChannelData(0);
  for (let i = 0; i < v.length; i++) v[i] = 0.3 * Math.sin((2 * Math.PI * hauteur * i) / 44100);
  return new Uint8Array(await bufferVersWavBlob(b).arrayBuffer());
}

const hauteurs = async (octets: Uint8Array) => {
  const { notes } = await lireMidi(new File([octets as BlobPart], "x.mid"));
  return notes.sort((a, b) => a.debut - b.debut || a.note - b.note).map((n) => n.note);
};
/** Les hauteurs de chaque voix, dans l'ordre des voix. */
const parVoix = (octets: Uint8Array) => {
  const { notes } = sequenceDepuisMidiParPiste(octets).sequence;
  return [...new Set(notes.map((n) => n.voix ?? 0))].sort((a, b) => a - b).map((v) => notes.filter((n) => (n.voix ?? 0) === v).map((n) => n.note));
};
/** La durée d'un WAV, lue sur son en-tête : les octets de données sur ceux d'une seconde. */
const dureeWav = (o: Uint8Array) => {
  const vue = new DataView(o.buffer, o.byteOffset, o.byteLength);
  let p = 12;
  while (String.fromCharCode(...o.slice(p, p + 4)) !== "data") p += 8 + vue.getUint32(p + 4, true);
  return vue.getUint32(p + 4, true) / vue.getUint32(28, true);
};

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
/** Des câbles « source > cible », chacun posé sur le premier port du type que les deux bouts partagent. */
const relier = (noeuds: NoeudG[], cables: string[], metas: MetaComposant[] = []): AreteG[] => cables.map((c) => {
  const [source, target] = c.split(" > ");
  const ports = (id: string, sens: "entrees" | "sorties") =>
    ([...toutesLesFiches, ...metas].find((f) => f.id === noeuds.find((x) => x.id === id)!.data.ficheId)![sens] as { type: string }[]).map((p) => p.type);
  const [s, e] = [ports(source, "sorties"), ports(target, "entrees")];
  const type = s.find((t) => e.includes(t));
  expect(type, `aucun type commun : ${c}`).toBeTruthy();
  return { id: c, source, target, sourceHandle: `out:${s.indexOf(type!)}`, targetHandle: `in:${e.indexOf(type!)}` };
});

/** Mène le graphe entier, et rend le texte et le message de chaque nœud à la dernière passe. */
async function mener(noeuds: NoeudG[], cables: string[] | { aretes: AreteG[] }, d: Disque, pendant?: (arreter: () => void) => void, metas: MetaComposant[] = []) {
  (globalThis as { window?: unknown }).window ??= globalThis;
  (window as { api?: unknown }).api = d.api;
  configurerRegistreUI(registre as never);
  configurerServicesOrchestration(ORCHESTRATION_AUDIO);
  const graphe = { noeuds, aretes: Array.isArray(cables) ? relier(noeuds, cables, metas) : cables.aretes, metas };
  const rendus = new Map<string, { valeurs?: unknown[]; message?: string }>();
  const statuts = new Map<string, string>();
  const horsLigne = new OfflineAudioContext(1, 1, 44100);
  const m = creerMoteur({
    questions: {
      graphe: () => graphe as never, priorite: () => null, noeudVisible: (id: string) => noeuds.find((x) => x.id === id) as never,
      noeudsVisibles: () => noeuds as never, economieMemoire: () => true, demande: () => ({ t: (c: string) => c, repertoire: "" }) as never,
    },
    recepteur: (e) => {
      if (e.genre === "bilan") for (const [id, r] of e.rendus) rendus.set(id, r as never);
      if (e.genre === "statut") statuts.set(e.id, e.statut);
    },
    audio: async () => horsLigne as never, canoniser: valeurCanoniqueChoix,
  });
  pendant?.(() => { void m.envoyer({ genre: "arreter" }); });
  await m.envoyer({ genre: "lancer" } as never);
  return {
    journal: (id: string) => String(rendus.get(id)?.valeurs?.[0] ?? ""),
    statut: (id: string) => statuts.get(id),
    message: (id: string) => rendus.get(id)?.message ?? "",
    relancer: () => m.envoyer({ genre: "lancer" } as never),
  };
}

const deMidi = (id = "d", r = {}) => n(id, "boucle-collection-midi-debut", { Dossier: ENTREE, ...r });
const deSequences = (id = "d", r = {}) => n(id, "boucle-collection-sequence-debut", { Dossier: ENTREE, ...r });
const parNombre = (pieces: number, r = {}) => n("d", "boucle-collection-nombre-debut", { Pièces: pieces, ...r });
const monter = (id: string, demiTons: number) => n(id, "transposeur-quantiseur-midi", { Transposition: demiTons });
const hausser = (id: string, demiTons: number) => n(id, "transposition-sequence", { Transposition: demiTons });
const fin = (id: string, genre: "" | "midi-" | "sequence-", unSeul = false, r = {}) =>
  n(id, `boucle-collection-${genre}fin${unSeul ? "-un-fichier" : ""}`, { "Dossier sortie": SORTIE, ...r });

const TROIS = { [`${ENTREE}\\a.mid`]: midi([60, 62]), [`${ENTREE}\\b.mid`]: midi([64]), [`${ENTREE}\\c.mid`]: midi([67, 69, 71]) };

describe("un dossier de fichiers MIDI", () => {
  it("UN FICHIER PAR PASSE, ET TOUT DANS UN SEUL : le même lot écrit les deux", async () => {
    const d = disque(TROIS);
    const r = await mener([deMidi(), monter("t", 1), fin("f", "midi-"), fin("u", "midi-", true, { Nom: "tout" })], ["d > t", "t > f", "t > u"], d);
    expect(d.sortis()).toEqual(["a.mid", "b.mid", "c.mid", "tout.mid"]);
    expect(await hauteurs(d.lire("a.mid"))).toEqual([61, 63]);
    expect(await hauteurs(d.lire("c.mid"))).toEqual([68, 70, 72]);
    expect(await hauteurs(d.lire("tout.mid"))).toEqual([61, 63, 65, 68, 70, 72]);
    expect(r.journal("f").split("\n")).toHaveLength(3);
    expect(r.journal("u")).toContain("3/3  c.mid");
    expect(d.dits.clotures).toEqual(["acheve"]);
  });

  it("« SILENCE » ET « FIN DE PASSE » PLACENT LES PASSES dans le fichier unique, en MIDI et en séquence", async () => {
    const d = disque(TROIS);
    await mener([deMidi(), n("q", "midi-vers-sequence"), fin("u", "midi-", true, { Nom: "colles" }), fin("v", "midi-", true, { Nom: "mesures", "Fin de passe": "mesure", Silence: 1 }),
      fin("w", "sequence-", true, { Nom: "suite", Silence: 1 })], ["d > u", "d > v", "d > q", "q > w"], d);
    const instants = async (nom: string) => (await lireMidi(new File([d.lire(nom) as BlobPart], nom))).notes.map((x) => Number(x.debut.toFixed(3))).sort((a, b) => a - b);
    // Deux noires, une noire, trois noires : des passes de 1 s, 0,5 s et 1,5 s, ou d'une mesure de 2 s.
    expect(await instants("colles.mid")).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    expect(await instants("mesures.mid")).toEqual([0, 0.5, 3, 6, 6.5, 7]);
    expect(await instants("suite.mid")).toEqual([0, 0.5, 2, 3.5, 4, 4.5]);
  });

  it("CHAQUE DÉBUT NE LIT QUE SON TYPE dans un dossier qui en mêle plusieurs, un `.wave` et un `.aif` avec les sons", async () => {
    // Un vrai AIFF, écrit par libsndfile : huit trames stéréo à 44,1 kHz (`audio/aiff.test.ts`).
    const aif = new Uint8Array(Buffer.from("Rk9STQAAAE5BSUZGQ09NTQAAABIAAgAAAAgAEEAOrEQAAAAAAABTU05EAAAAKAAAAAAAAAAAAAAAZAAB/zj//wEsQAD+cMAAAfR///2ogAACvDA5/OA=", "base64"));
    const sons = { [`${ENTREE}\\a.wav`]: await son(440), [`${ENTREE}\\b.wave`]: await son(660), [`${ENTREE}\\c.aif`]: aif };
    const mele = { ...TROIS, ...sons, [`${ENTREE}\\notes.txt`]: new Uint8Array([1]) };
    const d = disque(mele);
    await mener([deMidi(), fin("f", "midi-")], ["d > f"], d);
    expect(d.sortis()).toEqual(["a.mid", "b.mid", "c.mid"]);
    const e = disque(mele);
    await mener([n("d", "boucle-collection-debut", { Dossier: ENTREE }), fin("f", "")], ["d > f"], e);
    expect(e.sortis()).toEqual(["a.wav", "b.wav", "c.wav"]);
    expect(dureeWav(e.lire("c.wav"))).toBeCloseTo(8 / 44100, 9);
  });

  it("LE DERNIER FICHIER ILLISIBLE n'emporte ni le journal, ni le fichier des autres", async () => {
    const d = disque({ ...TROIS, [`${ENTREE}\\c.mid`]: new Uint8Array([1, 2, 3]) });
    const r = await mener([deMidi(), fin("f", "midi-"), fin("u", "midi-", true)], ["d > f", "d > u"], d);
    expect(d.sortis()).toEqual(["a.mid", "b.mid", "compilation.mid"]);
    expect(await hauteurs(d.lire("compilation.mid"))).toEqual([60, 62, 64]);
    expect(r.journal("f")).toMatch(/3\/3 {2}c\.mid {2}— non écrit : la passe a échoué en amont/);
    expect(r.journal("u")).toMatch(/3\/3 {2}c\.mid {2}— non joint : la passe a échoué en amont/);
    expect(r.statut("d")).toBe("erreur");
    expect(r.message("d")).toBe("3/3 · c.mid\nMIDI illisible");
    const e = disque({ [`${ENTREE}\\c.mid`]: new Uint8Array([1, 2, 3]), [`${ENTREE}\\d.musicxml`]: new TextEncoder().encode("<rien/>") });
    const s = await mener([deSequences(), fin("f", "sequence-")], ["d > f"], e);
    expect([e.sortis(), s.statut("d"), s.journal("f").split("\n").length]).toEqual([[], "erreur", 2]);
    expect(s.message("d")).toContain("2/2 · d.musicxml\n");
    // LE DÉBUT DE SÉQUENCES DIT LA MÊME CHOSE que celui de MIDI d'un même fichier, et ses fins aussi.
    const g = disque({ ...TROIS, [`${ENTREE}\\c.mid`]: new Uint8Array([1, 2, 3]) });
    const t = await mener([deSequences(), fin("f", "sequence-"), fin("u", "sequence-", true)], ["d > f", "d > u"], g);
    expect([g.sortis(), t.statut("d"), t.message("d")]).toEqual([["a.mid", "b.mid", "compilation.mid"], "erreur", "3/3 · c.mid\nMIDI illisible"]);
    expect(await hauteurs(g.lire("compilation.mid"))).toEqual([60, 62, 64]);
    expect(t.journal("f")).toMatch(/3\/3 {2}c\.mid {2}— non écrit : la passe a échoué en amont/);
    expect(t.journal("u")).toMatch(/3\/3 {2}c\.mid {2}— non joint : la passe a échoué en amont/);
  });

  it("LE DOSSIER D'ENTRÉE NE REÇOIT RIEN, et un fichier existant reste en place sans « Écraser »", async () => {
    const d = disque({ ...TROIS, [`${SORTIE}\\b.mid`]: midi([1]) });
    const r = await mener([deMidi(), monter("t", 1), fin("f", "midi-"), fin("g", "midi-", false, { "Dossier sortie": ENTREE, "Si le fichier existe": "ecraser" })], ["d > t", "t > f", "t > g"], d);
    expect(await hauteurs(d.lire("b.mid"))).toEqual([1]);
    expect(r.journal("f")).toContain("déjà dans le dossier de sortie : b.mid");
    expect(await hauteurs(d.fichiers.get(`${ENTREE}\\a.mid`)!)).toEqual([60, 62]);
    expect(r.journal("g")).toContain("le dossier de sortie est celui d'entrée");
    const e = disque({ ...TROIS, [`${SORTIE}\\b.mid`]: midi([1]) });
    await mener([deMidi(), fin("f", "midi-", false, { "Si le fichier existe": "ecraser", Suffixe: "" })], ["d > f"], e);
    expect(await hauteurs(e.lire("b.mid"))).toEqual([64]);
  });
});

describe("un dossier de pièces lues en séquences", () => {
  it("MIDI ET MUSICXML SE LISENT ENSEMBLE, et deux sources de même nom ne s'écrasent pas", async () => {
    const d = disque({ [`${ENTREE}\\a.mid`]: midi([60], [48]), [`${ENTREE}\\a.musicxml`]: partition(72), [`${ENTREE}\\b.musicxml`]: partition(74) });
    const r = await mener([deSequences(), hausser("t", 1), fin("f", "sequence-", false, { "Si le fichier existe": "ecraser" })], ["d > t", "t > f"], d);
    expect(d.sortis()).toEqual(["a.mid", "b.mid"]);
    expect(parVoix(d.lire("a.mid"))).toEqual([[61], [49]]);
    expect(await hauteurs(d.lire("b.mid"))).toEqual([75]);
    expect(r.journal("f")).toContain("déjà écrit par ce lot : a.mid");
  });

  it("LA PARTITION S'ÉCRIT EN MUSICXML, par fichier et en un seul, les voix continuées", async () => {
    const d = disque({ [`${ENTREE}\\a.mid`]: midi([60], [48]), [`${ENTREE}\\b.mid`]: midi([62], [50]), [`${SORTIE}\\b.musicxml`]: partition(1) });
    const r = await mener([deSequences(), fin("f", "sequence-", false, { Format: "musicxml" }), fin("u", "sequence-", true, { Format: "musicxml", Nom: "recueil" })], ["d > f", "d > u"], d);
    expect(d.sortis()).toEqual(["a.musicxml", "b.musicxml", "recueil.musicxml"]);
    // UN MUSICXML DÉJÀ LÀ SE VOIT, alors que la liste par défaut du pont ne le porte pas.
    expect(r.journal("f")).toContain("déjà dans le dossier de sortie : b.musicxml");
    const lue = await lirePartitionSource({ texte: new TextDecoder().decode(d.lire("recueil.musicxml")), nom: "r.musicxml" }, 0);
    if (!lue.ok) throw new Error(lue.message);
    const voix = (v: number) => lue.sequence.notes.filter((x) => (x.voix ?? 0) === v).map((x) => x.note);
    expect([voix(0), voix(1)]).toEqual([[60, 62], [48, 50]]);
  });
});

describe("un lot change de type en route", () => {
  it("UN DOSSIER DE MIDI SORT EN DOSSIER DE SONS, et en un seul WAV", async () => {
    const d = disque(TROIS);
    await mener([deMidi(), n("s", "poly-synth", { Release: 0.1 }), fin("f", ""), fin("u", "", true)], ["d > s", "s > f", "s > u"], d);
    expect(d.sortis()).toEqual(["a.wav", "b.wav", "c.wav", "compilation.wav"]);
    const [a, b, c] = ["a.wav", "b.wav", "c.wav"].map((x) => dureeWav(d.lire(x)));
    expect(c).toBeGreaterThan(b);
    expect(dureeWav(d.lire("compilation.wav"))).toBeCloseTo(a + b + c, 2);
  });

  it("UN DOSSIER DE SONS SORT EN DOSSIER DE MIDI, une hauteur par son", async () => {
    const d = disque({ [`${ENTREE}\\la.wav`]: await son(440), [`${ENTREE}\\mi.wav`]: await son(329.63) });
    await mener([n("d", "boucle-collection-debut", { Dossier: ENTREE }), n("h", "suiveur-hauteur", { "Hauteur min": 55, "Hauteur max": 1760 }),
      n("o", "decoupage-objets", { Critère: "Silences", "Durée min": 100 }), n("z", "zones-vers-midi", { "Source de hauteur": "courbe" }),
      fin("f", "midi-")], ["d > h", "d > o", "o > z", "h > z", "z > f"], d);
    expect(d.sortis()).toEqual(["la.mid", "mi.mid"]);
    expect([await hauteurs(d.lire("la.mid")), await hauteurs(d.lire("mi.mid"))]).toEqual([[69], [64]]);
  });
});

describe("un lot par nombre", () => {
  const cantor = (graine: number) => n("g", "rythme-cantor", { "Partie retirée": "random", Graine: graine });
  const contenus = (d: Disque) => d.sortis().map((x) => Buffer.from(d.lire(x)).toString("base64"));
  const generer = async (graine: number, r = {}) => {
    const d = disque();
    await mener([parNombre(3, r), cantor(graine), fin("f", "midi-")], ["g > f"], d);
    return { noms: d.sortis(), octets: contenus(d) };
  };

  it("LE GÉNÉRATEUR SANS ENTRÉE EST REFAIT À CHAQUE PIÈCE, et la même graine refait la même collection", async () => {
    const a = await generer(7);
    expect(a.noms).toEqual(["piece-001.mid", "piece-002.mid", "piece-003.mid"]);
    expect(new Set(a.octets).size).toBe(3);
    expect((await generer(7)).octets).toEqual(a.octets);
    expect((await generer(8)).octets).not.toEqual(a.octets);
  });

  it("« IDENTIQUES » REDONNE LA MÊME PIÈCE, et le préfixe nomme, point compris", async () => {
    const a = await generer(7, { Graines: "Identiques", Préfixe: "v1.2" });
    expect(a.noms).toEqual(["v1.2-001.mid", "v1.2-002.mid", "v1.2-003.mid"]);
    expect(new Set(a.octets).size).toBe(1);
  });

  it("LE GÉNÉRATEUR RANGÉ DANS UN MÉTA EST REFAIT AUSSI, une boucle de graphe entre les deux ; et le lot se relance", async () => {
    const meta = {
      id: "meta:essai", nom: "Essai", entrees: [], sorties: [{ nom: "MIDI", type: "midi" }], mapEntrees: [], mapSorties: [{ noeudInterne: "g", portIndex: 1 }],
      sousNoeuds: [cantor(7)], sousAretes: [],
    } as unknown as MetaComposant;
    const d = disque();
    const r = await mener([parNombre(3), n("m", "meta:essai"), n("bd", "boucle-graphe-midi-debut", { Tours: 2 }), monter("t", 1), n("bf", "boucle-graphe-midi-fin-a"),
      fin("f", "midi-"), n("x", "sortie-texte")], ["m > bd", "bd > t", "t > bf", "bf > f", "d > x"], d, undefined, [meta]);
    const a = contenus(d);
    expect(new Set(a).size).toBe(3);
    for (const x of d.sortis()) d.fichiers.delete(`${SORTIE}\\${x}`);
    await r.relancer();
    expect(contenus(d)).toEqual(a);
    expect(r.journal("f").split("\n")).toHaveLength(3);
  });

  it("« RANG » REND LE NUMÉRO DE LA PIÈCE, à partir de un", async () => {
    const d = disque();
    const r = await mener([parNombre(2), n("x", "sortie-texte"), cantor(1), fin("f", "midi-")], ["d > x", "g > f"], d);
    expect(r.journal("d")).toBe("2");
    expect(r.message("d")).toContain("2/2 · piece-002");
  });

  it("IL SE REFERME PAR LES TROIS TYPES À LA FOIS, dans le même dossier", async () => {
    const d = disque();
    await mener([parNombre(2), n("g", "rythme-cantor", { Graine: 3 }), n("q", "midi-vers-sequence"), n("s", "poly-synth", { Release: 0.1 }),
      fin("fm", "midi-"), fin("fs", "sequence-", false, { Format: "musicxml" }), fin("fa", ""), fin("um", "midi-", true), fin("us", "sequence-", true, { Nom: "suite" }), fin("ua", "", true)],
    ["g > q", "g > s", "g > fm", "q > fs", "s > fa", "g > um", "q > us", "s > ua"], d);
    expect(d.sortis()).toEqual(["compilation.mid", "compilation.wav", "piece-001.mid", "piece-001.musicxml", "piece-001.wav",
      "piece-002.mid", "piece-002.musicxml", "piece-002.wav", "suite.mid"]);
  });
});

describe("des boucles dans un lot, types mêlés", () => {
  const DEUX_VOIX = { [`${ENTREE}\\a.mid`]: midi([60], [48]), [`${ENTREE}\\b.mid`]: midi([62], [50], [38]) };

  it("UNE BOUCLE PAR VOIX : la fin attend la dernière voix, et le fichier les porte toutes", async () => {
    const d = disque(DEUX_VOIX);
    const r = await mener([deSequences(), n("vd", "boucle-voix-debut"), hausser("t", 1), n("vf", "boucle-voix-fin"), n("s", "rendu-sequence"),
      fin("f", "sequence-"), fin("u", "sequence-", true), fin("m", "midi-", false, { Suffixe: "-m" }), fin("a", "")],
    ["d > vd", "vd > t", "t > vf", "vf > f", "vf > u", "vf > s", "s > a"], d);
    expect(parVoix(d.lire("a.mid"))).toEqual([[61], [49]]);
    expect(parVoix(d.lire("b.mid"))).toEqual([[63], [51], [39]]);
    expect(parVoix(d.lire("compilation.mid"))).toEqual([[61, 63], [49, 51], [39]]);
    expect(r.journal("f").split("\n"), "une ligne par fichier, et non par voix").toHaveLength(2);
    expect(d.sortis()).toContain("b.wav");
  });

  it("UNE BOUCLE DE GRAPHE MIDI, puis de séquences, dans un lot MIDI", async () => {
    const d = disque(TROIS);
    await mener([deMidi(), n("bd", "boucle-graphe-midi-debut", { Tours: 3 }), monter("t", 2), n("bf", "boucle-graphe-midi-fin-b"),
      n("q", "midi-vers-sequence"), n("sd", "boucle-graphe-sequence-debut", { Tours: 2 }), hausser("h", 12), n("sf", "boucle-graphe-sequence-fin-a"),
      fin("f", "midi-"), fin("g", "sequence-", false, { Suffixe: "-suite" })],
    ["d > bd", "bd > t", "t > bf", "bf > f", "bf > q", "q > sd", "sd > h", "h > sf", "sf > g"], d);
    expect(await hauteurs(d.lire("b.mid"))).toEqual([70]);
    expect(await hauteurs(d.lire("b-suite.mid"))).toEqual([82, 94]);
    expect(await hauteurs(d.lire("a-suite.mid"))).toEqual([78, 80, 90, 92]);
  });

  it("TROIS ÉTAGES : le lot, la boucle par voix, la boucle de graphe au fond", async () => {
    const d = disque(DEUX_VOIX);
    await mener([deSequences(), n("vd", "boucle-voix-debut"), n("sd", "boucle-graphe-sequence-debut", { Tours: 2 }), hausser("h", 1),
      n("sf", "boucle-graphe-sequence-fin-a"), n("vf", "boucle-voix-fin"), fin("f", "sequence-")],
    ["d > vd", "vd > sd", "sd > h", "h > sf", "sf > vf", "vf > f"], d);
    expect(parVoix(d.lire("a.mid"))).toEqual([[61, 62], [49, 50]]);
    expect(parVoix(d.lire("b.mid"))).toEqual([[63, 64], [51, 52], [39, 40]]);
  });

  it("UNE BOUCLE PAR CRÉNEAU DANS UN LOT PAR NOMBRE : chaque pièce porte tous ses créneaux", async () => {
    const d = disque();
    const r = await mener([parNombre(2), n("cd", "boucle-creneau-debut", { Créneaux: 3 }), n("cf", "boucle-creneau-fin"), fin("f", "sequence-"), fin("u", "sequence-", true)],
      ["cd > cf", "cf > f", "cf > u"], d);
    expect(d.sortis()).toEqual(["compilation.mid", "piece-001.mid", "piece-002.mid"]);
    expect(await hauteurs(d.lire("piece-001.mid"))).toHaveLength(3);
    expect(await hauteurs(d.lire("compilation.mid"))).toHaveLength(6);
    expect(r.journal("f").split("\n")).toHaveLength(2);
  });

  it("UNE FIN QUI NE DÉPEND PAS DE LA BOUCLE N'ATTEND PAS : elle n'aurait pas de seconde passe", async () => {
    const d = disque(DEUX_VOIX);
    await mener([deSequences(), n("vd", "boucle-voix-debut"), n("vf", "boucle-voix-fin"), fin("f", "sequence-"), hausser("h", 2), fin("g", "sequence-", false, { Suffixe: "-direct" })],
      ["d > vd", "vd > vf", "vf > f", "d > h", "h > g"], d);
    expect(d.sortis()).toEqual(["a-direct.mid", "a.mid", "b-direct.mid", "b.mid"]);
  });
});

// GROUPER EN OUTIL NE CHANGE PAS CE QUE LE GRAPHE ÉCRIT. Le plan du lot se faisait sur les nœuds du
// canevas, où un outil n'est qu'un nœud : un début rangé dedans ne menait rien, et son dossier n'était
// pas lu. Le groupement est celui de l'application, et chaque graphe se compare à lui-même avant.
describe("un début rangé dans un outil", () => {
  type Cas = [NoeudG[], string[], Record<string, Uint8Array>];
  /** Groupe comme « Grouper en outil », une sélection après l'autre : la suivante peut prendre l'outil d'avant. */
  function grouper(noeuds: NoeudG[], cables: string[], selections: string[][]) {
    let k = 0;
    return selections.reduce((g, s, i) => {
      const m = creerMeta(`meta:${i + 1}`, `outil${i + 1}`, "Outil", new Set(s), g.noeuds, g.aretes,
        (f) => [...toutesLesFiches, ...g.metas].find((x) => x.id === f) as never, () => `a${k++}`);
      return { noeuds: m.nouveauxNoeuds, aretes: m.nouvellesAretes, metas: [...g.metas, m.meta] };
    }, { noeuds, aretes: relier(noeuds, cables), metas: [] as MetaComposant[] });
  }
  const simple: Cas = [[deMidi(), monter("t", 1), fin("f", "midi-"), fin("u", "midi-", true)], ["d > t", "t > f", "t > u"], TROIS];
  const voix: Cas = [[deSequences(), n("vd", "boucle-voix-debut"), hausser("t", 1), n("vf", "boucle-voix-fin"), fin("f", "sequence-")],
    ["d > vd", "vd > t", "t > vf", "vf > f"], { [`${ENTREE}\\a.mid`]: midi([60], [48]), [`${ENTREE}\\b.mid`]: midi([62], [50], [38]) }];
  const nombre: Cas = [[parNombre(3), n("g", "rythme-cantor", { "Partie retirée": "random", Graine: 7 }), fin("f", "midi-")], ["g > f"], {}];

  it.each<[string, Cas, string[][]]>([
    ["LE DÉBUT SEUL", simple, [["d"]]],
    ["la chaîne et les fins, le début dehors", simple, [["t", "f", "u"]]],
    ["LE LOT ENTIER", simple, [["d", "t", "f", "u"]]],
    ["le début dans un outil, les fins dans un autre", simple, [["d"], ["t", "f", "u"]]],
    ["UN OUTIL DANS UN OUTIL", simple, [["d"], ["outil1", "t"]]],
    ["le lot entier, une boucle par voix dedans", voix, [["d", "vd", "t", "vf", "f"]]],
    ["un début par nombre, seul", nombre, [["d"]]],
  ])("%s : les mêmes fichiers que sans outil, au second lancement aussi", async (_quoi, [noeuds, cables, entrees], selections) => {
    const ecrits = (d: Disque) => d.sortis().map((x) => [x, Buffer.from(d.lire(x)).toString("base64")]);
    const [plat, outille, g] = [disque(entrees), disque(entrees), grouper(noeuds, cables, selections)];
    await mener(noeuds, cables, plat);
    expect(plat.sortis().length).toBeGreaterThan(1);
    const r = await mener(g.noeuds, g, outille, undefined, g.metas);
    expect(ecrits(outille)).toEqual(ecrits(plat));
    for (const x of outille.sortis()) outille.fichiers.delete(`${SORTIE}\\${x}`);
    await r.relancer();
    expect(ecrits(outille)).toEqual(ecrits(plat));
  });
});

describe("ce qu'un lot refuse ou interrompt", () => {
  it("DEUX DÉBUTS : le premier mène le lot, et le second le dit au lieu de rendre le fichier de l'autre", async () => {
    const d = disque({ ...TROIS, "C:\\autre\\a.mid": midi([1]) });
    const r = await mener([deMidi(), deMidi("e", { Dossier: "C:\\autre" }), fin("f", "midi-"), fin("g", "midi-", false, { Suffixe: "-g" })], ["d > f", "e > g"], d);
    expect(d.sortis()).toEqual(["a.mid", "b.mid", "c.mid"]);
    expect(r.statut("e")).toBe("erreur");
    expect(r.message("e")).toContain("mène ce lot");
  });

  it("DEUX FINS QUI VISENT LE MÊME FICHIER : la première l'écrit, la seconde le dit", async () => {
    const d = disque(TROIS);
    const r = await mener([deMidi(), n("q", "midi-vers-sequence"), hausser("h", 12), fin("u", "midi-", true, { "Si le fichier existe": "ecraser" }), fin("v", "sequence-", true, { "Si le fichier existe": "ecraser" })],
      ["d > u", "d > q", "q > h", "h > v"], d);
    expect(d.sortis()).toEqual(["compilation.mid"]);
    expect(await hauteurs(d.lire("compilation.mid"))).toEqual([60, 62, 64, 67, 69, 71]);
    expect(r.journal("v").split("\n").filter((l) => l.includes("déjà écrit par ce lot : compilation.mid"))).toHaveLength(3);
  });

  it("« ARRÊTER » laisse ce qui a été joint sous le nom de travail, et la cible intacte", async () => {
    const d = disque({ ...TROIS, [`${SORTIE}\\compilation.mid`]: midi([1]) });
    await mener([deMidi(), fin("f", "midi-"), fin("u", "midi-", true, { "Si le fichier existe": "ecraser" })], ["d > f", "d > u"], d,
      (arreter) => { d.surEcriture.f = (c) => { if (c.endsWith("\\b.mid")) arreter(); }; });
    expect(d.sortis()).not.toContain("c.mid");
    expect(await hauteurs(d.lire("compilation.mid"))).toEqual([1]);
    expect((await hauteurs(d.lire("compilation.attic-lot.mid"))).slice(0, 2)).toEqual([60, 62]);
    expect(d.dits.clotures).toEqual(["arrete"]);
  });

  it("UN DOSSIER SANS FICHIER DE CE TYPE LE DIT, et n'écrit rien", async () => {
    const d = disque({ [`${ENTREE}\\a.wav`]: await son(440) });
    await mener([deMidi(), fin("f", "midi-")], ["d > f"], d);
    expect(d.sortis()).toEqual([]);
  });
});

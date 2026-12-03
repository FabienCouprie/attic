// plugins/separateur-midi-canaux.test.ts — « Séparateur MIDI par canal » : un canal par sortie, à ses instants.
//
// Lot 4 du plan du mélangeur MIDI, décision 3 de Fabien du 2026-12-03 (« Option B »). Ce que ce fichier
// garde :
// - la somme des notes des seize sorties vaut celle du fichier ;
// - chaque note sort par la sortie de son canal, le canal 10 par « Canal 10 » ;
// - les instants sont gardés quand plusieurs canaux partagent une piste (format 0), ce que
//   `filtrerCanauxMidi` ne faisait pas ;
// - ce qui n'est d'aucun canal suit chaque sortie, ce qui est d'un autre canal n'y entre pas ;
// - un canal sans note sort vide ;
// - un mélange de trois entrées en « Automatique » ressort entrée par entrée ;
// - le message, et les refus.
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { fiches } from "./separateur-midi-canaux";
import { fiches as fichesDuMelangeur } from "./melangeur-midi";
import { analyserMidi } from "../audio/midi";
import { ctxDEssai } from "../core/contexte-essai";

const fiche = fiches.find((f) => f.id === "separateur-midi-canaux")!;
const melangeur = fichesDuMelangeur.find((f) => f.id === "melangeur-midi")!;

type Note = { canal: number; hauteur: number; debut: number; duree: number; velocite?: number };
type Autre = { tick: number; e: Record<string, unknown> };

/** Un fichier d'une piste, à 480 ticks par noire, ses notes et ses autres événements à leur tick. */
function fichier(notes: Note[], autres: Autre[] = [], format: 0 | 1 = 0, microsecondes = 500_000): Uint8Array {
  const evts: { tick: number; rang: number; e: Record<string, unknown> }[] = [
    { tick: 0, rang: 0, e: { meta: true, type: "setTempo", microsecondsPerBeat: microsecondes } },
    ...autres.map(({ tick, e }) => ({ tick, rang: 0, e })),
  ];
  for (const n of notes) {
    evts.push({ tick: n.debut, rang: 2, e: { type: "noteOn", channel: n.canal, noteNumber: n.hauteur, velocity: n.velocite ?? 90 } });
    evts.push({ tick: n.debut + n.duree, rang: 1, e: { type: "noteOff", channel: n.canal, noteNumber: n.hauteur, velocity: 0 } });
  }
  evts.sort((a, b) => a.tick - b.tick || a.rang - b.rang);
  let avant = 0;
  const piste: unknown[] = evts.map(({ tick, e }) => {
    const deltaTime = tick - avant;
    avant = tick;
    return { deltaTime, ...e };
  });
  piste.push({ deltaTime: 0, meta: true, type: "endOfTrack" });
  return new Uint8Array(writeMidi({ header: { format, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
}

const enFichier = (octets: Uint8Array, nom = "partie.mid") => new File([octets as BlobPart], nom, { type: "audio/midi" });

async function lancer(entree: unknown) {
  return fiche.executer(ctxDEssai([entree], {}, { ficheId: "separateur-midi-canaux" }) as never) as
    Promise<{ valeurs: (File | null)[]; message?: string; erreur?: boolean }>;
}

const octetsDe = async (v: unknown) => new Uint8Array(await (v as File).arrayBuffer());
/** Les notes d'un fichier, en secondes, rangées par début puis par hauteur. */
const notesDe = async (v: unknown) => analyserMidi(parseMidi(await octetsDe(v)) as never).notes
  .map((n) => ({ canal: n.canal, note: n.note, velocite: n.velocite, debut: n.debut, fin: n.fin }))
  .sort((a, b) => a.debut - b.debut || a.note - b.note);

/** Trois canaux entrelacés dans une seule piste, la batterie comprise. */
const ENTRELACE: Note[] = [
  { canal: 0, hauteur: 60, debut: 0, duree: 480 }, { canal: 1, hauteur: 48, debut: 480, duree: 480 },
  { canal: 0, hauteur: 62, debut: 960, duree: 480 }, { canal: 9, hauteur: 36, debut: 240, duree: 120 },
  { canal: 1, hauteur: 50, debut: 1440, duree: 960 }, { canal: 9, hauteur: 38, debut: 1200, duree: 120 },
];

describe("le séparateur MIDI par canal", () => {
  it("déclare une entrée MIDI, seize sorties « Canal 1 » à « Canal 16 », deux montrées, et aucun réglage", () => {
    expect(fiche.entrees.map((e) => [e.nom, e.type])).toEqual([["MIDI", "midi"]]);
    expect(fiche.sorties.map((s) => s.nom)).toEqual(Array.from({ length: 16 }, (_, i) => `Canal ${i + 1}`));
    expect(fiche.sorties.every((s) => s.type === "midi")).toBe(true);
    expect(fiche.sortiesExtensibles).toEqual({ min: 1, defaut: 2 });
    expect(fiche.parametres).toEqual([]);
  });

  it("CHAQUE NOTE SORT PAR LE CANAL QUI LA PORTE, le 10 par « Canal 10 », et la somme est celle du fichier", async () => {
    const r = await lancer(enFichier(fichier(ENTRELACE)));
    expect(r.valeurs.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)).toEqual([0, 1, 9]);
    let somme = 0;
    for (const [i, v] of r.valeurs.entries()) {
      if (!v) continue;
      const notes = await notesDe(v);
      expect(new Set(notes.map((n) => n.canal))).toEqual(new Set([i]));
      somme += notes.length;
    }
    expect(somme).toBe(ENTRELACE.length);
    expect(r.valeurs[9]!.name).toBe("partie-c10.mid");
  });

  it("LES INSTANTS SONT GARDÉS quand les canaux partagent une piste : chaque note à son début et à sa fin", async () => {
    const source = await notesDe(enFichier(fichier(ENTRELACE)));
    const r = await lancer(enFichier(fichier(ENTRELACE)));
    for (const c of [0, 1, 9]) expect(await notesDe(r.valeurs[c])).toEqual(source.filter((n) => n.canal === c));
    // Et dans un fichier de format 1 à une piste par canal, de même.
    const pistes = [0, 1, 9].map((c) => fichier(ENTRELACE.filter((n) => n.canal === c)));
    const unParCanal = parseMidi(fichier([]));
    unParCanal.tracks = pistes.map((o) => parseMidi(o).tracks[0]);
    unParCanal.header = { format: 1, numTracks: 3, ticksPerBeat: 480 };
    const r1 = await lancer(enFichier(new Uint8Array(writeMidi(unParCanal as never))));
    for (const c of [0, 1, 9]) expect(await notesDe(r1.valeurs[c])).toEqual(source.filter((n) => n.canal === c));
  });

  it("CE QUI N'EST D'AUCUN CANAL SUIT CHAQUE SORTIE ; ce qui est d'un autre canal n'y entre pas", async () => {
    const autres: Autre[] = [
      { tick: 0, e: { meta: true, type: "timeSignature", numerator: 3, denominator: 4, metronome: 24, thirtyseconds: 8 } },
      { tick: 0, e: { meta: true, type: "keySignature", key: -2, scale: 1 } },
      { tick: 0, e: { meta: true, type: "trackName", text: "Arrangement" } },
      { tick: 0, e: { type: "sysEx", data: [0x7e, 0x7f, 0x09, 0x01, 0xf7] } },
      { tick: 720, e: { meta: true, type: "setTempo", microsecondsPerBeat: 400_000 } },
      { tick: 0, e: { type: "programChange", channel: 0, programNumber: 40 } },
      { tick: 0, e: { type: "programChange", channel: 1, programNumber: 32 } },
      { tick: 600, e: { type: "controller", channel: 1, controllerType: 7, value: 50 } },
      { tick: 600, e: { type: "pitchBend", channel: 1, value: 1000 } },
      { tick: 600, e: { type: "channelAftertouch", channel: 1, amount: 40 } },
      { tick: 600, e: { type: "controller", channel: 0, controllerType: 10, value: 20 } },
    ];
    const r = await lancer(enFichier(fichier(ENTRELACE, autres)));
    const evenements = async (v: unknown) => {
      const lus: string[] = [];
      for (const piste of parseMidi(await octetsDe(v)).tracks) {
        let tick = 0;
        for (const e of piste as unknown as Record<string, unknown>[]) {
          tick += e.deltaTime as number;
          if (e.type !== "noteOn" && e.type !== "noteOff") lus.push(`${tick}:${e.type}${typeof e.channel === "number" ? `@${e.channel}` : ""}`);
        }
      }
      return lus;
    };
    const communs = ["0:setTempo", "0:timeSignature", "0:keySignature", "0:trackName", "0:sysEx", "720:setTempo"];
    const canal1 = await evenements(r.valeurs[0]);
    expect(canal1).toEqual(expect.arrayContaining([...communs, "0:programChange@0", "600:controller@0"]));
    expect(canal1.filter((e) => e.endsWith("@1"))).toEqual([]);
    const canal2 = await evenements(r.valeurs[1]);
    expect(canal2).toEqual(expect.arrayContaining([...communs, "0:programChange@1", "600:controller@1", "600:pitchBend@1", "600:channelAftertouch@1"]));
    expect(canal2.filter((e) => e.endsWith("@0"))).toEqual([]);
    // La résolution et le format sont gardés.
    expect(parseMidi(await octetsDe(r.valeurs[1])).header).toEqual({ format: 0, numTracks: 1, ticksPerBeat: 480 });
  });

  it("UN CANAL SANS NOTE SORT VIDE, même avec des contrôleurs et un changement de programme", async () => {
    const autres: Autre[] = [
      { tick: 0, e: { type: "programChange", channel: 4, programNumber: 10 } },
      { tick: 0, e: { type: "controller", channel: 4, controllerType: 7, value: 90 } },
    ];
    const r = await lancer(enFichier(fichier(ENTRELACE, autres)));
    expect(r.valeurs[4]).toBeNull();
    expect(r.valeurs.filter(Boolean)).toHaveLength(3);
  });

  it("UN MÉLANGE DE TROIS ENTRÉES EN « AUTOMATIQUE » RESSORT ENTRÉE PAR ENTRÉE, la batterie par « Canal 10 »", async () => {
    const entrees = [
      fichier([{ canal: 0, hauteur: 72, debut: 0, duree: 240 }, { canal: 0, hauteur: 74, debut: 480, duree: 240 }]),
      fichier([{ canal: 0, hauteur: 48, debut: 0, duree: 960 }, { canal: 0, hauteur: 43, debut: 960, duree: 960 }]),
      fichier([{ canal: 9, hauteur: 36, debut: 0, duree: 60 }, { canal: 9, hauteur: 42, debut: 240, duree: 60 }], [], 0, 600_000),
    ].map((o) => enFichier(o));
    const mele = await melangeur.executer(ctxDEssai(entrees, {}, { ficheId: "melangeur-midi" }) as never) as { valeurs: unknown[] };
    const r = await lancer(mele.valeurs[0]);
    expect(r.valeurs.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)).toEqual([0, 1, 9]);
    for (const [k, sortie] of [[0, 0], [1, 1], [2, 9]] as const) {
      const recu = await notesDe(entrees[k]);
      const rendu = await notesDe(r.valeurs[sortie]);
      expect(rendu.map((n) => [n.note, n.velocite])).toEqual(recu.map((n) => [n.note, n.velocite]));
      // L'entrée 3, à un autre tempo, a été convertie au tick le plus proche.
      for (const [i, n] of rendu.entries()) {
        expect(Math.abs(n.debut - recu[i].debut)).toBeLessThan(2e-3);
        expect(Math.abs(n.fin - recu[i].fin)).toBeLessThan(2e-3);
      }
    }
  });

  it("dit les notes de chaque canal, dans les deux langues, et refuse sans entrée, sans note ou devant un fichier illisible", async () => {
    expect((await lancer(enFichier(fichier(ENTRELACE)))).message).toBe("6 notes · 3 canaux · c1·2 c2·2 c10·2");
    const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      value: { getItem: (c: string) => (c === "attic-lang" ? "en" : null), setItem: () => {} }, configurable: true, writable: true,
    });
    try {
      expect((await lancer(enFichier(fichier([{ canal: 3, hauteur: 60, debut: 0, duree: 480 }])))).message).toBe("1 note · 1 channel · c4·1");
      expect((await lancer(enFichier(new Uint8Array([1, 2, 3])))).message).toBe("The MIDI file cannot be read.");
    } finally {
      if (avant) Object.defineProperty(globalThis, "localStorage", avant);
      else delete (globalThis as unknown as Record<string, unknown>).localStorage;
    }
    for (const entree of [null, enFichier(fichier([])), enFichier(new Uint8Array([1, 2, 3]))]) {
      const r = await lancer(entree);
      expect(r.erreur).toBe(true);
      expect(r.valeurs).toEqual(Array.from({ length: 16 }, () => null));
    }
  });
});

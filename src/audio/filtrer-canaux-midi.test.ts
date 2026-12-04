// audio/filtrer-canaux-midi.test.ts — `filtrerCanauxMidi` garde l'instant de chaque événement gardé.
//
// DÉCISION DE FABIEN DU 2026-12-04 (« Oui, corrige-le ») : le délai d'un événement écarté passe au suivant
// gardé, comme dans le séparateur MIDI par canal. Avant, tout ce qui suivait dans la piste avançait, ce qui
// n'était sans effet qu'avec une piste par canal. CE QUE CE FICHIER GARDE :
// - dans un fichier de format 0 à canaux entrelacés, chaque note gardée est à son tick, pour tout choix de
//   canaux, sur des fichiers tirés au hasard ;
// - le tempo, la mesure et les textes restent à leur tick dans chaque partie ;
// - la fin de piste ne reprend pas le délai écarté : une piste vidée finit où finit ce qu'elle garde ;
// - un fichier à une piste par canal ressort identique à l'octet à ce que rendait le filtre d'avant ;
// - le répartiteur MIDI, en « Automatique » sur un fichier de format 0, rend chaque partie à ses instants.
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { filtrerCanauxMidi } from "./midi-montage";
import { fiches as fichesRepartiteur } from "../plugins/repartiteur-midi";
import { ctxDEssai } from "../core/contexte-essai";

type Evt = { deltaTime: number; type: string; channel?: number; [k: string]: unknown };
const TPM = 480;

/** Une piste écrite en ticks absolus, rendue en délais. */
function piste(evts: (Omit<Evt, "deltaTime"> & { tick: number })[]): Evt[] {
  const tries = [...evts].sort((a, b) => a.tick - b.tick);
  let avant = 0;
  const out = tries.map(({ tick, ...e }) => { const d = tick - avant; avant = tick; return { ...e, deltaTime: d } as Evt; });
  return [...out, { deltaTime: 0, meta: true, type: "endOfTrack" }];
}
const ecrire = (format: number, tracks: Evt[][]) =>
  new Uint8Array(writeMidi({ header: { format, numTracks: tracks.length, ticksPerBeat: TPM }, tracks } as never));

/** Chaque événement du fichier avec son tick absolu, piste par piste. */
function enTicks(bytes: Uint8Array): { piste: number; tick: number; e: Evt }[] {
  const out: { piste: number; tick: number; e: Evt }[] = [];
  (parseMidi(bytes).tracks as unknown as Evt[][]).forEach((p, i) => {
    let tick = 0;
    for (const e of p) { tick += e.deltaTime; out.push({ piste: i, tick, e }); }
  });
  return out;
}
const DE_CANAL = new Set(["noteOn", "noteOff", "programChange", "controller"]);
const cle = ({ piste: p, tick, e }: { piste: number; tick: number; e: Evt }) =>
  `${p}@${tick} ${e.type} c${e.channel ?? "-"} ${String(e.noteNumber ?? e.controllerType ?? e.programNumber ?? e.text ?? e.microsecondsPerBeat ?? "")}`;

/** LE FILTRE D'AVANT LE 2026-12-04, recopié tel quel : le témoin des fichiers à une piste par canal. */
function filtreDAvant(bytes: Uint8Array, canaux: number[]): Uint8Array {
  const midi = parseMidi(bytes);
  const set = new Set(canaux);
  const tracks = (midi.tracks as unknown as Evt[][]).map((p) => p.filter((e) => !DE_CANAL.has(e.type) || set.has(e.channel as number)));
  return new Uint8Array(writeMidi({ header: midi.header, tracks } as never));
}

/** Un générateur à graine, pour des fichiers variés et rejouables. */
function hasard(graine: number) {
  let s = Math.imul(graine, 2654435761) >>> 0;
  const h = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let i = 0; i < 5; i++) h();
  return h;
}

describe("filtrerCanauxMidi garde les instants", () => {
  it("FORMAT 0, deux canaux entrelacés : chaque note reste à son tick", () => {
    // Une noire chacun à tour de rôle : le canal 1 à 0 et 960, le canal 2 à 480 et 1440.
    const bytes = ecrire(0, [piste([
      { tick: 0, type: "setTempo", meta: true, microsecondsPerBeat: 500000 },
      ...[[0, 0, 60], [480, 1, 48], [960, 0, 62], [1440, 1, 50]].flatMap(([t, c, n]) => [
        { tick: t, type: "noteOn", channel: c, noteNumber: n, velocity: 100 },
        { tick: t + 480, type: "noteOff", channel: c, noteNumber: n, velocity: 0 },
      ]),
    ])]);
    const debuts = (b: Uint8Array) => enTicks(b).filter((x) => x.e.type === "noteOn").map((x) => x.tick);
    expect(debuts(filtrerCanauxMidi(bytes, [0]))).toEqual([0, 960]);
    expect(debuts(filtrerCanauxMidi(bytes, [1]))).toEqual([480, 1440]);
    // CE QUE RENDAIT LE FILTRE D'AVANT : chaque canal ramassé, ses deux notes à 0 et 480.
    expect(debuts(filtreDAvant(bytes, [0]))).toEqual([0, 480]);
    expect(debuts(filtreDAvant(bytes, [1]))).toEqual([0, 480]);
  });

  it("SUR DES FICHIERS TIRÉS AU HASARD, tout événement gardé reste à son tick, pour tout choix de canaux", () => {
    for (let graine = 1; graine <= 40; graine++) {
      const h = hasard(graine);
      const evts: (Omit<Evt, "deltaTime"> & { tick: number })[] = [{ tick: 0, type: "setTempo", meta: true, microsecondsPerBeat: 600000 }];
      const canaux = [0, 1, 2, 9].slice(0, 2 + Math.floor(h() * 3));
      for (let i = 0; i < 30; i++) {
        const c = canaux[Math.floor(h() * canaux.length)], t = Math.floor(h() * 40) * 120, n = 40 + Math.floor(h() * 40);
        evts.push({ tick: t, type: "noteOn", channel: c, noteNumber: n, velocity: 90 }, { tick: t + 120 + Math.floor(h() * 4) * 120, type: "noteOff", channel: c, noteNumber: n, velocity: 0 });
        if (h() < 0.2) evts.push({ tick: t, type: "controller", channel: c, controllerType: 7, value: 80 });
        if (h() < 0.1) evts.push({ tick: t, type: "marker", meta: true, text: `m${i}` });
      }
      const bytes = ecrire(0, [piste(evts)]);
      const source = enTicks(bytes);
      for (let masque = 1; masque < 1 << canaux.length; masque++) {
        const choix = canaux.filter((_, k) => masque & (1 << k));
        const attendus = source.filter((x) => x.e.type !== "endOfTrack" && (!DE_CANAL.has(x.e.type) || choix.includes(x.e.channel as number))).map(cle);
        const rendus = enTicks(filtrerCanauxMidi(bytes, choix)).filter((x) => x.e.type !== "endOfTrack").map(cle);
        expect(rendus, `graine ${graine}, canaux ${choix}`).toEqual(attendus);
      }
    }
  });

  it("LE TEMPO, LA MESURE ET LES TEXTES restent à leur tick dans chaque partie", () => {
    const bytes = ecrire(0, [piste([
      { tick: 0, type: "timeSignature", meta: true, numerator: 3, denominator: 4, metronome: 24, thirtyseconds: 8 },
      { tick: 0, type: "noteOn", channel: 1, noteNumber: 50, velocity: 90 },
      { tick: 960, type: "noteOff", channel: 1, noteNumber: 50, velocity: 0 },
      { tick: 960, type: "setTempo", meta: true, microsecondsPerBeat: 400000 },
      { tick: 1200, type: "text", meta: true, text: "pont" },
      { tick: 1440, type: "noteOn", channel: 0, noteNumber: 60, velocity: 90 },
      { tick: 1920, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
    ])]);
    const metas = enTicks(filtrerCanauxMidi(bytes, [0])).filter((x) => ["timeSignature", "setTempo", "text", "noteOn"].includes(x.e.type)).map((x) => `${x.e.type}@${x.tick}`);
    expect(metas).toEqual(["timeSignature@0", "setTempo@960", "text@1200", "noteOn@1440"]);
  });

  it("LA FIN DE PISTE NE REPREND PAS LE DÉLAI ÉCARTÉ : une piste vidée finit où finit ce qu'elle garde", () => {
    const bytes = ecrire(0, [piste([
      { tick: 0, type: "noteOn", channel: 0, noteNumber: 60, velocity: 90 },
      { tick: 480, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
      { tick: 480, type: "noteOn", channel: 1, noteNumber: 48, velocity: 90 },
      { tick: 3840, type: "noteOff", channel: 1, noteNumber: 48, velocity: 0 },
    ])]);
    const fin = (b: Uint8Array) => enTicks(b).find((x) => x.e.type === "endOfTrack")!.tick;
    expect(fin(filtrerCanauxMidi(bytes, [0]))).toBe(480);
    expect(fin(filtrerCanauxMidi(bytes, [1]))).toBe(3840);
  });

  it("UN FICHIER À UNE PISTE PAR CANAL ressort identique à l'octet à ce que rendait le filtre d'avant", () => {
    for (let graine = 1; graine <= 20; graine++) {
      const h = hasard(graine);
      const conducteur = piste([{ tick: 0, type: "setTempo", meta: true, microsecondsPerBeat: 500000 }, { tick: 0, type: "trackName", meta: true, text: "tempo" }]);
      const pistes = [0, 1, 2, 9].map((c) => piste([
        { tick: 0, type: "trackName", meta: true, text: `canal ${c + 1}` },
        { tick: 0, type: "programChange", channel: c, programNumber: Math.floor(h() * 100) },
        ...Array.from({ length: 12 }, (_, i) => i * 240 + Math.floor(h() * 2) * 120).flatMap((t) => [
          { tick: t, type: "noteOn", channel: c, noteNumber: 40 + Math.floor(h() * 40), velocity: 90 },
          { tick: t + 100, type: "noteOff", channel: c, noteNumber: 40 + Math.floor(h() * 40), velocity: 0 },
        ]),
      ]));
      const bytes = ecrire(1, [conducteur, ...pistes]);
      for (const choix of [[0], [1], [2, 9], [0, 1, 2], [9]]) {
        expect(filtrerCanauxMidi(bytes, choix), `graine ${graine}, canaux ${choix}`).toEqual(filtreDAvant(bytes, choix));
      }
    }
  });
});

describe("le répartiteur MIDI sur un fichier de format 0", () => {
  it("EN « AUTOMATIQUE », chaque partie et la batterie jouent à leurs instants", async () => {
    // Trois parties entrelacées dans une piste, et la batterie sur le canal 10.
    const evts: (Omit<Evt, "deltaTime"> & { tick: number })[] = [{ tick: 0, type: "setTempo", meta: true, microsecondsPerBeat: 500000 }];
    const attendus = new Map<number, number[]>();
    [0, 1, 2, 9].forEach((c, k) => {
      for (let i = 0; i < 4; i++) {
        const t = (i * 4 + k) * 240;
        evts.push({ tick: t, type: "noteOn", channel: c, noteNumber: 40 + 7 * k + i, velocity: 90 }, { tick: t + 200, type: "noteOff", channel: c, noteNumber: 40 + 7 * k + i, velocity: 0 });
        attendus.set(c, [...(attendus.get(c) ?? []), t]);
      }
    });
    const fichier = new File([ecrire(0, [piste(evts)])], "melange.mid", { type: "audio/midi" });
    const fiche = fichesRepartiteur.find((f) => f.id === "repartiteur-midi")!;
    const res = await fiche.executer(ctxDEssai([fichier], {}, { ficheId: "repartiteur-midi" }) as never);
    const rendus = new Map<number, number[]>();
    for (const v of res.valeurs) {
      if (!(v instanceof File)) continue;
      for (const x of enTicks(new Uint8Array(await v.arrayBuffer()))) {
        if (x.e.type === "noteOn") rendus.set(x.e.channel as number, [...(rendus.get(x.e.channel as number) ?? []), x.tick]);
      }
    }
    expect(new Map([...rendus].sort((a, b) => a[0] - b[0]))).toEqual(attendus);
  });
});

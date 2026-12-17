// plugins/skytnt-midi.test.ts — Les deux composants SkyTNT sur un faux pont de bureau.
//
// Le vrai tokeniseur et la vraie boucle tournent ; seul le pont est remplacé par des logits qui
// font écrire un événement note puis EOS. Ce qui est éprouvé : lecture des réglages, sortie MIDI,
// amorce de continuation, fichier rendu, graine et refus.
import { afterEach, describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { ID_EVENEMENT, IDS_PARAMETRE, PAD_ID, TAILLE_VOCABULAIRE, EOS_ID } from "../audio/skytnt/constantes";
import { fiches } from "./skytnt-midi";

const parId = (id: string) => fiches.find((f) => f.id === id) as unknown as FicheLancable;

const NOTE = [
  ID_EVENEMENT.note, IDS_PARAMETRE.time1[0], IDS_PARAMETRE.time2[0], IDS_PARAMETRE.track[0],
  IDS_PARAMETRE.channel[0], IDS_PARAMETRE.pitch[60], IDS_PARAMETRE.velocity[80], IDS_PARAMETRE.duration[16],
];

function midiDeQuatreMesures(): File {
  const evs: { temps: number; ev: Record<string, unknown> }[] = [
    { temps: 0, ev: { type: "timeSignature", numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 } },
    { temps: 0, ev: { type: "setTempo", microsecondsPerBeat: 500000 } },
  ];
  for (let i = 0; i < 16; i++) {
    const noteNumber = 60 + (i % 7);
    evs.push({ temps: i * 480, ev: { type: "noteOn", channel: 0, noteNumber, velocity: 80 } });
    evs.push({ temps: i * 480 + 240, ev: { type: "noteOff", channel: 0, noteNumber, velocity: 0 } });
  }
  evs.sort((a, b) => a.temps - b.temps);
  let precedent = 0;
  const piste: Record<string, unknown>[] = evs.map(({ temps, ev }) => {
    const deltaTime = temps - precedent;
    precedent = temps;
    return { deltaTime, ...ev };
  });
  piste.push({ deltaTime: 480, type: "endOfTrack" });
  const octets = writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste],
  } as never) as unknown as Uint8Array;
  return new File([new Uint8Array(octets) as unknown as BlobPart], "essai.mid", { type: "audio/midi" });
}

interface Journal { ouvert: number; demarres: number[]; base: number; token: number; liberes: number[]; refus?: string }

function poserPont(refus = ""): Journal {
  const journal: Journal = { ouvert: 0, demarres: [], base: 0, token: 0, liberes: [], refus };
  const file: number[] = [...NOTE, EOS_ID];
  let numero = 0;
  (globalThis as unknown as { window: unknown }).window = {
    api: {
      skytntOuvrir: async () => {
        journal.ouvert++;
        if (refus) return { ok: false, erreur: refus };
        return { ok: true, fournisseur: "cpu", paquet: "skytnt-midi", dossier: "x" };
      },
      skytntDemarrer: async () => { numero += 1; journal.demarres.push(numero); return { ok: true, numero }; },
      skytntBasePas: async () => { journal.base++; return { ok: true, hidden: new Float32Array(1024) }; },
      skytntTokenPas: async () => {
        journal.token++;
        const l = new Float32Array(TAILLE_VOCABULAIRE);
        const j = file.shift();
        if (j === undefined) { l[EOS_ID] = 100; return { ok: true, logits: l }; }
        l[j] = 100;
        l[PAD_ID] = -100;
        return { ok: true, logits: l };
      },
      skytntLiberer: async ({ numero: n }: { numero: number }) => { journal.liberes.push(n); return { ok: true }; },
    },
  };
  return journal;
}

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

const notesDe = async (fichier: File) => {
  const midi = parseMidi(new Uint8Array(await fichier.arrayBuffer()));
  return midi.tracks.reduce((n, t) => n + t.filter((e) => e.type === "noteOn" && (e as { velocity?: number }).velocity).length, 0);
};

describe("les deux composants SkyTNT", () => {
  it("demandent l'application de bureau, sans lever", async () => {
    for (const id of ["composer-midi-skytnt", "continuer-midi-skytnt"]) {
      const r = await lancerFiche(parId(id), {}, { entrees: id === "continuer-midi-skytnt" ? [midiDeQuatreMesures()] : [] });
      expect(r.levee, id).toBe(null);
      expect(r.erreurRendue, id).toBe(true);
      expect(r.message, id).toContain("Electron");
    }
  });

  it("COMPOSER : écrit un MIDI neuf, libère le flux et rend compte", async () => {
    const journal = poserPont();
    const r = await lancerFiche(parId("composer-midi-skytnt"),
      { "Instrument 1": "32", "Instrument 2": "48", Batterie: "0", Tempo: 110, "Écrire la mesure": "oui", Mesure: "3/4", Tonalité: "0:0", Événements: 32, Graine: 42 },
      { entrees: [] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(false);
    expect(journal.ouvert).toBe(1);
    expect(journal.demarres).toEqual([1]);
    expect(journal.liberes).toEqual([1]);
    expect(journal.base).toBe(2);
    expect(journal.token).toBe(9);
    const fichier = r.valeurs[0] as File;
    expect(fichier).toBeInstanceOf(File);
    expect(fichier.type).toBe("audio/midi");
    const midi = parseMidi(new Uint8Array(await fichier.arrayBuffer()));
    expect(midi.header.ticksPerBeat).toBe(480);
    expect(await notesDe(fichier)).toBe(1);
    expect(midi.tracks.some((t) => t.some((e) => e.type === "setTempo"))).toBe(true);
    expect(midi.tracks.some((t) => t.some((e) => e.type === "timeSignature" && e.numerator === 3))).toBe(true);
    const programmes = midi.tracks.flatMap((t) => t.filter((e) => e.type === "programChange")) as unknown as
      { channel: number; programNumber: number }[];
    expect(programmes.map((e) => [e.channel, e.programNumber]).sort((a, b) => a[0] - b[0]))
      .toEqual([[0, 32], [1, 48], [9, 0]]);
    expect(r.message).toContain("skytnt-midi");
    expect(r.message).toContain("graine 42");
  });

  it("CONTINUER : garde l'amorce du morceau reçu et écrit la suite", async () => {
    const journal = poserPont();
    const r = await lancerFiche(parId("continuer-midi-skytnt"),
      { Amorce: 40, Événements: 32, Graine: 7 },
      { entrees: [midiDeQuatreMesures()] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(false);
    expect(journal.ouvert).toBe(1);
    expect(journal.liberes).toEqual([1]);
    const fichier = r.valeurs[0] as File;
    expect(fichier.type).toBe("audio/midi");
    expect(await notesDe(fichier)).toBeGreaterThan(1);
    expect(r.message).toContain("événements d'amorce");
    expect(r.message).toContain("1 événements écrits");
    expect(r.message).toContain("graine 7");
  });

  it("tire une graine au sort quand le réglage vaut zéro, et la dit", async () => {
    poserPont();
    const r = await lancerFiche(parId("composer-midi-skytnt"), { Graine: 0 }, { entrees: [] });
    expect(r.erreurRendue).toBe(false);
    const m = /graine (\d+)/.exec(r.message ?? "");
    expect(m).not.toBe(null);
    expect(Number(m![1])).toBeGreaterThan(0);
    expect(Number(m![1])).toBeLessThanOrEqual(999999);
  });

  it("rend le refus du pont plutôt que de lever", async () => {
    poserPont("paquet introuvable");
    const r = await lancerFiche(parId("composer-midi-skytnt"), {}, { entrees: [] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("paquet introuvable");
  });
});

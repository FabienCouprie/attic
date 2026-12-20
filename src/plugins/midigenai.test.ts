// plugins/midigenai.test.ts — Les trois composants midigenai sur un faux pont de bureau.
//
// Le vrai tokeniseur v5 et les vrais modules de l'auteur tournent ; seul le graphe ONNX est
// remplacé par des logits choisis. Ce qui est éprouvé ici : la lecture des réglages, le chemin par
// le pont, le fichier rendu, ce que le message en dit, et les refus.
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseMidi, writeMidi } from "midi-file";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { loadTokenizer } from "../audio/midigenai/tokenizer.mjs";
import { estAnnulation } from "../core/annulation";
import { fiches } from "./midigenai";

const parId = (id: string) => fiches.find((f) => f.id === id) as unknown as FicheLancable;
const IDS = ["continuer-midi-midigenai", "accompagner-midi-midigenai", "inserer-midi-midigenai"];
const TOKENISEUR = readFileSync(new URL("../audio/midigenai/tokenizer-v5.json", import.meta.url), "utf8");
const { vocab, vocabSize } = loadTokenizer(JSON.parse(TOKENISEUR));
const jeton = (nom: string): number => {
  const id = vocab.get(nom);
  if (id === undefined) throw new Error(`${nom} absent du tokeniseur d'essai`);
  return id;
};
const EOS = jeton("EOS_None");

interface Forme { mesures?: number; parMesure?: number; pistes?: number; signature?: [number, number] }

/** Des notes régulières à 120 à la noire, une piste par programme. */
function morceau({ mesures = 4, parMesure = 4, pistes = 1, signature = [4, 4] }: Forme = {}): File {
  const pas = 1920 / parMesure;
  const tracks = Array.from({ length: pistes }, (_, p) => {
    const evs: { tic: number; ev: Record<string, unknown> }[] = [{ tic: 0, ev: { type: "programChange", channel: p, programNumber: p * 8 } }];
    if (p === 0) {
      evs.push({ tic: 0, ev: { type: "timeSignature", numerator: signature[0], denominator: signature[1], metronome: 24, thirtyseconds: 8 } });
      evs.push({ tic: 0, ev: { type: "setTempo", microsecondsPerBeat: 500000 } });
    }
    for (let i = 0; i < mesures * parMesure; i++) {
      const noteNumber = 60 + ((i + p) % 7);
      evs.push({ tic: i * pas, ev: { type: "noteOn", channel: p, noteNumber, velocity: 80 } });
      evs.push({ tic: i * pas + pas / 2, ev: { type: "noteOff", channel: p, noteNumber, velocity: 0 } });
    }
    evs.sort((a, b) => a.tic - b.tic);
    let avant = 0;
    const piste: Record<string, unknown>[] = evs.map(({ tic, ev }) => { const deltaTime = tic - avant; avant = tic; return { deltaTime, ...ev }; });
    return [...piste, { deltaTime: 0, type: "endOfTrack" }];
  });
  const octets = writeMidi({ header: { format: 1, numTracks: pistes, ticksPerBeat: 480 }, tracks } as never);
  return new File([new Uint8Array(octets)], "essai.mid", { type: "audio/midi" });
}

interface Journal { ouvert: number; demarres: number[]; pas: number; liberes: number[] }

/** Le pont, dont le modèle écrit la suite de jetons donnée, en boucle, et une mesure vide à la place d'un jeton interdit ; EOS par défaut. */
function poserPont({ refus = "", ecrit = [EOS], auPas = () => {} }: { refus?: string; ecrit?: number[]; auPas?: () => void } = {}): Journal {
  const journal: Journal = { ouvert: 0, demarres: [], pas: 0, liberes: [] };
  (globalThis as unknown as { window: unknown }).window = {
    api: {
      midigenaiOuvrir: async () => {
        journal.ouvert++;
        if (refus) return { ok: false, erreur: refus };
        return { ok: true, tokenizer: TOKENISEUR, fournisseur: "cpu", paquet: "midigenai-v5", dossier: "x" };
      },
      midigenaiDemarrer: async () => { const numero = journal.demarres.length + 1; journal.demarres.push(numero); return { ok: true, numero }; },
      midigenaiPas: async ({ numero }: { numero: number; ids: number[] }) => {
        expect(journal.demarres).toContain(numero);
        const logits = new Float32Array(vocabSize);
        logits[jeton("Bar_None")] = 500;
        logits[ecrit[journal.pas++ % ecrit.length]] = 1000;
        auPas();
        return { ok: true, logits };
      },
      midigenaiLiberer: async ({ numero }: { numero: number }) => { journal.liberes.push(numero); return { ok: true }; },
    },
  };
  return journal;
}

/** Ce que le faux modèle écrit pour jouer : une mesure, une note de basse, puis la mesure suivante. */
const UNE_NOTE = ["Bar_None", "TimeSig_4/4", "Position_0", "Program_33", "Pitch_40", "Velocity_95", "Duration_1.0.8"].filter((n) => vocab.has(n)).map(jeton);

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

/** Fait quelque chose avec l'interface en anglais : même procédé que `plugins/messages-langue.test.ts`. */
async function enAnglais<T>(faire: () => Promise<T>): Promise<T> {
  const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (c: string) => (c === "attic-lang" ? "en" : null), setItem: () => {} }, configurable: true,
  });
  try { return await faire(); } finally {
    if (avant) Object.defineProperty(globalThis, "localStorage", avant);
    else delete (globalThis as unknown as Record<string, unknown>).localStorage;
  }
}

const lire = async (fichier: unknown) => {
  expect(fichier).toBeInstanceOf(File);
  expect((fichier as File).type).toBe("audio/midi");
  return parseMidi(new Uint8Array(await (fichier as File).arrayBuffer()));
};
const notesDe = async (fichier: unknown) =>
  (await lire(fichier)).tracks.reduce((n, t) => n + t.filter((e) => e.type === "noteOn" && e.velocity > 0).length, 0);

describe("les composants midigenai", () => {
  it("demandent l'application de bureau, sans lever", async () => {
    for (const id of IDS) {
      const r = await lancerFiche(parId(id), {}, { entrees: [morceau()] });
      expect(r.levee, id).toBe(null);
      expect(r.erreurRendue, id).toBe(true);
      expect(r.message, id).toContain("Electron");
    }
  });

  it("CONTINUER : envoie le MIDI au pont, libère le flux et rend le morceau avec sa suite", async () => {
    const journal = poserPont({ ecrit: [...UNE_NOTE, EOS] });
    const r = await lancerFiche(parId("continuer-midi-midigenai"),
      { Longueur: 128, "Température": 0.8, "Top-k": 20, Graine: 42 }, { entrees: [morceau()] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(false);
    expect(journal.ouvert).toBe(1);
    expect(journal.demarres).toEqual([1]);
    expect(journal.liberes).toEqual([1]);
    // EOS est interdit aux 32 premiers jetons, le quart des 128 demandés ; le faux modèle le propose tous les
    // huit jetons, et s'arrête donc au quarantième, cinq notes plus loin.
    expect(journal.pas).toBe(40);
    expect(await notesDe(r.valeurs[0]), "seize notes reçues, cinq écrites").toBe(21);
    expect(r.message).toContain("midigenai-v5");
    expect(r.message).toContain("39 jetons · 5 notes ajoutées · 120 BPM · graine 42");
  });

  it("CONTINUER UN LONG MORCEAU : il reste entier, et le message dit depuis quelle mesure il est lu", async () => {
    poserPont({ ecrit: UNE_NOTE });
    const r = await lancerFiche(parId("continuer-midi-midigenai"), { Longueur: 32, Graine: 1 }, { entrees: [morceau({ mesures: 90, parMesure: 32 })] });
    expect(r.erreurRendue).toBe(false);
    expect(r.message).toMatch(/morceau long : le modèle en a lu la fin, depuis la mesure [2-6]\d sur 90/);
    expect(r.message).toContain("4 notes ajoutées");
    expect(await notesDe(r.valeurs[0])).toBe(90 * 32 + 4);
  });

  it("CONTINUER SANS AUCUNE NOTE ÉCRITE se refuse, comme accompagner", async () => {
    const journal = poserPont();
    const r = await lancerFiche(parId("continuer-midi-midigenai"), { Longueur: 128, Graine: 1 }, { entrees: [morceau()] });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toBe("Le modèle n'a ajouté aucune note.");
    expect(journal.pas, "EOS est interdit aux trente-deux premiers jetons").toBe(33);
  });

  it("CONTINUER EN 10/8 : la mesure inconnue du modèle se dit, et la suite s'écrit", async () => {
    poserPont({ ecrit: UNE_NOTE });
    const r = await lancerFiche(parId("continuer-midi-midigenai"), { Longueur: 32, Graine: 1 }, { entrees: [morceau({ signature: [10, 8] })] });
    expect(r.erreurRendue).toBe(false);
    expect(r.message).toContain("mesure inconnue du modèle : 10/8");
  });

  it("ACCOMPAGNER : borne les mesures, nomme l'instrument et garde tout le morceau", async () => {
    const journal = poserPont({ ecrit: UNE_NOTE });
    expect(UNE_NOTE, "un jeton du faux modèle n'est plus au vocabulaire").toHaveLength(7);
    const r = await lancerFiche(parId("accompagner-midi-midigenai"),
      { Instrument: "Bass", Mesures: 2, "Température": 0.9, "Top-k": 10, Graine: 7 }, { entrees: [morceau({ pistes: 3 })] });
    expect(r.levee).toBe(null);
    expect(r.message).toContain("2 mesures · 2 notes ajoutées · instrument : Basse · graine 7");
    expect(r.erreurRendue).toBe(false);
    expect(journal.liberes).toEqual(journal.demarres);
    expect(await notesDe(r.valeurs[0]), "trois pistes de seize notes, et deux écrites").toBe(50);
  });

  it("ACCOMPAGNER UN PASSAGE FOURNI : le message dit combien de pistes le modèle a lues", async () => {
    poserPont({ ecrit: UNE_NOTE });
    const fourni = { entrees: [morceau({ mesures: 32, parMesure: 16, pistes: 2 })] };
    const r = await lancerFiche(parId("accompagner-midi-midigenai"), { Mesures: 32, Graine: 7 }, fourni);
    expect(r.message).toContain("32 mesures · le modèle a lu 1 des 2 pistes · 32 notes ajoutées");
    expect(await notesDe(r.valeurs[0]), "les deux pistes restent").toBe(2 * 32 * 16 + 32);
  });

  it("ACCOMPAGNER SANS AUCUNE NOTE ÉCRITE se refuse, après trois essais", async () => {
    const journal = poserPont();
    const r = await lancerFiche(parId("accompagner-midi-midigenai"), { Mesures: 2, Graine: 7 }, { entrees: [morceau()] });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toBe("Le modèle n'a ajouté aucune note.");
    expect(journal.demarres).toEqual([1, 2, 3]);
  });

  it("ACCOMPAGNER UN PASSAGE TROP DENSE se refuse en clair", async () => {
    const journal = poserPont();
    const r = await lancerFiche(parId("accompagner-midi-midigenai"), { Mesures: 32, Graine: 7 }, { entrees: [morceau({ mesures: 32, parMesure: 32 })] });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("trop de notes pour le modèle");
    expect(journal.pas, "le modèle a calculé sur une consigne coupée").toBe(0);
  });

  it("INSÉRER : commence à la mesure demandée, et garde le reste du morceau", async () => {
    poserPont({ ecrit: UNE_NOTE });
    const r = await lancerFiche(parId("inserer-midi-midigenai"),
      { Début: 2, "Mesures réécrites": 2, "Température": 1, "Top-k": 50, Graine: 5 }, { entrees: [morceau()] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(false);
    expect(r.message).toContain("mesure 2");
    expect(r.message).toContain("2 mesures réécrites");
    expect(r.message).toContain("graine 5");
    expect(await notesDe(r.valeurs[0]), "huit notes gardées, deux écrites").toBe(10);
  });

  it("UN TEMPS COMPTÉ EN IMAGES SMPTE se refuse, sans ouvrir le modèle", async () => {
    const octets = new Uint8Array(await morceau().arrayBuffer());
    octets[12] = 0xe7; octets[13] = 40;   // 25 images par seconde, 40 tics par image
    for (const id of IDS) {
      const journal = poserPont();
      const r = await lancerFiche(parId(id), {}, { entrees: [new File([octets], "images.mid")] });
      expect(r.message, id).toBe("Ce fichier MIDI compte son temps en images SMPTE, qui ne se lisent pas.");
      expect(journal.ouvert, id).toBe(0);
    }
  });

  it("INSÉRER HORS DU MORCEAU se refuse avant d'ouvrir le modèle, et dit d'où à où", async () => {
    const journal = poserPont();
    const loin = await lancerFiche(parId("inserer-midi-midigenai"), { Début: 10, "Mesures réécrites": 1 }, { entrees: [morceau()] });
    expect(loin.erreurRendue).toBe(true);
    expect(loin.message).toBe("Le morceau compte 4 mesures : « Début » va de 2 à 3 pour en réécrire 1.");
    const court = await lancerFiche(parId("inserer-midi-midigenai"), { Début: 2, "Mesures réécrites": 3 }, { entrees: [morceau()] });
    expect(court.message).toContain("en réécrire 3 en demande au moins 5");
    expect(journal.ouvert).toBe(0);
    // La dernière mesure annoncée passe bien.
    poserPont({ ecrit: UNE_NOTE });
    const juste = await lancerFiche(parId("inserer-midi-midigenai"), { Début: 3, "Mesures réécrites": 1, Graine: 1 }, { entrees: [morceau()] });
    expect(juste.erreurRendue, juste.message).toBe(false);
  });

  it("UNE MESURE QUE LE MODÈLE NE CONNAÎT PAS se refuse, sans rien calculer", async () => {
    for (const id of ["accompagner-midi-midigenai", "inserer-midi-midigenai"]) {
      const journal = poserPont();
      const r = await lancerFiche(parId(id), { Mesures: 2, Graine: 1 }, { entrees: [morceau({ mesures: 8, signature: [5, 16] })] });
      expect(r.erreurRendue, id).toBe(true);
      expect(r.message, id).toBe("Le modèle ne connaît pas la mesure 5/16 de ce passage.");
      expect(journal.pas, id).toBe(0);
    }
  });

  it("UN MORCEAU SANS NOTE, OU ABÎMÉ, n'ouvre pas le modèle", async () => {
    const abime = new Uint8Array(await morceau().arrayBuffer());
    abime[12] = 0; abime[13] = 0;   // la division : les tics n'ont plus de durée
    for (const id of IDS) {
      const journal = poserPont();
      const vide = await lancerFiche(parId(id), {}, { entrees: [morceau({ mesures: 0 })] });
      expect(vide.message, id).toBe("Le fichier MIDI ne porte aucune note.");
      // Le refus d'un fichier abîmé se lève : c'est l'exécuteur qui le dit, dans les mots de la personne.
      const r = await lancerFiche(parId(id), {}, { entrees: [new File([abime], "abime.mid")] });
      expect(r.levee, id).toContain("Bad MIDI file");
      expect(journal.ouvert, id).toBe(0);
    }
  });

  it("tire une graine au sort quand le réglage vaut zéro, et la dit", async () => {
    poserPont({ ecrit: UNE_NOTE });
    const r = await lancerFiche(parId("continuer-midi-midigenai"), { Longueur: 32, Graine: 0 }, { entrees: [morceau()] });
    expect(r.erreurRendue).toBe(false);
    const graine = Number(/graine (\d+)/.exec(r.message ?? "")?.[1]);
    expect(graine).toBeGreaterThan(0);
    expect(graine).toBeLessThanOrEqual(999999);
  });

  it("rend le refus du pont plutôt que de lever", async () => {
    poserPont({ refus: "paquet introuvable" });
    const r = await lancerFiche(parId("continuer-midi-midigenai"), {}, { entrees: [morceau()] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("paquet introuvable");
  });

  it("« ARRÊTER » EN ROUTE : la génération s'annule, et le flux est rendu", async () => {
    const arret = new AbortController();
    const journal = poserPont({ ecrit: UNE_NOTE, auPas: () => { if (journal.pas === 5) arret.abort(); } });
    const recu = morceau();
    const ctx = {
      entree: () => recu, paramNombre: (_n: string, d: number) => d, paramTexte: (_n: string, d: string) => d,
      onProgress: () => {}, signal: arret.signal,
    };
    const levee = await (parId("continuer-midi-midigenai").executer as (c: unknown) => Promise<unknown>)(ctx).then(() => null, (e: unknown) => e);
    expect(estAnnulation(levee)).toBe(true);
    expect(journal.pas).toBe(5);
    expect(journal.liberes).toEqual([1]);
  });

  it("EN ANGLAIS, aucun message ne garde du français", async () => {
    poserPont({ ecrit: UNE_NOTE });
    const r = await enAnglais(() => lancerFiche(parId("accompagner-midi-midigenai"), { Instrument: "Bass", Mesures: 2, Graine: 7 }, { entrees: [morceau({ pistes: 3 })] }));
    expect(r.message).toContain("2 bars · 2 notes added · instrument: Bass · seed 7");
    poserPont({ ecrit: UNE_NOTE });
    const long = await enAnglais(() => lancerFiche(parId("continuer-midi-midigenai"), { Longueur: 32, Graine: 1 }, { entrees: [morceau({ mesures: 90, parMesure: 32, signature: [10, 8] })] }));
    expect(long.message).toMatch(/32 tokens · long piece: the model read its end, from bar \d\d of 72 · time signature unknown to the model: 10\/8 · 4 notes added · 120 BPM · seed 1/);
    poserPont({ ecrit: UNE_NOTE });
    const fourni = await enAnglais(() => lancerFiche(parId("accompagner-midi-midigenai"), { Mesures: 32, Graine: 7 }, { entrees: [morceau({ mesures: 32, parMesure: 16, pistes: 2 })] }));
    expect(fourni.message).toContain("32 bars · the model read 1 of the 2 tracks · 32 notes added");
    const loin = await enAnglais(() => lancerFiche(parId("inserer-midi-midigenai"), { Début: 10, "Mesures réécrites": 1 }, { entrees: [morceau()] }));
    expect(loin.message).toBe("The piece has 4 bars: « Start » goes from 2 to 3 to rewrite 1.");
  });
});

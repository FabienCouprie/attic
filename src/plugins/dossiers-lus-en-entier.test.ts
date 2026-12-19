// plugins/dossiers-lus-en-entier.test.ts — Un composant trouve dans un dossier tous les fichiers qu'il annonce.
//
// LE DÉFAUT, relevé le 2026-12-19 en quatre composants : `dossier:lire` sans extensions demandées rend
// une liste à lui, l'audio courant et le MIDI. Un composant qui lisait ainsi un dossier, puis y
// cherchait une extension hors de cette liste, n'en trouvait jamais aucune et ne le disait pas : « Lire
// un corpus » ne voyait aucune partition, et trois composants manquaient les `.wave` ou les `.webm`.
//
// LE DOSSIER EST VRAI ET LA LECTURE EST CELLE DU PROCESSUS PRINCIPAL (`electron/lister-dossier.cjs`) :
// un pont simulé rend ce que l'essai y met, et c'est par là que le défaut passait partout.
import "node-web-audio-api/polyfill.js";

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PontDesFichiers } from "../../types/canaux-des-fichiers";
import { registre } from "../audio/adaptateur";
import { TABLE_175 } from "../audio/choral-175-dcml";
import type { Corpus } from "../audio/corpus";
import { sequenceVersMidiParVoix } from "../audio/corpus-midi";
import { bufferVersWavBlob } from "../audio/io";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import "./catalogue-pret";

const { listerDossier } = createRequire(import.meta.url)("../../electron/lister-dossier.cjs") as { listerDossier: PontDesFichiers["lireDossier"] };

let dossier = "";
/** Les noms des sons lus par le composant, puis ceux des fichiers qu'il écrit ou copie, sans leur dossier. */
let lus: string[] = [];
let sortis: string[] = [];
const nomDe = (chemin: string) => chemin.split(/[\\/]/).pop()!;

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), "attic-dossier-entier-"));
  lus = [];
  sortis = [];
  (globalThis as any).window = { api: {
    lireDossier: (_chemin: string, options?: Parameters<PontDesFichiers["lireDossier"]>[1]) => listerDossier(dossier, options),
    lireTexte: async (c: string) => readFileSync(c, "utf8"),
    lireBinaire: async (c: string) => ({ donnees: new Uint8Array(readFileSync(c)), nom: nomDe(c) }),
    lireFichierAudio: async (c: string) => { lus.push(nomDe(c)); return { url: `data:audio/wav;base64,${readFileSync(c).toString("base64")}`, nom: nomDe(c) }; },
    ecrireFichier: async (c: string) => { sortis.push(nomDe(c)); return c; },
    copierFichier: async (_de: string, vers: string) => { sortis.push(nomDe(vers)); return vers; },
  } };
});
afterEach(() => {
  rmSync(dossier, { recursive: true, force: true });
  delete (globalThis as any).window;
});

/** Un fichier illisible par extension : le trouver suffit, aucun de ces essais ne le décode. */
const poser = (extensions: readonly string[]) => { for (const e of extensions) writeFileSync(join(dossier, `un.${e}`), "illisible"); };
const lancer = (id: string, reglages: Record<string, string | number>) =>
  lancerFiche(registre.trouverDef(id) as unknown as FicheLancable, reglages, { entrees: [] });

const SONS = ["wav", "wave", "mp3", "ogg", "flac", "m4a", "aac", "webm"];

describe("un composant trouve tous les fichiers qu'il annonce", () => {
  it("« Lire un corpus » LIT SES NEUF EXTENSIONS, dont sept de partitions", async () => {
    const annoncees = ["mid", "midi", "musicxml", "xml", "mxl", "mei", "krn", "abc", "tsv"];
    poser([...annoncees, "txt"]);
    // Les deux MIDI sont de vrais fichiers, d'une voix au lieu de quatre : c'est ce qui les écarte.
    const uneVoix = await sequenceVersMidiParVoix({ notes: [{ note: 60, debut: 0, fin: 1, velocite: 80 }], tempo: 120, duree: 1 });
    for (const e of ["mid", "midi"]) writeFileSync(join(dossier, `un.${e}`), uneVoix);
    writeFileSync(join(dossier, "choral-175.notes.tsv"), TABLE_175);
    const r = await lancer("lire-corpus", { Source: "dossier", Dossier: dossier });
    expect(r.levee).toBeNull();
    expect((r.valeurs[0] as Corpus | null)?.pieces.map((p) => p.source)).toEqual(["choral-175.notes.tsv"]);
    const nommees = [...String(r.valeurs[1]).matchAll(/écartée : un\.(\w+) · /g)].map((m) => m[1]);
    expect(nommees.sort()).toEqual([...annoncees].sort());
  });

  it("« Conversion WAV→MP3 » CONVERTIT AUSSI UN `.wave`", async () => {
    const son = new AudioBuffer({ numberOfChannels: 1, length: 4410, sampleRate: 44100 });
    const octets = new Uint8Array(await bufferVersWavBlob(son).arrayBuffer());
    for (const nom of ["a.wav", "b.wave"]) writeFileSync(join(dossier, nom), octets);
    const r = await lancer("collection-vers-mp3", { "Dossier entrée": dossier, "Dossier sortie": "sortie" });
    expect(r.message).toBe("Terminé : 2 converti(s).");
    expect(sortis.sort()).toEqual(["a.mp3", "b.mp3"]);
  });

  it("« Classification de pistes » LIT CHAQUE SON DU DOSSIER", async () => {
    poser([...SONS, "txt"]);
    await lancer("classification-pistes", { Dossier: dossier });
    expect(lus.sort()).toEqual(SONS.map((e) => `un.${e}`).sort());
  });

  it("« Carte sonore » COPIE CHAQUE SON DU DOSSIER à côté de sa page", async () => {
    poser([...SONS, "txt"]);
    await lancer("carte-sonore", { Chemin: dossier, "Dossier sortie": "sortie", Graine: 1 });
    expect(sortis.sort()).toEqual(["index.html", ...SONS.map((e) => `un.${e}`)].sort());
  });
});

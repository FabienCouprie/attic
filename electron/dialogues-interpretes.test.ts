// electron/dialogues-interpretes.test.ts — Le dialogue qui désigne Python ou Julia montre l'exécutable.
//
// ═══ LE DÉFAUT, RELEVÉ LE 2026-12-12 ═══
//
// `julia:choisir-executable` ne proposait qu'un filtre `exe`, sur tout système. Sous Linux, `julia`
// n'a pas d'extension : le dialogue ne l'aurait pas montré, et la personne n'aurait pu désigner son
// Julia que par `config.json` ou `ATTIC_JULIA`. Celui de Python passe à « Tous » hors de Windows.
// Relevé en relisant `BUILD-LINUX.md` ; aucune machine Linux ne l'a éprouvé, d'où ces cas, qui
// posent `process.platform` le temps de l'appel.
//
// LES CANAUX SONT INSTALLÉS POUR DE BON, avec de faux objets d'Electron, et le cas lit les filtres
// que le dialogue reçoit vraiment. La détection des interprètes ne lance rien : `python-path.txt` et
// `julia-path.txt` désignent un fichier qui existe, et elle s'arrête là.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { installerIpcScripts } = require("./ipc-scripts.cjs");

type Filtre = { name: string; extensions: string[] };
type Canal = (...args: unknown[]) => unknown;

const PLATEFORME_REELLE = process.platform;
const poserPlateforme = (p: string) => Object.defineProperty(process, "platform", { value: p, configurable: true });

let dossier = "";
beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), "attic-dialogues-"));
  writeFileSync(join(dossier, "python-path.txt"), process.execPath);
  writeFileSync(join(dossier, "julia-path.txt"), process.execPath);
});
afterEach(() => {
  poserPlateforme(PLATEFORME_REELLE);
  rmSync(dossier, { recursive: true, force: true });
});

/** Installe les canaux, ouvre le dialogue du canal nommé sous `plateforme`, et rend ses filtres. */
async function filtresDuDialogue(canal: string, plateforme: string): Promise<Filtre[]> {
  const canaux = new Map<string, Canal>();
  let recus: Filtre[] | null = null;
  installerIpcScripts({
    ipcMain: { handle: (nom: string, f: Canal) => canaux.set(nom, f), on: (nom: string, f: Canal) => canaux.set(nom, f) },
    app: { getPath: () => dossier, getLocale: () => "fr" },
    BrowserWindow: { fromWebContents: () => null },
    dialog: {},
    showOpenDialogSuivi: async (_fenetre: unknown, options: { filters: Filtre[] }) => {
      recus = options.filters;
      return { canceled: true, filePaths: [] };
    },
  });
  const ouvrir = canaux.get(canal);
  if (!ouvrir) throw new Error(`canal absent : ${canal}`);
  poserPlateforme(plateforme);
  try {
    await ouvrir({});
  } finally {
    poserPlateforme(PLATEFORME_REELLE);
  }
  if (!recus) throw new Error(`${canal} n'a ouvert aucun dialogue`);
  return recus;
}

/** Un fichier sans extension, comme `julia` ou `python3` sous Linux, passe-t-il l'un des filtres ? */
const montreSansExtension = (filtres: Filtre[]) => filtres.some((f) => f.extensions.includes("*"));

describe("le dialogue qui désigne un interprète", () => {
  for (const canal of ["python:choisir-executable", "julia:choisir-executable"]) {
    it(`${canal} montre un exécutable sans extension sous Linux`, async () => {
      expect(montreSansExtension(await filtresDuDialogue(canal, "linux"))).toBe(true);
    });

    it(`${canal} propose d'abord les .exe sous Windows`, async () => {
      expect((await filtresDuDialogue(canal, "win32"))[0].extensions).toEqual(["exe"]);
    });
  }
});

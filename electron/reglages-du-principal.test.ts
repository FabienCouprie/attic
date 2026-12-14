// electron/reglages-du-principal.test.ts — Les réglages du processus principal ne sont pas à la page.
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// Le processus principal range ses propres réglages sous `userData` : `config.json`,
// `racines-accordees.json`, `scripts-autorises.json`, `python-path.txt` et `julia-path.txt`. Or
// `userData` ENTIER était une racine d'écriture du pont : la page les réécrivait par
// `fichier:ecrire`, et la réécriture tenait au redémarrage. Et `python:definir-chemin`, comme
// `julia:definir-chemin`, gardait comme interprète tout fichier que la page nommait, pourvu qu'il
// réponde à `--version`.
//
// ═══ LA RÈGLE (D10-A, décision de Fabien du 2026-12-14) ═══
//
//   · `userData` n'est plus une racine en entier : seuls ses sous-dossiers que la page écrit vraiment
//     le sont, chacun déclaré pour lui-même ;
//   · un interprète ne se désigne que dans la boîte native, qui le retient elle-même. Le pont n'a
//     plus de canal où la page nomme un exécutable.
//
// La spec `tests-e2e/reglages-du-principal-dans-application.spec.ts` tient la même règle dans
// l'application construite.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { installerIpcScripts } = require("./ipc-scripts.cjs");

type Canal = (...args: unknown[]) => unknown;
type Retenu = { ok: boolean; chemin?: string; version?: string; erreur?: string } | null;

const lire = (nom: string) => readFileSync(join(__dirname, nom), "utf8");
/** Le code seul, sans les commentaires : une règle qui se lit dans un commentaire ne prouve rien. */
const sansCommentaires = (texte: string) => texte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("userData n'est pas une racine d'écriture en entier", () => {
  // CE QUE LE PROCESSUS PRINCIPAL NOMME `userData` : l'appel lui-même, et les deux constantes qui
  // le gardent dans `main.cjs`.
  const USER_DATA = /^\s*(app\.getPath\(\s*["']userData["']\s*\)|DOSSIER_CONFIGURATION|PROFIL_D_ELECTRON)\s*$/;
  const sources = readdirSync(__dirname).filter((f) => f.endsWith(".cjs"));

  it("aucun module ne déclare ni n'accorde `userData` lui-même comme racine", () => {
    const fautifs: string[] = [];
    for (const f of sources) {
      const code = sansCommentaires(lire(f));
      for (const m of code.matchAll(/\b(declarerRacine|accorderRacine)\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)) {
        if (USER_DATA.test(m[2])) fautifs.push(`${f} : ${m[0]}`);
      }
    }
    expect(fautifs).toEqual([]);
  });

  it("les sous-dossiers que la page écrit restent des racines, chacun déclaré pour lui-même", () => {
    const main = sansCommentaires(lire("main.cjs"));
    expect(main).toMatch(/declarerRacine\(dossierRessourcesUtilisateur\(\)\)/);
    const fichiers = sansCommentaires(lire("ipc-fichiers.cjs"));
    expect(fichiers).toMatch(/path\.join\(app\.getPath\("userData"\), "work"\)/);
    expect(fichiers).toMatch(/declarerRacine\(dossier\)/);
  });
});

describe("un interprète ne se désigne que dans la boîte native", () => {
  let dossier = "";
  let ancien = "";
  let canaux = new Map<string, Canal>();
  let rendu: { canceled: boolean; filePaths: string[] } = { canceled: true, filePaths: [] };

  beforeEach(() => {
    dossier = mkdtempSync(join(tmpdir(), "attic-reglages-"));
    // UN INTERPRÈTE DÉJÀ RETENU, qui existe : la détection s'arrête là, sans rien lancer.
    ancien = join(dossier, "ancien-interprete");
    writeFileSync(ancien, "");
    writeFileSync(join(dossier, "python-path.txt"), ancien);
    writeFileSync(join(dossier, "julia-path.txt"), ancien);
    canaux = new Map();
    installerIpcScripts({
      ipcMain: { handle: (nom: string, f: Canal) => canaux.set(nom, f), on: (nom: string, f: Canal) => canaux.set(nom, f) },
      app: { getPath: () => dossier, getLocale: () => "fr" },
      BrowserWindow: { fromWebContents: () => null },
      dialog: {},
      showOpenDialogSuivi: async () => rendu,
    });
  });
  afterEach(() => rmSync(dossier, { recursive: true, force: true }));

  const appeler = async (nom: string, ...args: unknown[]) => {
    const f = canaux.get(nom);
    if (!f) throw new Error(`canal absent : ${nom}`);
    return f({}, ...args);
  };

  it("le pont n'a plus de canal qui reçoive un chemin d'interprète", () => {
    expect([...canaux.keys()].filter((c) => /definir-chemin/.test(c))).toEqual([]);
    expect([...canaux.keys()].sort()).toEqual([
      "julia:choisir-executable", "julia:executer", "julia:info",
      "python:choisir-executable", "python:executer", "python:info", "scripts:ecrit-ici",
    ]);
    const preload = sansCommentaires(lire("preload.cjs"));
    expect(preload).not.toMatch(/definir-chemin|DefinirChemin/);
  });

  for (const [langue, fichier] of [["python", "python-path.txt"], ["julia", "julia-path.txt"]] as const) {
    it(`${langue} : la boîte retient l'interprète choisi, que \`${langue}:info\` dit ensuite`, async () => {
      // NODE RÉPOND À `--version` : c'est l'exécutable qu'on a sous la main, partout.
      rendu = { canceled: false, filePaths: [process.execPath] };
      const retenu = await appeler(`${langue}:choisir-executable`) as Retenu;
      expect(retenu).toMatchObject({ ok: true, chemin: process.execPath });
      expect(String(retenu?.version)).toMatch(/^v\d+/);
      expect(readFileSync(join(dossier, fichier), "utf8")).toBe(process.execPath);
      expect(await appeler(`${langue}:info`)).toMatchObject({ disponible: true, chemin: process.execPath });
    });

    it(`${langue} : la boîte fermée, ou un choix qui ne répond pas, ne change rien`, async () => {
      rendu = { canceled: true, filePaths: [] };
      expect(await appeler(`${langue}:choisir-executable`)).toBeNull();
      // UN FICHIER VIDE NE S'EXÉCUTE PAS : le choix est refusé, et l'ancien reste.
      const inerte = join(dossier, "inerte");
      writeFileSync(inerte, "");
      rendu = { canceled: false, filePaths: [inerte] };
      const retenu = await appeler(`${langue}:choisir-executable`) as Retenu;
      expect(retenu?.ok).toBe(false);
      expect(readFileSync(join(dossier, fichier), "utf8")).toBe(ancien);
      expect(await appeler(`${langue}:info`)).toMatchObject({ chemin: ancien });
    });
  }
});

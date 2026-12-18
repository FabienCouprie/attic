// docs/electron-sans-any-implicite.test.ts — Garde-fou : le processus principal ne laisse aucun
// `any` implicite, hors de la dette que ce garde tient.
//
// POURQUOI CE GARDE EXISTE. Depuis le 2026-12-14, `tsc -b` vérifie les 71 fichiers `electron/*.cjs`
// (lots 2a à 2c), mais sans `noImplicitAny` : un paramètre sans type y est un `any`, que rien ne
// vérifie. Relevé ce jour-là : 1 299 erreurs sous `noImplicitAny`, et aucun fichier qui n'en porte pas.
// TypeScript ne règle pas cette option fichier par fichier, et il rapporte les erreurs de tout fichier
// qu'un programme charge : un projet strict qui exclurait les fichiers à faire les lirait encore à
// travers leurs `require`, et l'ordre de sortie serait celui du graphe. Ce garde compile donc
// `electron/` comme `tsconfig.electron.json`, avec `noImplicitAny`, et ne tolère d'erreur que dans les
// fichiers de sa dette (décision T5-B du 2026-12-14).
//
// CE QU'IL EXIGE. Un fichier hors de la dette, et donc tout `.cjs` neuf, ne porte aucune erreur sous
// `noImplicitAny`. Un fichier de la dette n'en porte pas plus que son plafond, et son plafond s'abaisse
// dès qu'il en porte moins ; celui qui n'en a plus, ou qui a disparu, en sort. Une erreur d'`any`
// implicite se rapporte dans le fichier qui déclare le paramètre, quels que soient ses `require` :
// l'ordre est libre.
//
// POURQUOI UN PLAFOND PAR FICHIER (décision T7-A du 2026-12-18). La dette ne comptait d'abord que des
// fichiers : du 14 au 18 décembre 2026, quatre d'entre eux ont pris 65 erreurs de plus (`sdcpp.cjs`, de
// 27 à 46) sans que rien n'ait pu rougir.
//
// CE QU'IL NE TIENT PAS. Un plafond est un nombre : un paramètre typé et un autre laissé sans type,
// dans le même fichier en dette et la même branche, s'y compensent.
//
// QUAND LA DETTE SERA VIDE, `tsconfig.electron.json` passera à `noImplicitAny` et ce garde s'en ira.
import { beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import ts from "typescript";

const RACINE = resolve(__dirname, "../..");

/**
 * LA DETTE : les fichiers d'`electron/` qui portent encore un `any` implicite, et le nombre d'erreurs
 * au-delà duquel chacun rougit. Relevée le 2026-12-14 sur les 71 ; les 23 qui en portaient au plus six
 * en sont sortis le jour même, et les sept que master a ajoutés ensuite n'y sont pas entrés : ils sont
 * typés. Les plafonds sont ceux du 2026-12-18, 1 261 erreurs. Ils ne font que baisser.
 *
 * UNE LIGNE PAR FICHIER : deux branches qui en allègent deux n'entrent pas en conflit, et deux branches
 * qui allègent le même le font voir.
 */
const DETTE = new Map<string, number>([
  ["acestep-plan.cjs", 44],
  ["acestep.cjs", 36],
  ["apollo.cjs", 14],
  ["boite-attic.cjs", 30],
  ["calcul-automatique.cjs", 21],
  ["capacites-chemins.cjs", 12],
  ["ced.cjs", 11],
  ["chatterbox.cjs", 30],
  ["chemin-sur.cjs", 12],
  ["configuration.cjs", 53],
  ["export-node-zip.cjs", 7],
  ["extraire-archive.cjs", 8],
  ["fenetre-journal.cjs", 37],
  ["fenetres.cjs", 10],
  ["fichiers-de-l-application.cjs", 9],
  ["fichiers-ouverts.cjs", 9],
  ["hors-ligne.cjs", 8],
  ["ipc-ecriture-au-fil.cjs", 11],
  ["ipc-fichiers.cjs", 54],
  ["ipc-maj.cjs", 12],
  ["ipc-modeles.cjs", 20],
  ["ipc-moteurs.cjs", 101],
  ["ipc-pdf.cjs", 35],
  ["ipc-scripts.cjs", 39],
  ["journal-plantages.cjs", 25],
  ["lister-dossier.cjs", 12],
  ["main.cjs", 12],
  ["muscriptor.cjs", 27],
  ["navigation-et-pont.cjs", 47],
  ["parakeet.cjs", 11],
  ["parole.cjs", 22],
  ["permissions.cjs", 16],
  ["plantages-textes.cjs", 14],
  ["plantages.cjs", 54],
  ["preload-journal.cjs", 7],
  ["preload.cjs", 136],
  ["principal-occupe.cjs", 11],
  ["qwen3-asr.cjs", 8],
  ["roformer.cjs", 8],
  ["scripts-autorises.cjs", 12],
  ["sdcpp.cjs", 46],
  ["sdxs-image.cjs", 19],
  ["songsee.cjs", 10],
  ["stable-audio-3.cjs", 52],
  ["telechargement-modeles.cjs", 30],
  ["text2midi-cache.cjs", 16],
  ["text2midi.cjs", 26],
  ["travaux.cjs", 17],
]);

/**
 * Les erreurs de `tsconfig.electron.json` sous `noImplicitAny`, par fichier relatif à la racine. Une
 * erreur sans fichier (une option refusée) se range sous « (programme) », qui n'est jamais en dette.
 */
function erreursSousNoImplicitAny(): Map<string, string[]> {
  const chemin = join(RACINE, "tsconfig.electron.json");
  const lu = ts.readConfigFile(chemin, ts.sys.readFile);
  if (lu.error) throw new Error(ts.flattenDiagnosticMessageText(lu.error.messageText, "\n"));
  const config = ts.parseJsonConfigFileContent(lu.config, ts.sys, RACINE, { noImplicitAny: true }, chemin);
  const programme = ts.createProgram({ rootNames: config.fileNames, options: config.options });
  const parFichier = new Map<string, string[]>();
  for (const d of [...config.errors, ...ts.getPreEmitDiagnostics(programme)]) {
    const texte = `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
    let fichier = "(programme)";
    let ligne = texte;
    if (d.file) {
      fichier = relative(RACINE, d.file.fileName).split(sep).join("/");
      const { line, character } = d.file.getLineAndCharacterOfPosition(d.start ?? 0);
      ligne = `${fichier}:${line + 1}:${character + 1} ${texte}`;
    }
    parFichier.set(fichier, [...(parFichier.get(fichier) ?? []), ligne]);
  }
  return parFichier;
}

describe("le processus principal sans any implicite", () => {
  let erreurs = new Map<string, string[]>();
  const compte = (nom: string) => erreurs.get(`electron/${nom}`)?.length ?? 0;
  // UNE COMPILATION POUR TOUS LES CAS : 369 fichiers, 2,7 s au repos, bien plus sous une passe.
  beforeAll(() => { erreurs = erreursSousNoImplicitAny(); }, 120_000);

  it("aucun fichier hors de la dette, et donc aucun .cjs neuf, ne laisse un any implicite", () => {
    const horsDette = [...erreurs].filter(([fichier]) => !DETTE.has(fichier.replace(/^electron\//, "")));
    const lignes = horsDette.flatMap(([, l]) => l);
    expect(lignes, `${horsDette.length} fichier(s) hors de la dette portent ${lignes.length} erreur(s) `
      + "sous noImplicitAny : typez-les en JSDoc").toEqual([]);
  });

  it("aucun fichier de la dette ne porte plus d'erreurs que son plafond", () => {
    const alourdis = [...DETTE].filter(([nom, plafond]) => compte(nom) > plafond)
      .map(([nom, plafond]) => `electron/${nom} : ${compte(nom)} erreurs, pour un plafond de ${plafond}`);
    expect(alourdis, [
      "Ces fichiers en dette ont pris des any implicites : typez en JSDoc ce que vous venez d'y ajouter.",
      "Les lignes : npx tsc -p tsconfig.electron.json --noImplicitAny. Le plafond, lui, ne remonte pas.",
    ].join("\n")).toEqual([]);
  });

  it("chaque fichier de la dette existe et porte encore une erreur : celui qui n'en a plus en sort", () => {
    const noms = [...DETTE.keys()];
    const absents = noms.filter((nom) => !existsSync(join(RACINE, "electron", nom)));
    expect(absents, "fichiers de la dette introuvables dans electron/ : retirez-les de DETTE").toEqual([]);
    const propres = noms.filter((nom) => compte(nom) === 0);
    expect(propres, "fichiers sans any implicite encore en dette : retirez-les de DETTE").toEqual([]);
  });

  it("un plafond s'abaisse dès que son fichier porte moins d'erreurs", () => {
    const alleges = [...DETTE].filter(([nom, plafond]) => compte(nom) > 0 && compte(nom) < plafond)
      .map(([nom, plafond]) => `["${nom}", ${compte(nom)}], au lieu de ${plafond}`);
    expect(alleges, "La dette a baissé : reportez ces plafonds dans DETTE, ils ne remontent plus").toEqual([]);
  });
});

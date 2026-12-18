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
// `noImplicitAny`. Un fichier de la dette existe et en porte encore une au moins : celui qui n'en a
// plus doit en sortir, et la dette ne peut que décroître. Une erreur d'`any` implicite se rapporte
// dans le fichier qui déclare le paramètre, quels que soient ses `require` : l'ordre est libre.
//
// CE QU'IL NE TIENT PAS. La dette compte des FICHIERS, pas des erreurs : un fichier déjà en dette peut
// en prendre d'autres sans que rien ne rougisse. Du 14 au 18 décembre 2026, quatre d'entre eux en ont
// pris 65 (`sdcpp.cjs`, de 27 à 46).
//
// QUAND LA DETTE SERA VIDE, `tsconfig.electron.json` passera à `noImplicitAny` et ce garde s'en ira.
import { beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import ts from "typescript";

const RACINE = resolve(__dirname, "../..");

/**
 * LA DETTE : les fichiers d'`electron/` qui portent encore un `any` implicite. Relevée le 2026-12-14
 * sur les 71 ; les 23 qui en portaient au plus six en sont sortis le jour même, et les sept que
 * master a ajoutés ensuite n'y sont pas entrés : ils sont typés. Elle ne peut que décroître : un
 * fichier qui n'en porte plus doit en sortir.
 */
const DETTE = new Set([
  "acestep-plan.cjs", "acestep.cjs", "apollo.cjs", "boite-attic.cjs", "calcul-automatique.cjs",
  "capacites-chemins.cjs", "ced.cjs", "chatterbox.cjs", "chemin-sur.cjs", "configuration.cjs",
  "export-node-zip.cjs", "extraire-archive.cjs", "fenetre-journal.cjs", "fenetres.cjs",
  "fichiers-de-l-application.cjs", "fichiers-ouverts.cjs", "hors-ligne.cjs", "ipc-ecriture-au-fil.cjs",
  "ipc-fichiers.cjs", "ipc-maj.cjs", "ipc-modeles.cjs", "ipc-moteurs.cjs", "ipc-pdf.cjs",
  "ipc-scripts.cjs", "journal-plantages.cjs", "lister-dossier.cjs", "main.cjs", "muscriptor.cjs",
  "navigation-et-pont.cjs", "parakeet.cjs", "parole.cjs", "permissions.cjs", "plantages-textes.cjs",
  "plantages.cjs", "preload-journal.cjs", "preload.cjs", "principal-occupe.cjs", "qwen3-asr.cjs",
  "roformer.cjs", "scripts-autorises.cjs", "sdcpp.cjs", "sdxs-image.cjs", "songsee.cjs",
  "stable-audio-3.cjs", "telechargement-modeles.cjs", "text2midi-cache.cjs", "text2midi.cjs",
  "travaux.cjs",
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
  // UNE COMPILATION POUR LES DEUX CAS : 369 fichiers, 2,7 s au repos, bien plus sous une passe.
  beforeAll(() => { erreurs = erreursSousNoImplicitAny(); }, 120_000);

  it("aucun fichier hors de la dette, et donc aucun .cjs neuf, ne laisse un any implicite", () => {
    const horsDette = [...erreurs].filter(([fichier]) => !DETTE.has(fichier.replace(/^electron\//, "")));
    const lignes = horsDette.flatMap(([, l]) => l);
    expect(lignes, `${horsDette.length} fichier(s) hors de la dette portent ${lignes.length} erreur(s) `
      + "sous noImplicitAny : typez-les en JSDoc").toEqual([]);
  });

  it("chaque fichier de la dette existe et porte encore une erreur : celui qui n'en a plus en sort", () => {
    const absents = [...DETTE].filter((nom) => !existsSync(join(RACINE, "electron", nom)));
    expect(absents, "fichiers de la dette introuvables dans electron/ : retirez-les de DETTE").toEqual([]);
    const propres = [...DETTE].filter((nom) => !erreurs.has(`electron/${nom}`));
    expect(propres, "fichiers sans any implicite encore en dette : retirez-les de DETTE").toEqual([]);
  });
});

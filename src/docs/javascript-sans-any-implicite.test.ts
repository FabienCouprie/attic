// docs/javascript-sans-any-implicite.test.ts — Garde-fou : les outils (`scripts/`), écrits en
// JavaScript, ne laissent aucun `any` implicite, hors de la dette que ce garde tient.
//
// POURQUOI CE GARDE EXISTE. `tsc -b` vérifie `scripts/`, mais sans `noImplicitAny` : un paramètre sans
// type y est un `any`, que rien ne vérifie. TypeScript ne règle pas cette option fichier par fichier, et
// il rapporte les erreurs de tout fichier qu'un programme charge : un projet strict qui exclurait les
// fichiers à faire les lirait encore à travers leurs `require`, et l'ordre de sortie serait celui du
// graphe. Ce garde compile donc `scripts/` comme `tsconfig.scripts.json`, avec `noImplicitAny`, et ne
// tolère d'erreur que dans les fichiers de sa dette. Relevé le 2026-12-18 : 444 erreurs dans 30 de ses
// 31 fichiers.
//
// LE PROCESSUS PRINCIPAL (`electron/`) EN EST SORTI LE 2026-12-19. Ce garde l'a tenu le premier
// (décision T5-B du 2026-12-14), de 1 299 erreurs à zéro. `tsconfig.electron.json` ne relâche plus
// `noImplicitAny`, et `tsc -b` y refuse lui-même un paramètre sans type.
//
// CE QU'IL EXIGE. Un fichier hors de la dette, et donc tout fichier neuf, ne porte aucune erreur sous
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
// QUAND LA DETTE SERA VIDE, `tsconfig.scripts.json` passera à `noImplicitAny` à son tour, et ce garde
// n'aura plus rien à tenir.
import { beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import ts from "typescript";

const RACINE = resolve(__dirname, "../..");

/**
 * LA DETTE : les fichiers de `scripts/` qui portent encore un `any` implicite, et le nombre d'erreurs
 * au-delà duquel chacun rougit. Relevée le 2026-12-18 ; les 11 fichiers qui en portaient au plus six n'y
 * sont pas entrés : ils sont typés. Les plafonds ne font que baisser.
 *
 * UNE LIGNE PAR FICHIER : deux branches qui en allègent deux n'entrent pas en conflit, et deux branches
 * qui allègent le même le font voir.
 */
const DETTE = new Map<string, number>([
  ["bilan-passe-e2e.mjs", 25],
  ["build-electron.cjs", 14],
  ["contrat-arbre.mjs", 31],
  ["contrat-changelog.mjs", 12],
  ["contrat-controles.mjs", 7],
  ["contrat-graphe.mjs", 10],
  ["contrat-noeud.mjs", 16],
  ["contrat-poussee.mjs", 20],
  ["download-asr-models.cjs", 19],
  ["download-kokoro.cjs", 13],
  ["download-magenta.cjs", 13],
  ["download-music-collection.cjs", 10],
  ["download-tts.cjs", 22],
  ["download-vosk-models.cjs", 12],
  ["lancer-le-paquet.cjs", 37],
  ["modeles.cjs", 44],
  ["modules-du-paquet.cjs", 19],
  ["outils-natifs.cjs", 24],
  ["verify-bundled-resources.cjs", 15],
  ["verser-changelog.mjs", 41],
]);

/**
 * Les erreurs de `scripts/` sous `noImplicitAny`, par fichier relatif à la racine. Une erreur sans
 * fichier (une option refusée) se range sous « (programme) », qui n'est jamais en dette.
 */
function erreursSousNoImplicitAny(): Map<string, string[]> {
  const chemin = join(RACINE, "tsconfig.scripts.json");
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

describe("scripts/ sans any implicite", () => {
  let erreurs = new Map<string, string[]>();
  const compte = (nom: string) => erreurs.get(`scripts/${nom}`)?.length ?? 0;
  const enDette = (fichier: string) =>
    fichier.startsWith("scripts/") && DETTE.has(fichier.slice("scripts/".length));
  // UNE SEULE COMPILATION, en quelques secondes au repos, bien plus sous une passe.
  beforeAll(() => { erreurs = erreursSousNoImplicitAny(); }, 120_000);

  it("aucun fichier hors de la dette, et donc aucun fichier neuf, ne laisse un any implicite", () => {
    const horsDette = [...erreurs].filter(([fichier]) => !enDette(fichier));
    const lignes = horsDette.flatMap(([, l]) => l);
    expect(lignes, `${horsDette.length} fichier(s) hors de la dette portent ${lignes.length} erreur(s) `
      + "sous noImplicitAny : typez-les en JSDoc").toEqual([]);
  });

  it("aucun fichier de la dette ne porte plus d'erreurs que son plafond", () => {
    const alourdis = [...DETTE].filter(([nom, plafond]) => compte(nom) > plafond)
      .map(([nom, plafond]) => `scripts/${nom} : ${compte(nom)} erreurs, pour un plafond de ${plafond}`);
    expect(alourdis, [
      "Ces fichiers en dette ont pris des any implicites : typez en JSDoc ce que vous venez d'y ajouter.",
      "Les lignes : npx tsc -p tsconfig.scripts.json --noImplicitAny. Le plafond, lui, ne remonte pas.",
    ].join("\n")).toEqual([]);
  });

  it("chaque fichier de la dette existe et porte encore une erreur : celui qui n'en a plus en sort", () => {
    const noms = [...DETTE.keys()];
    const absents = noms.filter((nom) => !existsSync(join(RACINE, "scripts", nom)));
    expect(absents, "fichiers de la dette introuvables dans scripts/ : retirez-les de la dette").toEqual([]);
    const propres = noms.filter((nom) => compte(nom) === 0);
    expect(propres, "fichiers sans any implicite encore en dette : retirez-les de la dette").toEqual([]);
  });

  it("un plafond s'abaisse dès que son fichier porte moins d'erreurs", () => {
    const alleges = [...DETTE].filter(([nom, plafond]) => compte(nom) > 0 && compte(nom) < plafond)
      .map(([nom, plafond]) => `["${nom}", ${compte(nom)}], au lieu de ${plafond}`);
    expect(alleges, "La dette a baissé : reportez-y ces plafonds, ils ne remontent plus").toEqual([]);
  });
});

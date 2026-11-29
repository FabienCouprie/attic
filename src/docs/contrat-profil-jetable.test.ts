// src/docs/contrat-profil-jetable.test.ts — Aucune épreuve ne lance Electron sur le profil de la personne.
//
// LE DÉFAUT, RELEVÉ LE 2026-11-08 SUR L'APPLICATION INSTALLÉE : un lecteur de nœud grisé à 0:00 après
// plusieurs jours d'ouverture. Passé un plafond en mémoire, Chromium pose les blobs les plus anciens
// sous `userData/blob_storage/<session>`, et TOUT processus qui démarre sur le même profil efface les
// dossiers de session qui ne sont pas le sien. Neuf épreuves sur seize lançaient Electron sans
// `--user-data-dir` : elles démarraient sur `%APPDATA%\attic`, le profil de l'application installée,
// et emportaient les octets des aperçus qu'elle montrait encore. Le 2026-11-28, elles étaient encore
// neuf sur vingt-neuf. Le lecteur se répare seul depuis (`src/ui/refaire-apercus.ts`) ; ce garde
// empêche la perte elle-même.
//
// LA RÈGLE, SUR LES DEUX FORMES QUI LANCENT ELECTRON dans le code de `tests-e2e/` :
//   · `launch(` de l'`_electron` de Playwright porte `--user-data-dir=` dans le tableau `args` QU'IL
//     ÉCRIT ;
//   · `spawn(`, `spawnSync(`, `execFile(` ou `execFileSync(` du binaire que le paquet `electron`
//     exporte le porte dans le tableau d'arguments QU'IL ÉCRIT, juste après le binaire. C'est la forme
//     de `journalDeDemarrage`, dans `demarrage-electron.ts`, qui lit la sortie du processus dès son
//     premier octet.
// Un tableau construit ailleurs et passé par son nom ne passe pas : ce garde lit une forme, et la
// forme doit se lire dans l'appel.
//
// TROIS PRÉCAUTIONS, chacune contre un vert qui ne prouverait rien :
//   · LE CODE SEUL, commentaires retirés. Les en-têtes de plusieurs épreuves nomment `--user-data-dir`
//     en toutes lettres ; cherché dans le texte, le drapeau y survivrait à son retrait de l'appel.
//     C'est le défaut de la première version de `contrat-serveur-de-specs.test.ts`.
//   · LES NOMS SONT LUS DANS LE CODE, et non supposés : l'alias de `_electron` dans son import, le
//     nom du binaire dans le `require("electron")` qui le donne. `_electron as electron` et `ELECTRON`
//     sont l'usage du dépôt, et rien ne les impose.
//   · LE GARDE COMPTE CE QU'IL A LU. Tout `.launch(` d'un fichier qui importe `_electron` doit être
//     un appel qu'il a reconnu, chacun de ces fichiers doit en porter au moins un, et tout emploi du
//     binaire doit être un lancement reconnu : un appel écrit dans une forme qu'il ne sait pas lire le
//     fait tomber, au lieu de passer sans être regardé.
//
// CE QU'IL NE VOIT PAS : la VALEUR du drapeau. `--user-data-dir=${process.env.APPDATA}` passerait.
// Les épreuves la prennent aujourd'hui de `mkdtempSync(join(tmpdir(), …))`, directement ou par
// `profilAvec` de `demarrage-electron.ts`.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = resolve(__dirname, "../..");
const DOSSIER = resolve(RACINE, "tests-e2e");

/**
 * Le code seul, commentaires retirés : la règle de `contrat-pilote-de-graphe.test.ts`, à une
 * différence près. Un commentaire de bloc y garde ses sauts de ligne, sans quoi la ligne rapportée
 * d'un appel fautif serait celle du code amputé de ses en-têtes, et non celle du fichier.
 */
const codeSeul = (s: string) => s
  .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
  .split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");

/**
 * Le bloc qui s'ouvre à `debut` sur `ouvrant`, jusqu'à son fermant, chaînes sautées.
 *
 * LES CHAÎNES SONT SAUTÉES parce qu'une parenthèse ou un crochet y est du texte : compté, il ferait
 * finir l'appel trop tôt ou trop tard, et un appel lu trop loin pourrait emprunter le drapeau de son
 * voisin. Rend `null` si le bloc ne se ferme pas, et le cas tombe alors au lieu de deviner.
 */
function bloc(code: string, debut: number, ouvrant: string, fermant: string): string | null {
  let profondeur = 0;
  for (let i = debut; i < code.length; i++) {
    const c = code[i];
    if (c === "\"" || c === "'" || c === "`") {
      let j = i + 1;
      while (j < code.length && code[j] !== c) j += code[j] === "\\" ? 2 : 1;
      i = j;
      continue;
    }
    if (c === ouvrant) profondeur++;
    else if (c === fermant && --profondeur === 0) return code.slice(debut, i + 1);
  }
  return null;
}

/** Les noms sous lesquels un fichier importe `_electron` de Playwright. */
function aliasDElectron(code: string): string[] {
  const noms: string[] = [];
  const imports = /import\s*\{([^}]*)\}\s*from\s*["'](?:@playwright\/test|playwright(?:-core)?)["']/g;
  for (const [, liste] of code.matchAll(imports)) {
    for (const m of liste.matchAll(/\b_electron\b(?:\s+as\s+(\w+))?/g)) noms.push(m[1] ?? "_electron");
  }
  return noms;
}

/** Les noms sous lesquels un fichier tient le chemin du binaire, et où chacun est déclaré. */
function binairesDElectron(code: string): { nom: string; declaration: number }[] {
  const formes = [
    /\b(?:const|let|var)\s+(\w+)\s*=\s*(?:createRequire\([^)]*\)|require)\(\s*["']electron["']\s*\)/g,
    /\bimport\s+(\w+)\s+from\s*["']electron["']/g,
  ];
  return formes.flatMap((f) => [...code.matchAll(f)].map((m) => ({
    nom: m[1], declaration: m.index! + m[0].search(new RegExp(`(?<![\\w$])${m[1]}(?![\\w$])`)),
  })));
}

interface Lancement { fichier: string; ligne: number; appel: string | null; args: string | null }
interface Releve { fichier: string; lancements: Lancement[]; nonLus: string[] }

/** Les lancements d'Electron d'un fichier, sous ses deux formes, et ce qu'il emploie sans que ce garde le lise. */
function lancementsDe(fichier: string, source: string): Releve | null {
  const code = codeSeul(source);
  const ligne = (i: number) => code.slice(0, i).split("\n").length;
  const alias = aliasDElectron(code);
  const binaires = binairesDElectron(code);
  if (alias.length === 0 && binaires.length === 0) return null;
  const lancements: Lancement[] = [];
  const nonLus: string[] = [];

  let reconnus = 0;
  for (const nom of alias) {
    for (const m of code.matchAll(new RegExp(`(?<![\\w.$])${nom}\\s*\\.\\s*launch\\s*\\(`, "g"))) {
      const appel = bloc(code, m.index! + m[0].length - 1, "(", ")");
      const debutArgs = appel ? /\bargs\s*:\s*\[/.exec(appel) : null;
      const args = appel && debutArgs ? bloc(appel, debutArgs.index + debutArgs[0].length - 1, "[", "]") : null;
      lancements.push({ fichier, ligne: ligne(m.index!), appel, args });
      reconnus++;
    }
  }
  const launchs = [...code.matchAll(/\.\s*launch\s*\(/g)].length;
  if (alias.length > 0 && (reconnus === 0 || reconnus !== launchs)) {
    nonLus.push(`${reconnus} lancement(s) reconnu(s) sous ${alias.join(", ")}, ${launchs} « .launch( »`);
  }

  for (const { nom, declaration } of binaires) {
    for (const m of code.matchAll(new RegExp(`(?<![\\w.$])${nom}(?![\\w$])`, "g"))) {
      if (m.index === declaration) continue;
      const avant = /\b(?:spawn|spawnSync|execFile|execFileSync)\s*\(\s*$/.exec(code.slice(0, m.index));
      if (!avant) { nonLus.push(`${nom} employé hors d'un lancement reconnu, ligne ${ligne(m.index!)}`); continue; }
      const appel = bloc(code, avant.index + avant[0].lastIndexOf("("), "(", ")");
      const suite = appel ? new RegExp(`^\\(\\s*${nom}\\s*,\\s*\\[`).exec(appel) : null;
      const args = appel && suite ? bloc(appel, suite[0].length - 1, "[", "]") : null;
      lancements.push({ fichier, ligne: ligne(m.index!), appel, args });
    }
  }
  return { fichier, lancements, nonLus };
}

function relever(): Releve[] {
  const fichiers = readdirSync(DOSSIER, { recursive: true })
    .filter((f): f is string => typeof f === "string" && /\.(ts|tsx|mts|cts|js|mjs|cjs)$/.test(f))
    .sort();
  return fichiers.map((f) => lancementsDe(f, readFileSync(resolve(DOSSIER, f), "utf8")))
    .filter((r): r is Releve => r !== null);
}

describe("les épreuves qui lancent Electron", () => {
  it("TOUT LANCEMENT PORTE `--user-data-dir` DANS LES ARGUMENTS QU'IL ÉCRIT", () => {
    const lancements = relever().flatMap((r) => r.lancements);
    // L'INSTRUMENT MESURE D'ABORD SA PROPRE CÉCITÉ : un alias mal lu rendrait zéro appel, et zéro
    // appel n'a aucun défaut.
    expect(lancements.length, "aucun lancement d'Electron trouvé dans `tests-e2e/` : l'alias ou le motif est faux")
      .toBeGreaterThan(0);

    const fautifs = lancements
      .filter((l) => !l.args || !l.args.includes("--user-data-dir="))
      .map((l) => `${l.fichier}:${l.ligne}  ${l.appel === null ? "appel illisible" : l.args === null ? "aucun tableau d'arguments écrit dans l'appel" : l.args}`);
    expect(fautifs, [
      "Ces épreuves lancent Electron sans profil jetable. Elles démarrent alors sur `%APPDATA%\\attic`,",
      "le profil de l'application installée, et Chromium y efface au démarrage les blobs que l'instance",
      "qui tourne a posés sur le disque : ses lecteurs perdent leur son. Créer le profil par",
      "`mkdtempSync(join(tmpdir(), \"attic-profil-…-\"))` ou `profilAvec`, le passer par",
      "`--user-data-dir=${profil}` dans les arguments, et l'effacer par `effacerProfil` après l'arrêt.",
    ].join("\n")).toEqual([]);
  });

  it("CHAQUE LANCEMENT D'UN FICHIER QUI TIENT ELECTRON EST UN APPEL QUE CE GARDE A LU", () => {
    const illisibles = relever().flatMap((r) => r.nonLus.map((n) => `${r.fichier} : ${n}`));
    expect(illisibles, [
      "Ces fichiers tiennent `_electron` ou le binaire d'Electron, et portent un lancement que ce garde",
      "ne sait pas attribuer : un appel par un autre nom, ou une forme qu'il ne lit pas. Il passerait",
      "sans être regardé. Réécrire l'appel sous le nom importé, ou étendre `lancementsDe`.",
    ].join("\n")).toEqual([]);
  });
});

// scripts/verser-changelog.test.ts — Le versement des fragments de `changelog.d/` dans `CHANGELOG.md`.
//
// CE QUE CE TEST TIENT. Le texte versé est comparé à l'attendu ligne pour ligne, et non à un motif :
// un versement faux, une entrée sous la mauvaise section, dans le mauvais ordre ou une ligne vide
// de trop, fait rougir. Chaque faute que le lecteur doit refuser a son cas, et le versement refusé
// n'écrit rien. Le script lancé est éprouvé sur une copie dans un dossier temporaire, par son
// `--racine`.
//
// LE GARDE DU DÉPÔT est le dernier cas : chaque fragment en attente dans le vrai `changelog.d/` se
// verse sans faute sur le vrai `CHANGELOG.md`. Une faute de forme fait donc rougir la pull request
// qui l'apporte, et non le versement des semaines après. Les cas des fautes prouvent que ce même
// lecteur les voit : un garde vert sur un dossier sain ne dit rien tant qu'on ne l'a pas vu rouge.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { lireDossier, lireFragment, principal, verser } from "./verser-changelog.mjs";

type Faute = { fichier: string; ligne: number; raison: string };
type Resultat = { texte: string | null; fautes: Faute[]; versees: string[] };

const lignes = (...l: string[]) => l.join("\n");

const CHANGELOG = lignes(
  "# Changelog", "", "Introduction.", "", "## [Unreleased]", "",
  "### Added", "", "- **ANCIENNE ENTRÉE AJOUTÉE.** Texte.", "  - Détail.", "",
  "### Fixed", "", "- **ANCIENNE CORRECTION.** Texte.", "",
  "## [1.0.0] — 2026-01-01", "", "### Added", "", "- **PUBLIÉE.** Texte.", "",
);

const verserTout = (changelog: string, ...fragments: [string, string][]): Resultat =>
  verser(changelog, fragments.map(([nom, texte]) => ({ nom, texte })));

describe("verser", () => {
  it("verse une entrée en tête de sa section, sans toucher au reste", () => {
    const r = verserTout(CHANGELOG, ["2026-12-12-neuve.md", lignes("### Added", "", "- **NEUVE.** Texte.", "  - Détail neuf.", "")]);
    expect(r.fautes).toEqual([]);
    expect(r.texte).toBe(lignes(
      "# Changelog", "", "Introduction.", "", "## [Unreleased]", "",
      "### Added", "", "- **NEUVE.** Texte.", "  - Détail neuf.", "",
      "- **ANCIENNE ENTRÉE AJOUTÉE.** Texte.", "  - Détail.", "",
      "### Fixed", "", "- **ANCIENNE CORRECTION.** Texte.", "",
      "## [1.0.0] — 2026-01-01", "", "### Added", "", "- **PUBLIÉE.** Texte.", "",
    ));
    expect(r.versees).toEqual(["2026-12-12-neuve.md"]);
  });

  it("range la date la plus récente d'abord, puis le sujet dans l'ordre alphabétique", () => {
    const entree = (titre: string) => lignes("### Fixed", "", `- **${titre}.** Texte.`);
    const r = verserTout(CHANGELOG,
      ["2026-12-10-zeta.md", entree("ZETA")],
      ["2026-12-12-beta.md", entree("BETA")],
      ["2026-11-30-a.md", entree("A")],
      ["2026-12-12-alpha.md", entree("ALPHA")],
    );
    expect(r.versees).toEqual(["2026-12-12-alpha.md", "2026-12-12-beta.md", "2026-12-10-zeta.md", "2026-11-30-a.md"]);
    const titres = (r.texte ?? "").split("\n").filter((l) => l.startsWith("- **")).slice(1, 6);
    expect(titres).toEqual([
      "- **ALPHA.** Texte.", "- **BETA.** Texte.", "- **ZETA.** Texte.", "- **A.** Texte.", "- **ANCIENNE CORRECTION.** Texte.",
    ]);
  });

  it("verse un fragment à deux sections, ses entrées dans leur ordre, et crée les sections absentes à leur place", () => {
    const r = verserTout(CHANGELOG, ["2026-12-12-deux.md", lignes(
      "### Security", "", "- **SÛRETÉ.** Texte.", "",
      "### Changed", "", "- **PREMIÈRE.** Texte.", "", "- **SECONDE.** Texte.", "  - Détail.", "",
      "### Fixed", "", "- **CORRIGÉE.** Voir « Changed ».", "",
    )]);
    expect(r.fautes).toEqual([]);
    expect(r.texte).toBe(lignes(
      "# Changelog", "", "Introduction.", "", "## [Unreleased]", "",
      "### Added", "", "- **ANCIENNE ENTRÉE AJOUTÉE.** Texte.", "  - Détail.", "",
      "### Changed", "", "- **PREMIÈRE.** Texte.", "", "- **SECONDE.** Texte.", "  - Détail.", "",
      "### Fixed", "", "- **CORRIGÉE.** Voir « Changed ».", "", "- **ANCIENNE CORRECTION.** Texte.", "",
      "### Security", "", "- **SÛRETÉ.** Texte.", "",
      "## [1.0.0] — 2026-01-01", "", "### Added", "", "- **PUBLIÉE.** Texte.", "",
    ));
  });

  it("verse dans une partie non publiée vide, au lendemain d'une publication", () => {
    const publie = lignes("# Changelog", "", "## [Unreleased]", "", "## [1.0.0] — 2026-01-01", "", "### Added", "", "- **PUBLIÉE.** Texte.", "");
    const r = verserTout(publie,
      ["2026-12-12-a.md", lignes("### Fixed", "", "- **CORRIGÉE.** Texte.")],
      ["2026-12-12-b.md", lignes("### Added", "", "- **AJOUTÉE.** Texte.")],
    );
    expect(r.texte).toBe(lignes(
      "# Changelog", "", "## [Unreleased]", "",
      "### Added", "", "- **AJOUTÉE.** Texte.", "",
      "### Fixed", "", "- **CORRIGÉE.** Texte.", "",
      "## [1.0.0] — 2026-01-01", "", "### Added", "", "- **PUBLIÉE.** Texte.", "",
    ));
  });

  it("lit un fragment écrit en CRLF et garde les fins de ligne du CHANGELOG", () => {
    const r = verserTout(CHANGELOG, ["2026-12-12-crlf.md", "### Fixed\r\n\r\n- **EN CRLF.** Texte.\r\n  - Détail.\r\n"]);
    expect(r.texte).toContain(lignes("### Fixed", "", "- **EN CRLF.** Texte.", "  - Détail.", "", "- **ANCIENNE CORRECTION.**"));
    expect(r.texte).not.toContain("\r");
  });
});

describe("les fautes, et le versement qui refuse tout", () => {
  const SAIN = lignes("### Fixed", "", "- **SAINE.** Texte.");
  // Le texte des fragments mal nommés est sain, et autre que SAIN, qui serait sinon un doublon.
  const AUTRE = lignes("### Fixed", "", "- **AUTRE.** Texte.");
  const CAS: [string, string, string, RegExp, number][] = [
    ["un nom sans date", "notes.md", AUTRE, /nom hors de la forme/, 0],
    ["un sujet en majuscules", "2026-12-12-Majuscule.md", AUTRE, /nom hors de la forme/, 0],
    ["une date impossible", "2026-02-31-x.md", AUTRE, /date impossible : 2026-02-31/, 0],
    ["du texte avant le premier titre", "2026-12-12-x.md", lignes("Préambule.", "### Fixed", "", "- **A.** b"), /texte avant le premier titre/, 1],
    ["une section inconnue", "2026-12-12-x.md", lignes("### Fixes", "", "- **A.** b"), /section inconnue « Fixes »/, 1],
    ["une section en double", "2026-12-12-x.md", lignes("### Fixed", "", "- **A.** b", "", "### Fixed", "", "- **B.** c"), /section « Fixed » en double/, 5],
    ["une section vide", "2026-12-12-x.md", lignes("### Fixed", "", "### Added", "", "- **A.** b"), /section « Fixed » vide/, 1],
    ["une entrée sans titre en gras", "2026-12-12-x.md", lignes("### Fixed", "", "- **A.** b", "", "- pas de titre en gras"), /commence par « - \*\* »/, 5],
    ["une phrase en colonne 0", "2026-12-12-x.md", lignes("### Fixed", "", "- **A.** b", "Une suite non décalée."), /commence par « - \*\* »/, 4],
    ["un titre de niveau 2", "2026-12-12-x.md", lignes("### Fixed", "", "- **A.** b", "", "## [Unreleased]"), /titre de niveau 1 ou 2/, 5],
    ["un fragment vide", "2026-12-12-x.md", "", /fragment vide/, 0],
  ];

  for (const [quoi, nom, texte, raison, ligne] of CAS) {
    it(`refuse ${quoi}, et ne verse rien, pas même le fragment sain`, () => {
      const r = verserTout(CHANGELOG, ["2026-12-12-saine.md", SAIN], [nom, texte]);
      expect(r.texte).toBeNull();
      expect(r.versees).toEqual([]);
      expect(r.fautes).toHaveLength(1);
      expect(r.fautes[0]).toMatchObject({ fichier: `changelog.d/${nom}`, ligne });
      expect(r.fautes[0].raison).toMatch(raison);
    });
  }

  it("refuse une entrée déjà versée, et une entrée apportée par deux fragments", () => {
    const deja = verserTout(CHANGELOG, ["2026-12-12-x.md", lignes("### Fixed", "", "- **ANCIENNE CORRECTION.** Texte.")]);
    expect(deja.texte).toBeNull();
    expect(deja.fautes.map((f) => f.raison)).toEqual(["entrée déjà dans le CHANGELOG : versement en double ?"]);
    const doublon = verserTout(CHANGELOG, ["2026-12-12-a.md", SAIN], ["2026-12-12-b.md", SAIN]);
    expect(doublon.fautes.map((f) => f.raison)).toEqual(["entrée en double, déjà apportée par 2026-12-12-a.md"]);
  });

  it("refuse un CHANGELOG sans partie non publiée", () => {
    const r = verserTout(lignes("# Changelog", "", "## [1.0.0]", ""), ["2026-12-12-x.md", SAIN]);
    expect(r.fautes).toEqual([{ fichier: "CHANGELOG.md", ligne: 0, raison: "aucune ligne « ## [Unreleased] »" }]);
  });

  it("dit toutes les fautes d'un fragment, chacune à sa ligne", () => {
    const lu = lireFragment("2026-12-12-x.md", lignes("### Fixed", "", "- **A.** b", "orpheline", "", "### Other", "- **B.** c"));
    expect(lu.fautes.map((f: Faute) => f.ligne)).toEqual([4, 6]);
  });
});

describe("le script lancé, sur une copie", () => {
  const bac = mkdtempSync(join(tmpdir(), "attic-verser-"));
  afterAll(() => rmSync(bac, { recursive: true, force: true }));
  let rang = 0;
  const copie = (fragments: Record<string, string>) => {
    rang += 1;
    const racine = join(bac, `copie-${rang}`);
    mkdirSync(join(racine, "changelog.d"), { recursive: true });
    writeFileSync(join(racine, "CHANGELOG.md"), CHANGELOG);
    writeFileSync(join(racine, "changelog.d", "README.md"), "# Les fragments\n");
    for (const [nom, texte] of Object.entries(fragments)) writeFileSync(join(racine, "changelog.d", nom), texte);
    return racine;
  };
  const FRAGMENT = lignes("### Fixed", "", "- **NEUVE.** Texte.", "");

  it("en essai, montre l'entrée et n'écrit ni ne retire rien", () => {
    const racine = copie({ "2026-12-12-neuve.md": FRAGMENT });
    const r = principal(["--essai", "--racine", racine], "nulle-part");
    expect(r.code).toBe(0);
    expect(r.sortie).toContain("ESSAI : rien n'est écrit");
    expect(r.sortie).toContain(lignes("### Fixed", "", "- **NEUVE.** Texte."));
    expect(readFileSync(join(racine, "CHANGELOG.md"), "utf8")).toBe(CHANGELOG);
    expect(readdirSync(join(racine, "changelog.d")).sort()).toEqual(["2026-12-12-neuve.md", "README.md"]);
  });

  it("verse, retire le fragment, et garde le README", () => {
    const racine = copie({ "2026-12-12-neuve.md": FRAGMENT });
    const r = principal(["--racine", racine], "nulle-part");
    expect(r.code).toBe(0);
    expect(readFileSync(join(racine, "CHANGELOG.md"), "utf8"))
      .toBe(verserTout(CHANGELOG, ["2026-12-12-neuve.md", FRAGMENT]).texte);
    expect(readdirSync(join(racine, "changelog.d"))).toEqual(["README.md"]);
  });

  it("sur une faute, sort en 1 sans rien écrire ni retirer", () => {
    const racine = copie({ "2026-12-12-neuve.md": FRAGMENT, "2026-12-12-fausse.md": lignes("### Fixes", "", "- **X.** y") });
    const r = principal(["--racine", racine], "nulle-part");
    expect(r.code).toBe(1);
    expect(r.erreurs).toContain("changelog.d/2026-12-12-fausse.md:1 : section inconnue « Fixes »");
    expect(readFileSync(join(racine, "CHANGELOG.md"), "utf8")).toBe(CHANGELOG);
    expect(readdirSync(join(racine, "changelog.d")).sort()).toEqual(["2026-12-12-fausse.md", "2026-12-12-neuve.md", "README.md"]);
  });

  it("sans fragment, ne fait rien", () => {
    const racine = copie({});
    expect(principal(["--racine", racine], "nulle-part")).toMatchObject({ code: 0, sortie: expect.stringContaining("rien à verser") });
    expect(readFileSync(join(racine, "CHANGELOG.md"), "utf8")).toBe(CHANGELOG);
  });
});

describe("le garde du dépôt", () => {
  it("chaque fragment en attente dans changelog.d/ se verse sans faute sur CHANGELOG.md", () => {
    const racine = resolve(__dirname, "..");
    expect(existsSync(join(racine, "changelog.d", "README.md")), "changelog.d/README.md est absent").toBe(true);
    const fragments = lireDossier(racine);
    const r = verser(readFileSync(join(racine, "CHANGELOG.md"), "utf8"), fragments) as Resultat;
    expect(r.fautes.map((f) => `${f.fichier}:${f.ligne} : ${f.raison}`)).toEqual([]);
    expect(r.versees).toHaveLength(fragments.length);
  });
});

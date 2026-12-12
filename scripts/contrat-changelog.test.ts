// scripts/contrat-changelog.test.ts — Le contrat du changelog refuse-t-il qu'une branche de travail
// écrive dans `CHANGELOG.md`, et laisse-t-il passer le versement, la fusion de master et la branche
// ouverte avant lui ?
//
// SUR UN VRAI DÉPÔT, comme le test du contrat d'arbre : le contrat compare les empreintes que git
// donne au CHANGELOG de l'index, de l'arbre, de `HEAD`, d'`origin/master` et de `MERGE_HEAD`. Un
// faux `git` prouverait seulement que mes chaînes s'accordent entre elles. Le contrat est lancé
// comme le crochet le lance : la charge en JSON sur l'entrée, le code de sortie et ce qu'il dit.
//
// LES CAS QUI COMPTENT LE PLUS sont ceux qui doivent PASSER : la fusion de master qui apporte un
// versement, la branche ouverte avant le contrat dont `HEAD` porte déjà son entrée, et la reprise de
// la version de master pour déplacer son entrée en fragment. Un contrat qui les refuserait serait
// contourné dès le premier jour.
import { spawnSync, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { dossiersDesCommits } from "./contrat-changelog.mjs";

const CONTRAT = resolve(__dirname, "contrat-changelog.mjs");
const V1 = "# Changelog\n\n## [Unreleased]\n\n### Fixed\n\n- **UNE.** Texte.\n";
const V2 = V1.replace("### Fixed\n\n", "### Fixed\n\n- **VERSÉE SUR MASTER.** Texte.\n\n");
const ENTREE_DE_LA_BRANCHE = V1.replace("### Fixed\n\n", "### Fixed\n\n- **DE LA BRANCHE.** Texte.\n\n");

let bac = "";
let depot = "";
let sansFragments = "";
let env: NodeJS.ProcessEnv = {};

const git = (dossier: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: dossier, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env }).trim();
const ecrire = (texte: string) => writeFileSync(join(depot, "CHANGELOG.md"), texte);

/** Le contrat lancé comme le crochet le lance. */
function lancer(charge: Record<string, unknown>) {
  const r = spawnSync(process.execPath, [CONTRAT], { input: JSON.stringify(charge), encoding: "utf8", env });
  return { code: r.status, erreurs: r.stderr };
}
const editer = (fichier: string, cwd = depot, outil = "Edit") =>
  lancer({ tool_name: outil, cwd, tool_input: { file_path: fichier } });
const commiter = (commande = "git commit -m essai", cwd = depot, outil = "Bash") =>
  lancer({ tool_name: outil, cwd, tool_input: { command: commande } });

beforeAll(() => {
  bac = realpathSync(mkdtempSync(join(tmpdir(), "attic-changelog-")));
  env = {
    ...process.env,
    GIT_AUTHOR_NAME: "Essai", GIT_AUTHOR_EMAIL: "essai@local",
    GIT_COMMITTER_NAME: "Essai", GIT_COMMITTER_EMAIL: "essai@local",
    GIT_CONFIG_GLOBAL: join(bac, "pas-de-config"), GIT_CONFIG_SYSTEM: join(bac, "pas-de-config"),
  };
  depot = join(bac, "attic");
  mkdirSync(join(depot, "changelog.d"), { recursive: true });
  mkdirSync(join(depot, "docs"));
  git(depot, "init", "-q", "--initial-branch=master");
  ecrire(V1);
  writeFileSync(join(depot, "changelog.d", "README.md"), "# Les fragments\n");
  git(depot, "add", ".");
  git(depot, "commit", "-q", "-m", "racine", "--no-gpg-sign");
  // MASTER A REÇU UN VERSEMENT depuis que la branche de travail en est partie.
  git(depot, "switch", "-q", "-c", "travail");
  git(depot, "switch", "-q", "master");
  ecrire(V2);
  git(depot, "commit", "-q", "-am", "versement", "--no-gpg-sign");
  git(depot, "update-ref", "refs/remotes/origin/master", "HEAD");
  git(depot, "switch", "-q", "travail");

  sansFragments = join(bac, "autre");
  mkdirSync(sansFragments);
  git(sansFragments, "init", "-q", "--initial-branch=master");
  writeFileSync(join(sansFragments, "CHANGELOG.md"), V1);
  git(sansFragments, "add", ".");
  git(sansFragments, "commit", "-q", "-m", "racine", "--no-gpg-sign");
});

afterEach(() => {
  rmSync(join(depot, ".git", "MERGE_HEAD"), { force: true });
  git(depot, "restore", "--source=HEAD", "--staged", "--worktree", "--", "CHANGELOG.md");
  git(depot, "switch", "-q", "travail");
});

afterAll(() => rmSync(bac, { recursive: true, force: true }));

describe("une écriture par Edit, Write ou MultiEdit", () => {
  it("refuse le CHANGELOG de la racine sur une branche de travail, et dit le fragment à écrire", () => {
    const r = editer(join(depot, "CHANGELOG.md"));
    expect(r.code).toBe(2);
    expect(r.erreurs).toContain("REFUSÉ : une écriture dans CHANGELOG.md, sur la branche « travail »");
    expect(r.erreurs).toContain("changelog.d/AAAA-MM-JJ-<sujet>.md");
    expect(editer("CHANGELOG.md", depot, "Write").code).toBe(2);
    expect(editer(join(depot, "changelog.md"), depot, "MultiEdit").code).toBe(2);
  });

  it("laisse passer un fragment, un CHANGELOG hors de la racine et un dépôt sans fragments", () => {
    expect(editer(join(depot, "changelog.d", "2026-12-12-x.md")).code).toBe(0);
    expect(editer(join(depot, "docs", "CHANGELOG.md")).code).toBe(0);
    expect(editer(join(sansFragments, "CHANGELOG.md"), sansFragments).code).toBe(0);
  });

  it("laisse passer une branche changelog/…, et refuse une tête détachée", () => {
    git(depot, "switch", "-q", "-c", "changelog/versement-essai");
    expect(editer(join(depot, "CHANGELOG.md")).code).toBe(0);
    git(depot, "switch", "-q", "--detach", "travail");
    const r = editer(join(depot, "CHANGELOG.md"));
    expect(r.code).toBe(2);
    expect(r.erreurs).toContain("« tête détachée »");
  });
});

describe("un git commit", () => {
  it("passe quand le CHANGELOG n'a pas changé", () => {
    expect(commiter().code).toBe(0);
  });

  it("refuse un CHANGELOG modifié sur le disque, puis dans l'index, et dit comment repartir", () => {
    ecrire(ENTREE_DE_LA_BRANCHE);
    const surDisque = commiter("git commit -am essai");
    expect(surDisque.code).toBe(2);
    expect(surDisque.erreurs).toContain("modifié (dans l'arbre de travail)");
    expect(surDisque.erreurs).toContain("git restore --source=HEAD --staged --worktree -- CHANGELOG.md");
    git(depot, "add", "CHANGELOG.md");
    expect(commiter().erreurs).toContain("modifié (dans l'index et dans l'arbre de travail)");
  });

  it("refuse un CHANGELOG supprimé", () => {
    unlinkSync(join(depot, "CHANGELOG.md"));
    expect(commiter().code).toBe(2);
  });

  it("lit le dossier du -C, en PowerShell comme en Bash, et se tait sur une autre commande git", () => {
    ecrire(ENTREE_DE_LA_BRANCHE);
    expect(commiter(`git -C "${depot}" commit -m essai`, bac, "PowerShell").code).toBe(2);
    expect(commiter("git status && git diff", depot).code).toBe(0);
    expect(commiter(`git -C "${sansFragments}" commit -m essai`, depot).code).toBe(0);
  });

  it("laisse passer la version de master, celle d'une fusion en cours, et une branche changelog/…", () => {
    // DÉPLACER SON ENTRÉE EN FRAGMENT : la branche reprend le CHANGELOG de master.
    ecrire(V2);
    git(depot, "add", "CHANGELOG.md");
    expect(commiter().code).toBe(0);
    // UNE FUSION EN COURS, dont l'autre côté porte une troisième version.
    const autre = V2.replace("**UNE.**", "**UNE, CORRIGÉE SUR UNE BRANCHE changelog/.**");
    git(depot, "restore", "--source=HEAD", "--staged", "--worktree", "--", "CHANGELOG.md");
    git(depot, "switch", "-q", "-c", "changelog/correction", "master");
    ecrire(autre);
    expect(commiter("git commit -am correction --no-gpg-sign").code).toBe(0);
    git(depot, "commit", "-q", "-am", "correction", "--no-gpg-sign");
    const tete = git(depot, "rev-parse", "HEAD");
    git(depot, "switch", "-q", "travail");
    ecrire(autre);
    expect(commiter().code).toBe(2);
    writeFileSync(join(depot, ".git", "MERGE_HEAD"), `${tete}\n`);
    expect(commiter().code).toBe(0);
  });
});

describe("la lecture de la commande", () => {
  it("trouve chaque git commit, son -C et ses options globales", () => {
    const d = resolve(bac, "depart");
    expect(dossiersDesCommits(`git -C "x y" commit -m a`, d)).toEqual([resolve(d, "x y")]);
    expect(dossiersDesCommits("git status && git commit -am x", d)).toEqual([d]);
    expect(dossiersDesCommits("git -C a -C b --no-pager commit", d)).toEqual([resolve(d, "a", "b")]);
    expect(dossiersDesCommits("git log --oneline; git show HEAD", d)).toEqual([]);
  });

  it("lit une longue suite de -C \"\" en temps linéaire", () => {
    // LE PREMIER MOTIF LISAIT `""` DE DEUX FAÇONS, relevé par CodeQL sur la PR #638 : 347 ms à 22
    // répétitions, le quadruple à chaque paire de plus, soit plusieurs secondes ici, avant chaque
    // commande de la session.
    const d = resolve(bac, "depart");
    const debut = performance.now();
    expect(dossiersDesCommits(`git${' -C ""'.repeat(26)} status`, d)).toEqual([]);
    expect(dossiersDesCommits(`git${' -C ""'.repeat(26)} commit`, d)).toEqual([d]);
    expect(performance.now() - debut).toBeLessThan(100);
  });
});

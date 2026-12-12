#!/usr/bin/env node
// scripts/contrat-changelog.mjs : refuser qu'une branche de travail écrive dans `CHANGELOG.md`.
//
// POURQUOI CE SCRIPT EXISTE. Chaque pull request écrivait son entrée en tête d'une section de
// `## [Unreleased]`, à la même ligne que toutes les autres, et chaque fusion dans `master` remettait
// donc en conflit toutes les pull requests ouvertes. Le 2026-11-22, #436 et #439 ont été reprises
// trois fois, et Fabien a pris pour une intégration continue en échec ce qui était le même conflit
// revenu. Le 2026-12-12, c'est arrivé à #624, #628, #630, #631, #632 et #635, parfois deux fois
// chacune, alors que leur intégration continue était verte. Fabien a retenu le même jour un fichier
// par changement, `changelog.d/AAAA-MM-JJ-<sujet>.md`, versé dans le CHANGELOG sur son ordre par
// `npm run changelog:verser`, puis : « contractualise cette solution dans agent.md elle y a sa place ».
//
// LA RÈGLE. Hors d'une branche `changelog/…`, `CHANGELOG.md` ne change pas : l'entrée d'un
// changement s'écrit dans un fragment neuf. Une branche `changelog/…` s'ouvre sur l'ordre de Fabien,
// et trois choses s'y font : le versement, la publication d'une version, qui s'écrit à la main (le
// commit de la 5.1.3, `890c8762`, y ajoutait un paragraphe de résumé), et la correction d'une entrée
// déjà versée. Le nom de la branche est l'exception déclarée, visible dans la pull request, comme le
// commentaire `# exception-arbre:` du contrat d'arbre.
//
// CE QU'IL REFUSE, dans un dépôt qui a un dossier `changelog.d/`, hors d'une branche `changelog/…` :
//   1. Avant Edit, Write ou MultiEdit, toute écriture dans le `CHANGELOG.md` de la racine du dépôt.
//      C'est la voie ordinaire, et elle est arrêtée avant d'écrire.
//   2. Avant Bash ou PowerShell, un `git commit` quand le `CHANGELOG.md` de l'index ou de l'arbre de
//      travail n'est ni celui de `HEAD`, ni celui d'`origin/master`, ni celui de `MERGE_HEAD`. Les
//      versions se comparent par l'empreinte que git leur donne, fins de ligne normalisées : ce
//      n'est pas la commande qui est jugée mais son effet, de sorte qu'une écriture par `sed`, par un
//      script ou par une redirection est arrêtée au commit. Une fusion de `master` qui apporte un
//      versement passe, le fichier étant alors celui de `master` ; une branche ouverte avant ce
//      contrat, dont `HEAD` porte déjà son entrée, passe aussi tant qu'elle n'y touche plus.
//
// CE QU'IL NE VOIT PAS : un commit fait par `git merge`, `git rebase --continue` ou
// `git cherry-pick` ; un `git commit` lancé depuis un dossier que la ligne ne dit pas (un `cd` en
// tête) ; tout ce qui se fait hors de Claude Code ; une session dont l'arbre n'a pas encore fusionné
// `master`, puisque ni ce script ni `changelog.d/` n'y sont. La règle les couvre quand même, et
// `AGENTS.md` l'écrit pour les harnais sans hooks.
//
// Branché en `PreToolUse` : refuser AVANT est tout l'objet. Après, l'entrée est écrite, et la
// pull request qui la porte retombe en conflit à chaque fusion.
//
// Code de sortie 2 : l'action est bloquée et le texte de stderr est rendu à l'agent. Toute erreur
// interne sort en 0 : un garde-fou qui casse la session ne garde plus rien.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import chemins from "node:path";
import { fileURLToPath } from "node:url";

const FICHIER = "CHANGELOG.md";
const BRANCHE_DU_VERSEMENT = /^changelog\//;
/** La branche protégée du dépôt, lue dans sa référence distante locale : aucun réseau ici. */
const BASE = "origin/master";
/** L'empreinte d'un fichier absent, pour comparer une suppression comme un contenu. */
const ABSENT = "absent";

/** Un `git` lancé dans `dossier`, qui rend sa sortie, ou `null` s'il a échoué. Aucune écriture. */
function faireGit(dossier) {
  return (...args) => {
    try {
      return execFileSync("git", ["-C", dossier, ...args], {
        encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000,
      }).trim();
    } catch {
      return null;
    }
  };
}

/** Le dépôt vu depuis `dossier`, s'il tient ses entrées en fragments : sa racine et sa branche. */
function depotAFragments(dossier) {
  if (!existsSync(dossier)) return null;
  const git = faireGit(dossier);
  const racine = git("rev-parse", "--show-toplevel");
  if (!racine || !existsSync(chemins.join(racine, "changelog.d"))) return null;
  // Une tête détachée n'a pas de nom : elle n'est pas une branche `changelog/…`.
  const branche = git("symbolic-ref", "--short", "-q", "HEAD") ?? "";
  return { racine, branche, git: faireGit(racine) };
}

/** Une écriture par Edit, Write ou MultiEdit : refusée si elle vise le CHANGELOG de la racine. */
export function jugerEcriture(fichier, depart) {
  if (!fichier) return null;
  const absolu = chemins.resolve(depart, fichier);
  if (chemins.basename(absolu).toLowerCase() !== FICHIER.toLowerCase()) return null;
  const dossier = chemins.dirname(absolu);
  // LA RACINE SE LIT PAR LE PRÉFIXE, et non en comparant deux chemins : git rend `E:/…` en
  // chemin long, et le dossier temporaire de l'intégration continue Windows est un nom court
  // `RUNNER~1`, qui a déjà fait refuser au contrat d'arbre trois arbres légitimes.
  if (!existsSync(dossier) || faireGit(dossier)("rev-parse", "--show-prefix") !== "") return null;
  const depot = depotAFragments(dossier);
  if (!depot || BRANCHE_DU_VERSEMENT.test(depot.branche)) return null;
  return { quoi: "ecriture", branche: depot.branche, ou: [] };
}

// `git`, ses options globales, puis `commit`. Le dossier est celui de `-C`, sinon celui de la charge.
//
// UN MOT SANS GUILLEMETS NE COMMENCE PAS PAR UN GUILLEMET. Le premier motif laissait lire `""` de
// deux façons, entre guillemets ou comme un mot nu : sur une suite de `-C ""` sans `commit` au bout,
// le moteur essayait les deux lectures de chacun, soit 2^n chemins. CodeQL l'a relevé sur la PR #638,
// et la mesure l'a confirmé : 347 ms à 22 répétitions, le quadruple à chaque paire de plus, pour un
// crochet lancé avant chaque commande. Exclusives par leur premier caractère, les trois formes n'ont
// plus qu'une lecture : 10 000 répétitions se lisent en moins d'une milliseconde.
const COMMIT = /\bgit((?:\s+(?:-C\s+(?:"[^"]*"|'[^']*'|[^\s;&|"'][^\s;&|]*)|-c\s+[^\s;&|]+|--[\w-]+(?:=[^\s;&|]+)?|-[pP]))*)\s+commit\b/g;
const OPTION_C = /-C\s+("[^"]*"|'[^']*'|[^\s;&|"'][^\s;&|]*)/g;

/** Les dossiers depuis lesquels la commande lance `git commit`. */
export function dossiersDesCommits(commande, depart) {
  const dossiers = [];
  for (const m of commande.matchAll(COMMIT)) {
    let dossier = depart;
    for (const c of m[1].matchAll(OPTION_C)) dossier = chemins.resolve(dossier, c[1].replace(/^["']|["']$/g, ""));
    dossiers.push(dossier);
  }
  return [...new Set(dossiers)];
}

/** Ce qu'un commit lancé dans `dossier` emporterait du CHANGELOG, refusé s'il n'est pas permis. */
export function jugerDossier(dossier) {
  const depot = depotAFragments(dossier);
  if (!depot || BRANCHE_DU_VERSEMENT.test(depot.branche)) return null;
  const { git, racine } = depot;
  const version = (ref) => git("rev-parse", "-q", "--verify", `${ref}:${FICHIER}`);
  const deTete = version("HEAD");
  const permises = new Set([deTete ?? ABSENT, version(BASE), version("MERGE_HEAD")].filter(Boolean));

  const ou = [];
  // UN CONFLIT NON RÉSOLU n'a pas d'entrée d'index à son nom : git refusera ce commit lui-même.
  const enConflit = (git("ls-files", "--unmerged", "--", FICHIER) ?? "") !== "";
  if (!enConflit) {
    const index = git("rev-parse", "-q", "--verify", `:${FICHIER}`) ?? ABSENT;
    if (!permises.has(index)) ou.push("dans l'index");
  }
  const surDisque = existsSync(chemins.join(racine, FICHIER)) ? git("hash-object", "--", FICHIER) : ABSENT;
  if (surDisque !== null && !permises.has(surDisque)) ou.push("dans l'arbre de travail");
  return ou.length === 0 ? null : { quoi: "commit", branche: depot.branche, ou };
}

/** Un `git commit` refusé si l'un des dépôts qu'il vise emporterait un CHANGELOG modifié. */
export function jugerCommit(commande, depart) {
  if (!/\bcommit\b/.test(commande)) return null;
  for (const dossier of dossiersDesCommits(commande, depart)) {
    const juge = jugerDossier(dossier);
    if (juge) return juge;
  }
  return null;
}

export function direLeRefus(juge) {
  const quoi = juge.quoi === "ecriture"
    ? `une écriture dans ${FICHIER}`
    : `un commit qui emporterait un ${FICHIER} modifié (${juge.ou.join(" et ")})`;
  const lignes = [
    "CONTRAT DU CHANGELOG (scripts/contrat-changelog.mjs, AGENTS.md section 3).",
    "",
    `REFUSÉ : ${quoi}, sur la branche « ${juge.branche || "tête détachée"} », qui n'est pas une branche changelog/….`,
    "",
    `L'ENTRÉE D'UN CHANGEMENT S'ÉCRIT DANS UN FRAGMENT NEUF, jamais dans ${FICHIER} :`,
    "  changelog.d/AAAA-MM-JJ-<sujet>.md, sous ### Added, ### Changed, ### Removed, ### Fixed ou ### Security,",
    "  avec les chiffres relevés. La forme est dans changelog.d/README.md ; npm run changelog:essai la vérifie.",
    "Chaque pull request écrivait en tête de la même section, et chaque fusion remettait toutes les autres en conflit.",
  ];
  if (juge.quoi === "commit") {
    lignes.push(
      "",
      `POUR REPARTIR, rendre à ${FICHIER} la version de la branche :`,
      `  git restore --source=HEAD --staged --worktree -- ${FICHIER}`,
      "ou, pendant une fusion de master qui l'a mis en conflit, celle de master :",
      `  git checkout MERGE_HEAD -- ${FICHIER}`,
      "puis écrire l'entrée en fragment.",
    );
  }
  lignes.push(
    "",
    "LE VERSEMENT (npm run changelog:verser), LA PUBLICATION D'UNE VERSION ET LA CORRECTION D'UNE ENTRÉE",
    "DÉJÀ VERSÉE se font sur une branche changelog/…, ouverte sur l'ordre de Fabien, dans une pull request à part.",
  );
  return lignes.join("\n");
}

function main() {
  let charge;
  try {
    charge = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return 0;
  }
  const outil = charge?.tool_name ?? "";
  // LE DOSSIER DE LA SESSION EST CELUI DE LA CHARGE : `CLAUDE_PROJECT_DIR` a désigné le checkout
  // principal pendant qu'une session travaillait dans son arbre (contrat d'arbre, 2026-10-29).
  const depart = charge?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  let juge = null;
  if (outil === "Edit" || outil === "Write" || outil === "MultiEdit") {
    juge = jugerEcriture(String(charge?.tool_input?.file_path ?? ""), depart);
  } else if (outil === "Bash" || outil === "PowerShell") {
    juge = jugerCommit(String(charge?.tool_input?.command ?? ""), depart);
  }
  if (!juge) return 0;
  process.stderr.write(`${direLeRefus(juge)}\n`);
  return 2;
}

// LE SCRIPT NE TOURNE QUE LANCÉ, et non importé.
if (process.argv[1] && chemins.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let code = 0;
  try {
    code = main();
  } catch {
    code = 0;
  }
  process.exit(code);
}

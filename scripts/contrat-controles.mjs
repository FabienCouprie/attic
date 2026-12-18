#!/usr/bin/env node
// scripts/contrat-controles.mjs : dire, avant de finir une session, que les contrôles distants
// d'une pull request ne sont pas encore tous verts.
//
// POURQUOI CE SCRIPT EXISTE. Le 2026-12-15, la PR #719 a été poussée avec CodeQL rouge :
// `Inline incomplete multi-character sanitization` sur un `.replace(/<[^>]+>/g, "")` de
// `audio/metadonnees-fichier.ts`. Les vérifications locales étaient vertes — tsc, oxlint, les tests
// ciblés — parce que CodeQL ne tourne pas dans `npx vitest run`. La PR a été annoncée prête sans
// lire les contrôles distants, et le rouge n'est apparu qu'après coup.
//
// CE QU'IL LIT. La pull request ouverte de la branche courante, par `gh pr view --json`, et son
// `statusCheckRollup`. Un contrôle est vert s'il est terminé avec SUCCESS, NEUTRAL ou SKIPPED ; une
// vérification de type StatusContext est verte avec SUCCESS. Tout contrôle non terminé est en
// attente ; tout le reste est rouge, y compris une annulation ou un délai dépassé. Sans aucun
// contrôle publié, la PR n'est pas prête non plus.
//
// Branché en `Stop` : quand la session veut rendre la main sur une PR ouverte dont un contrôle est
// en attente ou rouge, le code 2 fait lire le refus à l'agent. Une erreur interne, un dépôt sans PR
// ou un `gh` indisponible sortent en 0 — un garde-fou qui casse la session ne garde plus rien.
//
// LA SORTIE : lire `gh pr checks <n> --watch`, attendre ; si un contrôle est rouge, corriger sur la
// branche, pousser, puis relire jusqu'à ce que tous soient verts. La règle couvre aussi les harnais
// qui n'exécutent pas les hooks.

import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VERTS = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
const ATTENTE = new Set(["PENDING", "IN_PROGRESS", "QUEUED", "WAITING", "REQUESTED"]);

/** Classe chaque contrôle d'une PR : vert, attente ou rouge. */
export function classerControles(pr) {
  const controles = [];
  for (const c of pr.statusCheckRollup ?? []) {
    const nom = c.name ?? c.context ?? c.workflowName ?? "(sans nom)";
    const url = c.detailsUrl ?? c.targetUrl ?? "";
    const estContexte = !c.status && typeof c.state === "string";
    let etat;
    if (estContexte) {
      etat = c.state === "SUCCESS" ? "vert" : ATTENTE.has(c.state) ? "attente" : "rouge";
    } else if (c.status !== "COMPLETED") {
      etat = "attente";
    } else {
      etat = VERTS.has(c.conclusion ?? "") ? "vert" : "rouge";
    }
    controles.push({ nom, etat, url });
  }
  return {
    nombre: controles.length,
    verts: controles.filter((c) => c.etat === "vert").map((c) => c.nom),
    enAttente: controles.filter((c) => c.etat === "attente").map((c) => c.nom),
    rouges: controles.filter((c) => c.etat === "rouge").map((c) => c.nom),
  };
}

/** Le code du contrat et le relevé. Une PR absente, fermée ou fusionnée ne retient rien. */
export function verdict(pr) {
  if (!pr || typeof pr !== "object") return { code: 0, nombre: 0, verts: [], enAttente: [], rouges: [] };
  const releve = classerControles(pr);
  if (pr.state && pr.state !== "OPEN") return { code: 0, ...releve };
  const code = releve.rouges.length || releve.enAttente.length || releve.nombre === 0 ? 2 : 0;
  return { code, ...releve };
}

/** Le texte du refus, avec ce qui bloque et la commande qui le montre. */
export function direLAlerte(pr, v) {
  const numero = pr.number ?? "?";
  return [
    `CONTRAT DES CONTRÔLES — la pull request #${numero} n'est pas prête.`,
    ...(pr.url ? [`  ${pr.url}`] : []),
    "",
    ...(v.rouges.length ? [`En échec : ${v.rouges.join(", ")}`] : []),
    ...(v.enAttente.length ? [`En attente : ${v.enAttente.join(", ")}`] : []),
    ...(v.nombre === 0 ? ["Aucun contrôle n'est encore publié pour cette branche."] : []),
    "",
    "La PR ne se dit prête qu'une fois tous ses contrôles verts.",
    `Lire et attendre : gh pr checks ${numero} --watch`,
    "Un rouge se corrige sur la branche, se pousse, puis les contrôles se relisent.",
  ].join("\n");
}

function lancer(commande, args, racine, timeout = 15000) {
  try {
    return execFileSync(commande, args, {
      cwd: racine, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout,
    }).trim();
  } catch {
    return null;
  }
}

function main() {
  const racine = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const branche = lancer("git", ["rev-parse", "--abbrev-ref", "HEAD"], racine, 10000);
  if (!branche || branche === "HEAD" || branche === "master" || branche === "main") return 0;

  const sortie = lancer(
    "gh", ["pr", "view", "--json", "number,url,state,statusCheckRollup"], racine, 20000,
  );
  if (!sortie) return 0;
  let pr;
  try { pr = JSON.parse(sortie); } catch { return 0; }
  const v = verdict(pr);
  if (v.code === 0) return 0;
  process.stderr.write(direLAlerte(pr, v) + "\n");
  return 2;
}

const ceFichier = resolve(fileURLToPath(import.meta.url));
const lance = process.argv[1] ? resolve(process.argv[1]) : "";
const estPrincipal = process.platform === "win32"
  ? ceFichier.toLowerCase() === lance.toLowerCase()
  : ceFichier === lance;

if (estPrincipal) {
  let code = 0;
  try { code = main(); } catch { code = 0; }
  process.exit(code);
}

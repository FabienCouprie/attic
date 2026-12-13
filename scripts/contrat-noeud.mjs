#!/usr/bin/env node
// scripts/contrat-noeud.mjs : le contrat de composant, rappelé à chaque création ou modification.
//
// POURQUOI CE SCRIPT EXISTE, demandé par Fabien : « ces règles de reset et de prise en compte de
// tous les paramètres au run sont à contractualiser pour les créations et les modifications de
// nodes ». Les deux défauts qu'il vise se sont produits, et chacun deux fois.
//
//   LE RÉSULTAT QUI SURVIT À LA REMISE À ZÉRO. Un exécuteur écrit sur `ctx.noeud.data`, la fusion
//   générique de `lancer()` recopie tout champ préfixé d'un blanc souligné dans l'état React, et la
//   remise à zéro n'efface que `CHAMPS_RESULTAT`. Un champ oublié de cette liste reste donc à
//   l'écran sur un nœud redevenu « en attente ». Vu sur le dessin du générateur de courbe, puis sur
//   les barres et l'onde du Montage, puis sur douze composants d'un coup.
//
//   LE RÉGLAGE QUI NE FAIT RIEN. Un paramètre déclaré, visible, documenté, avec sa plage et son
//   défaut, que l'exécuteur ne lit pas, ou lit puis jette un niveau plus bas. Vu sur « Seuil de
//   silence » du générateur vidéo, et sur les candidats de la revue des 448.
//
// CE QUE LE BALAYAGE VOIT, ET CE QU'IL NE VOIT PAS. Il compare des noms : un paramètre dont le nom
// n'apparaît qu'à sa déclaration n'est lu nulle part, et c'est sûr. L'INVERSE N'EST PAS VRAI — un
// paramètre lu puis versé dans un champ que personne ne consomme passe ce contrôle sans être
// attrapé, et c'est exactement ce qui est arrivé à « Seuil de silence ». Le balayage signale donc
// des symptômes ; c'est la vérification du composant, réglage par réglage, qui fait foi.
//
// Code de sortie 2 : le texte de stderr est rendu à l'agent. Toute erreur interne sort en 0, un
// garde-fou qui casse la session ne gardant plus rien.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CONTRAT = `CONTRAT DE COMPOSANT. Un composant vient d'être créé ou modifié.

DEUX RÈGLES, À VÉRIFIER SUR CE COMPOSANT AVANT DE PASSER À AUTRE CHOSE.

1. UN EXÉCUTEUR N'ÉCRIT RIEN SUR LE NŒUD. Il REND ce qu'il a à dire, par trois canaux déclarés
   dans le retour de \`executer\` (voir \`core/types.ts\`) :

     affichage   ce que le run a PRODUIT et que la vue montre. Une remise à zéro l'efface, et un
                 changement de réglage aussi, puisqu'il vient de le rendre faux.
     designe     ce que le run a DÉSIGNÉ DE SES ENTRÉES et que la vue montre. La remise à zéro
                 l'efface, un réglage le GARDE : régler ce composant ne touche pas à ce qu'il a
                 reçu. C'est ce qui permet d'entendre un montage pendant qu'on le règle.
     moteur      ce que le composant demande au MOTEUR, et non à une vue : un graphe à poser sur
                 le canevas, une palette à relire.
                 Rien ne se pose sur le nœud, donc rien n'est à effacer ensuite.

   ÉCRIRE SUR \`ctx.noeud.data\` EST LA FAUTE QUE CE CONTRAT EXISTE POUR EMPÊCHER. Un champ posé là
   n'a pas de classe, donc rien ne l'efface : il reste à l'écran sur un nœud redevenu « en
   attente », et décrit une exécution qui n'a plus lieu. Vingt-neuf champs y étaient, sur douze
   composants ; il n'en reste aucun.

   ET UNE VUE N'ÉCRIT PAS DAVANTAGE dans ces canaux : ils disent ce qu'un run a fait. Une vue qui
   a besoin de garder une mesure la garde dans son propre état.

2. TOUS LES PARAMÈTRES DÉCLARÉS SONT PRIS EN COMPTE AU RUN. Chaque paramètre est lu par
   l'exécuteur ET agit sur le résultat. Un paramètre lu puis versé dans un champ que personne ne
   consomme ne compte pas : c'est un curseur qui ne peut rien changer.

   La vérification se fait réglage par réglage, sur CE composant : changer la valeur doit changer
   le résultat. Un réglage légitimement inerte porte sa raison écrite à côté de lui, par exemple
   parce qu'il n'agit que dans un autre mode, ce que sa documentation doit dire.

3. UN LECTEUR DE COMPOSANT NE S'OUVRE PAS À PLEINE PUISSANCE. Tout ce qui se fait entendre depuis
   un nœud passe par \`NIVEAU_ECOUTE\` de \`ui/niveau-ecoute.ts\` : un élément audio par
   \`onLoadedMetadata={ouvrirAuNiveauDEcoute}\`, une écoute montée en direct par un gain de sortie.

   Seule exception : un lecteur dont le niveau est un RÉGLAGE DÉCLARÉ du composant, visible et
   documenté. Le niveau du fichier produit, lui, ne change pas : c'est le confort d'écoute qui se
   règle, pas le son.

ET LA NOTICE SUIT. Un paramètre ajouté, retiré ou renommé s'écrit dans la notice, dans les deux
langues ; un paramètre absent de la notice est un réglage que personne ne saura employer.`;

/** Le bloc `parametres: [ ... ]` d'un fichier, par équilibrage des crochets. */
function blocParametres(source) {
  const depart = source.indexOf("parametres:");
  if (depart < 0) return "";
  const ouvrant = source.indexOf("[", depart);
  if (ouvrant < 0) return "";
  let profondeur = 0;
  for (let i = ouvrant; i < source.length; i++) {
    const c = source[i];
    if (c === "[") profondeur++;
    else if (c === "]") {
      profondeur--;
      if (profondeur === 0) return source.slice(ouvrant, i + 1);
    }
  }
  return "";
}

/**
 * Les noms de paramètre déclarés, TELS QU'ÉCRITS DANS LA SOURCE.
 *
 * On garde l'expression et non sa valeur, parce que les familles de paramètres sont engendrées :
 * « Début » d'un montage s'écrit `Début ${k + 1}` à la déclaration comme à la lecture. Comparer les
 * valeurs résolues demanderait d'exécuter le module ; comparer les expressions suffit et ne ment pas.
 */
function nomsDeParametres(source) {
  const bloc = blocParametres(source);
  const noms = [];
  // `nom:` suivi d'une chaîne ou d'un gabarit ; `nomEn:` est une autre clé, donc hors de portée.
  for (const m of bloc.matchAll(/(?<![A-Za-z])nom:\s*(`[^`]*`|"[^"]*"|'[^']*')/g)) noms.push(m[1]);
  return [...new Set(noms)];
}

/** Une source sans ses commentaires de ligne : un nom cité dans un commentaire n'est pas une classe. */
const sansCommentaires = (source) => source.split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");

/**
 * Les deux classes, lues là où elles sont DÉCLARÉES pour qu'elles ne soient pas recopiées ici.
 *
 * ELLES ÉTAIENT LUES DANS `useExecutionGraphe.ts`, D'OÙ ELLES ÉTAIENT PARTIES. Le 2026-10-31, les
 * classes ont rejoint `core/classes-de-champs.ts`, et `CHAMPS_UTILISATEUR` y est devenu un nom pour
 * la table des genres de saisie, dérivée et non plus énumérée. Ce script, lui, cherchait toujours
 * trois littéraux `new Set([…])` dans le moteur : mesuré le 2026-11-01, il n'en trouvait AUCUN, et
 * comparait donc chaque écriture sur un nœud à un ensemble vide. Un garde qui cherche dans le
 * mauvais fichier, pour la troisième fois dans ce dépôt ; `scripts/contrat-noeud.test.ts` le tient.
 *
 *   · ce que la personne a posé sur un nœud : chaque `champs: […]` de `core/saisies.ts`, la table
 *     universelle comprise, puisque `CHAMPS_DE_SAISIE` en est l'union ;
 *   · ce qu'une exécution dépose : le littéral `CHAMPS_RESULTAT = new Set([…])` de
 *     `core/classes-de-champs.ts`.
 *
 * La troisième classe, `CHAMPS_SIGNAL_UNIQUE`, n'existe plus : ce qu'elle nommait passe par le
 * canal `moteur` du retour de l'exécuteur, et rien ne se pose.
 */
export function classes(racine) {
  const saisies = sansCommentaires(readFileSync(join(racine, "src/core/saisies.ts"), "utf8"));
  const resultat = sansCommentaires(readFileSync(join(racine, "src/core/classes-de-champs.ts"), "utf8"));
  const noms = (texte) => [...texte.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  const connues = new Set();
  for (const m of saisies.matchAll(/champs:\s*\[([^\]]*)\]/g)) for (const n of noms(m[1])) connues.add(n);
  const m = resultat.match(/CHAMPS_RESULTAT\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  for (const n of noms(m ? m[1] : "")) connues.add(n);
  return connues;
}

const ECRITURE = /(?<![A-Za-z0-9_])data(?:\s+as\s+any)?\s*\)?\s*\.([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/g;

const REGLE_4 = `CONTRAT DE COMPOSANT, RÈGLE 4 : UN COMPOSANT N'ÉCRIT PAS SUR \`data\`.

Un nœud ou une vue reçoit, après un run, une COPIE de ses données fusionnée avec le résultat. Ce qui
s'y écrit tient jusqu'au rendu suivant, puis se perd sans un mot : le projet et la séance reprise ne
le voient jamais. Mesuré trois fois, sur le patch Pure Data et le modèle .onnx le 2026-12-12, puis sur
le nom d'export le 2026-12-13. Ce qu'un composant pose sur un nœud passe par un geste de
\`ui/gestes-noeud.ts\`, qui appelle \`setNodes\`.`;

/**
 * LES FORMES D'UNE ÉCRITURE SUR `data` dans un composant : une affectation, même composée ou sur un champ
 * imbriqué, un indice, un `delete`, un `Object.assign`. Un `data` précédé d'un point en est un aussi
 * (`n.data.x = 1`) : un composant ne modifie en place aucune donnée de nœud.
 *
 * L'INDICE NE SE LIT QUE SUR UN `data` NU. Mesuré le 2026-12-13 : `img.data[o] = r` du spectrogramme
 * écrit les pixels d'une `ImageData`, et un indice précédé d'un point désigne d'ordinaire un tampon.
 * Un tampon local se nomme autrement que `data`.
 */
const ECRITURES_DE_COMPOSANT = [
  /(?<![A-Za-z0-9_$])data(?:\s+as\s+any)?\s*\)?\s*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)+\s*(?:[-+*/%|&]|\?\?)?=(?!=)/g,
  /(?<![A-Za-z0-9_$.])data\s*\[[^\]\n]+\]\s*=(?!=)/g,
  /\bdelete\s+(?:[A-Za-z_$][\w$]*\.)*data\.[A-Za-z_$][\w$]*/g,
  /\bObject\.assign\(\s*(?:[A-Za-z_$][\w$]*\.)*data\s*,/g,
];

/**
 * Les écritures sur `data` d'une source de composant, chacune telle qu'écrite.
 *
 * LES COMMENTAIRES SONT ÔTÉS, de ligne et de bloc : une écriture citée pour expliquer une correction
 * n'en est pas une.
 */
export function ecrituresSurData(source) {
  const code = sansCommentaires(String(source).replace(/\/\*[\s\S]*?\*\//g, ""));
  const vues = [];
  for (const forme of ECRITURES_DE_COMPOSANT) for (const m of code.matchAll(forme)) vues.push(m[0].replace(/\s+/g, " ").trim());
  return vues;
}

/** Les fichiers modifiés ou neufs de `src/` qui finissent ainsi, hors des tests. */
function fichiersTouches(racine, suffixe) {
  const lister = (args) => {
    try {
      return execFileSync("git", args, { cwd: racine, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    } catch { return ""; }
  };
  const tous = `${lister(["diff", "--name-only", "--", "src"])}\n${lister(["ls-files", "--others", "--exclude-standard", "--", "src"])}`;
  return [...new Set(tous.split("\n").map((f) => f.trim()))]
    .filter((f) => f.endsWith(suffixe) && !f.endsWith(`.test${suffixe}`));
}

/**
 * LA RÈGLE 4, sur les composants `.tsx` modifiés : elle ne parle QUE devant une écriture relevée, et
 * une fois par relevé, comme le reste du contrat. `scripts/contrat-noeud.test.ts` tient en outre tout
 * `src/` à zéro écriture.
 */
function contratDesComposants(racine) {
  const releves = [];
  for (const f of fichiersTouches(racine, ".tsx")) {
    let source = "";
    try { source = readFileSync(join(racine, f), "utf8"); } catch { continue; }
    for (const e of ecrituresSurData(source)) releves.push(`  ${f} : « ${e} »`);
  }
  if (releves.length === 0) return 0;
  const empreinte = createHash("sha256").update(releves.join("\n")).digest("hex");
  const marque = join(racine, ".claude", ".composants-empreinte");
  try {
    if (readFileSync(marque, "utf8").trim() === empreinte) return 0;
  } catch { /* première fois */ }
  try {
    mkdirSync(dirname(marque), { recursive: true });
    writeFileSync(marque, empreinte);
  } catch { /* tant pis : le relevé repartira */ }
  process.stderr.write([REGLE_4, "", "ÉCRITURES RELEVÉES :", ...releves].join("\n") + "\n");
  return 2;
}

/**
 * Tout `src/` d'un seul tenant, où chercher si un nom de paramètre est employé.
 *
 * LE FICHIER DÉCLARANT NE SUFFIT PAS, mesuré : restreint à lui, le balayage signalait treize
 * paramètres dont aucun n'était mort. « Chemin » est posé par l'inspecteur au chargement d'un
 * fichier et lu par la machinerie de rechargement, dans un autre fichier ; « Graine », « Modèle »
 * et « Niveau » de même. Un réglage peut être consommé loin de sa déclaration, et le compter comme
 * inerte pour cette seule raison serait exactement le substitut pris pour la propriété.
 */
function corpusSrc(racine) {
  const morceaux = [];
  const parcourir = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const c = join(d, e.name);
      if (e.isDirectory()) parcourir(c);
      else if (/\.tsx?$/.test(e.name)) morceaux.push(readFileSync(c, "utf8"));
    }
  };
  parcourir(join(racine, "src"));
  return morceaux.join("\n");
}

function main() {
  const racine = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  let composants = 0;
  try { composants = contratDesComposants(racine); } catch { composants = 0; }
  return Math.max(composants, contratDesPlugins(racine));
}

function contratDesPlugins(racine) {
  let diff = "";
  try {
    diff = execFileSync("git", ["diff", "--name-only", "--", "src/plugins"],
      { cwd: racine, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return 0; // hors dépôt, ou git absent : le garde-fou se tait.
  }
  let nouveaux = "";
  try {
    nouveaux = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "--", "src/plugins"],
      { cwd: racine, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch { /* un dépôt sans fichier neuf */ }

  const fichiers = [...new Set([...diff.split("\n"), ...nouveaux.split("\n")])]
    .map((f) => f.trim())
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  if (fichiers.length === 0) return 0;

  // Une seule alerte par modification réelle, comme le contrat de notice.
  const empreinte = createHash("sha256").update(fichiers.join("\n")).digest("hex");
  const marque = join(racine, ".claude", ".noeud-empreinte");
  try {
    if (readFileSync(marque, "utf8").trim() === empreinte) return 0;
  } catch { /* première fois */ }
  try {
    mkdirSync(dirname(marque), { recursive: true });
    writeFileSync(marque, empreinte);
  } catch { /* tant pis : le contrat repartira, ce qui est le moindre mal */ }

  const connues = classes(racine);
  const corpus = corpusSrc(racine);
  const releves = [];
  const aVerifier = [];
  for (const f of fichiers) {
    let source = "";
    try { source = readFileSync(join(racine, f), "utf8"); } catch { continue; }

    // Règle 1 : un champ posé sur le nœud sans classe.
    for (const m of source.matchAll(ECRITURE)) {
      if (!connues.has(m[1])) {
        releves.push(`  ${f} : « data.${m[1]} » n'appartient à aucune des trois classes (règle 1)`);
      }
    }

    // Règle 2 : un nom de paramètre qui n'apparaît nulle part ailleurs que dans sa déclaration.
    const noms = nomsDeParametres(source);
    for (const nom of noms) {
      if (corpus.split(nom).length - 1 <= 1) {
        releves.push(`  ${f} : le paramètre ${nom} n'apparaît qu'à sa déclaration (règle 2)`);
      }
    }
    if (noms.length > 0) aVerifier.push(`  ${f} : ${noms.length} paramètre(s) déclaré(s)`);
  }

  const sortie = [CONTRAT, ""];
  if (aVerifier.length > 0) {
    sortie.push("COMPOSANTS TOUCHÉS, à vérifier sur TOUS leurs paramètres :", ...aVerifier);
  }
  if (releves.length > 0) {
    sortie.push("",
      "RELEVÉ DU BALAYAGE. Il compare des noms : ce qu'il montre est sûr, ce qu'il tait ne l'est pas.",
      "Un paramètre lu puis jeté un niveau plus bas passe ce contrôle sans être attrapé.",
      ...[...new Set(releves)]);
  }
  process.stderr.write(sortie.join("\n") + "\n");
  return 2;
}

// LE SCRIPT NE TOURNE QUE LANCÉ, et non importé : son test importe `classes` sans que le balayage
// parte ni que l'empreinte s'écrive.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let code = 0;
  try {
    code = main();
  } catch {
    code = 0;
  }
  process.exit(code);
}

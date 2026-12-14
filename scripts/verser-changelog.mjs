#!/usr/bin/env node
// scripts/verser-changelog.mjs : verser dans `CHANGELOG.md` les fragments en attente dans
// `changelog.d/`, chacun en tête de sa section de `## [Unreleased]`, puis les retirer.
//
// POURQUOI CE SCRIPT EXISTE. Chaque pull request écrivait son entrée en tête d'une section de
// `## [Unreleased]`, à la même ligne que toutes les autres. Chaque fusion dans `master` remettait
// donc en conflit toutes les pull requests ouvertes : le 2026-11-22, #436 et #439 ont été reprises
// trois fois, et le 2026-12-12 #624, #628, #630, #631, #632 et #635, parfois deux fois chacune,
// alors que leur intégration continue était verte. Fabien a retenu le même jour un fichier par
// changement : deux fichiers neufs n'entrent jamais en conflit, et `CHANGELOG.md` n'évolue plus
// que par ce script, sur son ordre, dans une pull request à part.
//
// POURQUOI PAS LE CHANGELOG TENU SUR `E:\attic`, qui était sa première idée. `master` est protégée
// (pull request exigée, administrateurs compris), et `E:\attic` doit rester sur `master` sans
// travail en cours : le serveur de développement de Fabien, sur le port 5175, sert depuis ce dossier.
//
// LA FORME D'UN FRAGMENT, décidée le 2026-12-12 (`changelog.d/README.md` l'écrit pour les sessions).
// Son nom est `AAAA-MM-JJ-<sujet>.md`. Son texte porte un ou plusieurs titres `### Added`,
// `### Changed`, `### Removed`, `### Fixed` ou `### Security`, et sous chacun, les entrées telles
// qu'elles seront dans le CHANGELOG, mot pour mot : le script ne réécrit rien. Un changement qui
// écrit dans deux sections reste un seul fichier, et le renvoi d'une section à l'autre y reste.
//
// L'ORDRE. Dans chaque section, les entrées versées passent au-dessus de celles déjà là, la date
// la plus récente d'abord, puis, à date égale, dans l'ordre alphabétique du sujet. Les entrées d'un
// même fragment gardent leur ordre. Une section absente de `## [Unreleased]`, après la publication
// d'une version par exemple, est créée à sa place dans l'ordre des cinq.
//
// TOUT OU RIEN. Une seule faute dans un seul fragment, et rien n'est écrit ni retiré : chaque faute
// est dite avec son fichier, sa ligne et sa raison. Un versement partiel s'oublie. Le garde de
// `scripts/verser-changelog.test.ts` passe chaque fragment présent par ce même lecteur, de sorte
// qu'une faute fait rougir la pull request qui l'apporte, et non le versement des semaines après.
//
// LE VERSEMENT EN DOUBLE. Le CHANGELOG est écrit avant que les fragments soient retirés. Si un
// retrait échoue, le fragment resté a déjà son entrée dans le CHANGELOG : une entrée dont la
// première ligne y est déjà est refusée, ce qui empêche de la verser deux fois.
//
// Usage :
//   npm run changelog:essai     montre ce qui serait versé, sans rien écrire
//   npm run changelog:verser    verse, puis retire les fragments versés
// `--racine <dossier>` le fait tourner sur un autre dossier que le dépôt : c'est ainsi que le test
// et le versement d'essai l'éprouvent sur une copie.
//
// Code de sortie 1 sur une faute, et rien n'a été écrit.

import { readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import chemins from "node:path";
import { fileURLToPath } from "node:url";

/** Les sections de `## [Unreleased]`, dans l'ordre où le CHANGELOG les range. */
export const SECTIONS = ["Added", "Changed", "Removed", "Fixed", "Security"];
export const DOSSIER = "changelog.d";
export const TETE_NON_PUBLIEE = "## [Unreleased]";
/** Le seul fichier du dossier qui n'est pas un fragment. */
const README = "README.md";
const NOM = /^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

const faute = (fichier, ligne, raison) => ({ fichier, ligne, raison });

/** Le texte sans marque d'ordre d'octets, en fins de ligne LF. */
const normaliser = (texte) => texte.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

/** Une date `AAAA-MM-JJ` qui existe au calendrier. */
function dateReelle(date) {
  const jour = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(jour.getTime()) && jour.toISOString().slice(0, 10) === date;
}

/**
 * Lit un fragment. Rend `{ nom, date, sujet, sections, fautes }`, où `sections` est la liste
 * `{ section, ligne, entrees }` dans l'ordre du fichier, et chaque entrée `{ texte, ligne }`.
 * Les lignes comptent à partir de 1 ; une faute sur le fichier entier porte la ligne 0.
 */
export function lireFragment(nom, texte) {
  const fichier = `${DOSSIER}/${nom}`;
  const fautes = [];
  const vu = NOM.exec(nom);
  if (!vu) {
    fautes.push(faute(fichier, 0,
      "nom hors de la forme AAAA-MM-JJ-<sujet>.md, le sujet en minuscules ASCII, chiffres et tirets"));
  } else if (!dateReelle(vu[1])) {
    fautes.push(faute(fichier, 0, `date impossible : ${vu[1]}`));
  }

  const sections = [];
  let courante = null;
  // Une section refusée avale ses lignes, pour que sa faute ne soit pas suivie d'une par ligne.
  let dansUneSectionRefusee = false;
  let entree = null;
  let texteAvantSignale = false;
  const fermerEntree = () => {
    if (!entree) return;
    while (entree.lignes.length > 1 && entree.lignes[entree.lignes.length - 1].trim() === "") entree.lignes.pop();
    courante.entrees.push({ texte: entree.lignes.join("\n"), ligne: entree.ligne });
    entree = null;
  };

  normaliser(texte).split("\n").forEach((ligne, i) => {
    const n = i + 1;
    if (/^#{1,2}(?!#)/.test(ligne)) {
      fautes.push(faute(fichier, n, "titre de niveau 1 ou 2 : il casserait la structure du CHANGELOG"));
      return;
    }
    const titre = /^###(?!#)\s*(.*)$/.exec(ligne);
    if (titre) {
      fermerEntree();
      const section = titre[1].trim();
      courante = null;
      dansUneSectionRefusee = true;
      if (!SECTIONS.includes(section)) {
        fautes.push(faute(fichier, n, `section inconnue « ${section} » ; attendues : ${SECTIONS.join(", ")}`));
      } else if (sections.some((s) => s.section === section)) {
        fautes.push(faute(fichier, n, `section « ${section} » en double dans le même fragment`));
      } else {
        courante = { section, ligne: n, entrees: [] };
        sections.push(courante);
        dansUneSectionRefusee = false;
      }
      return;
    }
    if (ligne.trim() === "") {
      if (entree) entree.lignes.push(ligne);
      return;
    }
    if (!courante) {
      if (!dansUneSectionRefusee && !texteAvantSignale) {
        fautes.push(faute(fichier, n,
          `texte avant le premier titre de section ; le fragment commence par ### ${SECTIONS.join(", ### ")}`));
        texteAvantSignale = true;
      }
      return;
    }
    if (ligne.startsWith("- **")) {
      fermerEntree();
      entree = { ligne: n, lignes: [ligne] };
      return;
    }
    if (/^\s/.test(ligne) && entree) {
      entree.lignes.push(ligne);
      return;
    }
    fautes.push(faute(fichier, n,
      "une entrée commence par « - ** » en colonne 0 (« - **TITRE.** texte »), et ses détails sont des sous-puces décalées de deux espaces"));
  });
  fermerEntree();

  for (const s of sections) {
    if (s.entrees.length === 0) fautes.push(faute(fichier, s.ligne, `section « ${s.section} » vide`));
  }
  if (sections.length === 0 && fautes.length === 0) {
    fautes.push(faute(fichier, 0, "fragment vide : aucune section, aucune entrée"));
  }
  return { nom, date: vu ? vu[1] : "", sujet: vu ? vu[2] : "", sections, fautes };
}

/** Les fragments du dossier, `{ nom, texte }`, le README à part ; `texte` vaut `null` pour ce qui n'est pas un fichier. */
export function lireDossier(racine) {
  const dossier = chemins.join(racine, DOSSIER);
  let entrees;
  try {
    entrees = readdirSync(dossier, { withFileTypes: true });
  } catch {
    return [];
  }
  return entrees
    .filter((e) => e.name !== README)
    .map((e) => ({ nom: e.name, texte: e.isFile() ? readFileSync(chemins.join(dossier, e.name), "utf8") : null }))
    .sort((a, b) => (a.nom < b.nom ? -1 : a.nom > b.nom ? 1 : 0));
}

/** La date la plus récente d'abord ; à date égale, le sujet dans l'ordre alphabétique. */
export function ordonner(lus) {
  return [...lus].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.sujet < b.sujet ? -1 : a.sujet > b.sujet ? 1 : 0;
  });
}

/** Insère les entrées d'une section dans le bloc de `## [Unreleased]`, en tête, ou crée la section à sa place. */
function insererSection(bloc, section, entrees) {
  const entreesSuivies = entrees.flatMap((e) => [...e.split("\n"), ""]);
  const titre = bloc.findIndex((l) => l.trimEnd() === `### ${section}`);
  if (titre >= 0) {
    let apres = titre + 1;
    while (apres < bloc.length && bloc[apres].trim() === "") apres += 1;
    // Les lignes vides sous le titre restent telles quelles ; s'il n'y en a aucune, une est posée.
    bloc.splice(apres, 0, ...(apres === titre + 1 ? [""] : []), ...entreesSuivies);
    return;
  }
  const suivantes = SECTIONS.slice(SECTIONS.indexOf(section) + 1);
  const avant = bloc.findIndex((l) => suivantes.some((s) => l.trimEnd() === `### ${s}`));
  if (avant >= 0) {
    const vide = avant > 0 && bloc[avant - 1].trim() !== "" ? [""] : [];
    bloc.splice(avant, 0, ...vide, `### ${section}`, "", ...entreesSuivies);
    return;
  }
  // À la fin du bloc, après sa dernière ligne écrite : les lignes vides qui le ferment restent après,
  // et s'il n'y en a aucune, l'entrée versée garde la sienne.
  let derniere = bloc.length - 1;
  while (derniere >= 0 && bloc[derniere].trim() === "") derniere -= 1;
  const fermeParDuVide = derniere < bloc.length - 1;
  bloc.splice(derniere + 1, 0, "", `### ${section}`, "",
    ...(fermeParDuVide ? entreesSuivies.slice(0, -1) : entreesSuivies));
}

/**
 * Verse les fragments `{ nom, texte }` dans le texte du CHANGELOG. Rend `{ texte, fautes,
 * versees, parSection }` : `texte` vaut `null` à la moindre faute, et rien n'est alors versé.
 * `versees` est la liste des noms dans l'ordre du versement.
 */
export function verser(changelog, fragments) {
  const lus = fragments.map(({ nom, texte }) => (texte === null
    ? { nom, date: "", sujet: "", sections: [], fautes: [faute(`${DOSSIER}/${nom}`, 0, "n'est pas un fichier")] }
    : lireFragment(nom, texte)));
  const fautes = lus.flatMap((f) => f.fautes);

  const lignes = normaliser(changelog).split("\n");
  const deja = new Set(lignes.filter((l) => l.startsWith("- **")));
  const apporteePar = new Map();
  for (const f of lus) {
    for (const s of f.sections) {
      for (const e of s.entrees) {
        const tete = e.texte.split("\n")[0];
        if (deja.has(tete)) {
          fautes.push(faute(`${DOSSIER}/${f.nom}`, e.ligne, "entrée déjà dans le CHANGELOG : versement en double ?"));
        } else if (apporteePar.has(tete)) {
          fautes.push(faute(`${DOSSIER}/${f.nom}`, e.ligne, `entrée en double, déjà apportée par ${apporteePar.get(tete)}`));
        } else {
          apporteePar.set(tete, f.nom);
        }
      }
    }
  }
  const debut = lignes.indexOf(TETE_NON_PUBLIEE);
  if (debut < 0) fautes.push(faute("CHANGELOG.md", 0, `aucune ligne « ${TETE_NON_PUBLIEE} »`));
  if (fautes.length > 0) return { texte: null, fautes, versees: [], parSection: new Map() };

  const ordre = ordonner(lus);
  // Chaque section lue est l'une des SECTIONS, la lecture refusant les autres : `get` trouve
  // toujours sa liste, ce que TypeScript ne voit pas. D'où les transtypages.
  /** @type {Map<string, string[]>} */
  const parSection = new Map(SECTIONS.map((s) => [s, []]));
  for (const f of ordre) {
    for (const s of f.sections) /** @type {string[]} */ (parSection.get(s.section)).push(...s.entrees.map((e) => e.texte));
  }

  let fin = lignes.findIndex((l, i) => i > debut && l.startsWith("## "));
  if (fin < 0) fin = lignes.length;
  const bloc = lignes.slice(debut + 1, fin);
  for (const section of SECTIONS) {
    const entrees = /** @type {string[]} */ (parSection.get(section));
    if (entrees.length > 0) insererSection(bloc, section, entrees);
  }
  const finDeLigne = changelog.includes("\r\n") ? "\r\n" : "\n";
  const texte = [...lignes.slice(0, debut + 1), ...bloc, ...lignes.slice(fin)].join(finDeLigne);
  return { texte: changelog.startsWith("\uFEFF") ? `\uFEFF${texte}` : texte, fautes: [], versees: ordre.map((f) => f.nom), parSection };
}

const dire = (f) => `  ${f.fichier}${f.ligne ? `:${f.ligne}` : ""} : ${f.raison}`;

/** Ce qui est versé, section par section, les entrées en entier. */
function decrire(parSection) {
  const lignes = [];
  for (const [section, entrees] of parSection) {
    if (entrees.length === 0) continue;
    lignes.push(`### ${section}`, "");
    for (const e of entrees) lignes.push(e, "");
  }
  return lignes;
}

/**
 * Le script lancé : `args` sont les arguments de la ligne de commande. Rend `{ code, sortie,
 * erreurs }` ; les effets sur le disque sont l'écriture du CHANGELOG et le retrait des fragments,
 * et seulement hors de `--essai`.
 */
export function principal(args, racineParDefaut) {
  const essai = args.includes("--essai");
  const iRacine = args.indexOf("--racine");
  const racine = iRacine >= 0 && args[iRacine + 1] ? chemins.resolve(args[iRacine + 1]) : racineParDefaut;
  const fragments = lireDossier(racine);
  if (fragments.length === 0) {
    return { code: 0, sortie: `Aucun fragment en attente dans ${DOSSIER}/ : rien à verser.`, erreurs: "" };
  }
  const cheminChangelog = chemins.join(racine, "CHANGELOG.md");
  const resultat = verser(readFileSync(cheminChangelog, "utf8"), fragments);
  if (resultat.texte === null) {
    return {
      code: 1, sortie: "",
      erreurs: [
        `VERSEMENT REFUSÉ : ${resultat.fautes.length} faute(s). Rien n'est écrit, aucun fragment n'est retiré.`,
        ...resultat.fautes.map(dire),
        `La forme d'un fragment est dans ${DOSSIER}/${README}.`,
      ].join("\n"),
    };
  }
  const entrees = [...resultat.parSection.values()].reduce((n, e) => n + e.length, 0);
  const bilan = `${resultat.versees.length} fragment(s), ${entrees} entrée(s), versés en tête de leur section de « ${TETE_NON_PUBLIEE} », dans cet ordre :`;
  const description = [bilan, ...resultat.versees.map((nom) => `  ${DOSSIER}/${nom}`), "", ...decrire(resultat.parSection)];
  if (essai) {
    return {
      code: 0, erreurs: "",
      sortie: ["ESSAI : rien n'est écrit, aucun fragment n'est retiré.", "", ...description].join("\n"),
    };
  }

  writeFileSync(cheminChangelog, resultat.texte);
  const restes = [];
  for (const nom of resultat.versees) {
    try {
      unlinkSync(chemins.join(racine, DOSSIER, nom));
    } catch {
      restes.push(nom);
    }
  }
  const sortie = [
    ...description,
    `CHANGELOG.md écrit, ${resultat.versees.length - restes.length} fragment(s) retiré(s).`,
    "Ce versement se committe sur une branche changelog/…, ouverte sur l'ordre de Fabien (contrat scripts/contrat-changelog.mjs).",
  ].join("\n");
  if (restes.length > 0) {
    return {
      code: 1, sortie,
      erreurs: [
        `${restes.length} fragment(s) versé(s) mais non retiré(s), à retirer à la main ; un nouveau versement les refuserait comme doublons :`,
        ...restes.map((nom) => `  ${DOSSIER}/${nom}`),
      ].join("\n"),
    };
  }
  return { code: 0, sortie, erreurs: "" };
}

// LE SCRIPT NE TOURNE QUE LANCÉ, et non importé par son test.
if (process.argv[1] && chemins.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const racine = chemins.resolve(chemins.dirname(fileURLToPath(import.meta.url)), "..");
  const { code, sortie, erreurs } = principal(process.argv.slice(2), racine);
  if (sortie) process.stdout.write(`${sortie}\n`);
  if (erreurs) process.stderr.write(`${erreurs}\n`);
  process.exit(code);
}

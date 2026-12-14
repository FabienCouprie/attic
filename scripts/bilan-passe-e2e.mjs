// scripts/bilan-passe-e2e.mjs — Le bilan d'une passe Playwright, lu dans son rapport JSON.
//
// POURQUOI CE SCRIPT. La passe de nuit (`.github/workflows/e2e-nuit.yml`) lance tout `tests-e2e/`,
// plus de trois cents cas. Son journal les déroule un par ligne, et le rapport HTML demande de
// télécharger l'artefact : ni l'un ni l'autre ne dit d'un coup d'œil ce qui est rouge, pourquoi un
// cas s'est sauté, ni ce qui a pris le temps. Ce script le dit dans le résumé du run.
//
// UN SAUT N'EST PAS UNE INTERRUPTION. Playwright range sous `skipped` trois choses que ce bilan
// sépare : le cas qui s'est sauté lui-même en disant pourquoi, le cas arrêté en cours par la borne
// `--global-timeout`, et celui que la borne a empêché de partir. Les confondre ferait passer une
// passe coupée à mi-course pour une passe où la moitié des specs attendent un modèle.
//
// ET LES COMPTES SONT CONFRONTÉS À CEUX DE PLAYWRIGHT. Ils sont refaits sur les cas, pour pouvoir
// séparer ce qui précède, puis comparés à `stats` : un écart se dit en tête du bilan, parce qu'un
// instrument qui compte de travers ne le dirait pas autrement.
//
// CE QU'IL NE FAIT PAS : juger. Son code de sortie ne vaut un que si un rapport manque ou ne se lit
// pas. Un rouge fait déjà tomber l'étape de la passe.
//
// Usage : node scripts/bilan-passe-e2e.mjs <dossier>
//   Chaque sous-dossier de <dossier> est une passe, et porte son `resultats.json`. Le bilan s'écrit
//   sur la sortie, et s'ajoute à `$GITHUB_STEP_SUMMARY` quand la variable est posée.
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

/** Le nom du fichier que chaque passe écrit dans son sous-dossier. */
export const RAPPORT = "resultats.json";
/** La passe que le bilan montre en premier, les autres suivant dans l'ordre alphabétique. */
const PREMIERE = "passe-complete";
/** Combien de specs le relevé des durées montre. */
const PLUS_LONGUES = 15;

/** La première ligne non vide d'une erreur, sans ses couleurs, bornée. */
function premiereLigne(texte, borne = 300) {
  const ligne = stripVTControlCharacters(String(texte ?? ""))
    .split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  return ligne.length > borne ? `${ligne.slice(0, borne - 1)}…` : ligne;
}

/**
 * Les cas du rapport, à plat. `etat` vaut `vert`, `rouge`, `instable`, `saute`, `interrompu` ou
 * `non-lance` : voir l'en-tête pour les trois derniers.
 */
export function lireCas(rapport) {
  const cas = [];
  const parcourir = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const resultats = t.results ?? [];
        const notes = [...(t.annotations ?? []), ...resultats.flatMap((r) => r.annotations ?? [])];
        const saut = notes.find((a) => a.type === "skip" || a.type === "fixme");
        let etat;
        if (t.status === "expected") etat = "vert";
        else if (t.status === "unexpected") etat = "rouge";
        else if (t.status === "flaky") etat = "instable";
        else if (resultats.some((r) => r.status === "interrupted")) etat = "interrompu";
        else if (resultats.length === 0) etat = "non-lance";
        else etat = "saute";
        const echec = [...resultats].reverse().find((r) => r.error || (r.errors ?? []).length > 0);
        cas.push({
          fichier: spec.file ?? suite.file ?? "?",
          ligne: spec.line ?? 0,
          titre: spec.title ?? "",
          etat,
          duree: resultats.reduce((s, r) => s + (r.duration ?? 0), 0),
          raison: etat === "saute" ? (saut?.description?.trim() || "(sans raison écrite)") : "",
          erreur: echec ? premiereLigne(echec.error?.message ?? echec.errors?.[0]?.message) : "",
        });
      }
    }
    for (const enfant of suite.suites ?? []) parcourir(enfant);
  };
  for (const suite of rapport.suites ?? []) parcourir(suite);
  return cas;
}

/** Les comptes par état, sur des cas. */
export function compter(cas) {
  const n = { vert: 0, rouge: 0, instable: 0, saute: 0, interrompu: 0, "non-lance": 0 };
  for (const c of cas) n[c.etat] += 1;
  return n;
}

/**
 * L'état de chaque spec : rouge si un cas l'est ; sinon instable si un cas l'est ; sinon verte si un
 * cas a tourné vert ; sinon sautée si tous se sont sautés ; sinon coupée (interrompue ou non lancée).
 */
export function etatsDesSpecs(cas) {
  const parFichier = new Map();
  for (const c of cas) {
    if (!parFichier.has(c.fichier)) parFichier.set(c.fichier, []);
    parFichier.get(c.fichier).push(c);
  }
  const specs = [];
  for (const [fichier, siens] of parFichier) {
    const a = (e) => siens.some((c) => c.etat === e);
    const etat = a("rouge") ? "rouge" : a("instable") ? "instable" : a("vert") ? "verte"
      : siens.every((c) => c.etat === "saute") ? "sautée" : "coupée";
    specs.push({ fichier, etat, cas: siens.length, duree: siens.reduce((s, c) => s + c.duree, 0) });
  }
  return specs;
}

const minutes = (ms) => `${(ms / 60_000).toFixed(1).replace(".", ",")} min`;
const secondes = (ms) => `${Math.round(ms / 1000)} s`;
/**
 * Une cellule ou un titre de Markdown ne doit pas couper le tableau ni ouvrir de code. La barre
 * oblique inverse s'échappe la première : sans quoi un `\|` reçu deviendrait `\\|`, une barre
 * oblique littérale suivie d'une barre verticale qui coupe la cellule.
 */
const echapper = (t) => String(t).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/`/g, "'");

/** Le bilan d'une passe, en Markdown. */
export function bilanMarkdown(nom, rapport) {
  const cas = lireCas(rapport);
  const n = compter(cas);
  const specs = etatsDesSpecs(cas);
  const nSpecs = (e) => specs.filter((s) => s.etat === e).length;
  const stats = rapport.stats ?? {};
  const l = [];

  l.push(`## ${nom}`, "");
  l.push(`**Durée : ${minutes(stats.duration ?? 0)}** · ${cas.length} cas dans ${specs.length} specs`
    + (stats.startTime ? ` · départ ${stats.startTime}` : ""), "");

  // LE CONTRÔLE DE L'INSTRUMENT : voir l'en-tête.
  const sautesPlaywright = n.saute + n.interrompu + n["non-lance"];
  const ecarts = [
    ["verts", n.vert, stats.expected], ["rouges", n.rouge, stats.unexpected],
    ["instables", n.instable, stats.flaky], ["sautés, coupés compris", sautesPlaywright, stats.skipped],
  ].filter(([, moi, eux]) => eux !== undefined && moi !== eux);
  if (ecarts.length > 0) {
    l.push(`> **Le bilan ne compte pas comme Playwright** : ${ecarts
      .map(([quoi, moi, eux]) => `${quoi} ${moi} ici, ${eux} pour lui`).join(" ; ")}.`, "");
  }

  l.push("| | Cas | Specs |", "|---|---:|---:|");
  l.push(`| Verts | ${n.vert} | ${nSpecs("verte")} |`);
  l.push(`| Rouges | ${n.rouge} | ${nSpecs("rouge")} |`);
  l.push(`| Instables (verts après reprise) | ${n.instable} | ${nSpecs("instable")} |`);
  l.push(`| Sautés par eux-mêmes | ${n.saute} | ${nSpecs("sautée")} |`);
  l.push(`| Coupés par la borne : interrompus ${n.interrompu}, non lancés ${n["non-lance"]} `
    + `| ${n.interrompu + n["non-lance"]} | ${nSpecs("coupée")} |`, "");

  const globales = (rapport.errors ?? []).map((e) => premiereLigne(e.message ?? e.value ?? e, 500));
  if (globales.length > 0) {
    l.push("### Erreurs hors des cas", "");
    for (const e of globales) l.push(`- ${echapper(e)}`);
    l.push("");
  }

  const rouges = cas.filter((c) => c.etat === "rouge" || c.etat === "instable" || c.etat === "interrompu");
  if (rouges.length > 0) {
    l.push("### Rouges, instables et interrompus", "");
    for (const c of rouges) {
      l.push(`- **${c.etat}** \`${c.fichier}:${c.ligne}\` ${echapper(c.titre)} (${secondes(c.duree)})`);
      if (c.erreur) l.push(`  - ${echapper(c.erreur)}`);
    }
    l.push("");
  }

  const raisons = new Map();
  for (const c of cas.filter((x) => x.etat === "saute")) {
    if (!raisons.has(c.raison)) raisons.set(c.raison, new Set());
    raisons.get(c.raison).add(c.fichier);
  }
  if (raisons.size > 0) {
    l.push("### Sauts, par raison", "");
    const triees = [...raisons].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
    for (const [raison, fichiers] of triees) {
      const nCas = cas.filter((c) => c.etat === "saute" && c.raison === raison).length;
      l.push(`- **${echapper(raison)}** : ${nCas} cas, ${fichiers.size} spec${fichiers.size > 1 ? "s" : ""} `
        + `(${[...fichiers].sort().join(", ")})`);
    }
    l.push("");
  }

  const longues = [...specs].sort((a, b) => b.duree - a.duree).slice(0, PLUS_LONGUES)
    .filter((s) => s.duree > 0);
  if (longues.length > 0) {
    l.push(`### Les ${longues.length} specs les plus longues`, "");
    l.push("Durée de leurs cas, crochets compris.", "");
    l.push("| Spec | État | Cas | Durée |", "|---|---|---:|---:|");
    for (const s of longues) l.push(`| \`${s.fichier}\` | ${s.etat} | ${s.cas} | ${secondes(s.duree)} |`);
    l.push("");
  }
  return l.join("\n");
}

/**
 * Le bilan de chaque passe de `dossier`. Rend le texte et le code de sortie : un si le dossier
 * manque, s'il ne porte aucune passe, ou si une passe n'a pas de rapport lisible.
 */
export function principal(dossier) {
  if (!dossier) return { code: 1, sortie: "Usage : node scripts/bilan-passe-e2e.mjs <dossier>" };
  const racine = resolve(dossier);
  if (!existsSync(racine)) {
    return { code: 1, sortie: `## Aucune passe\n\n\`${dossier}\` n'existe pas : aucune passe n'a écrit son rapport.\n` };
  }
  const passes = readdirSync(racine).filter((n) => statSync(join(racine, n)).isDirectory())
    .sort((a, b) => (a === PREMIERE ? -1 : b === PREMIERE ? 1 : a.localeCompare(b)));
  if (passes.length === 0) {
    return { code: 1, sortie: `## Aucune passe\n\n\`${dossier}\` ne porte aucun sous-dossier de passe.\n` };
  }
  let code = 0;
  const blocs = passes.map((nom) => {
    const chemin = join(racine, nom, RAPPORT);
    if (!existsSync(chemin)) {
      code = 1;
      return `## ${nom}\n\n**Aucun rapport** : \`${RAPPORT}\` manque. La passe a été arrêtée avant de `
        + "l'écrire, par la borne de son étape ou du job, ou n'a pas démarré.\n";
    }
    try {
      return bilanMarkdown(nom, JSON.parse(readFileSync(chemin, "utf8")));
    } catch (e) {
      code = 1;
      return `## ${nom}\n\n**Rapport illisible** : ${echapper(premiereLigne(e instanceof Error ? e.message : e))}\n`;
    }
  });
  return { code, sortie: `${blocs.join("\n")}\n` };
}

// LE SCRIPT NE TOURNE QUE LANCÉ, et non importé par son test.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, sortie } = principal(process.argv[2]);
  process.stdout.write(sortie);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, sortie, "utf8");
  process.exit(code);
}

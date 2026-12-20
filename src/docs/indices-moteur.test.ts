// src/docs/indices-moteur.test.ts — Chaque indice qu'une fiche donne au moteur est-il joué dans
// l'application, par un vrai composant ?
//
// POURQUOI CE GARDE. Le point 3 du diagnostic d'`ARCHITECTURE.md` le demandait : « une modification
// dans la logique de reset ou de cache peut se propager à l'ensemble des 200+ nœuds, car il n'y a pas
// de garde-fou par famille de nœud ». Ni le moteur ni la remise à zéro ne lisent la famille d'une
// fiche. Ce qui fait qu'une faute de cache ou de reset frappe un nœud et en épargne un autre, ce sont
// les indices d'`IndicesMoteur` (`core/types.ts`), et c'est donc par eux que la famille se compte.
//
// LE TROU, MESURÉ LE 2026-11-19 (pièce 0 du plan du point 3). Les deux gardes qui font Lancer, ▶ et
// ↺ dans l'application, le journal de passe et la base du son, jouaient quinze exemples, soit 79
// fiches sur 513. Aucune ne portait `jamaisCache`, `sansApercuAudio`, `affichageAutonome`,
// `executerEnDernier` ni `sortieHorsPlagePossible`. Ces comportements n'étaient éprouvés qu'à l'unité,
// sur des fiches fabriquées : un cache qui aurait ignoré `jamaisCache` laissait les deux gardes verts.
//
// CE QU'IL EXIGE, pour chaque indice, une déclaration et une seule :
//   — JOUÉ : une vraie fiche qui le porte est dans un exemple surveillé. Ce garde la cherche, et son
//     texte dit quel garde en voit la faute, plantée et vue rouge ;
//   — NON ÉPROUVÉ : une fiche qui le porte peut y être, mais les gestes des deux gardes n'atteignent
//     pas ce qui le lit, ou ce qu'il change ne s'y mesure pas. Le texte dit pourquoi, mesure à l'appui ;
//   — HORS DE PORTÉE : aucune fiche qui le porte ne peut jouer dans un exemple surveillé, pour la raison
//     écrite. Ce garde vérifie qu'aucune n'y est, et la déclaration tombe le jour où l'une y entre.
//
// LA TABLE EST TYPÉE SUR L'INTERFACE : un indice ajouté à `IndicesMoteur` sans y entrer ne compile
// pas. Et parce que `npx vitest run` ne vérifie pas les types, le premier cas relit aussi l'interface
// dans `core/types.ts`.
//
// UN EXEMPLE SURVEILLÉ est un exemple que jouent les deux gardes de l'application : inscrit dans la
// base du son (`tests-e2e/empreintes-exemples.json`), que le journal relit pour savoir quoi jouer, et
// dont les scénarios « lancer » et « gestes » sont dans la base des journaux
// (`tests-e2e/journaux-de-passe.json`). Le troisième, « reglage », ne règle que les nœuds qu'il
// choisit : un indice que seul un réglage fait lire doit être porté par l'un d'eux, ce que relit un
// cas à part.
//
// CE QU'IL NE PROUVE PAS : qu'une faute se voie. La présence d'une fiche n'en dit rien, et c'est la
// faute plantée qui le mesure ; ce garde tient seulement que le représentant ne disparaisse pas sans
// qu'on le dise.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { IndicesMoteur } from "../core/types";
import { toutesLesFiches } from "../plugins/catalogue-pret";

const RACINE = resolve(__dirname, "../..");

type Declaration =
  | { joue: string }
  | { nonEprouve: string }
  | { horsDePortee: string };

/** L'exemple livré qui porte les comportements qu'aucun autre exemple surveillé ne portait. */
const EPREUVE = "`ce-que-le-moteur-lit-sur-un-noeud`";

const INDICES = {
  jamaisCache: {
    joue: `« Quiz » dans ${EPREUVE}, en amont du nœud des gestes du journal : après le ↺ de ce nœud, `
      + "Lancer doit refaire « Quiz » au lieu de le reprendre du cache. Mesuré le 2026-11-19, l'indice "
      + "ignoré par `peutReutiliserLeCache` (`core/cache-execution.ts`) : le journal tombe sur le scénario "
      + "« gestes » de cet exemple, « Quiz » y passant à « terminé » sans avoir tourné, et ses trente et un "
      + "autres scénarios restent identiques. La base du son reste verte, le son étant le même.",
  },
  affichageAutonome: {
    horsDePortee: "Ses quatre porteuses attendent ce que les deux gardes n'ont pas. « Entrée audio » et "
      + "« Lecteur musique » attendent des fichiers de l'utilisateur ; « Carte sonore » et « Coordonnées "
      + "sur carte » attendent Electron, et le navigateur des deux gardes ne l'est pas : au banc, hors "
      + "ligne, elles rendent « Nécessite Electron. » (relevé du 2026-11-19).",
  },
  sansApercuAudio: {
    joue: `« Séparateur canaux » dans ${EPREUVE}, entre le générateur et les deux « Sortie audio ». `
      + "Mesuré le 2026-11-19, l'indice ignoré par le correctif de résultat (`ui/correctif-resultat.ts`) : "
      + "le séparateur reçoit un lecteur, et les deux gardes tombent sur cet exemple, le journal sur ses "
      + "deux scénarios, la base du son sur un aperçu qu'elle n'attendait pas.",
  },
  memoire: {
    nonEprouve: "Aucun module ne le lit, et il n'y a donc rien à planter. `ModeMemoire` (`core/memoire.ts`) "
      + "annonce qu'un nœud « flux » pourra travailler par blocs, et ce travail n'existe pas encore : "
      + "« Phaser » et « Séparateur canaux » le portent dans des exemples surveillés sans que rien ne le "
      + "consulte. Le jour où une lecture viendra, l'indice passera à « joué », sa faute plantée vue rouge.",
  },
  sortieNullePermise: {
    joue: "« Clavier isomorphe » dans `un-son-projete-en-microtonal` rend toutes ses sorties nulles, ce qui "
      + "est pour lui un résultat valide. Mesuré le 2026-11-19, l'indice ignoré par `estResultatEnErreur` "
      + "(`core/execution.ts`) : le nœud passe en erreur, et les deux gardes tombent sur cet exemple, le "
      + `journal sur ses deux scénarios. « Séparateur canaux » le porte aussi dans ${EPREUVE}, où il ne `
      + "rend jamais tout nul : là, la même faute ne se voit pas.",
  },
  executerEnDernier: {
    horsDePortee: "Sa seule porteuse, « Démonstration », n'a pas d'entrée, et sa sortie « Vidéo » est un "
      + "fichier que seule « Extraction PDF » reçoit : posée dans un exemple livré, elle n'y serait "
      + "reliée à rien qui la lise, et le contrat de graphe (`docs/contrat-graphe.test.ts`) refuse un "
      + "nœud relié à rien.",
  },
  relanceAutomatique: {
    joue: "« Maquette » dans `canon-de-proportions` et `patch-openmusic`, que le scénario « reglage » du "
      + "journal règle d'un cran par l'inspecteur sur le graphe calculé, avant un nœud ordinaire. Seul un "
      + "réglage changé lit l'indice (`ui/hooks/useRelanceApresReglage.ts`) : le 2026-11-19, la relance "
      + "ôtée à toutes les fiches laissait les deux gardes verts, leurs gestes n'étant que Lancer, ▶ et ↺. "
      + "Mesuré le 2026-11-20, la même faute : le journal tombe sur le scénario « reglage » de ces deux "
      + "exemples, au rang où la relance devait partir (21 sur 173, 13 sur 174), et ses 46 autres "
      + "scénarios restent identiques. La base du son, qui ne règle rien, ne la voit pas.",
  },
  apercuEstLeFichier: {
    joue: `« Sortie audio » dans \`deux-sons-deux-roles\`, dans ${EPREUVE} et dans d'autres exemples `
      + "surveillés : son aperçu est le fichier livré, et porte donc `bext` et `iXML`. La base du son relève "
      + "les morceaux de chaque WAV (`blocsWav` de `audio/empreinte-wav.ts`) depuis le 2026-11-20. Mesuré "
      + "le même jour, l'indice ignoré par le correctif de résultat : la base du son tombe sur ces deux "
      + "exemples, chaque « Sortie audio » perdant ses deux blocs, son niveau inchangé. Le journal reste "
      + "vert : il décrit l'aperçu à refaire par ses seules clés. Avant ce relevé, les deux gardes "
      + "restaient verts.",
  },
  sortieHorsPlagePossible: {
    nonEprouve: `« Générateur audio mathématique » le porte dans ${EPREUVE}, mais les porteuses que le `
      + "navigateur joue écrêtent elles-mêmes à ±0,5 (`securiserAmplitude` dans `audio/math-formules.ts`) : "
      + "le recadrage de l'aperçu que l'indice commande n'a rien à reprendre. Les deux qui pourraient "
      + "sortir de la plage, « Python Processor » et « Julia Processor », demandent Electron. Mesuré le "
      + "2026-11-19, le recadrage ôté : les deux gardes restent verts sur cet exemple.",
  },
  debutDeBoucle: {
    joue: "« Début de boucle » dans `un-echo-en-boucle-et-un-instrument`, trois tours d'un amplificateur. "
      + "Mesuré le 2026-11-21, l'indice ignoré par `deplierBoucles` (`core/boucle-graphe.ts`) : la boucle "
      + "ne se déplie plus, la base du son tombe sur `fin` et `ecoute` à 33,7 % d'efficace avec la fin en "
      + "erreur, et le journal sur ses deux scénarios dès le premier rang.",
  },
  finDeBoucle: {
    joue: "« Fin de boucle A » dans `un-echo-en-boucle-et-un-instrument`. Mesuré le 2026-11-21, l'indice "
      + "ignoré par `deplierBoucles` : le début n'a plus de fin, la base du son tombe sur `fin` et `ecoute` "
      + "à 33,7 % d'efficace, et le journal sur ses deux scénarios dès le premier rang.",
  },
  boucleParPasses: {
    nonEprouve: "Les boucles par voix, par créneau et sur un cercle le portent dans `gestion_graphe_complexite`, "
      + "mais ce qu'il commande, le refus d'en recopier une dans le ventre d'une boucle de graphe, n'y est "
      + "jamais atteint : cet exemple n'a pas de boucle de graphe, et un exemple livré ne peut pas porter "
      + "le câblage refusé. Mesuré le 2026-11-21, le refus ôté : les deux gardes restent verts sur cet "
      + "exemple. `core/boucle-graphe.test.ts` et `plugins/boucle-deux-mecaniques.test.ts` le tiennent.",
  },
  recoitLesEchecs: {
    nonEprouve: "« Fin de boucle par voix », « Fin de boucle par créneau » et « Fin de boucle par cercle » le portent dans "
      + "`gestion_graphe_complexite`, mais le moteur ne le lit que sur une entrée en échec, et cet exemple n'en a "
      + "aucune : relevé le 2026-12-19, aucun des 2 592 statuts de ses scénarios au journal n'est une erreur. Les "
      + "fins de collection referment un lot, dont le début lit un dossier par le pont d'Electron, que le "
      + "navigateur des deux gardes n'a pas. `core/execution.test.ts` tient l'indice au verdict du moteur ; "
      + "`plugins/fins-de-boucle-en-echec.test.ts`, `plugins/cercle-boucle-en-echec.test.ts` et "
      + "`plugins/boucles-par-canal-et-creneau.test.ts` le tiennent "
      + "par le vrai moteur, une passe en échec ; `boucle-collection.spec.ts` et "
      + "`boucle-collection-un-fichier.spec.ts`, sur un pont simulé, dans l'application (2026-12-12).",
  },
} satisfies Record<keyof IndicesMoteur, Declaration>;

type Indice = keyof typeof INDICES;

/** Les indices que seul un réglage changé fait lire : leur représentant doit être un nœud réglé. */
const JOUES_PAR_UN_REGLAGE: readonly Indice[] = ["relanceAutomatique"];

const lireJson = <T>(chemin: string): T => JSON.parse(readFileSync(join(RACINE, chemin), "utf8")) as T;

/** Les exemples que jouent les deux gardes de l'application. */
function exemplesSurveilles(): string[] {
  const son = lireJson<{ exemples: Record<string, unknown> }>("tests-e2e/empreintes-exemples.json");
  const journaux = lireJson<{ exemples: Record<string, { lancer?: unknown; gestes?: unknown }> }>(
    "tests-e2e/journaux-de-passe.json");
  return Object.keys(son.exemples).filter((f) => journaux.exemples[f]?.lancer && journaux.exemples[f]?.gestes).sort();
}

/** Les fiches d'un graphe, celles des métas comprises : tout objet qui nomme une fiche. */
function fichesDe(fichier: string): Set<string> {
  const ids = new Set<string>();
  const parcourir = (o: unknown): void => {
    if (!o || typeof o !== "object") return;
    const id = (o as { ficheId?: unknown }).ficheId;
    if (typeof id === "string") ids.add(id);
    for (const v of Object.values(o)) parcourir(v);
  };
  parcourir(lireJson(join("exemples", fichier)));
  return ids;
}

const porte = (indice: Indice) => (f: unknown): boolean => {
  const v = (f as Partial<IndicesMoteur>)[indice];
  return v !== undefined && v !== false;
};

/** Pour un indice, les fiches qui le portent dans chaque exemple surveillé où il y en a. */
function porteusesSurveillees(indice: Indice): string[] {
  const porteuses = new Set(toutesLesFiches.filter(porte(indice)).map((f) => f.id));
  return exemplesSurveilles().flatMap((ex) => {
    const ici = [...fichesDe(ex)].filter((id) => porteuses.has(id));
    return ici.length > 0 ? [`${ex} : ${ici.join(", ")}`] : [];
  });
}

const sorte = (d: Declaration): "joue" | "nonEprouve" | "horsDePortee" =>
  "joue" in d ? "joue" : "nonEprouve" in d ? "nonEprouve" : "horsDePortee";

describe("les indices du moteur, joués par de vrais composants", () => {
  it("LA TABLE SUIT L'INTERFACE, relue dans `core/types.ts`", () => {
    const source = readFileSync(join(RACINE, "src/core/types.ts"), "utf8");
    const corps = source.split(/^export interface IndicesMoteur \{$/m)[1]?.split(/^\}$/m)[0];
    expect(corps, "l'interface `IndicesMoteur` est introuvable dans `core/types.ts`").toBeDefined();
    const declares = [...corps!.matchAll(/^ {2}(\w+)\?:/gm)].map((m) => m[1]).sort();
    expect(declares.length, "aucun indice relu : le motif ne mord plus sur l'interface").toBeGreaterThan(0);
    expect(Object.keys(INDICES).sort(), "un indice de l'interface manque à la table, ou l'inverse").toEqual(declares);
  });

  it("LES EXEMPLES SURVEILLÉS SONT LÀ, et chacun est un graphe livré", () => {
    const surveilles = exemplesSurveilles();
    expect(surveilles.length, "aucun exemple n'est joué par les deux gardes").toBeGreaterThan(0);
    for (const ex of surveilles) expect(existsSync(join(RACINE, "exemples", ex)), ex).toBe(true);
  });

  it("CHAQUE DÉCLARATION DIT SA RAISON", () => {
    for (const [indice, d] of Object.entries(INDICES) as [Indice, Declaration][]) {
      const texte = Object.values(d)[0] as string;
      expect(texte.length, `${indice} : une déclaration sans raison n'en est pas une`).toBeGreaterThan(80);
    }
  });

  it("UN INDICE JOUÉ EST PORTÉ PAR UNE FICHE D'UN EXEMPLE SURVEILLÉ", () => {
    const manquants = (Object.keys(INDICES) as Indice[])
      .filter((i) => sorte(INDICES[i]) === "joue" && porteusesSurveillees(i).length === 0)
      .map((i) => `  ${i} : porté par ${toutesLesFiches.filter(porte(i)).map((f) => f.id).join(", ") || "aucune fiche"}`);
    expect(manquants, ["",
      "Ces indices sont déclarés joués, et aucune fiche qui les porte n'est plus dans un exemple que jouent",
      "le journal de passe et la base du son. Une faute du cache ou de la remise à zéro sur eux passerait",
      "donc les deux gardes. Remettez un représentant dans un exemple surveillé, ou déclarez l'indice",
      "non éprouvé ou hors de portée, avec sa raison :", ...manquants, ""].join("\n")).toEqual([]);
  });

  // LA PRÉSENCE NE SUFFIT PAS À CELUI-LÀ : seul un réglage changé le lit, et le journal ne règle que les
  // nœuds qu'il choisit. Ce cas relit donc les marques de son scénario « reglage » dans la base.
  it("UN INDICE JOUÉ PAR UN RÉGLAGE EST PORTÉ PAR UN NŒUD QUE LE JOURNAL RÈGLE", () => {
    const journaux = lireJson<{ exemples: Record<string, { reglage?: string[] }> }>("tests-e2e/journaux-de-passe.json");
    const regles = exemplesSurveilles().flatMap((ex) => {
      const fiches = new Map(lireJson<{ nodes: { id: string; data?: { ficheId?: string } }[] }>(join("exemples", ex))
        .nodes.map((n) => [n.id, n.data?.ficheId ?? ""]));
      return (journaux.exemples[ex]?.reglage ?? []).flatMap((l) => {
        const id = /^— réglage (\S+) · /.exec(l)?.[1];
        return id ? [{ ex, id, fiche: toutesLesFiches.find((f) => f.id === fiches.get(id)) }] : [];
      });
    });
    expect(regles.length, "aucune marque « réglage » dans la base des journaux : le motif ne mord plus").toBeGreaterThan(0);
    const manquants = JOUES_PAR_UN_REGLAGE
      .filter((i) => sorte(INDICES[i]) === "joue" && !regles.some((r) => porte(i)(r.fiche ?? {})))
      .map((i) => `  ${i} : nœuds réglés ${regles.map((r) => `${r.ex} · ${r.id}`).join(", ")}`);
    expect(manquants, ["",
      "Ces indices sont déclarés joués, et aucun nœud que règle le scénario « reglage » du journal de passe",
      "ne les porte. Rétablissez la base, ou déclarez l'indice non éprouvé, avec sa raison :", ...manquants, ""].join("\n"))
      .toEqual([]);
  });

  it("UNE DÉCLARATION HORS DE PORTÉE TOMBE QUAND UNE PORTEUSE ENTRE DANS UN EXEMPLE SURVEILLÉ", () => {
    const perimees = (Object.keys(INDICES) as Indice[])
      .filter((i) => sorte(INDICES[i]) === "horsDePortee")
      .flatMap((i) => porteusesSurveillees(i).map((l) => `  ${i} · ${l}`));
    expect(perimees, ["",
      "Ces indices sont déclarés hors de portée, et une fiche qui les porte est maintenant jouée par les",
      "deux gardes. Plantez la faute qui ignore l'indice, voyez-la rouge, et déclarez-le joué :", ...perimees, ""].join("\n"))
      .toEqual([]);
  });
});

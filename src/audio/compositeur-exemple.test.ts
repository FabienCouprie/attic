// audio/compositeur-exemple.test.ts — L'exemple « Une valse composée par la grille » est, octet pour
// octet, le graphe que la grille par défaut bâtit pour la phrase de « Composer une valse ». Un changement
// de la grille, des sortes de rôle ou du constructeur le fait tomber ; après avoir écouté le graphe neuf,
// `ECRIRE_EXEMPLES_COMPOSITEUR=1 npx vitest run src/audio/compositeur-exemple.test.ts` le réécrit.

import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { PHRASE_PAR_DEFAUT } from "../plugins/compositeur-soundhelix";
import { lireGrille } from "./compositeur-grille";
import { grilleParDefaut } from "./compositeur-grille-defaut";
import { lirePhrase } from "./compositeur-lecture";
import { batirGraphe } from "./compositeur-graphe";
import { type GrapheProjet, versProjet } from "./compositeur-ecriture";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const EXEMPLES = new URL("../../exemples/", import.meta.url);
const DORE = new URL("une-valse-composee-par-la-grille.json", EXEMPLES);
const SOURCE = new URL("composer-une-valse.json", EXEMPLES);

/** Un graphe enregistré dans la forme des fichiers d'`exemples/` : un nœud et une arête par ligne. */
function texteDeProjet(p: GrapheProjet): string {
  const lignes = (xs: unknown[]) => xs.map((x) => `    ${JSON.stringify(x)}`).join(",\n");
  return `{\n  "nodes": [\n${lignes(p.nodes)}\n  ],\n  "edges": [\n${lignes(p.edges)}\n  ],\n  "metas": [],\n`
    + `  "viewport": { "x": ${p.viewport.x}, "y": ${p.viewport.y}, "zoom": ${p.viewport.zoom} }\n}\n`;
}

const bati = () => versProjet(batirGraphe(lirePhrase(PHRASE_PAR_DEFAUT, lireGrille(grilleParDefaut("fr"))), {
  parametres: (id) => fiches.get(id)?.parametres,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
}, PHRASE_PAR_DEFAUT));

describe("l'exemple bâti par la grille", () => {
  it("« Une valse composée par la grille » est le graphe que la grille bâtit pour la phrase de l'exemple", () => {
    const attendu = texteDeProjet(bati());
    if (process.env.ECRIRE_EXEMPLES_COMPOSITEUR === "1") writeFileSync(DORE, attendu, "utf8");
    expect(readFileSync(DORE, "utf8").replace(/\r\n/g, "\n")).toBe(attendu);
  });

  it("« Composer une valse » porte la même phrase, sur l'entrée du compositeur", () => {
    const g = JSON.parse(readFileSync(SOURCE, "utf8")) as { nodes: { id: string; data: { ficheId: string; parametres: Record<string, unknown> } }[];
      edges: { source: string; target: string; targetHandle: string }[] };
    const source = g.nodes.find((n) => n.data.ficheId === "source-texte")!;
    const compositeur = g.nodes.find((n) => n.data.ficheId === "composer-soundhelix")!;
    expect(source.data.parametres.Texte).toBe(PHRASE_PAR_DEFAUT);
    expect(g.edges).toContainEqual(expect.objectContaining({ source: source.id, target: compositeur.id, targetHandle: "in:0" }));
  });
});

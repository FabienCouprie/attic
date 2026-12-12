// ui/champ-fichier.test.ts — Chaque champ de fichier de `src/` se vide après lecture.
//
// UN CHAMP QUI GARDE SA SÉLECTION NE SIGNALE RIEN QUAND ON RECHOISIT LE MÊME FICHIER. Mesuré le
// 2026-12-12 : après la réouverture d'un projet qui avait perdu ses fichiers, les reposer sur les vues
// des nœuds était sans effet. La barre d'outils et l'inspecteur vidaient leurs champs, les huit champs
// des vues non. Le garde lit chaque élément `<input … type="file" … />` des sources, et exige qu'il
// passe par `fichierChoisi` ou vide sa valeur lui-même.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { ChangeEvent } from "react";
import { describe, expect, it } from "vitest";

import { fichierChoisi } from "./champ-fichier";

const SRC = join(process.cwd(), "src");

/** Chaque élément `<input …/>` qui porte `type="file"`, avec le fichier et la ligne où il commence. */
function champsDeFichier(): { ou: string; element: string }[] {
  const trouves: { ou: string; element: string }[] = [];
  const parcourir = (d: string) => {
    for (const n of readdirSync(d)) {
      const c = join(d, n);
      if (statSync(c).isDirectory()) { parcourir(c); continue; }
      if (!n.endsWith(".tsx") || /\.test\.tsx?$/.test(n)) continue;
      const source = readFileSync(c, "utf8");
      for (let i = source.indexOf("<input"); i >= 0; i = source.indexOf("<input", i + 1)) {
        const fin = source.indexOf("/>", i);
        const element = source.slice(i, fin < 0 ? undefined : fin + 2);
        if (!/type="file"/.test(element)) continue;
        const ligne = source.slice(0, i).split("\n").length;
        trouves.push({ ou: `${relative(SRC, c).replace(/\\/g, "/")}:${ligne}`, element });
      }
    }
  };
  parcourir(SRC);
  return trouves;
}

describe("un champ de fichier", () => {
  it("fichierChoisi REND LE FICHIER ET VIDE LE CHAMP", () => {
    const f = new File(["x"], "patch.pd");
    const cible = { files: [f], value: "C:\\fakepath\\patch.pd" };
    expect(fichierChoisi({ target: cible } as unknown as ChangeEvent<HTMLInputElement>)).toBe(f);
    expect(cible.value).toBe("");
  });

  it("ET UN CHAMP SANS FICHIER EST VIDÉ QUAND MÊME", () => {
    const cible = { files: [] as File[], value: "x" };
    expect(fichierChoisi({ target: cible } as unknown as ChangeEvent<HTMLInputElement>)).toBeUndefined();
    expect(cible.value).toBe("");
  });

  it("CHAQUE CHAMP DE FICHIER DES SOURCES SE VIDE APRÈS LECTURE", () => {
    const champs = champsDeFichier();
    // LE GARDE DOIT VOIR CE QU'IL GARDE : les huit des vues, l'inspecteur, les deux de la barre.
    expect(champs.length, "le garde ne trouve plus les champs de fichier").toBeGreaterThanOrEqual(11);
    const fautifs = champs.filter((c) => !/fichierChoisi\(|\.value\s*=\s*""/.test(c.element)).map((c) => c.ou);
    expect(fautifs, [
      "Un champ de fichier qui garde sa sélection ne signale rien quand on rechoisit le même fichier.",
      "Lisez-le par `fichierChoisi` de `ui/champ-fichier.ts`.",
    ].join("\n")).toEqual([]);
  });
});

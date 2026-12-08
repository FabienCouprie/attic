// electron/lister-dossier.test.ts — Les fichiers d'un dossier, et ceux de ses sous-dossiers quand on les demande.
//
// CE QUE CE FICHIER TIENT (« Fusion d'un dossier de SoundFont », 2026-12-08).
//  · Sans options, `dossier:lire` rend ce qu'il rendait : l'audio et le MIDI du dossier même, triés
//    par nom, sans descendre ni rien rendre d'autre.
//  · Avec `{ extensions, recursif }`, il descend à toute profondeur, rend le chemin relatif de chaque
//    fichier, ignore la casse de l'extension et trie sur le chemin relatif.
//  · Une jonction qui remonte vers le dossier de départ n'est pas suivie : la descente finit.
//  · Un dossier de départ illisible lève, ce que le canal rend en `null`.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const { listerDossier } = exiger("./lister-dossier.cjs") as {
  listerDossier: (chemin: string, options?: { extensions?: string[]; recursif?: boolean }) => Promise<Array<{ nom: string; chemin: string; relatif?: string }>>;
};

let racine = "";
beforeEach(() => {
  racine = mkdtempSync(join(tmpdir(), "attic-lister-"));
  const poser = (rel: string) => {
    const p = join(racine, ...rel.split("/"));
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, "x");
  };
  for (const rel of ["b.wav", "a.mid", "notes.txt", "Haut.SF2", "DX7/Brass/Cor.sf2", "DX7/Brass/lisez-moi.pdf", "DX7/Orgue.sf2", "DX7/Brass/son.wav", "module90/module90.sf2"]) poser(rel);
});
afterEach(() => rmSync(racine, { recursive: true, force: true }));

describe("la liste d'un dossier", () => {
  it("SANS OPTIONS, REND L'AUDIO ET LE MIDI DU DOSSIER MÊME, triés par nom, comme avant", async () => {
    const l = await listerDossier(racine);
    expect(l).toEqual([{ nom: "a.mid", chemin: join(racine, "a.mid") }, { nom: "b.wav", chemin: join(racine, "b.wav") }]);
  });

  it("EN DESCENTE, REND LES EXTENSIONS DEMANDÉES DE CHAQUE SOUS-DOSSIER, la casse ignorée, triées par chemin relatif", async () => {
    const l = await listerDossier(racine, { extensions: [".sf2"], recursif: true });
    expect(l.map((f) => f.relatif)).toEqual(["DX7/Brass/Cor.sf2", "DX7/Orgue.sf2", "Haut.SF2", "module90/module90.sf2"]);
    expect(l[0]).toEqual({ nom: "Cor.sf2", chemin: join(racine, "DX7", "Brass", "Cor.sf2"), relatif: "DX7/Brass/Cor.sf2" });
  });

  it("NE SUIT PAS UNE JONCTION qui remonte vers le dossier de départ", async () => {
    symlinkSync(racine, join(racine, "DX7", "boucle"), "junction");
    const l = await listerDossier(racine, { extensions: [".sf2"], recursif: true });
    expect(l.map((f) => f.relatif)).toEqual(["DX7/Brass/Cor.sf2", "DX7/Orgue.sf2", "Haut.SF2", "module90/module90.sf2"]);
  });

  it("LÈVE SUR UN DOSSIER DE DÉPART ILLISIBLE, ce que le canal rend en null", async () => {
    await expect(listerDossier(join(racine, "absent"), { recursif: true })).rejects.toThrow();
  });
});

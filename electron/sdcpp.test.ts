// electron/sdcpp.test.ts — Ce que le pont dit à stable-diffusion.cpp, et ce qu'il en relit.
//
// LES LIGNES DE LA BARRE SONT CELLES DU MOTEUR, recopiées d'un journal relevé le 2026-10-27 sur
// la version épinglée, code d'effacement ANSI compris : une barre imaginée aurait prouvé que mon
// expression lit ce que j'imagine.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const {
  argumentsMoss, argumentsKlein, ecrireDepart, ecrireReference, etapeDeLigne, extensionDepart,
  extensionReference, FICHIERS, FICHIERS_KLEIN,
} = require("./sdcpp.cjs");

const ECHAP = String.fromCharCode(27);
const BASE = {
  modele: { diffusion: "d.gguf", llm: "l.gguf", vae: "v.safetensors", tokenizer: "t.json" },
  prompt: "prompt.txt", negatif: null, sortie: "o.png",
  graine: 42, etapes: 20, guidage: 3, largeur: 1024, hauteur: 768, calcul: "",
};
const BASE_KLEIN = {
  modele: { diffusion: "k.gguf", llm: "q.gguf", vae: "v.safetensors" },
  prompt: "prompt.txt", reference: null, sortie: "o.png",
  graine: 42, etapes: 4, guidage: 1, largeur: 1024, hauteur: 1024, calcul: "",
};
const valeur = (a: string[], cle: string) => a[a.indexOf(cle) + 1];

describe("le pont de stable-diffusion.cpp", () => {
  it("passe les quatre fichiers du modèle, chacun à sa place", () => {
    const a = argumentsMoss(BASE);
    expect(valeur(a, "--diffusion-model")).toBe("d.gguf");
    expect(valeur(a, "--llm")).toBe("l.gguf");
    expect(valeur(a, "--vae")).toBe("v.safetensors");
    // LE TOKENISEUR EST EXIGÉ À PART : le vocabulaire de Qwen3.5 n'est pas celui que sd.cpp embarque.
    expect(valeur(a, "--tokenizer")).toBe("t.json");
  });

  it("LE PROMPT PASSE PAR UN FICHIER, et les réglages par leur nom", () => {
    // Écrit sur la ligne de commande, un JSON de mise en page portant des accents traverserait
    // l'encodage de Windows.
    const a = argumentsMoss(BASE);
    expect(valeur(a, "--prompt-file")).toBe("prompt.txt");
    expect(a).not.toContain("-p");
    expect(valeur(a, "--steps")).toBe("20");
    expect(valeur(a, "--cfg-scale")).toBe("3");
    expect(valeur(a, "-s")).toBe("42");
    expect(valeur(a, "-W")).toBe("1024");
    expect(valeur(a, "-H")).toBe("768");
    expect(valeur(a, "-o")).toBe("o.png");
  });

  it("« AUTOMATIQUE » NE PASSE AUCUN PÉRIPHÉRIQUE, et un choix passe tel quel", () => {
    expect(argumentsMoss(BASE)).not.toContain("--backend");
    expect(valeur(argumentsMoss({ ...BASE, calcul: "Vulkan1" }), "--backend")).toBe("Vulkan1");
  });

  it("L'IMAGE DE DÉPART PASSE PAR `-i` AVEC SA FORCE, et rien des deux sans elle", () => {
    // LA FAUTE QUE CE CAS ATTRAPE : une image écrite puis jamais nommée au moteur, qui tirerait du bruit seul.
    expect(argumentsMoss({ ...BASE, force: 0.6 })).not.toContain("-i");
    expect(argumentsMoss({ ...BASE, force: 0.6 })).not.toContain("--strength");
    const a = argumentsMoss({ ...BASE, depart: "depart.png", force: 0.6 });
    expect([valeur(a, "-i"), valeur(a, "--strength")]).toEqual(["depart.png", "0.6"]);
    // UNE FORCE HORS DE [0, 1] EST RAMENÉE dans la plage que le moteur attend.
    expect(valeur(argumentsMoss({ ...BASE, depart: "d.png", force: 1.4 }), "--strength")).toBe("1");
  });

  it("L'IMAGE DE DÉPART EST ÉCRITE DANS LE DOSSIER DE TRAVAIL, sous l'extension que le moteur sait lire", async () => {
    // RELEVÉ LE 2026-11-26 sur la version épinglée : le moteur lit le PNG et le JPEG à leur contenu,
    // mais refuse un WebP écrit sous une autre extension que `.webp`.
    const travail = mkdtempSync(join(tmpdir(), "attic-moss-essai-"));
    try {
      const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);
      const jpeg = new Uint8Array([255, 216, 255, 224]);
      expect([extensionDepart(webp), extensionDepart(jpeg)]).toEqual(["webp", "png"]);
      const chemin = await ecrireDepart(travail, webp);
      expect(chemin).toBe(join(travail, "depart.webp"));
      expect(Array.from(readFileSync(chemin))).toEqual(Array.from(webp));
      expect(await ecrireDepart(travail, null)).toBeNull();
      expect(await ecrireDepart(travail, new Uint8Array(0))).toBeNull();
    } finally {
      rmSync(travail, { recursive: true, force: true });
    }
  });

  it("un prompt négatif absent n'est pas passé, un prompt négatif l'est par son fichier", () => {
    expect(argumentsMoss(BASE)).not.toContain("--negative-prompt-file");
    expect(valeur(argumentsMoss({ ...BASE, negatif: "neg.txt" }), "--negative-prompt-file")).toBe("neg.txt");
  });

  it("LIT L'ÉTAPE DANS LA BARRE DU MOTEUR, et rien dans les autres lignes", () => {
    expect(etapeDeLigne(`  |==>                                               |  1/25 -   1.87s/it - ETA 00:44${ECHAP}[K`))
      .toEqual({ faite: 1, total: 25 });
    expect(etapeDeLigne("  |=====>   | 12/20 -   3.40it/s - ETA 00:04")).toEqual({ faite: 12, total: 20 });
    // LA LECTURE DES POIDS A LA MÊME BARRE, et ce n'est pas le travail : elle compte des tenseurs.
    expect(etapeDeLigne(`  |##################################################| 140/140 - 882.20MB/s${ECHAP}[K`)).toBeNull();
    expect(etapeDeLigne("[I] sampling completed, taking 26.34s --- image.cpp:953")).toBeNull();
  });

  it("les quatre fichiers portent les noms que le manifeste des modèles inscrit", () => {
    expect(Object.values(FICHIERS).sort()).toEqual([
      "flux2-vae.safetensors", "moss-image-sft-q4_k.gguf", "moss-image-tokenizer.json", "qwen3.5-9b-q4_k_m.gguf",
    ]);
  });

  it("KLEIN : trois fichiers, sans tokeniseur séparé, et le VAE de MOSS-Image partagé", () => {
    // La documentation de la version épinglée (be48649, docs/flux2.md) ne passe aucun `--tokenizer`
    // à Klein : son encodeur Qwen3-4B porte son vocabulaire. Le VAE est celui de FLUX.2, déjà là.
    const a = argumentsKlein(BASE_KLEIN);
    expect(valeur(a, "--diffusion-model")).toBe("k.gguf");
    expect(valeur(a, "--llm")).toBe("q.gguf");
    expect(valeur(a, "--vae")).toBe("v.safetensors");
    expect(a).not.toContain("--tokenizer");
    expect(valeur(a, "--prompt-file")).toBe("prompt.txt");
    expect(a).not.toContain("-p");
    expect(valeur(a, "--steps")).toBe("4");
    expect(valeur(a, "--cfg-scale")).toBe("1");
    expect(valeur(a, "--sampling-method")).toBe("euler");
    expect(valeur(a, "-s")).toBe("42");
    expect(valeur(a, "-W")).toBe("1024");
    expect(valeur(a, "-H")).toBe("1024");
    expect(valeur(a, "-o")).toBe("o.png");
    expect(Object.values(FICHIERS_KLEIN).sort()).toEqual([
      "flux-2-klein-4b-q4_0.gguf", "flux2-vae.safetensors", "qwen3-4b-q4_k_m.gguf",
    ]);
    expect(FICHIERS_KLEIN.vae).toBe(FICHIERS.vae);
  });

  it("KLEIN : la référence passe par `-r` seule, et rien d'elle sans image", () => {
    // LE DOCUMENT `docs/flux2.md` DE LA VERSION ÉPINGLÉE : `-r kontext_input.png` édite l'image,
    // sans `-i` ni `--strength`, qui sont le bruitage de l'image de départ de MOSS-Image.
    expect(argumentsKlein(BASE_KLEIN)).not.toContain("-r");
    expect(argumentsKlein(BASE_KLEIN)).not.toContain("--strength");
    const a = argumentsKlein({ ...BASE_KLEIN, reference: "reference.png" });
    expect(valeur(a, "-r")).toBe("reference.png");
    expect(a).not.toContain("-i");
    expect(a).not.toContain("--strength");
  });

  it("KLEIN : « AUTOMATIQUE » NE PASSE AUCUN PÉRIPHÉRIQUE, et un choix passe tel quel", () => {
    expect(argumentsKlein(BASE_KLEIN)).not.toContain("--backend");
    expect(valeur(argumentsKlein({ ...BASE_KLEIN, calcul: "Vulkan1" }), "--backend")).toBe("Vulkan1");
  });

  it("LA RÉFÉRENCE DE KLEIN EST ÉCRITE SOUS SON EXTENSION RÉELLE, PNG, JPEG OU WEBP", async () => {
    const travail = mkdtempSync(join(tmpdir(), "attic-klein-essai-"));
    try {
      const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);
      const jpeg = new Uint8Array([255, 216, 255, 224]);
      const png = new Uint8Array([137, 80, 78, 71]);
      expect([extensionReference(webp), extensionReference(jpeg), extensionReference(png)]).toEqual(["webp", "jpg", "png"]);
      const chemin = await ecrireReference(travail, jpeg);
      expect(chemin).toBe(join(travail, "reference.jpg"));
      expect(Array.from(readFileSync(chemin))).toEqual(Array.from(jpeg));
      expect(await ecrireReference(travail, null)).toBeNull();
      expect(await ecrireReference(travail, new Uint8Array(0))).toBeNull();
    } finally {
      rmSync(travail, { recursive: true, force: true });
    }
  });
});

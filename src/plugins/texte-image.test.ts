// plugins/texte-image.test.ts — L'enregistrement du nœud Texte → image, et ce que dit son message.
import { afterEach, describe, it, expect, vi } from "vitest";
import { fiches } from "./texte-image";
import { ctxDEssai } from "../core/contexte-essai";

function trouver(id: string) {
  return fiches.find((f) => f.id === id);
}

describe("nœud Texte → image", () => {
  it("le nœud texte-image est enregistré", () => {
    expect(trouver("texte-image")).toBeDefined();
  });

  it("a une sortie image et une entrée prompt non obligatoire", () => {
    const f = trouver("texte-image")!;
    expect(f.sorties).toEqual([{ nom: "Image", type: "image" }]);
    expect(f.entrees[0].requis).toBe(false);
  });

  it("retourne une erreur si l'API bureau n'est pas disponible", async () => {
    const f = trouver("texte-image")!;
    const ctx = ctxDEssai();
    const res = await f.executer(ctx as any);
    expect(res.erreur).toBe(true);
    expect(res.valeurs[0]).toBeNull();
    expect(res.message).toContain("bureau");
  });

  it("est cachable pour éviter de regénérer lorsqu'un nœud aval est rejoué", () => {
    const f = trouver("texte-image")!;
    expect(f.jamaisCache).toBeUndefined();
  });
});

describe("un texte que le modèle n'a pas lu en entier", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  /** Le nœud, avec un pont qui rend une image et ce que le moteur dit du texte. */
  async function executer(texteLuJusqua: string | null) {
    const rep = { ok: true, rgba: new Uint8Array(4), width: 1, height: 1, seed: 5, texteLuJusqua };
    vi.stubGlobal("window", { api: { genererImageSdxs: async () => rep } });
    vi.stubGlobal("ImageData", class {});
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => ({ putImageData: () => {} }),
        toBlob: (rendre: (b: Blob) => void) => rendre(new Blob([new Uint8Array(4)], { type: "image/png" })),
      }),
    });
    return trouver("texte-image")!.executer(ctxDEssai([null], { Graine: 5 }) as any);
  }

  it("SON MESSAGE CITE LES DERNIERS MOTS LUS, et l'image est rendue", async () => {
    const r = await executer("an old harbour");
    expect(r.erreur).toBeFalsy();
    expect(r.valeurs[0]).toBeInstanceOf(File);
    expect(r.message).toBe("Texte → image · seed 5 · texte trop long : lu jusqu'à « …an old harbour », la suite est ignorée");
  });

  it("en anglais aussi", async () => {
    vi.stubGlobal("localStorage", { getItem: () => "en" });
    expect((await executer("an old harbour")).message)
      .toBe("Text to image · seed 5 · text too long: read up to “…an old harbour”, the rest is ignored");
  });

  it("un texte lu en entier n'ajoute rien au message", async () => {
    expect((await executer(null)).message).toBe("Texte → image · seed 5");
  });
});

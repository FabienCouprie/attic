// plugins/texte-image-klein.test.ts — Ce que le composant demande au pont, et ce qu'il refuse.
//
// L'IMAGE ELLE-MÊME N'EST PAS ÉPROUVÉE ICI : elle demande stable-diffusion.cpp, une carte et les
// 5,3 Go des modèles de Klein. Ce cas tient ce qui part vers le pont, réglage par réglage, pour
// qu'aucun ne soit lu puis jeté ; l'image se mesure dans l'application.
import { afterEach, describe, expect, it, vi } from "vitest";
import { fiches } from "./texte-image-klein";
import { ctxDEssai } from "../core/contexte-essai";

const fiche = fiches.find((f) => f.id === "texte-image-klein")!;

function contexte(params: Record<string, string | number> = {}, entree: unknown = null, image: unknown = null) {
  return ctxDEssai([entree, image], params, { signal: new AbortController().signal });
}

/** Un faux pont qui garde ce qu'on lui demande et répond un échec, pour s'arrêter avant l'image. */
function poserPont() {
  const demandes: Record<string, unknown>[] = [];
  vi.stubGlobal("api", {
    sdcppKlein: async (o: Record<string, unknown>) => { demandes.push(o); return { ok: false, journal: "arrêt du cas" }; },
    sdcppKleinProgression: () => () => {},
  });
  return demandes;
}

/** Un faux pont qui rend une image, pour lire ce que le composant rend. */
function poserPontReussi() {
  const demandes: Record<string, unknown>[] = [];
  vi.stubGlobal("api", {
    sdcppKlein: async (o: Record<string, unknown>) => { demandes.push(o); return { ok: true, png: new Uint8Array([137, 80, 78, 71]) }; },
    sdcppKleinProgression: () => () => {},
  });
  return demandes;
}

/** Les octets d'une image d'essai : le composant les remet au pont sans les décoder. */
const OCTETS_PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const imageDEssai = (nom = "reference.png", type = "image/png", octets: Uint8Array = OCTETS_PNG) =>
  new File([octets as unknown as BlobPart], nom, { type });

afterEach(() => { vi.unstubAllGlobals(); });

describe("le composant Texte → image (Klein)", () => {
  it("rend une image, et son prompt et son image d'entrée sont facultatifs", () => {
    expect(fiche.sorties.map((s) => [s.nom, s.type])).toEqual([["Image", "image"]]);
    // L'IMAGE VIENT APRÈS LE PROMPT : un câble enregistré sur le rang 0 garde son port.
    expect(fiche.entrees.map((e) => [e.nom, e.type, e.requis])).toEqual([["Prompt", "texte", false], ["Image", "image", false]]);
  });

  it("hors de l'application de bureau, il le dit au lieu de rendre rien", async () => {
    const r = await fiche.executer(contexte() as any);
    expect(r.erreur).toBe(true);
    expect(r.valeurs).toEqual([null]);
  });

  it("CHAQUE RÉGLAGE PART VERS LE PONT, avec la valeur réglée", async () => {
    const demandes = poserPont();
    await fiche.executer(contexte({
      "Prompt": "change the sky to sunset", "Largeur": 768, "Hauteur": 512,
      "Étapes": 8, "Guidage": 2.5, "Graine": 77, "Calcul": "Vulkan1",
    }, null, imageDEssai()) as any);
    expect(demandes[0]).toEqual({
      prompt: "change the sky to sunset", reference: OCTETS_PNG,
      graine: 77, etapes: 8, guidage: 2.5, largeur: 768, hauteur: 512, calcul: "Vulkan1",
    });
  });

  it("S'OUVRE EN 1024 × 1024, 4 ÉTAPES ET GUIDAGE 1, et c'est ce qui part quand rien n'est réglé", async () => {
    // Les valeurs par défaut du document `docs/flux2.md` de la version épinglée, et de sa recette
    // `examples/server/recipes/flux2-klein-4b.json` : Klein est distillé pour quatre étapes à 1,0.
    const defaut = (nom: string) => fiche.parametres.find((p) => p.nom === nom)!.defaut;
    expect([defaut("Largeur"), defaut("Hauteur"), defaut("Étapes"), defaut("Guidage")]).toEqual([1024, 1024, 4, 1]);
    const demandes = poserPont();
    await fiche.executer(contexte() as any);
    expect([demandes[0].largeur, demandes[0].hauteur, demandes[0].etapes, demandes[0].guidage])
      .toEqual([1024, 1024, 4, 1]);
  });

  it("UNE TAILLE QUI N'EST PAS UN MULTIPLE DE SEIZE Y EST RAMENÉE, le modèle l'exigeant", async () => {
    const demandes = poserPont();
    await fiche.executer(contexte({ "Largeur": 1000, "Hauteur": 700 }) as any);
    expect([demandes[0].largeur, demandes[0].hauteur]).toEqual([1008, 704]);
  });

  it("L'ENTRÉE PROMPT REMPLACE LE RÉGLAGE quand elle porte un texte, et pas quand elle est vide", async () => {
    const demandes = poserPont();
    await fiche.executer(contexte({ "Prompt": "a poster" }, "a sunny attic") as any);
    await fiche.executer(contexte({ "Prompt": "a poster" }, "   ") as any);
    expect(demandes.map((d) => d.prompt)).toEqual(["a sunny attic", "a poster"]);
  });

  it("UNE GRAINE À MOINS UN EST TIRÉE AU SORT, et c'est la graine tirée qui part", async () => {
    const demandes = poserPont();
    await fiche.executer(contexte({ "Graine": -1 }) as any);
    expect(demandes[0].graine).toBeGreaterThan(0);
  });

  it("refuse un prompt vide plutôt que de dessiner au hasard", async () => {
    const demandes = poserPont();
    const r = await fiche.executer(contexte({ "Prompt": "  " }) as any);
    expect(r.erreur).toBe(true);
    expect(demandes).toHaveLength(0);
  });

  it("un échec du moteur remonte avec la fin de son journal", async () => {
    poserPont();
    const r = await fiche.executer(contexte() as any);
    expect(r.erreur).toBe(true);
    expect(r.message).toContain("arrêt du cas");
  });

  it("SANS RÉFÉRENCE, RIEN DE PLUS NE PART ; avec elle, ses octets partent sans être décodés", async () => {
    // LA FAUTE QUE CE CAS ATTRAPE : une image reçue puis ignorée, qui rendrait un tirage sans référence.
    const demandes = poserPont();
    await fiche.executer(contexte() as any);
    await fiche.executer(contexte({}, null, new File([], "vide.png", { type: "image/png" })) as any);
    expect(demandes.map((d) => ["reference" in d])).toEqual([[false], [false]]);
    await fiche.executer(contexte({}, null, imageDEssai("r.jpg", "image/jpeg", new Uint8Array([255, 216, 255]))) as any);
    expect(Array.from(demandes[2].reference as Uint8Array)).toEqual([255, 216, 255]);
  });

  it("UN SVG EST REFUSÉ AVANT LE MOTEUR, qui ne sait pas le lire, et le message dit ce qu'il lit", async () => {
    const demandes = poserPont();
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>");
    const r1 = await fiche.executer(contexte({}, null, imageDEssai("dessin.svg", "image/svg+xml", svg)) as any);
    const r2 = await fiche.executer(contexte({}, null, imageDEssai("dessin.svg", "", svg)) as any);
    expect([r1.erreur, r2.erreur, demandes.length]).toEqual([true, true, 0]);
    expect(r1.message).toMatch(/PNG.*JPEG.*WebP/);
  });

  it("LE MESSAGE DIT LA TAILLE ET LA GRAINE, et signale la référence seulement quand elle a servi", async () => {
    poserPontReussi();
    const avec = await fiche.executer(contexte({ "Graine": 5 }, null, imageDEssai()) as any);
    const sans = await fiche.executer(contexte({ "Graine": 5 }) as any);
    expect(avec.message).toMatch(/^Graine 5 · 1024 × 1024 · image de référence$/);
    expect(sans.message).toBe("Graine 5 · 1024 × 1024");
  });

  it("rend un File PNG nommé de la graine", async () => {
    poserPontReussi();
    const r = await fiche.executer(contexte({ "Graine": 5 }) as any);
    const image = r.valeurs[0] as File;
    expect(image).toBeInstanceOf(File);
    expect([image.name, image.type]).toEqual(["klein-5.png", "image/png"]);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });
});

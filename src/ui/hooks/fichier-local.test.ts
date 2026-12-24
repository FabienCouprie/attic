// @vitest-environment jsdom
// ui/hooks/fichier-local.test.ts — La réponse impulsionnelle, le patch Pure Data et le modèle se posent
// tous trois par le même geste : sur le nœud du canevas, cache purgé, nœud remis à zéro.
//
// LE DÉFAUT QUE CE FICHIER TIENT FERMÉ, mesuré le 2026-12-12 dans l'application. Les vues du patch et
// du modèle écrivaient leur fichier sur `data`, qui est après un run une copie fusionnée avec le
// résultat : un patch choisi après un run ne changeait rien au son. Le modèle n'était, en outre, ni
// purgé du cache ni remis à zéro. Seule la réponse impulsionnelle passait par un geste.
import { describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { useChargementMedias } from "./useChargementMedias";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; data: Record<string, unknown> & { parametres: Record<string, unknown> } };

async function monter() {
  const journal: string[] = [];
  let courant: Noeud[] = [
    { id: "pd", data: { ficheId: "pure-data", parametres: { "Durée": 2, Patch: "synth.pd@1" }, pureDataNom: "synth.pd" } },
    { id: "autre", data: { ficheId: "oscillateur", parametres: { Gain: 0.5 } } },
  ];
  const envoyer = vi.fn((m: { genre: string; ids?: unknown }) => { journal.push(`${m.genre}:${JSON.stringify(m.ids)}`); return undefined; });
  const setNodes = vi.fn((maj: unknown) => {
    journal.push("setNodes");
    courant = typeof maj === "function" ? (maj as (n: Noeud[]) => Noeud[])(courant) : (maj as Noeud[]);
  });
  const reinitialiserNoeud = vi.fn((id: string) => { journal.push(`reinitialiser:${id}`); });
  let gestes: ReturnType<typeof useChargementMedias> | null = null;
  const Temoin = () => {
    gestes = useChargementMedias({ envoyer: envoyer as never, setNodes, reinitialiserNoeud });
    return null;
  };
  const racine: Root = createRoot(document.createElement("div"));
  await act(async () => { racine.render(createElement(Temoin)); });
  return { gestes: gestes!, journal, noeud: (id: string) => courant.find((n) => n.id === id)!, avant: courant,
    demonter: () => act(async () => { racine.unmount(); }) };
}

describe("un fichier gardé sans « Chemin »", () => {
  it("LE PATCH PURE DATA s'écrit sur le nœud avec le réglage qui le nomme, cache purgé et nœud remis à zéro", async () => {
    const c = await monter();
    const f = new File(["#N canvas;"], "synth-880.pd", { lastModified: 42 });
    c.gestes.chargerPatchPd("pd", f);
    expect(c.journal).toEqual(['oublier:["pd"]', "setNodes", "reinitialiser:pd"]);
    expect(c.noeud("pd").data).toMatchObject({ pureDataFichier: f, pureDataNom: "synth-880.pd" });
    // LES AUTRES RÉGLAGES RESTENT, et « Patch » change : c'est lui qui change l'empreinte du cache.
    expect(c.noeud("pd").data.parametres).toEqual({ "Durée": 2, Patch: "synth-880.pd@42" });
    expect(c.noeud("autre")).toBe(c.avant[1]);
    await c.demonter();
  });

  it("LE MODÈLE s'écrit sur le nœud, cache purgé et nœud remis à zéro, sans toucher aux réglages", async () => {
    const c = await monter();
    const reglages = c.noeud("autre").data.parametres;
    const f = new File(["onnx"], "genre.onnx");
    c.gestes.chargerModele("autre", f);
    expect(c.journal).toEqual(['oublier:["autre"]', "setNodes", "reinitialiser:autre"]);
    expect(c.noeud("autre").data.modeleFichier).toBe(f);
    expect(c.noeud("autre").data.parametres).toBe(reglages);
    await c.demonter();
  });

  it("UN FICHIER QU'UNE VUE A CHOISI ELLE-MÊME, un SFZ ou une piste, s'écrit de même, cache purgé et nœud remis à zéro", async () => {
    const c = await monter();
    const reglages = c.noeud("autre").data.parametres;
    c.gestes.poserFichierLocal("autre", { sfzChemin: "C:/sons/kit.sfz", sfzNom: "kit.sfz" });
    expect(c.journal).toEqual(['oublier:["autre"]', "setNodes", "reinitialiser:autre"]);
    expect(c.noeud("autre").data).toMatchObject({ sfzChemin: "C:/sons/kit.sfz", sfzNom: "kit.sfz" });
    expect(c.noeud("autre").data.parametres).toBe(reglages);
    await c.demonter();
  });

  it("LA RÉPONSE IMPULSIONNELLE garde son geste d'avant : fichier et nom, réglages intacts", async () => {
    const c = await monter();
    const reglages = c.noeud("autre").data.parametres;
    const f = new File(["RIFF"], "salle.wav");
    c.gestes.chargerIR("autre", f);
    expect(c.journal).toEqual(['oublier:["autre"]', "setNodes", "reinitialiser:autre"]);
    expect(c.noeud("autre").data).toMatchObject({ irFichier: f, irNom: "salle.wav" });
    expect(c.noeud("autre").data.parametres).toBe(reglages);
    await c.demonter();
  });
});

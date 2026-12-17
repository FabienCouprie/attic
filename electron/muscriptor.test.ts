// electron/muscriptor.test.ts — Ce que le pont dit à audio.cpp pour transcrire en MIDI.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { argumentsMuscriptor, choixModele, MODELES } = require("./muscriptor.cjs");

const BASE = {
  modele: "C:/models/muscriptor-small-f32.gguf",
  backend: "vulkan",
  device: "1",
  entree: "entree.wav",
  midi: "sortie.mid",
  evenements: "sortie.json",
  instruments: "voice,drums",
  maxJetons: 1000,
  guidage: null,
};
const valeur = (a: string[], cle: string) => a[a.indexOf(cle) + 1];

describe("le pont de MuScriptor", () => {
  it("propose le petit par défaut, et le moyen sous le même nom que le manifeste", () => {
    expect(MODELES.petit.fichier).toBe("muscriptor-small-f32.gguf");
    expect(MODELES.moyen.fichier).toBe("muscriptor-medium-f32.gguf");
    expect(choixModele("petit")).toEqual({ fichier: "muscriptor-small-f32.gguf", guidage: null });
    expect(choixModele("moyen")).toEqual({ fichier: "muscriptor-medium-f32.gguf", guidage: 2 });
    // UNE VALEUR INCONNUE NE DOIT PAS EMPRUNTER LE MODÈLE MOYEN NI LAISSER PARTIR UNE CHAÎNE VIDE.
    expect(choixModele("inconnu")).toEqual(MODELES.petit);
  });

  it("LE MOYEN REÇOIT LE GUIDAGE 2, et le petit reste au défaut du moteur", () => {
    // Mesuré le 2026-12-17 : sans ce guidage, le medium ne rend aucune note sur les essais.
    expect(argumentsMuscriptor(BASE)).not.toContain("--guidance-scale");
    const a = argumentsMuscriptor({ ...BASE, guidage: 2 });
    expect(valeur(a, "--guidance-scale")).toBe("2");
  });

  it("passe le modèle, le dos, le son, les sorties et les options demandées", () => {
    const a = argumentsMuscriptor(BASE);
    expect(valeur(a, "--task")).toBe("midi");
    expect(valeur(a, "--family")).toBe("muscriptor");
    expect(valeur(a, "--model")).toBe(BASE.modele);
    expect(valeur(a, "--backend")).toBe("vulkan");
    expect(valeur(a, "--device")).toBe("1");
    expect(valeur(a, "--audio")).toBe("entree.wav");
    expect(valeur(a, "--out")).toBe("sortie.mid");
    expect(valeur(a, "--text-out")).toBe("sortie.json");
    expect(a).toContain("--metrics");
    expect(valeur(a, "--request-option")).toBe("instruments=voice,drums");
    expect(valeur(a, "--max-tokens")).toBe("1000");
  });

  it("sans appareil désigné, ne passe ni --device ni option facultative vide", () => {
    const a = argumentsMuscriptor({ ...BASE, device: undefined, instruments: "", maxJetons: 0 });
    expect(a).not.toContain("--device");
    expect(a).not.toContain("--request-option");
    expect(a).not.toContain("--max-tokens");
  });
});

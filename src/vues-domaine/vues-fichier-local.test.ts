// @vitest-environment jsdom
// vues-domaine/vues-fichier-local.test.ts — Un fichier choisi sur un nœud passe par son geste, et le
// champ se vide pour que le même choix compte encore.
//
// LE DÉFAUT QUE CES CAS TIENNENT FERMÉ, mesuré le 2026-12-12 dans l'application. Les vues du patch Pure
// Data et du modèle .onnx écrivaient le fichier sur `data`, qui est, après un run, une copie fusionnée
// avec le résultat : un patch à 880 Hz choisi après un run à 440 Hz rendait encore 440 Hz, à l'octet
// près. Et un champ de fichier qui garde sa sélection ne signale rien quand on rechoisit le même
// fichier : reposer celui qu'un projet rouvert avait perdu était sans effet.
//
// LES DONNÉES SONT GELÉES : une vue qui écrirait encore sur `data` lèverait, et le geste ne partirait
// pas. Le champ porte une valeur témoin, qu'on relit après le choix.
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, type FunctionComponent } from "react";
import { createRoot, type Root } from "react-dom/client";

import { FournisseurDeGestes, gestesDelegues, type GestesNoeud } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { VueUploadIR, VueUploadMidi, VueUploadOnnx, VueUploadPd } from "./vues-midi";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let demonter: (() => void) | null = null;
afterEach(() => { demonter?.(); demonter = null; });

/** Monte la vue, choisit `fichier` dans son champ, et rend les gestes reçus et la valeur du champ après. */
function choisir(vue: FunctionComponent<VueProps>, ficheId: string, fichier: File) {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const recus: { geste: string; id: unknown; fichier: unknown }[] = [];
  const note = (geste: keyof GestesNoeud) => (id: unknown, f: unknown) => { recus.push({ geste, id, fichier: f }); };
  const gestes = gestesDelegues(() => ({
    onChargerPatchPd: note("onChargerPatchPd"), onChargerModele: note("onChargerModele"),
    onChargerIR: note("onChargerIR"), onChargerMidi: note("onChargerMidi"),
    onChangerParametre: note("onChangerParametre"),
  }) as Partial<GestesNoeud>);
  const data = Object.freeze({ ficheId, parametres: Object.freeze({}) }) as unknown as VueProps["data"];
  let racine: Root;
  act(() => {
    racine = createRoot(hote);
    racine.render(createElement(FournisseurDeGestes, { value: gestes }, createElement(vue, { id: "n1", data })));
  });
  demonter = () => act(() => { racine.unmount(); hote.remove(); });

  const champ = hote.querySelector('input[type="file"]') as HTMLInputElement;
  let valeur = `C:\\fakepath\\${fichier.name}`;
  Object.defineProperty(champ, "files", { configurable: true, get: () => [fichier] });
  Object.defineProperty(champ, "value", { configurable: true, get: () => valeur, set: (v: string) => { valeur = v; } });
  const erreurs: unknown[] = [];
  const surErreur = (e: ErrorEvent) => { erreurs.push(e.error); e.preventDefault(); };
  window.addEventListener("error", surErreur);
  try {
    act(() => { champ.dispatchEvent(new Event("change", { bubbles: true })); });
  } finally {
    window.removeEventListener("error", surErreur);
  }
  return { recus, valeurApres: valeur, erreurs, data };
}

describe("un fichier choisi sur la vue d'un nœud", () => {
  const cas = [
    { nom: "le patch Pure Data", vue: VueUploadPd, ficheId: "pure-data", geste: "onChargerPatchPd", fichier: "synth-880.pd" },
    { nom: "le modèle .onnx", vue: VueUploadOnnx, ficheId: "classificateur-genre", geste: "onChargerModele", fichier: "genre.onnx" },
    { nom: "la réponse impulsionnelle", vue: VueUploadIR, ficheId: "reverbe-convolution", geste: "onChargerIR", fichier: "salle.wav" },
  ] as const;

  for (const c of cas) {
    it(`${c.nom.toUpperCase()} PASSE PAR SON GESTE, et rien ne s'écrit sur les données que la vue reçoit`, () => {
      const f = new File(["x"], c.fichier);
      const { recus, erreurs, data } = choisir(c.vue, c.ficheId, f);
      expect(erreurs, "la vue a écrit sur ses données").toEqual([]);
      expect(recus).toEqual([{ geste: c.geste, id: "n1", fichier: f }]);
      expect(Object.keys(data).sort()).toEqual(["ficheId", "parametres"]);
    });

    it(`ET LE CHAMP DU ${c.nom.toUpperCase()} SE VIDE, pour que le même fichier rechoisi compte encore`, () => {
      expect(choisir(c.vue, c.ficheId, new File(["x"], c.fichier)).valeurApres).toBe("");
    });
  }

  it("LE CHAMP DU FICHIER MIDI SE VIDE AUSSI : la règle vaut pour toutes les vues", () => {
    const f = new File(["x"], "air.mid");
    const { recus, valeurApres } = choisir(VueUploadMidi, "lecteur-midi", f);
    expect(recus).toEqual([{ geste: "onChargerMidi", id: "n1", fichier: f }]);
    expect(valeurApres).toBe("");
  });
});

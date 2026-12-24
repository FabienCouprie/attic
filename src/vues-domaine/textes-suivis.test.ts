// @vitest-environment jsdom
// vues-domaine/textes-suivis.test.ts — Un texte montré par une vue suit le graphe, dès qu'on n'y tape plus.
//
// LE DÉFAUT QUE CES CAS TIENNENT FERMÉ (revue du 2026-12-24). « Entrée texte », « Modifier le texte » et le nom d'export
// gardaient leur propre texte. Changé ailleurs, par l'inspecteur, Ctrl+Z ou l'ouverture d'un projet dont un nœud porte le
// même identifiant, il restait l'ancien à l'écran ; et la frappe suivante l'écrivait par-dessus le nouveau. Les notes et les
// cadres suivaient déjà, par `useTexteEnCours`.
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, type FunctionComponent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import { FournisseurDeGestes, gestesDelegues, type GestesNoeud } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { VueExport } from "./vues-collections";
import { VueModifierTexte, VueSourceTexte } from "./vues-texte";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let demonter: (() => void) | null = null;
afterEach(() => { demonter?.(); demonter = null; });

type Champ = HTMLInputElement | HTMLTextAreaElement;

function monter(vue: FunctionComponent<VueProps>, selecteur: string) {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const ecrits: string[] = [];
  const gestes = gestesDelegues(() => ({
    onChangerParametre: (_id: string, _nom: string, v: string | number) => { ecrits.push(String(v)); },
    onChangerNomFichier: (_id: string, v: string) => { ecrits.push(v); },
  }) as Partial<GestesNoeud>);
  const racine: Root = createRoot(hote);
  demonter = () => act(() => { racine.unmount(); hote.remove(); });
  const champ = () => hote.querySelector(selecteur) as Champ;
  return {
    ecrits,
    montrer: (data: Record<string, unknown>) => act(() => {
      racine.render(createElement(ReactFlowProvider, null, createElement(FournisseurDeGestes, { value: gestes },
        createElement(vue, { id: "noeud-2", data: Object.freeze(data) as unknown as VueProps["data"] }))));
    }),
    texte: () => champ().value,
    /** Une frappe telle que React la lit : le champ prend le focus, sa valeur est posée, l'événement part. */
    taper: (v: string) => act(() => {
      const c = champ();
      c.focus();
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), "value")!.set!.call(c, v);
      c.dispatchEvent(new Event("input", { bubbles: true }));
    }),
    quitter: () => act(() => { champ().blur(); }),
  };
}

const TEXTES = [
  { nom: "« Entrée texte »", vue: VueSourceTexte, selecteur: "textarea", data: (v: string) => ({ ficheId: "source-texte", parametres: { Texte: v } }) },
  { nom: "« Modifier le texte »", vue: VueModifierTexte, selecteur: "textarea", data: (v: string) => ({ ficheId: "modifier-texte", parametres: { Texte: v } }) },
  { nom: "le nom d'export", vue: VueExport, selecteur: "input.attic-node-export-nom", data: (v: string) => ({ ficheId: "sortie-audio", parametres: {}, nomFichier: v }) },
];

describe("le texte montré par une vue", () => {
  it.each(TEXTES)("SUIT LE GRAPHE UNE FOIS LE CHAMP QUITTÉ : $nom", ({ vue, selecteur, data }) => {
    const v = monter(vue, selecteur);
    v.montrer(data("le premier"));
    v.taper("le premier, corrigé");
    expect(v.ecrits).toEqual(["le premier, corrigé"]);
    v.montrer(data("le premier, corrigé"));
    v.quitter();
    v.montrer(data("celui d'un autre projet"));
    expect(v.texte()).toBe("celui d'un autre projet");
    v.taper("celui d'un autre projet, repris");
    expect(v.ecrits.at(-1)).toBe("celui d'un autre projet, repris");
  });

  it.each(TEXTES)("ET RIEN NE L'ÉCRASE PENDANT QU'ON TAPE, un écho en retard compris : $nom", ({ vue, selecteur, data }) => {
    const v = monter(vue, selecteur);
    v.montrer(data("a"));
    v.taper("ab");
    v.taper("abc");
    v.montrer(data("ab"));
    expect(v.texte()).toBe("abc");
  });

  it("« MODIFIER LE TEXTE » MONTRE CE QUI ARRIVE tant que rien n'est écrit, et y revient quand on efface tout", () => {
    const v = monter(VueModifierTexte, "textarea");
    const recu = (texte: string, ecrit = "") => ({ ficheId: "modifier-texte", parametres: { Texte: ecrit }, _designe: { texteRecu: texte } });
    v.montrer(recu("reçu"));
    expect(v.texte()).toBe("reçu");
    v.montrer(recu("reçu au run suivant"));
    expect(v.texte()).toBe("reçu au run suivant");
    v.taper("à moi");
    v.montrer(recu("reçu au run suivant", "à moi"));
    v.taper("");
    v.montrer(recu("reçu au run suivant"));
    v.quitter();
    expect(v.texte()).toBe("reçu au run suivant");
  });
});

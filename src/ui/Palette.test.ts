// @vitest-environment jsdom
// ui/Palette.test.ts — Un composant se pose depuis la palette sans glisser : au double-clic, et au
// clavier dans un arbre à un seul arrêt de Tab.
//
// CE QUE CE FICHIER TIENT, décisions D1 à D5 de Fabien du 2026-12-12. Jusque-là, un élément de la
// palette n'avait que le glisser : ni focus, ni rôle, ni rien au clic ; et les titres qui la
// déplient n'étaient pas atteignables au clavier. VU ROUGE sur la palette d'avant (master 204a6460) :
// tous les cas tombent, sauf le glisser, qui est le témoin. La pose elle-même, et sa place, sont
// éprouvées dans `hooks/usePoseDeNoeud.test.ts` et `pose-palette.test.ts` ; l'ensemble dans
// l'application par `tests-e2e/palette-sans-glisser.spec.ts`.
import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

import type { FicheUI } from "./registre-actif";
import { Palette } from "./Palette";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const fiche = (id: string, nom: string, univers: string, famille: string) => ({
  id, nom, univers, famille, resume: `Le résumé de ${nom}.`, entrees: [], sorties: [], parametres: [],
}) as unknown as FicheUI;

const FICHES = [
  fiche("osc", "Oscillateur", "Entrées", "Génération"),
  fiche("bruit", "Bruit", "Entrées", "Génération"),
  fiche("ecoute", "Écoute", "Sorties", "Sorties audio"),
];

async function monter(retour: boolean | void = true) {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const racine = createRoot(hote);
  const poses: string[] = [];
  const onPoser = (id: string) => { poses.push(id); return retour; };
  await act(async () => { racine.render(createElement(Palette, { plugins: FICHES, onPoser })); });
  const arbre = hote.querySelector<HTMLElement>("[role=tree]");
  const ligne = (cle: string) => hote.querySelector<HTMLElement>(`[data-ligne="${cle}"]`);
  const touche = async (key: string, cible: Element | null = document.activeElement) => {
    await act(async () => { cible!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
  };
  const annonce = () => hote.querySelector("[role=status]")?.textContent ?? "";
  return {
    hote, arbre, ligne, touche, annonce, poses,
    demonter: async () => { await act(async () => racine.unmount()); hote.remove(); },
  };
}

/**
 * Déplie un univers à la souris. LE TITRE EST CHERCHÉ PAR SON TEXTE, et non par l'attribut neuf : le
 * témoin du glisser doit pouvoir passer sur la palette d'avant.
 */
async function deplier(p: Awaited<ReturnType<typeof monter>>, univers: string) {
  const titre = [...p.hote.querySelectorAll<HTMLElement>(".palette-univers-titre")].find((e) => e.textContent?.includes(univers));
  await act(async () => { titre!.click(); });
}

/** Un composant par son nom affiché, pour la même raison. */
const composant = (p: Awaited<ReturnType<typeof monter>>, nom: string) =>
  [...p.hote.querySelectorAll<HTMLElement>(".palette-composant")].find((e) => e.textContent === nom) ?? null;

describe("la palette sans glisser", () => {
  it("UN CLIC SIMPLE NE POSE RIEN ; UN DOUBLE-CLIC POSE, et la zone d'annonce le dit", async () => {
    const p = await monter();
    await deplier(p, "Entrées");
    const osc = p.ligne("c:osc")!;
    await act(async () => { osc.click(); });
    expect(p.poses, "un clic simple parcourt, il ne pose pas").toEqual([]);
    await act(async () => { osc.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(p.poses).toEqual(["osc"]);
    expect(p.annonce()).toBe("Oscillateur posé sur le canevas");
    await act(async () => { osc.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(p.annonce().trim(), "la même pose redite change le texte, pour être relue").toBe("Oscillateur posé sur le canevas");
    expect(p.annonce()).not.toBe("Oscillateur posé sur le canevas");
    await p.demonter();
  });

  it("UNE POSE REFUSÉE NE S'ANNONCE PAS", async () => {
    const p = await monter(false);
    await deplier(p, "Entrées");
    await act(async () => { p.ligne("c:osc")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(p.poses).toEqual(["osc"]);
    expect(p.annonce()).toBe("");
    await p.demonter();
  });

  it("L'ARBRE A UN SEUL ARRÊT DE TAB, et ses lignes disent leur niveau et leur état", async () => {
    const p = await monter();
    expect(p.arbre?.getAttribute("aria-label")).toBe("Catalogue");
    expect(p.hote.querySelectorAll('[role=tree] [tabindex="0"]')).toHaveLength(1);
    const entrees = p.ligne("u:Entrées")!;
    expect([entrees.getAttribute("role"), entrees.getAttribute("aria-level"), entrees.getAttribute("aria-expanded")])
      .toEqual(["treeitem", "1", "false"]);
    expect(entrees.tabIndex).toBe(0);
    await deplier(p, "Entrées");
    expect(p.hote.querySelectorAll('[role=tree] [tabindex="0"]'), "toujours un seul, une fois déplié").toHaveLength(1);
    // Rangés par le nom affiché : « Bruit » avant « Oscillateur ».
    const osc = p.ligne("c:osc")!;
    expect([osc.getAttribute("aria-level"), osc.getAttribute("aria-posinset"), osc.getAttribute("aria-setsize")]).toEqual(["3", "2", "2"]);
    expect(osc.getAttribute("aria-label"), "le nom seul").toBe("Oscillateur");
    expect(osc.getAttribute("aria-description"), "le résumé en description").toBe("Le résumé de Oscillateur.");
    await p.demonter();
  });

  it("AU CLAVIER : → DÉPLIE ET DESCEND, ENTRÉE POSE, ET LE FOCUS RESTE SUR L'ÉLÉMENT", async () => {
    const p = await monter();
    p.ligne("u:Entrées")!.focus();
    await p.touche("ArrowRight");
    expect(p.ligne("u:Entrées")!.getAttribute("aria-expanded")).toBe("true");
    await p.touche("ArrowRight");
    expect(document.activeElement).toBe(p.ligne("f:Entrées/Génération"));
    await p.touche("ArrowRight");
    expect(document.activeElement, "la famille est déjà dépliée : → descend au premier composant").toBe(p.ligne("c:bruit"));
    await p.touche("ArrowDown");
    expect(document.activeElement).toBe(p.ligne("c:osc"));
    expect(p.ligne("c:osc")!.tabIndex, "l'arrêt de Tab suit le focus").toBe(0);
    await p.touche("Enter");
    expect(p.poses).toEqual(["osc"]);
    expect(document.activeElement, "le focus reste sur l'élément posé").toBe(p.ligne("c:osc"));
    await p.touche(" ");
    expect(p.poses, "Espace ne pose pas : elle lance le graphe").toEqual(["osc"]);
    await p.touche("ArrowLeft");
    expect(document.activeElement).toBe(p.ligne("f:Entrées/Génération"));
    await p.touche("ArrowLeft");
    expect(p.ligne("c:osc"), "← replie la famille").toBeNull();
    await p.demonter();
  });

  it("↓ DU CHAMP DE RECHERCHE VA AU PREMIER RÉSULTAT ; ENTRÉE DANS LE CHAMP NE POSE RIEN ; ↑ Y REVIENT", async () => {
    const p = await monter();
    const champ = p.hote.querySelector<HTMLInputElement>(".palette-recherche")!;
    champ.focus();
    await p.touche("Enter", champ);
    expect(p.poses).toEqual([]);
    await p.touche("ArrowDown", champ);
    expect(document.activeElement, "replié, la première ligne").toBe(p.ligne("u:Entrées"));
    await p.touche("ArrowUp");
    expect(document.activeElement).toBe(champ);
    await deplier(p, "Sorties");
    champ.focus();
    await p.touche("ArrowDown", champ);
    expect(document.activeElement, "le premier composant visible").toBe(p.ligne("c:ecoute"));
    await p.demonter();
  });

  it("× ET 🗑 SORTENT DE L'ORDRE DE TAB, ET LE × SUPPRIME TOUJOURS AU CLIC, sans rien poser", async () => {
    const hote = document.createElement("div");
    document.body.appendChild(hote);
    const racine = createRoot(hote);
    const supprimes: string[] = [];
    const poses: string[] = [];
    const meta = fiche("meta-1", "Mon outil", "Méta-composants", "Méta-composants");
    await act(async () => {
      racine.render(createElement(Palette, {
        plugins: [...FICHES, meta], onSupprimerMeta: (id: string) => supprimes.push(id), onPoser: (id: string) => { poses.push(id); },
      }));
    });
    const titre = [...hote.querySelectorAll<HTMLElement>(".palette-univers-titre")].find((e) => e.textContent?.includes("Méta"))!;
    await act(async () => { titre.click(); });
    const boutons = [...hote.querySelectorAll<HTMLButtonElement>(".palette-composant-suppr")];
    expect(boutons.map((b) => b.textContent)).toEqual(["🗑", "×"]);
    expect(boutons.map((b) => b.tabIndex), "hors de l'ordre de Tab").toEqual([-1, -1]);
    await act(async () => { boutons[1].click(); });
    expect([supprimes, poses]).toEqual([["meta-1"], []]);
    await act(async () => racine.unmount());
    hote.remove();
  });

  it("LE GLISSER POSE TOUJOURS SA FICHE, comme avant", async () => {
    const p = await monter();
    await deplier(p, "Entrées");
    const donnees = new Map<string, string>();
    const evt = new Event("dragstart", { bubbles: true }) as DragEvent;
    Object.defineProperty(evt, "dataTransfer", { value: { setData: (t: string, v: string) => donnees.set(t, v), effectAllowed: "" } });
    await act(async () => { composant(p, "Oscillateur")!.dispatchEvent(evt); });
    expect(donnees.get("application/attic-fiche-id")).toBe("osc");
    expect(p.poses, "glisser n'appelle pas la pose sans glisser").toEqual([]);
    await p.demonter();
  });
});

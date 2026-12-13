// @vitest-environment jsdom
// ui/fermeture-apres-chute.test.ts — Fermer la fenêtre après une chute n'écrit rien (D4-B).
//
// CE QUE CE FICHIER TIENT, ET LA MESURE QUI L'A OUVERT. Le 2026-12-13, dans Electron (profil jetable,
// faute plantée dans le rendu d'`Atelier`), sur master 9aa914d4 : un projet de 7 nœuds ouvert, la
// séance reprise, l'atelier tombé dans la frontière globale, puis la fenêtre fermée au lieu d'un
// clic. Le fichier du projet a été réécrit avec 0 nœud, 5 051 octets devenus 100, et l'en-cours avec
// lui : la relance ouvrait un canevas vide.
//
// LA CAUSE. L'écoute de la demande de sauvegarde, posée par `hooks/useSauvegardeAutomatique.ts`, ne
// se retirait jamais. L'atelier démonté, elle appelait encore la sauvegarde du dernier rendu qui
// l'avait atteinte : celui d'avant la reprise, au graphe vide, puisque `useEnCours` pose le graphe
// dans un effet. Rien n'y étant noté comme déjà écrit, la décision était « à écrire ».
//
// LA RÈGLE (D4-B, choisie par Fabien le 2026-12-13). L'écoute part avec l'atelier ; tant qu'elle
// montre son écran, la frontière globale répond elle-même à la fermeture, tout de suite et sans rien
// écrire le projet : le graphe d'un atelier tombé n'est plus celui qu'on voyait. Les prises en cours,
// qui vivent hors de l'atelier, s'arrêtent et s'écrivent d'abord, comme à toute fermeture (D21-C). Le
// préchargement qui rend de quoi se désabonner est tenu par `electron/preload-fermeture.test.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { captureDuNoeud, commencerCaptureMidi } from "./captures-en-cours";
import { ErreurBoundary } from "./ErreurBoundary";
import { useSauvegardeAutomatique } from "./hooks/useSauvegardeAutomatique";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** Un pont de témoin : les écoutes de la demande de fermeture, et les réponses « prête ». */
let ecoutes: Set<() => unknown>;
let pretes = 0;
/** Ce qui s'est passé, dans l'ordre. */
let ordre: string[] = [];
/** Combien de nœuds chaque sauvegarde a écrits. */
let ecrits: number[] = [];

/** Ce que fait le processus principal : il demande la sauvegarde, et attend la réponse. */
async function fermer() {
  await act(async () => { await Promise.all([...ecoutes].map((f) => f())); });
}

/** Lève sur un graphe non vide, comme la faute plantée dans l'application. */
function leverSurUnGraphe(graphe: string[], tomber: boolean) {
  if (tomber && graphe.length > 0) throw new Error("le graphe fait lever l'atelier");
}

/** L'atelier réduit à ce qui compte ici : la sauvegarde automatique, et un graphe qui peut le faire tomber. */
function Atelier({ graphe, tomber }: { graphe: string[]; tomber: boolean }): null {
  leverSurUnGraphe(graphe, tomber);
  useSauvegardeAutomatique({
    currentFilePath: "C:/projets/projet.json",
    sauvegardeAutoActive: true,
    sauvegarderAuto: async () => { ecrits.push(graphe.length); return "a-ecrire"; },
  });
  return null;
}

let racine: Root | null = null;
const rendre = (graphe: string[], tomber = false) => act(() => {
  racine!.render(createElement(ErreurBoundary, { recharger: vi.fn(), chuteAvant: false,
    children: createElement(Atelier, { graphe, tomber }) }));
});

beforeEach(() => {
  ecoutes = new Set();
  pretes = 0;
  ordre = [];
  ecrits = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
  (window as unknown as { api: unknown }).api = {
    fermetureDemandeSauvegarde: (f: () => unknown) => { ecoutes.add(f); return () => { ecoutes.delete(f); }; },
    fermeturePrete: () => { pretes++; ordre.push("prête"); },
  };
  racine = createRoot(document.createElement("div"));
});

afterEach(() => {
  void captureDuNoeud("enregistreur-midi")?.abandonner();
  act(() => racine?.unmount());
  racine = null;
  delete (window as unknown as { api?: unknown }).api;
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("fermer la fenêtre (D4-B)", () => {
  it("L'ATELIER EN VIE ÉCRIT SON GRAPHE, UNE FOIS, et répond une fois", async () => {
    rendre(["a", "b", "c"]);
    await fermer();
    expect(ecrits).toEqual([3]);
    expect(pretes).toBe(1);
  });

  it("APRÈS UNE CHUTE À LA REPRISE, RIEN NE S'ÉCRIT, et la frontière répond tout de suite", async () => {
    // Le premier rendu, graphe vide : la reprise de séance le pose ensuite, dans un effet.
    rendre([]);
    // Le rendu qui porte le graphe repris lève : l'atelier tombe dans la frontière globale.
    rendre(["a", "b", "c", "d", "e", "f", "g"], true);
    await fermer();
    expect(ecrits, "la fermeture a réécrit le projet avec le graphe d'un rendu d'avant la chute").toEqual([]);
    expect(pretes, "personne ne répond : le principal attend ses 3 s avant de fermer").toBe(1);
  });

  it("APRÈS UNE CHUTE, UNE PRISE EN COURS S'ARRÊTE ET S'ÉCRIT AVANT LA RÉPONSE (D21-C)", async () => {
    const entree: { onmidimessage: ((e: { data: Uint8Array }) => void) | null } = { onmidimessage: null };
    commencerCaptureMidi({
      id: "enregistreur-midi", entree,
      ecrivain: { ajouter: () => {}, remplacer: () => {}, terminer: async () => "C:/prises/prise.mid", abandonner: async () => {} },
      versFichier: async () => new File([], "prise.mid"),
      livrer: (_f, ecrite) => { ordre.push(`prise rendue : ${ecrite}`); },
    });
    // Une note tenue : la prise a quelque chose à écrire.
    entree.onmidimessage!({ data: new Uint8Array([0x90, 60, 100]) });
    rendre([]);
    rendre(["a"], true);
    await fermer();
    expect(ordre).toEqual(["prise rendue : C:/prises/prise.mid", "prête"]);
    expect(captureDuNoeud("enregistreur-midi"), "la prise court encore").toBeUndefined();
    expect(ecrits).toEqual([]);
  });

  it("L'ÉCRAN DE CHUTE RETIRE SA RÉPONSE EN PARTANT", () => {
    rendre([]);
    rendre(["a"], true);
    expect(ecoutes.size, "l'écran de chute ne répond pas à la fermeture").toBe(1);
    act(() => racine!.unmount());
    racine = null;
    expect(ecoutes.size).toBe(0);
  });
});

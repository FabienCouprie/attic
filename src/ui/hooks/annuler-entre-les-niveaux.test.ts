// @vitest-environment jsdom
// ui/hooks/annuler-entre-les-niveaux.test.ts — Ctrl+Z et Ctrl+Y rendent une action là où elle a été faite,
// et jamais le graphe d'un niveau de méta-composant à la place d'un autre.
//
// ═══ LE DÉFAUT, TROUVÉ PAR LA REVUE DU 2026-12-24 ═══
//
// Un instantané ordinaire ne disait pas de quel niveau il venait. Poser un nœud dans l'atelier, ouvrir un
// outil par double-clic, puis Ctrl+Z : le graphe de l'atelier paraissait À L'INTÉRIEUR de l'outil, et la
// sauvegarde automatique, ou le retour à l'atelier, l'écrivait comme définition de l'outil. Son contenu
// était perdu, au catalogue compris, et l'outil se contenait lui-même. En sens inverse, Ctrl+Z après la
// sortie d'un outil posait l'intérieur de celui-ci à la place de l'atelier.
//
// LES CROCHETS SONT RENDUS ENSEMBLE, avec un vrai état React, comme dans `App.tsx` : l'historique, la
// navigation dans les métas, et la pose des notes et des cadres. C'est leur rencontre qui était fautive.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre, enregistrerMeta, supprimerMeta, tousLesMetas, trouverMeta } from "../../core";
import { mettreDeCote, reprendreLeGraphe } from "../graphe-mis-de-cote";
import { creerMoteurDuCache } from "../moteur";
import { configurerRegistreUI } from "../registre-actif";
import { effacerResultats, poserResultat, resultatDe } from "../resultats";
import { reinitialiserStatuts } from "../statuts";
import { useHistorique } from "./useHistorique";
import { useMetaComposants } from "./useMetaComposants";
import { useNotesEtCadres } from "./useNotesEtCadres";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; selected?: boolean; position: { x: number; y: number }; data: Record<string, unknown> };
type Niveau = { metaId: string; nom: string; nomEn?: string };

const OUTIL = "meta-outil";
const noeud = (id: string, ficheId = "gain"): Noeud =>
  ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } });

/** Un outil du catalogue, qui enferme ces nœuds et n'expose aucun port. */
const inscrireOutil = (id: string, ...sous: Noeud[]) => enregistrerMeta({
  id, nom: `Outil ${id}`, entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds: sous as never, sousAretes: [],
});
const dansLOutil = (id = OUTIL) => trouverMeta(id)?.sousNoeuds.map((n) => n.id);

let racine: Root | null = null;
let atelier: {
  h: ReturnType<typeof useHistorique>;
  m: ReturnType<typeof useMetaComposants>;
  n: ReturnType<typeof useNotesEtCadres>;
  poser: (id: string) => void;
  selectionner: (...ids: string[]) => void;
  noeuds: Noeud[];
  pile: Niveau[];
};

async function monter(depart: Noeud[]) {
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>(depart);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [pile, setPile] = useState<Niveau[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
    const pileRef = useRef(pile);
    pileRef.current = pile;
    // Les références suivent dans un effet, comme dans `App.tsx`.
    const noeudsRef = useRef<Noeud[]>(nodes);
    const aretesRef = useRef<Edge[]>(edges);
    useEffect(() => { noeudsRef.current = nodes; aretesRef.current = edges; }, [nodes, edges]);
    const grapheRacineRef = useRef<{ nodes: Noeud[]; edges: Edge[] } | null>(null);
    const moteur = useRef(creerMoteurDuCache());
    const rfInstanceRef = useRef({ screenToFlowPosition: (p: { x: number; y: number }) => p });
    const h = useHistorique({
      noeudsRef, aretesRef, grapheRacineRef, envoyer: moteur.current.envoyer, remettreAZero: () => {},
      setNodes, setEdges, setPile, setSel: () => {}, setCurrentFilePath, pile, currentFilePath, nodes,
    });
    const m = useMetaComposants({
      noeudsRef, aretesRef, pileRef, grapheRacineRef, envoyer: moteur.current.envoyer,
      setNodes, setEdges, setPile, setSel: () => {}, pushHistorique: h.pushHistorique,
    });
    const n = useNotesEtCadres({ noeudsRef, rfInstanceRef, setNodes, setSel: () => {}, pushHistorique: h.pushHistorique });
    atelier = {
      h, m, n, noeuds: nodes, pile,
      // Le geste de la palette : un instantané, puis le nœud. Voir `hooks/usePoseDeNoeud.ts`.
      poser: (id) => { h.pushHistorique(); setNodes((ns) => [...ns, noeud(id)]); },
      selectionner: (...ids) => setNodes((ns) => ns.map((x) => ({ ...x, selected: ids.includes(x.id) }))),
    };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const faire = (geste: () => void) => act(async () => { geste(); });
const poser = (id: string) => faire(() => atelier.poser(id));
const entrer = (id = OUTIL) => faire(() => atelier.m.ouvrirMeta(id));
const remonter = (niveau = -1) => faire(() => atelier.m.remonterA(niveau));
const annuler = () => faire(() => atelier.h.undo());
const retablir = () => faire(() => atelier.h.redo());
/** Ce que font la sauvegarde automatique et le journal : ranger le canevas à la place que dit la navigation. */
const sauvegarder = () => faire(() => atelier.m.sauvegarderContexteCourant());
const ids = () => atelier.noeuds.map((n) => n.id);
const ou = () => atelier.pile.map((p) => p.metaId);

beforeEach(() => {
  reprendreLeGraphe();
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  inscrireOutil(OUTIL, noeud("a"), noeud("b"));
  vi.stubGlobal("alert", () => {});
});
afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  reprendreLeGraphe();
  for (const m of tousLesMetas()) supprimerMeta(m.id);
  effacerResultats();
  reinitialiserStatuts();
  vi.unstubAllGlobals();
});

describe("Ctrl+Z et Ctrl+Y d'un niveau de méta à l'autre", () => {
  it("CTRL+Z JUSTE APRÈS ÊTRE ENTRÉ DANS UN OUTIL REVIENT À L'ATELIER, et l'outil garde son contenu", async () => {
    await monter([noeud("o", OUTIL), noeud("x")]);
    await poser("pose");
    await entrer();
    expect([ou(), ids()]).toEqual([[OUTIL], ["a", "b"]]);

    await annuler();
    expect([ou(), ids()], "le nœud posé dans l'atelier s'annule dans l'atelier").toEqual([[], ["o", "x"]]);
    // Avant la correction, cette sauvegarde écrivait l'atelier, l'outil compris, dans l'outil.
    await sauvegarder();
    expect(dansLOutil(), "le contenu de l'outil a été écrasé").toEqual(["a", "b"]);
  });

  it("CTRL+Z APRÈS ÊTRE SORTI D'UN OUTIL Y RETOURNE, et l'atelier garde son graphe", async () => {
    await monter([noeud("o", OUTIL), noeud("x")]);
    await entrer();
    await poser("dedans");
    await remonter();
    expect(dansLOutil()).toEqual(["a", "b", "dedans"]);

    await annuler();
    expect([ou(), ids()], "ce qui a été fait dans l'outil s'annule dans l'outil").toEqual([[OUTIL], ["a", "b"]]);
    await remonter();
    expect([ou(), ids()], "l'atelier a été remplacé par l'intérieur de l'outil").toEqual([[], ["o", "x"]]);
    expect(dansLOutil()).toEqual(["a", "b"]);
  });

  it("CTRL+Y REFAIT L'ACTION OÙ ELLE AVAIT ÉTÉ FAITE, d'où qu'on le demande", async () => {
    await monter([noeud("o", OUTIL), noeud("x")]);
    await entrer();
    await poser("dedans");
    await remonter();
    await annuler();
    await remonter();
    await retablir();
    expect([ou(), ids()]).toEqual([[OUTIL], ["a", "b", "dedans"]]);
    await remonter();
    expect([ids(), dansLOutil()]).toEqual([["o", "x"], ["a", "b", "dedans"]]);
  });

  it("GROUPER, ENTRER, CTRL+Z : le regroupement se défait dans l'atelier, et Ctrl+Y le refait", async () => {
    await monter([noeud("x"), noeud("y"), noeud("z")]);
    await faire(() => atelier.selectionner("x", "y"));
    // Le geste de la barre : `grouperAvecBulles` d'`App.tsx` prend l'instantané, puis groupe.
    await faire(() => { atelier.h.pushHistorique(); atelier.m.grouper(); });
    const groupe = atelier.noeuds.find((n) => n.id !== "z")!;
    await entrer(String(groupe.data.ficheId));
    expect(ids()).toEqual(["x", "y"]);

    await annuler();
    expect([ou(), ids()]).toEqual([[], ["x", "y", "z"]]);
    await retablir();
    expect([ou(), ids()]).toEqual([[], ["z", groupe.id]]);
    expect(dansLOutil(String(groupe.data.ficheId))).toEqual(["x", "y"]);
  });

  it("UN OUTIL DANS UN OUTIL : Ctrl+Z traverse deux niveaux, et chacun garde le sien", async () => {
    inscrireOutil("meta-dehors", noeud("d", OUTIL), noeud("e"));
    await monter([noeud("o", "meta-dehors"), noeud("x")]);
    await poser("pose");
    await entrer("meta-dehors");
    await poser("milieu");
    await entrer(OUTIL);
    await poser("fond");
    await remonter();

    await annuler();
    expect([ou(), ids()]).toEqual([["meta-dehors", OUTIL], ["a", "b"]]);
    await annuler();
    expect([ou(), ids()]).toEqual([["meta-dehors"], ["d", "e"]]);
    await annuler();
    expect([ou(), ids()]).toEqual([[], ["o", "x"]]);
    await sauvegarder();
    expect([dansLOutil("meta-dehors"), dansLOutil()]).toEqual([["d", "e"], ["a", "b"]]);
  });

  it("AU MÊME NIVEAU, DANS UN OUTIL : rien d'autre ne bouge, et l'atelier garde ses résultats", async () => {
    await monter([noeud("o", OUTIL), noeud("x")]);
    poserResultat("x", { _message: "le run de l'atelier" });
    await entrer();
    await poser("dedans");
    await annuler();
    expect([ou(), ids()]).toEqual([[OUTIL], ["a", "b"]]);
    expect(resultatDe("x"), "annuler dans un outil a oublié les résultats de l'atelier").toEqual({ _message: "le run de l'atelier" });
  });

  it("UN OUTIL QUI A QUITTÉ LE CATALOGUE N'A PLUS DE NIVEAU OÙ SE RENDRE : son pas est sauté", async () => {
    await monter([noeud("x")]);
    await poser("pose");
    await entrer();
    await poser("dedans");
    await remonter();
    // Une autre fenêtre l'a supprimé : ce graphe-ci ne l'emploie pas, et il quitte le catalogue.
    supprimerMeta(OUTIL);
    await annuler();
    expect([ou(), ids()], "l'action précédente répond à sa place").toEqual([[], ["x"]]);
    await annuler();
    expect(ids()).toEqual(["x"]);
  });

  it("PENDANT UN FILM, CTRL+Z NE FAIT RIEN : le film repose le graphe de son départ, au niveau de son départ", async () => {
    await monter([noeud("o", OUTIL), noeud("x")]);
    await entrer();
    await poser("dedans");
    await remonter();
    mettreDeCote({ nodes: atelier.noeuds as never, edges: [], vue: null });
    await annuler();
    expect([ou(), ids()]).toEqual([[], ["o", "x"]]);
    // Et le pas n'est pas perdu : il se défait une fois le film fini.
    reprendreLeGraphe();
    await annuler();
    expect([ou(), ids()]).toEqual([[OUTIL], ["a", "b"]]);
  });
});

describe("les gestes qui ne prenaient pas d'instantané", () => {
  /** Le geste de la barre, puis le clic sur le canevas. */
  const cliquer = () => faire(() => atelier.n.onPaneClick({ clientX: 5, clientY: 5 } as never));

  for (const [quoi, demander] of [
    ["UNE NOTE", () => atelier.n.ajouterCommentaire()],
    ["UN CADRE", () => atelier.n.ajouterCadre()],
  ] as const) {
    it(`${quoi} S'ANNULE SEULE : le nœud posé juste avant reste, et Ctrl+Y la rend`, async () => {
      await monter([noeud("x")]);
      await poser("pose");
      await faire(demander);
      await cliquer();
      expect(ids()).toHaveLength(3);
      await annuler();
      expect(ids(), "l'annulation a emporté le nœud d'avant").toEqual(["x", "pose"]);
      await retablir();
      expect(ids()).toHaveLength(3);
    });
  }

  it("UN CLIC SUR LE CANEVAS SANS RIEN À POSER ne prend pas d'instantané", async () => {
    await monter([noeud("x")]);
    await poser("pose");
    await cliquer();
    await annuler();
    expect(ids()).toEqual(["x"]);
  });

  it("DÉGROUPER S'ANNULE : l'outil revient à sa place, et le nœud posé avant reste", async () => {
    await monter([noeud("o", OUTIL)]);
    await poser("pose");
    await faire(() => atelier.selectionner("o"));
    await faire(() => atelier.m.degrouper());
    expect(ids()).toEqual(["pose", "o::a", "o::b"]);
    await annuler();
    expect(ids()).toEqual(["o", "pose"]);
    await retablir();
    expect(ids()).toEqual(["pose", "o::a", "o::b"]);
  });

  it("DÉGROUPER SANS OUTIL SÉLECTIONNÉ NE CHANGE RIEN, et ne prend pas d'instantané", async () => {
    await monter([noeud("x")]);
    await poser("pose");
    await faire(() => atelier.m.degrouper());
    await annuler();
    expect(ids(), "le premier Ctrl+Z n'a rien défait").toEqual(["x"]);
  });
});

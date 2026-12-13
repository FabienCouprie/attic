// ui/hooks/import-aretes-sans-type.test.ts — Importer un en-cours mis de côté rend ses arêtes comme la reprise.
//
// LE DÉFAUT QUE CE FICHIER TIENT FERMÉ, mesuré le 2026-12-13 dans une page de l'arbre de travail.
// « Ouvrir sans le graphe en cours » (D3-C) met l'en-cours de côté dans un fichier, et l'en-cours ne
// garde de ses arêtes que leurs deux bouts. Réimporté par « Importer un projet », il rendait les trois
// arêtes de l'exemple sous le type par défaut de React Flow, sans couleur, alors que la reprise de
// séance (`useEnCours`) leur rend le type du canevas et la couleur de leur port.
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { registre } from "../../audio/adaptateur";
import "../../plugins/catalogue-pret";
import { configurerRegistreUI, type RegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import { couleurArete } from "../ports-canevas";
import { importerProjet, type OptionsImportProjet } from "./useImportProjet";

const noeud = (id: string, ficheId: string, x: number) =>
  ({ id, type: "atelier", position: { x, y: 0 }, data: { ficheId, parametres: {} } });
const NOEUDS = [noeud("n1", "entree-audio", 0), noeud("n2", "amplificateur", 300), noeud("n3", "sortie-audio", 600)];

function temoins(): OptionsImportProjet {
  return {
    setNodes: vi.fn(), setEdges: vi.fn(), setPile: vi.fn(), setCurrentFilePath: vi.fn(), noterOuverture: vi.fn(),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: creerMoteurDuCache().envoyer, lancerRef: { current: vi.fn() },
  } as unknown as OptionsImportProjet;
}

beforeEach(() => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("alert", () => {});
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(registre as unknown as RegistreUI);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("importer un graphe dont les arêtes n'ont pas de type", () => {
  it("L'ARÊTE D'UN EN-COURS REÇOIT LE TYPE DU CANEVAS ET LA COULEUR DE SON PORT ; celle d'un projet reste telle quelle", async () => {
    const enCours = JSON.stringify({
      nodes: NOEUDS,
      edges: [
        { id: "e1", source: "n1", target: "n2", sourceHandle: "out:0", targetHandle: "in:0" },
        { id: "e2", source: "n2", target: "n3", sourceHandle: "out:0", targetHandle: "in:0",
          type: "arete-personnalisee", style: { stroke: "#123456", strokeWidth: 1 } },
      ],
      viewport: { x: 0, y: 0, zoom: 1 }, date: "2026-12-13T02:24:00.000Z", fenetre: "f1",
    });
    const o = temoins();
    await importerProjet(o, (c) => c, new File([enCours], "attic-mis-de-cote-2026-12-13.json"));
    const aretes = vi.mocked(o.setEdges).mock.calls[0][0] as unknown as Record<string, unknown>[];
    expect(aretes.map((a) => a.id), "le filtre a écarté une arête valide").toEqual(["e1", "e2"]);
    expect(aretes[0]).toMatchObject({
      type: "arete-personnalisee", style: { stroke: couleurArete(NOEUDS, "n1", "out:0"), strokeWidth: 2.5 },
    });
    expect(aretes[1]).toMatchObject({ type: "arete-personnalisee", style: { stroke: "#123456", strokeWidth: 1 } });
  });
});

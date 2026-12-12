// ui/pose-palette.test.ts — Où tombe un composant posé sans glisser : au centre de ce qu'on voit du
// canevas, et en escalier quand la place est prise.
import { describe, expect, it } from "vitest";

import { PAS_DE_POSE, centreVisible, positionDePose } from "./pose-palette";

const CANEVAS = { left: 260, top: 51, right: 1320, bottom: 900 };
const TAILLE = { width: 240, height: 118 };
const noeudA = (x: number, y: number) => ({ position: { x, y } });

describe("le centre de ce qu'on voit du canevas", () => {
  it("SANS RIEN PAR-DESSUS, C'EST LE CENTRE DU CANEVAS", () => {
    expect(centreVisible(CANEVAS, [])).toEqual({ x: 790, y: 475.5 });
  });

  it("L'INSPECTEUR TIRÉ PAR-DESSUS EN RETIRE CE QU'IL COUVRE, à droite", () => {
    // Le panneau commence à 800 et va jusqu'au bord de la fenêtre : on voit de 260 à 800.
    expect(centreVisible(CANEVAS, [{ left: 800, top: 51, right: 1600, bottom: 900 }])).toEqual({ x: 530, y: 475.5 });
  });

  it("UN PANNEAU HORS DE SA HAUTEUR, ou qui couvre tout, ne retire rien", () => {
    expect(centreVisible(CANEVAS, [{ left: 800, top: 0, right: 1600, bottom: 40 }]).x).toBe(790);
    expect(centreVisible(CANEVAS, [{ left: 100, top: 51, right: 1600, bottom: 900 }]).x).toBe(790);
  });
});

describe("la place du nœud posé", () => {
  it("SUR UN CANEVAS LIBRE, LE NŒUD EST CENTRÉ SUR LE POINT", () => {
    expect(positionDePose({ x: 500, y: 300 }, TAILLE, [])).toEqual({ x: 380, y: 241 });
  });

  it("UNE PLACE PRISE FAIT DESCENDRE D'UNE MARCHE, deux places prises de deux", () => {
    const centre = { x: 500, y: 300 };
    expect(positionDePose(centre, TAILLE, [noeudA(380, 241)])).toEqual({ x: 380 + PAS_DE_POSE, y: 241 + PAS_DE_POSE });
    expect(positionDePose(centre, TAILLE, [noeudA(380, 241), noeudA(380 + PAS_DE_POSE, 241 + PAS_DE_POSE)]))
      .toEqual({ x: 380 + 2 * PAS_DE_POSE, y: 241 + 2 * PAS_DE_POSE });
  });

  it("UN NŒUD À PLUS D'UN DEMI-PAS NE PREND PAS LA PLACE : poser à côté d'un graphe ne le fuit pas", () => {
    expect(positionDePose({ x: 500, y: 300 }, TAILLE, [noeudA(380 + PAS_DE_POSE / 2, 241)])).toEqual({ x: 380, y: 241 });
    expect(positionDePose({ x: 500, y: 300 }, TAILLE, [noeudA(380 + 13, 241 - 13)])).toEqual({ x: 380 + 28, y: 241 + 28 });
  });

  it("DEUX POSES DE SUITE S'ÉCARTENT D'UN PAS EXACT, même d'un centre fractionnaire", () => {
    const centre = { x: 530.4, y: 389.5 };
    const premier = positionDePose(centre, TAILLE, []);
    const second = positionDePose(centre, TAILLE, [{ position: premier }]);
    expect([second.x - premier.x, second.y - premier.y]).toEqual([PAS_DE_POSE, PAS_DE_POSE]);
  });
});

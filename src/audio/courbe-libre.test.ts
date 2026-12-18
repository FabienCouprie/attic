// audio/courbe-libre.test.ts — La courbe dessinée : points, lecture, interpolation monotone.
import { describe, expect, it } from "vitest";

import {
  POINTS_COURBE_LIBRE, TEXTE_POINTS_PAR_DEFAUT, arrondirPoint, courbeLibre,
  evaluerCourbeLibre, formaterPoints, lirePoints, type PointCourbe,
} from "./courbe-libre";

describe("la courbe libre", () => {
  it("part plate à 0,5 avec cinq points de contrôle", () => {
    expect(POINTS_COURBE_LIBRE).toHaveLength(5);
    expect(POINTS_COURBE_LIBRE.map((p) => p.x)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(POINTS_COURBE_LIBRE.every((p) => p.y === 0.5)).toBe(true);
    const lus = lirePoints(TEXTE_POINTS_PAR_DEFAUT);
    expect(lus).toEqual(POINTS_COURBE_LIBRE);
    const c = courbeLibre(lus, 1);
    expect(c.cadence).toBe(200);
    expect(c.valeurs).toHaveLength(200);
    expect([...c.valeurs].every((v) => v === 0.5)).toBe(true);
  });

  it("écrit et relit les points sans les déplacer", () => {
    const points: PointCourbe[] = [
      { x: 0, y: 0.125 }, { x: 1 / 3, y: 0.875 }, { x: 1, y: 0.25 },
    ];
    const texte = formaterPoints(points);
    expect(texte).toBe("0:0.125;0.3333:0.875;1:0.25");
    expect(formaterPoints(lirePoints(texte))).toBe(texte);
  });

  it("borne les valeurs et remet les extrémités aux bords", () => {
    const lus = lirePoints("0.5:-2;0.25:4;0.25:0.7");
    expect(lus).toEqual([{ x: 0, y: 1 }, { x: 0.25, y: 1 }, { x: 0.5, y: 0 }, { x: 1, y: 0 }]);
    expect(arrondirPoint(-3)).toBe(0);
    expect(arrondirPoint(7)).toBe(1);
  });

  it("retombe sur la courbe plate si le texte est vide, abîmé ou sans deux points", () => {
    for (const texte of ["", "n'importe quoi", "0.5:0.5", "0.2:0.1;0.2:0.9", "0:abc;1:0.2"]) {
      const lus = lirePoints(texte);
      expect(lus).toEqual(POINTS_COURBE_LIBRE);
      expect([...courbeLibre(lus, 0.1).valeurs].every((v) => v === 0.5)).toBe(true);
    }
  });

  it("passe exactement par ses points et atteint les extrémités aux bords", () => {
    const points: PointCourbe[] = [
      { x: 0, y: 0.2 }, { x: 0.25, y: 0.8 }, { x: 0.5, y: 0.1 },
      { x: 0.75, y: 0.9 }, { x: 1, y: 0.4 },
    ];
    for (const p of points) expect(evaluerCourbeLibre(points, p.x)).toBeCloseTo(p.y, 6);
    const c = courbeLibre(points, 1);
    expect(c.valeurs[0]).toBeCloseTo(0.2, 6);
    expect(c.valeurs[c.valeurs.length - 1]).toBeCloseTo(0.4, 6);
  });

  it("reste entre les valeurs voisines, sans dépasser zéro ni un", () => {
    const points: PointCourbe[] = [
      { x: 0, y: 0 }, { x: 0.2, y: 1 }, { x: 0.4, y: 0 },
      { x: 0.6, y: 1 }, { x: 0.8, y: 0 }, { x: 1, y: 1 },
    ];
    const v = [...courbeLibre(points, 1).valeurs];
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...v)).toBeLessThanOrEqual(1);
    // Aux extrémités, les valeurs restent dans la plage des points voisins.
    expect(v[0]).toBe(0);
    expect(v[v.length - 1]).toBe(1);
    for (let i = 1; i < v.length - 1; i++) {
      expect(Number.isFinite(v[i])).toBe(true);
    }
  });

  it("déforme la courbe autour d'un point déplacé sans toucher aux extrémités", () => {
    const plate: PointCourbe[] = POINTS_COURBE_LIBRE.map((p) => ({ ...p }));
    const montante: PointCourbe[] = plate.map((p, i) => (i === 2 ? { ...p, y: 1 } : p));
    expect(evaluerCourbeLibre(plate, 0.5)).toBe(0.5);
    expect(evaluerCourbeLibre(montante, 0.5)).toBe(1);
    expect(evaluerCourbeLibre(montante, 0)).toBe(0.5);
    expect(evaluerCourbeLibre(montante, 1)).toBe(0.5);
    // La bosse est lisse : la valeur monte entre le point voisin et le sommet, puis redescend.
    expect(evaluerCourbeLibre(montante, 0.375)).toBeGreaterThan(0.5);
    expect(evaluerCourbeLibre(montante, 0.375)).toBeLessThan(1);
    expect(evaluerCourbeLibre(montante, 0.625)).toBeLessThan(1);
    expect(evaluerCourbeLibre(montante, 0.625)).toBeGreaterThan(0.5);
  });

  it("trace le nombre de valeurs demandé, à la cadence demandée", () => {
    expect(courbeLibre(POINTS_COURBE_LIBRE, 10).valeurs).toHaveLength(2000);
    expect(courbeLibre(POINTS_COURBE_LIBRE, 0.5).valeurs).toHaveLength(100);
    const c = courbeLibre(POINTS_COURBE_LIBRE, 2, 50);
    expect(c.cadence).toBe(50);
    expect(c.valeurs).toHaveLength(100);
    expect(courbeLibre(POINTS_COURBE_LIBRE, 0.001).valeurs).toHaveLength(1);
  });
});

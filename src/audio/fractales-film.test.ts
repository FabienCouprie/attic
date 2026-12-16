// audio/fractales-film.test.ts — Les figures fractales du film, leur état et leur dessin.
import { describe, expect, it } from "vitest";
import type { Pulsation } from "./cercle-pulsant";
import {
  dessinerFractal, etatFractalALInstant, FIGURES_FRACTALES, figureDepuisNom, grilleMandelbrot,
  NOMS_FIGURES_FRACTALES, NOMS_FIGURES_FRACTALES_EN, OPTIONS_FRACTAL, pointsDragon, pointsFougere,
  pointsKoch, segmentsCantor, trianglesSierpinski, type EtatFractal,
} from "./fractales-film";

const pulse = (temps: number, teinte = 120, rayon = 0.8): Pulsation =>
  ({ temps, rayon, teinte, saturation: 0.7, clarte: 0.5 });
const P = [pulse(0), pulse(1, 150), pulse(2, 210)];
const O = { ...OPTIONS_FRACTAL, dureeFigure: 2, profondeur: 3 };
const tousFinis = (points: readonly { x: number; y: number }[]) =>
  points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

describe("l'état d'une figure fractale", () => {
  it("ne dépend que de l'instant, pour autoriser le rendu par tranches", () => {
    const a = etatFractalALInstant(P, 3.4, O);
    for (const t of [0.2, 8.7, 4.1]) etatFractalALInstant(P, t, O);
    expect(JSON.stringify(etatFractalALInstant(P, 3.4, O))).toBe(JSON.stringify(a));
  });

  it("enchaîne les six figures dans l'ordre, puis recommence", () => {
    const lues = FIGURES_FRACTALES.map((_, i) =>
      etatFractalALInstant(P, i * O.dureeFigure + 0.5, O).figure);
    expect(lues).toEqual([...FIGURES_FRACTALES]);
    expect(etatFractalALInstant(P, FIGURES_FRACTALES.length * O.dureeFigure + 0.5, O).figure)
      .toBe(FIGURES_FRACTALES[0]);
  });

  it("part de la figure choisie", () => {
    expect(etatFractalALInstant(P, 0.5, { ...O, figureDebut: "dragon" }).figure).toBe("dragon");
    expect(etatFractalALInstant(P, 2.5, { ...O, figureDebut: "dragon" }).figure).toBe("fougere");
    expect(figureDepuisNom("Sierpinski triangle")).toBe("sierpinski");
    expect(figureDepuisNom("Poussière de Cantor")).toBe("cantor");
  });

  it("la progression va de zéro à un dans chaque figure, et le niveau suit la profondeur", () => {
    const debut = etatFractalALInstant(P, 2.5, O);
    const fin = etatFractalALInstant(P, 4.9, O);
    expect(debut.progression).toBeGreaterThan(0);
    expect(fin.progression).toBeGreaterThan(debut.progression);
    expect(debut.niveau).toBeGreaterThanOrEqual(1);
    expect(fin.niveau).toBeLessThanOrEqual(O.profondeur);
    expect(etatFractalALInstant(P, 4.9, { ...O, profondeur: 1 }).niveau).toBe(1);
  });

  it("la frappe fait varier l'échelle, et la teinte suit la pulsation", () => {
    const juste = etatFractalALInstant(P, 2.02, O);
    const loin = etatFractalALInstant(P, 2.95, O);
    expect(juste.echelle).toBeGreaterThan(loin.echelle);
    expect(juste.teinte).toBe(210);
  });
});

describe("les géométries fractales", () => {
  it("le flocon de Koch quadruple ses côtés à chaque niveau", () => {
    for (let n = 0; n <= 3; n++) {
      const points = pointsKoch(n);
      expect(points.length).toBe(3 * 4 ** n);
      expect(tousFinis(points)).toBe(true);
    }
  });

  it("le triangle de Sierpiński triple ses triangles à chaque niveau", () => {
    for (let n = 0; n <= 3; n++) {
      const triangles = trianglesSierpinski(n);
      expect(triangles.length).toBe(3 ** n);
      expect(triangles.flat().every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
  });

  it("la poussière de Cantor garde 2^n intervalles au niveau n", () => {
    for (let n = 0; n <= 4; n++) {
      const segments = segmentsCantor(n);
      const dernier = segments.filter((s) => s.niveau === n);
      expect(dernier.length).toBe(2 ** n);
      expect(segments.length).toBe(2 ** (n + 1) - 1);
      expect(segments.every((s) => Number.isFinite(s.x1) && Number.isFinite(s.x2))).toBe(true);
    }
  });

  it("la courbe du dragon et la fougère sont finies et reproductibles", () => {
    const dragon = pointsDragon(4);
    expect(dragon.length).toBeGreaterThan(100);
    expect(tousFinis(dragon)).toBe(true);
    const a = pointsFougere(500, 42);
    const b = pointsFougere(500, 42);
    const c = pointsFougere(500, 43);
    expect(a.length).toBe(500);
    expect(tousFinis(a)).toBe(true);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("la grille de Mandelbrot distingue l'intérieur de l'extérieur", () => {
    const grille = grilleMandelbrot(40, 24, 1, 32);
    expect(grille.length).toBe(40 * 24);
    expect([...grille].every(Number.isFinite)).toBe(true);
    expect([...grille].some((v) => v < 0)).toBe(true);
    expect([...grille].some((v) => v > 0 && v <= 1)).toBe(true);
    expect(Array.from(grilleMandelbrot(40, 24, 1, 32))).toEqual(Array.from(grille));
  });

  it("les noms français et anglais sont six, dans le même ordre", () => {
    expect(NOMS_FIGURES_FRACTALES).toHaveLength(6);
    expect(NOMS_FIGURES_FRACTALES_EN).toHaveLength(6);
    expect(FIGURES_FRACTALES).toHaveLength(6);
  });
});

function contexteFactice() {
  const ordres: unknown[][] = [];
  const noter = (nom: string) => (...a: unknown[]) => { ordres.push([nom, ...a]); };
  const cx = {
    ordres,
    beginPath: noter("beginPath"), closePath: noter("closePath"),
    moveTo: noter("moveTo"), lineTo: noter("lineTo"), stroke: noter("stroke"), fill: noter("fill"),
    fillRect: noter("fillRect"),
    fillStyle: "", strokeStyle: "", lineWidth: 1, lineJoin: "", lineCap: "",
    globalCompositeOperation: "source-over", globalAlpha: 1,
  };
  return cx as unknown as CanvasRenderingContext2D & { ordres: unknown[][] };
}

describe("le dessin des figures", () => {
  it("chaque figure peint quelque chose de fini, et les six diffèrent", () => {
    const empreintes = new Set<string>();
    for (let i = 0; i < FIGURES_FRACTALES.length; i++) {
      const etat: EtatFractal = {
        ...etatFractalALInstant(P, i * O.dureeFigure + 0.8 * O.dureeFigure, O),
        figure: FIGURES_FRACTALES[i],
      };
      const cx = contexteFactice();
      dessinerFractal(cx, etat, 320, 180, 0.24, ["#0a0a0a", "#00f5ff", "#ff00ff"]);
      expect(cx.ordres.length, FIGURES_FRACTALES[i]).toBeGreaterThan(3);
      const nombres = cx.ordres.flat().filter((v): v is number => typeof v === "number");
      expect(nombres.every(Number.isFinite), FIGURES_FRACTALES[i]).toBe(true);
      expect(cx.ordres.some((o) => o[0] === "stroke" || o[0] === "fill" || o[0] === "fillRect")).toBe(true);
      empreintes.add(JSON.stringify(cx.ordres.slice(0, 12)));
    }
    expect(empreintes.size).toBe(6);
  });

  it("sans palette, la couleur vient de la teinte ; avec palette, elle vient d'elle", () => {
    const etat = etatFractalALInstant(P, 0.4, O);
    const sans = contexteFactice();
    dessinerFractal(sans, etat, 320, 180, 0.24, []);
    const avec = contexteFactice();
    dessinerFractal(avec, etat, 320, 180, 0.24, ["#112233", "#445566", "#778899"]);
    expect(avec.strokeStyle).toBe("#112233");
    expect(sans.strokeStyle).toMatch(/^hsl\(/);
  });

  it("la rémanence pose un fond translucide et remet le contexte à plat", () => {
    const cx = contexteFactice();
    dessinerFractal(cx, etatFractalALInstant(P, 0.4, O), 320, 180, 0.24, []);
    expect(cx.ordres[0]?.[0]).toBe("fillRect");
    expect(cx.globalCompositeOperation).toBe("source-over");
    expect(cx.globalAlpha).toBe(1);
  });
});

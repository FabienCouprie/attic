// audio/fractales-film.ts — Des figures fractales dessinées image par image pour un film.
//
// L'ÉTAT EST SÉPARÉ DU DESSIN, comme pour `audio/cercle-film.ts` : `etatFractalALInstant` ne touche
// aucun canevas et rend des nombres que l'on éprouve sans peindre. Le dessin ne décide de rien.
//
// LES FIGURES SONT VECTORIELLES, SAUF L'ENSEMBLE DE MANDELBROT. Koch, Sierpiński, Cantor, le dragon
// et la fougère se tracent en chemins ou en points : leur dessin tient dans une fraction du temps
// de l'encodeur, qui reste 98 % du coût. Mandelbrot est calculé sur une grille grossière de cases
// peintes, ce qui garde le rendu dans le même ordre de grandeur.
//
// CHAQUE FIGURE EST RECALCULÉE À L'INSTANT DEMANDÉ, jamais accumulée : le film se rend par tranches,
// se reprend, et deux calculs de la même image donnent la même image.

import { creerAleatoire } from "../core/hasard";
import { enveloppe } from "./cercle-film";
import type { Pulsation } from "./cercle-pulsant";
import { itererMandelbrot } from "./mandelbrot";

export const FIGURES_FRACTALES = ["koch", "sierpinski", "cantor", "dragon", "fougere", "mandelbrot"] as const;
export type FigureFractale = (typeof FIGURES_FRACTALES)[number];

export const NOMS_FIGURES_FRACTALES = [
  "Flocon de Koch", "Triangle de Sierpiński", "Poussière de Cantor",
  "Courbe du dragon", "Fougère de Barnsley", "Ensemble de Mandelbrot",
];
export const NOMS_FIGURES_FRACTALES_EN = [
  "Koch snowflake", "Sierpinski triangle", "Cantor dust",
  "Dragon curve", "Barnsley fern", "Mandelbrot set",
];

const sansAccent = (s: string) => s.toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

/** Retrouve une figure par son identifiant ou par son nom français ou anglais. */
export function figureDepuisNom(nom: string): FigureFractale {
  const cle = sansAccent(nom);
  for (let i = 0; i < FIGURES_FRACTALES.length; i++) {
    if (cle === FIGURES_FRACTALES[i] || cle === sansAccent(NOMS_FIGURES_FRACTALES[i])
      || cle === sansAccent(NOMS_FIGURES_FRACTALES_EN[i])) return FIGURES_FRACTALES[i];
  }
  return "koch";
}

export interface OptionsFilmFractal {
  /** Durée d'une figure avant la suivante, en secondes. */
  dureeFigure: number;
  /** Profondeur de récurrence, de 1 à 5. */
  profondeur: number;
  /** La figure par laquelle le cycle commence. */
  figureDebut: FigureFractale;
  /** Le tirage, pour la fougère de Barnsley. */
  graine: number;
  /** Palette tirée d'un prompt ; vide, la teinte des pulsations décide. */
  palette: readonly string[];
}

export const OPTIONS_FRACTAL: OptionsFilmFractal = {
  dureeFigure: 3, profondeur: 4, figureDebut: "koch", graine: 7, palette: [],
};

export interface EtatFractal {
  figure: FigureFractale;
  /** Rang de la figure dans le cycle, depuis le début du film. */
  rang: number;
  /** Avancement dans la figure courante, de 0 à 1. */
  progression: number;
  /** Niveau de récurrence affiché à cet instant, de 1 à la profondeur réglée. */
  niveau: number;
  profondeur: number;
  graine: number;
  teinte: number;
  saturation: number;
  clarte: number;
  /** Échelle pulsée par la dernière frappe. */
  echelle: number;
  angle: number;
}

function dernierePulsation(p: readonly Pulsation[], t: number): Pulsation | null {
  let derniere: Pulsation | null = null;
  for (const pulse of p) {
    if (pulse.temps > t) break;
    derniere = pulse;
  }
  return derniere;
}

/** L'état d'une figure fractale à l'instant `t`. */
export function etatFractalALInstant(p: readonly Pulsation[], t: number, o: OptionsFilmFractal): EtatFractal {
  const duree = Math.max(0.2, o.dureeFigure);
  const temps = Math.max(0, t);
  const rang = Math.floor(temps / duree);
  const progression = Math.min(1, Math.max(0, (temps - rang * duree) / duree));
  const depart = Math.max(0, FIGURES_FRACTALES.indexOf(o.figureDebut));
  const figure = FIGURES_FRACTALES[(depart + rang) % FIGURES_FRACTALES.length];
  const profondeur = Math.max(1, Math.min(5, Math.round(o.profondeur)));
  const niveau = Math.min(profondeur, Math.max(1, Math.ceil(progression * profondeur)));
  const ref = dernierePulsation(p, temps);
  const secours = p[0] ?? { temps: 0, rayon: 0.5, teinte: 200, saturation: 0.7, clarte: 0.55 };
  const pulse = ref ?? secours;
  const enveloppePulse = ref ? enveloppe(temps - ref.temps, 0.22) : 0.22;
  return {
    figure, rang, progression, niveau, profondeur,
    graine: Math.max(1, Math.round(o.graine)),
    teinte: pulse.teinte, saturation: pulse.saturation, clarte: pulse.clarte,
    echelle: 0.9 + 0.18 * enveloppePulse,
    angle: rang * 0.55 + progression * 0.9,
  };
}

export interface Point { x: number; y: number }

const RACINE_TROIS_SUR_DEUX = Math.sqrt(3) / 2;

/** Centre des points et les ramène dans le carré de rayon un. */
function normaliser(points: readonly Point[]): Point[] {
  if (points.length === 0) return [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const demi = Math.max(maxX - minX, maxY - minY, 1e-9) / 2;
  return points.map((p) => ({ x: (p.x - cx) / demi, y: (p.y - cy) / demi }));
}

const TRIANGLE: readonly Point[] = [
  { x: 0, y: -1 },
  { x: RACINE_TROIS_SUR_DEUX, y: 0.5 },
  { x: -RACINE_TROIS_SUR_DEUX, y: 0.5 },
];

/** Le flocon de Koch : un triangle dont chaque côté est subdivisé en quatre, niveau par niveau. */
export function pointsKoch(niveau: number): Point[] {
  const n = Math.max(0, Math.min(5, Math.round(niveau)));
  const points: Point[] = [];
  const subdiviser = (a: Point, b: Point, profondeur: number): void => {
    if (profondeur <= 0) { points.push(a); return; }
    const dx = (b.x - a.x) / 3, dy = (b.y - a.y) / 3;
    const p1 = { x: a.x + dx, y: a.y + dy };
    const p2 = { x: a.x + 2 * dx, y: a.y + 2 * dy };
    const pic = {
      x: p1.x + dx * 0.5 + dy * RACINE_TROIS_SUR_DEUX,
      y: p1.y - dx * RACINE_TROIS_SUR_DEUX + dy * 0.5,
    };
    subdiviser(a, p1, profondeur - 1);
    subdiviser(p1, pic, profondeur - 1);
    subdiviser(pic, p2, profondeur - 1);
    subdiviser(p2, b, profondeur - 1);
  };
  for (let i = 0; i < 3; i++) subdiviser(TRIANGLE[i], TRIANGLE[(i + 1) % 3], n);
  return normaliser(points);
}

/** Le triangle de Sierpiński : chaque triangle est remplacé par ses trois triangles de coin. */
export function trianglesSierpinski(niveau: number): Point[][] {
  const n = Math.max(0, Math.min(5, Math.round(niveau)));
  const out: Point[][] = [];
  const milieu = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const rec = (a: Point, b: Point, c: Point, profondeur: number): void => {
    if (profondeur <= 0) { out.push([a, b, c]); return; }
    const ab = milieu(a, b), bc = milieu(b, c), ca = milieu(c, a);
    rec(a, ab, ca, profondeur - 1);
    rec(ab, b, bc, profondeur - 1);
    rec(ca, bc, c, profondeur - 1);
  };
  rec(TRIANGLE[0], TRIANGLE[1], TRIANGLE[2], n);
  return out;
}

export interface SegmentCantor { x1: number; x2: number; y: number; niveau: number }

/** La poussière de Cantor : les tiers centraux retirés, rangée par rangée. */
export function segmentsCantor(niveau: number): SegmentCantor[] {
  const n = Math.max(0, Math.min(5, Math.round(niveau)));
  const out: SegmentCantor[] = [];
  let intervalles: [number, number][] = [[-1, 1]];
  for (let k = 0; k <= n; k++) {
    const y = n === 0 ? 0 : -0.85 + (1.7 * k) / n;
    const suivants: [number, number][] = [];
    for (const [a, b] of intervalles) {
      out.push({ x1: a, x2: b, y, niveau: k });
      const tiers = (b - a) / 3;
      suivants.push([a, a + tiers], [a + 2 * tiers, b]);
    }
    intervalles = suivants;
  }
  return out;
}

/** La courbe du dragon, pliée par la grammaire des plis du papier. */
export function pointsDragon(niveau: number): Point[] {
  const iterations = Math.max(1, Math.min(10, Math.round(niveau) + 4));
  let mot = "FX";
  for (let i = 0; i < iterations; i++) {
    let suivant = "";
    for (const c of mot) suivant += c === "X" ? "X+YF+" : c === "Y" ? "-FX-Y" : c;
    mot = suivant;
  }
  let x = 0, y = 0, angle = 0;
  const points: Point[] = [{ x, y }];
  for (const c of mot) {
    if (c === "F") { x += Math.cos(angle); y += Math.sin(angle); points.push({ x, y }); }
    else if (c === "+") angle += Math.PI / 2;
    else if (c === "-") angle -= Math.PI / 2;
  }
  return normaliser(points);
}

/** La fougère de Barnsley : quatre transformations affines tirées par la graine. */
export function pointsFougere(nombre: number, graine: number): Point[] {
  const n = Math.max(1, Math.min(12000, Math.round(nombre)));
  const alea = creerAleatoire(Math.max(1, Math.round(graine)));
  let x = 0, y = 0;
  const points: Point[] = [];
  for (let i = 0; i < n + 20; i++) {
    const r = alea();
    let xn: number, yn: number;
    if (r < 0.01) { xn = 0; yn = 0.16 * y; }
    else if (r < 0.86) { xn = 0.85 * x + 0.04 * y; yn = -0.04 * x + 0.85 * y + 1.6; }
    else if (r < 0.93) { xn = 0.2 * x - 0.26 * y; yn = 0.23 * x + 0.22 * y + 1.6; }
    else { xn = -0.15 * x + 0.28 * y; yn = 0.26 * x + 0.24 * y + 0.44; }
    x = xn; y = yn;
    if (i >= 20) points.push({ x, y: -y });
  }
  return normaliser(points);
}

/**
 * Le nombre d'itérations de Mandelbrot sur une grille, ramené entre 0 et 1 ; −1 dans l'ensemble.
 * La vue est centrée sur `(centreX, centreY)` et mesure `2.8 / zoom` de large.
 */
export function grilleMandelbrot(
  colonnes: number, lignes: number, zoom: number, maxIter: number,
  centreX = -0.65, centreY = 0,
): Float32Array {
  const cols = Math.max(2, Math.round(colonnes)), rows = Math.max(2, Math.round(lignes));
  const z = Math.max(0.05, zoom), max = Math.max(2, Math.round(maxIter));
  const largeur = 2.8 / z;
  const hauteur = largeur * (rows / cols);
  const valeurs = new Float32Array(cols * rows);
  const logMax = Math.log(1 + max);
  for (let r = 0; r < rows; r++) {
    const cy = centreY + ((r + 0.5) / rows - 0.5) * hauteur;
    for (let c = 0; c < cols; c++) {
      const cx = centreX + ((c + 0.5) / cols - 0.5) * largeur;
      const n = itererMandelbrot(cx, cy, max);
      valeurs[r * cols + c] = n >= max ? -1 : Math.log(1 + n) / logMax;
    }
  }
  return valeurs;
}

const hsl = (t: number, s: number, l: number, a = 1) =>
  `hsl(${((t % 360) + 360) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}% / ${a.toFixed(3)})`;

function couleur(etat: EtatFractal, palette: readonly string[], decalage: number): string {
  if (palette.length > 0) return palette[((decalage % palette.length) + palette.length) % palette.length] ?? palette[0];
  return hsl(etat.teinte + decalage * 26, etat.saturation, etat.clarte);
}

function projeter(p: Point, centre: Point, rayon: number, angle: number): Point {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: centre.x + (p.x * c - p.y * s) * rayon, y: centre.y + (p.x * s + p.y * c) * rayon };
}

/**
 * Peint l'état fractal sur un canevas.
 *
 * La rémanence repose un fond translucide à chaque image : les figures précédentes s'éteignent
 * sous la nouvelle au lieu de disparaître d'un coup. La composition additive fait briller les
 * croisements de traits.
 */
export function dessinerFractal(
  cx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  etat: EtatFractal, largeur: number, hauteur: number,
  remanence = 0.24, palette: readonly string[] = [],
): void {
  cx.globalCompositeOperation = "source-over";
  cx.globalAlpha = 1;
  cx.fillStyle = `rgb(8 8 14 / ${remanence})`;
  cx.fillRect(0, 0, largeur, hauteur);
  cx.globalCompositeOperation = "lighter";
  cx.lineJoin = "round";
  cx.lineCap = "round";

  const centre = { x: largeur / 2, y: hauteur / 2 };
  const rayon = Math.min(largeur, hauteur) * 0.38 * etat.echelle;
  const trait = Math.max(1, Math.min(largeur, hauteur) / 420);

  const tracer = (points: readonly Point[], couleurTrait: string, ferme: boolean, epaisseur = trait) => {
    const applique = (alpha: number, largeurTrait: number) => {
      cx.globalAlpha = alpha;
      cx.strokeStyle = couleurTrait;
      cx.lineWidth = largeurTrait;
      cx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const q = projeter(points[i], centre, rayon, etat.angle);
        if (i === 0) cx.moveTo(q.x, q.y); else cx.lineTo(q.x, q.y);
      }
      if (ferme) cx.closePath();
      cx.stroke();
    };
    applique(0.16, epaisseur * 4.5);
    applique(0.92, epaisseur);
  };

  switch (etat.figure) {
    case "koch":
      tracer(pointsKoch(etat.niveau), couleur(etat, palette, 0), true);
      break;
    case "sierpinski": {
      const triangles = trianglesSierpinski(etat.niveau);
      const fond = couleur(etat, palette, 0), bord = couleur(etat, palette, 1);
      for (let i = 0; i < triangles.length; i++) {
        const tri = triangles[i].map((p) => projeter(p, centre, rayon, etat.angle));
        cx.globalAlpha = 0.1 + 0.22 * (i % 3) / 3;
        cx.fillStyle = fond;
        cx.beginPath();
        cx.moveTo(tri[0].x, tri[0].y);
        cx.lineTo(tri[1].x, tri[1].y);
        cx.lineTo(tri[2].x, tri[2].y);
        cx.closePath();
        cx.fill();
        cx.globalAlpha = 0.55 + 0.35 * (i % 2);
        cx.strokeStyle = bord;
        cx.lineWidth = trait * 0.7;
        cx.stroke();
      }
      break;
    }
    case "cantor": {
      const segments = segmentsCantor(etat.niveau);
      const parRangee = new Map<number, SegmentCantor[]>();
      for (const s of segments) {
        const liste = parRangee.get(s.niveau) ?? [];
        liste.push(s);
        parRangee.set(s.niveau, liste);
      }
      for (const [rangee, liste] of parRangee) {
        const points: Point[] = [];
        for (const s of liste) {
          const a = projeter({ x: s.x1, y: s.y }, centre, rayon, etat.angle);
          const b = projeter({ x: s.x2, y: s.y }, centre, rayon, etat.angle);
          points.push(a, b);
        }
        const couleurRangee = couleur(etat, palette, rangee);
        cx.globalAlpha = 0.18;
        cx.strokeStyle = couleurRangee;
        cx.lineWidth = trait * 4;
        cx.beginPath();
        for (let i = 0; i < points.length; i += 2) { cx.moveTo(points[i].x, points[i].y); cx.lineTo(points[i + 1].x, points[i + 1].y); }
        cx.stroke();
        cx.globalAlpha = 0.9;
        cx.lineWidth = trait * (1.15 - 0.1 * rangee / Math.max(1, etat.niveau));
        cx.beginPath();
        for (let i = 0; i < points.length; i += 2) { cx.moveTo(points[i].x, points[i].y); cx.lineTo(points[i + 1].x, points[i + 1].y); }
        cx.stroke();
      }
      break;
    }
    case "dragon":
      tracer(pointsDragon(etat.niveau), couleur(etat, palette, 0), false);
      break;
    case "fougere": {
      const total = 600 + etat.profondeur * 450;
      const points = pointsFougere(total, etat.graine + etat.rang);
      const visibles = Math.max(2, Math.floor(points.length * etat.progression));
      const taille = Math.max(1, Math.min(largeur, hauteur) / 520);
      cx.fillStyle = couleur(etat, palette, 0);
      cx.globalAlpha = 0.72;
      for (let i = 0; i < visibles; i++) {
        const q = projeter(points[i], centre, rayon, etat.angle);
        cx.fillRect(q.x - taille / 2, q.y - taille / 2, taille, taille);
      }
      break;
    }
    case "mandelbrot": {
      const bloc = Math.max(6, Math.round(Math.min(largeur, hauteur) / 64));
      const cols = Math.ceil(largeur / bloc), rows = Math.ceil(hauteur / bloc);
      const zoom = (2 ** (etat.progression * etat.profondeur * 0.8)) * etat.echelle;
      const centreX = -0.65 - 0.093 * etat.progression;
      const centreY = 0.13 * etat.progression;
      const maxIter = Math.round(16 + etat.profondeur * 10 + etat.progression * etat.profondeur * 8);
      const valeurs = grilleMandelbrot(cols, rows, zoom, maxIter, centreX, centreY);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = valeurs[r * cols + c];
          if (v < 0) continue;
          cx.globalAlpha = 0.18 + 0.72 * v;
          cx.fillStyle = couleur(etat, palette, Math.floor(v * 5));
          cx.fillRect(c * bloc, r * bloc, bloc + 1, bloc + 1);
        }
      }
      break;
    }
  }
  cx.globalAlpha = 1;
  cx.globalCompositeOperation = "source-over";
}

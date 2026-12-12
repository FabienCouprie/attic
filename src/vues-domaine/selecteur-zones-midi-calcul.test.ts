// vues-domaine/selecteur-zones-midi-calcul.test.ts — La géométrie du sélecteur multi-zones MIDI.
//
// CE QUE CE FICHIER GARDE (lot 2, D3, 2026-12-12) :
// - les rangées du clavier, l'aigu en haut, les noires et les do repérés ;
// - les notes de la fenêtre seules, dans l'ordre du temps, bornées, à leur hauteur jouée ;
// - les traits de la grille qui s'éclaircissent quand ils se serrent ;
// - le pointeur et la molette : l'instant sous le pointeur reste sous lui quand on zoome ;
// - la sélection tracée et déplacée, aimantée et gardée dans le fichier ;
// - l'ajout d'une zone, trié et arrondi, refusé pour un clic ;
// - le libellé en mesures et temps.
import { describe, expect, it } from "vitest";
import type { GrilleMesures } from "../audio/grille-mesures";
import type { Note } from "../audio/note";
import {
  cadrageApresMolette, cadrageAuZoom, cadrageCentreSur, clavierDe, fenetreDe, instantDuPointeur, libelleZone, NOTES_VISIBLES_MAX,
  notesVisibles, selectionDeplacee, selectionGlissee, traitsVisibles, TRAITS_MAX, zonesAvecAjout,
} from "./selecteur-zones-midi-calcul";

/** 4/4 à 120 : une barre toutes les deux secondes, un temps toutes les demi-secondes. */
function grille(mesures: number): GrilleMesures {
  return {
    mesures: Array.from({ length: mesures }, (_, k) => 2 * k),
    temps: Array.from({ length: 4 * mesures }, (_, k) => 0.5 * k),
    duree: 2 * mesures,
  };
}
const n = (note: number, debut: number, fin: number, voix = 0, ecart?: number): Note =>
  ({ note, debut, fin, velocite: 100, voix, ...(ecart !== undefined ? { ecart } : {}) });

describe("clavierDe et notesVisibles", () => {
  it("l'aigu en haut, les noires et les do repérés", () => {
    const c = clavierDe([n(60, 0, 1), n(72, 0, 1)]);
    expect(c.aigue).toBe(74);
    expect(c.rangees).toBe(74 - 58 + 1);
    expect(c.dos.map((d) => d.y)).toEqual([14, 2]);
    expect(c.noires).toContain(74 - 61);
    expect(c.noires).not.toContain(74 - 60);
  });

  it("garde la fenêtre seule, dans l'ordre du temps, à la hauteur jouée", () => {
    const notes = [n(64, 5, 6, 1), n(60, 0, 1), n(62, 2.5, 3.5, 2, 0.5), n(67, 9, 10)];
    const c = clavierDe(notes);
    const v = notesVisibles(notes, c, 2, 6, 0.01);
    expect(v.notes.map((x) => [x.x, x.y, x.voix])).toEqual([[2.5, c.aigue - 62.5, 2], [5, c.aigue - 64, 1]]);
    expect(v.laissees).toBe(0);
  });

  it("une note trop brève reçoit la largeur minimale, et le compte est borné", () => {
    const notes = Array.from({ length: NOTES_VISIBLES_MAX + 7 }, (_, k) => n(60, k * 0.001, k * 0.001));
    const v = notesVisibles(notes, clavierDe(notes), 0, 100, 0.02);
    expect(v.notes.length).toBe(NOTES_VISIBLES_MAX);
    expect(v.laissees).toBe(7);
    expect(v.notes[0].largeur).toBe(0.02);
  });
});

describe("traitsVisibles", () => {
  it("les barres et les temps de la fenêtre, avec leur numéro", () => {
    const t = traitsVisibles(grille(8), 3, 7);
    expect(t.mesures).toEqual([{ t: 4, numero: 3 }, { t: 6, numero: 4 }]);
    expect(t.temps).toEqual([3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7]);
  });

  it("trop serrés, les temps tombent, puis les barres s'éclaircissent ; les numéros restent peu nombreux", () => {
    const g = grille(TRAITS_MAX * 3);
    const t = traitsVisibles(g, 0, g.duree);
    expect(t.temps).toEqual([]);
    expect(t.mesures.length).toBe(TRAITS_MAX);
    expect(t.mesures[1].numero).toBe(4);
    expect(t.etiquettes.length).toBeLessThanOrEqual(12);
  });
});

describe("pointeur et molette", () => {
  it("à 100 %, la fraction de la largeur est la fraction de la durée", () => {
    expect(instantDuPointeur({ pct: 100, defil: 0 }, 20, 0.25)).toBe(5);
    expect(instantDuPointeur({ pct: 100, defil: 0 }, 20, 3)).toBe(20);
  });

  it("le zoom à la molette garde l'instant visé sous le pointeur", () => {
    const avant = { pct: 100, defil: 0 };
    const apres = cadrageApresMolette(avant, 20, 0.25, 0, -100);
    expect(apres.pct).toBeGreaterThan(100);
    expect(instantDuPointeur(apres, 20, 0.25)).toBeCloseTo(5, 6);
    const retour = cadrageApresMolette(apres, 20, 0.25, 0, 100);
    expect(retour.pct).toBe(100);
  });

  it("le curseur de zoom garde le milieu de la fenêtre ; la barre centre l'instant désigné", () => {
    const c = cadrageAuZoom({ pct: 400, defil: 8 }, 20, 200);
    const { f } = fenetreDe(c, 20);
    expect(c.pct).toBe(200);
    expect(f.debutVisible + f.largeurVisible / 2).toBeCloseTo(8 + 2.5, 9);
    expect(cadrageAuZoom({ pct: 400, defil: 8 }, 20, 1)).toEqual({ pct: 100, defil: 0 });
    expect(cadrageCentreSur({ pct: 400, defil: 0 }, 20, 0.5)).toEqual({ pct: 400, defil: 7.5 });
    expect(cadrageCentreSur({ pct: 400, defil: 0 }, 20, 1)).toEqual({ pct: 400, defil: 15 });
  });

  it("la molette horizontale fait défiler d'un dixième de la fenêtre, sans sortir de la durée", () => {
    const c = { pct: 400, defil: 0 };
    const { f } = fenetreDe(c, 20);
    expect(cadrageApresMolette(c, 20, 0.5, 30, 0).defil).toBeCloseTo(f.largeurVisible / 10, 9);
    expect(cadrageApresMolette({ pct: 400, defil: 15 }, 20, 0.5, 30, 0).defil).toBe(15);
    expect(cadrageApresMolette(c, 20, 0.5, -30, 0).defil).toBe(0);
  });
});

describe("sélection", () => {
  const g = grille(4);

  it("tracée de droite à gauche, aimantée aux temps ou aux barres", () => {
    expect(selectionGlissee(3.3, 1.1, g, "temps")).toEqual({ debut: 1, duree: 2.5 });
    expect(selectionGlissee(1.1, 3.3, g, "mesure")).toEqual({ debut: 2, duree: 2 });
    expect(selectionGlissee(1.1, 3.3, g, "libre").duree).toBeCloseTo(2.2, 9);
  });

  it("déplacée, elle garde sa durée, s'aimante par son début et reste dans le fichier", () => {
    const sel = { debut: 2, duree: 2 };
    expect(selectionDeplacee(sel, 0.4, 3.3, g, "temps")).toEqual({ debut: 3, duree: 2 });
    expect(selectionDeplacee(sel, 0.4, 7.9, g, "temps")).toEqual({ debut: 6, duree: 2 });
    expect(selectionDeplacee(sel, 0.4, 0.1, g, "temps")).toEqual({ debut: 0, duree: 2 });
  });

  it("ajoutée, la zone est triée et arrondie ; un clic n'est pas une zone", () => {
    expect(zonesAvecAjout([{ debut: 4, duree: 1 }], { debut: 1.23456789, duree: 0.5 }))
      .toEqual([{ debut: 1.234568, duree: 0.5 }, { debut: 4, duree: 1 }]);
    expect(zonesAvecAjout([], { debut: 1, duree: 0.0005 })).toBeNull();
  });

  it("dite en mesures et temps", () => {
    expect(libelleZone({ debut: 2, duree: 3 }, g)).toBe("2.1 → 3.3");
  });
});

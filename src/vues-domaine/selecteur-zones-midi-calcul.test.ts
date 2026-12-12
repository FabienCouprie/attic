// vues-domaine/selecteur-zones-midi-calcul.test.ts — La géométrie du sélecteur multi-zones MIDI.
//
// CE QUE CE FICHIER GARDE (lot 2, D3, 2026-12-12) :
// - les rangées du clavier, l'aigu en haut, les noires et les do repérés ;
// - les notes de la fenêtre seules, dans l'ordre du temps, bornées, à leur hauteur jouée ;
// - les traits de la grille qui s'éclaircissent quand ils se serrent ;
// - le pointeur et la molette : l'instant sous le pointeur reste sous lui quand on zoome ;
// - la tête de lecture gardée en vue (lot 4, D11 B) ;
// - la sélection tracée et déplacée, aimantée et gardée dans le fichier ;
// - l'ajout d'une zone, trié et arrondi, refusé pour un clic ;
// - le libellé en mesures et temps.
import { describe, expect, it } from "vitest";
import type { GrilleMesures } from "../audio/grille-mesures";
import type { Note } from "../audio/note";
import {
  cadrageApresMolette, cadrageAuZoom, cadrageCentreSur, cadrageQuiSuit, clavierDe, dansSelection, fenetreDe, hauteurDuPointeur,
  instantDuPointeur, libelleZone, NOTES_VISIBLES_MAX, notesVisibles, plageDeplacee, plageEntre, rangeesDeZone, selectionDeplacee,
  selectionGlissee, traitsVisibles, TRAITS_MAX, zonesAvecAjout,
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

  it("LA TÊTE DE LECTURE : le cadrage ne bouge pas tant qu'elle se voit, et la ramène au tiers sinon", () => {
    // À 400 % sur 20 s, la fenêtre fait 5 s.
    const c = { pct: 400, defil: 0 };
    expect(cadrageQuiSuit(c, 20, 3), "le même objet : aucun rendu de plus").toBe(c);
    expect(cadrageQuiSuit(c, 20, 4.95).defil).toBeCloseTo(4.95 - 5 / 3, 9);
    expect(cadrageQuiSuit(c, 20, 19.9).defil, "jamais au-delà de la fin").toBe(15);
    expect(cadrageQuiSuit({ pct: 400, defil: 10 }, 20, 2).defil, "revenue avant la fenêtre").toBeCloseTo(2 - 5 / 3, 9);
    expect(cadrageQuiSuit({ pct: 400, defil: 10 }, 20, 1).defil).toBe(0);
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

describe("les hauteurs (D6 C)", () => {
  const g = grille(4);
  // Do 60 à mi 64, le clavier prenant sa marge autour : la plus basse touche est lue sur lui.
  const c = clavierDe([n(60, 0, 1), n(64, 0, 1)]);
  const plusBasse = c.aigue - c.rangees + 1;

  it("LE POINTEUR DONNE UNE TOUCHE : l'aigu en haut, rogné au clavier", () => {
    expect(plusBasse).toBeLessThanOrEqual(60);
    expect(hauteurDuPointeur(c, 0)).toBe(c.aigue);
    expect(hauteurDuPointeur(c, 1.5 / c.rangees)).toBe(c.aigue - 1);
    expect(hauteurDuPointeur(c, 0.999)).toBe(plusBasse);
    expect(hauteurDuPointeur(c, 2)).toBe(plusBasse);
    expect(plageEntre(64, 60)).toEqual({ basse: 60, haute: 64 });
  });

  it("UNE PLAGE DÉPLACÉE garde sa largeur et ne sort pas du clavier", () => {
    expect(plageDeplacee({ basse: 60, haute: 62 }, 61, 63, c)).toEqual({ basse: 62, haute: 64 });
    expect(plageDeplacee({ basse: 60, haute: 62 }, 61, 90, c)).toEqual({ basse: c.aigue - 2, haute: c.aigue });
    expect(plageDeplacee({ basse: 60, haute: 62 }, 61, 0, c)).toEqual({ basse: plusBasse, haute: plusBasse + 2 });
  });

  it("DANS LA SÉLECTION : dans sa durée, et dans sa plage si elle en a une", () => {
    expect(dansSelection({ debut: 1, duree: 1 }, 1.5, 0)).toBe(true);
    expect(dansSelection({ debut: 1, duree: 1, basse: 60, haute: 62 }, 1.5, 61)).toBe(true);
    expect(dansSelection({ debut: 1, duree: 1, basse: 60, haute: 62 }, 1.5, 63)).toBe(false);
    expect(dansSelection({ debut: 1, duree: 1, basse: 60, haute: 62 }, 2.5, 61)).toBe(false);
  });

  it("LES RANGÉES D'UNE ZONE : toutes sans plage, les siennes sinon, rognées au clavier", () => {
    expect(rangeesDeZone({ debut: 0, duree: 1 }, c)).toEqual({ y: 0, hauteur: c.rangees });
    expect(rangeesDeZone({ debut: 0, duree: 1, basse: 60, haute: 62 }, c)).toEqual({ y: c.aigue - 62, hauteur: 3 });
    expect(rangeesDeZone({ debut: 0, duree: 1, basse: 30, haute: 100 }, c)).toEqual({ y: 0, hauteur: c.rangees });
  });

  it("AJOUTÉE, la zone garde sa plage ; DITE, elle la nomme", () => {
    expect(zonesAvecAjout([], { debut: 1, duree: 0.5, basse: 64, haute: 60 })).toEqual([{ debut: 1, duree: 0.5, basse: 60, haute: 64 }]);
    expect(libelleZone({ debut: 2, duree: 3, basse: 60, haute: 64 }, g)).toBe("2.1 → 3.3 · C4–E4");
  });
});

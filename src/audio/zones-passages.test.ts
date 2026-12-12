// audio/zones-passages.test.ts — La règle commune des passages, et les zones bornées en hauteur.
//
// CE QUE CE FICHIER GARDE (D6 C du lot 4, forme choisie par Fabien le 2026-12-12) :
// - une plage se lit si elle a ses deux bornes ; dans le désordre, elle est remise dans l'ordre ;
// - une zone bornée ne prend que les notes de sa plage, bornes comprises ;
// - à leur place, une zone pleine n'étend pas aux autres hauteurs le temps d'une zone bornée qui la
//   prolonge, et deux zones bornées qui se recouvrent prennent chacune les leurs ;
// - deux membres qui prennent la même note lui donnent l'union de leurs bornes ;
// - en mode inverse, une zone bornée n'ôte pas son temps, seulement les notes de sa plage qui y
//   attaquent ; une zone pleine ôte son temps, comme avant ;
// - la tolérance ramène sur le bord un instant qui en est à un cheveu.
import { describe, expect, it } from "vitest";
import {
  bornesDansPassage, bornesDansZone, planDesPassages, plageDe, type OptionsZones, type ZoneHauteurs,
} from "./zones-passages";

const OPTIONS: OptionsZones = { mode: "selected", notesACheval: "raccourcies", placement: "bout-a-bout", zone: 0 };
type NoteNue = [hauteur: number, debut: number, fin: number];

/** Les notes gardées, posées dans l'extrait, comme les deux extracteurs les posent. */
function garder(notes: NoteNue[], zones: ZoneHauteurs[], fin: number, o: Partial<OptionsZones> = {}): NoteNue[] {
  const plan = planDesPassages(zones, fin, { ...OPTIONS, ...o });
  if (!("passages" in plan)) throw new Error(`échec inattendu : ${plan.raison}`);
  const gardees: NoteNue[] = [];
  for (const p of plan.passages) {
    for (const [h, s, e] of notes) {
      const b = bornesDansPassage(s, e, h, p, o.notesACheval ?? "raccourcies");
      // À LA MICROSECONDE : 4 + 4,7 − 4 ne redonne pas 4,7 en virgule flottante.
      if (b) gardees.push([h, +(p.depart + b[0] - p.debut).toFixed(6), +(p.depart + b[1] - p.debut).toFixed(6)]);
    }
  }
  return gardees.sort((x, y) => x[1] - y[1] || x[0] - y[0]);
}

describe("la plage d'une zone", () => {
  it("SE LIT AVEC SES DEUX BORNES, et se remet dans l'ordre", () => {
    expect(plageDe({ basse: 60, haute: 64 })).toEqual({ basse: 60, haute: 64 });
    expect(plageDe({ basse: 64, haute: 60 })).toEqual({ basse: 60, haute: 64 });
    expect(plageDe({ basse: 60 })).toBeNull();
    expect(plageDe({ basse: 60, haute: Number.NaN })).toBeNull();
    expect(plageDe({ basse: "60", haute: 64 })).toBeNull();
  });
});

describe("les zones gardées", () => {
  const NOTES: NoteNue[] = [[59, 0.2, 0.4], [60, 0.5, 0.7], [64, 1, 1.2], [65, 1.4, 1.6]];
  it("UNE ZONE BORNÉE ne prend que sa plage, bornes comprises", () => {
    expect(garder(NOTES, [{ debut: 0, duree: 2, basse: 60, haute: 64 }], 2)).toEqual([[60, 0.5, 0.7], [64, 1, 1.2]]);
  });
  it("UNE ZONE SANS PLAGE prend toutes les hauteurs, comme avant", () => {
    expect(garder(NOTES, [{ debut: 0, duree: 2 }], 2)).toHaveLength(4);
  });

  it("À LEUR PLACE, la zone pleine ne s'étend pas aux autres hauteurs sur le temps de la zone bornée", () => {
    const zones: ZoneHauteurs[] = [{ debut: 0, duree: 2 }, { debut: 1, duree: 2, basse: 60, haute: 64 }];
    const notes: NoteNue[] = [[70, 1.5, 1.8], [70, 2.5, 2.8], [62, 2.5, 2.8]];
    expect(garder(notes, zones, 4, { placement: "a-leur-place" })).toEqual([[70, 1.5, 1.8], [62, 2.5, 2.8]]);
  });
  it("À LEUR PLACE, deux zones bornées qui se recouvrent prennent chacune leurs hauteurs", () => {
    const zones: ZoneHauteurs[] = [{ debut: 0, duree: 2, basse: 40, haute: 50 }, { debut: 1, duree: 2, basse: 70, haute: 80 }];
    const notes: NoteNue[] = [[45, 1.5, 1.8], [75, 0.5, 0.8], [75, 1.5, 1.8], [45, 2.5, 2.8]];
    expect(garder(notes, zones, 4, { placement: "a-leur-place" })).toEqual([[45, 1.5, 1.8], [75, 1.5, 1.8]]);
  });
  it("DEUX MEMBRES QUI PRENNENT LA MÊME NOTE lui donnent l'union de leurs bornes", () => {
    // Raccourcie par la zone pleine, qui finit à 2 ; entière dans la zone bornée, qui va à 3.
    const zones: ZoneHauteurs[] = [{ debut: 0, duree: 2 }, { debut: 1, duree: 2, basse: 60, haute: 64 }];
    expect(garder([[62, 1.5, 2.5]], zones, 4, { placement: "a-leur-place" })).toEqual([[62, 1.5, 2.5]]);
  });
  it("BOUT À BOUT, une zone bornée garde son temps, et ses contrôleurs le suivent", () => {
    const plan = planDesPassages([{ debut: 1, duree: 1, basse: 60, haute: 60 }], 4, OPTIONS);
    expect("passages" in plan && plan.passages.map((p) => [p.debut, p.duree, p.depart])).toEqual([[1, 1, 0]]);
    expect(garder([[60, 1.2, 1.4], [61, 1.2, 1.4]], [{ debut: 1, duree: 1, basse: 60, haute: 60 }], 4)).toEqual([[60, 0.2, 0.4]]);
  });
});

describe("le mode inverse", () => {
  const ZONES: ZoneHauteurs[] = [{ debut: 1, duree: 1, basse: 60, haute: 64 }, { debut: 3, duree: 1 }];
  const NOTES: NoteNue[] = [[62, 1.5, 1.7], [70, 1.5, 1.7], [62, 2.5, 2.7], [62, 3.5, 3.7], [62, 4.5, 4.7]];
  it("UNE ZONE BORNÉE N'ÔTE QUE SES NOTES ; une zone pleine ôte son temps", () => {
    const plan = planDesPassages(ZONES, 5, { ...OPTIONS, mode: "unselected" });
    expect("passages" in plan && plan.passages.map((p) => [p.debut, p.duree])).toEqual([[0, 3], [4, 1]]);
    expect(garder(NOTES, ZONES, 5, { mode: "unselected" })).toEqual([[70, 1.5, 1.7], [62, 2.5, 2.7], [62, 3.5, 3.7]]);
  });
  it("À LEUR PLACE aussi, chaque note à son instant", () => {
    expect(garder(NOTES, ZONES, 5, { mode: "unselected", placement: "a-leur-place" }))
      .toEqual([[70, 1.5, 1.7], [62, 2.5, 2.7], [62, 4.5, 4.7]]);
  });
  it("DES ZONES TOUTES BORNÉES ne retirent aucun temps : un seul passage, le fichier entier", () => {
    const plan = planDesPassages([{ debut: 1, duree: 1, basse: 60, haute: 64 }], 5, { ...OPTIONS, mode: "unselected" });
    expect("passages" in plan && plan.passages.map((p) => [p.debut, p.duree])).toEqual([[0, 5]]);
  });
});

describe("la tolérance", () => {
  it("RAMÈNE SUR LE BORD un instant qui en est plus près qu'elle, et pas au-delà", () => {
    expect(bornesDansZone(0.3, 0.5, 0.1 + 0.2, 0.6, "raccourcies")).toBeNull();
    expect(bornesDansZone(0.3, 0.5, 0.1 + 0.2, 0.6, "raccourcies", 1e-6)).toEqual([0.1 + 0.2, 0.5]);
    expect(bornesDansZone(0.299, 0.5, 0.3, 0.6, "raccourcies", 1e-6)).toBeNull();
  });
});

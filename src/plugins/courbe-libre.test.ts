// plugins/courbe-libre.test.ts — La fiche « Courbe libre » : valeurs par défaut, courbe dessinée et durée.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";

import { constante, estCourbe } from "../audio/courbe";
import { ctxDEssai } from "../core/contexte-essai";
import { fiches } from "./courbe";

const fiche = fiches.find((f) => f.id === "courbe-libre")!;

async function lancer(reglages: Record<string, number | string>) {
  const r = await fiche.executer!(ctxDEssai([], reglages) as never);
  return r as { valeurs: unknown[]; message?: string; erreur?: boolean };
}

describe("Courbe libre", () => {
  it("est une source de courbe et n'a qu'un réglage visible, la durée", () => {
    expect(fiche.nom).toBe("Courbe libre");
    expect(fiche.nomEn).toBe("Free Curve");
    expect(fiche.entrees).toEqual([]);
    expect(fiche.sorties.map((s) => s.type)).toEqual(["courbe"]);
    expect(fiche.parametres.filter((p) => !p.hidden).map((p) => p.nom)).toEqual(["Durée"]);
    const points = fiche.parametres.find((p) => p.nom === "Points")!;
    expect(points.hidden).toBe(true);
    expect(points.type).toBe("texte");
  });

  it("rend par défaut une courbe plate à 0,5, deux cents valeurs par seconde pendant dix secondes", async () => {
    const r = await lancer({ Durée: 10, Points: "" });
    expect(r.erreur).toBeUndefined();
    const c = r.valeurs[0];
    expect(estCourbe(c)).toBe(true);
    if (!estCourbe(c)) return;
    expect(c.cadence).toBe(200);
    expect(c.valeurs).toHaveLength(2000);
    expect([...c.valeurs].every((v) => v === 0.5)).toBe(true);
    expect(r.message).toBe("2000 valeurs · 10.0 s");
  });

  it("une courbe plate garde exactement la constante de même valeur", async () => {
    const r = await lancer({ Durée: 1, Points: "" });
    const c = r.valeurs[0] as { valeurs: Float32Array; cadence: number };
    const attendu = constante(0.5, 1);
    expect(c.cadence).toBe(attendu.cadence);
    expect([...c.valeurs]).toEqual([...attendu.valeurs]);
  });

  it("suit les points déplacés et la durée", async () => {
    const points = "0:0.5;0.5:1;1:0.5";
    const r = await lancer({ Durée: 1, Points: points });
    const c = r.valeurs[0] as { valeurs: Float32Array; cadence: number };
    expect(c.valeurs).toHaveLength(200);
    expect(c.valeurs[0]).toBeCloseTo(0.5, 6);
    expect(c.valeurs[100]).toBeGreaterThan(0.999);
    expect(c.valeurs[199]).toBeCloseTo(0.5, 6);
    expect(Math.max(...c.valeurs)).toBeGreaterThan(0.999);
    expect(Math.max(...c.valeurs)).toBeLessThanOrEqual(1);
    expect(Math.min(...c.valeurs)).toBeCloseTo(0.5, 6);

    // Le réglage caché « Points » agit : sans point, la courbe reste plate.
    const plat = await lancer({ Durée: 1, Points: "" });
    expect([...(plat.valeurs[0] as { valeurs: Float32Array }).valeurs].every((v) => v === 0.5)).toBe(true);

    // La durée agit : deux secondes font quatre cents valeurs, le sommet reste au milieu.
    const longue = await lancer({ Durée: 2, Points: points });
    const v = (longue.valeurs[0] as { valeurs: Float32Array }).valeurs;
    expect(v).toHaveLength(400);
    expect(v[200]).toBeGreaterThan(0.999);
    expect(v[200]).toBeLessThanOrEqual(1);
  });
});

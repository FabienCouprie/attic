// audio/billard-sonore.test.ts — Les billes, leurs chocs, leurs fréquences et leur animation.
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { frequenceDeNoteMidi } from "./commun";
import {
  BILLES_BILLARD_DEFAUT, COULEURS_BILLARD, DUREE_BILLARD_MAX, DUREE_BILLARD_MIN,
  DUREE_NOTE_BILLARD, FREQUENCE_BILLARD_MAX, FREQUENCE_BILLARD_MIN, RAYON_BILLARD,
  genererBillardSonore, normaliserDureeBillard, normaliserModeVitesseBillard,
  normaliserNombreBilles, svgBillardSonore,
} from "./billard-sonore";

const lancer = (billes = 4, graine = 42, duree = 30, mode: "aleatoire" | "decroissante" | "croissante" = "aleatoire") =>
  genererBillardSonore({ duree, mode, billes, aleatoire: creerAleatoire(graine) });

const mins = RAYON_BILLARD;
const maxs = 100 - RAYON_BILLARD;

describe("le billard sonore", () => {
  it("est déterministe à graine égale et change avec la graine", () => {
    const a = lancer(4, 7, 20);
    const b = lancer(4, 7, 20);
    const c = lancer(4, 8, 20);
    expect(a).toEqual(b);
    expect(a.impacts.map((i) => [i.temps, i.genre, i.frequences])).not.toEqual(
      c.impacts.map((i) => [i.temps, i.genre, i.frequences]));
  });

  it("donne à chaque bille une couleur distincte et une fréquence de départ dans la plage", () => {
    for (let n = 2; n <= 10; n++) {
      const r = lancer(n, 1, 10);
      expect(r.billes).toHaveLength(n);
      expect(new Set(r.billes.map((b) => b.couleur)).size).toBe(n);
      expect(new Set(r.billes.map((b) => b.couleur))).toEqual(new Set(COULEURS_BILLARD.slice(0, n)));
      expect(r.trajectoires).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        const b = r.billes[i];
        expect(b.rang).toBe(i);
        expect(b.frequenceDepart).toBeGreaterThanOrEqual(FREQUENCE_BILLARD_MIN);
        expect(b.frequenceDepart).toBeLessThanOrEqual(FREQUENCE_BILLARD_MAX);
        expect(b.frequenceFinale).toBeGreaterThanOrEqual(FREQUENCE_BILLARD_MIN);
        expect(b.frequenceFinale).toBeLessThanOrEqual(FREQUENCE_BILLARD_MAX);
        const tr = r.trajectoires[i];
        expect(tr[0].temps).toBe(0);
        expect(tr[tr.length - 1].temps).toBe(10);
        expect(tr.length).toBeGreaterThanOrEqual(2);
        for (const p of tr) {
          expect(p.x).toBeGreaterThanOrEqual(mins - 1e-4);
          expect(p.x).toBeLessThanOrEqual(maxs + 1e-4);
          expect(p.y).toBeGreaterThanOrEqual(mins - 1e-4);
          expect(p.y).toBeLessThanOrEqual(maxs + 1e-4);
        }
      }
    }
  });

  it("déclenche une fréquence aléatoire à chaque paroi et deux fréquences simultanées aux chocs entre billes", () => {
    const r = lancer(4, 42, 30);
    expect(r.impacts.length).toBeGreaterThan(5);
    const parois = r.impacts.filter((i) => i.genre === "paroi");
    const chocs = r.impacts.filter((i) => i.genre === "bille");
    expect(parois.length).toBeGreaterThan(0);
    expect(chocs.length).toBeGreaterThan(0);

    const courantes = r.billes.map((b) => b.frequenceDepart);
    let notesAttendues = 0;
    for (const impact of r.impacts) {
      expect(impact.temps).toBeGreaterThan(0);
      expect(impact.temps).toBeLessThan(30);
      if (impact.genre === "paroi") {
        expect(impact.billes).toHaveLength(1);
        expect(impact.frequences).toHaveLength(1);
        expect(impact.notes).toHaveLength(1);
        const f = impact.frequences[0];
        expect(f).toBeGreaterThanOrEqual(FREQUENCE_BILLARD_MIN);
        expect(f).toBeLessThanOrEqual(FREQUENCE_BILLARD_MAX);
        expect(frequenceDeNoteMidi(impact.notes[0])).toBeCloseTo(f, 8);
        courantes[impact.billes[0]] = f;
        notesAttendues += 1;
      } else {
        expect(impact.billes).toHaveLength(2);
        expect(impact.frequences).toHaveLength(2);
        expect(impact.notes).toHaveLength(2);
        expect(impact.frequences[0]).toBeCloseTo(courantes[impact.billes[0]], 12);
        expect(impact.frequences[1]).toBeCloseTo(courantes[impact.billes[1]], 12);
        for (let k = 0; k < 2; k++) {
          expect(frequenceDeNoteMidi(impact.notes[k])).toBeCloseTo(impact.frequences[k], 8);
        }
        notesAttendues += 2;
      }
    }
    expect(r.sequence.duree).toBe(30);
    expect(r.sequence.notes).toHaveLength(notesAttendues);
    for (const impact of r.impacts.filter((i) => i.genre === "bille")) {
      const notes = r.sequence.notes.filter((n) => Math.abs(n.debut - impact.temps) < 1e-12);
      expect(notes.length).toBeGreaterThanOrEqual(2);
      const debut = impact.temps;
      for (const n of notes.slice(-2)) {
        expect(n.debut).toBe(debut);
        expect(n.fin).toBeCloseTo(Math.min(30, debut + DUREE_NOTE_BILLARD), 12);
      }
    }
  });

  it("fait s'entrechoquer deux billes et garde des vitesses et modes qui changent le résultat", () => {
    const deux = lancer(2, 1, 30);
    expect(deux.impacts.some((i) => i.genre === "bille")).toBe(true);
    const aleatoire = lancer(4, 7, 30, "aleatoire");
    const decroissante = lancer(4, 7, 30, "decroissante");
    const croissante = lancer(4, 7, 30, "croissante");
    expect(decroissante.sequence.notes).not.toEqual(aleatoire.sequence.notes);
    expect(croissante.sequence.notes).not.toEqual(aleatoire.sequence.notes);
    expect(decroissante.trajectoires).not.toEqual(croissante.trajectoires);
  });

  it("borne le nombre de billes, la durée et ramène un mode inconnu sur Aléatoire", () => {
    expect(normaliserNombreBilles(1)).toBe(2);
    expect(normaliserNombreBilles(11)).toBe(10);
    expect(normaliserNombreBilles(Number.NaN)).toBe(BILLES_BILLARD_DEFAUT);
    expect(normaliserDureeBillard(5)).toBe(DUREE_BILLARD_MIN);
    expect(normaliserDureeBillard(120)).toBe(DUREE_BILLARD_MAX);
    expect(normaliserModeVitesseBillard("Décroissante")).toBe("decroissante");
    expect(normaliserModeVitesseBillard("inconnu")).toBe("aleatoire");
    const court = lancer(1, 42, 1);
    expect(court.billes).toHaveLength(2);
    expect(court.sequence.duree).toBe(10);
    const long = lancer(99, 42, 999);
    expect(long.billes).toHaveLength(10);
    expect(long.sequence.duree).toBe(60);
  });

  it("produit un SVG SMIL avec une couleur et des points par bille", () => {
    const r = lancer(4, 42, 10);
    const svg = svgBillardSonore(r);
    expect(svg).toContain("<svg");
    expect(svg).toContain('dur="10.000s"');
    expect(svg.match(/class="billard-bille"/g)?.length).toBe(4);
    expect(svg.match(/attributeName="cx"/g)?.length).toBe(8);
    expect(svg.match(/keyTimes="/g)?.length).toBe(16);
    expect(svg).not.toContain("NaN");
    for (const b of r.billes) expect(svg).toContain(`fill="${b.couleur}"`);
  });
});

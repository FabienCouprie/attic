// audio/billard-sonore.test.ts — Les billes, leurs chocs, leurs fréquences et leur animation.
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { frequenceDeNoteMidi } from "./commun";
import { resoudre } from "./recouvrement-hauteur";
import {
  BILLES_BILLARD_DEFAUT, COULEURS_BILLARD, DUREE_BILLARD_MAX, DUREE_BILLARD_MIN,
  DUREE_NOTE_BILLARD, FREQUENCE_BILLARD_MAX, FREQUENCE_BILLARD_MIN, RAYON_BILLARD,
  canalDeBille, genererBillardSonore, normaliserDureeBillard, normaliserModeVitesseBillard,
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
    // Une note dure 120 ms, ou s'arrête au prochain impact de sa bille.
    const prochain = (bille: number, t: number) =>
      r.impacts.find((i) => i.temps > t && i.billes.includes(bille))?.temps ?? Infinity;
    for (const impact of r.impacts.filter((i) => i.genre === "bille")) {
      for (const [k, bille] of impact.billes.entries()) {
        const n = r.sequence.notes.find((m) => m.debut === impact.temps && m.voix === bille)!;
        expect(n.note).toBe(impact.notes[k]);
        expect(n.fin).toBeCloseTo(Math.min(30, impact.temps + DUREE_NOTE_BILLARD, prochain(bille, impact.temps)), 12);
      }
    }
  });

  // LES DEUX DÉFAUTS RELEVÉS LE 2026-12-20, sur le relevé qui les a comptés : quatre billes, dix secondes,
  // trois cents graines. Avant la correction, 262 impacts trouvaient encore la note précédente de leur
  // bille, et 60 chocs de deux billes au même demi-ton n'en faisaient entendre qu'une.
  const RELEVE = Array.from({ length: 300 }, (_, i) => lancer(4, i + 1, 10));

  it("ne fait sonner qu'une note par bille : la précédente s'arrête à l'impact suivant", () => {
    const traine: string[] = [];
    let coupees = 0;
    for (const [rang, r] of RELEVE.entries()) {
      for (const impact of r.impacts) for (const bille of impact.billes) {
        const encore = r.sequence.notes.filter((n) => n.voix === bille && n.debut < impact.temps && n.fin > impact.temps);
        if (encore.length) traine.push(`graine ${rang + 1}, bille ${bille}, ${impact.temps.toFixed(4)} s`);
      }
      for (const n of r.sequence.notes) if (n.fin < Math.min(10, n.debut + DUREE_NOTE_BILLARD) - 1e-12) coupees++;
    }
    expect(traine).toEqual([]);
    // Le cas est éprouvé en nombre : 805 notes sur 9 107 s'arrêtent avant leurs 120 ms.
    expect(coupees).toBeGreaterThan(700);
  });

  it("garde à chaque bille sa voix et son canal, si bien que le rendu ne fond ni ne raccourcit aucune note", () => {
    let fondues = 0, tronquees = 0, memeDemiTon = 0;
    for (const r of RELEVE) {
      // `sansRecouvrementDeHauteur`, que `rendreSequence` applique avant de jouer : ce qu'il change ne s'entend pas.
      const resolution = resoudre(r.sequence.notes);
      fondues += resolution.fondues;
      tronquees += resolution.tronquees;
      memeDemiTon += r.impacts.filter((i) => i.genre === "bille" && Math.round(i.notes[0]) === Math.round(i.notes[1])).length;
    }
    expect(memeDemiTon).toBeGreaterThan(50);
    expect({ fondues, tronquees }).toEqual({ fondues: 0, tronquees: 0 });
    for (const r of RELEVE) for (const n of r.sequence.notes) expect(n.canal).toBe(canalDeBille(n.voix!));
    expect(Array.from({ length: 10 }, (_, rang) => canalDeBille(rang))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 10]);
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

// audio/rebond-sonore.test.ts — Le rebond, ses vitesses, ses fréquences et son animation.
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { frequenceDeNoteMidi } from "./commun";
import { resoudre } from "./recouvrement-hauteur";
import {
  DUREE_NOTE_REBOND, DUREE_REBOND_MAX, DUREE_REBOND_MIN, FREQUENCE_REBOND_MAX,
  FREQUENCE_REBOND_MIN, RAYON_REBOND, genererRebondSonore, normaliserDureeRebond,
  normaliserModeVitesseRebond, svgRebondSonore,
} from "./rebond-sonore";

const lancer = (mode: "aleatoire" | "decroissante" | "croissante", graine = 42, duree = 30) =>
  genererRebondSonore({ duree, mode, aleatoire: creerAleatoire(graine) });

const mins = RAYON_REBOND;
const maxs = 100 - RAYON_REBOND;

describe("le rebond sonore", () => {
  it("est déterministe à graine égale, et change avec la graine", () => {
    const a = lancer("aleatoire", 7);
    const b = lancer("aleatoire", 7);
    const c = lancer("aleatoire", 8);
    expect(a).toEqual(b);
    expect(a.rebonds.map((r) => r.frequence)).not.toEqual(c.rebonds.map((r) => r.frequence));
    expect(a.trajectoire).not.toEqual(c.trajectoire);
  });

  it("part du centre, finit à la durée demandée et ne touche que les parois", () => {
    const r = lancer("aleatoire", 42, 30);
    expect(r.trajectoire[0]).toEqual({ temps: 0, x: 50, y: 50 });
    expect(r.trajectoire[r.trajectoire.length - 1].temps).toBe(30);
    expect(r.trajectoire).toHaveLength(r.rebonds.length + 2);
    expect(r.rebonds.length).toBeGreaterThan(3);
    for (let i = 0; i < r.rebonds.length; i++) {
      const rebond = r.rebonds[i];
      expect(rebond.temps).toBeGreaterThan(0);
      expect(rebond.temps).toBeLessThan(30);
      expect(rebond.x).toBeGreaterThanOrEqual(mins - 1e-9);
      expect(rebond.x).toBeLessThanOrEqual(maxs + 1e-9);
      expect(rebond.y).toBeGreaterThanOrEqual(mins - 1e-9);
      expect(rebond.y).toBeLessThanOrEqual(maxs + 1e-9);
      const surParoi =
        Math.abs(rebond.x - mins) < 1e-6 || Math.abs(rebond.x - maxs) < 1e-6
        || Math.abs(rebond.y - mins) < 1e-6 || Math.abs(rebond.y - maxs) < 1e-6;
      expect(surParoi, `rebond ${i} hors paroi`).toBe(true);
      if (i > 0) expect(rebond.temps).toBeGreaterThan(r.rebonds[i - 1].temps);
      expect(r.trajectoire[i + 1]).toEqual({ temps: rebond.temps, x: rebond.x, y: rebond.y });
    }
  });

  it("tire une fréquence dans la plage à chaque impact, et la porte sans arrondi dans la séquence", () => {
    const r = lancer("aleatoire", 42, 30);
    expect(r.sequence.duree).toBe(30);
    expect(r.sequence.notes).toHaveLength(r.rebonds.length);
    for (let i = 0; i < r.rebonds.length; i++) {
      const rebond = r.rebonds[i];
      const note = r.sequence.notes[i];
      expect(rebond.frequence).toBeGreaterThanOrEqual(FREQUENCE_REBOND_MIN);
      expect(rebond.frequence).toBeLessThanOrEqual(FREQUENCE_REBOND_MAX);
      expect(note.note).toBeCloseTo(rebond.note, 12);
      expect(frequenceDeNoteMidi(note.note)).toBeCloseTo(rebond.frequence, 9);
      expect(note.debut).toBe(rebond.temps);
      // 120 ms, ou jusqu'à l'impact suivant.
      const suivant = r.rebonds[i + 1]?.temps ?? Infinity;
      expect(note.fin).toBeCloseTo(Math.min(30, rebond.temps + DUREE_NOTE_REBOND, suivant), 12);
      expect(note.velocite).toBe(100);
    }
    expect(new Set(r.rebonds.map((rebond) => rebond.frequence)).size).toBeGreaterThan(1);
  });

  // LE DÉFAUT RELEVÉ LE 2026-12-20, sur le relevé qui l'a compté : trois cents graines, trente secondes,
  // après la résolution que le rendu applique. 167 notes sur 4 868 en Aléatoire, 730 sur 10 486 en
  // Croissante et 54 sur 2 571 en Décroissante commençaient sous la précédente, encore sonore à une
  // autre hauteur.
  it("ne fait sonner qu'une note à la fois : la précédente s'arrête à l'impact suivant", () => {
    const zero = () => ({ aleatoire: 0, croissante: 0, decroissante: 0 });
    const sous = zero(), tronqueesAuRendu = zero(), arretees = zero();
    for (const mode of ["aleatoire", "croissante", "decroissante"] as const) {
      for (let graine = 1; graine <= 300; graine++) {
        const r = lancer(mode, graine, 30);
        // `sansRecouvrementDeHauteur`, que `rendreSequence` applique avant de jouer : il ne doit plus
        // rien avoir à raccourcir.
        const { notes, tronquees } = resoudre(r.sequence.notes);
        tronqueesAuRendu[mode] += tronquees;
        expect(notes).toHaveLength(r.rebonds.length);
        for (let i = 1; i < notes.length; i++) if (notes[i].debut < notes[i - 1].fin) sous[mode]++;
        for (const n of notes) if (n.fin < Math.min(30, n.debut + DUREE_NOTE_REBOND) - 1e-12) arretees[mode]++;
      }
    }
    expect({ sous, tronqueesAuRendu }).toEqual({ sous: zero(), tronqueesAuRendu: zero() });
    // Le cas est éprouvé en nombre : 171, 755 et 55 notes s'arrêtent avant leurs 120 ms.
    expect(arretees.aleatoire).toBeGreaterThan(150);
    expect(arretees.croissante).toBeGreaterThan(700);
    expect(arretees.decroissante).toBeGreaterThan(50);
  });

  it("fait décroître la vitesse en mode Décroissante et croître en mode Croissante", () => {
    const bas = lancer("decroissante", 42, 60);
    const haut = lancer("croissante", 42, 60);
    const vitessesBas = bas.rebonds.map((r) => r.vitesse);
    const vitessesHaut = haut.rebonds.map((r) => r.vitesse);
    expect(vitessesBas.length).toBeGreaterThan(4);
    expect(vitessesHaut.length).toBeGreaterThan(4);
    for (let i = 1; i < vitessesBas.length; i++) expect(vitessesBas[i]).toBeLessThanOrEqual(vitessesBas[i - 1] + 1e-9);
    for (let i = 1; i < vitessesHaut.length; i++) expect(vitessesHaut[i]).toBeGreaterThanOrEqual(vitessesHaut[i - 1] - 1e-9);
    expect(Math.min(...vitessesBas)).toBeLessThan(vitessesBas[0]);
    expect(Math.max(...vitessesHaut)).toBeGreaterThan(vitessesHaut[0]);
    expect(Math.min(...vitessesHaut)).toBeGreaterThanOrEqual(24 - 1e-9);
  });

  it("tire de nouvelles vitesses en mode Aléatoire, dans leurs bornes", () => {
    const r = lancer("aleatoire", 42, 60);
    const vitesses = r.rebonds.map((rebond) => rebond.vitesse);
    expect(vitesses.length).toBeGreaterThan(4);
    for (const v of vitesses.slice(1)) {
      expect(v).toBeGreaterThanOrEqual(24 - 1e-9);
      expect(v).toBeLessThanOrEqual(56 + 1e-9);
    }
    expect(new Set(vitesses.slice(1).map((v) => v.toFixed(6))).size).toBeGreaterThan(1);
    // Le mode Aléatoire n'est pas une simple décroissance ni une simple croissance.
    const decroit = vitesses.every((v, i) => i === 0 || v <= vitesses[i - 1] + 1e-9);
    const croit = vitesses.every((v, i) => i === 0 || v >= vitesses[i - 1] - 1e-9);
    expect(decroit && croit).toBe(false);
  });

  it("borne la durée et ramène un mode inconnu sur Aléatoire", () => {
    expect(normaliserDureeRebond(5)).toBe(DUREE_REBOND_MIN);
    expect(normaliserDureeRebond(120)).toBe(DUREE_REBOND_MAX);
    expect(normaliserDureeRebond(Number.NaN)).toBe(30);
    expect(normaliserModeVitesseRebond("Décroissante")).toBe("decroissante");
    expect(normaliserModeVitesseRebond("Increasing")).toBe("croissante");
    expect(normaliserModeVitesseRebond("inconnu")).toBe("aleatoire");
    const court = lancer("aleatoire", 42, 1);
    expect(court.sequence.duree).toBe(10);
    const long = lancer("croissante", 42, 999);
    expect(long.sequence.duree).toBe(60);
    expect(long.rebonds.length).toBeLessThan(2000);
  });

  it("produit un SVG SMIL dont les points et les temps sont ceux de la trajectoire", () => {
    const r = lancer("decroissante", 42, 30);
    const svg = svgRebondSonore(r);
    expect(svg).toContain("<svg");
    expect(svg).toContain('attributeName="cx"');
    expect(svg).toContain('attributeName="cy"');
    expect(svg).toContain('dur="30.000s"');
    const keyTimes = /keyTimes="([^"]+)"/.exec(svg)?.[1].split(";") ?? [];
    const valeursX = /values="([^"]+)"/.exec(svg)?.[1].split(";") ?? [];
    expect(keyTimes).toHaveLength(r.trajectoire.length);
    expect(valeursX).toHaveLength(r.trajectoire.length);
    expect(Number(keyTimes[0])).toBe(0);
    expect(Number(keyTimes[keyTimes.length - 1])).toBe(1);
    for (let i = 1; i < keyTimes.length; i++) expect(Number(keyTimes[i])).toBeGreaterThan(Number(keyTimes[i - 1]));
    expect(svg.match(/fill-opacity="0.32"/g)?.length).toBe(r.rebonds.length);
  });
});

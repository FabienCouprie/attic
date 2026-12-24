// audio/batterie-synthetisee.test.ts — Le morceau rendu par la batterie synthétisée : les coups qui se
// coupent, la place de chaque frappe, le volume, l'expression et le panoramique du canal, la vélocité.
//
// DÉCISIONS 4, 5 ET 8 DU PLAN DE LA BATTERIE (Fabien, 2026-12-03) : le charley fermé et le charley au pied
// coupent l'ouvert, et quatre frappes jouées de deux façons chacune sa jumelle, sans clic ; chaque frappe a
// sa place dans un kit vu du public ; les contrôleurs et la vélocité suivent la loi du SoundFont.

import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import type { ChangementControleur, NoteMidi } from "./midi";
import { attenuationDesControleurs } from "./sf2-controleurs";
import { DECLINS, GROUPES, type Groupe, type ReglagesGroupe } from "./batterie-frappes";
import { type ReglagesBatterie, rendreBatterie } from "./batterie-synthetisee";

const SR = 44100;
const DEFAUT: ReglagesBatterie = {
  groupes: Object.fromEntries(GROUPES.map((g) => [g, { niveau: 0.8, accord: 0, declin: DECLINS[g] }])) as Record<Groupe, ReglagesGroupe>,
  glissement: 1.5, clic: 0.4, timbre: 0.55, largeur: 0.6, velocite: 1, volume: 0.8,
};
const coup = (note: number, debut: number, velocite = 127, canal = 9): NoteMidi => ({ note, velocite, debut, fin: debut + 0.05, canal });
const rendre = (notes: NoteMidi[], r: Partial<ReglagesBatterie> = {}, controleurs = new Map<number, ChangementControleur[]>()) =>
  rendreBatterie(notes, controleurs, { ...DEFAUT, ...r }, SR, creerAleatoire(3));
const efficace = (x: Float32Array, de: number, a: number) => {
  let s = 0;
  const i0 = Math.round(de * SR), i1 = Math.min(x.length, Math.round(a * SR));
  for (let i = i0; i < i1; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, i1 - i0));
};
const db = (a: number, b: number) => 20 * Math.log10(a / b);

describe("le morceau de la batterie synthétisée", () => {
  it("UN COUP SONNE JUSQU'AU BOUT DE SA FRAPPE, quelle que soit la durée de sa note", async () => {
    const bref = await rendre([{ ...coup(36, 0), fin: 0.01 }]), long = await rendre([{ ...coup(36, 0), fin: 3 }]);
    expect(Array.from(bref.gauche)).toEqual(Array.from(long.gauche));
  });

  it("LE CHARLEY FERMÉ ET LE CHARLEY AU PIED COUPENT L'OUVERT ; chaque frappe jouée de deux façons coupe sa jumelle ; rien d'autre ne se coupe", async () => {
    // L'ouvert seul sonne encore de 0,25 à 0,35 s ; coupé à 0,1 s, il s'est tu, et le coup qui le coupe aussi.
    const ouvert = efficace((await rendre([coup(46, 0)])).droite, 0.25, 0.35);
    expect(ouvert).toBeGreaterThan(1e-4);
    for (const coupant of [42, 44]) expect(efficace((await rendre([coup(46, 0), coup(coupant, 0.1)])).droite, 0.25, 0.35), `${coupant}`).toBeLessThan(ouvert / 1000);
    // Chaque paire : la longue coupée par la brève.
    for (const [longue, breve] of [[72, 71], [74, 73], [79, 78], [81, 80]]) {
      const seule = efficace((await rendre([coup(longue, 0)])).gauche, 0.25, 0.3);
      expect(seule, `${longue} seule`).toBeGreaterThan(1e-4);
      expect(efficace((await rendre([coup(longue, 0), coup(breve, 0.05)])).gauche, 0.25, 0.3), `${longue} coupée par ${breve}`).toBeLessThan(seule / 100);
    }
    // Le crash n'est coupé ni par la grosse caisse ni par un charley.
    const crash = await rendre([coup(49, 0)]), avec = await rendre([coup(49, 0), coup(36, 0.1), coup(42, 0.1)]);
    expect(efficace(avec.gauche, 1.5, 2) / efficace(crash.gauche, 1.5, 2)).toBeCloseTo(1, 2);
  });

  it("LA COUPURE SE FAIT SANS CLIC : la cuíca ouverte, coupée par l'étouffée, ne saute pas plus que sa propre onde", async () => {
    // Une onde de 400 à 650 Hz, en cloche : à sa crête, elle ne bouge que de 7 % de son amplitude d'un
    // échantillon au suivant ; coupée net, elle tomberait de toute son amplitude.
    const seule = (await rendre([coup(79, 0)], { largeur: 0 })).gauche;
    const coupee = (await rendre([coup(79, 0), coup(78, 0.15)], { largeur: 0 })).gauche;
    const saut = (x: Float32Array, de: number, a: number) => {
      let m = 0;
      for (let i = Math.round(de * SR); i < Math.round(a * SR); i++) m = Math.max(m, Math.abs(x[i + 1] - x[i]));
      return m;
    };
    expect(saut(coupee, 0.1, 0.149)).toBeCloseTo(saut(seule, 0.1, 0.149), 6);
    expect(saut(coupee, 0.149, 0.17)).toBeLessThanOrEqual(2 * saut(seule, 0.1, 0.149));
  });

  it("LA PLACE DE CHAQUE FRAPPE : grosse caisse et caisse claire au centre, charleys à droite, ride à gauche, tout au centre à largeur 0", async () => {
    const cote = async (note: number, largeur = 0.6) => {
      const r = await rendre([coup(note, 0)], { largeur });
      return db(efficace(r.droite, 0, 0.3), efficace(r.gauche, 0, 0.3));
    };
    expect(Math.abs(await cote(36))).toBeLessThan(0.01);
    expect(Math.abs(await cote(38))).toBeLessThan(0.01);
    expect(await cote(42)).toBeGreaterThan(2);
    expect(await cote(51)).toBeLessThan(-2);
    // Les toms, des aigus à droite aux graves à gauche.
    expect(await cote(50)).toBeGreaterThan(0);
    expect(await cote(41)).toBeLessThan(0);
    for (const n of [42, 51, 50, 41]) expect(Math.abs(await cote(n, 0)), `${n} à largeur 0`).toBeLessThan(0.01);
  });

  it("LE VOLUME, L'EXPRESSION ET LE PANORAMIQUE DU CANAL suivent la loi du rendu du SoundFont", async () => {
    const cc = (controleur: number, valeur: number) => new Map([[9, [{ instant: 0, controleur, valeur }]]]);
    const reference = efficace((await rendre([coup(36, 0)])).gauche, 0.05, 0.3);
    const volume = efficace((await rendre([coup(36, 0)], {}, cc(7, 64))).gauche, 0.05, 0.3);
    expect(volume / reference).toBeCloseTo(10 ** (-(attenuationDesControleurs(64, 127) - attenuationDesControleurs(100, 127)) / 200), 3);
    const expression = efficace((await rendre([coup(36, 0)], {}, cc(11, 90))).gauche, 0.05, 0.3);
    expect(expression / reference).toBeCloseTo(10 ** (-(attenuationDesControleurs(100, 90) - attenuationDesControleurs(100, 127)) / 200), 3);
    // La grosse caisse, au centre, va à mi-chemin vers la droite à 96 : les deux parts sont relevées sur
    // FluidSynth 2.6.3 (`sf2-panoramique-rendu.test.ts`). Le tom grave, placé à −0,5, les rend en miroir.
    const place = await rendre([coup(36, 0)], {}, cc(10, 96)), tom = await rendre([coup(41, 0)], { largeur: 1 });
    expect(efficace(place.droite, 0.05, 0.3) / efficace(place.gauche, 0.05, 0.3)).toBeCloseTo(0.923428 / 0.382321, 3);
    expect(efficace(tom.gauche, 0.05, 0.3) / efficace(tom.droite, 0.05, 0.3)).toBeCloseTo(0.923428 / 0.382321, 3);
    expect(efficace((await rendre([coup(36, 0)], {}, cc(10, 0))).droite, 0.05, 0.3)).toBe(0);
  });

  it("LA VÉLOCITÉ SUIT LA LOI DU SOUNDFONT dans la part qu'on lui donne : −11,9 dB à 64, la moitié à 50 %, rien à 0 %", async () => {
    const niveau = async (velocite: number, part: number) => efficace((await rendre([coup(36, 0, velocite)], { velocite: part })).gauche, 0.05, 0.3);
    // FluidSynth, table de `fluid_concave.cpp` × 960 : 119,05 centibels à la vélocité 64.
    expect(db(await niveau(64, 1), await niveau(127, 1))).toBeCloseTo(-11.905, 2);
    expect(db(await niveau(64, 0.5), await niveau(127, 0.5))).toBeCloseTo(-5.952, 2);
    expect(db(await niveau(64, 0), await niveau(127, 0))).toBeCloseTo(0, 6);
  });

  it("LES NIVEAUX DES GROUPES ET LE VOLUME : un groupe à 0 se tait, le volume moitié retranche 6 dB", async () => {
    const kit = [coup(36, 0), coup(42, 0)];
    const sansCharleys = await rendre(kit, { groupes: { ...DEFAUT.groupes, charleys: { ...DEFAUT.groupes.charleys, niveau: 0 } } });
    expect(Array.from(sansCharleys.gauche)).toEqual(Array.from((await rendre([coup(36, 0)])).gauche));
    expect(db(efficace((await rendre(kit, { volume: 0.4 })).gauche, 0, 0.3), efficace((await rendre(kit)).gauche, 0, 0.3))).toBeCloseTo(-6.02, 2);
  });

  it("SEULES LES NOTES DU CANAL 10 DE 35 À 81 SONNENT, et celles qui en sortent se comptent", async () => {
    const r = await rendre([coup(36, 0), coup(36, 0.5, 127, 0), coup(30, 1), coup(90, 1.2)]);
    expect([r.jouees, r.horsDuKit]).toEqual([1, 2]);
    expect(r.gauche.length).toBeLessThan(SR);
  });
});

// audio/compositeur-modes.test.ts — Sous chaque mode du compositeur, chaque note des voix à hauteur est
// une note du mode, sur la tonique dite, et la tonalité transpose le morceau entier.
//
// LE GARDE DES GAMMES TENUES (`docs/gammes-tenues-tous.test.ts`) relève le réglage « Mode » de
// « Composer à la SoundHelix » comme un réglage de gamme, et son banc ne sait pas le juger : le nœud ne
// rend qu'une Lecture, et le graphe qui joue ne se pose qu'après. Ce garde le tient à sa place, et c'est
// ce que `TENUS_AILLEURS` déclare : il joue le graphe posé, nœud par nœud jusqu'au mélangeur, sous chacun
// des huit modes, en mi bémol et en mi comme le banc, et lit chaque note avec la transposition du
// mélangeur.
//
// L'HARMONIE SIMPLE, parce qu'elle seule promet le mode : une harmonie riche ou tendue emprunte des accords
// hors de la gamme, et le dit dans la notice. LE MINEUR HARMONIQUE A SA RÈGLE, écrite dans la notice : ses
// accords donnent la dominante majeure, et la mélodie, qui marche sur la gamme naturelle hors des notes
// de l'accord, peut jouer le septième degré naturel aussi.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange, notesDuRole } from "./compositeur-jeu";
import { MODES, type Mode } from "./compositeur-styles";
import { degresDeGamme } from "./gammes";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

/** Les voix à hauteur que le garde lit : toutes, sauf la batterie, les percussions et le contrechant tiré. */
const VOIX = ["melodie", "accomp", "arpege", "nappe", "basse"] as const;

/** Le morceau joué sous un mode et une tonique : les hauteurs entendues de chaque voix, et la transposition. */
async function jouer(mode: Mode, tonique: number) {
  const presences = Object.fromEntries(["melodie", "contre", "accomp", "arpege", "nappe", "basse", "batterie", "percussions"]
    .map((r) => [r, { presence: (VOIX as readonly string[]).includes(r) ? "presente" : "absente" }]));
  const c = composer(retoucher(reglagesDuStyle("techno", 5), { mode, tonalite: tonique, harmonie: "simple" }, presences));
  const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
  const jeu = await jouerJusquAuMelange(g, fiches);
  expect(jeu.fautes, `${mode} sur ${tonique}`).toEqual([]);
  // UNE VOIX AU SYNTHÉ porte la tonalité dans sa propre « Transposition » (décision 7 du plan du synthé,
  // 2026-12-02) ; les autres la prennent au mélangeur, après le nœud dont les notes se lisent ici.
  const hauteurs = Object.fromEntries(await Promise.all(VOIX.map(async (v) => {
    const decalage = g.synthes.some((s) => s.role === v) ? 0 : g.transposition;
    return [v, (await notesDuRole(jeu, g, v)).map((n) => n.hauteur + decalage)] as const;
  })));
  return { hauteurs, transposition: g.transposition };
}

const classe = (h: number, tonique: number) => (((h - tonique) % 12) + 12) % 12;

describe("chaque mode, en mi bémol et en mi", () => {
  for (const mode of MODES) {
    it(`${mode} : chaque note de chaque voix est du mode sur sa tonique, et la tonalité transpose`, async () => {
      const permis = new Set(degresDeGamme(mode));
      // LA MÉLODIE DU MINEUR HARMONIQUE marche aussi sur le septième degré naturel, hors de l'accord.
      const permisMelodie = mode === "mineur-harmonique" ? new Set([...permis, 10]) : permis;
      const parTonique = [];
      for (const tonique of [3, 4]) {
        const { hauteurs, transposition } = await jouer(mode, tonique);
        for (const v of VOIX) {
          expect(hauteurs[v].length, `${mode} sur ${tonique} : « ${v} » ne joue rien`).toBeGreaterThan(0);
          const hors = hauteurs[v].filter((h) => !(v === "melodie" ? permisMelodie : permis).has(classe(h, tonique)));
          expect([...new Set(hors)], `${mode} sur ${tonique} : « ${v} » joue hors du mode`).toEqual([]);
        }
        parTonique.push({ hauteurs, transposition });
      }
      // LA TONALITÉ TRANSPOSE LE MORCEAU ENTIER : d'une tonique à la suivante, chaque note monte d'un
      // demi-tons à l'octave près, la transposition se ramenant entre −6 et +5.
      const ecart = ((parTonique[1].transposition - parTonique[0].transposition) % 12 + 12) % 12;
      expect(ecart).toBe(1);
      for (const v of VOIX) expect(parTonique[1].hauteurs[v].map((h) => classe(h, 1))).toEqual(parTonique[0].hauteurs[v].map((h) => classe(h, 0)));
    }, 120_000);
  }
});

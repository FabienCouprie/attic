// audio/compositeur-voix.test.ts — Les voix qu'un morceau de chaque style JOUE par défaut.
//
// Décision F3 du 2026-12-01 : les exemples officiels de SoundHelix « Piano » et « Popcorn » ont huit et dix
// voix, dont une nappe et un arpège qui vont et viennent ; nos styles en avaient de quatre à sept, cinq en
// moyenne. La nappe et l'arpège que le style écrivait sans les faire jouer passent en « discrète » (part
// de 10 à 30 % des sections), avec l'instrument qu'il leur donnait déjà : de cinq à huit voix, 6,6 en
// moyenne. Mesuré sur 16 styles et 4 graines à 128 mesures : 4,28 voix actives au milieu du morceau
// au lieu de 3,98.
//
// LE GARDE JOUE CHAQUE STYLE JUSQU'AU MÉLANGEUR et lit, dans les notes de chaque rôle, ceux qui jouent :
// une voix posée que la matrice tairait tout le morceau tombe ici. Les voix attendues sont écrites ici,
// et non lues dans les fichiers de style.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange, notesDuRole } from "./compositeur-jeu";
import { STYLES } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

const DECIDEES: Readonly<Record<string, string>> = {
  tango: "melodie contre accomp arpege nappe basse",
  valse: "melodie contre accomp arpege nappe basse batterie",
  bossa: "melodie accomp arpege nappe basse batterie percussions",
  marche: "melodie contre accomp arpege nappe basse batterie",
  techno: "melodie accomp arpege nappe basse batterie percussions",
  ballade: "melodie arpege nappe basse batterie",
  rock: "melodie accomp arpege nappe basse batterie",
  reggae: "melodie accomp arpege nappe basse batterie",
  jazz: "melodie contre accomp arpege nappe basse batterie",
  blues: "melodie accomp arpege nappe basse batterie",
  funk: "melodie accomp arpege nappe basse batterie percussions",
  samba: "melodie accomp arpege nappe basse batterie percussions",
  salsa: "melodie contre accomp arpege nappe basse batterie percussions",
  country: "melodie contre accomp arpege nappe basse batterie",
  musette: "melodie accomp arpege nappe basse batterie",
  rumba: "melodie accomp arpege nappe basse batterie percussions",
  // LES STYLES ÉLECTRONIQUES (décision E1, 2026-12-01) : l'ambient n'a ni accords plaqués, ni batterie.
  electropop: "melodie accomp arpege nappe basse batterie percussions",
  house: "melodie accomp arpege nappe basse batterie percussions",
  trance: "melodie accomp arpege nappe basse batterie",
  ambient: "melodie arpege nappe basse",
};

describe("les voix que chaque style joue", () => {
  it("LES VINGT STYLES SONT DANS LA TABLE", () => {
    expect(STYLES.map((s) => s.id).sort()).toEqual(Object.keys(DECIDEES).sort());
  });

  it("CHAQUE VOIX DÉCIDÉE JOUE, ET AUCUNE AUTRE : la nappe et l'arpège compris, sur deux graines", async () => {
    const jouees: Record<string, string> = {};
    for (const s of STYLES) for (const graine of [1, 2]) {
      const c = composer(retoucher(reglagesDuStyle(s.id, graine), { longueur: "courte" }));
      const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
      const jeu = await jouerJusquAuMelange(g, fiches);
      expect(jeu.fautes, `${s.id}, graine ${graine}`).toEqual([]);
      const roles: string[] = [];
      for (const v of g.voix) if ((await notesDuRole(jeu, g, v.role)).length > 0) roles.push(v.role);
      jouees[`${s.id} ${graine}`] = roles.join(" ");
    }
    expect(jouees).toEqual(Object.fromEntries(STYLES.flatMap((s) => [1, 2].map((graine) => [`${s.id} ${graine}`, DECIDEES[s.id]]))));
  }, 300_000);
});

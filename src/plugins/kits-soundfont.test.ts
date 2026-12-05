// plugins/kits-soundfont.test.ts — Les deux nœuds qui offrent un kit de la banque 128 l'offrent depuis une
// seule liste, `audio/kits-soundfont.ts`, et l'écran n'en a pas changé.
//
// POURQUOI CE TEST, le 2026-12-05, sur l'ordre de Fabien de réunir les deux copies : « Batterie à motifs »
// et « Composer à la SoundHelix » portaient chacune la sienne. Le premier cas tient l'invariant qu'il voulait,
// un kit ajouté à la liste se retrouve dans les deux nœuds. Le second tient la promesse du changement :
// aucun libellé, aucun identifiant, aucun ordre n'a bougé, ce qui garde les graphes enregistrés.
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { KITS_SOUNDFONT } from "../audio/kits-soundfont";
import { fiches as fichesBatterie } from "./batterie-soundhelix";
import { fiches as fichesCompositeur } from "./compositeur-soundhelix";
import { nomsDeVoix } from "./compositeur-reglages";

const parametre = (fiches: readonly { id: string; parametres: readonly ParametreDef[] }[], id: string, nom: string) => {
  const p = fiches.find((f) => f.id === id)?.parametres.find((q) => q.nom === nom);
  if (!p) throw new Error(`${id} n'a pas de réglage « ${nom} »`);
  return p;
};

/** Les kits qu'offre un réglage, en triplets (identifiant, français, anglais), dans son ordre. */
const kitsOfferts = (p: ParametreDef) => (p.optionIds ?? []).map((id, i) => [id, p.options?.[i], p.optionsEn?.[i]]);

describe("les kits de la banque 128", () => {
  it("LES DEUX NŒUDS OFFRENT LA MÊME LISTE, celle d'audio/kits-soundfont.ts", () => {
    const attendus = KITS_SOUNDFONT.map((k) => [String(k.programme), k.fr, k.en]);
    expect(kitsOfferts(parametre(fichesBatterie, "batterie-motifs", "Kit"))).toEqual(attendus);
    // La batterie du compositeur offre « Du style » en tête, puis les kits, puis la batterie synthétisée.
    const compositeur = kitsOfferts(parametre(fichesCompositeur, "composer-soundhelix", nomsDeVoix("batterie").instrument));
    expect(compositeur.slice(1, 1 + attendus.length)).toEqual(attendus);
    expect(compositeur[1 + attendus.length]?.[0]).toMatch(/^synthetisee-/);
  });

  it("AUCUN KIT NE CHANGE DE LIBELLÉ, D'IDENTIFIANT NI DE PLACE, ce que les deux copies offraient", () => {
    expect(KITS_SOUNDFONT.map((k) => [k.programme, k.fr, k.en])).toEqual([
      [0, "Standard", "Standard"], [8, "Pièce", "Room"], [16, "Puissance", "Power"], [24, "Électronique", "Electronic"],
      [25, "TR-808", "TR-808"], [32, "Jazz", "Jazz"], [40, "Balais", "Brush"], [48, "Orchestre", "Orchestra"],
      [64, "Kit Attic", "Attic kit"],
    ]);
  });
});

// audio/compositeur-gamme-melodie.test.ts — « Gamme de la mélodie » de « Composer à la SoundHelix » : la
// gamme posée sur le centre du mode, que la mélodie du graphe posé joue.
//
// LE GARDE DES GAMMES TENUES (`docs/gammes-tenues-tous.test.ts`) relève ce réglage comme un réglage de
// gamme, et son banc ne sait pas le juger : le nœud ne rend qu'une Lecture, et le graphe qui joue ne se
// pose qu'après. Ce garde le tient à sa place, comme `compositeur-modes.test.ts` tient le « Mode », et
// c'est ce que `TENUS_AILLEURS` déclare : il joue la mélodie du graphe posé sous chaque gamme offerte, et
// lit chaque note.
//
// CE QUI SE JUGE (décision 4 de Fabien du 2026-11-30). Seuls les pas sur la gamme la suivent : les pas
// sur les notes de l'accord et la première note de chaque mélodie restent des notes de l'accord. Sous
// l'harmonie simple, qui ne sort pas du mode (`compositeur-modes.test.ts`), une note de la mélodie est
// donc de la gamme posée sur le centre du mode, ou des notes blanches. Et la gamme agit : la mélodie
// change sous toute gamme dont les notes, posées sur le centre, ne sont pas les notes blanches, et reste
// la même sous les autres.
//
// LA DÉCISION 3 (« choix 1 ») : « Du mode » n'écrit rien, et aucun morceau ne change.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerVers, notesDuRole } from "./compositeur-jeu";
import { CENTRES, MODES, type Mode, ROLES } from "./compositeur-styles";
import { GAMMES, degresDeGamme } from "./gammes";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

const BLANCHES = new Set([0, 2, 4, 5, 7, 9, 11]);
const classe = (h: number) => ((h % 12) + 12) % 12;
/** Les classes d'une gamme posée sur une tonique. */
const classesDe = (gamme: string, tonique: number) => new Set(degresDeGamme(gamme).map((d) => classe(d + tonique)));

/** Ce que la composition pose sur la mélodie de « Gamme » et de « Tonique », toutes cibles confondues. */
const poseesDeGamme = (r: ReglagesComposition) =>
  composer(r).lecture.affectations.filter((a) => a.reglage === "Gamme" || a.reglage === "Tonique")
    .map((a) => `${a.cible}.${a.reglage}=${a.valeur}`);

/** La mélodie seule, et l'accompagnement pour que la matrice ait deux lignes ; l'harmonie simple. */
function reglages(mode: Mode, gammeMelodie: string, graine = 5): ReglagesComposition {
  const presences = Object.fromEntries(ROLES.map((r) => [r, { presence: r === "melodie" || r === "accomp" ? "presente" : "absente" }]));
  return retoucher(reglagesDuStyle("techno", graine), { mode, harmonie: "simple", gammeMelodie }, presences);
}

/** Les hauteurs que la mélodie du graphe posé joue, avant la tonalité, qui reste au centre du mode. */
async function melodie(mode: Mode, gammeMelodie: string, graine = 5): Promise<number[]> {
  const c = composer(reglages(mode, gammeMelodie, graine));
  const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
  const jeu = await jouerVers(g, fiches, ["melodie"]);
  expect(jeu.fautes, `${gammeMelodie} en ${mode}`).toEqual([]);
  return (await notesDuRole(jeu, g, "melodie")).map((n) => n.hauteur);
}

describe("ce que « Gamme de la mélodie » pose", () => {
  it("« DU MODE » N'ÉCRIT RIEN : la composition est celle d'avant le réglage, sous chaque style", () => {
    for (const style of ["tango", "blues", "techno", "valse"]) {
      const avant: ReglagesComposition = { ...reglagesDuStyle(style, 3), gammeMelodie: undefined };
      const apres = retoucher(reglagesDuStyle(style, 3), { gammeMelodie: "mode" });
      expect(composer(apres).lecture, style).toEqual(composer(avant).lecture);
      expect(poseesDeGamme(apres), style).toEqual([]);
    }
  });

  it("une gamme choisie se pose sur la mélodie, sur le centre de chacun des huit modes", () => {
    for (const mode of MODES) {
      expect(poseesDeGamme(retoucher(reglagesDuStyle("blues", 3), { mode, gammeMelodie: "blues" })), mode)
        .toEqual(["melodie.Gamme=blues", `melodie.Tonique=${CENTRES[mode]}`]);
    }
  });

  it("le centre est celui du mode joué, celui du style sous « Du style » : sol pour le mixolydien du blues", () => {
    expect(poseesDeGamme(retoucher(reglagesDuStyle("blues", 3), { gammeMelodie: "pentatonique-mineure" })))
      .toEqual(["melodie.Gamme=pentatonique-mineure", "melodie.Tonique=7"]);
  });

  it("une mélodie absente ne reçoit rien", () => {
    const r = retoucher(reglagesDuStyle("blues", 3), { gammeMelodie: "blues" }, { melodie: { presence: "absente" } });
    expect(poseesDeGamme(r)).toEqual([]);
  });

  it("le graphe posé porte la gamme et la tonique sur le nœud de la mélodie, sous leur forme canonique", () => {
    const c = composer(reglages("dorien", "blues"));
    const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
    const n = g.noeuds.find((x) => x.cle === "melodie")!;
    expect(n.ficheId).toBe("melodie-harmonie");
    expect(n.parametres).toMatchObject({ Gamme: "blues", Tonique: "2" });
    expect(g.ecarts).toEqual([]);
  });
});

/**
 * LES GRAINES ESSAYÉES, la première d'abord. Une marche ne passe pas partout : sous la graine 5, la mélodie
 * ne fait aucun pas qui tombe sur le si, et le dorien sur sol, qui ne change que lui en si bémol, la
 * rendait identique (relevé du 2026-12-07). Une gamme agit si la mélodie change sous l'une d'elles.
 */
const GRAINES = [5, 1, 2, 3, 4, 6, 7, 8] as const;

describe("la mélodie jouée sous chaque gamme, en mixolydien centré sur sol", () => {
  it("chaque note est de la gamme posée sur sol ou des notes blanches, et la mélodie change dès que la gamme n'est pas les notes blanches", async () => {
    const bases = new Map<number, number[]>();
    const base = async (graine: number) => {
      if (!bases.has(graine)) {
        const notes = await melodie("mixolydien", "mode", graine);
        expect(notes.length, `graine ${graine}`).toBeGreaterThan(50);
        expect([...new Set(notes.map(classe).filter((h) => !BLANCHES.has(h)))], `« Du mode » sort des notes blanches, graine ${graine}`).toEqual([]);
        bases.set(graine, notes);
      }
      return bases.get(graine)!;
    };
    const pareilles: string[] = [];
    for (const g of GAMMES) {
      const permis = classesDe(g.id, 7);
      const blanche = permis.size === BLANCHES.size && [...permis].every((h) => BLANCHES.has(h));
      let change = false;
      for (const graine of blanche ? GRAINES.slice(0, 2) : GRAINES) {
        const notes = await melodie("mixolydien", g.id, graine);
        const hors = [...new Set(notes.map(classe).filter((h) => !permis.has(h) && !BLANCHES.has(h)))];
        expect(hors, `${g.id}, graine ${graine} : notes ni de la gamme sur sol, ni blanches`).toEqual([]);
        if (blanche) expect(notes, `${g.id}, graine ${graine} : ses notes sur sol sont les blanches, la mélodie doit rester la même`).toEqual(await base(graine));
        else if (JSON.stringify(notes) !== JSON.stringify(await base(graine))) { change = true; break; }
      }
      if (blanche) pareilles.push(g.id);
      else expect(change, `${g.id} : la mélodie n'a changé sous aucune graine`).toBe(true);
    }
    // LE TÉMOIN DE L'INSTRUMENT : sur sol, seul le mixolydien a les notes blanches pour notes.
    expect(pareilles).toEqual(["mixolydien"]);
  }, 300_000);

  it("BLUES : la mélodie joue les deux notes bleues, si bémol et ré bémol, que « Du mode » ne joue jamais", async () => {
    const bleues = (await melodie("mixolydien", "blues")).map(classe);
    expect(bleues).toContain(10);
    expect(bleues).toContain(1);
  }, 60_000);
});

describe("une autre tonique : le dorien, centré sur ré", () => {
  it("sous Blues, chaque note est du blues sur ré ou des notes blanches, et le la bémol paraît", async () => {
    const notes = (await melodie("dorien", "blues")).map(classe);
    const permis = classesDe("blues", 2);
    expect([...new Set(notes.filter((h) => !permis.has(h) && !BLANCHES.has(h)))]).toEqual([]);
    expect(notes).toContain(8);
  }, 60_000);
});

// audio/compositeur-place.test.ts — Chaque voix du compositeur arrive au mélangeur à sa place.
//
// Décisions de Fabien du 2026-11-30 : le placement des voix passe par le MIDI, par un « Panoramique
// MIDI » posé au bout de la chaîne de chaque voix, juste avant le mélangeur ; on le garde ou on le
// retire. LE GARDE LIT LE CONTRÔLEUR 10 DANS LE FICHIER DU MÉLANGEUR, canal par canal, pour les seize
// styles : c'est là que le rendu le lit, et un panoramique perdu en route ne s'y trouverait pas. UNE VOIX
// AU SYNTHÉ (décision 7 du plan du synthé, 2026-12-02) va de sa place à son groove, puis à son synthé,
// qui lit le contrôleur 10 : elle se lit au bout de sa place.

import { describe, expect, it } from "vitest";
import { parseMidi } from "midi-file";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange } from "./compositeur-jeu";
import { SORTES } from "./compositeur-roles";
import { COMMUNS, type Role, STYLES } from "./compositeur-styles";
import { valeurDePanoramique } from "./panoramique-midi";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

/** Les panoramiques d'un fichier, par canal joué : toutes les valeurs écrites sur lui. */
async function panoramiques(v: unknown): Promise<Map<number, number[]>> {
  const m = parseMidi(new Uint8Array(await (v as File).arrayBuffer()));
  const joues = new Set(m.tracks.flat().flatMap((e) => (e.type === "noteOn" && e.velocity > 0 ? [e.channel] : [])));
  const parCanal = new Map<number, number[]>([...joues].map((c) => [c, []]));
  for (const e of m.tracks.flat()) if (e.type === "controller" && e.controllerType === 10) parCanal.get(e.channel)?.push(e.value);
  return parCanal;
}

/** La position que le style donne au rôle, ou celle de la table commune. */
const positionDe = (style: (typeof STYLES)[number], role: Role) =>
  Number(style.voix[role]?.reglages?.["place.Position"] ?? COMMUNS.roles[role].reglages["place.Position"]);

describe("chaque voix arrive au mélangeur à sa place", () => {
  for (const s of STYLES) {
    it(`${s.id} : un panoramique au bout de chaque voix, et sa valeur sur son canal au mélangeur`, async () => {
      const c = composer(reglagesDuStyle(s.id, 7));
      const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
      expect(g.ecarts, s.id).toEqual([]);
      const attendus = new Map<number, number>();
      const auSynthe = new Map<string, number>();
      const parMidi = g.voix.filter((v) => !g.synthes.some((x) => x.role === v.role));
      g.voix.forEach(({ role, sorte }) => {
        const place = g.noeuds.find((n) => n.cle === `${role}.place`);
        expect(place?.ficheId, `${s.id} « ${role} »`).toBe("panoramique-midi");
        expect(place?.parametres["Position"], `${s.id} « ${role} »`).toBe(positionDe(s, role as Role));
        const valeur = valeurDePanoramique(positionDe(s, role as Role));
        if (g.synthes.some((x) => x.role === role)) {
          expect(g.aretes, `${s.id} « ${role} »`).toContainEqual({ de: `${role}.place`, sortie: 0, vers: `${role}.groove`, entree: 0 });
          auSynthe.set(role, valeur);
          return;
        }
        const i = parMidi.findIndex((v) => v.role === role);
        expect(g.aretes, `${s.id} « ${role} »`).toContainEqual({ de: `${role}.place`, sortie: 0, vers: "melange", entree: i });
        // LE MÉLANGEUR, EN « AUTOMATIQUE », met l'entrée k sur le canal k et laisse le canal 10 aux percussions.
        attendus.set(SORTES[sorte].percussions ? 9 : i, valeur);
      });
      const jeu = await jouerJusquAuMelange(g, fiches);
      expect(jeu.fautes, s.id).toEqual([]);
      const lus = parMidi.length > 0 ? await panoramiques(jeu.valeurs.get("melange")?.[0]) : new Map<number, number[]>();
      expect([...lus.keys()].sort((a, b) => a - b), s.id).toEqual([...attendus.keys()].sort((a, b) => a - b));
      for (const [canal, valeur] of attendus) {
        expect(lus.get(canal)?.length, `${s.id} canal ${canal + 1}`).toBeGreaterThan(0);
        expect(new Set(lus.get(canal)), `${s.id} canal ${canal + 1}`).toEqual(new Set([valeur]));
      }
      // UNE VOIX AU SYNTHÉ porte sa place sur le canal où sa voix la joue : le canal 1, ou le canal 10 pour une
      // batterie ou des percussions sur la batterie synthétisée.
      for (const [role, valeur] of auSynthe) {
        const canal = role === "batterie" || role === "percussions" ? 9 : 0;
        const sienne = await panoramiques(jeu.valeurs.get(`${role}.place`)?.[0]);
        expect([...sienne.keys()], `${s.id} « ${role} »`).toEqual([canal]);
        expect(new Set(sienne.get(canal)), `${s.id} « ${role} »`).toEqual(new Set([valeur]));
      }
    }, 120_000);
  }

  it("UNE VOIX JOUÉE PAR UN SON N'A PAS DE PANORAMIQUE : son sampler ne le lit pas", () => {
    const c = composer(retoucher(reglagesDuStyle("tango", 7), {}, { melodie: { instrument: "son1" } }));
    const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [1], { graineDe: c.graineDe });
    expect(g.sons.map((v) => v.role)).toEqual(["melodie"]);
    expect(g.noeuds.some((n) => n.cle === "melodie.place")).toBe(false);
    expect(g.aretes).toContainEqual(expect.objectContaining({ de: "melodie", vers: "melange" }));
    expect(g.voix.filter((v) => v.role !== "melodie").every(({ role }) => g.noeuds.some((n) => n.cle === `${role}.place`))).toBe(true);
  });
});

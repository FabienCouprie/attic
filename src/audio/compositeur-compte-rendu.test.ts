// audio/compositeur-compte-rendu.test.ts — La Lecture dit le style, chaque réglage posé, ce qui s'est
// déduit, les écarts et les voix ; le message compte juste, dans les deux langues ; la demande au
// moteur garde le graphe bâti, et sa signature ne dépend que de lui.
//
// LOT L2 DU 2026-11-29 : la Lecture ne dit plus les mots lus d'une phrase, la grille de texte étant
// retirée, mais ce que la composition a posé.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { A_DROITE_DU_DEMANDEUR, versDemande } from "./compositeur-ecriture";
import { ecrireLecture, messageDeLecture } from "./compositeur-compte-rendu";
import type { Role } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };
function composerEtBatir(style: string, globaux: Partial<ReglagesComposition> = {}, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}, graine = 7) {
  const c = composer(retoucher(reglagesDuStyle(style, graine), globaux, voix));
  return { c, g: batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe }) };
}

describe("la Lecture", () => {
  it("dit le style et la graine, puis chaque réglage posé, une valeur sur plusieurs lignes sous son nom", () => {
    const { c, g } = composerEtBatir("tango");
    const texte = ecrireLecture(c, g, "fr");
    expect(texte).toMatch(/^# ─── Composition ───\n# Tango · graine 7$/m);
    expect(texte).toMatch(/^harmonie\.Tempo = 126$/m);
    expect(texte).toMatch(/^melodie\.Instrument = 23$/m);
    const accords = c.lecture.affectations.find((a) => a.reglage === "Motifs d'accords")!.valeur;
    expect(accords).toContain("\n");
    expect(texte).toContain(`harmonie.Motifs d'accords =\n${accords.split("\n").map((l) => `  ${l}`).join("\n")}`);
  });

  it("dit ce qui s'est déduit, en commentaire, et un réglage écrit puis borné", () => {
    const { c, g } = composerEtBatir("ballade");
    const texte = ecrireLecture(c, g, "fr");
    expect(texte).toMatch(/^# matrice\.Voix =\n# {3}melodie /m);
    // LA BALLADE A CINQ VOIX (le tango en a six depuis la décision F3) : la matrice les borne, et le dit.
    expect(g.deduits).toContainEqual({ cle: "matrice", reglage: "Voix actives max", valeur: 5 });
  });

  it("dit les écarts de la composition et ceux du graphe, et le tableau des voix", () => {
    const { c, g } = composerEtBatir("tango", { mode: "dorien", tonalite: 7 });
    const texte = ecrireLecture(c, g, "fr");
    expect(texte).toMatch(/^# Tango n'a pas de banque en dorien : la banque commune sert$/m);
    expect(texte).toMatch(/^# rôle +genre +nœud +instrument +transposition$/m);
    // AU RYTHME DU STYLE, la mélodie tire le sien par fragments (décision F4) : c'est son genre.
    expect(texte).toMatch(/^# melodie +melodie-fragments +melodie-harmonie +23 +5$/m);
    const techno = composerEtBatir("techno");
    // LA BATTERIE DE LA TECHNO JOUE SUR LA BATTERIE SYNTHÉTISÉE, au 909 (décision 7 du plan de la batterie) ;
    // une batterie ne se transpose pas.
    expect(ecrireLecture(techno.c, techno.g, "fr")).toMatch(/^# batterie +batterie +batterie-motifs +synthé 909 +—$/m);
  });

  it("en anglais, les titres sont anglais", () => {
    const { c, g } = composerEtBatir("tango");
    const texte = ecrireLecture(c, g, "en");
    expect(texte).toContain("# ─── Settings set ───");
    expect(texte).toContain("# ─── Derived settings ───");
    expect(texte).toMatch(/^# Tango · seed 7$/m);
    expect(texte).not.toMatch(/Réglages|Écarts|graine/);
  });
});

describe("le message", () => {
  it("dit le style, la graine, les voix, les nœuds et les câbles, dans les deux langues", () => {
    const { c, g } = composerEtBatir("tango");
    expect(messageDeLecture(c, g, "fr")).toBe(`Tango · graine 7 · 6 voix · ${g.noeuds.length} nœuds, ${g.aretes.length} câbles demandés`);
    expect(messageDeLecture(c, g, "en")).toBe(`Tango · seed 7 · 6 voices · ${g.noeuds.length} nodes, ${g.aretes.length} cables requested`);
  });

  it("tait ce qui vaut zéro, et compte les écarts de la composition avec ceux du graphe", () => {
    const { c, g } = composerEtBatir("tango", { mode: "dorien", mesure: "3/4" });
    expect(messageDeLecture(c, g, "fr")).toContain(" · 2 écarts · ");
    expect(messageDeLecture(c, g, "en")).toContain(" · 2 deviations · ");
  });

  // LA NOTICE LE PROMETTAIT, et « 1 écart » ne disait pas lequel (relevé de Fabien du 2026-12-21).
  it("dit en clair une mesure refusée, et elle seule parmi les écarts", () => {
    const { c, g } = composerEtBatir("tango", { mode: "dorien", mesure: "3/4" });
    expect(messageDeLecture(c, g, "fr")).toContain(" · 2 écarts · Tango n'a pas de motifs en 3/4 : il garde 4/4 · ");
    expect(messageDeLecture(c, g, "en")).toContain(" · 2 deviations · Tango has no patterns in 3/4: it keeps 4/4 · ");
    const dorien = composerEtBatir("tango", { mode: "dorien" });
    expect(messageDeLecture(dorien.c, dorien.g, "fr")).toBe(
      `Tango · graine 7 · 6 voix · 1 écart · ${dorien.g.noeuds.length} nœuds, ${dorien.g.aretes.length} câbles demandés`);
  });
});

describe("la demande au moteur", () => {
  it("garde chaque nœud, ses réglages, ses ports et sa place, comptée depuis le demandeur", () => {
    const { g } = composerEtBatir("tango");
    const d = versDemande(g);
    expect(d.nodes).toHaveLength(g.noeuds.length);
    expect(d.edges).toHaveLength(g.aretes.length);
    g.noeuds.forEach((n, i) => {
      expect(d.nodes[i]).toMatchObject({ ficheId: n.ficheId, parametres: n.parametres,
        position: { x: n.position.x + A_DROITE_DU_DEMANDEUR.x, y: n.position.y + A_DROITE_DU_DEMANDEUR.y } });
    });
    g.aretes.forEach((a, i) => {
      const e = d.edges[i];
      expect([g.noeuds[e.source].cle, e.sortie, g.noeuds[e.target].cle, e.entree]).toEqual([a.de, a.sortie, a.vers, a.entree]);
    });
    expect(d.nodes[0]).toMatchObject({ ficheId: "comment", nom: expect.stringContaining("Tango · graine 7") });
  });

  it("LA SIGNATURE NE DÉPEND QUE DU GRAPHE : les mêmes réglages la redonnent, une autre graine en donne une autre", () => {
    const s = (style: string, graine: number) => versDemande(composerEtBatir(style, {}, {}, graine).g).signature;
    expect(s("tango", 7)).toMatch(/^compose-[0-9a-f]{8}$/);
    expect(s("tango", 7)).toBe(s("tango", 7));
    expect(s("tango", 7)).not.toBe(s("tango", 8));
    expect(s("tango", 7)).not.toBe(s("techno", 7));
  });
});

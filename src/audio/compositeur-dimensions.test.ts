// audio/compositeur-dimensions.test.ts — Chaque réglage du compositeur pose ce que sa valeur dit, et le
// constructeur le reçoit tel quel.
//
// LOT L1 DU PLAN DU 2026-11-29 (« Composer par styles »). Ces cas lisent le graphe bâti, ses réglages
// et ses voix ; ce que ces réglages font entendre est tenu par `compositeur-styles-differents.test.ts`,
// qui joue le graphe.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle } from "./compositeur-dimensions";
import type { Role } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as unknown as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

/** Les réglages d'un style, retouchés, et le graphe qu'ils bâtissent. */
function batir(style: string, retouche: Partial<ReglagesComposition> = {}, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}) {
  const base = reglagesDuStyle(style, 7);
  const r: ReglagesComposition = { ...base, ...retouche,
    voix: { ...base.voix, ...Object.fromEntries(Object.entries(voix).map(([k, v]) => [k, { ...base.voix[k as Role], ...v }])) } };
  const c = composer(r);
  return { c, g: batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe }) };
}
const reglage = (g: GrapheBati, cle: string, nom: string) => g.noeuds.find((n) => n.cle === cle)?.parametres[nom];
const ligneDe = (g: GrapheBati, role: string) => String(reglage(g, "matrice", "Voix")).split("\n").find((l) => l.startsWith(`${role} `));

describe("le style", () => {
  it("pose ses voix, sa mesure, son tempo et son groove, sans écart", () => {
    const { c, g } = batir("tango");
    expect(c.ecarts).toEqual([]);
    expect(g.ecarts).toEqual([]);
    // LA NAPPE ET L'ARPÈGE JOUENT, DISCRETS, depuis la décision F3.
    expect(g.voix.map((v) => v.role)).toEqual(["melodie", "contre", "accomp", "arpege", "nappe", "basse"]);
    expect(g.voix.find((v) => v.role === "basse")?.sorte).toBe("accord-fragments");
    expect([reglage(g, "harmonie", "Temps par mesure"), reglage(g, "harmonie", "Tempo"), reglage(g, "groove", "Groove")]).toEqual([4, 126, "100"]);
    // L'INSTRUMENT EST UN RÉGLAGE DU SOUNDFONT, posé en texte comme sous l'ancienne grille : le nœud le relit en nombre.
    expect([reglage(g, "melodie", "Instrument"), reglage(g, "basse", "Instrument")]).toEqual([23, 43]);
  });
  it("la batterie sans fragments écrits garde la grosse caisse de ses lignes", () => {
    const { g } = batir("techno");
    expect(g.noeuds.some((n) => n.cle === "batterie.fragments")).toBe(false);
    expect(String(reglage(g, "batterie", "Lignes")).split("\n")[0]).toBe("36  batterie  (0/4)*4");
  });
  it("un style inconnu prend le premier, et le dit", () => {
    expect(batir("zouk").c.ecarts.map((e) => e.fr)).toEqual(["style inconnu « zouk » : Tango sert"]);
  });
});

describe("les réglages globaux", () => {
  it("le tempo se prend dans la plage du style", () => {
    const tempos = (["lent", "modere", "vif", "rapide"] as const).map((t) => reglage(batir("tango", { tempo: t }).g, "harmonie", "Tempo"));
    expect(tempos).toEqual([112, 121, 129, 138]);
  });
  // 32, 64 ET 128 JUSQU'AU 2026-12-01, décalées d'un cran par la décision F1 de Fabien ; la longueur
  // jouée est tenue par `compositeur-longueur.test.ts`.
  it("la longueur donne 64, 128 ou 192 mesures", () => {
    const m = (["courte", "moyenne", "longue"] as const).map((l) => reglage(batir("tango", { longueur: l }).g, "harmonie", "Mesures"));
    expect(m).toEqual([64, 128, 192]);
  });
  it("une mesure que le style n'écrit pas est refusée, et le refus se dit", () => {
    const { c, g } = batir("tango", { mesure: "3/4" });
    expect(reglage(g, "harmonie", "Temps par mesure")).toBe(4);
    expect(c.ecarts.map((e) => e.fr)).toEqual(["Tango n'a pas de motifs en 3/4 : il garde 4/4"]);
  });
  it("un mode sans banque du style prend la banque commune, transposée depuis le centre du mode", () => {
    const { c, g } = batir("tango", { mode: "dorien", tonalite: 7 });
    expect(c.ecarts.map((e) => e.fr)).toEqual(["Tango n'a pas de banque en dorien : la banque commune sert"]);
    // À LA LONGUEUR PAR DÉFAUT, 128 MESURES, une section dure deux tours du motif (décision F1).
    expect(String(reglage(g, "harmonie", "Motifs d'accords")).split("\n")[0]).toBe("Dm/4,G/4,Am/4,C/4,Dm/4,G/4,Am/4,C/4");
    // DORIEN SUR SOL : de ré, centre du dorien, à sol, cinq demi-tons.
    expect(g.transposition).toBe(5);
  });
  it("le niveau d'harmonie choisit la banque, et Variations à faible n'en garde qu'un motif", () => {
    const tendue = String(reglage(batir("tango", { harmonie: "tendue" }).g, "harmonie", "Motifs d'accords"));
    expect(tendue.split("\n")).toHaveLength(3);
    expect(tendue).toContain("Bb/2");
    expect(String(reglage(batir("tango", { variations: "faible" }).g, "harmonie", "Motifs d'accords")).split("\n")).toHaveLength(1);
  });
  it("la couleur règle le registre et les vélocités, sans toucher aux accords", () => {
    const neutre = batir("tango").g;
    const sombre = batir("tango", { couleur: "sombre" }).g;
    expect([reglage(sombre, "harmonie", "Registre"), reglage(batir("tango", { couleur: "claire" }).g, "harmonie", "Registre")]).toEqual([0, 6]);
    expect(reglage(sombre, "basse", "Vélocité")).toBe(Math.round(90 * 0.85));
    expect(reglage(sombre, "harmonie", "Motifs d'accords")).toBe(reglage(neutre, "harmonie", "Motifs d'accords"));
  });
});

describe("les réglages d'une voix", () => {
  it("absente, la voix n'est pas posée", () => {
    const { g } = batir("tango", {}, { contre: { presence: "absente" } });
    expect(g.voix.map((v) => v.role)).toEqual(["melodie", "accomp", "arpege", "nappe", "basse"]);
  });
  // LA PART SE LIT DANS LA COMPOSITION : le constructeur l'élargit ensuite quand l'ensemble est réduit
  // (lot L0, `compositeur-matrice.ts`), et le tango n'a que six voix.
  it("discrète, elle joue moins et plus doucement ; partout, elle joue presque toujours", () => {
    const { c, g } = batir("tango", {}, { basse: { presence: "discrete" }, melodie: { presence: "partout" } });
    const part = (role: string) => c.lecture.affectations.filter((a) => a.cible === role && a.reglage === "part").at(-1)?.valeur;
    expect([part("basse"), part("melodie"), part("accomp")]).toEqual(["10-30", "80-100", "30-70"]);
    expect(reglage(g, "basse", "Vélocité")).toBe(63);
    expect(ligneDe(g, "melodie")).toMatch(/part=80-100\b/);
  });
  it("une voix absente du style se pose quand on la demande", () => {
    const { g } = batir("tango", {}, { percussions: { presence: "presente" } });
    expect(g.voix.map((v) => v.role)).toContain("percussions");
  });
  it("l'octave transpose de douze demi-tons par octave, depuis la transposition du rôle", () => {
    expect(reglage(batir("tango", {}, { melodie: { octave: 1 } }).g, "melodie", "Transposition")).toBe(24);
    expect(reglage(batir("tango", {}, { basse: { octave: -1 } }).g, "basse", "Transposition")).toBe(-24);
  });
  it("l'instrument pose un programme, ou fait jouer la voix par un son", () => {
    expect(reglage(batir("tango", {}, { melodie: { instrument: 73 } }).g, "melodie", "Instrument")).toBe(73);
    const { g } = (() => {
      const base = reglagesDuStyle("tango", 7);
      const c = composer({ ...base, voix: { ...base.voix, melodie: { ...base.voix.melodie, instrument: "son2" } } });
      return { g: batirGraphe(c.lecture, CATALOGUE, "", [2], { graineDe: c.graineDe }) };
    })();
    expect(g.sons).toEqual([expect.objectContaining({ role: "melodie", son: 2 })]);
  });
  it("l'instrument des percussions est la hauteur de leur frappe", () => {
    expect(String(reglage(batir("techno", {}, { percussions: { instrument: 70 } }).g, "percussions", "Lignes"))).toMatch(/^70 {2}percussions/);
  });
  it("le rythme choisit le motif du style, et un niveau absent prend le plus proche en le disant", () => {
    expect(reglage(batir("tango", {}, { accomp: { rythme: "syncope" } }).g, "accomp", "Motif")).toBe("0/6:900,0/6:800,0/4:900");
    const { c } = batir("techno", {}, { nappe: { rythme: "syncope" } });
    expect(c.ecarts.map((e) => e.fr)).toEqual(["« nappe » n'a pas de rythme syncope : regulier sert"]);
  });
});

describe("les graines", () => {
  const graines = (g: GrapheBati) => Object.fromEntries(g.noeuds.filter((n) => n.parametres["Graine"] !== undefined).map((n) => [n.cle, n.parametres["Graine"]]));
  it("se tirent de la graine, du style et de la clé du nœud, jamais de leur rang", () => {
    const a = graines(batir("tango").g);
    // LA RÉVERBÉRATION DE LA CHAÎNE DE FIN (décision S4, 2026-11-30) a une graine : sa pièce change avec le morceau.
    // LES FRAGMENTS DE LA MÉLODIE ET DE L'ARPÈGE (décisions F4 et F5, 2026-12-01) en ont une : ils tirent leur rythme.
    expect(Object.keys(a).sort()).toEqual(["arpege.fragments", "basse.fragments", "contre.hasard", "harmonie", "matrice", "melodie", "melodie.fragments", "reverbe"]);
    // RETIRER UNE VOIX ne change la graine d'aucune autre, ce que le rang faisait.
    const { contre: _, ...sansContre } = a as Record<string, unknown>;
    const b = graines(batir("tango", {}, { contre: { presence: "absente" } }).g);
    expect(b).toEqual(Object.fromEntries(Object.entries(sansContre).filter(([k]) => !k.startsWith("contre"))));
    expect(graines(batir("tango", {}, { melodie: { instrument: 73, octave: 1 } }).g)).toEqual(a);
    expect(graines(batir("techno").g)["harmonie"]).not.toBe(a["harmonie"]);
    expect(graines(batir("tango", { graine: 8 }).g)["harmonie"]).not.toBe(a["harmonie"]);
  });
});

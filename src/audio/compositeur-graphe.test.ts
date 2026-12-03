// audio/compositeur-graphe.test.ts — Le constructeur bâtit un graphe SoundHelix valide, câblé par sorte de
// rôle, réglé comme la lecture le dit, borné quand il le faut, et toujours le même.
//
// LOT L2 DU 2026-11-29 : la grille de texte est retirée, et ses phrases avec elle. Les cas du constructeur
// seul passent par des lectures écrites ici, une affectation par ligne ; ceux d'un style, par la
// composition de `compositeur-dimensions.ts`.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { validerGrapheEcrit } from "../plugins/assemblage";
import {
  type Catalogue, type GrapheBati, type Lecture, batirGraphe, transpositionDeTonalite, transpositionDepuis,
} from "./compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { versProjet } from "./compositeur-ecriture";
import { ROLES, type Role } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

/** Le graphe d'un style, retouché. */
function batirStyle(style: string, globaux: Partial<ReglagesComposition> = {}, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}) {
  const c = composer(retoucher(reglagesDuStyle(style, 7), globaux, voix));
  return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
}

/** Une lecture écrite à la main : `cible.Réglage=valeur` par ligne, ou `réglage=valeur` pour un global. */
function lecture(lignes: readonly string[], rolesNommes: string[] = []): Lecture {
  return {
    rolesNommes,
    affectations: lignes.map((l) => {
      const k = l.indexOf("=");
      const gauche = l.slice(0, k), valeur = l.slice(k + 1), p = gauche.lastIndexOf(".");
      return p < 0 ? { cible: null, reglage: gauche, valeur } : { cible: gauche.slice(0, p), reglage: gauche.slice(p + 1), valeur };
    }),
  };
}
const DEUX_VOIX = ["ensemble=melodie,basse", "melodie.genre=melodie", "basse.genre=accord"];
const reglage = (g: GrapheBati, cle: string, nom: string) => g.noeuds.find((n) => n.cle === cle)?.parametres[nom];
const cables = (g: GrapheBati) => g.aretes.map((a) => `${a.de}:${a.sortie} → ${a.vers}:${a.entree}`);
const TOUTES = Object.fromEntries(ROLES.map((r) => [r, { presence: "presente" }])) as Record<Role, Partial<ReglagesVoix>>;

describe("un style bâtit un graphe valide", () => {
  const cas: [string, string, Partial<ReglagesComposition>, Partial<Record<Role, Partial<ReglagesVoix>>>][] = [
    ["le tango", "tango", {}, {}], ["la techno", "techno", {}, {}], ["la techno, ses huit voix", "techno", {}, TOUTES],
    ["le tango en dorien sur sol", "tango", { mode: "dorien", tonalite: 7 }, {}],
    ["la techno sombre, courte, aux variations fortes", "techno", { couleur: "sombre", longueur: "courte", variations: "forte" }, {}],
    ["le tango sans accords, la mélodie au violon une octave plus haut", "tango", { harmonie: "tendue" }, { accomp: { presence: "absente" }, melodie: { instrument: 40, octave: 1 } }],
  ];
  for (const [nom, style, globaux, voix] of cas) {
    it(`${nom} : aucune fiche inconnue, aucun câble faux, aucun écart`, () => {
      const g = batirStyle(style, globaux, voix);
      const rapport = validerGrapheEcrit(versProjet(g) as never);
      expect(rapport.fichesInconnues).toEqual([]);
      expect(rapport.problemes).toEqual([]);
      expect(g.ecarts).toEqual([]);
    });
  }
});

describe("chaque sorte de rôle se câble port pour port", () => {
  it("l'harmonie et la matrice nourrissent chaque voix ; chaque chaîne finit au mélangeur, puis au groove et au point d'écoute, ou à son synthé", () => {
    const g = batirStyle("techno", {}, TOUTES);
    for (const role of ["melodie", "contre", "accomp", "arpege", "nappe", "basse", "batterie", "percussions"]) {
      expect(cables(g)).toContain(`harmonie:0 → ${role}:0`);
      expect(cables(g)).toContain(`matrice:0 → ${role}:1`);
    }
    for (const c of ["harmonie:0 → matrice:0", "contre.hasard:0 → contre:2", "batterie:0 → batterie.roulement:0",
      "batterie.crescendo:0 → batterie.roulement:3", "batterie.roulement:0 → batterie.cymbale:0", "melange:0 → groove:0", "groove:0 → ecoute:0"]) {
      expect(cables(g)).toContain(c);
    }
    // LES QUATRE VOIX QUE LA TECHNO JOUE AU SYNTHÉ (décision 7 du plan du synthé, 2026-12-02), ET SA BATTERIE
    // ET SES PERCUSSIONS À LA BATTERIE SYNTHÉTISÉE (décision 7 du plan de la batterie, 2026-12-03), vont au
    // mélangeur audio, chacune par son synthé : `compositeur-synthes.test.ts`, `compositeur-batterie-synthe.test.ts`.
    expect(cables(g).filter((c) => c.includes("→ melange:"))).toHaveLength(2);
    expect(cables(g).filter((c) => c.endsWith(".synthe:0 → mix:0"))).toHaveLength(6);
  });
  it("une voix par fragments prend son motif des fragments, sur son entrée 2", () => {
    const g = batirStyle("tango");
    expect(g.voix.find((v) => v.role === "basse")?.sorte).toBe("accord-fragments");
    expect(cables(g)).toContain("basse.fragments:0 → basse:2");
    expect(reglage(g, "basse.fragments", "Tics")).toBe(16);
  });
  it("« present=non » retire un nœud de la batterie, et la chaîne se referme sans lui", () => {
    const c = composer(reglagesDuStyle("techno", 7));
    c.lecture.affectations.push({ cible: "batterie.roulement", reglage: "present", valeur: "non" });
    const g = batirGraphe(c.lecture, CATALOGUE, "", [], { graineDe: c.graineDe });
    expect(g.noeuds.some((n) => n.cle === "batterie.roulement" || n.cle === "batterie.crescendo")).toBe(false);
    expect(g.aretes).toContainEqual({ de: "batterie", sortie: 0, vers: "batterie.cymbale", entree: 0 });
  });
});

describe("les réglages écrits et déduits", () => {
  it("écrit la ligne de chaque voix dans la matrice, et sa « Voix » dans le nœud qui en a une", () => {
    const g = batirStyle("techno", {}, TOUTES);
    const lignes = String(reglage(g, "matrice", "Voix")).split("\n");
    expect(lignes).toContain("contre    part=10-40 entree=5- longueur=2- muette");
    expect(reglage(g, "melodie", "Voix")).toBe("melodie");
    // UNE BATTERIE LIT LE NOM DE CHACUNE DE SES LIGNES, et n'a pas de « Voix ».
    expect([reglage(g, "batterie", "Voix"), reglage(g, "percussions", "Voix")]).toEqual([undefined, undefined]);
  });
  it("déduit une mesure pour les motifs tirés, et la cymbale au dernier tic", () => {
    const g = batirStyle("techno", {}, TOUTES);
    expect([reglage(g, "contre.hasard", "Tics"), reglage(g, "batterie.crescendo", "Tics")]).toEqual([16, 16]);
    expect(reglage(g, "batterie.cymbale", "Motif")).toBe("-/15,0/1:900");
  });
  it("sans graine par nœud, numérote les graines depuis la graine de base de la lecture", () => {
    expect([reglage(batirGraphe(lecture(DEUX_VOIX), CATALOGUE), "harmonie", "Graine"), reglage(batirGraphe(lecture(DEUX_VOIX), CATALOGUE), "matrice", "Graine")])
      .toEqual([1, 2]);
    expect(reglage(batirGraphe(lecture([...DEUX_VOIX, "graine=7"]), CATALOGUE), "harmonie", "Graine")).toBe(7);
  });
});

describe("la tonalité", () => {
  it("se transpose depuis le centre du mode, entre −6 et +5", () => {
    expect([9, 2, 7, 4].map((t) => transpositionDeTonalite(t, false))).toEqual([0, 5, -2, -5]);
    expect([0, 2, 5].map((t) => transpositionDeTonalite(t, true))).toEqual([0, 2, 5]);
    // DORIEN, centré sur ré : sur sol, cinq demi-tons ; sur do, −2.
    expect([transpositionDepuis(2, 7), transpositionDepuis(2, 0)]).toEqual([5, -2]);
  });
  it("va au mélangeur, sur chaque voix hors du canal 10 qui y passe", () => {
    const g = batirStyle("techno", { tonalite: 2 }, TOUTES);
    expect(g.transposition).toBe(5);
    // UNE VOIX AU SYNTHÉ la porte dans sa propre « Transposition » : `compositeur-synthes.test.ts`.
    g.voix.filter((v) => !g.synthes.some((s) => s.role === v.role)).forEach((v, k) => {
      const attendue = v.role === "batterie" || v.role === "percussions" ? undefined : 5;
      expect(reglage(g, "melange", `Transposition ${k + 1}`), v.role).toBe(attendue);
    });
  });
});

describe("les bornes et les écarts", () => {
  it("borne un nombre à la plage de son réglage, et le dit", () => {
    const g = batirGraphe(lecture([...DEUX_VOIX, "harmonie.Tempo=400"]), CATALOGUE);
    expect(reglage(g, "harmonie", "Tempo")).toBe(240);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["harmonie.Tempo : 400 borné à 240"]);
  });
  it("dit un réglage inconnu et un choix inconnu", () => {
    expect(batirGraphe(lecture([...DEUX_VOIX, "harmonie.Tempi=3", "groove.Tics par temps=5"]), CATALOGUE).ecarts.map((e) => e.fr))
      .toEqual(["harmonie : réglage inconnu « Tempi »", "groove.Tics par temps : « 5 » n'est pas un choix de « Tics par temps »"]);
  });
  it("écarte la neuvième voix : le mélangeur n'en prend que huit", () => {
    const neuf = Array.from({ length: 9 }, (_, k) => `v${k + 1}`);
    const g = batirGraphe(lecture([`ensemble=${neuf.join(",")}`, ...neuf.map((v) => `${v}.genre=melodie`)]), CATALOGUE);
    expect(g.voix).toHaveLength(8);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["« v9 » écarté : le mélangeur n'a que 8 entrées"]);
  });
  it("« seulement » ne garde que les rôles nommés", () => {
    const g = batirGraphe(lecture([...DEUX_VOIX, "ensemble=melodie,basse,nappe", "nappe.genre=nappe", "seulement=oui"], ["basse"]), CATALOGUE);
    expect(g.voix.map((v) => v.role)).toEqual(["basse"]);
  });
});

it("bâtit le même graphe pour les mêmes réglages", () => {
  expect(batirStyle("tango", { mode: "dorien" })).toEqual(batirStyle("tango", { mode: "dorien" }));
});

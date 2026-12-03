// audio/compositeur-synthes.test.ts — Les voix au « Synthé soustractif » se branchent comme la décision 7
// du plan du synthé le dit, et prennent tous les réglages de leur préréglage.
//
// DÉCISION 7 (Fabien, 2026-12-02, « Option A ») : l'« Instrument » d'une voix gagne cinq valeurs,
// « Synthé : lead » à « Synthé : supersaw » ; chaque voix au synthé va de sa chaîne à son synthé, puis au
// mélangeur audio, avec sa place et son propre groove, sans passer par le répartiteur MIDI ; l'électro-pop,
// la house, la trance, l'ambient et la techno jouent par défaut leur mélodie, leur basse, leur nappe et
// leur arpège au synthé ; l'accompagnement, la batterie et les autres styles gardent le SoundFont.
//
// CE QUE LE GARDE TIENT : le câblage port pour port, les réglages posés (le préréglage entier, le groove du
// morceau, la tonalité), le graphe sans mélangeur MIDI quand toutes les voix jouent au synthé, les écarts
// d'une demande impossible, et une disposition où aucun nœud n'en recouvre un autre.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { validerGrapheEcrit } from "../plugins/assemblage";
import { lireReglages, nomsDeVoix } from "../plugins/compositeur-reglages";
import { ecrireLecture } from "./compositeur-compte-rendu";
import { type Catalogue, type GrapheBati, type Lecture, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { versProjet } from "./compositeur-ecriture";
import { CHAINE_DE_FIN } from "./compositeur-roles";
import { COMMUNS, type PrereglageSynthe, ROLES, type Role, STYLES, styleDe } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

function batirStyle(style: string, globaux: Partial<ReglagesComposition> = {}, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}, branches: number[] = []) {
  const c = composer(retoucher(reglagesDuStyle(style, 7), globaux, voix));
  return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, branches, { graineDe: c.graineDe });
}
const reglage = (g: GrapheBati, cle: string, nom: string) => g.noeuds.find((n) => n.cle === cle)?.parametres[nom];
const cables = (g: GrapheBati) => g.aretes.map((a) => `${a.de}:${a.sortie} → ${a.vers}:${a.entree}`);
const poses = (g: GrapheBati) => g.noeuds.map((n) => n.cle);
const TOUTES = Object.fromEntries(ROLES.map((r) => [r, { presence: "presente" }])) as Record<Role, Partial<ReglagesVoix>>;
const SEULES = (...roles: Role[]) => Object.fromEntries(ROLES.map((r) => [r, { presence: roles.includes(r) ? "presente" : "absente" }])) as Record<Role, Partial<ReglagesVoix>>;
const ELECTRONIQUES = ["techno", "electropop", "house", "trance", "ambient"];
const AU_SYNTHE: readonly Role[] = ["melodie", "arpege", "nappe", "basse"];
const FIN = CHAINE_DE_FIN.map((n) => n.cle);
/** Les voix au synthé soustractif seul ; la batterie synthétisée a son garde. */
const soustractifs = (g: GrapheBati) => g.synthes.filter((v) => v.ficheId === "synthe-soustractif");

describe("les voix que chaque style joue au synthé", () => {
  it("LES CINQ STYLES ÉLECTRONIQUES JOUENT LEUR MÉLODIE, LEUR ARPÈGE, LEUR NAPPE ET LEUR BASSE AU SYNTHÉ, aucun autre style ni aucune autre voix", () => {
    // LA BATTERIE SYNTHÉTISÉE, qui joue la batterie et les percussions, est tenue par `compositeur-batterie-synthe.test.ts`.
    const jouees = Object.fromEntries(STYLES.map((s) => [s.id, soustractifs(batirStyle(s.id, {}, TOUTES)).map((v) => `${v.role}:${v.prereglage}`)]));
    const attendues = Object.fromEntries(STYLES.map((s) => [s.id, !ELECTRONIQUES.includes(s.id) ? []
      : AU_SYNTHE.map((r) => `${r}:${r === "melodie" ? (s.id === "trance" ? "supersaw" : "lead") : r}`)]));
    expect(jouees).toEqual(attendues);
  });
});

describe("une voix au synthé se câble port pour port", () => {
  it("DE SA PLACE À SON GROOVE, À SON SYNTHÉ, PUIS AU MÉLANGEUR AUDIO, sans passer par le mélangeur MIDI", () => {
    const g = batirStyle("techno", {}, TOUTES);
    expect(g.ecarts).toEqual([]);
    const rapport = validerGrapheEcrit(versProjet(g) as never);
    expect([rapport.fichesInconnues, rapport.problemes]).toEqual([[], []]);
    for (const r of AU_SYNTHE) {
      expect(cables(g)).toEqual(expect.arrayContaining([`${r}:0 → ${r}.place:0`, `${r}.place:0 → ${r}.groove:0`, `${r}.groove:0 → ${r}.synthe:0`, `${r}.synthe:0 → mix:0`]));
      expect(cables(g).filter((c) => c.startsWith(`${r}`) && c.includes("→ melange:"))).toEqual([]);
    }
    // LES DEUX VOIX QUI RESTENT AU SOUNDFONT gardent au mélangeur MIDI des entrées qui se suivent ; la batterie et
    // les percussions de la techno jouent sur la batterie synthétisée (`compositeur-batterie-synthe.test.ts`).
    expect(cables(g).filter((c) => c.includes("→ melange:"))).toEqual(["contre.place:0 → melange:0", "accomp.place:0 → melange:1"]);
    expect(cables(g)).toEqual(expect.arrayContaining(["melange:0 → groove:0", "groove:0 → ecoute:0", "ecoute:0 → mix:0", `mix:0 → ${FIN[0]}:0`, `${FIN.at(-1)}:0 → sortie:0`]));
    expect(g.noeuds.filter((n) => n.ficheId === "repartiteur-midi")).toEqual([]);
  });

  it("LE SYNTHÉ PREND TOUS LES RÉGLAGES DE SON PRÉRÉGLAGE et la salle, rien d'autre ; son « Volume » est dosé pour le rôle", () => {
    const g = batirStyle("trance", {}, TOUTES);
    for (const v of soustractifs(g)) {
      const p = COMMUNS.synthes[v.prereglage as PrereglageSynthe];
      const dose = Math.round(Number(p["Volume"]) * 10 ** ((COMMUNS.dosageSynthe[v.role as Role] ?? 0) / 20));
      // LA SALLE du morceau, que le lot 5 du plan du mélangeur MIDI pose sur chaque nœud de rendu.
      expect(g.noeuds.find((n) => n.cle === `${v.role}.synthe`)?.parametres, v.role).toEqual({ ...p, Volume: dose, ...COMMUNS.salle });
    }
    expect(g.synthes.find((v) => v.role === "melodie")?.prereglage).toBe("supersaw");
    // La nappe à −9 dB : 32 % du préréglage deviennent 11 %.
    expect(reglage(g, "nappe.synthe", "Volume")).toBe(11);
  });

  it("LE GROOVE D'UNE VOIX AU SYNTHÉ EST CELUI DU MORCEAU, et le suit quand on le change", () => {
    const g = batirStyle("techno", { groove: "swing" }, TOUTES);
    for (const r of AU_SYNTHE) for (const nom of ["Groove", "Tics par temps"]) expect(reglage(g, `${r}.groove`, nom), `${r} ${nom}`).toBe(reglage(g, "groove", nom));
    expect(reglage(g, "melodie.groove", "Groove")).toBe("120,80");
  });

  it("LA TONALITÉ S'AJOUTE À LA TRANSPOSITION DE LA VOIX AU SYNTHÉ ; les autres la prennent au mélangeur MIDI", () => {
    const sans = batirStyle("techno", {}, TOUTES), avec = batirStyle("techno", { tonalite: 2 }, TOUTES);
    expect(avec.transposition).toBe(5);
    for (const r of AU_SYNTHE) expect(Number(reglage(avec, r, "Transposition")) - Number(reglage(sans, r, "Transposition")), r).toBe(5);
    // Le contrechant et les accords (entrées 1 et 2) sont transposés ; la batterie et les percussions, non.
    expect([1, 2, 3, 4].map((k) => reglage(avec, "melange", `Transposition ${k}`))).toEqual([5, 5, undefined, undefined]);
    expect(Object.keys(avec.noeuds.find((n) => n.cle === "melange")!.parametres).filter((k) => k.startsWith("Transposition"))).toHaveLength(2);
  });
});

describe("l'inspecteur et les écarts", () => {
  it("« SYNTHÉ : … » MET TOUTE VOIX À HAUTEURS AU SYNTHÉ ; un programme General MIDI la rend au SoundFont", () => {
    const tango = batirStyle("tango", {}, { melodie: { instrument: "synthe-nappe" }, basse: { instrument: "synthe-basse" } });
    expect(tango.synthes).toEqual([
      { role: "melodie", prereglage: "nappe", ficheId: "synthe-soustractif" }, { role: "basse", prereglage: "basse", ficheId: "synthe-soustractif" }]);
    expect(tango.ecarts).toEqual([]);
    const techno = batirStyle("techno", {}, { ...TOUTES, melodie: { presence: "presente", instrument: 81 }, nappe: { presence: "presente", instrument: "son1" } }, [1]);
    expect(soustractifs(techno).map((v) => v.role)).toEqual(["arpege", "basse"]);
    expect(techno.sons).toEqual([{ role: "nappe", son: 1, rang: 3 }]);
    expect(cables(techno)).toEqual(expect.arrayContaining(["melodie.place:0 → melange:0", "nappe.sampler:0 → mix:0", "arpege.synthe:0 → mix:0"]));
  });

  it("LES CORRECTIONS QU'UN STYLE ÉCRIT se posent après le préréglage, et seulement quand la voix joue le sien", () => {
    const voix = styleDe("techno")!.voix.melodie!;
    const avant = voix.reglages;
    (voix as { reglages?: Record<string, string | number> }).reglages = { ...avant, "synthe.Coupure": 3200 };
    try {
      expect(reglage(batirStyle("techno", {}, TOUTES), "melodie.synthe", "Coupure")).toBe(3200);
      expect(reglage(batirStyle("techno", {}, { ...TOUTES, melodie: { presence: "presente", instrument: "synthe-lead" } }), "melodie.synthe", "Coupure")).toBe(3200);
      expect(reglage(batirStyle("techno", {}, { ...TOUTES, melodie: { presence: "presente", instrument: "synthe-supersaw" } }), "melodie.synthe", "Coupure"))
        .toBe(COMMUNS.synthes.supersaw["Coupure"]);
      const sf = batirStyle("techno", {}, { ...TOUTES, melodie: { presence: "presente", instrument: 81 } });
      expect([sf.ecarts, poses(sf).includes("melodie.synthe")]).toEqual([[], false]);
    } finally {
      (voix as { reglages?: Record<string, string | number> }).reglages = avant;
    }
  });

  it("L'INSPECTEUR RELIT « SYNTHÉ : … » COMME LE PRÉRÉGLAGE, et la Lecture dit le préréglage et la tonalité de la voix", () => {
    const lus = lireReglages((nom, d) => (nom === nomsDeVoix("melodie").instrument ? "synthe-nappe" : d), "techno", 7);
    expect(lus.voix.melodie.instrument).toBe("synthe-nappe");
    const c = composer(retoucher(reglagesDuStyle("techno", 7), { tonalite: 2 }, TOUTES));
    const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
    const ligne = (role: string) => ecrireLecture(c, g, "fr").split("\n").find((l) => l.startsWith(`# ${role} `))?.split(/\s{2,}/);
    expect([ligne("melodie")?.[3], ligne("melodie")?.at(-1)]).toEqual(["synthé lead", "5"]);
    expect([ligne("accomp")?.[3], ligne("accomp")?.at(-1)]).toEqual(["90", "5"]);
  });

  it("LES PERCUSSIONS NE JOUENT PAS AU SYNTHÉ, et un préréglage inconnu se dit", () => {
    const lecture: Lecture = { rolesNommes: [], affectations: [
      { cible: null, reglage: "ensemble", valeur: "batterie,melodie" }, { cible: "batterie", reglage: "genre", valeur: "batterie" },
      { cible: "melodie", reglage: "genre", valeur: "melodie" }, { cible: "batterie", reglage: "synthe", valeur: "lead" },
      { cible: "melodie", reglage: "synthe", valeur: "orgue" }] };
    const g = batirGraphe(lecture, CATALOGUE);
    expect(g.synthes).toEqual([]);
    expect(g.ecarts.map((e) => e.fr)).toEqual([
      "« batterie » ne joue pas au synthé : ses notes nomment des percussions, non des hauteurs",
      "« melodie » : le synthé n'a pas de préréglage « orgue », il a lead, basse, nappe, arpege, supersaw"]);
  });
});

describe("le graphe quand les voix au synthé sont seules", () => {
  it("TOUTES LES VOIX AU SYNTHÉ : ni mélangeur MIDI, ni groove du morceau, ni point d'écoute", () => {
    const g = batirStyle("ambient");
    expect(g.voix.map((v) => v.role)).toEqual(["melodie", "arpege", "nappe", "basse"]);
    expect(g.synthes.map((v) => v.role)).toEqual(["melodie", "arpege", "nappe", "basse"]);
    expect(poses(g).filter((c) => ["melange", "groove", "ecoute"].includes(c))).toEqual([]);
    expect(cables(g).filter((c) => c.endsWith("→ mix:0"))).toHaveLength(4);
    expect([g.ecarts, validerGrapheEcrit(versProjet(g) as never).problemes]).toEqual([[], []]);
  });

  it("UNE SEULE SOURCE AUDIO SE PASSE DU MÉLANGEUR AUDIO : le synthé mène à la chaîne de fin", () => {
    const g = batirStyle("ambient", {}, SEULES("basse"));
    expect(poses(g)).not.toContain("mix");
    expect(cables(g)).toEqual(expect.arrayContaining([`basse.synthe:0 → ${FIN[0]}:0`, `${FIN.at(-1)}:0 → sortie:0`]));
    expect(g.ecarts).toEqual([]);
  });
});

describe("la disposition", () => {
  for (const [nom, g] of [
    ["la techno à huit voix", batirStyle("techno", {}, TOUTES)],
    ["la techno, une voix sur un son", batirStyle("techno", {}, { ...TOUTES, nappe: { presence: "presente", instrument: "son1" } }, [1])],
    ["l'ambient", batirStyle("ambient")], ["l'ambient, la basse seule", batirStyle("ambient", {}, SEULES("basse"))],
  ] as const) {
    it(`${nom} : aucun nœud n'en recouvre un autre, et le groove et le synthé d'une voix sont sur sa rangée`, () => {
      const places = g.noeuds.map((n) => `${n.position.x},${n.position.y}`);
      expect(places.filter((p, i) => places.indexOf(p) !== i)).toEqual([]);
      for (const v of g.synthes) {
        const y = (sous: string) => g.noeuds.find((n) => n.cle === `${v.role}.${sous}`)!.position.y;
        expect([y("groove"), y("synthe")]).toEqual([y("place"), y("place")]);
      }
    });
  }
});

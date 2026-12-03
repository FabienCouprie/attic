// audio/compositeur-batterie-synthe.test.ts — La batterie et les percussions jouées sur la « Batterie
// synthétisée » se branchent comme la décision 7 du plan de la batterie le dit, et jouent.
//
// DÉCISION 7 (Fabien, 2026-12-03, « Option A ») : « Instrument de la batterie » gagne « Synthétisée : 808 » et
// « Synthétisée : 909 » ; la batterie va de sa chaîne à sa place, à son propre groove, à sa batterie
// synthétisée, puis au mélangeur audio, comme une voix au synthé ; les percussions suivent la batterie, sur
// un second nœud au même préréglage ; les pièces rejouées gardent leur sens ; par défaut, la techno, la house
// et la trance jouent au 909, l'électro-pop au 808.

import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { validerGrapheEcrit } from "../plugins/assemblage";
import { lireReglages, nomsDeVoix, parametresDuCompositeur } from "../plugins/compositeur-reglages";
import { type Catalogue, type GrapheBati, type Lecture, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { versProjet } from "./compositeur-ecriture";
import { type FicheJouable, jouerVers } from "./compositeur-jeu";
import { COMMUNS, ROLES, type Role, STYLES } from "./compositeur-styles";
import { sonieEtPlage } from "./sonie-bs1770";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

function batir(style: string, globaux: Partial<ReglagesComposition> = {}, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}) {
  const c = composer(retoucher(reglagesDuStyle(style, 7), globaux, voix));
  return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
}
const cables = (g: GrapheBati) => g.aretes.map((a) => `${a.de}:${a.sortie} → ${a.vers}:${a.entree}`);
const tambours = (g: GrapheBati) => g.synthes.filter((v) => v.ficheId === "batterie-synthetisee").map((v) => `${v.role}:${v.prereglage}`);
const TOUTES = Object.fromEntries(ROLES.map((r) => [r, { presence: "presente" }])) as Record<Role, Partial<ReglagesVoix>>;
const SEULES = (...roles: Role[]) => Object.fromEntries(ROLES.map((r) => [r, { presence: roles.includes(r) ? "presente" : "absente" }])) as Record<Role, Partial<ReglagesVoix>>;

describe("la batterie et les percussions sur la batterie synthétisée", () => {
  it("LA TECHNO, LA HOUSE ET LA TRANCE LES JOUENT AU 909, L'ÉLECTRO-POP AU 808, et aucun autre style", () => {
    const jouees = Object.fromEntries(STYLES.map((s) => [s.id, tambours(batir(s.id, {}, TOUTES))]));
    const kit: Record<string, string> = { techno: "909", house: "909", trance: "909", electropop: "808" };
    expect(jouees).toEqual(Object.fromEntries(STYLES.map((s) => [s.id, kit[s.id] ? [`batterie:${kit[s.id]}`, `percussions:${kit[s.id]}`] : []])));
  });

  it("LA BATTERIE VA DE SA CHAÎNE À SA PLACE, À SON GROOVE, À SA BATTERIE SYNTHÉTISÉE, PUIS AU MÉLANGEUR AUDIO ; les percussions de même", () => {
    const g = batir("techno", {}, TOUTES);
    expect(g.ecarts).toEqual([]);
    expect(validerGrapheEcrit(versProjet(g) as never).problemes).toEqual([]);
    expect(cables(g)).toEqual(expect.arrayContaining([
      "batterie:0 → batterie.roulement:0", "batterie.cymbale:0 → batterie.place:0", "batterie.place:0 → batterie.groove:0",
      "batterie.groove:0 → batterie.synthe:0", "batterie.synthe:0 → mix:0",
      "percussions:0 → percussions.place:0", "percussions.place:0 → percussions.groove:0", "percussions.groove:0 → percussions.synthe:0", "percussions.synthe:0 → mix:0"]));
    expect(cables(g).filter((c) => /^(batterie|percussions)/.test(c) && c.includes("→ melange:"))).toEqual([]);
    for (const r of ["batterie", "percussions"]) expect(g.noeuds.find((n) => n.cle === `${r}.synthe`)?.ficheId, r).toBe("batterie-synthetisee");
  });

  it("CHACUNE PREND LES VINGT-SEPT RÉGLAGES DE SON PRÉRÉGLAGE et la salle, rien d'autre ; aucune tonalité ne s'y ajoute", () => {
    for (const [style, kit] of [["house", "909"], ["electropop", "808"]] as const) {
      const g = batir(style, { tonalite: 2 }, TOUTES);
      for (const r of ["batterie", "percussions"]) {
        // LA SALLE du morceau, que le lot 5 du plan du mélangeur MIDI pose sur chaque nœud de rendu.
        expect(g.noeuds.find((n) => n.cle === `${r}.synthe`)?.parametres, `${style} ${r}`).toEqual({ ...COMMUNS.batteries[kit], ...COMMUNS.salle });
        expect(g.noeuds.find((n) => n.cle === r)?.parametres["Transposition"], `${style} ${r}`).toBeUndefined();
      }
    }
  });

  it("« SYNTHÉTISÉE : 808 » LA POSE SUR TOUTE BATTERIE, les percussions la suivant même sans batterie ; un kit du SoundFont la rend au SoundFont", () => {
    const tango = batir("tango", {}, { ...TOUTES, batterie: { presence: "presente", instrument: "synthetisee-808" } });
    expect(tambours(tango)).toEqual(["batterie:808", "percussions:808"]);
    // Le fichier MIDI de la batterie garde le kit de son style, les balais du tango (le choix « 40 »), et rien ne
    // s'en écarte.
    expect([tango.noeuds.find((n) => n.cle === "batterie")?.parametres["Kit"], tango.ecarts]).toEqual(["40", []]);
    expect(tambours(batir("techno", {}, { ...TOUTES, batterie: { presence: "absente" } }))).toEqual(["percussions:909"]);
    const sf = batir("techno", {}, { ...TOUTES, batterie: { presence: "presente", instrument: 25 } });
    expect(tambours(sf)).toEqual([]);
    expect(cables(sf)).toEqual(expect.arrayContaining(["batterie.place:0 → melange:2", "percussions.place:0 → melange:3"]));
  });

  it("LES PIÈCES REJOUÉES GARDENT LEUR SENS : la grosse caisse rejouée sur la 35 joue la 35, au synthé", () => {
    const c = composer(retoucher(reglagesDuStyle("techno", 7), { pieces: { grosseCaisse: 35 } }));
    const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
    const lignes = String(g.noeuds.find((n) => n.cle === "batterie")?.parametres["Lignes"]);
    expect(lignes).toMatch(/^\s*35\b/m);
    expect(lignes).not.toMatch(/^\s*36\b/m);
    expect(tambours(g)).toContain("batterie:909");
  });

  it("L'INSPECTEUR OFFRE LES DEUX PRÉRÉGLAGES À LA BATTERIE SEULE ; une voix à hauteurs n'y joue pas, et le dit", () => {
    const instrument = (r: Role) => parametresDuCompositeur().find((p) => p.nom === nomsDeVoix(r).instrument)!;
    expect(instrument("batterie").optionIds?.slice(-2)).toEqual(["synthetisee-808", "synthetisee-909"]);
    expect(instrument("batterie").options?.slice(-2)).toEqual(["Synthétisée : 808", "Synthétisée : 909"]);
    expect(instrument("batterie").optionsEn?.slice(-2)).toEqual(["Synthesized: 808", "Synthesized: 909"]);
    for (const r of ["melodie", "percussions"] as const) expect(instrument(r).optionIds?.some((id) => String(id).startsWith("synthetisee-")), r).toBe(false);
    expect(lireReglages((nom, d) => (nom === nomsDeVoix("batterie").instrument ? "synthetisee-909" : d), "tango", 7).voix.batterie.instrument).toBe("synthetisee-909");
    const lecture: Lecture = { rolesNommes: [], affectations: [
      { cible: null, reglage: "ensemble", valeur: "melodie" }, { cible: "melodie", reglage: "genre", valeur: "melodie" },
      { cible: "melodie", reglage: "synthe", valeur: "909" }] };
    const g = batirGraphe(lecture, CATALOGUE);
    expect([g.synthes, g.ecarts.map((e) => e.fr)]).toEqual([[], ["« melodie » ne joue pas sur la batterie synthétisée : ses notes sont des hauteurs, non des frappes"]]);
  });
});

describe("la batterie synthétisée dans le graphe joué", () => {
  it("LA BATTERIE ET LES PERCUSSIONS DE LA TECHNO JOUENT, chacune de son groove à sa batterie synthétisée, et le mélangeur audio les réunit", async () => {
    const g = batir("techno", { longueur: "courte" }, SEULES("batterie", "percussions"));
    expect(tambours(g)).toEqual(["batterie:909", "percussions:909"]);
    const jeu = await jouerVers(g, fiches, ["mix"]);
    expect(jeu.fautes).toEqual([]);
    for (const r of ["batterie", "percussions"]) {
      const b = jeu.valeurs.get(`${r}.synthe`)?.[0];
      expect(b, r).toBeInstanceOf(AudioBuffer);
      const audio = b as AudioBuffer;
      expect(audio.duration, r).toBeGreaterThan(60);
      const crete = Math.max(...[0, 1].map((k) => audio.getChannelData(k).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
      expect(crete, r).toBeLessThan(1);
      // LES PERCUSSIONS DE LA TECHNO SONT DISCRÈTES, de 10 à 30 % des sections : −46 LUFS sur le morceau entier.
      expect(sonieEtPlage([audio.getChannelData(0), audio.getChannelData(1)], audio.sampleRate).integree, r).toBeGreaterThan(-60);
    }
    expect(jeu.valeurs.get("mix")?.[0]).toBeInstanceOf(AudioBuffer);
  }, 600_000);
});

// audio/compositeur-sons.test.ts — Une voix jouée par un son d'Attic : la chaîne de la banque est posée
// et câblée, chaque voix sur son canal et sa partie, la batterie rendue avec le reste ; un son non
// branché, une percussion ou un son déjà pris laissent la voix sur son instrument, et le disent.
//
// LOT L2 DU 2026-11-29 : les voix se choisissent par l'instrument « Son k » de chaque voix, et non plus par
// les mots « au son k » d'une phrase, la grille de texte étant retirée.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { validerGrapheEcrit } from "../plugins/assemblage";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { versDemande, versProjet } from "./compositeur-ecriture";
import type { Role } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

/** Le graphe d'un style, ses voix retouchées, les sons dits branchés. */
function batir(style: string, voix: Partial<Record<Role, Partial<ReglagesVoix>>>, branches: number[] = [], globaux: Partial<ReglagesComposition> = {}) {
  const c = composer(retoucher(reglagesDuStyle(style, 7), globaux, voix));
  return { c, g: batirGraphe(c.lecture, CATALOGUE, c.titre.fr, branches, { graineDe: c.graineDe }) };
}
const reglage = (g: GrapheBati, cle: string, nom: string) => g.noeuds.find((n) => n.cle === cle)?.parametres[nom];
const cables = (g: GrapheBati) => g.aretes.map((a) => `${a.de}:${a.sortie} → ${a.vers}:${a.entree}`);
const rang = (g: GrapheBati, role: string) => g.voix.findIndex((v) => v.role === role) + 1;
const DEUX = { melodie: { instrument: "son1" }, nappe: { presence: "presente", instrument: "son2" } } as const;

describe("deux voix jouées par deux sons", () => {
  const { g } = batir("tango", DEUX, [1, 2]);

  it("posent le répartiteur, une banque et un sampler par voix, le mélangeur audio et la sortie, sans écart", () => {
    expect(g.ecarts).toEqual([]);
    // DANS L'ORDRE DES VOIX, et chacune avec son rang au mélangeur MIDI.
    expect(g.sons).toEqual([{ role: "melodie", son: 1, rang: rang(g, "melodie") - 1 }, { role: "nappe", son: 2, rang: rang(g, "nappe") - 1 }]);
    const fiche = (cle: string) => g.noeuds.find((n) => n.cle === cle)?.ficheId;
    expect([fiche("repartition"), fiche("melodie.banque"), fiche("melodie.sampler"), fiche("nappe.banque"), fiche("nappe.sampler"), fiche("mix"), fiche("sortie")])
      .toEqual(["repartiteur-midi", "banque-clavier", "sampler-multizones", "banque-clavier", "sampler-multizones", "melangeur", "sortie-audio"]);
    // LA BANQUE REÇOIT SON SON PAR UNE REPRISE, que la forme d'un projet ne porte pas : une source tient ici
    // la place du câble que la pose recopie, sur l'entrée même que la reprise désigne.
    const projet = versProjet(g);
    for (const r of g.reprises) {
      const id = `son-${r.entreeDuDemandeur}`;
      projet.nodes.push({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "generateur-frequence", parametres: {} } });
      projet.edges.push({ id: `e-${id}`, source: id, target: r.vers, sourceHandle: "out:0", targetHandle: `in:${r.entree}`, type: "arete-personnalisee" });
    }
    const rapport = validerGrapheEcrit(projet as never);
    expect(rapport.fichesInconnues).toEqual([]);
    expect(rapport.problemes).toEqual([]);
  });

  it("CHAQUE VOIX SUR SON CANAL, LE 10 + k, et le répartiteur l'envoie à sa partie ; les autres n'en ont pas", () => {
    expect(reglage(g, "melange", `Canal ${rang(g, "melodie")}`)).toBe("11");
    expect(reglage(g, "melange", `Canal ${rang(g, "nappe")}`)).toBe("12");
    const autres = g.voix.filter((v) => !["melodie", "nappe"].includes(v.role));
    expect(autres.map((v) => reglage(g, "melange", `Canal ${rang(g, v.role)}`))).toEqual(autres.map(() => undefined));
    expect(["Répartition", "Partie 1", "Partie 2", "Partie 3", "Batterie"].map((n) => reglage(g, "repartition", n)))
      .toEqual(["canaux", "11", "12", "", ""]);
  });

  it("câble la chaîne port pour port, et reprend les deux sons du compositeur vers leurs banques", () => {
    expect(cables(g)).not.toContain("groove:0 → ecoute:0");
    for (const c of ["groove:0 → repartition:0", "repartition:4 → ecoute:0", "ecoute:0 → mix:0",
      "repartition:0 → melodie.sampler:0", "melodie.banque:0 → melodie.sampler:1", "melodie.sampler:0 → mix:0",
      "repartition:1 → nappe.sampler:0", "nappe.banque:0 → nappe.sampler:1", "nappe.sampler:0 → mix:0",
      // LA CHAÎNE DE FIN (décision S4, 2026-11-30) se pose entre le mélangeur audio et la sortie.
      "mix:0 → reverbe:0", "reverbe:0 → sonie:0", "sonie:0 → limite:0", "limite:0 → sortie:0"]) {
      expect(cables(g)).toContain(c);
    }
    expect(cables(g)).not.toContain("mix:0 → sortie:0");
    expect(g.reprises).toEqual([{ entreeDuDemandeur: 1, vers: "melodie.banque", entree: 0 }, { entreeDuDemandeur: 2, vers: "nappe.banque", entree: 0 }]);
    const d = versDemande(g);
    expect(d.reprises?.map((r) => [r.entreeDuDemandeur, g.noeuds[r.target].cle, r.entree])).toEqual([[1, "melodie.banque", 0], [2, "nappe.banque", 0]]);
  });

  it("LES SAMPLERS SONT À 50 % : le mélangeur audio additionne sans borner", () => {
    expect([reglage(g, "melodie.sampler", "Volume"), reglage(g, "nappe.sampler", "Volume")]).toEqual([50, 50]);
  });

  it("la tonalité reste au mélangeur MIDI, pour les voix sur un son comme pour les autres", () => {
    const { g: sol } = batir("tango", DEUX, [1, 2], { tonalite: 7 });
    for (const v of sol.voix) expect(reglage(sol, "melange", `Transposition ${rang(sol, v.role)}`)).toBe(-2);
  });
});

describe("ce qui laisse une voix sur son instrument", () => {
  it("UN SON NON BRANCHÉ : pas de chaîne, la voix garde l'instrument de son style, et l'écart le dit", () => {
    const { g } = batir("tango", { melodie: { instrument: "son2" } });
    expect(g.noeuds.some((n) => n.cle === "repartition")).toBe(false);
    expect(cables(g)).toContain("groove:0 → ecoute:0");
    expect(g.sonsAbsents).toEqual([2]);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["« Son 2 » n'est pas branché : « melodie » reste sur son instrument"]);
    // LE GRAPHE EST CELUI DU STYLE SANS LE SON DEMANDÉ : même bandonéon, mêmes nœuds, mêmes câbles.
    expect(reglage(g, "melodie", "Instrument")).toBe(23);
    const sans = versProjet(batir("tango", {}).g), avec = versProjet(g);
    expect(avec.nodes).toEqual(sans.nodes);
    expect(avec.edges).toEqual(sans.edges);
  });

  it("LES PERCUSSIONS NE JOUENT PAS SUR UN SON, ni la batterie ni les percussions", () => {
    const { g } = batir("techno", { batterie: { instrument: "son1" }, percussions: { instrument: "son2" } }, [1, 2]);
    expect(g.sons).toEqual([]);
    expect(g.ecarts.map((e) => e.fr)).toEqual([
      "« batterie » ne joue pas sur un son : ses notes nomment des percussions, non des hauteurs",
      "« percussions » ne joue pas sur un son : ses notes nomment des percussions, non des hauteurs",
    ]);
  });

  it("UN SON DÉJÀ PRIS : la voix suivante garde son instrument", () => {
    const { g } = batir("tango", { melodie: { instrument: "son1" }, basse: { instrument: "son1" } }, [1]);
    expect(g.sons.map((s) => s.role)).toEqual(["melodie"]);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["« Son 1 » joue déjà « melodie » : « basse » reste sur son instrument"]);
  });

  it("la banque et le sampler d'une voix sans son se taisent, ceux d'une percussion se disent", () => {
    const { c } = batir("techno", {});
    c.lecture.affectations.push({ cible: "batterie.sampler", reglage: "Volume", valeur: "90" });
    const g = batirGraphe(c.lecture, CATALOGUE, "", [], { graineDe: c.graineDe });
    expect(g.ecarts.map((e) => e.fr)).toEqual(["batterie.sampler : la voix « batterie » n'a pas de nœud « sampler »"]);
  });
});

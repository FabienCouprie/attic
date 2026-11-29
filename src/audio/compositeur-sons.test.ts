// audio/compositeur-sons.test.ts — Une voix jouée par un son d'Attic : la chaîne de la banque est posée
// et câblée, chaque voix sur son canal et sa partie, la batterie rendue avec le reste ; un son non
// branché, une percussion ou un son déjà pris laissent la voix sur son instrument, et le disent.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { validerGrapheEcrit } from "../plugins/assemblage";
import { lireGrille } from "./compositeur-grille";
import { grilleParDefaut } from "./compositeur-grille-defaut";
import { lirePhrase } from "./compositeur-lecture";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { versDemande, versProjet } from "./compositeur-ecriture";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };
const GRILLE = lireGrille(grilleParDefaut("fr"));
const batir = (phrase: string, branches: number[] = []) => batirGraphe(lirePhrase(phrase, GRILLE), CATALOGUE, phrase, branches);
const reglage = (g: GrapheBati, cle: string, nom: string) => g.noeuds.find((n) => n.cle === cle)?.parametres[nom];
const cables = (g: GrapheBati) => g.aretes.map((a) => `${a.de}:${a.sortie} → ${a.vers}:${a.entree}`);
const rang = (g: GrapheBati, role: string) => g.voix.findIndex((v) => v.role === role) + 1;
const DEUX = "une valse, la mélodie au son 1, la nappe au son 2";

describe("deux voix jouées par deux sons", () => {
  const g = batir(DEUX, [1, 2]);

  it("posent le répartiteur, une banque et un sampler par voix, le mélangeur audio et la sortie, sans écart", () => {
    expect(g.ecarts).toEqual([]);
    // DANS L'ORDRE DE LA PHRASE, et chacune avec son rang au mélangeur MIDI.
    expect(g.sons).toEqual([{ role: "melodie", son: 1, rang: g.voix.findIndex((v) => v.role === "melodie") }, { role: "nappe", son: 2, rang: 0 }]);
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

  it("CHAQUE VOIX SUR SON CANAL, LE 10 + k, et le répartiteur l'envoie à sa partie ; la batterie va au reste", () => {
    expect(reglage(g, "melange", `Canal ${rang(g, "melodie")}`)).toBe("11");
    expect(reglage(g, "melange", `Canal ${rang(g, "nappe")}`)).toBe("12");
    expect(g.voix.filter((v) => !["melodie", "nappe"].includes(v.role)).map((v) => reglage(g, "melange", `Canal ${rang(g, v.role)}`)))
      .toEqual(g.voix.filter((v) => !["melodie", "nappe"].includes(v.role)).map(() => undefined));
    expect(["Répartition", "Partie 1", "Partie 2", "Partie 3", "Batterie"].map((n) => reglage(g, "repartition", n)))
      .toEqual(["canaux", "11", "12", "", ""]);
  });

  it("câble la chaîne port pour port, et reprend les deux sons du compositeur vers leurs banques", () => {
    expect(cables(g)).not.toContain("groove:0 → ecoute:0");
    for (const c of ["groove:0 → repartition:0", "repartition:4 → ecoute:0", "ecoute:0 → mix:0",
      "repartition:0 → melodie.sampler:0", "melodie.banque:0 → melodie.sampler:1", "melodie.sampler:0 → mix:0",
      "repartition:1 → nappe.sampler:0", "nappe.banque:0 → nappe.sampler:1", "nappe.sampler:0 → mix:0", "mix:0 → sortie:0"]) {
      expect(cables(g)).toContain(c);
    }
    expect(g.reprises).toEqual([{ entreeDuDemandeur: 1, vers: "melodie.banque", entree: 0 }, { entreeDuDemandeur: 2, vers: "nappe.banque", entree: 0 }]);
    const d = versDemande(g);
    expect(d.reprises?.map((r) => [r.entreeDuDemandeur, g.noeuds[r.target].cle, r.entree])).toEqual([[1, "melodie.banque", 0], [2, "nappe.banque", 0]]);
  });

  it("la tonalité reste au mélangeur MIDI, pour les voix sur un son comme pour les autres", () => {
    const sol = batir(`${DEUX}, en sol mineur`, [1, 2]);
    for (const v of sol.voix.filter((x) => x.sorte !== "batterie")) expect(reglage(sol, "melange", `Transposition ${rang(sol, v.role)}`)).toBe(-2);
  });
});

describe("ce qui laisse une voix sur son instrument", () => {
  it("UN SON NON BRANCHÉ : pas de chaîne, la voix reste sur le SoundFont, et l'écart le dit", () => {
    const g = batir("une valse, la mélodie au son 2", []);
    expect(g.noeuds.some((n) => n.cle === "repartition")).toBe(false);
    expect(cables(g)).toContain("groove:0 → ecoute:0");
    expect(g.sonsAbsents).toEqual([2]);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["« Son 2 » n'est pas branché : « melodie » reste sur son instrument"]);
    // Le graphe est celui de la même phrase sans le son demandé, la note qui cite la phrase mise à part.
    const sans = versProjet(batir("une valse, la mélodie")), avec = versProjet(g);
    expect(avec.nodes.slice(1)).toEqual(sans.nodes.slice(1));
    expect(avec.edges).toEqual(sans.edges);
  });

  it("LES PERCUSSIONS NE JOUENT PAS SUR UN SON, ni la batterie ni les claves", () => {
    const g = batir("une valse avec les claves, la batterie au son 1, les claves au son 2", [1, 2]);
    expect(g.sons).toEqual([]);
    // Dans l'ordre où la phrase les nomme : les claves d'abord.
    expect(g.ecarts.map((e) => e.fr)).toEqual([
      "« claves » ne joue pas sur un son : ses notes nomment des percussions, non des hauteurs",
      "« batterie » ne joue pas sur un son : ses notes nomment des percussions, non des hauteurs",
    ]);
  });

  it("UN SON DÉJÀ PRIS, ou un son qui n'existe pas", () => {
    const g = batir("la mélodie au son 1, la basse au son 1, la nappe au son 4", [1]);
    expect(g.sons.map((s) => s.role)).toEqual(["melodie"]);
    expect(g.ecarts.map((e) => e.fr)).toEqual([
      "« Son 1 » joue déjà « melodie » : « basse » reste sur son instrument",
      "« nappe » : il n'y a pas de son 4, les sons vont de 1 à 3",
    ]);
  });

  it("la banque et le sampler d'une voix sans son se taisent, ceux d'une percussion se disent", () => {
    const grille = lireGrille(`${grilleParDefaut("fr")}\n\n[niveaux]\nfort => melodie.sampler.Volume=90 ; batterie.sampler.Volume=90`);
    const g = batirGraphe(lirePhrase("une valse, fort", grille), CATALOGUE, "", []);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["batterie.sampler : la voix « batterie » n'a pas de nœud « sampler »"]);
  });
});

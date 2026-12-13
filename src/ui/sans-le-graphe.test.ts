// ui/sans-le-graphe.test.ts — Ce que met de côté « Ouvrir sans le graphe en cours », et la marque de chute.
//
// CE QUE CE FICHIER TIENT (D3-C, 2026-12-13). La marque d'une chute se relève une fois par chargement,
// même quand React construit deux fois la frontière. Ce qui part dans le fichier est exactement ce
// qu'un rechargement relirait, et après l'effacement un rechargement ne relit plus rien : ni graphe,
// ni fichier courant. Un dialogue fermé n'efface rien ; l'en-cours d'une autre fenêtre reste le sien.
// D40-A (même jour) : le fichier porte, sur son nœud, la prise que la fenêtre écrivait ou avait reprise,
// et sa note part avec le fichier écrit, pas avant.
import { afterEach, describe, expect, it, vi } from "vitest";

import { lireDemarrage, type Stockage } from "./fenetre";
import { CLE_CHUTE, mettreDeCoteLeGrapheEnCours, noterLaChute, releverLaChute } from "./sans-le-graphe";

function stockageEnMemoire(depart: Record<string, string> = {}): Stockage & { tout: () => Record<string, string> } {
  const m = new Map(Object.entries(depart));
  return {
    getItem: (c) => m.get(c) ?? null,
    setItem: (c, v) => { m.set(c, String(v)); },
    removeItem: (c) => { m.delete(c); },
    tout: () => Object.fromEntries(m),
  };
}

const graphe = (fenetre: string) => JSON.stringify({ nodes: [{ id: "n1" }], edges: [], fenetre });
const JOUR = new Date("2026-12-13T10:00:00Z");

/** Une fenêtre « f1 » rechargée : son identifiant est dans sa copie, comme `lireDemarrage` l'y pose. */
function fenetreF1(partage: Record<string, string>, propre: Record<string, string> = {}) {
  return {
    partage: stockageEnMemoire(partage),
    propre: stockageEnMemoire({ "attic-fenetre-id": "f1", ...propre }),
  };
}
const auRechargement = (s: ReturnType<typeof fenetreF1>) =>
  lireDemarrage({ recherche: "", navigation: "reload", partage: s.partage, propre: s.propre });

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("la marque d'une chute", () => {
  it("SE RELÈVE UNE FOIS, ET S'EFFACE : la page d'après ne la revoit pas", () => {
    const s = stockageEnMemoire();
    expect(releverLaChute(s)).toBe(false);
    noterLaChute(s);
    expect(s.getItem(CLE_CHUTE)).not.toBeNull();
    expect(releverLaChute(s)).toBe(true);
    expect(releverLaChute(s)).toBe(false);
  });

  it("SE RELÈVE UNE FOIS PAR CHARGEMENT, même si React construit deux fois la frontière", async () => {
    const s = stockageEnMemoire({ [CLE_CHUTE]: "2026-12-13T10:00:00Z" });
    vi.stubGlobal("sessionStorage", s);
    const { chuteAvantCeChargement } = await import("./sans-le-graphe");
    expect(chuteAvantCeChargement()).toBe(true);
    expect(chuteAvantCeChargement(), "le second relevé a perdu la chute que le premier a effacée").toBe(true);
    expect(s.getItem(CLE_CHUTE)).toBeNull();
  });
});

describe("mettre de côté le graphe en cours", () => {
  it("MET DANS UN FICHIER .json CE QUE RELIRAIT LE RECHARGEMENT, puis l'efface avec son fichier courant", async () => {
    const s = fenetreF1(
      { "attic-encours": graphe("f1"), "attic-current-file-path": "C:/projet.json" },
      { "attic-encours": graphe("f1"), "attic-current-file-path": "C:/projet.json" },
    );
    expect(auRechargement(s).encours, "la semence ne serait pas relue").toBe(graphe("f1"));
    const sauvegarderFichier = vi.fn(async () => "C:/de-cote.json");
    const r = await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: { sauvegarderFichier }, maintenant: JOUR });
    expect(r).toEqual({ issue: "mis-de-cote", ou: "C:/de-cote.json" });
    expect(sauvegarderFichier).toHaveBeenCalledWith({
      defaultPath: "attic-mis-de-cote-2026-12-13.json",
      filters: [{ name: "Workflow Attic", extensions: ["json"] }],
      data: graphe("f1"),
    });
    // Le rechargement qui suit ouvre un canevas vide, sans fichier courant à réécrire.
    expect(auRechargement(s)).toMatchObject({ encours: null, fichier: null });
    expect(s.partage.tout()).toEqual({});
  });

  it("UN DIALOGUE FERMÉ N'EFFACE RIEN, ni l'en-cours partagé ni la copie de la fenêtre", async () => {
    const s = fenetreF1(
      { "attic-encours": graphe("f1"), "attic-current-file-path": "C:/projet.json" },
      { "attic-encours": graphe("f1"), "attic-current-file-path": "C:/projet.json" },
    );
    const avant = { partage: s.partage.tout(), propre: s.propre.tout() };
    const r = await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: { sauvegarderFichier: async () => null } });
    expect(r).toEqual({ issue: "abandon" });
    expect({ partage: s.partage.tout(), propre: s.propre.tout() }).toEqual(avant);
  });

  it("L'EN-COURS SIGNÉ D'UNE AUTRE FENÊTRE RESTE LE SIEN : seule la copie de celle-ci part", async () => {
    const s = fenetreF1(
      { "attic-encours": graphe("f2"), "attic-current-file-path": "C:/autre.json" },
      { "attic-encours": graphe("f1"), "attic-current-file-path": "C:/projet.json" },
    );
    const sauvegarderFichier = vi.fn(async (_o: { data: string }) => "C:/de-cote.json");
    await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: { sauvegarderFichier } });
    expect(sauvegarderFichier.mock.calls[0][0].data).toBe(graphe("f1"));
    expect(s.partage.tout()).toEqual({ "attic-encours": graphe("f2"), "attic-current-file-path": "C:/autre.json" });
    expect(auRechargement(s)).toMatchObject({ encours: null, fichier: null });
  });

  it("EN MODE WEB, LE GRAPHE SE TÉLÉCHARGE, puis s'efface", async () => {
    const s = fenetreF1({ "attic-encours": graphe("f1") });
    const telecharger = vi.fn();
    const r = await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: undefined, telecharger, maintenant: JOUR });
    expect(r).toEqual({ issue: "mis-de-cote", ou: null });
    expect(telecharger).toHaveBeenCalledWith(graphe("f1"), "attic-mis-de-cote-2026-12-13.json");
    expect(auRechargement(s).encours).toBeNull();
  });

  it("SANS EN-COURS, IL N'Y A RIEN À METTRE DE CÔTÉ, et aucun dialogue ne s'ouvre", async () => {
    const s = fenetreF1({});
    const sauvegarderFichier = vi.fn(async () => "C:/de-cote.json");
    expect(await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: { sauvegarderFichier } })).toEqual({ issue: "rien" });
    expect(sauvegarderFichier).not.toHaveBeenCalled();
  });
});

// ═══ D40-A : le fichier porte les prises que la fenêtre écrivait, et leurs notes partent avec lui ═══
const ANCIENNE = "C:/prises/ancienne.webm";
const NEUVE = "C:/prises/neuve.webm";
const enregistreur = (chemin: string | null) => ({ id: "r", data: chemin ? { enregistrementChemin: chemin } : {} });
const avecNoeuds = (...nodes: unknown[]) => JSON.stringify({ nodes, edges: [], fenetre: "f1" });
const note = (o: { fenetre?: string; reprisePar?: string; chemin?: string; avant?: string | null }) => ({
  id: "r", fenetre: o.fenetre ?? "f1", porte: "enregistrementBlob", cle: "enregistrementChemin",
  chemin: o.chemin ?? NEUVE, avant: o.avant === undefined ? ANCIENNE : o.avant, complete: true,
  ...(o.reprisePar ? { reprisePar: o.reprisePar } : {}),
});
const notees = (...n: unknown[]) => ({ "attic-prises-en-cours": JSON.stringify(n) });
const ecritDans = (f: ReturnType<typeof vi.fn>) => JSON.parse((f.mock.calls[0][0] as { data: string }).data);

describe("le graphe mis de côté porte les prises de sa fenêtre (D40-A)", () => {
  it("LA PRISE VA SUR LE NŒUD QUI GARDAIT SON CHEMIN D'AVANT, et sa note part une fois le fichier écrit", async () => {
    const autre = note({ fenetre: "f2", chemin: "C:/prises/autre.webm" });
    const s = fenetreF1({ "attic-encours": avecNoeuds(enregistreur(ANCIENNE), { id: "n", data: {} }), ...notees(note({}), autre) });
    const sauvegarderFichier = vi.fn(async (_o: { data: string }) => "C:/de-cote.json");
    await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: { sauvegarderFichier } });
    const ecrit = ecritDans(sauvegarderFichier);
    expect(ecrit.nodes, "le fichier porte la prise d'avant, et la nouvelle n'est plus rattachée à rien")
      .toEqual([enregistreur(NEUVE), { id: "n", data: {} }]);
    expect(ecrit).toMatchObject({ edges: [], fenetre: "f1" });
    expect(JSON.parse(s.partage.tout()["attic-prises-en-cours"]), "la note d'une autre fenêtre reste la sienne").toEqual([autre]);
  });

  it("UNE PRISE QUE LA FENÊTRE A REPRISE APRÈS UNE MORT (D34-A) Y VA AUSSI, et en mode web de même", async () => {
    const s = fenetreF1({ "attic-encours": avecNoeuds(enregistreur(null)), ...notees(note({ fenetre: "morte", reprisePar: "f1", avant: null })) });
    const telecharger = vi.fn();
    await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: undefined, telecharger });
    expect(JSON.parse(telecharger.mock.calls[0][0] as string).nodes).toEqual([enregistreur(NEUVE)]);
    expect(s.partage.tout()["attic-prises-en-cours"]).toBeUndefined();
  });

  it("UN DIALOGUE FERMÉ GARDE LA NOTE : la page rechargée rendra la prise à son nœud", async () => {
    const s = fenetreF1({ "attic-encours": avecNoeuds(enregistreur(ANCIENNE)), ...notees(note({})) });
    const avant = s.partage.tout();
    await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: { sauvegarderFichier: async () => null } });
    expect(s.partage.tout()).toEqual(avant);
  });

  it("UN NŒUD QUI A REÇU UNE AUTRE PRISE DEPUIS GARDE LA SIENNE, et le graphe part tel quel, au caractère près", async () => {
    const encours = avecNoeuds(enregistreur("C:/prises/depuis.webm"));
    const s = fenetreF1({ "attic-encours": encours, ...notees(note({})) });
    const sauvegarderFichier = vi.fn(async (_o: { data: string }) => "C:/de-cote.json");
    await mettreDeCoteLeGrapheEnCours({ ...s, id: "f1", pont: { sauvegarderFichier } });
    expect(sauvegarderFichier.mock.calls[0][0].data).toBe(encours);
  });
});

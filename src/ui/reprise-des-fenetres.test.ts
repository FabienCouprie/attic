// ui/reprise-des-fenetres.test.ts — Chaque fenêtre a sa reprise, et la relance les rouvre toutes (D60-A).
//
// MESURÉ DANS ELECTRON LE 2026-12-14 : deux graphes sans fichier dans deux fenêtres, Attic quitté ; la
// relance n'a rouvert qu'une fenêtre, celle qui avait bougé en dernier, et l'autre graphe n'était plus dans
// aucune clé du stockage. Ces cas tiennent la règle sans fenêtre : les stockages sont des témoins, et
// `lireDemarrage` reçoit l'adresse que le processus principal donne à chaque fenêtre.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLE_ENCOURS, CLE_FICHIER, ecrireEncours, ecrireEncoursPropre, lireDemarrage, partirSeule } from "./fenetre";
import {
  CLE_REPRISE, choisirAuLancement, lesReprises, MARQUE_DE_FENETRE, noterLaReprise, oublierLaReprise, rouvrirLesAutres,
  type StockageParcouru,
} from "./reprise-des-fenetres";
import { noterLaPrise, prisesNotees, reprendreLesPrises } from "./prises-notees";
import { mettreDeCoteLeGrapheEnCours } from "./sans-le-graphe";

/** Un stockage qu'on peut parcourir, comme `localStorage`. */
function stockage(depart: Record<string, string> = {}): StockageParcouru & { carte: Map<string, string> } {
  const carte = new Map(Object.entries(depart));
  return {
    carte,
    getItem: (k) => carte.get(k) ?? null,
    setItem: (k, v) => { carte.set(k, String(v)); },
    removeItem: (k) => { carte.delete(k); },
    key: (i) => [...carte.keys()][i] ?? null,
    get length() { return carte.size; },
  };
}

/** Un en-cours signé de `fenetre`, écrit à `date`, qui porte un nœud. */
const encours = (fenetre: string, noeud: string, date: string) =>
  JSON.stringify({ nodes: [{ id: noeud }], edges: [], date, fenetre });

const reprise = (fenetre: string, noeud: string, date: string, fichier: string | null = null) =>
  [CLE_REPRISE + fenetre, JSON.stringify({ encours: encours(fenetre, noeud, date), fichier })] as const;

afterEach(() => { vi.unstubAllGlobals(); });

describe("chaque fenêtre écrit sa reprise (D60-A)", () => {
  it("L'EN-COURS ET LA COPIE DE LA FENÊTRE écrivent aussi sa reprise, signée, avec son fichier", () => {
    const partage = stockage(), propre = stockage();
    ecrireEncours({ nodes: [{ id: "a" }] }, "A.json", { partage, propre, id: "f1", reprise: true });
    const r = JSON.parse(partage.carte.get(`${CLE_REPRISE}f1`)!) as { encours: string; fichier: string };
    expect(r.fichier).toBe("A.json");
    expect(r.encours).toBe(partage.carte.get(CLE_ENCOURS));
    expect(JSON.parse(r.encours).fenetre).toBe("f1");

    ecrireEncoursPropre({ nodes: [{ id: "b" }] }, null, { partage, propre, id: "f2", reprise: true });
    expect(JSON.parse(partage.carte.get(CLE_ENCOURS)!).fenetre, "l'en-cours partagé reste à l'autre").toBe("f1");
    expect(JSON.parse(JSON.parse(partage.carte.get(`${CLE_REPRISE}f2`)!).encours).nodes[0].id,
      "la fenêtre qui n'a pas bougé en dernier se rouvre aussi, avec son dernier geste").toBe("b");
  });

  it("HORS D'ELECTRON, aucune reprise : un onglet n'a pas de relance qui le rouvre", () => {
    const partage = stockage();
    ecrireEncours({ nodes: [] }, null, { partage, propre: stockage(), id: "f1" });
    expect([...partage.carte.keys()].some((k) => k.startsWith(CLE_REPRISE))).toBe(false);
    vi.stubGlobal("api", { nouvelleFenetre: () => {} });
    ecrireEncours({ nodes: [] }, null, { partage, propre: stockage(), id: "f1" });
    expect(partage.carte.has(`${CLE_REPRISE}f1`), "dans Electron, la reprise est écrite par défaut").toBe(true);
  });

  it("OUBLIER LA REPRISE l'efface avec la marque de relecture de la fenêtre (D63-A), et rien d'une autre", () => {
    const partage = stockage({ [`${MARQUE_DE_FENETRE}f1`]: "{\"morts\":1}", [`${MARQUE_DE_FENETRE}f2`]: "{\"morts\":0}" });
    oublierLaReprise(partage, "f1");
    expect([...partage.carte.keys()]).toEqual([`${MARQUE_DE_FENETRE}f2`]);
  });

  it("OUBLIER LA REPRISE l'efface, et la mise de côté d'un graphe tombé l'oublie aussi", async () => {
    const partage = stockage(Object.fromEntries([reprise("f1", "a", "2026-12-14T10:00:00Z")]));
    partage.setItem(CLE_ENCOURS, encours("f1", "a", "2026-12-14T10:00:00Z"));
    oublierLaReprise(partage, "inconnue");
    expect(lesReprises(partage)).toHaveLength(1);
    await mettreDeCoteLeGrapheEnCours({ partage, propre: stockage(), id: "f1", pont: { sauvegarderFichier: async () => "C:/mis.json" } });
    expect(lesReprises(partage), "la relance rouvrirait la fenêtre sur le graphe qui la fait tomber").toEqual([]);
  });
});

describe("la relance rouvre chaque fenêtre (D60-A)", () => {
  const A = reprise("fa-1", "a", "2026-12-14T10:00:00Z", "A.json");
  const B = reprise("fb-2", "b", "2026-12-14T11:00:00Z");

  it("LA PREMIÈRE FENÊTRE PREND LA REPRISE QUE L'EN-COURS PARTAGÉ SIGNE, sous son identifiant, et rouvre l'autre", () => {
    const partage = stockage(Object.fromEntries([A, B]));
    partage.setItem(CLE_ENCOURS, encours("fa-1", "a", "2026-12-14T10:00:00Z"));
    const propre = stockage();
    const d = lireDemarrage({ recherche: "", navigation: "navigate", partage, propre, nouvelId: () => "neuve" });
    expect(d).toMatchObject({ origine: "lancement", id: "fa-1", fichier: "A.json", autres: ["fb-2"] });
    expect(JSON.parse(d.encours!).nodes[0].id).toBe("a");
    expect(propre.getItem("attic-fenetre-id"), "rechargée, elle garde l'identifiant repris").toBe("fa-1");
  });

  it("L'EN-COURS PARTAGÉ SIGNÉ D'UNE FENÊTRE PARTIE SEULE : la reprise la plus récente", () => {
    const partage = stockage(Object.fromEntries([A, B]));
    partage.setItem(CLE_ENCOURS, encours("partie", "x", "2026-12-14T12:00:00Z"));
    expect(choisirAuLancement(lesReprises(partage), partage.getItem(CLE_ENCOURS), "partie"))
      .toMatchObject({ prise: { id: "fb-2" }, autres: ["fa-1"] });
  });

  it("UNE SEMENCE (en-cours sans signature) est prise comme avant, et toutes les reprises se rouvrent", () => {
    const partage = stockage(Object.fromEntries([A]));
    partage.setItem(CLE_ENCOURS, JSON.stringify({ nodes: [{ id: "semence" }] }));
    const d = lireDemarrage({ recherche: "", navigation: "navigate", partage, propre: stockage(), nouvelId: () => "neuve" });
    expect(d).toMatchObject({ origine: "lancement", id: "neuve", autres: ["fa-1"] });
    expect(JSON.parse(d.encours!).nodes[0].id).toBe("semence");
  });

  it("SANS REPRISE, RIEN NE CHANGE : l'en-cours partagé et son fichier, sous un identifiant neuf", () => {
    const partage = stockage({ [CLE_ENCOURS]: encours("vieille", "v", "2026-12-01T00:00:00Z"), [CLE_FICHIER]: "V.json" });
    const d = lireDemarrage({ recherche: "", navigation: "navigate", partage, propre: stockage(), nouvelId: () => "neuve" });
    expect(d).toMatchObject({ origine: "lancement", id: "neuve", fichier: "V.json", autres: [] });
  });

  it("UNE FENÊTRE PARTIE SEULE NE REVIENT PAS (D64-A), même quand aucune fenêtre restée n'a de reprise", () => {
    // MESURÉ DANS ELECTRON LE 2026-12-14 : la seule fenêtre restée, neuve et jamais touchée, la relance
    // reprenait l'en-cours partagé de la fenêtre partie, graphe « fermé sans l'enregistrer » compris.
    const partage = stockage({ ...Object.fromEntries([reprise("partie", "x", "2026-12-14T12:00:00Z", "X.json")]),
      [CLE_ENCOURS]: encours("partie", "x", "2026-12-14T12:00:00Z"), [CLE_FICHIER]: "X.json" });
    partirSeule(partage, "partie");
    expect([...partage.carte.keys()], "ni sa reprise, ni l'en-cours partagé, ni son fichier").toEqual([]);
    const d = lireDemarrage({ recherche: "", navigation: "navigate", partage, propre: stockage(), nouvelId: () => "neuve" });
    expect(d).toMatchObject({ origine: "lancement", encours: null, fichier: null, autres: [] });
  });

  it("PARTIE SEULE, ELLE LAISSE L'EN-COURS PARTAGÉ D'UNE AUTRE, et une semence : seule sa signature l'efface", () => {
    const autre = encours("autre", "w", "2026-12-14T12:00:00Z");
    const partage = stockage({ [CLE_ENCOURS]: autre, [CLE_FICHIER]: "W.json" });
    partirSeule(partage, "partie");
    expect(partage.carte.get(CLE_ENCOURS)).toBe(autre);
    expect(partage.carte.get(CLE_FICHIER)).toBe("W.json");
    const semence = JSON.stringify({ nodes: [{ id: "semence" }] });
    partage.setItem(CLE_ENCOURS, semence);
    partirSeule(partage, "partie");
    expect(partage.carte.get(CLE_ENCOURS)).toBe(semence);
  });

  it("LANCÉE SANS REPRISE, LA FENÊTRE EN PREND UNE TOUT DE SUITE : sans geste, une autre l'aurait effacée de la relance", () => {
    vi.stubGlobal("api", { nouvelleFenetre: () => {} });
    const partage = stockage({ [CLE_ENCOURS]: encours("vieille", "v", "2026-12-01T00:00:00Z"), [CLE_FICHIER]: "V.json" });
    lireDemarrage({ recherche: "", navigation: "navigate", partage, propre: stockage(), nouvelId: () => "neuve" });
    const [r, ...rien] = lesReprises(partage);
    expect(rien).toEqual([]);
    expect(r).toMatchObject({ id: "neuve", fichier: "V.json" });
    expect(JSON.parse(r.encours)).toMatchObject({ fenetre: "neuve", nodes: [{ id: "v" }] });
    // Une autre fenêtre bouge ensuite : la relance rend les deux.
    noterLaReprise(partage, "autre", encours("autre", "w", "2026-12-14T12:00:00Z"), null);
    partage.setItem(CLE_ENCOURS, encours("autre", "w", "2026-12-14T12:00:00Z"));
    expect(lireDemarrage({ recherche: "", navigation: "navigate", partage, propre: stockage() })).toMatchObject({ id: "autre", autres: ["neuve"] });
  });

  it("UNE FENÊTRE ROUVERTE reprend la sienne par son adresse ; une reprise absente la fait naître vide", () => {
    const partage = stockage(Object.fromEntries([A, B]));
    const d = lireDemarrage({ recherche: "?fenetre=reprise&reprise=fa-1", navigation: "navigate", partage, propre: stockage(), nouvelId: () => "neuve" });
    expect(d).toMatchObject({ origine: "reprise", id: "fa-1", fichier: "A.json" });
    const vide = lireDemarrage({ recherche: "?fenetre=reprise&reprise=perdue", navigation: "navigate", partage, propre: stockage(), nouvelId: () => "neuve" });
    expect(vide).toMatchObject({ origine: "nouvelle", id: "neuve", encours: null, fichier: null });
  });

  it("ROUVRIR LES AUTRES demande une fenêtre par reprise au processus principal", () => {
    const nouvelleFenetre = vi.fn();
    vi.stubGlobal("api", { nouvelleFenetre });
    rouvrirLesAutres(["fb-2", "fc-3"]);
    expect(nouvelleFenetre.mock.calls).toEqual([[{ reprise: "fb-2" }], [{ reprise: "fc-3" }]]);
  });

  it("LES PRISES DES FENÊTRES QUE LE LANCEMENT ROUVRE LEUR RESTENT ; celles d'aucune fenêtre partent, comme avant", () => {
    const s = stockage();
    for (const fenetre of ["fb-2", "morte"]) {
      noterLaPrise({ id: "rec", fenetre, porte: "p", cle: "c", chemin: `C:/${fenetre}.webm`, avant: null }, s);
    }
    reprendreLesPrises([], null, true, "fa-1", s, ["fb-2"]);
    expect(prisesNotees(s).map((n) => n.fenetre)).toEqual(["fb-2"]);
    noterLaReprise(s, "fb-2", encours("fb-2", "rec", "2026-12-14T11:00:00Z"), null);
    const { reprises } = reprendreLesPrises([{ id: "rec", data: {} }], "fb-2", false, "fb-2", s);
    expect(reprises.map((r) => r.chemin), "rouverte, la fenêtre reprend sa prise").toEqual(["C:/fb-2.webm"]);
  });
});

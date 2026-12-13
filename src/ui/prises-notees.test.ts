// ui/prises-notees.test.ts — Une prise notée revient à son nœud, et seulement au sien (D21-C).
import { describe, expect, it } from "vitest";
import {
  noterLaPrise, oublierLaPrise, oublierLesPrisesConnues, priseComplete, prisesNotees, reprendreLesPrises,
  type PriseNotee,
} from "./prises-notees";
import { ecrireEncours, ecrireEncoursPropre } from "./fenetre";

function stockage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

const note = (o: Partial<PriseNotee> = {}): PriseNotee => ({
  id: "r", fenetre: "A", porte: "enregistrementBlob", cle: "enregistrementChemin",
  chemin: "D:/t/prises/p1.webm", avant: null, ...o,
});
const noeud = (id: string, chemin?: string) => ({ id, data: { ficheId: "enregistreur-audio", ...(chemin ? { enregistrementChemin: chemin } : {}) } });

describe("les prises notées", () => {
  it("UNE NOUVELLE PRISE DU MÊME NŒUD, DANS LA MÊME FENÊTRE, REMPLACE LA NOTE D'AVANT ; une autre fenêtre garde la sienne", () => {
    const s = stockage();
    noterLaPrise(note(), s);
    noterLaPrise(note({ fenetre: "B", chemin: "D:/t/prises/b.webm" }), s);
    noterLaPrise(note({ chemin: "D:/t/prises/p2.webm" }), s);
    expect(prisesNotees(s).map((n) => `${n.fenetre}:${n.chemin}`)).toEqual(["B:D:/t/prises/b.webm", "A:D:/t/prises/p2.webm"]);
  });

  it("COMPLÈTE, puis OUBLIÉE, par son chemin", () => {
    const s = stockage();
    noterLaPrise(note(), s);
    priseComplete("D:/t/prises/p1.webm", s);
    expect(prisesNotees(s)[0].complete).toBe(true);
    oublierLaPrise("D:/t/prises/p1.webm", s);
    expect(prisesNotees(s)).toEqual([]);
  });

  it("UNE NOTE ILLISIBLE N'EN EST PAS UNE", () => {
    const s = stockage();
    s.setItem("attic-prises-en-cours", "{pas du json");
    expect(prisesNotees(s)).toEqual([]);
    s.setItem("attic-prises-en-cours", JSON.stringify([{ id: 3 }, note()]));
    expect(prisesNotees(s)).toHaveLength(1);
  });
});

describe("l'en-cours écrit efface les notes qu'il rend inutiles", () => {
  it("SEULEMENT QUAND SON NŒUD PORTE LE CHEMIN, ET DANS LA FENÊTRE QUI L'ÉCRIT", () => {
    const s = stockage();
    noterLaPrise(note(), s);
    noterLaPrise(note({ id: "r2", chemin: "D:/t/prises/r2.webm" }), s);
    noterLaPrise(note({ fenetre: "B", chemin: "D:/t/prises/b.webm" }), s);
    oublierLesPrisesConnues({ nodes: [noeud("r")] }, "A", s);
    expect(prisesNotees(s), "le nœud ne porte pas encore la prise").toHaveLength(3);
    oublierLesPrisesConnues({ nodes: [noeud("r", "D:/t/prises/p1.webm"), noeud("r2"), noeud("r", "x")] }, "A", s);
    expect(prisesNotees(s).map((n) => n.chemin)).toEqual(["D:/t/prises/r2.webm", "D:/t/prises/b.webm"]);
    oublierLesPrisesConnues({ nodes: [noeud("r", "D:/t/prises/b.webm")] }, "A", s);
    expect(prisesNotees(s), "la note d'une autre fenêtre reste").toHaveLength(2);
  });

  it("PAR `ecrireEncours` ET `ecrireEncoursPropre`, LES DEUX ÉCRITURES DE L'EN-COURS", () => {
    const partage = stockage();
    const propre = stockage();
    noterLaPrise(note(), partage);
    ecrireEncours({ nodes: [noeud("r", "D:/t/prises/p1.webm")] }, null, { partage, propre, id: "A" });
    expect(prisesNotees(partage)).toEqual([]);
    noterLaPrise(note(), partage);
    ecrireEncoursPropre({ nodes: [noeud("r", "D:/t/prises/p1.webm")] }, null, { partage, propre, id: "A" });
    expect(prisesNotees(partage), "la copie de la fenêtre seule suffit : c'est elle que son rechargement relit").toEqual([]);
  });
});

describe("la séance reprise rend les prises à leurs nœuds", () => {
  it("UNE PRISE COUPÉE REVIENT, PAR SON CHEMIN, SUR LE NŒUD QUI GARDAIT CELUI D'AVANT", () => {
    const s = stockage();
    noterLaPrise(note({ avant: "D:/t/prises/vieille.webm" }), s);
    const { noeuds, reprises } = reprendreLesPrises([noeud("r", "D:/t/prises/vieille.webm"), noeud("n")], "A", false, "A", s);
    expect(noeuds[0].data.enregistrementChemin).toBe("D:/t/prises/p1.webm");
    expect(noeuds[1]).toEqual(noeud("n"));
    expect(reprises).toEqual([{ id: "r", porte: "enregistrementBlob", chemin: "D:/t/prises/p1.webm", coupee: true }]);
    expect(prisesNotees(s), "la note rendue attend l'en-cours qui la portera (D34-A)").toEqual([{ ...note({ avant: "D:/t/prises/vieille.webm" }), reprisePar: "A" }]);
  });

  it("UNE PRISE COMPLÈTE REVIENT AUSSI, MAIS N'EST PAS DITE COUPÉE", () => {
    const s = stockage();
    noterLaPrise({ ...note(), complete: true }, s);
    const { reprises } = reprendreLesPrises([noeud("r")], "A", false, "A", s);
    expect(reprises[0].coupee).toBe(false);
  });

  it("UN NŒUD QUI GARDE UN AUTRE CHEMIN QUE CELUI D'AVANT A REÇU UNE PRISE DEPUIS : la note est périmée, et s'efface", () => {
    const s = stockage();
    noterLaPrise(note({ avant: null }), s);
    const { noeuds, reprises } = reprendreLesPrises([noeud("r", "D:/t/prises/plus-recente.webm")], "A", false, "A", s);
    expect(noeuds[0].data.enregistrementChemin).toBe("D:/t/prises/plus-recente.webm");
    expect(reprises).toEqual([]);
    expect(prisesNotees(s)).toEqual([]);
  });

  it("SEULES LES PRISES DE LA FENÊTRE QUI A SIGNÉ L'EN-COURS ; au rechargement, celles des autres restent", () => {
    const s = stockage();
    noterLaPrise(note({ fenetre: "B" }), s);
    const { reprises } = reprendreLesPrises([noeud("r")], "A", false, "A", s);
    expect(reprises).toEqual([]);
    expect(prisesNotees(s)).toHaveLength(1);
    expect(reprendreLesPrises([noeud("r")], null, false, "A", s).reprises, "un en-cours sans signature n'en reprend aucune").toEqual([]);
  });

  it("AU LANCEMENT, TOUTES LES NOTES QUI NE RENDENT RIEN S'EFFACENT : aucune fenêtre ne survit à l'application", () => {
    const s = stockage();
    noterLaPrise(note({ fenetre: "B" }), s);
    noterLaPrise(note(), s);
    reprendreLesPrises([], null, true, "C", s);
    expect(prisesNotees(s)).toEqual([]);
  });
});

describe("une seconde mort avant l'en-cours ne perd pas la prise (D34-A)", () => {
  // MESURÉ LE 2026-12-13 : le dialogue de la reprise laissé ouvert, ou Attic tué 1,2 s après l'avoir
  // fermé, la séance suivante rendait le nœud sans sa prise. W1 est la fenêtre morte pendant la prise,
  // W2 celle qui la reprend au lancement et meurt à son tour, W3 la suivante.
  it("LA NOTE RENDUE RESTE, ET LA SÉANCE D'APRÈS LA REND ENCORE, PAR LA SIGNATURE DE L'EN-COURS QUI N'A PAS CHANGÉ", () => {
    const s = stockage();
    noterLaPrise(note({ fenetre: "W1" }), s);
    expect(reprendreLesPrises([noeud("r")], "W1", true, "W2", s).reprises).toHaveLength(1);
    const { noeuds, reprises } = reprendreLesPrises([noeud("r")], "W1", true, "W3", s);
    expect(noeuds[0].data.enregistrementChemin).toBe("D:/t/prises/p1.webm");
    expect(reprises, "toujours coupée : c'est la même prise").toEqual([{ id: "r", porte: "enregistrementBlob", chemin: "D:/t/prises/p1.webm", coupee: true }]);
    expect(prisesNotees(s).map((n) => n.reprisePar)).toEqual(["W3"]);
  });

  it("L'EN-COURS DE LA FENÊTRE QUI REPREND L'EFFACE DÈS QU'IL PORTE LA PRISE ; pas avant", () => {
    const s = stockage();
    noterLaPrise(note({ fenetre: "W1" }), s);
    reprendreLesPrises([noeud("r")], "W1", true, "W2", s);
    oublierLesPrisesConnues({ nodes: [noeud("r")] }, "W2", s);
    expect(prisesNotees(s), "écrit avant que le nœud porte la prise").toHaveLength(1);
    oublierLesPrisesConnues({ nodes: [noeud("r", "D:/t/prises/p1.webm")] }, "W9", s);
    expect(prisesNotees(s), "une autre fenêtre ne l'efface pas").toHaveLength(1);
    oublierLesPrisesConnues({ nodes: [noeud("r", "D:/t/prises/p1.webm")] }, "W2", s);
    expect(prisesNotees(s)).toEqual([]);
  });

  it("L'EN-COURS ÉCRIT SANS LA PRISE, SIGNÉ DE LA FENÊTRE QUI REPREND, LA LAISSE À LA SÉANCE SUIVANTE", () => {
    const s = stockage();
    noterLaPrise(note({ fenetre: "W1" }), s);
    reprendreLesPrises([noeud("r")], "W1", true, "W2", s);
    expect(reprendreLesPrises([noeud("r")], "W2", true, "W3", s).reprises).toHaveLength(1);
  });

  it("PAR `ecrireEncours`, QUI SIGNE DE LA FENÊTRE QUI REPREND", () => {
    const partage = stockage();
    const propre = stockage();
    noterLaPrise(note({ fenetre: "W1" }), partage);
    reprendreLesPrises([noeud("r")], "W1", true, "W2", partage);
    ecrireEncours({ nodes: [noeud("r", "D:/t/prises/p1.webm")] }, null, { partage, propre, id: "W2" });
    expect(prisesNotees(partage)).toEqual([]);
  });

  it("UNE NOTE RENDUE DONT LE NŒUD A REÇU UNE AUTRE PRISE DEPUIS S'EFFACE À LA REPRISE SUIVANTE", () => {
    const s = stockage();
    noterLaPrise(note({ fenetre: "W1" }), s);
    reprendreLesPrises([noeud("r")], "W1", true, "W2", s);
    expect(reprendreLesPrises([noeud("r", "D:/t/prises/p2.webm")], "W2", true, "W3", s).reprises).toEqual([]);
    expect(prisesNotees(s)).toEqual([]);
  });
});

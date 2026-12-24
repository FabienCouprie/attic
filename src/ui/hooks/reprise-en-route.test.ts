// @vitest-environment jsdom
// ui/hooks/reprise-en-route.test.ts — Pendant qu'un graphe en remplace un autre, rien ne s'écrit de celui qui s'en va, et le
// dernier ouvert l'emporte.
//
// ═══ LES DÉFAUTS, TROUVÉS PAR LA SECONDE REVUE DU 2026-12-24 ═══
//
// AU LANCEMENT, LE FICHIER COURANT EST DÉJÀ CELUI DE LA SÉANCE, ET LE CANEVAS EST ENCORE VIDE : ses fichiers se relisent
// un par un, plusieurs secondes quand ils sont lourds. Pendant ce temps :
//   - fermer Attic, Ctrl+S ou le battement écrivaient ce canevas vide dans le projet, qui était perdu ;
//   - un projet ouvert était remplacé par la séance, enfin relue, et le battement l'écrivait dans son fichier.
//
// UNE OUVERTURE LENTE AVAIT LES MÊMES SUITES : deux projets demandés coup sur coup laissaient le plus long à lire, et un geste
// fait en attendant gardait à Ctrl+Z un pas sans son fichier, qui rendait l'ancien graphe sous le nouveau.
//
// LES CROCHETS SONT RENDUS ENSEMBLE, comme dans `App.tsx`, sur un pont qui tient un disque. Le son que nomme un graphe est
// relu à la demande du cas, qui décide donc de l'ordre des réponses.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre, supprimerMeta, tousLesMetas } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import type { Demarrage } from "../fenetre";
import { tenueDuFichier } from "../fichier-tenu";
import { creerMoteurDuCache } from "../moteur";
import { configurerRegistreUI } from "../registre-actif";
import { useEnCours } from "./useEnCours";
import { useHistorique } from "./useHistorique";
import { usePersistance } from "./usePersistance";

const repris = vi.hoisted(() => ({ demarrage: null as unknown }));
vi.mock("../fenetre", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../fenetre")>();
  return { ...reel, demarrage: () => (repris.demarrage as Demarrage | null) ?? reel.demarrage() };
});
/** La relecture des outils, que le cas peut faire échouer : elle ferait lever toute la reprise. */
const outils = vi.hoisted(() => ({ echouent: false }));
vi.mock("../outils-relus", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../outils-relus")>();
  return { ...reel, relireLesOutils: async (...a: Parameters<typeof reel.relireLesOutils>) => {
    if (outils.echouent) throw new Error("outil illisible");
    return reel.relireLesOutils(...a);
  } };
});
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
const A = "C:/p/A.json", B = "C:/p/B.json", C = "C:/p/C.json";
const son = (projet: string) => `C:/sons/${projet}.wav`;
const noeud = (id: string, x: number, chemin?: string): Noeud =>
  ({ id, type: "atelier", position: { x, y: 0 }, data: chemin ? { ficheId: "entree-audio", parametres: { Chemin: chemin } } : { ficheId: "comment", parametres: {} } });
const projet = (...nodes: Noeud[]) => JSON.stringify({ formatVersion: 1, nodes, edges: [] });
const places = (nodes?: Noeud[]) => nodes?.map((n) => `${n.id}@${n.position.x}`);
const surLeDisque = (chemin: string) => places((JSON.parse(disque.get(chemin) ?? "{}") as { nodes?: Noeud[] }).nodes);

let racine: Root | null = null;
let atelier: {
  p: ReturnType<typeof usePersistance>; h: ReturnType<typeof useHistorique>;
  setNodes: Dispatch<SetStateAction<Noeud[]>>; setFichier: (c: string | null) => void; fichier: string | null; noeuds: Noeud[];
};
let disque: Map<string, string>;
/** Les sons demandés et pas encore rendus, par leur chemin. */
let lectures: Map<string, (echoue?: boolean) => void>;
/** Ce que la boîte demande, et ce qu'on y répond : oui, sauf avis contraire. */
let questions: string[];
let reponse: boolean;
const createObjectURL = URL.createObjectURL;

/** La séance que la fenêtre reprend, ou aucune. */
async function lancer(encours: string | null, fichier: string | null) {
  repris.demarrage = { origine: "lancement", encours, fichier, id: "f" } satisfies Demarrage;
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>([]);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [pile, setPile] = useState<{ metaId: string; nom: string }[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(fichier);
    const [tenue] = useState(tenueDuFichier);
    const noeudsRef = useRef<Noeud[]>(nodes), aretesRef = useRef<Edge[]>(edges), grapheRacineRef = useRef(null);
    useEffect(() => { noeudsRef.current = nodes; aretesRef.current = edges; }, [nodes, edges]);
    const ouvertureANoterRef = useRef(false), moteur = useRef(creerMoteurDuCache());
    const envoyer = moteur.current.envoyer;
    const h = useHistorique({
      nodes, noeudsRef, aretesRef, grapheRacineRef, pile, currentFilePath, setNodes, setEdges, setSel: () => {}, setPile, setCurrentFilePath,
      envoyer, remettreAZero: () => {}, tenue,
    } as never);
    useEnCours({ pluginsVersion: 0, rfInstance, setNodes: setNodes as never, setEdges, ouvertureANoterRef, tenue, detacherLeFichier: () => setCurrentFilePath(null) });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: "",
      sauvegarderContexteCourant: () => {}, grapheRacineRef, setPile, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef, sauvegardeAutoActive: true, tenue,
      retenirAvantOuverture: h.retenirAvantOuverture, brancherFichierRendu: h.brancherFichierRendu,
    });
    atelier = { p, h, setNodes, setFichier: setCurrentFilePath, fichier: currentFilePath, noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const tour = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
/** Demande l'ouverture, et rend ce qu'elle a répondu : rien tant qu'un son demandé par le projet la retient. */
async function ouvrir(chemin: string) {
  let ouvert: boolean | undefined;
  await act(async () => {
    void atelier.p.importer(new File([disque.get(chemin)!], chemin.split("/").pop()!)).then((o) => { ouvert = o; });
    await new Promise((r) => setTimeout(r, 5));
  });
  return ouvert;
}
async function rendreLeSon(chemin: string, echoue = false) {
  expect([...lectures.keys()], "ce son n'est pas demandé : le cas ne prouverait rien").toContain(chemin);
  await act(async () => { lectures.get(chemin)!(echoue); });
  await tour();
}
const battre = async () => { let d: unknown; await act(async () => { d = await atelier.p.sauvegarderAuto(); }); return d; };
const deplacer = (x: number) => act(async () => { atelier.setNodes((ns) => ns.map((n) => ({ ...n, position: { x, y: 0 } }))); });

beforeEach(() => {
  disque = new Map([[A, projet(noeud("a", 10, son("A")))], [B, projet(noeud("b", 100))], [C, projet(noeud("c", 200))]]);
  lectures = new Map();
  questions = [];
  reponse = true;
  outils.echouent = false;
  localStorage.clear(); sessionStorage.clear();
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  URL.createObjectURL = () => "blob:son";
  vi.stubGlobal("alert", () => {});
  vi.stubGlobal("confirm", (m: unknown) => { questions.push(String(m)); return reponse; });
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    sauvegarderFichier: async (json: string, chemin: string) => { disque.set(chemin, json); return chemin; },
    ecrireFichier: async (chemin: string, json: string) => { disque.set(chemin, json); return true; },
    lireTexte: async (chemin: string) => disque.get(chemin) ?? null,
    lireFichierAudio: (chemin: string) => new Promise((r, rejeter) => {
      lectures.set(chemin, (echoue) => (echoue ? rejeter(new Error("disque débranché")) : r({ url: "", donnees: new Uint8Array(4), nom: "son.wav" })));
    }),
    ramenerFenetreDuFichier: async () => false,
    noterFichierCourant: () => {},
  });
});
afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  URL.createObjectURL = createObjectURL;
  for (const m of tousLesMetas()) supprimerMeta(m.id);
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

/** La séance de A, dont le fichier porte déjà tout, ou qui porte un changement qu'il n'a pas. */
const seance = (aJour: boolean) => JSON.stringify({ ...JSON.parse(projet(noeud("a", aJour ? 10 : 15, son("A")))), ...(aJour ? { fichierAJour: true } : {}) });

describe("pendant que la séance se relit", () => {
  it("LA SAUVEGARDE AUTOMATIQUE N'ÉCRIT PAS LE CANEVAS VIDE DANS LE PROJET : fermer Attic à ce moment le garde", async () => {
    await lancer(seance(true), A);
    await battre();
    expect(surLeDisque(A), "le projet a été écrasé par un canevas vide").toEqual(["a@10"]);
  });

  it("CTRL+S NON PLUS, et l'en-cours reste celui de la séance", async () => {
    localStorage.setItem("attic-encours", seance(true));
    await lancer(seance(true), A);
    await act(async () => { await atelier.p.sauvegarder(); });
    expect(atelier.p.memoriserEncours()).toBe(false);
    expect(surLeDisque(A)).toEqual(["a@10"]);
    expect(localStorage.getItem("attic-encours")).toBe(seance(true));
  });

  it("RELUE, ELLE EST À L'ÉCRAN, ET S'ENREGISTRE COMME AVANT", async () => {
    await lancer(seance(true), A);
    await rendreLeSon(son("A"));
    expect([places(atelier.noeuds), atelier.fichier]).toEqual([["a@10"], A]);
    expect(await battre()).toBe("inchange");
    await deplacer(20);
    expect(await battre()).toBe("a-ecrire");
    expect(surLeDisque(A)).toEqual(["a@20"]);
  });

  it("DE MÊME QUAND SON SON NE REVIENT PAS : la main est rendue", async () => {
    await lancer(seance(false), A);
    await rendreLeSon(son("A"), true);
    await deplacer(20);
    expect(await battre()).toBe("a-ecrire");
    expect(surLeDisque(A)).toEqual(["a@20"]);
  });

  it("UN PROJET OUVERT ENTRE-TEMPS RESTE OUVERT, et la séance ne s'écrit pas dedans", async () => {
    await lancer(seance(true), A);
    await ouvrir(B);
    expect([places(atelier.noeuds), questions], "elle n'avait rien à perdre : rien ne se demande").toEqual([["b@100"], []]);
    await rendreLeSon(son("A"));
    expect(places(atelier.noeuds), "la séance s'est posée par-dessus").toEqual(["b@100"]);
    await deplacer(110);
    expect(await battre()).toBe("a-ecrire");
    expect([atelier.fichier, surLeDisque(B), surLeDisque(A)]).toEqual([B, ["b@110"], ["a@10"]]);
  });

  it("ET IL S'ENREGISTRE TOUT DE SUITE, sans attendre que la séance ait fini de se relire", async () => {
    await lancer(seance(true), A);
    await ouvrir(B);
    await deplacer(110);
    expect(await battre()).toBe("a-ecrire");
    await deplacer(120);
    await act(async () => { await atelier.p.sauvegarder(); });
    expect(atelier.p.memoriserEncours()).toBe(true);
    await act(async () => { atelier.h.pushHistorique(); });
    await deplacer(130);
    await act(async () => { atelier.h.undo(); });
    expect([surLeDisque(B), places(atelier.noeuds), [...lectures.keys()]]).toEqual([["b@120"], ["b@120"], [son("A")]]);
  });

  it("SI ELLE PORTE CE QUE SON FICHIER N'A PAS, OUVRIR DEMANDE D'ABORD, et renoncer la laisse se rouvrir", async () => {
    reponse = false;
    await lancer(seance(false), A);
    expect(await ouvrir(B)).toBe(false);
    expect(questions).toEqual([expect.stringContaining("se rouvre encore")]);
    await rendreLeSon(son("A"));
    expect([places(atelier.noeuds), atelier.fichier]).toEqual([["a@15"], A]);
  });

  it("ACCEPTÉ, l'autre projet s'ouvre, une seule question posée", async () => {
    await lancer(seance(false), A);
    expect(await ouvrir(B)).toBe(true);
    await rendreLeSon(son("A"));
    expect([places(atelier.noeuds), atelier.fichier, questions.length]).toEqual([["b@100"], B, 1]);
    expect(surLeDisque(A)).toEqual(["a@10"]);
  });

  it("ROUVRIR SON PROPRE FICHIER DEMANDE SEULEMENT SI ELLE EN DIFFÈRE", async () => {
    reponse = false;
    await lancer(seance(false), A);
    expect(await ouvrir(A)).toBe(false);
    expect(questions).toEqual([expect.stringContaining("porte des changements")]);
    await act(async () => { racine?.unmount(); });
    questions = [];
    await lancer(seance(true), A);
    await ouvrir(A);
    await rendreLeSon(son("A"));
    expect([places(atelier.noeuds), atelier.fichier, questions]).toEqual([["a@10"], A, []]);
  });

  it("SA RELECTURE ÉCHOUÉE LA DÉTACHE DE SON FICHIER, et la main est rendue", async () => {
    reponse = false;
    await lancer(seance(true), A);
    outils.echouent = true;
    await rendreLeSon(son("A"));
    expect([atelier.noeuds, atelier.fichier]).toEqual([[], null]);
    await act(async () => { atelier.setNodes([noeud("n", 0)]); });
    expect(atelier.p.memoriserEncours()).toBe(true);
    expect(surLeDisque(A)).toEqual(["a@10"]);
  });

  it("MAIS NE DÉTACHE PAS UN PROJET OUVERT ENTRE-TEMPS", async () => {
    await lancer(seance(true), A);
    await ouvrir(B);
    outils.echouent = true;
    await rendreLeSon(son("A"));
    expect([places(atelier.noeuds), atelier.fichier, questions]).toEqual([["b@100"], B, []]);
  });

  it("FERMER CETTE SEULE FENÊTRE DEMANDE DE MÊME, au lieu d'oublier sa séance", async () => {
    await lancer(seance(false), A);
    const dites: string[] = [];
    let partir: unknown;
    await act(async () => { partir = await atelier.p.laisserLaFenetre((m) => { dites.push(m); return false; }); });
    expect([partir, dites]).toEqual([false, [expect.stringContaining("se rouvre encore")]]);
  });

  it("DÉTACHER SON FICHIER NE L'ABANDONNE PAS : elle se rouvre, sans lui", async () => {
    await lancer(seance(false), A);
    await act(async () => { atelier.h.detacherFichier(); });
    await rendreLeSon(son("A"));
    expect([places(atelier.noeuds), atelier.fichier]).toEqual([["a@15"], null]);
  });

  it("ET CTRL+Z NE REND PAS LE CANEVAS VIDE D'AVANT ELLE, que le battement écrirait dans le projet", async () => {
    await lancer(seance(true), A);
    await act(async () => { atelier.h.pushHistorique(); atelier.setNodes([noeud("noeud-1", 0)]); });
    await rendreLeSon(son("A"));
    await act(async () => { atelier.h.undo(); });
    expect(places(atelier.noeuds)).toEqual(["a@10"]);
  });
});

describe("deux projets ouverts coup sur coup", () => {
  it("LE DERNIER DEMANDÉ L'EMPORTE, et non le dernier lu", async () => {
    disque.set(B, projet(noeud("b", 100, son("B"))));
    await lancer(null, null);
    await ouvrir(B);
    await ouvrir(C);
    expect([places(atelier.noeuds), atelier.fichier]).toEqual([["c@200"], C]);
    await rendreLeSon(son("B"));
    expect([places(atelier.noeuds), atelier.fichier], "le premier, plus long à lire, a pris sa place").toEqual([["c@200"], C]);
    await deplacer(210);
    expect(await battre()).toBe("a-ecrire");
    expect([surLeDisque(B), surLeDisque(C)]).toEqual([["b@100"], ["c@210"]]);
  });
});

describe("un projet dont l'ouverture est dépassée", () => {
  // Fini juste après que l'autre a été posé, et avant le rendu qui le montre : le canevas est encore celui d'avant.
  it("NE REND PAS LA MAIN À LA PLACE DE CELUI QUI L'A DÉPASSÉ", () => {
    const tenue = tenueDuFichier();
    const premier = tenue.remplacer(), second = tenue.remplacer();
    premier.finir();
    expect([premier.estLeDernier(), second.estLeDernier(), tenue.seRemplace()]).toEqual([false, true, true]);
    second.finir();
    expect(tenue.seRemplace()).toBe(false);
  });
});

describe("deux ouvertures qui se croisent", () => {
  it("LA DÉPASSÉE NE REND PAS LA MAIN AVANT LE RENDU QUI MONTRE L'AUTRE", async () => {
    disque.set(B, projet(noeud("b", 100, son("B"))));
    await lancer(null, null);
    await ouvrir(B);
    let ecritAvantLeRendu: boolean | undefined;
    await act(async () => {
      await atelier.p.importer(new File([disque.get(C)!], "C.json"));
      lectures.get(son("B"))!();
      await new Promise((r) => setTimeout(r, 5));
      ecritAvantLeRendu = atelier.p.memoriserEncours();
    });
    expect([ecritAvantLeRendu, atelier.p.memoriserEncours(), places(atelier.noeuds)]).toEqual([false, true, ["c@200"]]);
  });
});

describe("un geste fait pendant qu'un projet s'ouvre", () => {
  it("NE REND PAS À QUITTER UN GRAPHE QUI S'EN VA DÉJÀ : rien ne se demande une seconde fois", async () => {
    const D = "C:/p/D.json";
    disque.set(B, projet(noeud("b", 100, son("B")))).set(D, projet(noeud("d", 300)));
    await lancer(null, null);
    await ouvrir(C);
    await ouvrir(B);
    await deplacer(250);
    await ouvrir(D);
    expect([places(atelier.noeuds), atelier.fichier, questions]).toEqual([["d@300"], D, []]);
    expect(surLeDisque(C), "C a été quitté tel qu'il était").toEqual(["c@200"]);
  });

  it("NE GARDE AUCUN PAS À CTRL+Z, qui rendait l'ancien graphe sous le fichier ouvert", async () => {
    disque.set(B, projet(noeud("b", 100, son("B"))));
    await lancer(null, null);
    await ouvrir(C);
    await ouvrir(B);
    await act(async () => { atelier.h.pushHistorique(); });
    await deplacer(250);
    await rendreLeSon(son("B"));
    expect([places(atelier.noeuds), atelier.fichier]).toEqual([["b@100"], B]);
    await act(async () => { atelier.h.undo(); });
    expect([places(atelier.noeuds), atelier.fichier], "le graphe d'avant revient avec son fichier").toEqual([["c@200"], C]);
  });

  it("ET CTRL+Z ATTEND QUE LE PROJET SOIT LÀ", async () => {
    disque.set(B, projet(noeud("b", 100, son("B"))));
    await lancer(null, null);
    await ouvrir(C);
    await act(async () => { atelier.h.pushHistorique(); });
    await deplacer(250);
    await ouvrir(B);
    await act(async () => { atelier.h.undo(); });
    await rendreLeSon(son("B"));
    await act(async () => { atelier.h.undo(); });
    expect([places(atelier.noeuds), atelier.fichier]).toEqual([["c@250"], C]);
  });
});

// @vitest-environment jsdom
// ui/hooks/usePersistance-ecriture-tardive.test.ts — Une sauvegarde qui finit après l'ouverture d'un autre
// projet ne touche plus à celui-ci, et une ouverture en cours ne laisse rien écrire du graphe qu'elle remplace.
//
// ═══ LES DÉFAUTS, TROUVÉS PAR LA REVUE DU 2026-12-24 ═══
//
// Une écriture sur un disque lent, une clé ou un dossier réseau prend le temps d'ouvrir autre chose. À son
// retour, elle posait ce qu'elle savait de SON fichier sur le projet ouvert entre-temps :
//   - la sauvegarde automatique remplaçait l'empreinte du disque : le battement suivant croyait le projet
//     ouvert changé ailleurs, et refusait de l'enregistrer ; l'en-cours désignait de nouveau l'ancien ;
//   - Ctrl+S reposait l'ancien FICHIER COURANT, et le battement suivant y écrivait le projet ouvert.
//
// ET PENDANT L'OUVERTURE ELLE-MÊME : la navigation revenait à l'atelier avant que les fichiers du projet ne
// soient relus, le canevas montrant encore l'intérieur de l'outil d'où l'on ouvrait. Une sauvegarde passée
// dans cet intervalle écrivait cet intérieur dans le projet quitté, à la place de son atelier.
//
// LES DEUX CROCHETS SONT RENDUS ENSEMBLE, comme dans `App.tsx`, sur un pont qui tient un disque et dont le cas
// retient les réponses. L'ordre des réponses est tout le sujet : chaque cas vérifie qu'il a eu lieu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre, enregistrerMeta, supprimerMeta, tousLesMetas } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { creerMoteurDuCache } from "../moteur";
import { configurerRegistreUI } from "../registre-actif";
import { useMetaComposants } from "./useMetaComposants";
import { usePersistance } from "./usePersistance";

// LA RELECTURE DES FICHIERS D'UN PROJET OUVERT, que le cas retient : c'est l'intervalle où l'ouverture attend.
const relecture = vi.hoisted(() => ({ retenir: false, demandee: false, repondre: () => {}, echouer: () => {} }));
vi.mock("../rechargerFichiers", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../rechargerFichiers")>();
  return {
    ...reel,
    rechargerFichiersPersistes: async (...args: Parameters<typeof reel.rechargerFichiersPersistes>) => {
      const relus = await reel.rechargerFichiersPersistes(...args);
      if (relecture.retenir) {
        await new Promise<void>((r, rejeter) => {
          Object.assign(relecture, { repondre: r, echouer: () => rejeter(new Error("le disque n'a pas répondu")), demandee: true });
        });
      }
      return relus;
    },
  };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
const A = "C:/p/A.json", B = "C:/p/B.json";
const noeud = (id: string, x: number, ficheId = "comment"): Noeud =>
  ({ id, type: "atelier", position: { x, y: 0 }, data: { ficheId, parametres: {} } });
const projet = (...nodes: Noeud[]) => JSON.stringify({ formatVersion: 1, nodes, edges: [] });
/** Ce que porte un fichier : ses nœuds, chacun avec sa place. */
const surLeDisque = (chemin: string) =>
  (JSON.parse(disque.get(chemin) ?? "{}") as { nodes?: Noeud[] }).nodes?.map((n) => `${n.id}@${n.position.x}`);

let racine: Root | null = null;
let atelier: {
  p: ReturnType<typeof usePersistance>; m: ReturnType<typeof useMetaComposants>;
  setNodes: Dispatch<SetStateAction<Noeud[]>>; setFichier: (c: string | null) => void;
  fichier: string | null; noeuds: Noeud[];
};
let disque: Map<string, string>;
/** Les écritures que le cas retient, dans l'ordre où elles sont parties : chacune se libère à la main. */
let retenues: { chemin: string; liberer: (ok?: boolean) => void }[];
let retenirLEcriture: boolean;
let lectureRetenue: ((v: string | null) => void) | null;
let retenirLaLecture: boolean;
let rendreLeFichier: ((c: string | null) => void) | null;
const alertes: string[] = [];

async function monter() {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>([]);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [pile, setPile] = useState<{ metaId: string; nom: string }[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
    const pileRef = useRef(pile);
    pileRef.current = pile;
    const noeudsRef = useRef<Noeud[]>(nodes);
    const aretesRef = useRef<Edge[]>(edges);
    useEffect(() => { noeudsRef.current = nodes; aretesRef.current = edges; }, [nodes, edges]);
    const grapheRacineRef = useRef(null);
    const moteur = useRef(creerMoteurDuCache());
    const m = useMetaComposants({
      noeudsRef, aretesRef, pileRef, grapheRacineRef, envoyer: moteur.current.envoyer,
      setNodes: setNodes as never, setEdges, setPile, setSel: () => {}, pushHistorique: () => {},
    });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: "",
      sauvegarderContexteCourant: m.sauvegarderContexteCourant, grapheRacineRef, setPile, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef: useRef(false), sauvegardeAutoActive: true,
      brancherFichierRendu: (f) => { rendreLeFichier = f; return () => {}; },
    });
    atelier = { p, m, setNodes, setFichier: setCurrentFilePath, fichier: currentFilePath, noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const tour = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const ouvrir = (chemin: string) => act(async () => {
  await atelier.p.importer(new File([disque.get(chemin)!], chemin.split("/").pop()!));
});
const deplacer = (x: number) => act(async () => {
  atelier.setNodes((ns) => ns.map((n) => ({ ...n, position: { x, y: 0 } })));
});
const battre = async () => { let d: unknown; await act(async () => { d = await atelier.p.sauvegarderAuto(); }); return d; };
/** Lance une sauvegarde dont la réponse est retenue, et rend de quoi la laisser finir. */
async function sauverEnRetenant(sauver: () => Promise<unknown>) {
  retenirLEcriture = true;
  let fini: Promise<unknown> = Promise.resolve();
  await act(async () => { fini = sauver(); await new Promise((r) => setTimeout(r, 0)); });
  retenirLEcriture = false;
  expect(retenues, "aucune écriture n'est partie : le cas ne prouverait rien").toHaveLength(1);
  const { liberer } = retenues[0];
  return (ok = true) => act(async () => { liberer(ok); await fini; });
}
const enCours = () => ({ fichier: localStorage.getItem("attic-current-file-path"), texte: localStorage.getItem("attic-encours") ?? "" });

beforeEach(async () => {
  disque = new Map([[A, projet(noeud("a", 10))], [B, projet(noeud("b", 100))]]);
  retenues = [];
  retenirLEcriture = false;
  lectureRetenue = null;
  retenirLaLecture = false;
  alertes.length = 0;
  Object.assign(relecture, { retenir: false, demandee: false });
  localStorage.clear();
  sessionStorage.clear();
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", (m: unknown) => { alertes.push(String(m)); });
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    sauvegarderFichier: async () => null,
    // LE CONTENU ARRIVE SUR LE DISQUE, et la réponse se fait attendre : c'est un disque lent, ou un réseau.
    ecrireFichier: async (chemin: string, json: string) => {
      if (!retenirLEcriture) { disque.set(chemin, json); return true; }
      return new Promise((r) => {
        retenues.push({ chemin, liberer: (ok = true) => { if (ok) disque.set(chemin, json); r(ok); } });
      });
    },
    lireTexte: (chemin: string) => (retenirLaLecture
      ? new Promise((r) => { lectureRetenue = r; })
      : Promise.resolve(disque.get(chemin) ?? null)),
    ramenerFenetreDuFichier: async () => false,
    noterFichierCourant: () => {},
  });
  await monter();
  await ouvrir(A);
});

afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  for (const m of tousLesMetas()) supprimerMeta(m.id);
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("une sauvegarde qui finit après l'ouverture d'un autre projet", () => {
  it("LA SAUVEGARDE AUTOMATIQUE NE POSE PLUS SON EMPREINTE SUR LUI : il s'enregistre, et sans conflit", async () => {
    await deplacer(20);
    const finir = await sauverEnRetenant(() => atelier.p.sauvegarderAuto());
    await ouvrir(B);
    await finir();
    expect(atelier.fichier).toBe(B);
    await deplacer(110);
    expect(await battre(), "le projet ouvert se disait changé ailleurs").toBe("a-ecrire");
    expect([surLeDisque(A), surLeDisque(B)]).toEqual([["a@20"], ["b@110"]]);
    expect(atelier.p.conflit).toBeNull();
  });

  it("ET L'EN-COURS RESTE CELUI DU PROJET OUVERT, que la relance rendra", async () => {
    await deplacer(20);
    const finir = await sauverEnRetenant(() => atelier.p.sauvegarderAuto());
    await ouvrir(B);
    expect(atelier.p.memoriserEncours()).toBe(true);
    const avant = enCours();
    expect(avant.texte).toContain('"b"');
    await finir();
    expect(enCours(), "un arrêt à cet instant aurait rouvert le projet quitté").toEqual(avant);
  });

  it("CTRL+S NE REPOSE PLUS L'ANCIEN FICHIER : le projet ouvert ne s'écrit pas dedans", async () => {
    await deplacer(20);
    const finir = await sauverEnRetenant(() => atelier.p.sauvegarder());
    await ouvrir(B);
    await finir();
    expect(atelier.fichier, "l'ancien fichier est redevenu le fichier courant").toBe(B);
    await deplacer(110);
    expect(await battre()).toBe("a-ecrire");
    expect([surLeDisque(A), surLeDisque(B)], "le projet ouvert a écrasé l'ancien").toEqual([["a@20"], ["b@110"]]);
  });

  it("« GARDER CETTE FENÊTRE » DE MÊME, quand l'avis d'un conflit a été suivi d'une ouverture", async () => {
    disque.set(A, projet(noeud("a", 77)));
    await deplacer(20);
    expect(await battre()).toBe("change-ailleurs");
    const finir = await sauverEnRetenant(() => atelier.p.ecraserLeFichier());
    await ouvrir(B);
    await finir();
    await deplacer(110);
    expect(await battre()).toBe("a-ecrire");
    expect(surLeDisque(B)).toEqual(["b@110"]);
  });

  it("UN CONFLIT CONSTATÉ TROP TARD NE S'AFFICHE PAS SUR LE PROJET OUVERT", async () => {
    await deplacer(20);
    retenirLaLecture = true;
    let fini: Promise<unknown> = Promise.resolve();
    await act(async () => { fini = atelier.p.sauvegarderAuto(); await new Promise((r) => setTimeout(r, 0)); });
    expect(lectureRetenue, "le disque n'a pas été relu : le cas ne prouverait rien").not.toBeNull();
    const repondre = lectureRetenue!;
    retenirLaLecture = false;
    await ouvrir(B);
    await act(async () => { repondre(projet(noeud("a", 77))); await fini; });
    expect(atelier.p.conflit, "l'avis nommait un fichier que la fenêtre ne tient plus").toBeNull();
  });

  it("« RECHARGER LE FICHIER », LU TROP TARD, NE REMPLACE PAS LE PROJET OUVERT ENTRE-TEMPS", async () => {
    retenirLaLecture = true;
    let fini: Promise<unknown> = Promise.resolve();
    await act(async () => { fini = atelier.p.rechargerLeFichier(); await new Promise((r) => setTimeout(r, 0)); });
    expect(lectureRetenue, "le disque n'a pas été relu : le cas ne prouverait rien").not.toBeNull();
    const repondre = lectureRetenue!;
    retenirLaLecture = false;
    await ouvrir(B);
    await act(async () => { repondre(disque.get(A)!); await fini; });
    expect([atelier.fichier, atelier.noeuds.map((n) => n.id)]).toEqual([B, ["b"]]);
  });

  it("UN REFUS QUI ARRIVE TROP TARD NE DIT RIEN, et ne touche pas à l'en-cours du projet ouvert", async () => {
    await deplacer(20);
    const finir = await sauverEnRetenant(() => atelier.p.sauvegarderAuto());
    await ouvrir(B);
    atelier.p.memoriserEncours();
    const avant = enCours();
    alertes.length = 0;
    await finir(false);
    expect([alertes, enCours()]).toEqual([[], avant]);
  });

  it("LE FICHIER DÉTACHÉ PENDANT L'ÉCRITURE RESTE DÉTACHÉ, et Ctrl+Z qui le rend sait ce qu'elle y a mis", async () => {
    await deplacer(20);
    const finir = await sauverEnRetenant(() => atelier.p.sauvegarderAuto());
    await act(async () => { atelier.setFichier(null); });
    atelier.p.memoriserEncours();
    await finir();
    expect(enCours().fichier, "la relance rattachait le graphe à l'ancien fichier").toBeNull();
    // Ctrl+Z rend le fichier, par le fil que `hooks/useHistorique.ts` tire.
    await act(async () => { rendreLeFichier!(A); atelier.setFichier(A); });
    expect(await battre(), "ce qu'Attic y avait écrit passait pour un changement étranger").toBe("inchange");
    await deplacer(30);
    expect(await battre()).toBe("a-ecrire");
    expect(surLeDisque(A)).toEqual(["a@30"]);
  });

  it("SANS RIEN D'OUVERT ENTRE-TEMPS, UNE ÉCRITURE LENTE SE NOTE COMME AVANT", async () => {
    await deplacer(20);
    const finir = await sauverEnRetenant(() => atelier.p.sauvegarderAuto());
    await finir();
    expect(await battre()).toBe("inchange");
    expect(enCours().texte).toContain("fichierAJour");
  });
});

describe("pendant qu'un projet s'ouvre", () => {
  it("RIEN NE S'ÉCRIT DU GRAPHE QU'IL REMPLACE : ouvert depuis un outil, le projet quitté garde son atelier", async () => {
    enregistrerMeta({
      id: "meta-o", nom: "Outil", entrees: [], sorties: [], mapEntrees: [], mapSorties: [],
      sousNoeuds: [noeud("dedans", 1)] as never, sousAretes: [],
    });
    await act(async () => { atelier.setNodes([noeud("a", 20), noeud("o", 50, "meta-o")]); });
    expect(await battre()).toBe("a-ecrire");
    await act(async () => { atelier.m.ouvrirMeta("meta-o"); });
    expect(atelier.noeuds.map((n) => n.id)).toEqual(["dedans"]);

    relecture.retenir = true;
    let ouverture: Promise<unknown> = Promise.resolve();
    await act(async () => { ouverture = atelier.p.importer(new File([disque.get(B)!], "B.json")); await new Promise((r) => setTimeout(r, 0)); });
    for (let i = 0; i < 50 && !relecture.demandee; i++) await tour();
    expect(relecture.demandee, "l'ouverture n'attend pas : le cas ne prouverait rien").toBe(true);

    // Le battement et le journal de séance passent dans l'intervalle.
    await battre();
    atelier.p.memoriserEncours();
    expect(surLeDisque(A), "l'intérieur de l'outil a remplacé l'atelier sur le disque").toEqual(["a@20", "o@50"]);
    expect(enCours().texte).not.toContain('"nodes":[{"id":"dedans"');

    await act(async () => { relecture.repondre(); await ouverture; });
    expect([atelier.fichier, atelier.noeuds.map((n) => n.id)]).toEqual([B, ["b"]]);
    // ET LA SAUVEGARDE REPREND une fois le projet posé.
    await deplacer(110);
    expect(await battre()).toBe("a-ecrire");
    expect(surLeDisque(B)).toEqual(["b@110"]);
  });

  // L'IMPORT REND LA MAIN AVANT QUE LE CANEVAS NE MONTRE SON PROJET, au rendu d'après. Le journal de séance ou un
  // battement passé entre les deux voyait encore l'ancien canevas, sous l'ancien fichier.
  it("NI ENTRE LA FIN DE L'OUVERTURE ET LE RENDU QUI LA MONTRE", async () => {
    enregistrerMeta({
      id: "meta-o", nom: "Outil", entrees: [], sorties: [], mapEntrees: [], mapSorties: [],
      sousNoeuds: [noeud("dedans", 1)] as never, sousAretes: [],
    });
    await act(async () => { atelier.setNodes([noeud("a", 20), noeud("o", 50, "meta-o")]); });
    expect(await battre()).toBe("a-ecrire");
    await act(async () => { atelier.m.ouvrirMeta("meta-o"); });
    vi.stubGlobal("api", { ...(window.api as object), cheminFichier: () => "" });
    const { p } = atelier;
    // LE MÊME `act` PORTE LES DEUX : React ne rend qu'à sa fin, et le battement passe donc avant le rendu.
    await act(async () => { await p.importer(new File([disque.get(B)!], "B.json")); await p.sauvegarderAuto(); p.memoriserEncours(); });
    expect([atelier.fichier, atelier.noeuds.map((n) => n.id)]).toEqual([null, ["b"]]);
    expect(surLeDisque(A), "l'intérieur de l'outil a remplacé l'atelier sur le disque").toEqual(["a@20", "o@50"]);
    expect(enCours().texte).not.toContain('"nodes":[{"id":"dedans"');
    // ET L'EN-COURS REPREND une fois le projet à l'écran.
    await deplacer(110);
    expect(atelier.p.memoriserEncours()).toBe(true);
    expect(enCours().texte).toContain('"b"');
  });

  it("UNE OUVERTURE QUI LÈVE NE LAISSE PAS LA SAUVEGARDE COUPÉE", async () => {
    relecture.retenir = true;
    let ouverture: Promise<unknown> = Promise.resolve();
    await act(async () => {
      ouverture = atelier.p.importer(new File([disque.get(B)!], "B.json")).catch(() => "levée");
      await new Promise((r) => setTimeout(r, 0));
    });
    for (let i = 0; i < 50 && !relecture.demandee; i++) await tour();
    await act(async () => { relecture.echouer(); expect(await ouverture).toBe("levée"); });
    // Le canevas montre toujours A, sous son fichier : ses gestes s'y écrivent.
    await deplacer(60);
    expect(await battre()).toBe("a-ecrire");
    expect(surLeDisque(A)).toEqual(["a@60"]);
  });
});

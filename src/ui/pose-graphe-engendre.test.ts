// ui/pose-graphe-engendre.test.ts — La pose d'un graphe RÉGLÉ, et celle d'avant, qui ne doit pas changer.
//
// CE QUE CE FICHIER TIENT, depuis le lot L2 du chantier « Composer à la SoundHelix » (2026-11-28).
// La demande `grapheACreer` peut porter des réglages, des ports, des positions, des reprises et une
// signature (`core/types.ts`). La pose avait trois défauts pour un composant qui bâtit un graphe
// réglé : elle posait les défauts en ligne et prenait le premier couple de ports compatible ; elle
// n'entrait pas dans l'historique, et Ctrl+Z ne l'annulait pas ; ses identifiants venaient de
// l'horloge, et un second lancer reposait le graphe.
//
// LES CAS, et la faute que chacun attrape :
//   - un couple de ports donné est vérifié, et non cherché ; refusé, il est écarté et nommé ;
//   - une reprise recopie le câble du demandeur, et celle qui ne se fait pas est nommée ;
//   - une signature rend les identifiants déterministes ;
//   - les réglages partent des défauts, la demande les remplace, une clé inconnue et un choix absent
//     sont écartés, tout choix est gardé sous sa forme canonique ;
//   - le bloc placé descend jusqu'à ne rien chevaucher ;
//   - UNE DEMANDE DE L'ANCIENNE FORME DONNE LE PLAN D'AVANT, rangée, défauts et premier couple de
//     ports compatible, épinglé sur le vrai registre ;
//   - la pose ne prend qu'un instantané d'historique, et un graphe signé n'est posé qu'une fois, même
//     demandé deux fois avant que `noeudsRef` ne se relise, sous des updaters appelés deux fois.
//
// Les cas du plan d'avant, cycles, arêtes sans bout et marques, sont dans `graphe-engendre.test.ts`.
import { beforeAll, describe, expect, it } from "vitest";
import type { Edge } from "@xyflow/react";

import { registre } from "../audio/adaptateur";
import "../plugins/catalogue-pret";
import { defautCanoniqueChoix, defautParametre } from "../i18n";
import type { GrapheACreer } from "../core/types";
import { premierLienCompatible } from "./dictee/pose-dictee";
import { planDeGrapheEngendre, posePlacee, type Demandeur, type FicheAPoser } from "./graphe-engendre";
import { creerPoseGrapheEngendre } from "./hooks/usePoseGrapheEngendre";
import { portsDeFiche, trouverDef } from "./ports-canevas";
import { configurerRegistreUI, registreUI, type RegistreUI } from "./registre-actif";
import { tailleDefaut } from "./tailles-noeuds";

beforeAll(() => { configurerRegistreUI(registre as unknown as RegistreUI); });

const noeuds = (...ficheIds: string[]) => ficheIds.map((ficheId) => ({ ficheId, label: ficheId }));
const jamais = () => null;

describe("le plan d'une demande réglée", () => {
  it("UN COUPLE DE PORTS DONNÉ EST VÉRIFIÉ, ET NON CHERCHÉ : gardé s'il s'accorde, écarté et nommé sinon", () => {
    const demandeur: Demandeur = { id: "d", aretes: [], portsCompatibles: (_s, i, _c, j) => i === 1 && j === 2 };
    const plan = planDeGrapheEngendre({
      nodes: noeuds("a", "b", "c"),
      edges: [{ source: 0, target: 1, sortie: 1, entree: 2 }, { source: 1, target: 2, sortie: 0, entree: 0 }, { source: 0, target: 2, sortie: 1 }],
    }, [], "m", jamais, demandeur);
    // Le lien cherché ne rend rien : l'arête gardée vient du couple donné, et lui seul.
    expect(plan.aretes.map(({ source, target, sortie, entree }) => ({ source, target, sortie, entree })))
      .toEqual([{ source: "noeud-1", target: "noeud-2", sortie: 1, entree: 2 }]);
    // UN COUPLE À MOITIÉ DONNÉ EST ÉCARTÉ AUSSI : chercher l'autre moitié serait deviner.
    expect(plan.incompatibles).toEqual([{ source: 1, target: 2, sortie: 0, entree: 0 }, { source: 0, target: 2, sortie: 1 }]);
  });

  it("UNE REPRISE RECOPIE LE CÂBLE QUI NOURRIT LE DEMANDEUR, depuis la même sortie, et celle qui ne se fait pas est nommée", () => {
    const demandeur: Demandeur = {
      id: "d",
      aretes: [{ source: "src", sourceHandle: "out:3", target: "d", targetHandle: "in:1" }, { source: "x", sourceHandle: "out:0", target: "y", targetHandle: "in:0" }],
      portsCompatibles: (s, _i, _c, j) => s === "f-src" && j !== 5,
    };
    const existants = [{ id: "src", data: { ficheId: "f-src" } }, { id: "d", data: { ficheId: "f-d" } }];
    const plan = planDeGrapheEngendre({
      nodes: noeuds("a", "b"), edges: [],
      reprises: [
        { entreeDuDemandeur: 1, target: 1, entree: 2 },
        { entreeDuDemandeur: 0, target: 0, entree: 0 },
        { entreeDuDemandeur: 1, target: 7, entree: 0 },
        { entreeDuDemandeur: 1, target: 0, entree: 5 },
      ],
    }, existants, "m", jamais, demandeur);
    expect(plan.aretes).toEqual([{ id: "e-prompt-m-r0", source: "src", target: plan.ids[1], sortie: 3, entree: 2 }]);
    expect(plan.reprisesNonResolues.map((r) => r.raison)).toEqual(["sans-cable", "noeud-absent", "incompatible"]);
  });

  it("UNE SIGNATURE REND LES IDENTIFIANTS DÉTERMINISTES, ceux des nœuds, des arêtes et des reprises", () => {
    const demandeur: Demandeur = {
      id: "outil1::compo", aretes: [{ source: "src", sourceHandle: "out:0", target: "outil1::compo", targetHandle: "in:0" }],
      portsCompatibles: () => true,
    };
    const spec: GrapheACreer = {
      nodes: noeuds("a", "b"), edges: [{ source: 0, target: 1 }],
      reprises: [{ entreeDuDemandeur: 0, target: 0, entree: 0 }], signature: "valse lente#1",
    };
    const existants = [{ id: "src", data: { ficheId: "s" } }];
    const un = planDeGrapheEngendre(spec, existants, "n-1000", () => ({ sortie: 0, entree: 0 }), demandeur);
    const deux = planDeGrapheEngendre(spec, existants, "n-2000", () => ({ sortie: 0, entree: 0 }), demandeur);
    // `::` et `#` ont un sens pour le moteur, membre de méta et copie de boucle : ils ne passent pas.
    expect(un.ids).toEqual(["outil1__compo-valse_lente_1-n0", "outil1__compo-valse_lente_1-n1"]);
    expect(un.aretes.map((a) => a.id)).toEqual(["e-outil1__compo-valse_lente_1-0", "e-outil1__compo-valse_lente_1-r0"]);
    expect(deux).toEqual(un);
    // Une autre signature, d'autres identifiants ; un identifiant déjà pris, un numéro de plus.
    expect(planDeGrapheEngendre({ ...spec, signature: "marche" }, existants, "m", jamais, demandeur).ids[0]).toBe("outil1__compo-marche-n0");
    const pris = planDeGrapheEngendre(spec, [...existants, { id: "outil1__compo-valse_lente_1-n1" }], "m", jamais, demandeur);
    expect(pris.ids).toEqual(["outil1__compo-valse_lente_1-v2-n0", "outil1__compo-valse_lente_1-v2-n1"]);
  });
});

/** Une fiche d'essai : un nombre, un choix à identifiants, un choix sans, un texte, et sa taille. */
const FICHE: FicheAPoser = {
  parametres: [
    { nom: "Tempo", defaut: 120 },
    { nom: "Mode", type: "choix", options: ["Majeur", "Mineur"], optionsEn: ["Major", "Minor"], optionIds: ["majeur", "mineur"], defaut: "Majeur" },
    { nom: "Côté", type: "choix", options: ["Gauche", "Centre"], optionsEn: ["Left", "Center"], defaut: "Gauche", defautEn: "Left" },
    { nom: "Titre", type: "texte", defaut: "sans titre", defautEn: "untitled" },
  ],
  taille: { width: 200, height: 100 },
};
const fiche = (id: string) => (id === "f" ? FICHE : undefined);

/** Deux boîtes se chevauchent-elles, marge de la pose comprise. */
const chevauche = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w + 40 && b.x < a.x + a.w + 40 && a.y < b.y + b.h + 40 && b.y < a.y + a.h + 40;

describe("la pose placée : réglages et disposition", () => {
  it("LES RÉGLAGES PARTENT DES DÉFAUTS, LA DEMANDE LES REMPLACE, et ce que la fiche n'a pas est écarté et nommé", () => {
    const pose = posePlacee({
      nodes: [
        { ficheId: "f", label: "F", parametres: { Tempo: 72, Mode: "Minor", Côté: "Center", Fantôme: 1 } },
        { ficheId: "f", label: "F", parametres: { Mode: "Dorien", Titre: "Valse" } },
        { ficheId: "inconnue", label: "?", parametres: { Tempo: 60 } },
      ],
      edges: [],
    }, { x: 0, y: 0 }, [], fiche, "en");
    // TOUT CHOIX EST GARDÉ SOUS SA FORME CANONIQUE : l'identifiant, ou le libellé français sans eux.
    expect(pose.noeuds[0].parametres).toEqual({ Tempo: 72, Mode: "mineur", Côté: "Centre", Titre: "untitled" });
    expect(pose.noeuds[1].parametres).toEqual({ Tempo: 120, Mode: "majeur", Côté: "Gauche", Titre: "Valse" });
    expect(pose.noeuds[2]).toMatchObject({ parametres: {}, width: 230, height: 200 });
    expect(pose.ecartes).toEqual([
      { noeud: 0, ficheId: "f", cle: "Fantôme", raison: "inconnu" },
      { noeud: 1, ficheId: "f", cle: "Mode", raison: "valeur" },
      { noeud: 2, ficheId: "inconnue", cle: "Tempo", raison: "inconnu" },
    ]);
  });

  it("LA PLACE DONNÉE EST RELATIVE AU DEMANDEUR, et le bloc descend d'un seul tenant jusqu'à ne rien chevaucher", () => {
    const spec: GrapheACreer = {
      nodes: [{ ficheId: "f", label: "A", position: { x: 0, y: 150 } }, { ficheId: "f", label: "B", position: { x: 300, y: 150 } }],
      edges: [],
    };
    const libre = posePlacee(spec, { x: 1000, y: 1000 }, [], fiche, "fr");
    expect(libre.noeuds.map((n) => n.position)).toEqual([{ x: 1000, y: 1150 }, { x: 1300, y: 1150 }]);
    expect(libre.descente).toBe(0);

    // Le demandeur, mesuré plus haut que déclaré, et un nœud qui ne se trouve qu'en dessous de lui.
    const existants = [
      { position: { x: 1000, y: 1000 }, width: 240, height: 100, measured: { width: 240, height: 160 } },
      { position: { x: 1250, y: 1230 }, width: 240, height: 200 },
    ];
    const pose = posePlacee(spec, { x: 1000, y: 1000 }, existants, fiche, "fr");
    expect(pose.descente).toBe(1230 + 200 + 40 - 1150);
    expect(pose.noeuds.map((n) => n.position.x)).toEqual([1000, 1300]);
    expect(pose.noeuds[1].position.y - pose.noeuds[0].position.y).toBe(0);
    for (const n of pose.noeuds) {
      for (const e of existants) {
        const b = { x: e.position.x, y: e.position.y, w: e.measured?.width ?? e.width, h: e.measured?.height ?? e.height };
        expect(chevauche({ ...n.position, w: n.width, h: n.height }, b), JSON.stringify(n.position)).toBe(false);
      }
    }
  });
});

/** Une demande de l'ANCIENNE forme, sur de vraies fiches : nœuds par fiche et libellé, arêtes par rangs. */
const ANCIENNE: GrapheACreer = {
  nodes: noeuds("oscillateur", "delay-stereo", "reverberation", "sortie-audio", "capture-midi", "markov-midi", "prompt-vers-graphe"),
  edges: [{ source: 0, target: 1 }, { source: 1, target: 2 }, { source: 2, target: 3 }, { source: 4, target: 5 }],
};

/** Un canevas d'essai dont les poseurs appellent chaque updater DEUX FOIS, comme `StrictMode`, et un journal. */
function canevas(nodes: any[], edges: Edge[] = []) {
  const etat = { nodes, edges };
  const journal: string[] = [];
  const noeudsRef = { current: nodes }, aretesRef = { current: edges };
  const pose = creerPoseGrapheEngendre({
    noeudsRef, aretesRef, lang: "en",
    pushHistorique: () => { journal.push("pushHistorique"); },
    setNodes: (f) => { if (typeof f === "function") f(etat.nodes); etat.nodes = typeof f === "function" ? f(etat.nodes) : f; journal.push("setNodes"); },
    setEdges: (f) => { if (typeof f === "function") f(etat.edges); etat.edges = typeof f === "function" ? f(etat.edges) : f; journal.push("setEdges"); },
  });
  /** Ce que React ferait au rendu suivant : `noeudsRef` relit l'état. */
  const rendre = () => { noeudsRef.current = etat.nodes; aretesRef.current = etat.edges; };
  return { etat, journal, pose, rendre };
}

describe("une demande de l'ancienne forme donne le plan d'avant", () => {
  it("LA RANGÉE, LES DÉFAUTS, LE PREMIER COUPLE DE PORTS COMPATIBLE ET LES IDENTIFIANTS LIBRES, même sur un canevas encombré", () => {
    // LE DEMANDEUR EST LARGE DE 240 : la rangée d'avant, qui part à 250, l'effleure, et un nœud la barre.
    const demandeur = { id: "noeud-3", position: { x: 100, y: 300 }, width: 240, height: 118, data: { ficheId: "prompt-vers-graphe", parametres: {} } };
    const barrage = { id: "noeud-1", position: { x: 600, y: 330 }, width: 240, height: 140, data: { ficheId: "sortie-audio", parametres: {} } };
    const { etat, journal, pose } = canevas([barrage, demandeur]);
    pose("noeud-3", ANCIENNE);

    const poses = etat.nodes.slice(2);
    expect(poses.map((n) => n.id)).toEqual(["noeud-4", "noeud-5", "noeud-6", "noeud-7", "noeud-8", "noeud-9", "noeud-10"]);
    ANCIENNE.nodes.forEach((s, i) => {
      const def = trouverDef(s.ficheId)!;
      // L'ORACLE EST LE CORPS D'AVANT, recopié : `x + 250 + i × 260`, `y + 40`, défauts canoniques.
      expect(poses[i]).toEqual({
        id: poses[i].id, type: "atelier", position: { x: 100 + 250 + i * 260, y: 340 }, ...tailleDefaut(def),
        data: {
          ficheId: s.ficheId,
          parametres: Object.fromEntries(def.parametres.map((p) => [p.nom, p.type === "choix" ? defautCanoniqueChoix(p) : defautParametre(p, "en")])),
        },
      });
    });
    // Deux valeurs lues en clair : un choix gardé par son identifiant, un texte par son défaut anglais.
    expect(poses[0].data.parametres.Forme).toBe("sine");
    expect(poses[6].data.parametres.Prompt).toBe("stereo delay with feedback on hall reverberation, then compressor and audio output");

    const accordes = (a: any, b: any) => registreUI().fluxCompatibles(a.type, b.type, a.sousType, b.sousType);
    expect(etat.edges.map((e) => [e.source, e.sourceHandle, e.target, e.targetHandle])).toEqual(ANCIENNE.edges.map((e) => {
      const l = premierLienCompatible(portsDeFiche(ANCIENNE.nodes[e.source].ficheId), portsDeFiche(ANCIENNE.nodes[e.target].ficheId), accordes)!;
      return [poses[e.source].id, `out:${l.sortie}`, poses[e.target].id, `in:${l.entree}`];
    }));
    expect(etat.edges[3]).toMatchObject({ sourceHandle: "out:1", targetHandle: "in:0" });
    for (const e of etat.edges) expect(e.id).toMatch(/^e-prompt-noeud-3-\d+-\d$/);
    // LE SEUL CHANGEMENT : la pose entre dans l'historique, une fois, avant d'écrire.
    expect(journal).toEqual(["pushHistorique", "setNodes", "setEdges"]);
  });
});

/** Une demande signée sur de vraies fiches : réglages, ports, positions, une reprise et un nom. */
const SIGNEE: GrapheACreer = {
  nodes: [
    { ficheId: "oscillateur", label: "Voix", parametres: { Forme: "Carré", Fréquence: 440, Inexistant: 3 }, position: { x: 0, y: 200 }, nom: "Voix", nomEn: "Voice" },
    { ficheId: "reverberation", label: "Salle", position: { x: 300, y: 200 } },
  ],
  edges: [{ source: 0, target: 1, sortie: 0, entree: 0 }],
  reprises: [{ entreeDuDemandeur: 0, target: 1, entree: 0 }],
  signature: "valse-1",
};
const DEMANDEUR = { id: "dem", position: { x: 0, y: 0 }, width: 240, height: 228, data: { ficheId: "compresseur", parametres: {} } };
const SOURCE = { id: "src", position: { x: -400, y: 0 }, width: 240, height: 118, data: { ficheId: "entree-audio", parametres: {} } };
const CABLE: Edge = { id: "c", source: "src", sourceHandle: "out:0", target: "dem", targetHandle: "in:0" };

describe("la pose d'une demande signée sur le canevas", () => {
  it("POSE LES RÉGLAGES, LES PORTS, LA PLACE, LA REPRISE ET LE NOM, et marque chaque nœud de sa demande", () => {
    const { etat, journal, pose } = canevas([SOURCE, DEMANDEUR], [CABLE]);
    pose("dem", SIGNEE);
    const [voix, salle] = etat.nodes.slice(2);
    expect(voix).toMatchObject({ id: "dem-valse-1-n0", position: { x: 0, y: 268 } });
    expect(salle).toMatchObject({ id: "dem-valse-1-n1", position: { x: 300, y: 268 } });
    expect(voix.data).toMatchObject({ ficheId: "oscillateur", nom: "Voix", nomEn: "Voice", engendrePar: { demandeur: "dem", signature: "valse-1" } });
    expect(voix.data.parametres).toMatchObject({ Forme: "square", Fréquence: 440 });
    expect("Inexistant" in voix.data.parametres).toBe(false);
    expect(salle.data.engendrePar).toEqual({ demandeur: "dem", signature: "valse-1" });
    expect(etat.edges.slice(1).map((e) => [e.id, e.source, e.sourceHandle, e.target, e.targetHandle])).toEqual([
      ["e-dem-valse-1-0", "dem-valse-1-n0", "out:0", "dem-valse-1-n1", "in:0"],
      ["e-dem-valse-1-r0", "src", "out:0", "dem-valse-1-n1", "in:0"],
    ]);
    expect(journal).toEqual(["pushHistorique", "setNodes", "setEdges"]);
  });

  it("UN GRAPHE SIGNÉ N'EST POSÉ QU'UNE FOIS : deux demandes avant que `noeudsRef` ne se relise, puis une troisième après", () => {
    const { etat, journal, pose, rendre } = canevas([SOURCE, DEMANDEUR], [CABLE]);
    pose("dem", SIGNEE);
    pose("dem", SIGNEE);
    expect(etat.nodes.map((n) => n.id)).toEqual(["src", "dem", "dem-valse-1-n0", "dem-valse-1-n1"]);
    expect(etat.edges.map((e) => e.id)).toEqual(["c", "e-dem-valse-1-0", "e-dem-valse-1-r0"]);
    rendre();
    const avant = journal.length;
    pose("dem", SIGNEE);
    // DÉJÀ SUR LE CANEVAS : rien n'est écrit, pas même un instantané d'historique.
    expect(journal.slice(avant)).toEqual([]);
    expect(etat.nodes).toHaveLength(4);
    // Une autre signature du même demandeur se pose, à côté et sans rien recouvrir.
    pose("dem", { ...SIGNEE, signature: "valse-2" });
    expect(etat.nodes.slice(4).map((n) => n.id)).toEqual(["dem-valse-2-n0", "dem-valse-2-n1"]);
    expect(etat.nodes[4].position.y).toBeGreaterThan(etat.nodes[2].position.y);
  });
});

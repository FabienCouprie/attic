// ui/ports-des-outils.test.ts — Retirer un port exposé d'un outil laisse à leur place les câbles des autres.
//
// LE DÉFAUT QUE CES CAS TIENNENT FERMÉ (seconde revue du 2026-12-24). Les câbles de l'atelier nomment les ports d'un outil par
// leur rang. Un port retiré, ou seulement décâblé, faisait descendre d'un rang tous ceux d'après : le câble de l'entrée
// retirée nourrissait la suivante, celui de la suivante l'entrée d'après, et rien ne le disait. L'intention d'un « ordre
// stable des ports » était écrite dans `redériverMeta`, et ne valait que pour les ports ajoutés.
//
// CE QUI SE VÉRIFIE EST CE QUE LE MOTEUR EXÉCUTE : le graphe de l'atelier, outils dépliés.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReactFlowProvider, type Edge } from "@xyflow/react";
import {
  aplatirGraphe, portsDeBulle, configurerRegistreMeta, creerRegistre, enregistrerMeta, ID_ENTREE_FRONTIERE, ID_SORTIE_FRONTIERE, supprimerMeta,
  tousLesMetas, trouverMeta, type AreteG, type MetaComposant, type NoeudG,
} from "../core";
import { grapheDuNiveau, rangerLeNiveau, type GrapheDeNiveau } from "./niveaux-de-meta";
import { configurerRegistreUI, registreUI } from "./registre-actif";
import { ColonnePorts } from "./ColonnePorts";
import { premierLienCompatible } from "./dictee/pose-dictee";
import { contenuInfobulle } from "./infobulle-fiche";
import { tailleDefaut } from "./tailles-noeuds";
import { filtrerAretesInvalides, validerArete } from "./validerGraphe";

const OUTIL = "meta-trois";
const audio = (nom: string) => ({ nom, type: "audio" });
const melange = (id: string, x: number): NoeudG => ({ id, type: "atelier", position: { x, y: 0 }, data: { ficheId: "melange", parametres: {} } });
const cable = (id: string, source: string, target: string, s = 0, e = 0) =>
  ({ id, source, target, sourceHandle: `out:${s}`, targetHandle: `in:${e}` }) as Edge;
/** Trois mélanges côte à côte, chacun avec son entrée et sa sortie exposées. */
const outil = (): MetaComposant => ({
  id: OUTIL, nom: "Trois voies", entrees: ["In 1", "In 2", "In 3"].map(audio), sorties: ["Out 1", "Out 2", "Out 3"].map(audio),
  mapEntrees: ["a", "b", "c"].map((noeudInterne) => ({ noeudInterne, portIndex: 0 })),
  mapSorties: ["a", "b", "c"].map((noeudInterne) => ({ noeudInterne, portIndex: 0 })),
  sousNoeuds: [melange("a", 0), melange("b", 100), melange("c", 200)], sousAretes: [],
});

let racine: { current: GrapheDeNiveau | null };
let dedans: GrapheDeNiveau;
const pile = [{ metaId: OUTIL }];
const ranger = () => rangerLeNiveau(pile, dedans, racine);
const revenir = () => { ranger(); const g = grapheDuNiveau([], racine)!; racine.current = g; return g; };
const retirer = (id: string) => {
  dedans = { nodes: dedans.nodes.filter((n) => n.id !== id), edges: dedans.edges.filter((e) => e.source !== id && e.target !== id) };
};
const exposer = (id: string, vers: string, entree: number, y = 0) => {
  dedans = {
    nodes: [...dedans.nodes, { id, type: "atelier", position: { x: -300, y }, data: { ficheId: ID_ENTREE_FRONTIERE, parametres: {} } }],
    edges: [...dedans.edges, cable(`x-${id}`, id, vers, 0, entree)],
  };
};
/** Ce que le moteur exécute : chaque câble entre un nœud de l'atelier et un nœud de l'outil déplié. */
const execute = () => {
  const plat = aplatirGraphe(racine.current!.nodes as NoeudG[], racine.current!.edges as unknown as AreteG[], trouverMeta);
  const la = new Set(plat.noeuds.map((n) => n.id));
  return plat.aretes.filter((a) => la.has(a.source) && la.has(a.target)).map((a) => `${a.source}>${a.target}`.replaceAll("m::", "")).sort();
};
const ouverts = (cote: "entrees" | "sorties") => trouverMeta(OUTIL)![cote].flatMap((p, i) => (p.ferme ? [] : [`${i}:${p.nom}`]));

beforeEach(() => {
  const r = creerRegistre<unknown, unknown>();
  r.enregistrerTypeFlux({ id: "audio", couleur: "#fff", libelle: "Audio" });
  configurerRegistreMeta(r);
  r.enregistrer({ id: "melange", nom: "Mélange", univers: "u", famille: "f", resume: "r", parametres: [],
    entrees: [audio("A"), audio("B")], sorties: [audio("S")], executer: async () => ({ valeurs: [null] }) } as never);
  configurerRegistreUI(r);
  enregistrerMeta(outil());
  racine = { current: {
    nodes: [...["s1", "s2", "s3", "d1", "d2", "d3"].map((id) => melange(id, 0)), { ...melange("m", 0), data: { ficheId: OUTIL, parametres: {} } }],
    edges: [cable("e1", "s1", "m", 0, 0), cable("e2", "s2", "m", 0, 1), cable("e3", "s3", "m", 0, 2),
      cable("f1", "m", "d1", 0, 0), cable("f2", "m", "d2", 1, 0), cable("f3", "m", "d3", 2, 0)],
  } };
  dedans = grapheDuNiveau(pile, racine)!;
});
afterEach(() => { for (const m of tousLesMetas()) supprimerMeta(m.id); });

describe("retirer un port exposé d'un outil", () => {
  it("LES CÂBLES DES AUTRES ENTRÉES NOURRISSENT LES MÊMES NŒUDS", () => {
    expect(execute()).toEqual(["a>d1", "b>d2", "c>d3", "s1>a", "s2>b", "s3>c"]);
    retirer("__fe-0");
    ranger();
    expect(execute(), "le câble de l'entrée retirée a pris la suivante").toEqual(["a>d1", "b>d2", "c>d3", "s2>b", "s3>c"]);
    const g = revenir();
    expect(g.edges.map((e) => e.id), "son câble part avec elle, et lui seul").toEqual(["e2", "e3", "f1", "f2", "f3"]);
    expect(ouverts("entrees")).toEqual(["1:In 2", "2:In 3"]);
  });

  it("ET CEUX DES AUTRES SORTIES EN PORTENT LE SON", () => {
    retirer("__fs-1");
    const g = revenir();
    expect(execute()).toEqual(["a>d1", "c>d3", "s1>a", "s2>b", "s3>c"]);
    expect(g.edges.map((e) => e.id)).toEqual(["e1", "e2", "e3", "f1", "f3"]);
    expect(ouverts("sorties")).toEqual(["0:Out 1", "2:Out 3"]);
  });

  it("RANGÉ À CHAQUE BATTEMENT, rien ne glisse d'une fois à l'autre", () => {
    retirer("__fe-0");
    ranger(); ranger(); ranger();
    revenir();
    expect(execute()).toEqual(["a>d1", "b>d2", "c>d3", "s2>b", "s3>c"]);
  });

  it("UNE ENTRÉE DÉCÂBLÉE PUIS RECÂBLÉE RETROUVE SON CÂBLE DANS L'ATELIER", () => {
    const [fil] = dedans.edges.filter((e) => e.source === "__fe-0");
    dedans = { ...dedans, edges: dedans.edges.filter((e) => e !== fil) };
    ranger();
    expect(execute()).not.toContain("s1>a");
    dedans = { ...dedans, edges: [...dedans.edges, { ...fil, targetHandle: "in:1" }] };
    revenir();
    expect(execute()).toContain("s1>a");
    expect(trouverMeta(OUTIL)!.mapEntrees[0]).toEqual({ noeudInterne: "a", portIndex: 1 });
  });

  it("UNE ENTRÉE AJOUTÉE N'HÉRITE PAS DU CÂBLE D'UNE ENTRÉE RETIRÉE", () => {
    retirer("__fe-2");
    exposer("noeud-9", "a", 1);
    revenir();
    expect(execute()).toEqual(["a>d1", "b>d2", "c>d3", "s1>a", "s2>b"]);
    expect(ouverts("entrees")).toEqual(["0:In 1", "1:In 2", "3:In 4"]);
  });

  it("ELLE GARDE SON RANG D'UN RANGEMENT À L'AUTRE, et recâblée aussi ; retirée dans la même visite, elle ne laisse rien", () => {
    exposer("noeud-9", "a", 1);
    ranger(); ranger();
    expect(ouverts("entrees")).toEqual(["0:In 1", "1:In 2", "2:In 3", "3:In 4"]);
    dedans = { ...dedans, edges: dedans.edges.map((e) => (e.source === "noeud-9" ? { ...e, target: "b" } : e)) };
    ranger();
    expect(trouverMeta(OUTIL)!.mapEntrees[3]).toEqual({ noeudInterne: "b", portIndex: 1 });
    retirer("noeud-9");
    ranger();
    expect(trouverMeta(OUTIL)!.entrees).toHaveLength(3);
  });

  it("ROUVERT, l'outil ne montre que ses ports ouverts, sous le même rang", () => {
    retirer("__fe-0");
    revenir();
    dedans = grapheDuNiveau(pile, racine)!;
    expect(dedans.nodes.filter((n) => n.data.ficheId === ID_ENTREE_FRONTIERE).map((n) => n.id)).toEqual(["__fe-1", "__fe-2"]);
    retirer("__fe-1");
    revenir();
    expect(execute()).toEqual(["a>d1", "b>d2", "c>d3", "s3>c"]);
    expect(dedans.nodes.filter((n) => n.data.ficheId === ID_SORTIE_FRONTIERE)).toHaveLength(3);
  });

  // Ctrl+Z rapporte l'intérieur tel qu'une visite précédente le montrait : l'entrée ajoutée alors y porte encore le nom de son
  // nœud, et non celui que l'outil rouvert lui a donné.
  it("UNE ENTRÉE AJOUTÉE QUE CTRL+Z RAPPORTE D'UNE VISITE PRÉCÉDENTE retrouve son câble", () => {
    exposer("noeud-9", "a", 1);
    const alors = dedans;
    revenir();
    racine.current!.edges.push(cable("e4", "s1", "m", 0, 3));
    dedans = grapheDuNiveau(pile, racine)!;
    expect(dedans.nodes.map((n) => n.id)).toContain("__fe-3");
    dedans = alors;
    revenir();
    expect(racine.current!.edges.map((e) => e.id)).toContain("e4");
    expect(trouverMeta(OUTIL)!.entrees).toHaveLength(4);
  });

  it("UN AUTRE OUTIL QUI L'EMPLOIE garde ses câbles de même", () => {
    enregistrerMeta({ id: "meta-dehors", nom: "Dehors", entrees: [], sorties: [], mapEntrees: [], mapSorties: [],
      sousNoeuds: [melange("p", 0), melange("q", 0), { ...melange("k", 0), data: { ficheId: OUTIL, parametres: {} } }],
      sousAretes: [cable("g1", "p", "k", 0, 0), cable("g2", "q", "k", 0, 1)] as unknown as AreteG[] });
    racine.current!.nodes.push({ ...melange("w", 0), data: { ficheId: "meta-dehors", parametres: {} } });
    retirer("__fe-0");
    revenir();
    expect(execute().filter((e) => e.startsWith("w::"))).toEqual(["w::q>w::k::b"]);
  });
});

describe("un port fermé", () => {
  const def = () => registreUI().trouverDef(OUTIL)!;
  const noms = (ports: readonly { nom: string }[]) => ports.map((p) => p.nom);
  beforeEach(() => { retirer("__fe-0"); ranger(); });

  it("NE SE MONTRE PAS SUR LE NŒUD, et les autres gardent leur poignée", () => {
    const html = renderToStaticMarkup(createElement(ReactFlowProvider, null, createElement(ColonnePorts, {
      id: "m", data: { ficheId: OUTIL, parametres: {} } as never, cote: "entree", ports: def().entrees, etat: { visibles: 3 } as never, extensible: false,
      lang: "fr", survolPort: null, setSurvolPort: () => {}, supprimerAretesHandle: () => {}, reglerVisibles: () => {},
      couleurFlux: () => "#fff", stylePort: () => ({}), t: (c: string) => c,
    })));
    expect([...html.matchAll(/data-handleid="([^"]+)"/g)].map((m) => m[1])).toEqual(["in:1", "in:2"]);
    expect([...html.matchAll(/port-label">([^<]+)</g)].map((m) => m[1])).toEqual(["In 2", "In 3"]);
  });

  it("NI DANS L'INFOBULLE, NI DANS LE COMPTE QUE L'OUTIL DONNE DE LUI-MÊME, NI DANS SA HAUTEUR", () => {
    const types = { libelleType: () => "", couleurFlux: () => "", formeFlux: () => "rond" } as never;
    expect(noms(contenuInfobulle(def(), "fr", types).entrees)).toEqual(["In 2", "In 3"]);
    expect(noms(contenuInfobulle(def(), "fr", types).sorties)).toEqual(["Out 1", "Out 2", "Out 3"]);
    expect(def().resume).toContain("2 entrée(s), 3 sortie(s)");
    const seules = { ...def(), sorties: [] };
    expect(tailleDefaut(seules)).toEqual(tailleDefaut({ ...seules, entrees: seules.entrees.filter((p) => !p.ferme) }));
  });

  it("NE SE CÂBLE PLUS, ni à la souris, ni à la voix, ni d'une bulle qui contient l'outil", () => {
    const [s1, m] = [racine.current!.nodes[0], racine.current!.nodes.at(-1)];
    const vers = (rang: number) => validerArete(s1, m, { source: "s1", target: "m", sourceHandle: "out:0", targetHandle: `in:${rang}` });
    expect([vers(0), vers(1), vers(2)]).toEqual([false, true, true]);
    expect(premierLienCompatible({ sorties: [audio("S")], entrees: [] }, def(), () => true)).toEqual({ sortie: 0, entree: 1 });
    const bulle = [{ ...m, data: { ...m.data, bulle: "b" } }, { id: "b", data: { ficheId: "bulle::b" } }] as NoeudG[];
    expect(portsDeBulle(bulle, [], "b", (id) => registreUI().trouverDef(id)).mapEntrees.map((p) => p.portIndex)).toEqual([1, 2]);
  });

  // L'atelier est rangé avec le câble tant qu'on est dans l'outil : l'y rouvrir n'en fait pas une perte.
  it("SON CÂBLE, DANS UN PROJET ENREGISTRÉ DEPUIS L'OUTIL, part sans se dire perdu", () => {
    const perdus: string[] = [];
    const gardes = filtrerAretesInvalides(racine.current!.nodes, racine.current!.edges, perdus);
    expect(gardes.map((e) => e.id)).toEqual(["e2", "e3", "f1", "f2", "f3"]);
    expect(perdus).toEqual([]);
  });
});

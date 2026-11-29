// ui/pose-graphe-compose.test.ts — Le graphe que le compositeur demande se pose tout entier sur le vrai
// registre : aucun réglage écarté, aucun câble refusé, chaque nœud réglé comme la composition le dit ; un
// second lancer des mêmes réglages n'ajoute rien, un graphe nouveau se pose plus bas.
//
// C'est la rencontre des lots 2 et 4 : `versDemande` écrit la demande, la pose du canal du lot 2 la lit
// avec les types de ports du registre, comme la souris. LOT L2 DU 2026-11-29 : la demande vient d'une
// composition par styles, la grille de texte étant retirée.

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Edge } from "@xyflow/react";

import { registre } from "../audio/adaptateur";
import "../plugins/catalogue-pret";
import { valeurCanoniqueChoix } from "../i18n";
import { batirGraphe } from "../audio/compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle, retoucher } from "../audio/compositeur-dimensions";
import { versDemande } from "../audio/compositeur-ecriture";
import type { Role } from "../audio/compositeur-styles";
import { creerPoseGrapheEngendre } from "./hooks/usePoseGrapheEngendre";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";

beforeAll(() => { configurerRegistreUI(registre as unknown as RegistreUI); });
afterEach(() => { vi.restoreAllMocks(); });

/** La demande d'un style à une graine, retouché, les sons dits branchés. */
function demande(style: string, graine = 7, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}, sons: number[] = [], globaux: Partial<ReglagesComposition> = {}) {
  const c = composer(retoucher(reglagesDuStyle(style, graine), globaux, voix));
  return versDemande(batirGraphe(c.lecture, {
    parametres: (id) => registre.trouverDef(id)?.parametres,
    canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
  }, c.titre.fr, sons, { graineDe: c.graineDe }));
}

const COMPOSITEUR = { id: "compo", position: { x: 0, y: 0 }, width: 240, height: 160, data: { ficheId: "composer-soundhelix", parametres: {} } };

function canevas(autres: any[] = [], cables: Edge[] = []) {
  const etat: { nodes: any[]; edges: Edge[] } = { nodes: [...autres, COMPOSITEUR], edges: [...cables] };
  const journal: string[] = [];
  const noeudsRef = { current: etat.nodes }, aretesRef = { current: etat.edges };
  const pose = creerPoseGrapheEngendre({
    noeudsRef, aretesRef, lang: "fr",
    pushHistorique: () => { journal.push("pushHistorique"); },
    setNodes: (f) => { etat.nodes = typeof f === "function" ? f(etat.nodes) : f; journal.push("setNodes"); },
    setEdges: (f) => { etat.edges = typeof f === "function" ? f(etat.edges) : f; journal.push("setEdges"); },
  });
  const rendre = () => { noeudsRef.current = etat.nodes; aretesRef.current = etat.edges; };
  return { etat, journal, pose, rendre };
}

describe("le graphe composé, posé sur le canevas", () => {
  const TOUTES = { melodie: { presence: "presente" }, contre: { presence: "presente" }, nappe: { presence: "presente" }, percussions: { presence: "presente" } } as const;
  for (const [nom, spec0] of [["le tango", () => demande("tango")], ["la techno, ses huit voix, en dorien sur sol", () => demande("techno", 7, TOUTES, [], { mode: "dorien", tonalite: 7 })],
    ["la techno sombre et rapide", () => demande("techno", 3, {}, [], { couleur: "sombre", tempo: "rapide" })]] as const) {
    it(`${nom} : tous les nœuds, tous les câbles, tous les réglages, sans un mot d'avertissement`, () => {
      const averti = vi.spyOn(console, "warn").mockImplementation(() => {});
      const spec = spec0();
      const { etat, journal, pose } = canevas();
      pose("compo", spec);
      expect(averti).not.toHaveBeenCalled();
      const poses = etat.nodes.slice(1);
      expect(spec.reprises).toBeUndefined();
      expect(poses).toHaveLength(spec.nodes.length);
      spec.nodes.forEach((n, i) => {
        expect(poses[i].id).toBe(`compo-${spec.signature}-n${i}`);
        expect(poses[i].data).toMatchObject({ ficheId: n.ficheId, parametres: n.parametres, engendrePar: { demandeur: "compo", signature: spec.signature } });
      });
      expect(etat.edges.map((e) => [e.source, e.sourceHandle, e.target, e.targetHandle])).toEqual(spec.edges.map((e) =>
        [poses[e.source].id, `out:${e.sortie}`, poses[e.target].id, `in:${e.entree}`]));
      expect(journal).toEqual(["pushHistorique", "setNodes", "setEdges"]);
    });
  }

  it("UN SECOND LANCER DES MÊMES RÉGLAGES N'AJOUTE RIEN ; un graphe nouveau se pose plus bas, sans rien recouvrir", () => {
    const { etat, journal, pose, rendre } = canevas();
    pose("compo", demande("tango"));
    rendre();
    const apres = etat.nodes.length;
    pose("compo", demande("tango"));
    expect(etat.nodes).toHaveLength(apres);
    expect(journal).toEqual(["pushHistorique", "setNodes", "setEdges"]);
    pose("compo", demande("tango", 8));
    const premier = etat.nodes.slice(0, apres), second = etat.nodes.slice(apres);
    expect(second.length).toBeGreaterThan(0);
    const croise = (a: any, b: any) => a.position.x < b.position.x + b.width && b.position.x < a.position.x + a.width
      && a.position.y < b.position.y + b.height && b.position.y < a.position.y + a.height;
    expect(second.flatMap((b) => premier.filter((a) => croise(a, b)).map((a) => `${b.id} sur ${a.id}`))).toEqual([]);
    // LA NOTE DU SECOND GRAPHE est sous celle du premier : le bloc est descendu.
    expect(second[0].position.y).toBeGreaterThan(premier[1].position.y);
  });

  it("DEUX SONS BRANCHÉS : leurs câbles sont recopiés vers les deux banques, et tout le reste se pose sans un avertissement", () => {
    const averti = vi.spyOn(console, "warn").mockImplementation(() => {});
    const SOURCES = [
      { id: "frequence", position: { x: -400, y: 0 }, width: 240, height: 140, data: { ficheId: "generateur-frequence", parametres: {} } },
      { id: "barre", position: { x: -400, y: 200 }, width: 240, height: 140, data: { ficheId: "barre-modale", parametres: {} } },
    ];
    const CABLES: Edge[] = [
      { id: "s1", source: "frequence", sourceHandle: "out:0", target: "compo", targetHandle: "in:1" },
      { id: "s2", source: "barre", sourceHandle: "out:0", target: "compo", targetHandle: "in:2" },
    ];
    const spec = demande("tango", 7, { melodie: { instrument: "son1" }, nappe: { presence: "presente", instrument: "son2" } }, [1, 2]);
    const { etat, pose } = canevas(SOURCES, CABLES);
    pose("compo", spec);
    expect(averti).not.toHaveBeenCalled();
    const id = (cle: string) => `compo-${spec.signature}-n${spec.nodes.findIndex((n) => n.label === cle)}`;
    expect(etat.nodes).toHaveLength(3 + spec.nodes.length);
    expect(etat.edges).toHaveLength(2 + spec.edges.length + 2);
    const reprises = etat.edges.filter((e) => e.id.includes("-r"));
    expect(reprises.map((e) => [e.source, e.sourceHandle, e.target, e.targetHandle])).toEqual([
      ["frequence", "out:0", id("melodie.banque"), "in:0"],
      ["barre", "out:0", id("nappe.banque"), "in:0"],
    ]);
  });
});

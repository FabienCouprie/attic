// ui/pose-graphe-compose.test.ts — Le graphe que le compositeur demande se pose tout entier sur le vrai
// registre : aucun réglage écarté, aucun câble refusé, chaque nœud réglé comme la grille le dit ; un
// second lancer de la même lecture n'ajoute rien, une lecture nouvelle se pose plus bas.
//
// C'est la rencontre des lots 2 et 4 : `versDemande` écrit la demande, la pose du canal du lot 2 la lit
// avec les types de ports du registre, comme la souris.

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Edge } from "@xyflow/react";

import { registre } from "../audio/adaptateur";
import { valeurCanoniqueChoix } from "../i18n";
import { lireGrille } from "../audio/compositeur-grille";
import { grilleParDefaut } from "../audio/compositeur-grille-defaut";
import { lirePhrase } from "../audio/compositeur-lecture";
import { batirGraphe } from "../audio/compositeur-graphe";
import { versDemande } from "../audio/compositeur-ecriture";
import { creerPoseGrapheEngendre } from "./hooks/usePoseGrapheEngendre";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";

beforeAll(() => { configurerRegistreUI(registre as unknown as RegistreUI); });
afterEach(() => { vi.restoreAllMocks(); });

const GRILLE = lireGrille(grilleParDefaut("fr"));
const demande = (phrase: string) => versDemande(batirGraphe(lirePhrase(phrase, GRILLE), {
  parametres: (id) => registre.trouverDef(id)?.parametres,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
}, phrase));

const COMPOSITEUR = { id: "compo", position: { x: 0, y: 0 }, width: 240, height: 160, data: { ficheId: "composer-soundhelix", parametres: {} } };

function canevas() {
  const etat: { nodes: any[]; edges: Edge[] } = { nodes: [COMPOSITEUR], edges: [] };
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
  for (const phrase of ["une valse lente et sombre en sol mineur, la mélodie au violon entre tard", "une valse avec les claves", "un rock rapide, la batterie forte"]) {
    it(`« ${phrase} » : tous les nœuds, tous les câbles, tous les réglages, sans un mot d'avertissement`, () => {
      const averti = vi.spyOn(console, "warn").mockImplementation(() => {});
      const spec = demande(phrase);
      const { etat, journal, pose } = canevas();
      pose("compo", spec);
      expect(averti).not.toHaveBeenCalled();
      const poses = etat.nodes.slice(1);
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

  it("UN SECOND LANCER DE LA MÊME LECTURE N'AJOUTE RIEN ; une lecture nouvelle se pose plus bas, sans rien recouvrir", () => {
    const { etat, journal, pose, rendre } = canevas();
    pose("compo", demande("une valse"));
    rendre();
    const apres = etat.nodes.length;
    pose("compo", demande("une valse"));
    expect(etat.nodes).toHaveLength(apres);
    expect(journal).toEqual(["pushHistorique", "setNodes", "setEdges"]);
    pose("compo", demande("une marche"));
    const premier = etat.nodes.slice(0, apres), second = etat.nodes.slice(apres);
    expect(second.length).toBeGreaterThan(0);
    const croise = (a: any, b: any) => a.position.x < b.position.x + b.width && b.position.x < a.position.x + a.width
      && a.position.y < b.position.y + b.height && b.position.y < a.position.y + a.height;
    expect(second.flatMap((b) => premier.filter((a) => croise(a, b)).map((a) => `${b.id} sur ${a.id}`))).toEqual([]);
    // LA NOTE DE LA SECONDE LECTURE est sous celle de la première : le bloc est descendu.
    expect(second[0].position.y).toBeGreaterThan(premier[1].position.y);
  });
});

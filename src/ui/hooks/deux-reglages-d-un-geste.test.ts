// @vitest-environment jsdom
// ui/hooks/deux-reglages-d-un-geste.test.ts — Deux réglages changés dans le même geste tiennent tous les deux.
//
// LE DÉFAUT QUE CES CAS TIENNENT FERMÉ (revue du 2026-12-24). `changerReglage` calculait les réglages sur le nœud du
// dernier rendu, puis les remplaçait tous : le second réglage d'un même geste effaçait le premier. Mesuré dans
// l'application : « Nouveau tour » du quiz change la graine puis vide les réponses, et reposait les mêmes questions ; une
// portée qu'on redimensionne change sa largeur puis sa hauteur, et gardait son ancienne largeur.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import "../../composition";
import "../../plugins/catalogue-pret";

import { useRelanceApresReglage } from "./useRelanceApresReglage";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Reglages = Record<string, number | string>;
type Noeud = { id: string; data: { ficheId: string; parametres: Reglages } };

let demonter: (() => Promise<void>) | null = null;
afterEach(async () => { await demonter?.(); demonter = null; });

/** Un atelier d'un nœud, dont la référence suit au rendu, comme dans `App.tsx`. */
async function monter(ficheId: string, parametres: Reglages) {
  const envoyer = vi.fn(), remise = vi.fn();
  let changer: ReturnType<typeof useRelanceApresReglage>["changerReglage"];
  let vus: Noeud[] = [], ecrire: (f: (n: Noeud[]) => Noeud[]) => void;
  const Atelier = () => {
    const [nodes, setNodes] = useState<Noeud[]>([{ id: "n", data: { ficheId, parametres } }]);
    const noeudsRef = useRef(nodes), lancerRef = useRef(vi.fn());
    useEffect(() => { noeudsRef.current = nodes; }, [nodes]);
    changer = useRelanceApresReglage({
      noeudsRef, lancerRef, envoyer: envoyer as never, reinitialiserPourReglage: remise, setNodes: setNodes as never,
    }).changerReglage;
    vus = nodes;
    ecrire = setNodes;
    return null;
  };
  const racine: Root = createRoot(document.createElement("div"));
  await act(async () => { racine.render(createElement(Atelier)); });
  demonter = () => act(async () => { racine.unmount(); });
  return {
    geste: (f: (changer: (nom: string, valeur: number | string) => Reglages | null) => void) =>
      act(async () => { f((nom, valeur) => changer("n", nom, valeur)); }),
    /** Un autre geste qui écrit un réglage sans passer par `changerReglage`, comme le patch Pure Data et son « Patch ». */
    ecrireAilleurs: (r: Reglages) => ecrire((nds) => nds.map((n) => ({ ...n, data: { ...n.data, parametres: { ...n.data.parametres, ...r } } }))),
    reglages: () => vus[0].data.parametres,
    remise,
  };
}

describe("deux réglages changés dans le même geste", () => {
  it("TIENNENT TOUS LES DEUX, et les autres ne bougent pas", async () => {
    const a = await monter("quiz", { Graine: 7, "Réponses": "0,2,1", "Thème": "tout" });
    await a.geste((changer) => { changer("Graine", 1234); changer("Réponses", ""); });
    expect(a.reglages()).toEqual({ Graine: 1234, "Réponses": "", "Thème": "tout" });
    expect(a.remise, "chacun périme le nœud, comme avant").toHaveBeenCalledTimes(2);
  });

  // « Fréquence » suit « Forme » tant que personne ne l'a choisie (`core/reglages-lies.ts`). Choisie dans le même geste,
  // elle repassait au défaut de la nouvelle forme.
  it("ET UNE LIAISON DE LA FICHE LIT CE QUE LE PREMIER A LAISSÉ", async () => {
    const a = await monter("courbe", { Forme: "sinus", "Fréquence": 0.5 });
    await a.geste((changer) => { changer("Fréquence", 3); changer("Forme", "logistique"); });
    expect(a.reglages()).toMatchObject({ Forme: "logistique", "Fréquence": 3 });
  });

  it("ET CE QU'UN AUTRE GESTE VIENT D'ÉCRIRE RESTE : le calcul part des réglages du nœud, et non de ceux du dernier rendu", async () => {
    const a = await monter("quiz", { Graine: 7, "Réponses": "0,2,1" });
    await a.geste((changer) => { a.ecrireAilleurs({ "Thème": "sources" }); changer("Graine", 1234); });
    expect(a.reglages()).toEqual({ Graine: 1234, "Réponses": "0,2,1", "Thème": "sources" });
  });

  it("CE QUI EST RENDU À L'INSPECTEUR porte aussi les deux", async () => {
    const a = await monter("quiz", { Graine: 7, "Réponses": "0,2,1" });
    const rendus: (Reglages | null)[] = [];
    await a.geste((changer) => { rendus.push(changer("Graine", 1234), changer("Réponses", "")); });
    expect(rendus[1]).toEqual({ Graine: 1234, "Réponses": "" });
  });
});

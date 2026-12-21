// ui/recepteur-vues-de-sortie.test.ts — Ce qu'un nœud montre en face de ses ports paraît à temps, et part à temps.
//
// UNE VUE DE SORTIE SE LIT POUR DÉCIDER QUOI BRANCHER, d'où deux règles que le récepteur n'applique qu'à elle :
//   - elle est posée dès que son nœud a fini, regardé ou non, et non à la fin de la passe ;
//   - l'aperçu d'avant s'efface dès que le nœud repart, pour qu'un calcul arrêté en route ne laisse pas
//     l'ancien passer pour le neuf.
// Les autres nœuds gardent la règle commune, qu'éprouve `recepteur-moteur.test.ts`.
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EvenementDuMoteur } from "../core/protocole-moteur";
import { Respiration } from "../core/respirer";
import { creerRecepteurDuMoteur } from "./recepteur-moteur";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";
import { declarerVues, oublierVues, parId } from "./registre-vues";
import { effacerResultats, resultatDe } from "./resultats";
import { reinitialiserStatuts } from "./statuts";

beforeEach(() => {
  reinitialiserStatuts();
  effacerResultats();
  configurerRegistreUI({ trouverDef: () => undefined } as unknown as RegistreUI);
  oublierVues();
  declarerVues([{ correspond: parId("a-ports-vus"), vue: () => null, position: "sortie" }]);
});
afterEach(() => { reinitialiserStatuts(); effacerResultats(); oublierVues(); });

/** « v » montre quelque chose en face de ses ports, « a » non. Un méta est ouvert : seul un nœud sélectionné est regardé. */
const recepteur = (regarde?: string) => creerRecepteurDuMoteur({
  affichage: { trouverDef: (() => undefined) as never, aretesRef: { current: [] }, pileMetaRef: { current: [{ metaId: "m", nom: "m" }] } },
  noeudsVisibles: () => [{ id: "v", data: { ficheId: "a-ports-vus" } }, { id: "a", data: { ficheId: "texte" } }].map((n) => ({ ...n, selected: n.id === regarde })),
  setNodes: () => {}, enExecution: () => {}, liaison: () => ({ t: (cle) => cle }), respiration: () => new Respiration(0),
});
const fini = (id: string, montre: number): EvenementDuMoteur<unknown> => ({ genre: "noeudFini", generation: 1, id, rendu: { valeurs: ["x"], affichage: { montre } } });
const statut = (id: string, s: string): EvenementDuMoteur<unknown> => ({ genre: "statut", generation: 1, id, statut: s, progressionDuNoeud: false });

describe("un nœud qui montre quelque chose en face de ses ports de sortie", () => {
  it("EST POSÉ DÈS QU'IL A FINI, sans être regardé, et sans attendre la fin de la passe", async () => {
    const r = recepteur();
    const pose = r.recevoir(fini("v", 1));
    expect(pose).toBeInstanceOf(Promise);
    await pose;
    expect(resultatDe("v")._affichage).toEqual({ montre: 1 });
    expect(r.recevoir(fini("a", 1)), "un autre nœud attend la pose finale").toBeUndefined();
  });

  it("PERD L'APERÇU D'AVANT DÈS QU'IL REPART, et garde le reste de son résultat jusqu'au nouveau", async () => {
    const r = recepteur("a");
    await r.recevoir(fini("v", 1));
    await r.recevoir(fini("a", 1));
    r.recevoir(statut("v", "termine"));
    expect(resultatDe("v")._affichage, "un nœud qui finit garde le sien").toEqual({ montre: 1 });
    r.recevoir(statut("v", "en_cours"));
    r.recevoir(statut("a", "en_cours"));
    expect(resultatDe("v")).not.toHaveProperty("_affichage");
    expect(resultatDe("v").scriptGenere).toBe("x");
    expect(resultatDe("a")._affichage, "un autre nœud garde le sien pendant qu'il recalcule").toEqual({ montre: 1 });
  });
});

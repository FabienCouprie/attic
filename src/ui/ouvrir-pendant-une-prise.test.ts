// ui/ouvrir-pendant-une-prise.test.ts — Aucun projet ne s'ouvre pendant une prise, et le refus nomme le nœud (D35-B).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../core";
import { fiches } from "../plugins/entrees";
import { configurerRegistreUI } from "./registre-actif";
import { arreterLesCaptures, commencerCaptureSon } from "./captures-en-cours";
import { FICHE_DE_LA_SORTE, refusPendantUnePrise } from "./ouvrir-pendant-une-prise";
import { importerProjet, type OptionsImportProjet } from "./hooks/useImportProjet";
import type { EcrivainDePrise } from "./prise-au-fil";

/** Un enregistreur du navigateur qui ne rend rien avant son arrêt. */
class FauxEnregistreur {
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; setTimeout(() => this.onstop?.(), 0); }
}

const SANS_ECRITURE: EcrivainDePrise = { ajouter() {}, remplacer() {}, terminer: async () => null, abandonner: async () => {} };

function prise(id: string, sorte: "micro" | "systeme" = "micro") {
  const flux = { getTracks: () => [{ readyState: "live", stop() {} }] } as unknown as MediaStream;
  return commencerCaptureSon({
    id, sorte, flux, ecrivain: SANS_ECRITURE, livrer: () => {},
    Enregistreur: FauxEnregistreur as unknown as typeof MediaRecorder,
  });
}

/** Les fiches des trois captures, sous leurs vrais noms ; sans leurs ports, dont ce registre n'a pas les types. */
function registreDesCaptures() {
  const r = creerRegistre<unknown, unknown>();
  for (const id of Object.values(FICHE_DE_LA_SORTE)) {
    const f = fiches.find((x) => x.id === id)!;
    r.enregistrer({ id, nom: f.nom, nomEn: f.nomEn, univers: f.univers, famille: f.famille, resume: f.resume,
      entrees: [], sorties: [], parametres: [], executer: async () => ({ valeurs: [] }) });
  }
  return r;
}

const PROJET = JSON.stringify({ formatVersion: 1, nodes: [
  { id: "noeud-1", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "enregistreur-audio", parametres: {} } },
], edges: [] });

function temoins(): OptionsImportProjet {
  return {
    setNodes: vi.fn(), setEdges: vi.fn(), setPile: vi.fn(), setCurrentFilePath: vi.fn(), noterOuverture: vi.fn(),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: vi.fn(), lancerRef: { current: vi.fn() },
  } as unknown as OptionsImportProjet;
}

let alertes: string[] = [];
beforeEach(() => {
  alertes = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("alert", (m: string) => { alertes.push(m); });
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(registreDesCaptures());
});
afterEach(async () => {
  await arreterLesCaptures(50);
  vi.unstubAllGlobals();
});

describe("le refus d'ouvrir pendant une prise", () => {
  it("NOMME LE NŒUD PAR LE NOM QUE LE CANEVAS LUI DONNE, pour les trois captures", () => {
    expect(refusPendantUnePrise("ouvrir", ["micro"])).toBe("Arrêtez la prise de « Enregistreur » avant d'ouvrir un autre projet.");
    expect(refusPendantUnePrise("ouvrir", ["systeme"])).toBe("Arrêtez la prise de « Capture système audio » avant d'ouvrir un autre projet.");
    expect(refusPendantUnePrise("ouvrir", ["midi"])).toBe("Arrêtez la prise de « Capture MIDI » avant d'ouvrir un autre projet.");
    for (const ficheId of Object.values(FICHE_DE_LA_SORTE)) {
      expect(fiches.some((f) => f.id === ficheId), `la fiche ${ficheId} existe`).toBe(true);
    }
  });

  it("PLUSIEURS PRISES SE DISENT AU PLURIEL ; « Recharger le fichier » a sa phrase", () => {
    expect(refusPendantUnePrise("ouvrir", ["micro", "midi"])).toBe("Arrêtez les prises de « Enregistreur », « Capture MIDI » avant d'ouvrir un autre projet.");
    expect(refusPendantUnePrise("ouvrir", ["micro", "micro"]), "deux enregistreurs, un seul nom").toBe("Arrêtez les prises de « Enregistreur » avant d'ouvrir un autre projet.");
    expect(refusPendantUnePrise("recharger", ["micro"])).toBe("Arrêtez la prise de « Enregistreur » avant de recharger le fichier.");
  });

  it("RIEN SANS PRISE ; LA PRISE QUI TOURNE EST LUE DANS LE REGISTRE DES CAPTURES", async () => {
    expect(refusPendantUnePrise("ouvrir")).toBeNull();
    const c = prise("r");
    expect(refusPendantUnePrise("ouvrir")).toBe("Arrêtez la prise de « Enregistreur » avant d'ouvrir un autre projet.");
    await c.arreter();
    expect(refusPendantUnePrise("ouvrir"), "la prise arrêtée ne refuse plus rien").toBeNull();
  });
});

describe("ouvrir un projet pendant une prise", () => {
  it("EST REFUSÉ AVANT LE DIALOGUE : rien n'est lu, rien n'est posé, et la prise tourne encore", async () => {
    const lire = vi.fn(async () => null);
    vi.stubGlobal("window", { api: { ouvrirFichier: lire } });
    prise("r");
    const o = temoins();
    expect(await importerProjet(o, (c) => c)).toBe(false);
    expect(lire, "le dialogue ne s'ouvre pas").not.toHaveBeenCalled();
    expect(await importerProjet(o, (c) => c, new File([PROJET], "projet.json"))).toBe(false);
    expect(await importerProjet(o, (c) => c, undefined, { lu: { chemin: "D:/p.json", texte: PROJET } })).toBe(false);
    expect(o.setNodes).not.toHaveBeenCalled();
    expect(alertes).toEqual([
      "Arrêtez la prise de « Enregistreur » avant d'ouvrir un autre projet.",
      "Arrêtez la prise de « Enregistreur » avant d'ouvrir un autre projet.",
      "Arrêtez la prise de « Enregistreur » avant de recharger le fichier.",
    ]);
    expect(refusPendantUnePrise("ouvrir"), "la prise n'est pas arrêtée").not.toBeNull();
  });

  it("S'OUVRE SANS PRISE, comme avant", async () => {
    const o = temoins();
    expect(await importerProjet(o, (c) => c, new File([PROJET], "projet.json"))).toBe(true);
    expect(o.setNodes).toHaveBeenCalledTimes(1);
    expect(alertes).toEqual([]);
  });
});

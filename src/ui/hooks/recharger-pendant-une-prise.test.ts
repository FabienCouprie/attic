// ui/hooks/recharger-pendant-une-prise.test.ts — « Recharger la fenêtre » arrête la prise et l'écrit
// avant de recharger, et la page rechargée la rend sans la dire coupée (D36-A).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arreterLesCaptures, captureDuNoeud, commencerCaptureSon } from "../captures-en-cours";
import { ouvrirPriseAuFil } from "../prise-au-fil";
import { prisesNotees, reprendreLesPrises, type PriseNotee } from "../prises-notees";
import { rechargerLaFenetre } from "./useCommandesBarre";
import { direLaPriseSansFichier, oublierLaPriseSansFichier } from "../prises-sans-fichier";
import { PRISE_AU_MICRO } from "../prises";

/** Un enregistreur du navigateur : il rend un morceau à la demande, et le dernier à l'arrêt. */
class FauxEnregistreur {
  static tous: FauxEnregistreur[] = [];
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() { FauxEnregistreur.tous.push(this); }
  start() { this.state = "recording"; }
  rendre(...v: number[]) { this.ondataavailable?.({ data: new Blob([new Uint8Array(v)]) }); }
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    setTimeout(() => { this.rendre(9); this.onstop?.(); }, 0);
  }
}

function stockage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

/** Le disque du pont : chaque fichier et ses octets, écrits puis allongés. */
function disque() {
  const fichiers = new Map<string, number[]>();
  const api = {
    ecrireFichier: async (c: string, d: Uint8Array) => { fichiers.set(c, [...d]); return c; },
    ajouterAuFichier: async (c: string, d: Uint8Array) => { fichiers.get(c)!.push(...d); return true; },
  };
  return { fichiers, api };
}

const flux = () => ({ getTracks: () => [{ readyState: "live", stop() {} }] }) as unknown as MediaStream;

beforeEach(() => { vi.stubGlobal("localStorage", stockage()); });
afterEach(async () => {
  await arreterLesCaptures(50);
  FauxEnregistreur.tous = [];
  vi.unstubAllGlobals();
});

describe("recharger la fenêtre pendant une prise", () => {
  it("LA PRISE S'ARRÊTE, S'ÉCRIT TOUT ENTIÈRE ET REVIENT À SON NŒUD AVANT L'EN-COURS, ET L'EN-COURS AVANT LE RECHARGEMENT", async () => {
    const { fichiers, api } = disque();
    const ordre: string[] = [];
    commencerCaptureSon({
      id: "r", sorte: "micro", flux: flux(), Enregistreur: FauxEnregistreur as unknown as typeof MediaRecorder,
      ecrivain: ouvrirPriseAuFil({ api, dossier: "D:/t", type: "audio/webm",
        note: { id: "r", fenetre: "A", porte: "enregistrementBlob", cle: "enregistrementChemin", avant: null } }),
      livrer: (_blob, ecrite) => ordre.push(ecrite ? "livrée, écrite" : "livrée, non écrite"),
    });
    const mr = FauxEnregistreur.tous.at(-1)!;
    mr.rendre(1, 2);
    mr.rendre(3);
    let notesAuRechargement: PriseNotee[] = [];
    await rechargerLaFenetre(() => ordre.push("en-cours"), () => { ordre.push("rechargée"); notesAuRechargement = prisesNotees(); });

    expect(ordre).toEqual(["livrée, écrite", "en-cours", "rechargée"]);
    expect(captureDuNoeud("r"), "le micro est rendu").toBeUndefined();
    const [chemin] = [...fichiers.keys()];
    expect(fichiers.get(chemin), "jusqu'au dernier morceau, celui de l'arrêt").toEqual([1, 2, 3, 9]);
    expect(notesAuRechargement).toEqual([expect.objectContaining({ chemin, complete: true })]);
    const { reprises } = reprendreLesPrises([{ id: "r", data: {} }], "A", false, "A");
    expect(reprises, "la page rechargée la rend sans la dire coupée").toEqual([{ id: "r", porte: "enregistrementBlob", chemin, coupee: false }]);
  });

  it("SANS PRISE, L'EN-COURS PUIS LE RECHARGEMENT, comme avant", async () => {
    const ordre: string[] = [];
    await rechargerLaFenetre(() => ordre.push("en-cours"), () => ordre.push("rechargée"));
    expect(ordre).toEqual(["en-cours", "rechargée"]);
  });

  // D50-A, 2026-12-13 : recharger perdait sans un mot une prise que le disque avait refusée.
  it("UNE PRISE QU'AUCUN FICHIER NE GARDE EST DITE ; QUI RESTE NE RECHARGE PAS, et l'en-cours ne s'écrit pas", async () => {
    const p = { id: "r", blob: new Blob([new Uint8Array([7])], { type: "audio/webm" }), champs: PRISE_AU_MICRO };
    await direLaPriseSansFichier(undefined, p, "?", () => false);
    const ordre: string[] = [];
    const questions: string[] = [];
    await rechargerLaFenetre(() => ordre.push("en-cours"), () => ordre.push("rechargée"), (m) => { questions.push(m); return false; });
    expect(questions).toHaveLength(2);
    expect(ordre).toEqual([]);
    oublierLaPriseSansFichier("r");
  });
});

// @vitest-environment jsdom
// ui/prise-sous-la-chute.test.ts — Une prise qui tourne quand l'atelier tombe se dit, s'arrête à la
// demande, et ni « Réessayer » ni « Ouvrir sans le graphe en cours » ne la perdent.
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION LE 2026-12-13. L'atelier tombé pendant une prise au micro, la
// prise continuait sous l'écran de la frontière globale, micro ouvert, sans un bouton ni un mot ;
// « Réessayer » rechargeait sans l'arrêter, et elle revenait coupée de son dernier morceau ; « Ouvrir
// sans le graphe en cours » la laissait sous `prises/`, rattachée à rien.
//
// CE QUE CE FICHIER TIENT. D46-A : l'écran dit la prise, son nœud et sa durée, elle continue jusqu'à
// « Arrêter la prise », qui l'arrête, l'écrit et dit où. D39-A : « Réessayer » l'arrête et l'écrit
// avant de recharger. D40-A : « Ouvrir sans le graphe en cours » l'arrête et l'écrit avant la mise de
// côté ; que le fichier la porte sur son nœud est tenu par `ui/sans-le-graphe.test.ts`. La prise est
// celle du registre, écrite au fil sur un disque simulé dont chaque octet est relu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configurerRegistreMeta, creerRegistre } from "../core";
import { fiches } from "../plugins/entrees";
import { configurerRegistreUI } from "./registre-actif";
import { arreterLesCaptures, captureDuNoeud, commencerCaptureSon } from "./captures-en-cours";
import { ErreurBoundary } from "./ErreurBoundary";
import { demarrage } from "./fenetre";
import { ouvrirPriseAuFil } from "./prise-au-fil";
import { prisesNotees, type PriseNotee } from "./prises-notees";
import type { IssueMiseDeCote } from "./sans-le-graphe";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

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

function Sonde(): null { throw new Error("l'atelier a levé"); }

let racine: Root | null = null;
let hote: HTMLElement;
let fichiers: Map<string, number[]>;
vi.spyOn(console, "error").mockImplementation(() => {});

/** Une prise au micro sur « r », écrite au fil ; sans `ecrire`, aucun pont n'écrit rien. */
async function commencer(ecrire = true) {
  fichiers = new Map();
  const api = ecrire ? {
    ecrireFichier: async (c: string, d: Uint8Array) => { fichiers.set(c, [...d]); return c; },
    ajouterAuFichier: async (c: string, d: Uint8Array) => { fichiers.get(c)!.push(...d); return true; },
  } : undefined;
  commencerCaptureSon({
    id: "r", sorte: "micro", Enregistreur: FauxEnregistreur as unknown as typeof MediaRecorder,
    flux: { getTracks: () => [{ readyState: "live", stop() {} }] } as unknown as MediaStream,
    ecrivain: ouvrirPriseAuFil({ api, dossier: "D:/t", type: "audio/webm",
      note: { id: "r", fenetre: demarrage().id, porte: "enregistrementBlob", cle: "enregistrementChemin", avant: null } }),
    livrer: () => {},
  });
  FauxEnregistreur.tous.at(-1)!.rendre(1, 2);
  if (ecrire) await vi.waitFor(() => expect(prisesNotees()).toHaveLength(1));
}

interface Temoins { recharger: () => void; mettreDeCote: () => Promise<IssueMiseDeCote> }

/** L'atelier tombe, pour la seconde fois : l'écran offre les deux boutons. */
function tomber(t: Partial<Temoins> = {}) {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  act(() => racine!.render(createElement(ErreurBoundary, { chuteAvant: true, ...t, children: createElement(Sonde) })));
}
const bouton = (texte: string) => [...hote.querySelectorAll("button")].find((b) => b.textContent === texte);
const dit = () => hote.querySelector("[role=status]")?.textContent ?? null;
const cliquer = (texte: string) => act(async () => { bouton(texte)!.click(); });
const laNote = (): PriseNotee | undefined => prisesNotees()[0];

beforeEach(() => {
  const r = creerRegistre<unknown, unknown>();
  const f = fiches.find((x) => x.id === "enregistreur-audio")!;
  r.enregistrer({ id: f.id, nom: f.nom, nomEn: f.nomEn, univers: f.univers, famille: f.famille, resume: f.resume,
    entrees: [], sorties: [], parametres: [], executer: async () => ({ valeurs: [] }) });
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(r);
});
afterEach(async () => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  await arreterLesCaptures(50);
  FauxEnregistreur.tous = [];
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

describe("l'écran de la chute dit la prise qui tourne (D46-A)", () => {
  it("LE NŒUD QUI ENREGISTRE ET SA DURÉE, RECOMPTÉE CHAQUE SECONDE ; LA PRISE CONTINUE", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    await commencer();
    tomber();
    expect(dit()).toContain("Une prise tourne encore sur « Enregistreur » : 0 s.");
    act(() => { vi.advanceTimersByTime(14_000); });
    expect(dit(), "la durée ne bouge pas sous l'écran").toContain("« Enregistreur » : 14 s.");
    expect(captureDuNoeud("r"), "la chute a arrêté la prise").toBeDefined();
    expect(FauxEnregistreur.tous[0].state).toBe("recording");
  });

  it("« ARRÊTER LA PRISE » L'ARRÊTE, L'ÉCRIT JUSQU'À SON DERNIER MORCEAU, ET DIT OÙ ; la page reste", async () => {
    const recharger = vi.fn();
    await commencer();
    tomber({ recharger });
    await cliquer("Arrêter la prise");
    await vi.waitFor(() => expect(dit()).toMatch(/^Prise arrêtée et écrite : /));
    const [chemin] = [...fichiers.keys()];
    expect(dit()).toBe(`Prise arrêtée et écrite : ${chemin}`);
    expect(fichiers.get(chemin)).toEqual([1, 2, 9]);
    expect(laNote(), "sa note la rendra à son nœud").toMatchObject({ chemin, complete: true });
    expect(captureDuNoeud("r")).toBeUndefined();
    expect(recharger).not.toHaveBeenCalled();
  });

  it("UNE PRISE QUE RIEN N'A PU ÉCRIRE LE DIT", async () => {
    await commencer(false);
    tomber();
    await cliquer("Arrêter la prise");
    await vi.waitFor(() => expect(dit()).toBe("Prise arrêtée, mais aucun fichier ne la garde."));
  });

  it("SANS PRISE, L'ÉCRAN N'EN DIT RIEN", () => {
    tomber();
    expect(dit()).toBeNull();
    expect(bouton("Arrêter la prise")).toBeUndefined();
  });
});

describe("les boutons de l'écran arrêtent et écrivent la prise avant de quitter la page", () => {
  it("« RÉESSAYER » : LA PRISE EST ENTIÈRE ET SA NOTE COMPLÈTE AU RECHARGEMENT (D39-A)", async () => {
    let auRechargement: { note?: PriseNotee; octets?: number[]; tourne: boolean } | null = null;
    await commencer();
    tomber({ recharger: () => { auRechargement = { note: laNote(), octets: [...fichiers.values()][0], tourne: !!captureDuNoeud("r") }; } });
    await cliquer("Réessayer");
    await vi.waitFor(() => expect(auRechargement).not.toBeNull());
    expect(auRechargement).toEqual({ note: expect.objectContaining({ complete: true }), octets: [1, 2, 9], tourne: false });
  });

  it("« OUVRIR SANS LE GRAPHE EN COURS » : LA PRISE EST ENTIÈRE AVANT LA MISE DE CÔTÉ (D40-A)", async () => {
    const ordre: string[] = [];
    await commencer();
    tomber({
      recharger: () => { ordre.push("recharger"); },
      mettreDeCote: async () => {
        ordre.push(laNote()?.complete && !captureDuNoeud("r") ? "de côté, prise écrite" : "de côté, prise en cours");
        return { issue: "mis-de-cote", ou: "C:/x.json" };
      },
    });
    await cliquer("Ouvrir sans le graphe en cours");
    await vi.waitFor(() => expect(ordre).toEqual(["de côté, prise écrite", "recharger"]));
  });
});

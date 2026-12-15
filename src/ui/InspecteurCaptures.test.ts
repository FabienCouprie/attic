// @vitest-environment jsdom
// ui/InspecteurCaptures.test.ts — Le panneau montre la prise de SON nœud, et la retrouve quand on y revient (D21-C).
//
// MESURÉ DANS L'APPLICATION LE 2026-12-13, avant la correction : une prise commencée, puis un nœud
// d'une autre sorte choisi, la prise continuait sans bouton pour l'arrêter, micro ouvert ; un autre
// enregistreur choisi montrait « Arrêter » et le compteur du premier. Ces cas refont les deux gestes
// sur les vrais panneaux.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CaptureMidiInspecteur, CaptureSystemeInspecteur, EnregistreurInspecteur } from "./InspecteurCaptures";
import { arreterLesCaptures, captureDuNoeud } from "./captures-en-cours";
import type { EcrivainDePrise } from "./prise-au-fil";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class FauxEnregistreur {
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() { this.state = "recording"; }
  stop() {
    this.state = "inactive";
    setTimeout(() => { this.ondataavailable?.({ data: new Blob([new Uint8Array([7])]) }); this.onstop?.(); }, 0);
  }
}

let pistes: { readyState: string; stop(): void }[];
let racine: Root | null;
let conteneur: HTMLDivElement;
const livrees: { id: string; ecrite: string | null | undefined }[] = [];
const ouvertures: unknown[][] = [];

const ECRIVAIN: EcrivainDePrise = { ajouter() {}, remplacer() {}, terminer: async () => "D:/t/prises/p.webm", abandonner: async () => {} };
let ecrivain: EcrivainDePrise;
const enregistreur = (id: string, chemin?: string) => ({ id, data: { ficheId: "enregistreur-audio", parametres: {}, ...(chemin ? { enregistrementChemin: chemin } : {}) } });

async function montrer(noeud: ReturnType<typeof enregistreur>) {
  racine ??= createRoot(conteneur);
  await act(async () => {
    racine!.render(createElement(EnregistreurInspecteur, {
      noeud,
      onEnregistrer: (id: string, _b: Blob, ecrite?: string | null) => { livrees.push({ id, ecrite }); },
      onOuvrirPrise: (...a: unknown[]) => { ouvertures.push(a); return ecrivain; },
    }));
  });
}

async function demonter() {
  await act(async () => { racine?.unmount(); });
  racine = null;
}

const boutons = () => [...conteneur.querySelectorAll("button")].map((b) => b.className);
async function cliquer(classe: string) {
  await act(async () => { conteneur.querySelector<HTMLButtonElement>(`button.${classe}`)!.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
}

beforeEach(() => {
  ecrivain = ECRIVAIN;
  pistes = [];
  livrees.length = 0;
  ouvertures.length = 0;
  conteneur = document.createElement("div");
  racine = null;
  vi.stubGlobal("MediaRecorder", FauxEnregistreur);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => {
        const piste = { readyState: "live", stop() { piste.readyState = "ended"; } };
        pistes.push(piste);
        return { getTracks: () => [piste] };
      },
      enumerateDevices: async () => [],
    },
  });
});

afterEach(async () => {
  await demonter();
  await arreterLesCaptures(50);
  vi.unstubAllGlobals();
});

describe("le panneau de l'enregistreur", () => {
  it("D47-A : UNE PRISE QUE LE DISQUE REFUSE LE DIT SOUS LE COMPTEUR, ET LA LIGNE PART QUAND L'ÉCRITURE REPREND", async () => {
    let coupee = false;
    const vus = new Set<() => void>();
    ecrivain = {
      ...ECRIVAIN,
      get interrompue() { return coupee; },
      observer(f) { vus.add(f); return () => { vus.delete(f); }; },
    };
    const basculer = async (v: boolean) => { await act(async () => { coupee = v; for (const f of [...vus]) f(); }); };
    const dit = () => conteneur.querySelector("[role=status]")?.textContent ?? "";
    await montrer(enregistreur("r"));
    await cliquer("attic-node-btn-record");
    expect(dit()).toBe("");
    await basculer(true);
    expect(dit()).toMatch(/ne s'écrit plus sur le disque/);
    expect(boutons(), "la prise continue, et s'arrête toujours").toContain("attic-node-btn-stop");
    await basculer(false);
    expect(dit()).toBe("");
    await cliquer("attic-node-btn-stop");
    expect(vus.size, "l'arrêt ne suit plus l'écriture").toBe(0);
  });

  it("UN AUTRE ENREGISTREUR CHOISI NE REÇOIT PAS LA PRISE DU PREMIER, et revenir au premier la retrouve", async () => {
    await montrer(enregistreur("r"));
    await cliquer("attic-node-btn-record");
    expect(boutons()).toContain("attic-node-btn-stop");
    await montrer(enregistreur("r2"));
    expect(boutons(), "r2 n'enregistre pas").not.toContain("attic-node-btn-stop");
    expect(conteneur.querySelector(".attic-node-rec-indicator")).toBeNull();
    await montrer(enregistreur("r"));
    await cliquer("attic-node-btn-stop");
    expect(livrees).toEqual([{ id: "r", ecrite: "D:/t/prises/p.webm" }]);
  });

  it("LE PANNEAU DÉMONTÉ PENDANT LA PRISE (un nœud d'une autre sorte choisi) LA RETROUVE, AVEC « ARRÊTER », et l'arrêt ferme le micro", async () => {
    await montrer(enregistreur("r"));
    await cliquer("attic-node-btn-record");
    await demonter();
    expect(captureDuNoeud("r"), "la prise continue sans son panneau").toBeDefined();
    await montrer(enregistreur("r"));
    expect(boutons()).toContain("attic-node-btn-stop");
    await cliquer("attic-node-btn-stop");
    expect(livrees.map((l) => l.id)).toEqual(["r"]);
    // Chaque montage demande aussi la permission par un flux aussitôt fermé : tous doivent l'être.
    expect(pistes.length).toBeGreaterThanOrEqual(2);
    expect(pistes.filter((p) => p.readyState !== "ended")).toEqual([]);
  });

  it("LA PRISE S'ÉCRIT PAR LE GESTE, qui reçoit le chemin que le nœud gardait avant elle", async () => {
    await montrer(enregistreur("r", "D:/t/prises/vieille.webm"));
    await cliquer("attic-node-btn-record");
    expect(ouvertures).toEqual([["r", "micro", "D:/t/prises/vieille.webm"]]);
  });

  it("LE MAGNÉTOPHONE RESTE À L'ARRÊT, TOURNE PENDANT LA PRISE ET S'ARRÊTE AVEC ELLE", async () => {
    const animation = () => conteneur.querySelector<HTMLElement>(".animation-enregistreur")!;
    await montrer(enregistreur("r"));
    expect(animation()).not.toBeNull();
    expect(animation().dataset.actif).toBe("non");
    expect(animation().classList.contains("actif")).toBe(false);
    await cliquer("attic-node-btn-record");
    expect(animation().dataset.actif).toBe("oui");
    expect(animation().classList.contains("actif")).toBe(true);
    await cliquer("attic-node-btn-stop");
    expect(animation().dataset.actif).toBe("non");
    expect(animation().classList.contains("actif")).toBe(false);
  });

  it("LE MAGNÉTOPHONE SE PLACE SOUS LA SECTION PÉRIPHÉRIQUE", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const piste = { readyState: "live", stop() { piste.readyState = "ended"; } };
          pistes.push(piste);
          return { getTracks: () => [piste] };
        },
        enumerateDevices: async () => [{ kind: "audioinput", deviceId: "d1", label: "Micro" }],
      },
    });
    await montrer(enregistreur("r"));
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    const select = conteneur.querySelector("select");
    const animation = conteneur.querySelector(".animation-enregistreur");
    expect(select).not.toBeNull();
    expect(animation).not.toBeNull();
    expect(select!.compareDocumentPosition(animation!) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });
});

describe("le panneau de la capture système audio", () => {
  it("A LE MÊME MAGNÉTOPHONE, qui suit la prise", async () => {
    const audio = { readyState: "live", stop() { audio.readyState = "ended"; } };
    const video = { readyState: "live", stop() { video.readyState = "ended"; } };
    vi.stubGlobal("MediaStream", class {
      private readonly pistes: unknown[];
      constructor(pistes: unknown[]) { this.pistes = pistes; }
      getTracks() { return this.pistes; }
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => ({ getTracks: () => [] }),
        enumerateDevices: async () => [],
        getDisplayMedia: async () => ({
          getVideoTracks: () => [video],
          getAudioTracks: () => [audio],
          getTracks: () => [audio, video],
        }),
      },
    });
    racine ??= createRoot(conteneur);
    await act(async () => {
      racine!.render(createElement(CaptureSystemeInspecteur, {
        noeud: { id: "s", data: { ficheId: "capture-systeme-audio", parametres: {} } },
        onEnregistrer: () => {},
        onOuvrirPrise: () => ecrivain,
      }));
    });
    const animation = () => conteneur.querySelector<HTMLElement>(".animation-enregistreur")!;
    expect(animation()).not.toBeNull();
    expect(animation().dataset.actif).toBe("non");
    await cliquer("attic-node-btn-record");
    expect(animation().dataset.actif).toBe("oui");
    expect(animation().classList.contains("actif")).toBe(true);
    await cliquer("attic-node-btn-stop");
    expect(animation().dataset.actif).toBe("non");
  });
});

describe("le panneau de la capture MIDI", () => {
  it("DÉMONTÉ PENDANT LA PRISE, IL LA RETROUVE AVEC SES NOTES, et l'arrêt la rend", async () => {
    const entree = { id: "k", name: "Clavier", onmidimessage: null as ((e: { data: Uint8Array }) => void) | null };
    const acces = { inputs: new Map([["k", entree]]), onstatechange: null };
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: async () => acces });
    const midi: string[] = [];
    const noeud = { id: "m", data: { ficheId: "capture-midi", parametres: {} } };
    const montrerMidi = async () => {
      racine ??= createRoot(conteneur);
      await act(async () => {
        racine!.render(createElement(CaptureMidiInspecteur, {
          noeud, onEnregistrerMidi: (id: string) => { midi.push(id); }, onOuvrirPrise: () => ECRIVAIN,
        }));
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    };
    await montrerMidi();
    await cliquer("attic-node-btn-record");
    entree.onmidimessage?.({ data: new Uint8Array([0x90, 60, 100]) });
    entree.onmidimessage?.({ data: new Uint8Array([0x80, 60, 0]) });
    await demonter();
    await montrerMidi();
    expect(conteneur.querySelector(".attic-node-rec-indicator")?.textContent).toContain("1");
    await cliquer("attic-node-btn-stop");
    // L'écriture du .mid charge le module audio à la demande : cela prend son temps.
    for (let i = 0; i < 100 && midi.length === 0; i++) await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(midi).toEqual(["m"]);
  });
});

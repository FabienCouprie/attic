// @vitest-environment jsdom
// vues-domaine/MelangeSoundFontVue.test.ts — Le point rouge écoute et règle les gains en direct.
//
// jsdom n'a ni AudioContext ni AudioBuffer : un contexte factice enregistre les trois sources et
// leurs gains. On éprouve le câblage de la vue et du crochet : sources lancées ensemble, poids écrits
// sur les gains pendant le glissé sans reprendre les sources, une seule écriture de Position au
// relâchement, arrêt quand les réglages changent, fermeture au démontage.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import { FournisseurDeGestes, gestesDelegues, type GestesNoeud } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { MelangeSoundFontVue } from "./MelangeSoundFontVue";
import { TEXTE_POSITION_CENTRE, poidsMelange } from "../audio/melange-soundfont";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const COTE = 220;
HTMLElement.prototype.getBoundingClientRect = function () {
  return { left: 0, top: 0, right: COTE, bottom: COTE, width: COTE, height: COTE, x: 0, y: 0, toJSON() { return {}; } } as DOMRect;
};
Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false });

interface GainFactice {
  gain: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}
interface SourceFactice {
  buffer: unknown;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended: (() => void) | null;
}

const contextes: ContexteFactice[] = [];
let gains: GainFactice[] = [];
let sources: SourceFactice[] = [];

class ContexteFactice {
  currentTime = 2;
  destination = {};
  state: AudioContextState = "running";
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());
  createGain = vi.fn((): GainFactice => {
    const noeud: GainFactice = {
      gain: { value: 1, setTargetAtTime: vi.fn() },
      connect: vi.fn((cible: unknown) => cible),
      disconnect: vi.fn(),
    };
    gains.push(noeud);
    return noeud;
  });
  createBufferSource = vi.fn((): SourceFactice => {
    const source: SourceFactice = {
      buffer: null,
      connect: vi.fn((cible: unknown) => cible),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    };
    sources.push(source);
    return source;
  });
  constructor() { contextes.push(this); }
}
vi.stubGlobal("AudioContext", ContexteFactice);

const couche = (duree = 4): AudioBuffer => ({ duration: duree } as unknown as AudioBuffer);
const designe = (signature = "sig-1", couches = [couche(), couche(), couche()]) => ({
  couches,
  signature,
  reglages: { sons: [0, 48, 73], volume: 80 },
});

let racine: Root | null = null;
let hote: HTMLElement | null = null;
afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  hote = null;
  contextes.length = 0;
  gains = [];
  sources = [];
});

function monterDonnees(parametres: Record<string, string | number> = {}, d: unknown = designe()) {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  const ecrits: unknown[][] = [];
  const gestes = gestesDelegues(() => ({
    onChangerParametre: (...a: unknown[]) => { ecrits.push(a); },
  }) as Partial<GestesNoeud>);
  racine = createRoot(hote);
  const rendre = (p: Record<string, string | number> = parametres, donnees: unknown = d) => {
    const data = {
      ficheId: "melange-soundfont",
      parametres: { Position: TEXTE_POSITION_CENTRE, ...p },
      _designe: donnees,
    } as unknown as VueProps["data"];
    act(() => {
      racine!.render(createElement(ReactFlowProvider, null,
        createElement(FournisseurDeGestes, { value: gestes }, createElement(MelangeSoundFontVue, { id: "n1", data }))));
    });
  };
  rendre();
  const zone = () => hote!.querySelector(".melange-soundfont-zone") as HTMLElement;
  const bouton = () => hote!.querySelector(".melange-soundfont-ecouter") as HTMLButtonElement;
  const pointeur = (type: string, x: number, y: number, buttons = 1) => act(() => {
    zone().dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons,
      clientX: (x / 100) * COTE, clientY: (y / 100) * COTE,
    }));
  });
  return { ecrits, rendre, zone, bouton, pointeur };
}

describe("MelangeSoundFontVue", () => {
  it("dessine trois points jaunes et le point rouge au centre, et attend le lancement", () => {
    const v = monterDonnees({}, null);
    expect(v.zone().querySelectorAll("circle.melange-soundfont-jaune").length).toBe(3);
    const rouge = v.zone().querySelector(".melange-soundfont-rouge") as HTMLElement;
    expect(rouge.style.left).toBe("50%");
    expect(rouge.style.top).toBe("50%");
    expect(v.bouton().disabled).toBe(true);
    expect(hote!.textContent).toContain("Lancer le composant pour préparer l'écoute.");
  });

  it("joue les trois sources ensemble, et règle leurs gains pendant le glissé sans les reprendre", () => {
    const v = monterDonnees();
    expect(v.bouton().disabled).toBe(false);
    act(() => v.bouton().click());
    expect(contextes).toHaveLength(1);
    expect(sources).toHaveLength(3);
    for (const s of sources) {
      expect(s.start).toHaveBeenCalledTimes(1);
      expect(s.start.mock.calls[0][0]).toBeCloseTo(2.02, 6);
    }
    // Le gain d'écoute est le premier, à NIVEAU_ECOUTE ; les trois suivants portent les poids.
    expect(gains[0].gain.value).toBe(0.3);
    expect(gains.slice(1).map((g) => g.gain.value)).toEqual([1 / 3, 1 / 3, 1 / 3]);
    expect(v.bouton().textContent).toBe("Arrêter");

    v.pointeur("pointerdown", 50, 50);
    v.pointeur("pointermove", 50, 14);
    expect(v.ecrits).toEqual([]);
    const cible = poidsMelange({ x: 50, y: 14 });
    expect(cible).toEqual([1, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const appels = gains[i + 1].gain.setTargetAtTime.mock.calls;
      expect(appels.length).toBeGreaterThan(0);
      const dernier = appels[appels.length - 1];
      expect(dernier[0]).toBeCloseTo(cible[i], 9);
      expect(dernier[2]).toBeCloseTo(0.02, 6);
    }
    for (const s of sources) expect(s.start).toHaveBeenCalledTimes(1);

    v.pointeur("pointerup", 50, 14, 0);
    expect(v.ecrits).toEqual([["n1", "Position", "50:14"]]);
  });

  it("garde l'écoute quand Position ou les couches de même signature changent", () => {
    const v = monterDonnees();
    act(() => v.bouton().click());
    const premieres = [...sources];
    // Un réglage écrit périme le résultat mais garde designe : la vue reste en lecture.
    v.rendre({ Position: "20:30" });
    expect(v.bouton().textContent).toBe("Arrêter");
    expect(sources).toEqual(premieres);
    // Un nouveau lancement remplace les tampons avec la même signature : pas de reprise.
    const neuves = [couche(), couche(), couche()];
    v.rendre({ Position: "20:30" }, designe("sig-1", neuves));
    expect(v.bouton().textContent).toBe("Arrêter");
    expect(sources).toEqual(premieres);
    for (const s of sources) expect(s.start).toHaveBeenCalledTimes(1);
  });

  it("arrête quand un son ou le volume change, et ferme le contexte au démontage", () => {
    const v = monterDonnees();
    act(() => v.bouton().click());
    expect(v.bouton().textContent).toBe("Arrêter");
    v.rendre({ "Son 1": 48 });
    expect(sources.every((s) => s.stop.mock.calls.length > 0)).toBe(true);
    expect(v.bouton().textContent).toBe("Écouter");
    expect(v.bouton().disabled).toBe(true);
    expect(hote!.textContent).toContain("Réglages modifiés : relancer le composant pour écouter.");
    const ctx = contextes[0];
    act(() => racine!.unmount());
    racine = null;
    expect(ctx.close).toHaveBeenCalled();
  });
});

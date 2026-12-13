// @vitest-environment jsdom
// ui/demo/film-sans-verrou.test.ts — Le film de l'application finit toujours, et met de côté le graphe
// qu'on écrit pendant qu'il tourne (D33-B, décision de Fabien du 2026-12-13).
//
// ═══ MESURÉ DANS ELECTRON LE 2026-12-13, AVANT LA CORRECTION ═══
//
// Échap pressé pendant que le film attendait la première image de la capture : le film ne finissait
// jamais, la fin attendant l'arrêt d'un enregistreur qui n'avait pas démarré. Le canevas restait
// réduit à sa note, le nœud du film retiré, et la sauvegarde automatique écrivait le projet ainsi.
//
// LE CROCHET EST RENDU, avec des témoins à la place de ce que jsdom n'a pas : la capture, l'enregistreur,
// la vidéo qui livre la première image et la prise de son. Le graphe est tenu hors de React, par un
// `setNodes` qui écrit tout de suite dans `noeudsRef`, ce que l'effet d'App fait quelques images plus tard.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { creerRegistre } from "../../core";
import { configurerRegistreUI } from "../registre-actif";
import { grapheMisDeCote, reprendreLeGraphe } from "../graphe-mis-de-cote";
import { EVENEMENT_FILMER, useRealisateurDemo } from "./useRealisateurDemo";

type Noeud = { id: string; type: string; position: { x: number; y: number }; hidden?: boolean; data: Record<string, unknown> };
const DEPART: Noeud[] = [
  { id: "note", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "comment", parametres: {} } },
  { id: "son", type: "atelier", position: { x: 300, y: 0 }, data: { ficheId: "fiche-du-temoin", parametres: {} } },
  { id: "film", type: "atelier", position: { x: 600, y: 0 }, data: { ficheId: "film-application", parametres: { "Durée par nœud": 1, "Titre": "" } } },
];
const VUE = { x: 7, y: 8, zoom: 1.5 };

/** Ce que font les témoins, réglé cas par cas. */
const t = {
  /** La vidéo témoin livre sa première image tout de suite, ou jamais : l'attente dure alors 3 s. */
  premiereImage: "tout-de-suite" as "tout-de-suite" | "jamais",
  pendantLAttente: null as null | (() => void),
  quandLeGrapheSeCache: null as null | (() => void),
  auDepart: null as null | (() => void),
  enregistreurRefuse: false,
  captureRefusee: false,
  deCoteALaCapture: undefined as unknown,
  captures: 0,
  pistes: [] as { stop: ReturnType<typeof vi.fn> }[],
  silences: [] as { stop: ReturnType<typeof vi.fn> }[],
  enregistreurs: [] as FauxEnregistreur[],
  deCotePendantLAttente: undefined as unknown,
};
const alertes: string[] = [];
const vu = { enCours: false, aEteEnCours: false };

class FauxEnregistreur {
  static isTypeSupported() { return true; }
  state: "inactive" | "recording" = "inactive";
  demarre = false;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    if (t.enregistreurRefuse) throw new Error("ENREGISTREUR_REFUSE");
    t.enregistreurs.push(this);
  }
  start() { this.state = "recording"; this.demarre = true; t.auDepart?.(); }
  stop() { this.state = "inactive"; setTimeout(() => this.onstop?.(), 0); }
}

const echap = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
const filmer = () => window.dispatchEvent(new CustomEvent(EVENEMENT_FILMER, { detail: { id: "film" } }));
async function attendreQue(cond: () => boolean, ms: number, quoi: string) {
  const fin = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > fin) throw new Error(`${quoi} : toujours pas au bout de ${ms} ms`);
    await new Promise((r) => setTimeout(r, 10));
  }
}
/** Le film est parti, puis a fini. */
const filmFini = () => vu.aEteEnCours && !vu.enCours;

const noeudsRef = { current: [] as Noeud[] };
const aretesRef = { current: [] as unknown[] };
const rf = { getViewport: () => VUE, fitView: vi.fn(), setViewport: vi.fn(), flowToScreenPosition: () => ({ x: 0, y: 0 }), setCenter: vi.fn() };
const setNodes = (f: (n: Noeud[]) => Noeud[]) => {
  noeudsRef.current = f(noeudsRef.current);
  if (!noeudsRef.current.some((n) => n.id === "film") && t.quandLeGrapheSeCache) {
    const quand = t.quandLeGrapheSeCache;
    t.quandLeGrapheSeCache = null;
    quand();
  }
};
const setEdges = (f: (e: unknown[]) => unknown[]) => { aretesRef.current = f(aretesRef.current); };
const ctx = {
  destination: {},
  createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [] } }),
  createConstantSource: () => {
    const s = { offset: { value: 1 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() };
    t.silences.push(s);
    return s;
  },
};

const Temoin = () => {
  const { enCours } = useRealisateurDemo({
    noeudsRef, aretesRef, setNodes: setNodes as never, setEdges, rfInstanceRef: { current: rf }, setSel: () => {},
    lancerRef: { current: null }, audioCtxRef: { current: ctx as unknown as AudioContext }, resumeAudio: async () => {},
  });
  vu.enCours = enCours;
  if (enCours) vu.aEteEnCours = true;
  return null;
};

let racine: Root | null = null;
const video = HTMLVideoElement.prototype as unknown as Record<string, unknown>;
const media = HTMLMediaElement.prototype as unknown as Record<string, unknown>;
const origine = { play: media.play, pause: media.pause };

beforeEach(async () => {
  Object.assign(t, {
    premiereImage: "tout-de-suite", pendantLAttente: null, quandLeGrapheSeCache: null, auDepart: null,
    enregistreurRefuse: false, captureRefusee: false, deCoteALaCapture: undefined,
    captures: 0, pistes: [], silences: [], enregistreurs: [], deCotePendantLAttente: undefined,
  });
  alertes.length = 0;
  Object.assign(vu, { enCours: false, aEteEnCours: false });
  noeudsRef.current = DEPART.map((n) => ({ ...n }));
  aretesRef.current = [];
  rf.setViewport.mockClear();
  reprendreLeGraphe();
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", (m: unknown) => { alertes.push(String(m)); });
  vi.stubGlobal("api", { captureMaFenetre: async () => "fenetre:1" });
  vi.stubGlobal("MediaRecorder", FauxEnregistreur);
  vi.stubGlobal("MediaStream", class { pistes: unknown[]; constructor(pistes: unknown[]) { this.pistes = pistes; } });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => {
        t.deCoteALaCapture = grapheMisDeCote();
        if (t.captureRefusee) throw new Error("CAPTURE_REFUSEE");
        t.captures += 1;
        const piste = { stop: vi.fn(), addEventListener: vi.fn() };
        t.pistes.push(piste);
        return { getVideoTracks: () => [piste], getTracks: () => [piste] };
      },
    },
  });
  media.play = () => Promise.resolve();
  media.pause = () => {};
  video.requestVideoFrameCallback = function (cb: () => void) {
    t.deCotePendantLAttente = grapheMisDeCote();
    t.pendantLAttente?.();
    if (t.premiereImage === "tout-de-suite") setTimeout(cb, 0);
    return 1;
  };
  // LE FILM N'ÉCOUTE QU'UNE FOIS SON EFFET PASSÉ, et un premier montage à froid y met plus de 20 ms :
  // le premier cas demandait alors un film que personne n'entendait. On attend que l'écoute soit posée.
  const ecoute = vi.spyOn(window, "addEventListener");
  racine = createRoot(document.createElement("div"));
  racine.render(createElement(Temoin));
  await attendreQue(() => ecoute.mock.calls.some(([type]) => type === EVENEMENT_FILMER), 5000, "l'écoute du film");
});

afterEach(async () => {
  racine?.unmount();
  racine = null;
  media.play = origine.play;
  media.pause = origine.pause;
  delete video.requestVideoFrameCallback;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  reprendreLeGraphe();
});

/** Le graphe rendu tel qu'au départ : les mêmes nœuds, aucun caché, la vue reposée. */
function leGrapheEstRendu() {
  expect(noeudsRef.current.map((n) => n.id)).toEqual(["note", "son", "film"]);
  expect(noeudsRef.current.some((n) => n.hidden)).toBe(false);
  expect(rf.setViewport).toHaveBeenLastCalledWith(VUE);
  expect(grapheMisDeCote()).toBeNull();
}

describe("le film de l'application finit toujours (D33-B)", () => {
  it("TÉMOIN : Échap après le départ de l'enregistreur, le film finit, rend le graphe et referme la capture", async () => {
    t.auDepart = () => { setTimeout(echap, 20); };
    filmer();
    await attendreQue(filmFini, 3000, "le film");
    expect(t.enregistreurs[0].demarre).toBe(true);
    expect(t.enregistreurs[0].state).toBe("inactive");
    expect(t.pistes[0].stop).toHaveBeenCalled();
    leGrapheEstRendu();
  });

  it("ÉCHAP PENDANT L'ATTENTE DE LA PREMIÈRE IMAGE : le film finit, rend le graphe, et un second film part", async () => {
    t.premiereImage = "jamais";
    t.pendantLAttente = () => { setTimeout(echap, 0); };
    filmer();
    // Avant la correction, le film ne finissait jamais : la fin attendait un enregistreur jamais démarré.
    await attendreQue(filmFini, 2000, "le film interrompu pendant l'attente de la première image");
    expect(t.enregistreurs[0].demarre).toBe(false);
    expect(t.pistes[0].stop).toHaveBeenCalled();
    expect(t.silences[0].stop).toHaveBeenCalled();
    leGrapheEstRendu();

    Object.assign(vu, { aEteEnCours: false });
    Object.assign(t, { premiereImage: "tout-de-suite", pendantLAttente: null, auDepart: () => { setTimeout(echap, 20); } });
    filmer();
    await attendreQue(filmFini, 3000, "le second film");
    expect(t.captures).toBe(2);
  });

  it("UN ÉCHAP DÉJÀ PRESSÉ avant l'attente de la première image n'est pas filmé : l'enregistreur ne démarre pas", async () => {
    t.quandLeGrapheSeCache = echap;
    filmer();
    await attendreQue(filmFini, 3000, "le film interrompu avant l'attente");
    // Avant la correction, l'enregistreur démarrait pour un film de 400 ms.
    expect(t.enregistreurs[0].demarre).toBe(false);
    leGrapheEstRendu();
  });

  it("UNE PRÉPARATION QUI ÉCHOUE referme la capture et le silence, le dit, ne touche pas au graphe, et un autre film part", async () => {
    const erreurs = vi.spyOn(console, "error").mockImplementation(() => {});
    t.enregistreurRefuse = true;
    filmer();
    // Le film est marqué en cours puis libéré sans rendu entre les deux : on attend l'alerte.
    await attendreQue(() => alertes.length > 0, 3000, "l'alerte du film dont l'enregistreur est refusé");
    await attendreQue(() => !vu.enCours, 1000, "le film libéré");
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain("ENREGISTREUR_REFUSE");
    expect(erreurs).toHaveBeenCalled();
    expect(t.pistes[0].stop).toHaveBeenCalled();
    expect(t.silences[0].stop).toHaveBeenCalled();
    expect(noeudsRef.current.map((n) => n.id)).toEqual(["note", "son", "film"]);
    expect(grapheMisDeCote()).toBeNull();

    Object.assign(vu, { aEteEnCours: false });
    Object.assign(t, { enregistreurRefuse: false, auDepart: () => { setTimeout(echap, 20); } });
    filmer();
    await attendreQue(filmFini, 3000, "le film suivant");
    expect(t.captures).toBe(2);
  });

  it("PENDANT LE FILM, LE GRAPHE MIS DE CÔTÉ EST CELUI DU DÉPART, nœud du film et vue compris, et non le décor", async () => {
    t.premiereImage = "jamais";
    t.pendantLAttente = () => { setTimeout(echap, 0); };
    filmer();
    await attendreQue(filmFini, 2000, "le film");
    const deCote = t.deCotePendantLAttente as { nodes: Noeud[]; vue: unknown } | null;
    expect(deCote?.nodes.map((n) => n.id)).toEqual(["note", "son", "film"]);
    expect(deCote?.nodes.some((n) => n.hidden)).toBe(false);
    expect(deCote?.vue).toEqual(VUE);
  });
});

// AUCUN PROJET NE S'OUVRE TANT QU'UN GRAPHE EST MIS DE CÔTÉ (D37-A) : la place doit donc être tenue dès
// la copie du graphe, et rendue par toute sortie. Voir `ui/hooks/ouvrir-pendant-un-film.test.ts`.
describe("le film tient sa place dès qu'il copie le graphe (D37-A)", () => {
  it("LE GRAPHE EST MIS DE CÔTÉ AVANT QUE LA CAPTURE S'OUVRE, et une capture refusée le rend", async () => {
    t.captureRefusee = true;
    filmer();
    await attendreQue(() => alertes.length > 0, 3000, "l'alerte de la capture refusée");
    const deCote = t.deCoteALaCapture as { nodes: Noeud[] } | null;
    expect(deCote?.nodes.map((n) => n.id), "un projet ouvert pendant que la capture s'ouvre serait remplacé par la copie")
      .toEqual(["note", "son", "film"]);
    expect(alertes[0]).toContain("CAPTURE_REFUSEE");
    expect(grapheMisDeCote(), "une capture refusée laissait la place prise : plus aucun projet ne s'ouvrait").toBeNull();
    expect(noeudsRef.current.map((n) => n.id)).toEqual(["note", "son", "film"]);

    t.captureRefusee = false;
    t.auDepart = () => { setTimeout(echap, 20); };
    filmer();
    await attendreQue(filmFini, 3000, "le film suivant");
    leGrapheEstRendu();
  });
});

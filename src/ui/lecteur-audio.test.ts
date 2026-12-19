// @vitest-environment jsdom
// ui/lecteur-audio.test.ts — Un lecteur dont le RENDU tombe se recharge sur place (D14).
//
// CE QUE CE FICHIER TIENT. Mesuré le 2026-12-12 dans Electron : le service audio de Chromium tué
// pendant une écoute, le lecteur lève `MediaError` code 3, « AUDIO_RENDERER_ERROR », et Attic le
// prenait pour une source perdue : l'aperçu entier était réécrit et la lecture reprenait du début.
// D14-A : le même élément se recharge, revient à sa position et à son volume, et reprend s'il jouait,
// une fois par chute. D14-B : le code et le message s'écrivent en texte. La vraie perte de source
// garde son chemin. Que le rechargement fasse vraiment rejouer ne se voit que dans l'application.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { APERCU_AUDIO } from "../plugins/apercu-domaine";
import { LecteurAudio, erreurDeRendu } from "./lecteur-audio";
import { NIVEAU_ECOUTE } from "./niveau-ecoute";
import { configurerServicesApercu, oublierServicesApercu } from "./services-apercu";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const RENDU = { code: 3, message: "PipelineStatus::AUDIO_RENDERER_ERROR: audio render error" };
const LECTURE = { code: 2, message: "PIPELINE_ERROR_READ: FFmpegDemuxer: data source error" };

let racine: Root | null = null;
let hote: HTMLElement;
const erreurs: unknown[][] = [];
vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { erreurs.push(a); });
vi.spyOn(console, "warn").mockImplementation(() => {});

/** Un élément audio de jsdom, rendu pilotable : jsdom n'implémente ni `load`, ni `play`, ni l'erreur. */
function piloter(el: HTMLAudioElement) {
  const etat = { erreur: null as typeof RENDU | null, temps: 0 };
  Object.defineProperty(el, "error", { configurable: true, get: () => etat.erreur });
  Object.defineProperty(el, "currentTime", { configurable: true, get: () => etat.temps, set: (v: number) => { etat.temps = v; } });
  // `load()` efface l'erreur et remet le temps à zéro, comme celui du navigateur.
  const load = vi.fn(() => { etat.erreur = null; etat.temps = 0; });
  const play = vi.fn(() => Promise.resolve());
  Object.assign(el, { load, play, pause: vi.fn() });
  const lever = (nom: string) => act(() => { el.dispatchEvent(new Event(nom)); });
  return {
    load, play, lever,
    tomber(erreur: typeof RENDU) { etat.erreur = erreur; lever("error"); },
    poser(temps: number, volume: number) { etat.temps = temps; el.volume = volume; },
    temps: () => etat.temps,
  };
}

function monter(onSourcePerdue = vi.fn()) {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  act(() => racine!.render(createElement(LecteurAudio, { src: "blob:file:///apercu", onSourcePerdue })));
  const el = hote.querySelector("audio")!;
  return { el, onSourcePerdue, ...piloter(el) };
}

afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  erreurs.length = 0;
  vi.unstubAllGlobals();
  oublierServicesApercu();
});

describe("erreurDeRendu", () => {
  it("reconnaît la chute du rendu, et rien d'autre", () => {
    expect(erreurDeRendu(RENDU)).toBe(true);
    expect(erreurDeRendu({ code: 3, message: "DEMUXER_ERROR_COULD_NOT_PARSE" })).toBe(false);
    expect(erreurDeRendu(LECTURE)).toBe(false);
    expect(erreurDeRendu({ code: 4, message: "MEDIA_ELEMENT_ERROR: Format error" })).toBe(false);
    expect(erreurDeRendu(null)).toBe(false);
  });
});

describe("LecteurAudio quand le rendu tombe", () => {
  it("se recharge sur place, à sa position et à son volume, reprend, et ne déclare pas la source perdue", () => {
    const l = monter();
    l.lever("play");
    l.poser(0.42, 0.7);
    l.tomber(RENDU);
    expect(l.load).toHaveBeenCalledTimes(1);
    expect(l.onSourcePerdue).not.toHaveBeenCalled();
    l.lever("loadedmetadata");
    expect(l.temps()).toBe(0.42);
    expect(l.el.volume).toBe(0.7);
    expect(l.el.volume).not.toBe(NIVEAU_ECOUTE);
    expect(l.play).toHaveBeenCalledTimes(1);
  });

  it("ne reprend pas un lecteur qui était à l'arrêt", () => {
    const l = monter();
    l.poser(1.5, 0.5);
    l.tomber(RENDU);
    l.lever("loadedmetadata");
    expect(l.load).toHaveBeenCalledTimes(1);
    expect(l.temps()).toBe(1.5);
    expect(l.play).not.toHaveBeenCalled();
  });

  it("une reprise par chute : retombé avant d'avoir rejoué, il se recharge à l'arrêt ; rejoué, il est réarmé", () => {
    const l = monter();
    l.lever("play");
    l.tomber(RENDU);
    l.lever("loadedmetadata");
    expect(l.play).toHaveBeenCalledTimes(1);
    l.tomber(RENDU);
    l.lever("loadedmetadata");
    expect(l.load).toHaveBeenCalledTimes(2);
    expect(l.play).toHaveBeenCalledTimes(1);
    l.lever("play");
    l.lever("playing");
    l.tomber(RENDU);
    l.lever("loadedmetadata");
    expect(l.play).toHaveBeenCalledTimes(2);
    expect(l.onSourcePerdue).not.toHaveBeenCalled();
  });

  it("écrit le code et le message de l'erreur en texte", () => {
    const l = monter();
    l.tomber(RENDU);
    expect(erreurs).toContainEqual(["[audio player] error", "3 PipelineStatus::AUDIO_RENDERER_ERROR: audio render error", "blob:file:///apercu"]);
  });
});

describe("LecteurAudio devant un AIFF, que le navigateur refuse", () => {
  // Le refus mesuré le 2026-12-19 dans Electron 43.9.2, sur de vrais AIFF.
  const REFUS = { code: 4, message: "PipelineStatus::DEMUXER_ERROR_COULD_NOT_OPEN: FFmpegDemuxer: open context failed" };
  // Huit trames stéréo écrites par libsndfile : voir `audio/aiff.test.ts`.
  const AIFF = Buffer.from("Rk9STQAAAE5BSUZGQ09NTQAAABIAAgAAAAgAEEAOrEQAAAAAAABTU05EAAAAKAAAAAAAAAAAAAAAZAAB/zj//wEsQAD+cMAAAfR///2ogAACvDA5/OA=", "base64");

  function surUneSource(octets: Uint8Array) {
    configurerServicesApercu(APERCU_AUDIO);
    const wavs: Blob[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => ({ arrayBuffer: async () => new Uint8Array(octets).buffer })));
    vi.stubGlobal("OfflineAudioContext", class { sampleRate = 44100; });
    const creer = vi.spyOn(URL, "createObjectURL").mockClear().mockImplementation((b) => { wavs.push(b as Blob); return "blob:file:///wav"; });
    const revoquer = vi.spyOn(URL, "revokeObjectURL").mockClear().mockImplementation(() => {});
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
    act(() => racine!.render(createElement(LecteurAudio, { src: "blob:file:///prise.aif" })));
    const l = piloter(hote.querySelector("audio")!);
    return { ...l, wavs, creer, revoquer, adresse: () => hote.querySelector("audio")!.getAttribute("src") };
  }
  const laisserConvertir = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

  it("LE MÊME SON LUI EST DONNÉ EN WAV, sans erreur au journal, et l'adresse est rendue à la fin", async () => {
    const l = surUneSource(AIFF);
    l.tomber(REFUS);
    await laisserConvertir();
    expect(l.adresse()).toBe("blob:file:///wav");
    const wav = new Uint8Array(await l.wavs[0].arrayBuffer());
    expect([String.fromCharCode(...wav.slice(0, 4)), wav.length]).toEqual(["RIFF", 44 + 8 * 4]);
    expect(erreurs).toEqual([]);
    act(() => racine!.unmount());
    racine = null;
    expect(l.revoquer).toHaveBeenCalledWith("blob:file:///wav");
  });

  it("UNE AUTRE SOURCE REFUSÉE garde son erreur, dite une fois, et n'est tentée qu'une fois", async () => {
    const l = surUneSource(new Uint8Array(64));
    l.tomber(REFUS);
    await laisserConvertir();
    expect(l.adresse()).toBe("blob:file:///prise.aif");
    expect(erreurs).toEqual([["[audio player] error", `4 ${REFUS.message}`, "blob:file:///prise.aif"]]);
    expect(l.creer).not.toHaveBeenCalled();
    l.tomber(REFUS);
    await laisserConvertir();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("LecteurAudio quand la source est perdue", () => {
  it("garde son chemin : la source est déclarée perdue, et l'élément n'est pas rechargé", () => {
    const l = monter();
    l.lever("play");
    l.tomber(LECTURE);
    expect(l.onSourcePerdue).toHaveBeenCalledWith("blob:file:///apercu");
    expect(l.load).not.toHaveBeenCalled();
  });
});

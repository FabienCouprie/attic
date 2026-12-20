// audio/echecs-lisibles.test.ts — Les deux refus de Web Audio vus le 2026-12-13, dits par leur cause.
import { afterEach, describe, expect, it, vi } from "vitest";

import { ECHANTILLONS_REFUSES, messageLisibleDeLAudio, refuserTropLong } from "./echecs-lisibles";

/** Le message que Chromium a levé, mot pour mot, sur un écho ping-pong page pleine. */
const TAMPON_REFUSE = "Failed to execute 'startRendering' on 'OfflineAudioContext': startRendering failed to create AudioBuffer(2, 286650, 44100)";

afterEach(() => { vi.unstubAllGlobals(); });

describe("les échecs de Web Audio", () => {
  it("UN REFUS DU DÉCODEUR se reconnaît à son nom, et dit ses trois causes avec la borne", () => {
    const m = messageLisibleDeLAudio(new DOMException("Unable to decode audio data", "EncodingError"));
    expect(m).toBe("Le décodeur n'a pas pu lire ce fichier. Il est peut-être abîmé, dans un format qu'il ne connaît pas, "
      + "ou trop long : il refuse tout son de plus de 1 h 41 min à 44,1 kHz, ou de 1 h 33 min à 48 kHz.");
  });

  it("UN TAMPON REFUSÉ dit la mémoire, la durée, les canaux et le remède", () => {
    expect(messageLisibleDeLAudio(new DOMException(TAMPON_REFUSE, "NotSupportedError"))).toBe(
      "Attic n'a pas pu réserver la mémoire d'un son de 6,5 s (stéréo à 44,1 kHz) : la mémoire de la page est sans doute "
      + "pleine. Rechargez la fenêtre par son bouton de la barre (le graphe est gardé, la mémoire libérée), puis relancez.");
    expect(messageLisibleDeLAudio(new Error("startRendering failed to create AudioBuffer(1, 48000, 48000)"))).toContain("1 s (mono à 48 kHz)");
    expect(messageLisibleDeLAudio(new Error("startRendering failed to create AudioBuffer(6, 2880000, 48000)"))).toContain("1 min (6 canaux à 48 kHz)");
  });

  it("UN TABLEAU REFUSÉ PAR JAVASCRIPT dit la même cause, sans durée qu'il ne connaît pas", () => {
    // Le message de V8, vu sur un oscillateur analogique page pleine (épreuve de D22-A).
    expect(messageLisibleDeLAudio(new RangeError("Array buffer allocation failed"))).toBe(
      "Attic n'a pas pu réserver de mémoire : la mémoire de la page est sans doute pleine. "
      + "Rechargez la fenêtre par son bouton de la barre (le graphe est gardé, la mémoire libérée), puis relancez.");
    // Une longueur invalide n'est pas un manque de mémoire, et une autre erreur du même texte non plus.
    expect(messageLisibleDeLAudio(new RangeError("Invalid array buffer length"))).toBeNull();
    expect(messageLisibleDeLAudio(new Error("Array buffer allocation failed"))).toBeNull();
  });

  it("UN TAMPON REFUSÉ PAR SON CONSTRUCTEUR dit trop long, ou la mémoire, et jamais une durée tirée de son compte", () => {
    const refuse = (n: number) => messageLisibleDeLAudio(
      new DOMException(`Failed to construct 'AudioBuffer': createBuffer(2, ${n}, 44100) failed.`, "NotSupportedError"));
    // Douze heures, le message vu dans Electron sur un fichier MIDI abîmé.
    expect(refuse(1905120000)).toContain("plus long que ce qu'un tampon audio peut tenir, 6 h 45 min au plus à 44,1 kHz");
    expect(refuse(ECHANTILLONS_REFUSES)).toContain("plus long");
    expect(refuse(ECHANTILLONS_REFUSES - 1)).toContain("la mémoire de la page est sans doute pleine");
    expect(refuse(ECHANTILLONS_REFUSES - 1)).not.toContain("44,1 kHz");
  });

  it("UNE LONGUEUR QU'AUCUN TAMPON NE TIENT SE REFUSE D'AVANCE, où Chromium la ramène sur 32 bits sans un mot", () => {
    expect(() => refuserTropLong(2 ** 32 + 44100, 44100)).toThrow("6 h 45 min au plus à 44,1 kHz");
    expect(() => refuserTropLong(ECHANTILLONS_REFUSES - 1, 44100)).not.toThrow();
  });

  it("EN ANGLAIS aussi", () => {
    vi.stubGlobal("localStorage", { getItem: () => "en" });
    expect(messageLisibleDeLAudio(new Error(TAMPON_REFUSE))).toContain("a sound of 6.5 s (stereo at 44.1 kHz): the page's memory is probably full");
    expect(messageLisibleDeLAudio(new DOMException("x", "EncodingError"))).toContain("longer than 1 h 41 min at 44.1 kHz");
  });

  it("L'ADAPTATEUR AUDIO EN FAIT SA RÉPONSE AU MOTEUR : c'est elle que lit `enregistrerLEchec`", async () => {
    await import("./adaptateur");
    const { servicesDomaine } = await import("../core/services-domaine");
    expect(servicesDomaine().messageDEchec(new Error(TAMPON_REFUSE))).toContain("6,5 s (stéréo à 44,1 kHz)");
    expect(servicesDomaine().messageDEchec(new Error("boum"))).toBeNull();
  });

  it("CE QU'ON NE RECONNAÎT PAS garde son message : rien n'est rendu", () => {
    for (const e of [new Error("boum"), new DOMException("x", "NotSupportedError"), "texte", null, undefined, 42]) {
      expect(messageLisibleDeLAudio(e)).toBeNull();
    }
  });
});

// plugins/modulation-temps-hauteur-vitesse.test.ts — Les courbes sur tempo, hauteur et vitesse.
//
// LE CAS QUI TRANCHE. Une courbe plate doit rendre, échantillon pour échantillon, ce que rend le
// réglage fixe qu'elle imite ; une courbe qui monte doit différer de celle qui reste à son premier
// point. Ces deux mesures tiennent le câblage, la mise en forme et le cœur de calcul ensemble.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { constante, type Courbe } from "../audio/courbe";
import { ctxDEssai } from "../core/contexte-essai";
import { fiches as effets } from "./effets";
import { fiches as effetsModulation } from "./effets-modulation";
import { fiches as phaseVocoder } from "./phase-vocoder";
import { fiches as soundtouch } from "./soundtouch";
import type { FicheAudio } from "../audio/types-domaine";

const SR = 44100;
const TOUTES = [...effets, ...effetsModulation, ...phaseVocoder, ...soundtouch];

const fiche = (id: string): FicheAudio => {
  const f = TOUTES.find((x) => x.id === id);
  if (!f) throw new Error(`fiche introuvable : ${id}`);
  return f;
};

function son(secondes = 0.25, canaux = 1): AudioBuffer {
  const n = Math.round(secondes * SR);
  const b = new AudioBuffer({ numberOfChannels: canaux, length: n, sampleRate: SR });
  for (let c = 0; c < canaux; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) {
      d[i] = 0.35 * Math.sin((2 * Math.PI * (440 + 60 * c) * i) / SR)
        + 0.15 * Math.sin((2 * Math.PI * 1000 * i) / SR);
    }
  }
  return b;
}

function rampe(duree = 1): Courbe {
  const n = Math.max(2, Math.round(duree * 200));
  return { valeurs: Float32Array.from({ length: n }, (_, i) => i / (n - 1)), cadence: 200 };
}

const lancer = (id: string, entrees: unknown[], reglages: Record<string, number | string> = {}) =>
  fiche(id).executer(ctxDEssai(entrees, reglages) as never);

const audio = (r: { valeurs: unknown[] }) => r.valeurs[0] as AudioBuffer;

function memes(a: AudioBuffer, b: AudioBuffer): boolean {
  if (a.length !== b.length || a.numberOfChannels !== b.numberOfChannels) return false;
  for (let c = 0; c < a.numberOfChannels; c++) {
    const x = a.getChannelData(c), y = b.getChannelData(c);
    for (let i = 0; i < a.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
}

function rms(b: AudioBuffer): number {
  const d = b.getChannelData(0);
  let s = 0;
  for (let i = 0; i < d.length; i++) s += d[i] * d[i];
  return Math.sqrt(s / Math.max(1, d.length));
}

/** Un son continu ne doit présenter aucune fenêtre muette : un segment perdu y laissait un trou. */
function sansTrous(b: AudioBuffer, seuil = 0.02): boolean {
  const d = b.getChannelData(0);
  const pas = Math.max(1, Math.round(0.02 * b.sampleRate));
  const nb = Math.floor(d.length / pas);
  // Les deux fenêtres des bords sont écartées : les recouvrements de Hann y commencent et finissent à zéro.
  for (let k = 1; k < nb - 1; k++) {
    let s = 0;
    const a = k * pas;
    for (let i = a; i < a + pas; i++) s += d[i] * d[i];
    if (Math.sqrt(s / pas) < seuil) return false;
  }
  return true;
}

describe("changement de tempo : Tempo (%) suit la courbe", () => {
  it("une courbe plate au maximum rend le réglage fixe au bit près", async () => {
    const src = son(0.3);
    const fixe = audio(await lancer("changement-tempo", [src, null], { "Tempo (%)": 50 }));
    const plate = audio(await lancer("changement-tempo", [src, constante(1, 0.3)], {
      "Tempo (%)": 200, "Modulation min": 25, "Modulation max": 50,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("une rampe donne une durée entre celles de ses deux bouts et diffère du premier point", async () => {
    const src = son(0.3);
    const lent = audio(await lancer("changement-tempo", [src, null], { "Tempo (%)": 50 }));
    const rapide = audio(await lancer("changement-tempo", [src, null], { "Tempo (%)": 200 }));
    const rampeRendue = audio(await lancer("changement-tempo", [src, rampe(0.3)], {
      "Modulation min": 50, "Modulation max": 200,
    }));
    expect(rampeRendue.length).toBeGreaterThan(rapide.length);
    expect(rampeRendue.length).toBeLessThan(lent.length);
    expect(rms(rampeRendue)).toBeGreaterThan(0.01);
    const premier = audio(await lancer("changement-tempo", [src, constante(0, 0.3)], {
      "Modulation min": 50, "Modulation max": 200,
    }));
    expect(memes(rampeRendue, premier)).toBe(false);
    expect(sansTrous(rampeRendue)).toBe(true);
  });
});

describe("les facteurs de vitesse se parcourent en multipliant", () => {
  it("changement-tempo : le milieu entre 50 et 200 pour cent vaut 100 pour cent", async () => {
    const src = son(0.3);
    const fixe = audio(await lancer("changement-tempo", [src, null], { "Tempo (%)": 100 }));
    const milieu = audio(await lancer("changement-tempo", [src, constante(0.5, 0.3)], {
      "Tempo (%)": 200, "Modulation min": 50, "Modulation max": 200,
    }));
    expect(memes(milieu, fixe)).toBe(true);
  });

  it("soundtouch-tempo : le milieu entre 0,5 et 2 vaut 1", async () => {
    const src = son(0.6);
    const fixe = audio(await lancer("soundtouch-tempo", [src, null], { "Tempo": 1 }));
    const milieu = audio(await lancer("soundtouch-tempo", [src, constante(0.5, 0.6)], {
      "Tempo": 2, "Modulation min": 0.5, "Modulation max": 2,
    }));
    expect(memes(milieu, fixe)).toBe(true);
  });
});

describe("changement de tonalité : Demi-tons suit la courbe", () => {
  const src = son(0.3);
  it("une courbe plate au maximum rend le réglage fixe au bit près", async () => {
    const fixe = audio(await lancer("changement-tonalite", [src, null], { "Demi-tons": -5 }));
    const plate = audio(await lancer("changement-tonalite", [src, constante(1, 0.3)], {
      "Demi-tons": 12, "Modulation min": -12, "Modulation max": -5,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("une rampe diffère du premier point", async () => {
    const tenu = audio(await lancer("changement-tonalite", [src, constante(0, 0.3)], {
      "Modulation min": -12, "Modulation max": 12,
    }));
    const montant = audio(await lancer("changement-tonalite", [src, rampe(0.3)], {
      "Modulation min": -12, "Modulation max": 12,
    }));
    expect(memes(tenu, montant)).toBe(false);
    expect(montant.length).toBe(src.length);
    expect(rms(montant)).toBeGreaterThan(0.01);
    expect(sansTrous(montant)).toBe(true);
  });
});

describe("glissando de tonalité : Début et Fin suivent leurs courbes", () => {
  const src = son(0.3);
  it("deux courbes plates rendent les réglages fixes au bit près", async () => {
    const fixe = audio(await lancer("glissando-tonalite", [src, null, null], { "Début": -3, "Fin": 9 }));
    const plate = audio(await lancer("glissando-tonalite", [src, constante(1, 0.3), constante(1, 0.3)], {
      "Début": 24, "Fin": -24,
      "Début min": -24, "Début max": -3, "Fin min": 0, "Fin max": 9,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("une courbe sur Fin fait varier le glissando", async () => {
    const fixe = audio(await lancer("glissando-tonalite", [src, null, null], { "Début": 0, "Fin": 0 }));
    const module = audio(await lancer("glissando-tonalite", [src, null, rampe(0.3)], {
      "Début": 0, "Fin": 24, "Fin min": 0, "Fin max": 12,
    }));
    expect(memes(module, fixe)).toBe(false);
    expect(module.length).toBe(src.length);
    expect(rms(module)).toBeGreaterThan(0.01);
    expect(sansTrous(module)).toBe(true);
  });
});

describe("étirement glissant : Début et Fin suivent leurs courbes", () => {
  const src = son(0.3);
  it("deux courbes plates rendent les réglages fixes au bit près", async () => {
    const fixe = audio(await lancer("etirement-glissant", [src, null, null], { "Début": 1, "Fin": 2 }));
    const plate = audio(await lancer("etirement-glissant", [src, constante(1, 0.3), constante(1, 0.3)], {
      "Début": 4, "Fin": 4,
      "Début min": 0.25, "Début max": 1, "Fin min": 0.25, "Fin max": 2,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("une courbe sur Début fait varier l'étirement", async () => {
    const tenu = audio(await lancer("etirement-glissant", [src, constante(0, 0.3), null], {
      "Début": 4, "Fin": 2, "Début min": 0.5, "Début max": 1.5,
    }));
    const montant = audio(await lancer("etirement-glissant", [src, rampe(0.3), null], {
      "Début": 4, "Fin": 2, "Début min": 0.5, "Début max": 1.5,
    }));
    expect(memes(tenu, montant)).toBe(false);
    expect(rms(montant)).toBeGreaterThan(0.01);
    expect(sansTrous(montant)).toBe(true);
  });
});

describe("phase vocoder : Tempo et Tonalité suivent la courbe", () => {
  it("tempo : une courbe plate rend le réglage fixe au bit près", async () => {
    const src = son(0.5);
    const fixe = audio(await lancer("phase-vocoder-tempo", [src, null], { "Tempo": 2 }));
    const plate = audio(await lancer("phase-vocoder-tempo", [src, constante(1, 0.5)], {
      "Tempo": 0.5, "Modulation min": 0.5, "Modulation max": 2,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("tempo : une rampe diffère du premier point", async () => {
    const src = son(0.5);
    const tenue = audio(await lancer("phase-vocoder-tempo", [src, constante(0, 0.5)], {
      "Modulation min": 1, "Modulation max": 2,
    }));
    const montante = audio(await lancer("phase-vocoder-tempo", [src, rampe(0.5)], {
      "Modulation min": 1, "Modulation max": 2,
    }));
    expect(memes(tenue, montante)).toBe(false);
    expect(montante.length).toBeLessThan(tenue.length);
    expect(rms(montante)).toBeGreaterThan(0.01);
    expect(sansTrous(montante)).toBe(true);
  });

  it("tonalité : une courbe plate rend le réglage fixe au bit près", async () => {
    const src = son(0.3);
    const fixe = audio(await lancer("phase-vocoder-tonalite", [src, null], { "Tonalité": 7 }));
    const plate = audio(await lancer("phase-vocoder-tonalite", [src, constante(1, 0.3)], {
      "Tonalité": -12, "Modulation min": -12, "Modulation max": 7,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("tonalité : une rampe diffère du premier point", async () => {
    const src = son(0.3);
    const tenue = audio(await lancer("phase-vocoder-tonalite", [src, constante(0, 0.3)], {
      "Modulation min": -12, "Modulation max": 12,
    }));
    const montante = audio(await lancer("phase-vocoder-tonalite", [src, rampe(0.3)], {
      "Modulation min": -12, "Modulation max": 12,
    }));
    expect(memes(tenue, montante)).toBe(false);
    expect(montante.length).toBe(src.length);
    expect(rms(montante)).toBeGreaterThan(0.01);
    expect(sansTrous(montante)).toBe(true);
  });
});

describe("SoundTouch : Tempo, Tonalité et Vitesse suivent la courbe", () => {
  const src = son(0.6);
  it("tempo : une courbe plate rend le réglage fixe au bit près", async () => {
    const fixe = audio(await lancer("soundtouch-tempo", [src, null], { "Tempo": 2 }));
    const plate = audio(await lancer("soundtouch-tempo", [src, constante(1, 0.6)], {
      "Tempo": 0.5, "Modulation min": 0.5, "Modulation max": 2,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("tempo : une rampe diffère du premier point", async () => {
    const tenue = audio(await lancer("soundtouch-tempo", [src, constante(0, 0.6)], {
      "Modulation min": 1, "Modulation max": 2,
    }));
    const montante = audio(await lancer("soundtouch-tempo", [src, rampe(0.6)], {
      "Modulation min": 1, "Modulation max": 2,
    }));
    expect(memes(tenue, montante)).toBe(false);
    expect(montante.length).toBeLessThan(tenue.length);
    expect(rms(montante)).toBeGreaterThan(0.01);
    expect(sansTrous(montante)).toBe(true);
  });

  it("tonalité : une courbe plate rend le réglage fixe au bit près", async () => {
    const fixe = audio(await lancer("soundtouch-tonalite", [src, null], { "Tonalité": 7 }));
    const plate = audio(await lancer("soundtouch-tonalite", [src, constante(1, 0.6)], {
      "Tonalité": -12, "Modulation min": -12, "Modulation max": 7,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("tonalité : une rampe diffère du premier point", async () => {
    const tenue = audio(await lancer("soundtouch-tonalite", [src, constante(0, 0.6)], {
      "Modulation min": -12, "Modulation max": 12,
    }));
    const montante = audio(await lancer("soundtouch-tonalite", [src, rampe(0.6)], {
      "Modulation min": -12, "Modulation max": 12,
    }));
    expect(memes(tenue, montante)).toBe(false);
    expect(montante.length).toBe(src.length);
    expect(rms(montante)).toBeGreaterThan(0.01);
    expect(sansTrous(montante)).toBe(true);
  });

  it("vitesse : une courbe plate rend le réglage fixe au bit près", async () => {
    const fixe = audio(await lancer("soundtouch-rate", [src, null], { "Vitesse": 2 }));
    const plate = audio(await lancer("soundtouch-rate", [src, constante(1, 0.6)], {
      "Vitesse": 0.5, "Modulation min": 0.5, "Modulation max": 2,
    }));
    expect(memes(plate, fixe)).toBe(true);
  });

  it("vitesse : une rampe diffère du premier point", async () => {
    const tenue = audio(await lancer("soundtouch-rate", [src, constante(0, 0.6)], {
      "Modulation min": 1, "Modulation max": 2,
    }));
    const montante = audio(await lancer("soundtouch-rate", [src, rampe(0.6)], {
      "Modulation min": 1, "Modulation max": 2,
    }));
    expect(memes(tenue, montante)).toBe(false);
    expect(montante.length).toBeLessThan(tenue.length);
    expect(rms(montante)).toBeGreaterThan(0.01);
    expect(sansTrous(montante)).toBe(true);
  });
});

// audio/delay-boucle.test.ts — La boucle du « Delay stéréo » s'éteint, sur toute la course de sa réinjection.
//
// LE FILTRE DE LA BOUCLE AMPLIFIAIT CE QU'IL DEVAIT ASSOMBRIR (revue du 2026-12-24). Un passe-bas Web Audio a un Q de
// 1 dB s'il n'est pas réglé, et sa bosse, 1,96 dB vers 6,2 kHz, repassait à chaque tour : la boucle gagnait dès 80 % de
// réinjection, sur une course qui va jusqu'à 95. Mesuré ici sur une seconde de bruit : à 95 %, la crête montait de 0,6 à
// 7 498 en seize secondes, au lieu de s'éteindre.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { appliquerDelay } from "./effets-temporel";

const SR = 44100;

/** Une seconde de bruit stéréo, à 0,2. */
function bruit(): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 2, length: SR, sampleRate: SR });
  const hasard = creerAleatoire(3);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < SR; i++) d[i] = 0.2 * (hasard() * 2 - 1);
  }
  return b;
}

/** La crête du canal gauche, seconde par seconde. */
function cretes(b: AudioBuffer): number[] {
  const d = b.getChannelData(0);
  return Array.from({ length: Math.floor(b.duration) }, (_, s) => {
    let m = 0;
    for (let i = s * SR; i < (s + 1) * SR; i++) m = Math.max(m, Math.abs(d[i]));
    return m;
  });
}

describe("la boucle du delay stéréo", () => {
  it("S'ÉTEINT À TOUTE RÉINJECTION DE SA COURSE, son maximum compris", async () => {
    for (const reinjection of [40, 80, 90, 95]) {
      const c = cretes(await appliquerDelay(bruit(), 250, 375, reinjection, 100));
      const dit = `à ${reinjection} % : ${c.map((x) => x.toFixed(3)).join(" ")}`;
      // Le son dure une seconde : à partir de la troisième, il ne reste que les répétitions.
      expect(c[c.length - 1], `la queue finit sous son début, ${dit}`).toBeLessThan(c[2]);
      expect(Math.max(...c), `rien ne s'emballe, ${dit}`).toBeLessThan(1);
    }
  });

  it("UNE RÉINJECTION PORTÉE PAR UNE COURBE AUSSI, tenue à son maximum", async () => {
    const c = cretes(await appliquerDelay(bruit(), 250, 375, new Float32Array(64).fill(95), 100));
    expect(c[c.length - 1], c.map((x) => x.toFixed(3)).join(" ")).toBeLessThan(c[2]);
  });

  it("ET LA PREMIÈRE RÉPÉTITION GARDE SON TIMBRE, au bit près : seule la boucle change", async () => {
    const son = bruit();
    const rendu = await appliquerDelay(son, 1000, 1000, 60, 100);
    const ctx = new OfflineAudioContext(1, rendu.length, SR);
    const source = ctx.createBufferSource(), separe = ctx.createChannelSplitter(2);
    const retard = ctx.createDelay(3), filtre = ctx.createBiquadFilter();
    source.buffer = son;
    retard.delayTime.value = 1;
    filtre.type = "lowpass";
    filtre.frequency.value = 8000;
    source.connect(separe).connect(retard, 0, 0);
    retard.connect(filtre).connect(ctx.destination);
    source.start(0);
    const attendu = (await ctx.startRendering()).getChannelData(0);
    // De la première à la deuxième seconde, seule la première répétition sonne.
    expect(rendu.getChannelData(0).slice(SR, 2 * SR)).toEqual(attendu.slice(SR, 2 * SR));
  });
});

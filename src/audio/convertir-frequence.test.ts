// audio/convertir-frequence.test.ts — Ce que la conversion de fréquence fabrique de parasites.
//
// ═══ POURQUOI CETTE MESURE DÉCIDE DU CODE, ET NON L'INVERSE ═══
//
// Point 5 d'une revue du dépôt : « aucun rééchantillonneur de qualité, la conversion est laissée au
// navigateur ». Mon premier jet s'est contenté de NOMMER celui du navigateur — un seul appel, au
// lieu de quarante-trois implicites —, et la mesure a renversé cette décision : voir l'en-tête de
// `convertir-frequence.ts`, celui du navigateur est une interpolation LINÉAIRE, la pire des trois.
//
// CE CAS TIENT LES DEUX MOITIÉS DE LA QUALITÉ, et elles ne se mesurent pas de la même façon :
//
//   · EN MONTANT, rien ne se replie et c'est l'erreur de l'interpolateur qu'on mesure, par le
//     rapport de la raie aux parasites.
//   · EN DESCENDANT, l'interpolateur n'est plus le sujet : tout ce qui passe au-dessus du nouveau
//     Nyquist REVIENT dans la bande, à une fréquence qu'on peut calculer, et c'est l'énergie à
//     CETTE fréquence-là qu'il faut relever. Un rapport global n'y verrait rien.
//
// ═══ ET LA COURBE DANS LA BANDE, QUE CES DEUX MOITIÉS NE VOYAIENT PAS ═══
//
// Les deux mesures ci-dessus prennent une raie à 1 kHz ou une raie au-dessus de Nyquist. Aucune ne
// demandait ce que devient un 16 kHz, et c'est là que la conversion perdait, du temps où elle filtrait
// puis interpolait en Catmull-Rom. Relevé le 2026-12-06, sinus par sinus : 48 → 44,1 kHz rendait
// 16 kHz à −1,54 dB et 20 kHz à −3,33 ; 44,1 → 48 kHz, −2,07 et −4,44. Le filtre n'y était pour rien
// (−0,001 dB à 20 kHz) : la chaîne valait filtre plus noyau de Catmull-Rom au dix-millième de
// décibel, et la transformée de ce noyau rendait la perte au millième. Le même noyau rendait aussi
// une IMAGE de chaque raie aiguë, inharmonique et dans la bande : un 16 kHz porté de 44,1 à 48 kHz
// revenait à 19,9 kHz, à −13,7 dB. Sur un vrai morceau à 48 kHz porté à 44,1, la couleur par tiers
// d'octave s'écartait de l'original de −1,35 dB à 16 kHz. Les cas de la courbe ont été vus rouges
// sur ce code-là, avant que le noyau de Kaiser le remplace.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { convertirVersFrequence, reechantillonnerCanal, reechantillonnerLineaire, reechantillonnerParLeNavigateur } from "./convertir-frequence";
import { echantillonCubique, echantillonLineaire } from "./interpolation";
import { amplitudeDeRaie, raieSurParasites } from "./mesure-raie";

const N = 2048;

function sinus(frequence: number, n: number, sr: number): Float32Array<ArrayBuffer> {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * frequence * i) / sr);
  return x;
}

/**
 * Le milieu de la sortie, aligné sur une période entière de la raie.
 *
 * DEUX RAISONS, et chacune fausserait la mesure à elle seule. Un rééchantillonneur a des BORDS : son
 * noyau n'a pas d'échantillons à gauche au premier point, ni à droite au dernier, et les y mesurer
 * compterait pour parasite ce qui n'est qu'une amorce. Et couper au milieu d'une période rompt la
 * périodicité sur la fenêtre : c'est la fuite de la fenêtre qui revient, celle qui a fait annoncer
 * un faux 0,1 dB dans `interpolation.test.ts`.
 */
function milieu(y: Float32Array, hz: number, sr: number): Float32Array {
  const parPeriode = sr / hz;
  const brut = Math.max(0, Math.floor((y.length - N) / 2));
  const debut = Math.round(Math.round(brut / parPeriode) * parPeriode);
  return y.slice(debut, debut + N);
}

/** Transposition à pas constant par un interpolateur, pour servir de témoin. */
function parInterpolation(
  x: Float32Array, depart: number, arrivee: number,
  echantillon: (lire: (i: number) => number, pos: number) => number,
): Float32Array {
  const lire = (i: number) => x[Math.min(x.length - 1, Math.max(0, i))];
  const pas = depart / arrivee;
  const y = new Float32Array(Math.round((x.length * arrivee) / depart));
  for (let j = 0; j < y.length; j++) y[j] = echantillon(lire, j * pas);
  return y;
}

/** L'énergie à une fréquence, par Goertzel, rapportée au nombre d'échantillons. */
function energie(y: Float32Array, hz: number, sr: number): number {
  const w = (2 * Math.PI * hz) / sr, coef = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < y.length; i++) { const s0 = y[i] + coef * s1 - s2; s2 = s1; s1 = s0; }
  return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coef * s1 * s2)) / y.length;
}

describe("la conversion vers la fréquence de travail", () => {
  it("EN MONTANT, ELLE BAT L'INTERPOLATION LINÉAIRE DU NAVIGATEUR DE PLUS DE VINGT DÉCIBELS", () => {
    // Le rang 43 place la raie à 1 007,8 Hz dans l'analyse de SORTIE, où l'oreille entend le mieux
    // un parasite. La fréquence de sortie se choisit d'abord — voir `mesure-raie.ts`.
    const DEPART = 44100, ARRIVEE = 48000, RANG = 43;
    const F = (RANG * ARRIVEE) / N;
    const source = sinus(F, DEPART, DEPART);

    const nous = reechantillonnerCanal(source, DEPART, ARRIVEE);
    const lin = parInterpolation(source, DEPART, ARRIVEE, echantillonLineaire);
    const cub = parInterpolation(source, DEPART, ARRIVEE, echantillonCubique);

    const dbNous = raieSurParasites(milieu(nous, F, ARRIVEE), RANG, N);
    const dbLin = raieSurParasites(milieu(lin, F, ARRIVEE), RANG, N);
    const dbCub = raieSurParasites(milieu(cub, F, ARRIVEE), RANG, N);
    console.log(`44,1 → 48 kHz · raie sur parasites · moteur ${dbNous.toFixed(1)} dB`
      + ` · cubique nu ${dbCub.toFixed(1)} dB · linéaire ${dbLin.toFixed(1)} dB`);

    // LE CHIFFRE DU NAVIGATEUR EST CELUI DU LINÉAIRE, mesuré à trois millièmes près dans Chromium
    // comme ici : 62,26 contre 62,27. C'est ce témoin-là qu'il faut battre, et de beaucoup.
    expect(dbNous, [
      "",
      "LA CONVERSION DU MOTEUR N'EST PLUS MEILLEURE QUE L'INTERPOLATION LINÉAIRE.",
      "",
      "C'est tout l'objet de `convertir-frequence.ts` : les quarante-trois conversions implicites",
      "qu'il remplace passaient par un `AudioBufferSourceNode`, dont le rééchantillonnage EST",
      "linéaire — mesuré à 62,26 dB dans Chromium, 62,27 pour le linéaire écrit à la main.",
      "",
    ].join("\n")).toBeGreaterThan(dbLin + 20);
    expect(dbCub, "et le cubique nu doit rester bien au-dessus du linéaire").toBeGreaterThan(dbLin + 20);
  });

  it("EN DESCENDANT, LE FILTRE EMPÊCHE UN SON DE REVENIR OÙ IL N'ÉTAIT PAS", () => {
    // ═══ LE CAS QUE `interpolation.test.ts` RENVOYAIT À PLUS TARD ═══
    //
    // « Vers l'aigu, c'est le repliement qui domine, et aucun interpolateur n'y peut rien sans un
    // filtre AVANT la décimation. C'est un autre chantier. » Celui-ci.
    //
    // 23 000 Hz à 48 kHz passe au-dessus du Nyquist de 44,1 (22 050) : sans filtre il REVIENT à
    // 44 100 − 23 000 = 21 100 Hz. C'est un son qui n'a jamais existé, et aucune interpolation ne
    // l'enlèvera après coup.
    const DEPART = 48000, ARRIVEE = 44100;
    const source = sinus(23000, DEPART, DEPART);

    const nous = reechantillonnerCanal(source, DEPART, ARRIVEE);
    const cubNu = parInterpolation(source, DEPART, ARRIVEE, echantillonCubique);
    const linNu = parInterpolation(source, DEPART, ARRIVEE, echantillonLineaire);

    // LE REPLIEMENT SE LIT AU MILIEU, CINQ CENTS ÉCHANTILLONS DE CHAQUE BORD ÉCARTÉS. Un sinus qui
    // commence d'un coup n'est pas à bande limitée : son attaque porte de l'énergie sous Nyquist, que
    // tout noyau correct laisse passer, et ce n'est pas un repliement. Mesuré sur toute la sortie,
    // l'ancien module annonçait −112,6 dB : l'attaque et le repliement établi s'y compensaient par
    // hasard, et le milieu disait −102,8.
    const dB = (v: number) => 20 * Math.log10(Math.max(v, 1e-12));
    const [e, c, l] = [nous, cubNu, linNu].map((y) => energie(y.subarray(500, y.length - 500), 21100, ARRIVEE));
    console.log(`48 → 44,1 kHz · repliement de 23 kHz vers 21,1 kHz · moteur ${dB(e).toFixed(1)} dB`
      + ` · cubique nu ${dB(c).toFixed(1)} dB · linéaire nu ${dB(l).toFixed(1)} dB`);

    // LE TÉMOIN EST LE CUBIQUE NU, et non le linéaire : c'est la comparaison qui isole l'apport DU
    // NOYAU. Les deux interpolateurs replient autant — c'est la décimation qui replie, pas eux.
    const message = [
      "",
      "UN SON AU-DESSUS DU NOUVEAU NYQUIST REVIENT DANS LA BANDE.",
      "",
      "La coupure de `convertir-frequence.ts` ne suit plus la plus basse des deux fréquences, ou le",
      "noyau ne s'applique plus avant la décimation. Filtrer APRÈS ne sert à rien : le repliement est",
      "alors déjà dans la bande, et c'est tout ce que le mot veut dire.",
      "",
    ].join("\n");
    expect(dB(e), message).toBeLessThan(dB(c) - 40);
    // ET LE GABARIT PROMET CENT DÉCIBELS DÈS NYQUIST : un noyau raccourci passerait encore la
    // comparaison au cubique nu, de quarante décibels seulement.
    expect(dB(e), message).toBeLessThan(-100);
  });

  it("ET UN SON DÉJÀ À LA BONNE FRÉQUENCE EST RENDU TEL QUEL, sans copie", async () => {
    // L'IDENTITÉ EST EXIGÉE, et non l'égalité : c'est ce qui rend l'invariant du moteur gratuit. Un
    // graphe entier à 44 100 Hz ne paie rien, et une copie par nœud et par run se verrait dans
    // l'économie de mémoire, qui compte les tampons.
    const t = new AudioBuffer({ numberOfChannels: 2, length: 64, sampleRate: 44100 });
    expect(await convertirVersFrequence(t, 44100)).toBe(t);
  });

  it("la conversion garde la durée, le nombre de canaux, et le niveau", async () => {
    const t = new AudioBuffer({ numberOfChannels: 2, length: 44100, sampleRate: 44100 });
    const g = sinus(1000, 44100, 44100), d = sinus(2000, 44100, 44100);
    t.copyToChannel(g, 0); t.copyToChannel(d, 1);
    const c = await convertirVersFrequence(t, 48000);
    expect(c.sampleRate).toBe(48000);
    expect(c.numberOfChannels, "les deux canaux doivent survivre, et chacun le sien").toBe(2);
    expect(c.duration).toBeCloseTo(1, 2);
    // LE NIVEAU EST EXIGÉ : un passe-bas non normalisé baisse le gain, et une conversion qui baisse
    // le niveau est un défaut qu'on cherche ensuite pendant des heures. Et chaque canal garde SA
    // hauteur — les intervertir passerait toutes les autres mesures.
    expect(energie(c.getChannelData(0), 1000, 48000)).toBeGreaterThan(0.4);
    expect(energie(c.getChannelData(1), 2000, 48000)).toBeGreaterThan(0.4);
    expect(energie(c.getChannelData(0), 2000, 48000)).toBeLessThan(0.05);
  });

  it("et un son vide ne fait pas tomber la conversion", async () => {
    // Un tampon d'un seul échantillon : le noyau de 152 rangs lit bien au-delà de ses bords, et sa
    // réflexion doit tenir. Un run entier tomberait sinon sur un nœud qui rend presque rien.
    const court = new AudioBuffer({ numberOfChannels: 1, length: 1, sampleRate: 48000 });
    expect((await convertirVersFrequence(court, 44100)).length).toBeGreaterThan(0);
  });

  it("UN CALCUL PASSÉ HORS DU FIL REND LE MÊME SON, chaque canal à sa place", async () => {
    // C'est par `porter` que le moteur sort la conversion du fil de l'interface : elle y gelait
    // treize secondes sur deux minutes de stéréo. Le travailleur exécute `reechantillonnerCanal`
    // lui-même ; ce cas tient l'autre moitié, que l'assemblage d'un calcul ASYNCHRONE et rendu
    // dans le désordre remet chaque canal à son rang, à l'échantillon près.
    const t = new AudioBuffer({ numberOfChannels: 3, length: 4800, sampleRate: 48000 });
    for (let c = 0; c < 3; c++) t.copyToChannel(sinus(500 * (c + 1), 4800, 48000), c);
    const appels: number[] = [];
    const porter = async (x: Float32Array, depart: number, arrivee: number) => {
      appels.push(depart);
      await new Promise((r) => setTimeout(r, x[1] < 0.1 ? 15 : 1));
      return reechantillonnerCanal(x, depart, arrivee);
    };
    const dansLeFil = await convertirVersFrequence(t, 44100);
    const horsDuFil = await convertirVersFrequence(t, 44100, 3, porter);
    expect(appels, "un appel par canal").toEqual([48000, 48000, 48000]);
    for (let c = 0; c < 3; c++) {
      expect(horsDuFil.getChannelData(c), `le canal ${c} n'est pas celui du calcul dans le fil`)
        .toEqual(dansLeFil.getChannelData(c));
    }
  });
});

describe("la courbe de la conversion dans la bande", () => {
  // ═══ LA BORNE : PLATE À UN CENTIÈME DE DÉCIBEL JUSQU'À 20 kHz, ET AUCUNE IMAGE AU-DESSUS DE −90 dB ═══
  //
  // 20 kHz parce que c'est le bord de la bande passante du noyau pour un son à 44,1 kHz : au-delà
  // commence la transition, qui tient entière sous Nyquist, et que ce cas ne juge pas. Un centième de décibel parce que l'instrument voit le millième (premier cas), et
  // qu'une conversion ne doit rien changer à la couleur d'un son : le moteur la fait à la sortie de
  // chaque nœud dont la fréquence n'est pas celle du projet, et des conversions en chaîne additionnent
  // leurs pertes. −90 dB pour l'image, l'ordre du bruit de quantification d'un son à seize bits.
  //
  // Pas de 500 Hz : une ondulation de bande passante a une période de l'ordre de la fréquence divisée
  // par la longueur du noyau, plusieurs centaines de hertz pour un noyau de cent cinquante rangs.
  const BORNE = 20000, TOLERANCE_DB = 0.01, IMAGE_MAX_DB = -90;
  const dB = (v: number) => 20 * Math.log10(Math.max(v, 1e-12));
  const FREQUENCES = Array.from({ length: BORNE / 500 }, (_, i) => 500 * (i + 1));

  /** Où revient l'image principale d'une raie : départ − f, repliée dans la bande d'arrivée. */
  const image = (f: number, depart: number, arrivee: number) => {
    const g = (((depart - f) % arrivee) + arrivee) % arrivee;
    return g > arrivee / 2 ? arrivee - g : g;
  };

  /** Chaque sinus converti une fois, raie et image relevées ensemble, au milieu d'une seconde. */
  const releves = new Map<string, { f: number; raie: number; image: number }[]>();
  const releve = (depart: number, arrivee: number) => {
    const cle = `${depart}>${arrivee}`;
    if (!releves.has(cle)) {
      releves.set(cle, FREQUENCES.map((f) => {
        const y = reechantillonnerCanal(sinus(f, depart, depart), depart, arrivee);
        return {
          f,
          raie: dB(amplitudeDeRaie(y, arrivee, 0.1, 0.9, f)),
          image: dB(amplitudeDeRaie(y, arrivee, 0.1, 0.9, image(f, depart, arrivee))),
        };
      }));
    }
    return releves.get(cle)!;
  };

  it("l'instrument voit le millième de décibel : un sinus non converti y rend 0 dB", () => {
    for (const f of [500, 10000, BORNE]) {
      expect(Math.abs(dB(amplitudeDeRaie(sinus(f, 48000, 48000), 48000, 0.1, 0.9, f)))).toBeLessThan(0.001);
      expect(Math.abs(dB(amplitudeDeRaie(sinus(f, 48000, 48000).map((v) => v / 2), 48000, 0.1, 0.9, f)) + 6.0206))
        .toBeLessThan(0.001);
    }
  });

  for (const [depart, arrivee] of [[48000, 44100], [44100, 48000]] as const) {
    it(`${depart / 1000} → ${arrivee / 1000} kHz : PLATE À UN CENTIÈME DE DÉCIBEL JUSQU'À 20 kHz`, () => {
      const pire = releve(depart, arrivee).reduce((a, b) => (Math.abs(b.raie) > Math.abs(a.raie) ? b : a));
      expect(Math.abs(pire.raie), [
        "",
        `LA CONVERSION ${depart} → ${arrivee} Hz CHANGE LA COULEUR : ${pire.raie.toFixed(3)} dB à ${pire.f} Hz.`,
        "",
        "Le moteur convertit la sortie de tout nœud dont la fréquence n'est pas celle du projet :",
        "une perte ici assourdit l'aigu de tout graphe à fréquences mêlées, et rien ne l'annonce.",
        "Un noyau de Catmull-Rom perdait 1,54 dB à 16 kHz de 48 à 44,1 kHz, et 2,07 dB de 44,1 à 48 :",
        "un interpolateur à quatre points ne peut pas être plat aussi près de Nyquist.",
        "",
      ].join("\n")).toBeLessThan(TOLERANCE_DB);
    });

    it(`${depart / 1000} → ${arrivee / 1000} kHz : AUCUNE RAIE NE REVIENT EN IMAGE DANS LA BANDE`, () => {
      const pire = releve(depart, arrivee).reduce((a, b) => (b.image > a.image ? b : a));
      expect(pire.image, [
        "",
        `UNE RAIE À ${pire.f} Hz REVIENT À ${Math.round(image(pire.f, depart, arrivee))} Hz, À ${pire.image.toFixed(1)} dB.`,
        "",
        "C'est un son qui n'existait pas, et il est inharmonique : sa fréquence est départ − f, et non",
        "un multiple de f. L'interpolateur le fabrique à partir de l'image de la raie au-dessus de",
        "Nyquist, qu'un noyau court n'atténue pas : Catmull-Rom rendait un 16 kHz porté de 44,1 à",
        "48 kHz à 19,9 kHz et à −13,7 dB.",
        "",
      ].join("\n")).toBeLessThan(IMAGE_MAX_DB);
    });
  }

  it("UNE FRÉQUENCE SANS RAPPORT SIMPLE PASSE PAR LE MÊME NOYAU, phases recalculées", () => {
    // DEUX CHEMINS QUE 48 ET 44,1 kHz N'EMPRUNTENT PAS. De 44 100 à 47 993 Hz, deux nombres premiers
    // entre eux, la position d'un échantillon de sortie prend 47 993 parties fractionnaires : trop
    // pour garder leurs poids, chacun se recalcule. 47 999 ne suffirait pas : son plus grand diviseur
    // commun avec 44 100 vaut 7, et ses 6 857 phases se gardent encore. Et une fréquence non entière
    // n'a pas de reste exact : la position se prend en flottant. Un fichier peut porter l'une ou
    // l'autre, et le noyau doit y être le même.
    for (const [depart, arrivee] of [[44100, 47993], [44100.5, 48000]] as const) {
      for (const f of [1000, 10000, 19000]) {
        const n = Math.round(depart);
        const x = new Float32Array(n);
        for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * f * i) / depart);
        const y = reechantillonnerCanal(x, depart, arrivee);
        const raie = dB(amplitudeDeRaie(y, arrivee, 0.1, 0.9, f));
        const img = dB(amplitudeDeRaie(y, arrivee, 0.1, 0.9, image(f, depart, arrivee)));
        expect(Math.abs(raie), `${depart} → ${arrivee} Hz, raie à ${f} Hz : ${raie.toFixed(4)} dB`).toBeLessThan(TOLERANCE_DB);
        expect(img, `${depart} → ${arrivee} Hz, image d'une raie à ${f} Hz : ${img.toFixed(1)} dB`).toBeLessThan(IMAGE_MAX_DB);
      }
    }
  });
});

describe("le rééchantillonnage PAR LE NAVIGATEUR, écrit une fois", () => {
  // LE TÉMOIN EST LE BLOC QUE SIX MODULES ÉCRIVAIENT, recopié tel quel : le canonique doit rendre
  // les mêmes échantillons, au bit près, sinon il a changé leur son.
  async function temoin(b: AudioBuffer, sr: number, canaux = b.numberOfChannels, longueur = Math.max(1, Math.ceil(b.duration * sr))) {
    const off = new OfflineAudioContext(canaux, longueur, sr);
    const s = off.createBufferSource(); s.buffer = b; s.connect(off.destination); s.start(0);
    return off.startRendering();
  }
  function stereo(sr: number, n: number): AudioBuffer {
    const b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
    b.copyToChannel(sinus(440, n, sr), 0); b.copyToChannel(sinus(1000, n, sr), 1);
    return b;
  }
  const memes = (a: AudioBuffer, b: AudioBuffer) => {
    expect([a.numberOfChannels, a.length, a.sampleRate]).toEqual([b.numberOfChannels, b.length, b.sampleRate]);
    for (let c = 0; c < a.numberOfChannels; c++) expect(a.getChannelData(c)).toEqual(b.getChannelData(c));
  };

  it("rend ce que rendait le bloc, en baissant et en montant", async () => {
    const b = stereo(48000, 4801);
    memes(await reechantillonnerParLeNavigateur(b, 44100), await temoin(b, 44100));
    memes(await reechantillonnerParLeNavigateur(b, 96000), await temoin(b, 96000));
  });

  it("respecte le nombre de canaux et la longueur que l'appelant impose", async () => {
    const b = stereo(48000, 4801);
    memes(await reechantillonnerParLeNavigateur(b, 16000, { canaux: 1 }), await temoin(b, 16000, 1));
    const b2 = stereo(48000, 4807); // 4 416,43 échantillons à 44 100 : arrondir et plafonner diffèrent
    const longueur = Math.max(1, Math.round(b2.duration * 44100));
    expect(longueur).not.toBe(Math.ceil(b2.duration * 44100));
    memes(await reechantillonnerParLeNavigateur(b2, 44100, { longueur }), await temoin(b2, 44100, 2, longueur));
  });
});

describe("le rééchantillonnage linéaire, écrit une fois", () => {
  // Le témoin est la fonction que deux transcripteurs portaient chacun, recopiée.
  function temoin(mono: Float32Array, sr: number): Float32Array {
    if (sr === 16000) return mono;
    const ratio = 16000 / sr;
    const nb = Math.floor(mono.length * ratio);
    const out = new Float32Array(nb);
    for (let i = 0; i < nb; i++) {
      const pos = i / ratio; const idx = Math.floor(pos); const frac = pos - idx;
      out[i] = idx + 1 < mono.length ? mono[idx] * (1 - frac) + mono[idx + 1] * frac : mono[Math.min(idx, mono.length - 1)];
    }
    return out;
  }

  it("rend les mêmes échantillons que les deux copies, et le même objet à fréquence égale", () => {
    for (const sr of [44100, 48000, 22050, 8000]) {
      expect(reechantillonnerLineaire(sinus(440, 2205, sr), sr, 16000)).toEqual(temoin(sinus(440, 2205, sr), sr));
    }
    const deja = sinus(440, 160, 16000);
    expect(reechantillonnerLineaire(deja, 16000, 16000)).toBe(deja);
  });
});

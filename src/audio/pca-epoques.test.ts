// audio/pca-epoques.test.ts — Le mode automatique de la PCA neuronale borne le travail, et non le temps.
//
// Relevé le 2026-12-14 par la passe de nuit : `tests-e2e/graines-tenues.spec.ts` rendait deux sons à
// la graine 4242 sur le runner, « arrêté par budget temps ». Son mode automatique coupait
// l'entraînement sur l'horloge, comme les continuations spectrales jusqu'au 2026-10-27 (voir
// `continuation-epoques.test.ts`). Il compte désormais un travail (décision N12-A). Ces cas tiennent
// que le compte ne dépend que des dimensions du calcul.
import { describe, expect, it } from "vitest";
import { TRAVAIL_AUTO, coutParEpoque, epoquesAutomatiques } from "./pca-neuronale";

describe("les époques du mode automatique de la PCA neuronale", () => {
  it("SUR L'ENTRÉE DU BANC, ELLES VALENT LES 3 QUE L'HORLOGE LAISSAIT À CHAUD", () => {
    // 3 s stéréo à 48 kHz, FFT 2048 (1025 cases), saut de 25 %, 64 axes, 2 couches : 282 trames par
    // canal, 564 en tout. Mesuré au banc le 2026-12-14 : les 3 s de l'horloge laissaient 1 époque au
    // premier appel d'une page et 3 aux suivants.
    for (const nTrames of [560, 564, 570]) {
      expect(epoquesAutomatiques(coutParEpoque(nTrames, 1025, 64, 2), 100)).toBe(3);
    }
  });

  it("COMPTE CHAQUE COUCHE DENSE, de l'entrée au goulot et retour", () => {
    // 1025 → 407 → 161 → 64 → 161 → 407 → 1025 : 986 012 multiplications-additions par trame.
    expect(coutParEpoque(1, 1025, 64, 2)).toBe(986_012);
    // Sans couche cachée : 1025 → 64 → 1025.
    expect(coutParEpoque(10, 1025, 64, 0)).toBe(10 * 2 * 1025 * 64);
  });

  it("NE DÉPEND QUE DES DIMENSIONS : deux appels égaux rendent le même compte", () => {
    const cout = coutParEpoque(1200, 2049, 32, 3);
    expect(epoquesAutomatiques(cout, 100)).toBe(epoquesAutomatiques(cout, 100));
  });

  it("RESTE ENTRE UNE ÉPOQUE ET CELLES QU'ON A DEMANDÉES", () => {
    expect(epoquesAutomatiques(TRAVAIL_AUTO * 10, 100), "un calcul énorme doit faire au moins une époque").toBe(1);
    expect(epoquesAutomatiques(1, 100), "un calcul minuscule ne dépasse pas la demande").toBe(100);
    expect(epoquesAutomatiques(0, 40)).toBe(40);
    expect(epoquesAutomatiques(Number.NaN, 40)).toBe(40);
  });

  it("UN CALCUL PLUS LOURD FAIT MOINS D'ÉPOQUES", () => {
    const leger = epoquesAutomatiques(coutParEpoque(100, 513, 64, 2), 1000);
    const lourd = epoquesAutomatiques(coutParEpoque(100, 2049, 64, 2), 1000);
    expect(lourd).toBeLessThan(leger);
  });
});

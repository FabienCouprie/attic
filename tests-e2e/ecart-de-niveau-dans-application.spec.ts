// tests-e2e/ecart-de-niveau-dans-application.spec.ts — L'écart de niveau mesuré hors du fil est celui du calcul
// dans le fil.
//
// LA PREUVE QUE `docs/couverture-empreintes.test.ts` DEMANDE À TOUT OUVRIER DE CALCUL, faite ici parce que
// `niveau-worker.ts` ne sert aucun composant : il sert le moteur, qui demande après chaque nœud de combien il a changé
// le niveau de ce qu'il a reçu, et que le banc des empreintes ne traverse pas. Le moteur mesure deux longs bruits par
// son ouvrier, `ecartNiveau` les mesure dans le fil, et les deux écarts doivent être le même nombre, au bit près. Les
// constructions de `Worker` sont comptées : sans elles, deux calculs dans le fil passeraient.
//
// POURQUOI L'OUVRIER, relevé le 2026-12-20 dans Electron : la mesure d'un son de 3 min 56 en stéréo, entrée et
// sortie, tenait le fil 750 ms après chaque nœud. Vue rouge sur un millième ajouté au premier échantillon reçu par
// l'ouvrier.
import { expect, test } from "@playwright/test";

import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5320);

test("L'ÉCART MESURÉ HORS DU FIL EST CELUI DU CALCUL DANS LE FIL, au bit près", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto(devUrl);
  await page.waitForSelector(".attic-app", { timeout: 15_000 });
  const r = await page.evaluate(async () => {
    const charger = (chemin: string) => import(/* @vite-ignore */ chemin) as Promise<any>;
    const { APERCU_AUDIO, SEUIL_NIVEAU_HORS_DU_FIL } = await charger("/src/plugins/apercu-domaine.ts");
    const { ecartNiveau } = await charger("/src/audio/ecart-niveau.ts");
    // Deux bruits stéréo, l'entrée plus forte que la sortie : à eux quatre voies, au-delà du seuil.
    const longueur = Math.ceil(SEUIL_NIVEAU_HORS_DU_FIL / 4) + 44100;
    let s = 12345;
    const bruit = (gain: number) => {
      const b = new AudioBuffer({ numberOfChannels: 2, length: longueur, sampleRate: 44100 });
      for (let c = 0; c < 2; c++) {
        const x = b.getChannelData(c);
        for (let i = 0; i < x.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; x[i] = gain * (s / 2 ** 32 - 0.5); }
      }
      return b;
    };
    const entree = bruit(0.8), sortie = bruit(0.3);
    const Origine = window.Worker;
    let travailleurs = 0;
    window.Worker = class extends Origine {
      constructor(url: string | URL, o?: WorkerOptions) { super(url, o); travailleurs += 1; }
    };
    let hors: number | undefined;
    try {
      hors = await APERCU_AUDIO.ecartNiveau([sortie], [entree]);
    } finally {
      window.Worker = Origine;
    }
    const dans = ecartNiveau([sortie], [entree], (v: unknown): v is AudioBuffer => v instanceof AudioBuffer)?.ecart;
    return { travailleurs, hors, dans, identiques: Object.is(hors, dans), echantillons: 4 * longueur };
  });
  console.log(`deux bruits stéréo, ${r.echantillons} échantillons · ${r.travailleurs} ouvrier · hors du fil ${r.hors} dB · dans le fil ${r.dans} dB`);
  expect(r.travailleurs, "la mesure du moteur n'est pas passée par son ouvrier").toBe(1);
  expect(typeof r.dans, "la mesure dans le fil n'a pas rendu d'écart").toBe("number");
  expect(r.identiques, `l'écart mesuré hors du fil n'est pas celui du calcul dans le fil : ${r.hors} contre ${r.dans}`).toBe(true);
});

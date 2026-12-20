// plugins/rendu-cooperatif.ts — Ce qu'un composant donne au rendu d'un MIDI pour que la fenêtre réponde.
//
// Le rendu d'un fichier MIDI prend de une seconde à plus d'une minute. Avec ces options, il rend la main
// toutes les quarante millisecondes : la fenêtre reste utilisable, « Arrêter » arrête aussi le calcul, et le
// nœud dit son avancement. Sans elles, il tient le fil de la page d'un bout à l'autre : voir
// `audio/souffle-de-rendu.ts`, qui en porte la mesure.
import { reverbererFdn, type DemandeFdn, type ResultatFdn } from "../audio/fdn";
import type { RenduCoopératif } from "../audio/souffle-de-rendu";
import { ErreurAnnulation } from "../core/annulation";
import { respirer } from "../core/respirer";
import { traduire } from "../i18n";
import { parUneFois } from "./hors-lot";

/** Deux avancements plus proches que cela ne se lisent pas, et chacun redessine le nœud. */
const ENTRE_DEUX_AVANCEMENTS_MS = 150;

/**
 * La salle d'un rendu, par l'ouvrier de « Réverbération à réseau (FDN) ». LE SON PART SANS SA RÉSERVE : la
 * vue reçue ne couvre que le début du bus, et le message recopierait tout le tampon qui la porte.
 */
const reseauHorsDuFil = (signal: AbortSignal | undefined): RenduCoopératif["reseau"] => async (son, options) => {
  const { aGauche, aDroite } = await parUneFois<DemandeFdn, ResultatFdn>({ gauche: son.slice(), droite: null, options }, {
    signal,
    creerWorker: () => new Worker(new URL("../workers/fdn-worker.ts", import.meta.url), { type: "module" }),
    calcul: reverbererFdn,
  });
  return { gauche: aGauche, droite: aDroite };
};

/** Les options du rendu d'un MIDI, tirées du contexte du nœud qui le demande. */
export function renduCooperatif(ctx: { signal?: AbortSignal; onProgress?: (message: string) => void }): RenduCoopératif {
  // UN RENDU COURT NE DIT RIEN : le premier avancement attend autant que les suivants.
  let dit = Date.now();
  return {
    verifier: () => { if (ctx.signal?.aborted) throw new ErreurAnnulation(); },
    respirer,
    reseau: reseauHorsDuFil(ctx.signal),
    progres: (faites, total) => {
      if (Date.now() - dit < ENTRE_DEUX_AVANCEMENTS_MS) return;
      dit = Date.now();
      ctx.onProgress?.(traduire("progress.rendu_midi", String(Math.round((100 * faites) / Math.max(1, total)))));
    },
  };
}

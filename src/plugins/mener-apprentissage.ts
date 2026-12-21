// plugins/mener-apprentissage.ts — Un apprentissage vu de la page : l'ouvrier qui calcule, ce qu'il dit en
// route, et comment on l'arrête.
//
// L'ARRÊT NE TUE PAS L'OUVRIER. « Arrêter » lui demande de finir son pas et de rendre ce qu'il a, pour que le
// prochain lancement reprenne là. C'est ce qui le sépare de `hors-lot.ts`, qui termine ses ouvriers d'un coup.
// Un ouvrier qui ne répond pas dans la demi-minute est terminé quand même : la dernière sauvegarde reste.

import { ErreurAnnulation } from "../core/annulation";
import type { DemandeDEntrainement, ResultatDEntrainement } from "../audio/apprentissage/entrainement";
import type { ReponseDeLOuvrier } from "../workers/apprentissage-worker";
import { installerGardeWorker, type CibleWorker } from "./garde-worker";

type Refus = Extract<ReponseDeLOuvrier, { type: "error" }>["raison"];
type EnRoute = Extract<ReponseDeLOuvrier, { type: "progress" }>;

/** Un apprentissage qui n'a pas abouti, et pourquoi. */
export class ApprentissageEchoue extends Error {
  readonly raison: Refus;
  constructor(message: string, raison?: Refus) { super(message); this.raison = raison; }
}

const PATIENCE_MS = 30000;

/** Apprend dans un ouvrier. Après « Arrêter », rend ce qui était appris ; c'est à l'appelant de l'écrire. */
export async function menerApprentissage(
  demande: DemandeDEntrainement, { signal, enRoute }: { signal: AbortSignal | undefined; enRoute: (m: EnRoute) => void },
): Promise<ResultatDEntrainement> {
  if (signal?.aborted) throw new ErreurAnnulation();
  if (typeof Worker === "undefined") throw new ApprentissageEchoue("", "carte");
  const w = new Worker(new URL("../workers/apprentissage-worker.ts", import.meta.url), { type: "module" });
  installerGardeWorker(w as unknown as CibleWorker);
  let patience: ReturnType<typeof setTimeout> | undefined, arreter = () => {};
  try {
    return await new Promise<ResultatDEntrainement>((resolve, reject) => {
      arreter = () => {
        w.postMessage({ type: "arreter" });
        patience = setTimeout(() => reject(new ErreurAnnulation()), PATIENCE_MS);
      };
      signal?.addEventListener("abort", arreter, { once: true });
      w.onmessage = (e: MessageEvent<ReponseDeLOuvrier>) => {
        const d = e.data;
        if (d.type === "done") resolve(d.resultat);
        else if (d.type === "error") reject(new ApprentissageEchoue(d.msg, d.raison));
        // UNE EXCEPTION LEVÉE DANS CET ÉCOUTEUR se perdrait sans régler la promesse.
        else try { enRoute(d); } catch (err) { reject(err); }
      };
      w.postMessage({ type: "apprendre", demande });
    });
  } finally {
    clearTimeout(patience);
    signal?.removeEventListener("abort", arreter);
    w.terminate();
  }
}

const enTravail = new Map<string, Promise<unknown>>();

/**
 * Un seul apprentissage à la fois sous un même nom : relancé juste après « Arrêter », le nœud attend que
 * le premier ait fini d'écrire, sans quoi il reprendrait d'un fichier à moitié écrit.
 */
export async function chacunSonTour<R>(nom: string, travail: () => Promise<R>): Promise<R> {
  const avant = enTravail.get(nom);
  const moi = (async () => { await avant?.catch(() => {}); return travail(); })();
  enTravail.set(nom, moi);
  try { return await moi; } finally { if (enTravail.get(nom) === moi) enTravail.delete(nom); }
}

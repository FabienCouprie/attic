// audio/midigenai/client.ts — La boucle de midigenai côté page, sur le pont de son processus de calcul.
//
// LES MODULES DE L'AUTEUR SONT REPRIS sous licence MIT : `midi.mjs`, `tokenizer.mjs`, `attributes.mjs`,
// `generator.mjs`, `tasks.mjs` et `midigen-web.mjs` viennent du dépôt `nicholasbien/midigenai`, dossier
// `midigenai/web/` ; leurs retouches sont au README de ce dossier. C'est ce qui garde le même découpage de
// mesures, le même en-tête d'attributs et le même tirage que la version web de l'auteur. Seul le décodeur
// change de transport : au lieu de faire tourner le graphe ONNX dans la page, chaque pas le demande à son
// processus de calcul, qui tient la session et son cache.
import { loadTokenizer } from "./tokenizer.mjs";
import { Generator, type Demande } from "./generator.mjs";
import { Midigen } from "./tasks.mjs";
import { decodeLoop } from "./midigen-web.mjs";
import type { PontDesMoteurs } from "../../../types/canaux-des-moteurs";

/** Les quatre canaux de midigenai, tels que `preload.cjs` les expose. */
export type PontMidigenai = Pick<PontDesMoteurs,
  "midigenaiOuvrir" | "midigenaiDemarrer" | "midigenaiPas" | "midigenaiLiberer">;

/** Un générateur midigenai prêt, et de quoi dire lequel. */
export interface MidigenaiPret {
  mg: Midigen;
  fournisseur: string;
  paquet: string;
}

/** Le passage et la réponse attendue ne tiennent pas dans les 8 192 jetons que le modèle lit. */
export class PassageTropDense extends Error {
  constructor() {
    super("midigenai: the passage does not fit in the model's context.");
    this.name = "PassageTropDense";
  }
}

type OptionsDecode = { onToken?: (jeton: number, rang: number) => void; signal?: AbortSignal };

/**
 * Construit le décodeur `decode(spec)` qu'attend `Generator`, sur le pont.
 *
 * Chaque génération reçoit un numéro de flux dans le processus de calcul, où son cache de clés et valeurs
 * reste ; le flux est rendu dans tous les cas, y compris sur annulation.
 *
 * UN PASSAGE COUPÉ SE REFUSE. Accompagner et insérer finissent leur consigne par « SEP », qui dit au modèle de
 * répondre. `fitToContext` coupe une consigne trop longue PAR LA FIN, SEP compris : un piano de trente-deux
 * notes par mesure, sur trente-deux mesures, y était réduit à 256 jetons sans que rien ne le dise.
 */
export function creerMidigen(pont: PontMidigenai, jetonTexte: string, fournisseur = "cpu", paquet = "midigenai-v5"): MidigenaiPret {
  const tokenizer = loadTokenizer(JSON.parse(jetonTexte));
  const taches = ["Task_accomp", "Task_infill"].map((nom) => tokenizer.vocab.get(nom));
  const fin = tokenizer.vocab.get("SEP_None");
  const decode = async (spec: Demande, opts: OptionsDecode = {}): Promise<number[]> => {
    if (spec.prompt.some((jeton) => taches.includes(jeton)) && spec.prompt.at(-1) !== fin) throw new PassageTropDense();
    const demarre = await pont.midigenaiDemarrer();
    if (!demarre.ok) throw new Error(demarre.erreur);
    const { numero } = demarre;
    try {
      const pas = async (ids: number[]): Promise<Float32Array> => {
        const r = await pont.midigenaiPas({ numero, ids });
        if (!r.ok) throw new Error(r.erreur);
        return r.logits;
      };
      return await decodeLoop(pas, spec, opts);
    } finally {
      await pont.midigenaiLiberer({ numero }).catch(() => {});
    }
  };
  return { mg: new Midigen(new Generator(tokenizer, decode)), fournisseur, paquet };
}

/** Ouvre le paquet et rend le générateur prêt, ou lève avec le refus du pont. */
export async function ouvrirMidigenai(pont: PontMidigenai): Promise<MidigenaiPret> {
  const ouvert = await pont.midigenaiOuvrir({});
  if (!ouvert.ok) throw new Error(ouvert.erreur);
  return creerMidigen(pont, ouvert.tokenizer, ouvert.fournisseur, ouvert.paquet);
}

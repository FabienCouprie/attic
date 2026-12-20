// audio/lire-midi.ts — Lire les octets d'un fichier MIDI sans qu'un fichier abîmé ne fige la page.
//
// ═══ MESURÉ LE 2026-12-20, PUIS VU DANS ELECTRON 43 SUR UN PROFIL JETABLE ═══
//
// L'analyseur `midi-file` (1.2.4, la dernière version) lit une longueur sur 32 bits signés. Huit octets
// abîmés suffisent à la rendre négative : sa position RECULE, il relit les mêmes octets, et recommence sans
// fin en empilant des événements. Sur 600 fichiers ainsi abîmés, 43 ne finissaient jamais. Dans
// l'application, « Lancer » sur l'un d'eux ne rendait plus la main : la page ne répondait plus, et sa
// mémoire passait 4,3 Go en 19 s.
//
// ═══ LE RECUL EST REFUSÉ LÀ OÙ IL SE PRODUIT ═══
//
// L'analyseur prend ses octets par `slice(début, fin)`, la fin étant sa position suivante : une fin avant le
// début est un recul, et rien d'autre ne l'est. Les octets lui sont donc donnés dans un tableau qui lève sur
// ce cas. Les morceaux qu'il en tire sont du même type (`Symbol.species`) : chaque piste est gardée aussi.
// UN FICHIER SAIN SE LIT COMME AVANT, et un fichier coupé rend encore ce qu'il porte.
//
// L'ANALYSEUR LÈVE DES TEXTES, non des erreurs : le nœud tombait en erreur sans aucune cause. Tout refus est
// ici une `MidiIllisible`, que `audio/echecs-lisibles.ts` traduit. UNE VRAIE ERREUR PASSE TELLE QUELLE : la
// mémoire ou la pile qui manquent ne disent rien du fichier, et le dire abîmé serait faux. PAS DE `i18n`
// DANS CE MODULE : le worker Magenta l'importe, et n'en survit pas (`workers/graphe-imports.test.ts`).
//
// AUCUN AUTRE MODULE N'APPELLE `parseMidi` DE `midi-file` : `lire-midi.test.ts` le refuse.
import { parseMidi as analyser, type MidiData } from "midi-file";

/** Le refus d'un fichier MIDI, reconnu à son nom. Son message est la cause technique, en anglais. */
export class MidiIllisible extends Error {
  constructor(cause: string) {
    super(cause);
    this.name = "MidiIllisible";
  }
}

/** Les octets d'un fichier, qui refusent qu'on les relise à reculons. */
class OctetsGardes extends Uint8Array {
  override slice(debut?: number, fin?: number): Uint8Array<ArrayBuffer> {
    if (debut !== undefined && fin !== undefined && fin < debut) {
      throw new MidiIllisible(`Bad MIDI file. A length goes back from byte ${debut} to byte ${fin}.`);
    }
    return super.slice(debut, fin);
  }
}

/**
 * Les pistes et les événements d'un fichier MIDI ; lève `MidiIllisible` s'il ne se lit pas.
 *
 * LES DONNÉES D'UN ÉVÉNEMENT SONT RENDUES EN OCTETS ORDINAIRES : la garde ne sert qu'à la lecture, et
 * personne n'a à la rencontrer ensuite.
 */
export function parseMidi(octets: ArrayLike<number>): MidiData {
  let lu: MidiData;
  try {
    lu = analyser(new OctetsGardes(octets));
  } catch (e) {
    throw typeof e === "string" ? new MidiIllisible(e) : e;
  }
  for (const piste of lu.tracks) {
    for (const evt of piste as { data?: unknown }[]) {
      if (evt.data instanceof OctetsGardes) evt.data = new Uint8Array(evt.data);
    }
  }
  return lu;
}

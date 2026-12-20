// audio/midi-jointure.ts — Mettre des morceaux MIDI l'un après l'autre, en les faisant se chevaucher ou non.
//
// POURQUOI CE MODULE EXISTE. « Jointure MIDI » et « Boucle MIDI » recopiaient les événements de la suite
// sans son tempo, et la faisaient partir au dernier événement du premier morceau. Relevé le 2026-12-19 :
// derrière un fichier à 120, les notes d'un fichier à 60 duraient 0,5 s au lieu de 1 s, et deux temps de
// silence écrits à la fin d'un fichier disparaissaient. Décision de Fabien du même jour : « Corriger pour
// tous », instrument et volume compris. CHAQUE MORCEAU SONNE COMME S'IL ÉTAIT JOUÉ SEUL.
//
// BOUT À BOUT, TOUT VIENT DE `boucle-midi-assemblage.ts` : un morceau s'y pose avec ses ticks, ses tempos et
// son silence de fin, après le retour au départ de ce que les précédents ont réglé. Ce module n'ajoute que
// le chevauchement, qui n'y existe pas.
//
// LE CHEVAUCHEMENT EST EN SECONDES, ET UN FICHIER N'A QU'UN TEMPO À LA FOIS. Dès qu'un morceau entre, le
// fichier prend le sien : ses ticks restent donc exacts, et ce qui reste à jouer du précédent, sa queue, se
// réécrit aux ticks qui tombent aux mêmes secondes sous ce tempo-là. Il en va de même d'un canal, qui n'a
// qu'un instrument et qu'un volume : il suit le morceau qui entre dès que celui-ci y joue, et garde sinon
// les réglages du précédent jusqu'au bout de sa queue.

import { ecrirePistes, estOuverture, lireTour, poserUnTour, resolutionCommune, type Tour } from "./boucle-midi-assemblage";
import { comparerEvenementsMidi } from "./midi-ordre";
import type { EvenementTick } from "./midi-recouvrement";
import { carteDesTempos } from "./zones-midi";

/** La résolution la plus basse du fichier rendu : sous elle, l'arrondi d'un instant s'entendrait. */
const RESOLUTION_MIN = 480;
/** Ce qui règle le temps du fichier entier, et que seul le morceau qui entre décide. */
export const METAS_DU_TEMPS: ReadonlySet<string> = new Set(["setTempo", "timeSignature", "keySignature"]);
/** Ce qui règle un canal entier. Une note et la pression d'une touche n'en sont pas. */
export const REGLAGES_DE_CANAL: ReadonlySet<string> = new Set(["controller", "programChange", "pitchBend", "channelAftertouch"]);

/** Un morceau ramené sur une piste, à la résolution du fichier rendu. */
interface Morceau { piste: EvenementTick[]; fin: number; canaux: Set<number>; versSec: (t: number) => number; versTick: (s: number) => number }

/**
 * SUR UNE SEULE PISTE, comme ces deux composants l'ont toujours rendu : une même hauteur rejouée par deux
 * pistes d'un même canal y est départagée, ce qu'une piste par morceau ne permettrait pas.
 */
function preparer(tour: Tour, resolution: number): Morceau {
  const facteur = resolution / tour.resolution;
  const piste = tour.pistes.flat().map((e) => ({ ...e, tick: Math.round(e.tick * facteur) }));
  const canaux = new Set(piste.filter(estOuverture).map((e) => e.channel ?? 0));
  return { piste, fin: Math.round(tour.fin * facteur), canaux, ...carteDesTempos([piste], resolution) };
}

/**
 * Cède la place au morceau qui entre au tick `depart` : ce qui suit ce tick se réécrit sous son tempo, et
 * les canaux où il joue n'obéissent plus qu'à lui. Rend la piste neuve, la fin de la queue, et les canaux
 * qu'elle fait encore sonner.
 */
function cederLaPlace(piste: readonly EvenementTick[], depart: number, fin: number, entrant: Morceau, versSec: (t: number) => number) {
  const enTick = (t: number) => depart + Math.round(entrant.versTick(versSec(t) - versSec(depart)));
  const rendue: EvenementTick[] = [];
  const enQueue = new Set<number>();
  const ouvertes = new Map<string, number[]>();
  for (const e of [...piste].sort(comparerEvenementsMidi)) {
    const apres = e.tick >= depart;
    if (apres && (METAS_DU_TEMPS.has(e.type) || (REGLAGES_DE_CANAL.has(e.type) && entrant.canaux.has(e.channel ?? 0)))) continue;
    let tick = apres ? enTick(e.tick) : e.tick;
    const cle = `${e.channel ?? 0}/${e.noteNumber}`;
    if (estOuverture(e)) {
      ouvertes.set(cle, [...(ouvertes.get(cle) ?? []), tick]);
    } else if (e.type === "noteOff" || e.type === "noteOn") {
      // UNE NOTE GARDE UN TICK AU MOINS : sous un tempo plus lent, la plus brève tiendrait dans l'arrondi,
      // sa fin passerait avant son attaque, et elle ne s'éteindrait plus.
      tick = Math.max(tick, (ouvertes.get(cle)?.shift() ?? -1) + 1);
    }
    // LA PÉDALE COMPTE AUTANT QU'UNE NOTE : tenue, elle se relâche à la fin du morceau, donc après `depart`.
    if (e.tick > depart && e.channel !== undefined) enQueue.add(e.channel);
    rendue.push({ ...e, tick });
  }
  return { rendue, fin: enTick(fin), enQueue };
}

/**
 * Met les morceaux l'un après l'autre, chacun commençant `chevauchement` secondes avant la fin de ce qui
 * précède, silence de fin compris, et jamais avant le début. Lève `RefusDeTour` sur un morceau illisible.
 */
export function joindreMorceaux(fichiers: readonly Uint8Array[], chevauchement: number): Uint8Array {
  const tours = fichiers.map(lireTour);
  const commune = resolutionCommune(tours.map((t) => t.resolution));
  const resolution = commune * Math.ceil(RESOLUTION_MIN / commune);
  const touches = new Set<string>();
  let piste: EvenementTick[] = [];
  // LA FIN EST TENUE DEUX FOIS, en ticks et en secondes exactes : un départ calculé sur la fin arrondie du
  // précédent ajouterait son arrondi à chaque répétition d'une boucle.
  let fin = 0, finExacte = 0;

  for (const [rang, tour] of tours.entries()) {
    const morceau = preparer(tour, resolution);
    const { versSec, versTick } = carteDesTempos([piste], resolution);
    const departExact = Math.max(0, finExacte - Math.max(0, chevauchement));
    const depart = chevauchement > 0 ? Math.min(fin, Math.round(versTick(departExact))) : fin;
    // LE RETOUR AU DÉPART NE TOUCHE QUE LES CANAUX OÙ LE MORCEAU QUI ENTRE JOUE. Ailleurs il n'aurait aucune
    // note à servir, et il changerait l'instrument de la queue, ou celui que le canal annonce à qui le lit.
    const aRemettre = new Set([...touches].filter((cle) => cle.startsWith("meta:") || morceau.canaux.has(Number(cle.split(":")[1]))));
    let pose = morceau.piste;
    if (depart < fin) {
      const cedee = cederLaPlace(piste, depart, fin, morceau, versSec);
      piste = cedee.rendue;
      fin = cedee.fin;
      // NI SES RÉGLAGES SANS NOTE ne se posent sur un canal que la queue fait encore sonner.
      pose = pose.filter((e) => e.channel === undefined || morceau.canaux.has(e.channel) || !cedee.enQueue.has(e.channel));
    }
    poserUnTour([piste], { pistes: [pose], depart, fin: morceau.fin, dernier: rang === tours.length - 1 }, aRemettre);
    for (const cle of aRemettre) touches.add(cle);
    fin = Math.max(fin, depart + morceau.fin);
    finExacte = Math.max(finExacte, departExact + morceau.versSec(morceau.fin));
  }
  return ecrirePistes([piste], fin, resolution).octets;
}

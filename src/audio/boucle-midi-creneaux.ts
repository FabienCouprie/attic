// audio/boucle-midi-creneaux.ts — Poser chaque passe MIDI à l'instant de son créneau.
//
// LOT 4 DU PLAN « LES MÊMES BOUCLES POUR L'AUDIO, LA SÉQUENCE ET LE MIDI », validé par Fabien le 2026-12-19 :
// le début par créneau existait, et seule une fin de séquence le refermait. Le module est pur : ni React, ni
// i18n, ni contexte de nœud. La fiche est dans `plugins/boucle-creneau-fins.ts`, et la règle qui dit où une
// passe se pose est partagée avec le son (`creneaux.ts`).
//
// LES INSTANTS SONT EN SECONDES, ET LE FICHIER RENDU N'A QU'UN TEMPO, celui de la première passe qui joue.
// Un créneau se donne en secondes, et un pli change la pulsation de chaque passe à sa façon : aucune grille
// ne vaudrait pour toutes. Les changements de tempo d'une passe se retrouvent dans ses instants.
//
// CE QU'UNE PASSE RÈGLE NE DÉTEINT PAS SUR LA SUIVANTE : chacune est posée comme un tour de boucle
// (`poserUnTour`), qui remet les instruments et les contrôleurs à leur départ, et relâche la pédale à la fin.

import { CANAUX_MELODIQUES, ecrirePistes, estOuverture, lireTour, poserUnTour, resolutionCommune } from "./boucle-midi-assemblage";
import { compteDepuisLaPiece, poserLaPasse, type DepartDuContenu } from "./creneaux";
import type { EvenementTick } from "./midi-recouvrement";
import { CANAL_BATTERIE } from "./repartition-midi";
import { carteDesTempos } from "./zones-midi";
import { appliquerEtat, etatVide } from "./zones-midi-etat";

/** Ce qu'une passe a rendu, et le créneau qu'elle remplit, en secondes. */
export interface PasseDeCreneau {
  octets: Uint8Array;
  debut: number;
  largeur: number;
}

export interface OptionsDesCreneaux {
  plier: boolean;
  depart: DepartDuContenu;
  /** Le nom de la piste d'un créneau, par son rang, quand chacun a la sienne ; `null` quand ils partagent leurs pistes. */
  nomDePiste: ((rang: number) => string) | null;
}

export interface CreneauxReunis {
  octets: Uint8Array;
  notes: number;
  duree: number;
  /** Combien de passes ont été étirées ou resserrées. */
  plies: number;
  /** Vrai quand les passes comptaient depuis le début de la pièce : voir `creneaux.ts`. */
  depuisLaPiece: boolean;
  /** Les rangs des passes sans aucune note. */
  vides: number[];
  /** Vrai quand deux créneaux qui se recouvrent jouent sur un même canal, celui de la batterie mis à part. */
  partages: boolean;
}

/** Ce qui règle le temps de tout le fichier, et que seule la première passe donne. */
const DU_TEMPS = new Set(["setTempo", "timeSignature", "keySignature", "smpteOffset"]);
const NOMS = new Set(["trackName", "instrumentName"]);

/** Une passe lue : ses pistes, l'instant de sa première note et les canaux qu'elle joue. */
function lirePasse(passe: PasseDeCreneau, rang: number) {
  const tour = lireTour(passe.octets, rang);
  const { versSec } = carteDesTempos(tour.pistes, tour.resolution);
  const ouvertures = tour.pistes.flat().filter(estOuverture);
  const premierTick = ouvertures.reduce((t, e) => Math.min(t, e.tick), Infinity);
  return {
    ...passe, rang, tour, versSec, premierTick,
    premier: ouvertures.length > 0 ? versSec(premierTick) : null,
    canaux: new Set(ouvertures.map((e) => e.channel ?? 0)),
  };
}

/** Rend `null` quand aucune passe n'a de note ; lève `RefusDeTour` quand l'une ne se lit pas. */
export function reunirCreneauxMidi(passes: readonly PasseDeCreneau[], o: OptionsDesCreneaux): CreneauxReunis | null {
  const lues = passes.map(lirePasse);
  const depuisLaPiece = o.depart === "piece"
    || (o.depart === "automatique" && compteDepuisLaPiece(lues.map((p) => p.debut), lues.map((p) => p.premier)));

  let deplaces = 0;
  const posees = lues.filter((p) => p.premier !== null).map((p, i) => {
    const pose = poserLaPasse(p, p.versSec(p.tour.fin), { depuisLaPiece, plier: o.plier });
    // AVEC UNE PISTE À LUI, un créneau qui tient sur un canal en reçoit un à lui, dans l'ordre des rangs : deux
    // créneaux qui se recouvrent gardent ainsi chacun leur instrument. La batterie reste au canal 10.
    const [seul] = p.canaux;
    const canal = o.nomDePiste && p.canaux.size === 1 && seul !== CANAL_BATTERIE
      ? { de: seul, vers: CANAUX_MELODIQUES[deplaces++ % CANAUX_MELODIQUES.length] } : null;
    return { ...p, pose, canal, piste: o.nomDePiste ? i : 0, instant: (tick: number) => pose.debut + (p.versSec(tick) - pose.origine) * pose.facteur };
  });
  if (posees.length === 0) return null;

  // LE TEMPS DE LA PREMIÈRE PASSE, celui qui a cours à son origine : avant elle, rien ne joue.
  const reference = posees[0];
  const enVigueur = etatVide();
  for (const e of reference.tour.pistes.flat().sort((a, b) => a.tick - b.tick)) {
    if (DU_TEMPS.has(e.type) && reference.versSec(e.tick) <= reference.pose.origine + 1e-6) appliquerEtat(enVigueur, e);
  }
  const microsecondes = Number((enVigueur.get("meta:setTempo") as { microsecondsPerBeat?: number } | undefined)?.microsecondsPerBeat ?? 500_000);
  const resolution = resolutionCommune([...posees.map((p) => p.tour.resolution), 480]);
  const enTicks = (sec: number) => Math.max(0, Math.round((sec * 1e6 * resolution) / microsecondes));

  const rendues: EvenementTick[][] = Array.from(
    { length: o.nomDePiste ? posees.length : Math.max(...posees.map((p) => p.tour.pistes.length)) }, () => []);
  for (const reglage of enVigueur.values()) rendues[0].push({ ...reglage, tick: 0 } as EvenementTick);

  const touches = new Set<string>();
  const occupes: { canal: number; debut: number; fin: number }[] = [];
  let fin = 0, partages = false;
  // DANS L'ORDRE OÙ ILS JOUENT, que les départs suivent ou non le rang des créneaux : ce qu'une passe remet
  // est ce que les précédentes ont réglé.
  const ordre = [...posees].sort((a, b) => a.pose.debut - b.pose.debut);
  for (const [i, p] of ordre.entries()) {
    // UNE ATTAQUE PEUT PRÉCÉDER LE CRÉNEAU DE PEU ; ce qui la prépare, son instrument en tête, part avec elle.
    const depart = enTicks(Math.min(p.pose.debut, p.instant(p.premierTick)));
    const longueur = Math.max(1, enTicks(p.instant(p.tour.fin)) - depart);
    const pistes = p.tour.pistes.map((piste) => piste.flatMap((e): EvenementTick[] => {
      if (DU_TEMPS.has(e.type) || (o.nomDePiste && NOMS.has(e.type))) return [];
      const ici = { ...e, tick: Math.max(0, enTicks(p.instant(e.tick)) - depart) };
      if (!p.canal || typeof e.channel !== "number") return [ici];
      return e.channel === p.canal.de ? [{ ...ici, channel: p.canal.vers }] : [];
    }));
    const sienne = o.nomDePiste && [{ type: "trackName", meta: true, text: o.nomDePiste(p.rang), tick: 0 }, ...pistes.flat()];
    poserUnTour(rendues, { pistes: sienne ? [sienne] : pistes, depart, fin: longueur, dernier: i === ordre.length - 1 }, touches, p.piste);
    fin = Math.max(fin, depart + longueur);
    for (const c of p.canal ? [p.canal.vers] : p.canaux) {
      // DEUX CRÉNEAUX QUI SE SUIVENT PARTAGENT SANS DOMMAGE, l'état étant remis entre eux, et la batterie aussi,
      // chaque note y étant un son. Un seizième de noire de marge : un arrondi n'est pas un recouvrement.
      const marge = resolution / 16;
      if (c !== CANAL_BATTERIE && occupes.some((q) => q.canal === c && q.debut + marge < depart + longueur && depart + marge < q.fin)) partages = true;
      occupes.push({ canal: c, debut: depart, fin: depart + longueur });
    }
  }
  const { octets, notes, duree } = ecrirePistes(rendues.map(sansNomRepete), fin, resolution);
  return {
    octets, notes, duree, depuisLaPiece, partages,
    plies: posees.filter((p) => p.pose.facteur !== 1).length,
    vides: lues.filter((p) => p.premier === null).map((p) => p.rang),
  };
}

/** Une piste que plusieurs créneaux partagent, et que chacun nomme pareil, ne se nomme qu'une fois. */
function sansNomRepete(piste: readonly EvenementTick[]): EvenementTick[] {
  const dits = new Set<string>();
  return piste.filter((e) => {
    if (!NOMS.has(e.type)) return true;
    const cle = `${e.type}/${e.text}`;
    if (dits.has(cle)) return false;
    dits.add(cle);
    return true;
  });
}

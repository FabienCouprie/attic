// audio/boucle-midi-canaux.ts — Séparer un fichier MIDI en ses canaux, et réunir ce que chacun est devenu.
//
// POURQUOI CE MODULE. La boucle par voix n'existait que pour les séquences, et passer un fichier MIDI en
// séquence lui fait perdre ses instruments, ses contrôleurs, sa pédale et ses changements de tempo. Lot 4
// du plan « Les mêmes boucles pour l'audio, la séquence et le MIDI », validé par Fabien le 2026-12-19. Le
// module est pur : ni React, ni i18n, ni contexte de nœud. Les fiches sont dans `plugins/boucle-canal-midi.ts`.
//
// SÉPARER PUIS RÉUNIR SANS RIEN CHANGER REND LE MÊME MORCEAU, et c'est la règle qui a fait le module : les
// notes, leurs instants, leurs instruments, les tempos et les paroles, chacun une seule fois. D'où deux
// partages, selon ce que porte un événement qui n'est d'aucun canal :
// • CE QUI RÈGLE LE TEMPS OU L'APPAREIL (tempo, mesure, tonalité, message système exclusif) suit chaque
//   canal, dont la chaîne a besoin pour compter, et n'est repris qu'une fois à la réunion ;
// • CE QUI SE LIT (noms, paroles, textes, repères) ne suit qu'UN canal, celui de sa piste. Copié sur tous,
//   il reviendrait autant de fois qu'il y a de canaux, et rien ne dirait plus de qui étaient les paroles.
//
// LE SÉPARATEUR PAR CANAL (`midi-par-canal.ts`) N'Y SUFFIT PAS : il recopie tout ce qui n'est d'aucun canal
// dans chaque fichier, ce qui convient à des fichiers qui partent chacun de leur côté.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";
import { ecrirePistes, estOuverture, lireTour, type CanauxDesTours, type Tour } from "./boucle-midi-assemblage";
import type { EvenementTick } from "./midi-recouvrement";
import { CANAL_BATTERIE } from "./repartition-midi";
import { carteDesTempos } from "./zones-midi";

/** Ce qui règle le temps de tout le fichier : la première passe qui a des notes le donne. */
const DU_TEMPS = new Set(["setTempo", "timeSignature", "keySignature", "smpteOffset"]);
/** Ce qui suit chaque canal sans être d'aucun. Le reste se lit, et ne suit que le canal de sa piste. */
const DE_TOUS = new Set([...DU_TEMPS, "sysEx", "endSysEx", "endOfTrack"]);

type EvtLu = { deltaTime: number; type: string; channel?: number; velocity?: number } & Record<string, unknown>;

/** Un canal du fichier, de 0 à 15, réduit à lui-même. */
export interface CanalSepare {
  canal: number;
  notes: number;
  octets: Uint8Array;
}

/**
 * Un fichier par canal qui joue, dans l'ordre des canaux. Les pistes, la résolution, le format et les
 * instants sont gardés. Un canal sans note n'en a pas, ses réglages ne faisant rien entendre. Lève quand
 * le fichier ne se lit pas.
 */
export function separerCanaux(octets: Uint8Array): CanalSepare[] {
  const midi = parseMidi(octets) as unknown as { header: object; tracks: EvtLu[][] };
  const notes = new Map<number, number>();
  /** Pour chaque piste, son plus petit canal qui joue : celui que ses textes suivent. */
  const porteurs = midi.tracks.map((piste) => {
    let porteur = Infinity;
    for (const e of piste) {
      if (e.type !== "noteOn" || !(Number(e.velocity) > 0)) continue;
      const c = e.channel ?? 0;
      notes.set(c, (notes.get(c) ?? 0) + 1);
      porteur = Math.min(porteur, c);
    }
    return porteur;
  });
  const premier = Math.min(...notes.keys());
  return [...notes.entries()].sort((a, b) => a[0] - b[0]).map(([canal, n]) => ({
    canal, notes: n,
    octets: new Uint8Array(writeMidi({
      header: midi.header,
      tracks: midi.tracks.map((piste, i) => {
        const porteur = porteurs[i] === Infinity ? premier : porteurs[i];
        let tick = 0, avant = 0;
        const gardes: EvtLu[] = [];
        for (const e of piste) {
          tick += e.deltaTime;
          if (typeof e.channel === "number" ? e.channel !== canal : !DE_TOUS.has(e.type) && porteur !== canal) continue;
          gardes.push({ ...e, deltaTime: tick - avant });
          avant = tick;
        }
        return gardes;
      }),
    } as never)),
  }));
}

/** Ce qu'une passe a rendu, et le canal du fichier de départ dont elle est partie. */
export interface PasseDeCanal {
  octets: Uint8Array;
  canal: number;
}

export interface CanauxReunis {
  octets: Uint8Array;
  notes: number;
  duree: number;
  /** Les rangs des passes qui ne portent aucune note : leur canal n'est pas dans le fichier. */
  vides: number[];
  /** Vrai quand deux passes jouent sur un même canal, celui de la batterie mis à part. */
  partages: boolean;
}

const canauxQuiJouent = (tour: Tour) => new Set(tour.pistes.flat().filter(estOuverture).map((e) => e.channel ?? 0));

/**
 * Réunit les passes à l'instant zéro : une piste pour ce qui n'est d'aucun canal, puis celles de chaque
 * passe, les deux mains d'un piano restant ainsi sur leurs deux pistes. Rend `null` quand aucune n'a de
 * note ; lève `RefusDeTour` quand l'une ne se lit pas.
 *
 * EN « AUTOMATIQUE », CHAQUE PASSE REVIENT SUR SON CANAL. Beaucoup de composants écrivent sur le canal 1 ce
 * qu'ils recalculent : quatre passes y partageraient un instrument. Une passe qui tient sur un canal reprend
 * donc celui dont elle est partie ; si elle joue au canal 10, elle y reste, car c'est de la batterie ; si
 * elle en occupe plusieurs, c'est un arrangement, et elle les garde.
 *
 * LE TEMPS EST CELUI DE LA PREMIÈRE PASSE QUI JOUE, changements de tempo compris. Les autres y posent leurs
 * événements à la même seconde, ce qui ne change pas un tick quand elles ont gardé leur tempo.
 */
export function reunirCanaux(passes: readonly PasseDeCanal[], canaux: CanauxDesTours): CanauxReunis | null {
  const tours = passes.map((p, rang) => lireTour(p.octets, rang));
  const joues = tours.map(canauxQuiJouent);
  const iRef = joues.findIndex((s) => s.size > 0);
  if (iRef < 0) return null;
  const reference = tours[iRef];
  const carte = carteDesTempos(reference.pistes, reference.resolution);

  const commune: EvenementTick[] = [];
  const pistes: EvenementTick[][] = [commune];
  const dejaDits = new Set<string>();
  const pris = new Set<number>();
  let fin = 0, partages = false;

  for (const [rang, tour] of tours.entries()) {
    const sienne = carteDesTempos(tour.pistes, tour.resolution);
    const ici = (tick: number) => Math.max(0, Math.round(carte.versTick(sienne.versSec(tick))));
    const siens = joues[rang];
    const [seul] = siens;
    const vers = canaux === "automatique" && siens.size === 1 && seul !== CANAL_BATTERIE ? passes[rang].canal : null;
    for (const lue of tour.pistes) {
      const piste: EvenementTick[] = [];
      const jouee = lue.some((e) => typeof e.channel === "number");
      for (const e of lue) {
        const evt = { ...e, tick: ici(e.tick) };
        if (typeof e.channel === "number") {
          // UNE PASSE DÉPLACÉE N'EMMÈNE QUE SON CANAL : un réglage posé sur un autre ne fait rien entendre
          // d'elle, et changerait l'instrument d'une autre passe.
          if (vers === null) piste.push(evt);
          else if (e.channel === seul) piste.push({ ...evt, channel: vers });
        } else if (DU_TEMPS.has(e.type)) {
          if (rang === iRef) commune.push(evt);
        } else if (DE_TOUS.has(e.type)) {
          const cle = JSON.stringify(evt);
          if (!dejaDits.has(cle)) { dejaDits.add(cle); commune.push(evt); }
        } else {
          (jouee ? piste : commune).push(evt);
        }
      }
      if (siens.size > 0 && piste.length > 0) pistes.push(piste);
    }
    if (siens.size === 0) continue;
    fin = Math.max(fin, ici(tour.fin));
    for (const c of vers === null ? siens : [vers]) {
      // LA BATTERIE SE PARTAGE SANS DOMMAGE : chaque note y est un son, et non une hauteur d'un instrument.
      if (c !== CANAL_BATTERIE && pris.has(c)) partages = true;
      pris.add(c);
    }
  }
  const { octets, notes, duree } = ecrirePistes(pistes.filter((p) => p.length > 0), fin, reference.resolution);
  return { octets, notes, duree, vides: [...joues.keys()].filter((i) => joues[i].size === 0), partages };
}

// plugins/reglages-de-la-salle.ts — Les trois réglages de la salle des synthés qui rendent un MIDI :
// « Réverbe », « Taille de la salle » et « Durée de la réverbe ».
//
// Lot 2 du plan du mélangeur MIDI, sur les décisions 2 et 4 de Fabien du 2026-12-03 : la salle se règle
// sur chaque nœud qui rend le son, et la « Réverbe » du nœud est l'envoi de départ de chaque canal,
// qu'un CC 91 du fichier remplace. Le synthé soustractif, la batterie synthétisée et « FM à six
// opérateurs » les déclarent par `reglagesDeLaSalle` et les lisent par `lireSalle`. Le calcul de la
// salle est dans `audio/reverbe-de-bus.ts`.

import { lecteurDe, reglagePartage, type ContexteQuiDeclare } from "./fiche";
import type { Salle } from "../audio/reverbe-de-bus";

/** Les noms des trois réglages, dans l'ordre de l'inspecteur. */
export const NOMS_DE_LA_SALLE = ["Réverbe", "Taille de la salle", "Durée de la réverbe"] as const;
type NomDeLaSalle = (typeof NOMS_DE_LA_SALLE)[number];

/** L'entrée dont les trois réglages dépendent : ils ne paraissent que lorsqu'elle est branchée. */
export interface EntreeDeLaSalle {
  port: number;
  nom: string;
  nomEn: string;
}

/**
 * Les trois réglages. `envoi` documente la « Réverbe » : les canaux qu'elle envoie diffèrent d'un nœud
 * à l'autre. Avec `entree`, ils ne paraissent que lorsque cette entrée est branchée, et le disent.
 */
export function reglagesDeLaSalle(envoi: { doc: string; docEn: string }, entree?: EntreeDeLaSalle) {
  const branche = entree ? { port: entree.port } : {};
  const fr = entree ? ` Ne paraît que lorsque l'entrée « ${entree.nom} » est branchée.` : "";
  const en = entree ? ` Appears only when the « ${entree.nomEn} » input is connected.` : "";
  return [
    reglagePartage({ nom: "Réverbe", nomEn: "Reverb", type: "curseur", plage: [0, 100], pas: 1, defaut: 0, unite: "%",
      doc: envoi.doc + fr, docEn: envoi.docEn + en, ...branche }),
    reglagePartage({ nom: "Taille de la salle", nomEn: "Room size", type: "curseur", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
      doc: `Taille de la salle : les retards de son réseau, de 23 à 79 ms à 50 %, doublés à 100 %, réduits de moitié à 0 %. Sans effet quand aucun canal n'envoie rien.${fr}`,
      docEn: `Size of the room: the delays of its network, 23 to 79 ms at 50 %, doubled at 100 %, halved at 0 %. No effect when no channel sends anything.${en}`,
      ...branche }),
    reglagePartage({ nom: "Durée de la réverbe", nomEn: "Reverb time", type: "curseur", plage: [0.1, 10], pas: 0.1, defaut: 2, unite: "s",
      doc: `Temps que met la réverbe à perdre 60 dB dans le grave ; l'aigu s'éteint en 0,35 fois ce temps. Sans effet quand aucun canal n'envoie rien.${fr}`,
      docEn: `Time the reverb takes to lose 60 dB in the low range; the high range dies away in 0.35 times this time. No effect when no channel sends anything.${en}`,
      ...branche }),
  ] as const;
}

/** La salle que le nœud règle. */
export function lireSalle<N extends string>(ctx: ContexteQuiDeclare<N, NomDeLaSalle>): Salle {
  const lu = lecteurDe<NomDeLaSalle>(ctx);
  return {
    reverbe: lu.paramNombre("Réverbe", 0),
    taille: lu.paramNombre("Taille de la salle", 50),
    duree: lu.paramNombre("Durée de la réverbe", 2),
  };
}

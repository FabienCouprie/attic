// audio/zones.ts — Lire, fusionner et compléter une liste de zones `{ debut, duree }`.
//
// POURQUOI CE MODULE EXISTE. Ces trois fonctions vivaient dans `plugins/montage.ts`, privées au
// fichier, et servaient au seul « Extraire zones (sélecteur) ». « Extraire zones MIDI (sélecteur) »
// lit la même forme de zones, et le sous-type `zones` du flux de contrôle promet que les deux se
// branchent sur la même sortie : une seule lecture de cette forme, et non deux qui vieilliraient
// chacune de son côté. Décision de Fabien du 2026-12-12 (D9b de l'étude). Les corps sont ceux de
// `montage.ts`, recopiés sans retouche de calcul : seuls les types ont été nommés.
//
// LES FONCTIONS IGNORENT L'UNITÉ. Une zone est un début et une durée, en secondes pour l'audio ; le
// MIDI les passe en ticks avant de les fusionner. Rien ici ne suppose l'une ou l'autre.
//
// `fusionnerZones` REND DES ZONES NEUVES, et ne touche pas à celles qu'elle reçoit. Elle écrivait dans la
// première de chaque groupe, comme `montage.ts` avant elle, relevé le 2026-12-12 : ces zones sont celles
// d'un autre nœud, et tout ce qui était branché sur le même sélecteur lisait ensuite une zone agrandie.
// Corrigé par la revue du 2026-12-24.

import type { Zone } from "./dosage";

/** Les zones bien formées d'une valeur reçue : un tableau d'objets à `debut` et `duree` numériques. */
export function zonesValides(z: unknown): Zone[] {
  return (Array.isArray(z) ? z : []).filter((x: any): x is Zone => x && typeof x.debut === "number" && typeof x.duree === "number");
}

/** Les zones triées par début, celles qui se touchent ou se recouvrent réunies en une. */
export function fusionnerZones(zones: Zone[]): Zone[] {
  if (zones.length === 0) return [];
  const tri = zones.map((z) => ({ ...z })).sort((a, b) => a.debut - b.debut);
  const res = [tri[0]];
  for (let i = 1; i < tri.length; i++) {
    const last = res[res.length - 1];
    const cur = tri[i];
    if (cur.debut <= last.debut + last.duree) {
      last.duree = Math.max(last.debut + last.duree, cur.debut + cur.duree) - last.debut;
    } else {
      res.push(cur);
    }
  }
  return res;
}

/** Ce qui reste entre zéro et `dureeTotale` hors des zones, qu'on attend triées et fusionnées. */
export function complementZones(zones: Zone[], dureeTotale: number): Zone[] {
  if (zones.length === 0) return [{ debut: 0, duree: dureeTotale }];
  const res: Zone[] = [];
  let fin = 0;
  for (const z of zones) {
    if (z.debut > fin) res.push({ debut: fin, duree: z.debut - fin });
    fin = Math.max(fin, z.debut + z.duree);
  }
  if (fin < dureeTotale) res.push({ debut: fin, duree: dureeTotale - fin });
  return res;
}

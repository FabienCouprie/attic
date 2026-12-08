// audio/sf2-fusion-dossier.ts — Le rang de chaque preset d'un dossier de SoundFont, avant de les réunir.
//
// LA DEMANDE DE FABIEN, 2026-12-08 : un dossier de SoundFont, ses sous-dossiers compris, réuni en une
// seule. Le relevé du dossier de validation l'a rendu nécessaire : 160 fichiers, 387 presets, tous en
// banque 0 sur 108 programmes seulement. La règle des deux entrées (« le premier l'emporte ») y
// perdrait 279 presets.
//
// SES QUATRE RÈGLES, décidées le même jour. Un rang est déjà pris quand un fichier PRÉCÉDENT, dans
// l'ordre des chemins, porte un preset à cette banque et ce programme ; deux presets d'un même fichier
// au même rang restent tels que le fichier les a posés, quelle que soit la règle.
//
//  · « banque » : le fichier dont un rang est pris passe entier dans la première banque où tous ses
//    rangs mélodiques sont libres, chaque preset gardant son programme : ses presets restent ensemble,
//    à la même distance les uns des autres. Les banques mélodiques sont 0 à 127, celles qu'un fichier
//    MIDI écrit par Attic désigne ; la banque 128 est celle des percussions. Quand aucune banque ne
//    reçoit le fichier entier, ses presets dont le rang est pris sont déplacés un à un, comme sous
//    « preset ».
//  · « preset » : seul le preset dont le rang est pris est déplacé, au premier rang libre, banque par
//    banque et programme par programme. Les rangs libres du fichier sont réservés d'abord, si bien
//    qu'un preset déplacé ne prend pas la place d'un autre preset de son fichier.
//  · « premier » : le preset dont le rang est pris est écarté, et le relevé nomme le fichier qui le
//    tenait.
//  · « refuser » : un seul rang pris fait refuser la fusion, et le relevé nomme les rangs.
//
// UN KIT (banque 128 et au-delà) NE CHANGE JAMAIS DE BANQUE : le canal 10 le cherche dans la sienne.
// Pris, il passe au premier programme libre de sa banque, sous « banque » comme sous « preset ».
//
// UN PRESET QUI NE TROUVE AUCUN RANG LIBRE est écarté, et le relevé le dit : il faudrait pour cela
// seize mille trois cent quatre-vingt-quatre presets mélodiques, ou cent vingt-huit kits d'une banque.

import type { RangSF2 } from "./sf2-fusion-octets";

export type RegleDuDossier = "banque" | "preset" | "premier" | "refuser";

/** Un preset tel qu'un fichier le porte : son rang et son nom. */
export interface PresetLu { banque: number; programme: number; nom: string }

/** Un preset déplacé : son fichier, sa place dans ce fichier, son nom, et ses deux rangs. */
export interface PresetDeplace { fichier: number; index: number; nom: string; de: RangSF2; vers: RangSF2 }

/** Un preset écarté : son fichier, sa place, son nom, son rang, et le fichier qui tenait ce rang (null : aucun rang libre). */
export interface PresetEcarte { fichier: number; index: number; nom: string; rang: RangSF2; par: number | null }

export interface PlanDuDossier {
  /** Par fichier, les places des presets écartés et le rang neuf des presets déplacés. */
  parts: Array<{ retires: Set<number>; deplaces: Map<number, RangSF2> }>;
  deplaces: PresetDeplace[];
  ecartes: PresetEcarte[];
  /** Sous « refuser », les rangs pris, écrits `banque.programme` ; vide sinon. */
  doublons: string[];
}

/** La banque des percussions : un kit y vit, et ne la quitte pas. */
export const BANQUE_PERCUSSIONS = 128;
const DERNIERE_MELODIQUE = 127, DERNIER_PROGRAMME = 127;

const cle = (r: RangSF2) => `${r.banque}.${r.programme}`;
const rangDe = (p: PresetLu): RangSF2 => ({ banque: p.banque, programme: p.programme });
const estKit = (r: RangSF2) => r.banque >= BANQUE_PERCUSSIONS;

/** Le premier rang libre : dans sa banque pour un kit, dans les banques mélodiques sinon. */
function premierLibre(r: RangSF2, pris: ReadonlySet<string>): RangSF2 | null {
  const banques = estKit(r) ? [r.banque] : Array.from({ length: DERNIERE_MELODIQUE + 1 }, (_, b) => b);
  for (const banque of banques) {
    for (let programme = 0; programme <= DERNIER_PROGRAMME; programme++) {
      if (!pris.has(cle({ banque, programme }))) return { banque, programme };
    }
  }
  return null;
}

/** Le plus petit décalage de banque qui pose tous les presets mélodiques sur des rangs libres, ou null. */
function decalageDeBanque(melodiques: readonly RangSF2[], pris: ReadonlySet<string>): number | null {
  const haute = Math.max(...melodiques.map((r) => r.banque));
  for (let d = 1; haute + d <= DERNIERE_MELODIQUE; d++) {
    if (melodiques.every((r) => !pris.has(cle({ banque: r.banque + d, programme: r.programme })))) return d;
  }
  return null;
}

/** Le rang de chaque preset de chaque fichier, dans l'ordre des fichiers, selon la règle. */
export function planifierRangs(fichiers: ReadonlyArray<readonly PresetLu[]>, regle: RegleDuDossier): PlanDuDossier {
  const plan: PlanDuDossier = { parts: fichiers.map(() => ({ retires: new Set(), deplaces: new Map() })), deplaces: [], ecartes: [], doublons: [] };
  const porteur = new Map<string, number>();
  fichiers.forEach((presets, f) => {
    const part = plan.parts[f];
    const enConflit = presets.map((p) => porteur.has(cle(p)));
    const ecarter = (i: number, par: number | null) => {
      part.retires.add(i);
      plan.ecartes.push({ fichier: f, index: i, nom: presets[i].nom, rang: rangDe(presets[i]), par });
    };
    const deplacer = (i: number, vers: RangSF2) => {
      part.deplaces.set(i, vers);
      plan.deplaces.push({ fichier: f, index: i, nom: presets[i].nom, de: rangDe(presets[i]), vers });
    };
    // Un fichier dont aucun rang n'est pris traverse chaque branche sans rien y changer.
    if (regle === "refuser") {
      for (const [i, p] of presets.entries()) if (enConflit[i] && !plan.doublons.includes(cle(p))) plan.doublons.push(cle(p));
    } else if (regle === "premier") {
      for (const [i, p] of presets.entries()) if (enConflit[i]) ecarter(i, porteur.get(cle(p))!);
    } else {
      const pris = new Set(porteur.keys());
      const melodiques = presets.filter((p) => !estKit(p));
      const conflitMelodique = presets.some((p, i) => enConflit[i] && !estKit(p));
      const d = regle === "banque" && conflitMelodique ? decalageDeBanque(melodiques, pris) : null;
      // Ce qui reste en place, ou change de banque avec tout le fichier, est posé d'abord : un preset
      // déplacé un à un ne prend ensuite la place d'aucun autre de son fichier.
      const pose = presets.map((p, i) => (d !== null && !estKit(p)) || !enConflit[i]);
      for (const [i, p] of presets.entries()) {
        if (!pose[i]) continue;
        if (d !== null && !estKit(p)) {
          const vers = { banque: p.banque + d, programme: p.programme };
          deplacer(i, vers);
          pris.add(cle(vers));
        } else pris.add(cle(p));
      }
      for (const [i, p] of presets.entries()) {
        if (pose[i]) continue;
        const vers = premierLibre(p, pris);
        if (vers) {
          deplacer(i, vers);
          pris.add(cle(vers));
        } else ecarter(i, null);
      }
    }
    // Les rangs que ce fichier tient désormais, à leur place finale.
    for (const [i, p] of presets.entries()) {
      if (part.retires.has(i)) continue;
      const k = cle(part.deplaces.get(i) ?? p);
      if (!porteur.has(k)) porteur.set(k, f);
    }
  });
  return plan;
}

/** Le rang final et le nom de chaque preset retenu, dans l'ordre où la fusion les écrit. */
export function rangsAttendus(fichiers: ReadonlyArray<readonly PresetLu[]>, plan: PlanDuDossier): PresetLu[] {
  return fichiers.flatMap((presets, f) => presets.flatMap((p, i) =>
    plan.parts[f].retires.has(i) ? [] : [{ ...(plan.parts[f].deplaces.get(i) ?? rangDe(p)), nom: p.nom }]));
}

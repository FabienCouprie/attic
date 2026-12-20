// plugins/fin-de-passes.ts — Ce que fait, à chaque passe, une fin de boucle par voix, par canal ou par créneau.
//
// CES FINS ONT LE MÊME DÉROULÉ (2026-12-19) : déposer ce que la passe a rendu, laisser passer le morceau tant
// que la boucle tourne, réunir à la dernière. Seule la réunion change, avec le type.
//
// UNE PASSE SANS RÉSULTAT NE PERD PAS LES AUTRES. Le moteur ne lance pas un nœud dont une entrée a échoué :
// quand c'était la dernière passe, la fin n'avait plus de tour où réunir, et les passes réussies étaient
// perdues avec elle. Ces fins portent `recoitLesEchecs` : elles réunissent le reste, et nomment la passe.

import { boucleDeLaFin, finAttend, recolterPour, recoltesDe } from "./boucleSequencesGlobal";
import type { ValeurAudio } from "../audio/types-domaine";
import { RefusDeTour } from "../audio/boucle-midi-assemblage";

/** Une passe qui a rendu quelque chose, et le morceau dont elle est partie. */
export interface PasseRecoltee<M, R> {
  rang: number;
  morceau: M;
  rendu: R;
}

interface Rendu { valeurs: ValeurAudio[]; message: string; erreur?: boolean }

export interface DemandeDeFin<M, R extends ValeurAudio> {
  noeudId: string;
  en: boolean;
  /** Ce que la passe a rendu, ou `null` quand l'entrée est vide ou d'un autre type. */
  rendu: R | null;
  /** Le nom de ce que la boucle parcourt, au singulier et au pluriel, dans la langue de l'interface. */
  mot: readonly [string, string];
  /** Ce qui désigne un morceau dans le message : « canal 10 », « créneau 2 ». */
  nommer: (rang: number, morceau: M) => string;
  /**
   * Vrai pour une fin qui ne dit une passe vide que si une autre a échoué. Les deux fins de séquence ont
   * toujours laissé se retirer sans un mot la voix ou le créneau que la chaîne a vidé : sans échec, leur
   * message reste celui d'avant.
   */
  videsTus?: boolean;
  /**
   * Vrai pour une fin qui réunit dès son dernier morceau, et recommence à chaque tour de la boucle qu'elle
   * contient. Les deux fins de séquence l'ont toujours fait, et ce que leur aval montre entre deux tours en
   * dépend : `journal-de-passe.spec.ts` l'a vu (2026-12-20). Réunir des notes ne coûte rien, au contraire d'un son.
   */
  sansAttendreLeDedans?: boolean;
  /**
   * Réunit les passes récoltées : la valeur et ce que le message en dit, ou `null` quand aucune ne joue.
   * `vides` sont les rangs des passes qui ont rendu quelque chose sans rien à jouer. `echec` dit qu'une passe
   * au moins n'a rien rendu.
   */
  reunir: (passes: PasseRecoltee<M, R>[], echec: boolean) => Promise<{ valeur: R; detail: string; reunies: number; vides: number[] } | null>;
}

/** Dépose ce que la passe a rendu, et rend le morceau ou la réunion. */
export async function finirLaPasse<M, R extends ValeurAudio>(d: DemandeDeFin<M, R>): Promise<Rendu> {
  const { en, rendu } = d;
  // LE VIDE SE DÉPOSE AUSSI : une passe qui échoue ne doit pas laisser le résultat d'un tour précédent.
  recolterPour(d.noeudId, rendu);
  const b = boucleDeLaFin(d.noeudId);
  if (!b) {
    // HORS D'UNE BOUCLE, la fin laisse passer ce qu'elle reçoit : mieux vaut une valeur intacte qu'un nœud
    // muet dont la cause se chercherait en aval.
    return rendu === null
      ? { valeurs: [null], erreur: true, message: en ? "Nothing on the input." : "Rien sur l'entrée." }
      : { valeurs: [rendu], message: en ? "no loop open, passed through" : "aucune boucle ouverte, laissé tel quel" };
  }
  if (finAttend(d.noeudId, !d.sansAttendreLeDedans)) {
    const passe = `${en ? "pass" : "passe"} ${b.index + 1}/${b.morceaux.length}`;
    return rendu === null
      ? { valeurs: [null], erreur: true, message: `${passe} · ${en ? "nothing received" : "rien reçu"}` }
      : { valeurs: [rendu], message: passe };
  }

  const faites = Array.from({ length: Math.min(b.index + 1, b.morceaux.length) }, (_, rang) => rang);
  const recoltes = recoltesDe(d.noeudId);
  const recoltees = faites.flatMap((rang) => {
    const r = (recoltes[rang] ?? null) as R | null;
    return r === null ? [] : [{ rang, morceau: b.morceaux[rang] as M, rendu: r }];
  });
  const manquees = faites.filter((rang) => !recoltees.some((p) => p.rang === rang));
  let r: Awaited<ReturnType<typeof d.reunir>>;
  try {
    r = recoltees.length > 0 ? await d.reunir(recoltees, manquees.length > 0) : null;
  } catch (e) {
    if (!(e instanceof RefusDeTour)) throw e;
    const n = (recoltees[e.rang]?.rang ?? e.rang) + 1;
    return {
      valeurs: [null], erreur: true,
      message: e.raison === "illisible"
        ? (en ? `The MIDI of pass ${n} cannot be read.` : `Le MIDI de la passe ${n} ne se lit pas.`)
        : (en ? `The MIDI of pass ${n} counts its time in SMPTE frames, which is not read.` : `Le MIDI de la passe ${n} compte son temps en images SMPTE, qui ne se lisent pas.`),
    };
  }
  if (!r) return { valeurs: [null], erreur: true, message: en ? "Every pass came back empty." : "Toutes les passes sont revenues vides." };

  const tus = d.videsTus && manquees.length === 0 ? r.vides.length : 0;
  const vides = tus > 0 ? [] : r.vides.map((i) => recoltees[i].rang);
  const dire = (rangs: number[], quoi: string) =>
    (rangs.length > 0 ? ` · ${quoi}${en ? ":" : " :"} ${rangs.map((rang) => d.nommer(rang, b.morceaux[rang] as M)).join(", ")}` : "");
  // LE NOMBRE DEMANDÉ SE DIT QUAND IL N'EST PAS ATTEINT, que des passes manquent ou que la borne totale ait coupé.
  const sur = r.reunies + tus < b.morceaux.length ? `/${b.morceaux.length}` : "";
  return {
    valeurs: [r.valeur],
    message: `${r.reunies}${sur} ${d.mot[r.reunies > 1 || sur ? 1 : 0]} · ${r.detail}`
      + dire(vides, en ? "nothing to play" : "rien à jouer") + dire(manquees, en ? "no result" : "sans résultat"),
  };
}

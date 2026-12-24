// plugins/lot-rassemblement.ts — Ce que fait, à chaque passe d'un lot, une fin qui rassemble tout en un fichier.
//
// LA CONDUITE EST LA MÊME POUR LES TROIS TYPES : un nom de travail jusqu'à la fin du lot, un journal
// ligne par passe, les passes manquées nommées, un arrêt qui ne laisse pas passer un fichier incomplet
// pour un fichier fini. Ce qui change est la façon d'ajouter un résultat au fichier, que chaque type
// donne par un `Rassembleur` : le son s'ajoute au bout du fichier (`lot-un-fichier.ts`), un fichier MIDI
// ou une partition se réécrit entier (`lot-reecriture.ts`). Sorti de la fin audio le 2026-12-19.
//
// CE QUE LE LOT GARDE POUR LUI, d'une passe à l'autre : le chemin, l'écriture en cours et son journal.
// Dans `etatsDesFins` du lot, sous l'identifiant du nœud : deux fins de ce genre dans un même graphe
// écrivent deux fichiers distincts.
//
// LE FICHIER S'ÉCRIT SOUS UN NOM DE TRAVAIL (D72-A, D73-A, décisions de Fabien du 2026-12-14). Mesuré
// avant : Attic tuée, ou sa page abattue, à 10 passes sur 30 laissait sous le nom final un WAV à
// l'en-tête valide de 10 passes, sans un mot, et « Écraser » perdait l'ancien fichier dès la première
// passe. Le lot s'ouvre donc au processus principal (`electron/lots-en-cours.cjs`), qui choisit le nom de
// travail, l'inscrit et le suit passe après passe ; il le renomme sur la cible à la dernière passe, ou
// à la sortie du lot quand la dernière passe n'atteint pas ce nœud (`aLaFin` du lot). Un lot coupé
// reste sous le nom de travail, et le principal le dit.
//
// UNE PASSE COUPÉE PAR UN RÉGLAGE REVIENT (`lot-fin.ts`). Si elle avait déjà joint son résultat, il reste : un son
// déjà au milieu du fichier ne se retire pas, et ce rang garde le réglage d'avant, comme ceux qui le précèdent.

import { traduire } from "../i18n";
import { apresLEcriture, attenteDeLaFin, estLeDossierDEntree } from "./lot-fin";
import { assainirNomFichier, joindre, type LotCourant } from "./lotGlobal";

/** Les appels du pont dont une fin a besoin. Chacun rend une valeur fausse sur un refus. */
export interface PontDuRassemblement {
  ecrireFichier: (chemin: string, donnees: Uint8Array) => Promise<unknown>;
  lireDossier: (chemin: string, options?: { extensions?: string[] }) => Promise<readonly { nom: string }[] | null>;
  /** Le lot ouvert au principal, et le fichier de travail qu'il a choisi pour `cible`. */
  ouvrirLot: (cible: string, total: number) => Promise<{ id: string; travail: string } | null>;
  avancerLot: (id: string, passes: number) => Promise<unknown>;
  /** « acheve » (renommé sur la cible), « tenu » (le renommage refusé), « arrete » ou « vide ». */
  cloreLot: (id: string, achever: boolean) => Promise<{ etat: string } | null>;
}

/** Ce qu'un résultat joint donne à dire, ou pourquoi il ne l'est pas ; `arret` quand plus rien ne se joindra. */
export type Jonction = { detail: string; resume: string } | { refus: string; arret?: boolean };

/** La façon d'ajouter des résultats d'un type à un fichier. */
export interface Rassembleur<T> {
  joindre: (valeur: T) => Promise<Jonction>;
  /** Le fichier de travail porte-t-il tout ce qui a été joint ? Absent : toujours. */
  aJour?: () => boolean;
  /** Écrit ce qui attend encore. Lève sur un refus. */
  vider?: () => Promise<void>;
  /** Ce que la réunion a changé aux résultats, à dire une fois à la fin. */
  remarque?: () => string | null;
}

/** Ce que l'exécuteur a lu, et ce qu'il fournit. */
export interface DemandeDeRassemblement<T, P extends PontDuRassemblement = PontDuRassemblement> {
  lot: LotCourant | null;
  noeudId: string;
  /** Celui de la passe : voir `apresLEcriture`. */
  signal?: AbortSignal;
  /** Ce que l'entrée porte, ou `null` quand elle ne porte rien de son type. */
  valeur: T | null;
  /** L'entrée vient d'un nœud en erreur : la fiche porte `recoitLesEchecs`, et la passe a échoué en amont. */
  echecEnAmont: boolean;
  dossier: string;
  nom: string;
  /** Sans son point. */
  extension: string;
  ecraser: boolean;
  en: boolean;
  api: Partial<P> | undefined;
  /** Vrai quand le pont porte tout ce que le rassembleur appelle. */
  pontComplet: (api: Partial<P>) => api is P;
  /** L'écriture commence : au premier résultat joint, vers le fichier de travail. */
  commencer: (valeur: T, chemin: string, api: P) => Rassembleur<T>;
}

interface Etat<T> {
  /** Le fichier de travail, où les passes s'écrivent. */
  chemin: string;
  /** Le fichier qu'il devient à la fin du lot. */
  cible: string;
  /** Le lot au principal, ou `null` tant qu'il n'est pas ouvert. */
  lotId: string | null;
  clos: boolean;
  rassembleur: Rassembleur<T> | null;
  journal: string[];
  /** Le rang de la dernière passe vue, pour nommer celles qui ne sont pas arrivées jusqu'ici. */
  dernierIndex: number;
  /** Vrai quand cette passe-là est au fichier. Sinon, rejouée, elle peut encore y entrer. */
  jointe: boolean;
  /** Pourquoi plus rien ne se joint : une fois posé, les passes suivantes le redisent sans écrire. */
  arret: string | null;
}

/** Les appels que toute fin de ce genre emploie. */
export const pontDuRassemblement = (api: Partial<PontDuRassemblement>): api is PontDuRassemblement =>
  !!(api.ecrireFichier && api.lireDossier && api.ouvrirLot && api.avancerLot && api.cloreLot);

/** Une durée en heures, minutes et secondes, sans les heures quand il n'y en a pas. */
export function dureeLisible(secondes: number): string {
  const s = Math.max(0, secondes);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const reste = (s % 60).toFixed(1).padStart(4, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${reste}` : `${m}:${reste}`;
}

const nomDe = (c: string) => c.slice(Math.max(c.lastIndexOf("\\"), c.lastIndexOf("/")) + 1);
const texteDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Une passe du lot : joindre le résultat au fichier, ou dire pourquoi il ne l'est pas. */
export async function rassemblerEnUnFichier<T, P extends PontDuRassemblement = PontDuRassemblement>(
  d: DemandeDeRassemblement<T, P>,
): Promise<{ valeurs: [string | null]; message: string }> {
  const { lot, en } = d;
  if (!lot) return { valeurs: [null], message: en ? "No batch running." : "Aucun lot en cours." };

  let etat = lot.etatsDesFins.get(d.noeudId) as Etat<T> | undefined;
  if (!etat) {
    etat = { chemin: "", cible: "", lotId: null, clos: false, rassembleur: null, journal: [], dernierIndex: -1, jointe: false, arret: null };
    lot.etatsDesFins.set(d.noeudId, etat);
  }
  const e = etat;
  // LUE TOUT DE SUITE, et non après l'écriture d'avant : l'état des boucles est celui de l'instant.
  const attente = attenteDeLaFin(d.noeudId, `${lot.index + 1}/${lot.fichiers.length}`);
  return apresLEcriture(e, d.signal, () => joindreLaPasse(d, lot, e, attente));
}

/** Le travail d'une passe, seule à toucher l'état de cette fin. */
async function joindreLaPasse<T, P extends PontDuRassemblement>(
  d: DemandeDeRassemblement<T, P>, lot: LotCourant, e: Etat<T>, attente: string | null,
): Promise<{ valeurs: [string | null]; message: string }> {
  const { en } = d;
  const total = lot.fichiers.length;
  const rang = (i: number) => `${i + 1}/${total}`;
  const ligne = (i: number, texte: string) => `  ${rang(i).padStart(7)}  ${texte}`;
  const rendre = (message: string) => ({ valeurs: [e.journal.join("\n")] as [string], message });

  // UNE PASSE NE SE JOINT QU'UNE FOIS, la passe rejouée comprise, et c'est la dernière de la boucle
  // intérieure qui porte le résultat entier : voir `attenteDeLaFin`. CELLE QUI N'AVAIT PAS PU Y ENTRER Y ENTRE,
  // rejouée : c'est souvent le réglage fautif qu'on vient de corriger. La ligne qui disait son échec s'en va,
  // et elle est la dernière du journal, le fichier n'étant pas clos.
  const rejouee = lot.index === e.dernierIndex && !e.jointe;
  if (lot.index <= e.dernierIndex && (!rejouee || e.clos)) {
    const pourquoi = rejouee
      ? (en ? "the file is already finished, without this pass" : "le fichier est déjà fini, sans cette passe")
      : (en ? "pass already joined" : "passe déjà jointe");
    return rendre(`${rang(lot.index)}\n${pourquoi}`);
  }
  if (attente) return rendre(attente);
  if (rejouee) e.journal.pop();

  // UNE PASSE EN ÉCHEC EN AMONT ARRIVE ICI, la fiche portant `recoitLesEchecs` : un fichier illisible,
  // ou un composant en échec entre le début et cette fin. Elle se nomme à son rang, plus bas, et le
  // journal reste affiché quand c'est la dernière. Une passe où cette fin n'a pas tourné du tout se
  // lit encore à la suivante, par l'écart des rangs.
  const enAmont = en ? "not joined: the pass failed upstream" : "non joint : la passe a échoué en amont";
  for (let i = e.dernierIndex + 1; i < lot.index; i++) {
    e.journal.push(ligne(i, `${lot.fichiers[i]?.nom ?? "?"}  — ${enAmont}`));
  }
  e.dernierIndex = lot.index;
  e.jointe = false;

  const fichier = lot.fichiers[lot.index];
  // LA FIN DU LOT : le principal renomme le fichier de travail sur la cible, ou le laisse sous son nom.
  // Ce qui n'était pas encore écrit l'est d'abord, sur un lot arrêté aussi : le fichier laissé porte
  // alors tout ce qui a été joint.
  const clore = async (achever: boolean): Promise<string | null> => {
    if (!e.lotId || e.clos) return null;
    e.clos = true;
    if (!e.arret) {
      try {
        await e.rassembleur?.vider?.();
      } catch (err: unknown) {
        e.arret = texteDe(err);
        e.journal.push(`  ${e.arret}`);
      }
    }
    if (e.rassembleur?.aJour?.() !== false) await Promise.resolve(d.api?.avancerLot?.(e.lotId, e.dernierIndex + 1)).catch(() => null);
    const r = await Promise.resolve(d.api?.cloreLot?.(e.lotId, achever && !e.arret)).catch(() => null);
    return r?.etat ?? null;
  };
  // Ce que le journal du nœud dit d'une fin où le fichier ne prend pas son nom.
  const direLaFin = (etatFinal: string | null): string | null => {
    const travail = nomDe(e.chemin);
    const cible = nomDe(e.cible);
    if (etatFinal === "acheve" || etatFinal === "vide") return null;
    if (etatFinal === "arrete") {
      return en ? `the file is not finished: what was written stays in ${travail}; ${cible} was not touched`
        : `le fichier n'est pas fini : ce qui est écrit reste dans ${travail} ; ${cible} n'a pas été touché`;
    }
    return en ? `the result could not take the name ${cible} (open in another program?): it stays in ${travail}`
      : `le résultat n'a pas pu prendre le nom ${cible} (ouvert dans un autre programme ?) : il reste dans ${travail}`;
  };
  // APRÈS CHAQUE PASSE, jointe ou non : le principal la compte, et la dernière clôt le lot. Un fichier
  // arrêté en route (`e.arret`) ne prend pas son nom : il lui manque des passes. Une passe dont le
  // résultat n'est pas encore au fichier ne se compte pas : un arrêt d'Attic dirait faites des passes
  // que le fichier laissé ne porte pas.
  const terminer = async (composer: (nom: string) => string) => {
    let nom = nomDe(e.chemin);
    const dits: string[] = [];
    if (lot.index === total - 1 && e.lotId && !e.clos) {
      const etatFinal = await clore(true);
      if (etatFinal === "acheve") nom = nomDe(e.cible);
      for (const dit of [e.rassembleur?.remarque?.() ?? null, direLaFin(etatFinal)]) {
        if (dit) { e.journal.push(`  ${dit}`); dits.push(dit); }
      }
    } else if (e.lotId && !e.clos && e.rassembleur?.aJour?.() !== false) {
      await Promise.resolve(d.api?.avancerLot?.(e.lotId, lot.index + 1)).catch(() => null);
    }
    return rendre([composer(nom), ...dits].join("\n"));
  };
  const echouer = (raison: string) => {
    e.journal.push(ligne(lot.index, `${fichier?.nom ?? "?"}  — ${raison}`));
    return terminer(() => `${rang(lot.index)}\n${raison}`);
  };
  if (d.echecEnAmont) return echouer(enAmont);
  if (e.arret) return echouer(e.arret);

  const dossier = d.dossier.trim();
  const saisi = assainirNomFichier(d.nom);
  const finDuNom = `.${d.extension}`;
  const base = saisi.toLowerCase().endsWith(finDuNom) ? saisi.slice(0, -finDuNom.length) : saisi;
  const api = d.api;
  if (!dossier) return echouer(en ? "output folder not set" : "dossier de sortie non réglé");
  if (!base) return echouer(en ? "file name empty" : "nom de fichier vide");
  if (!fichier) return echouer(en ? "pass out of range" : "passe hors du lot");
  if (d.valeur === null) return echouer(en ? "nothing on the input" : "rien sur l'entrée");
  if (!api || !d.pontComplet(api)) return echouer(en ? "Electron required" : "Electron requis");
  const nomFichier = `${base}${finDuNom}`;

  // LE DOSSIER D'ENTRÉE NE REÇOIT PAS LE FICHIER : un second lot sur ce dossier le prendrait pour
  // une source, et le joindrait à lui-même.
  if (estLeDossierDEntree(dossier, fichier)) {
    return echouer(en
      ? "output folder is the input folder: a later batch would take the file for a source"
      : "le dossier de sortie est celui d'entrée : un lot suivant prendrait le fichier pour une source");
  }

  // LE PREMIER RÉSULTAT JOINT OUVRE LE FICHIER. C'est là que le fichier existant est refusé, ou le lot
  // ouvert pour le remplacer à sa fin.
  if (!e.rassembleur) {
    const cible = joindre(dossier, nomFichier);
    // UNE AUTRE FIN DU MÊME LOT ÉCRIT DÉJÀ CE FICHIER : une fin MIDI et une fin de séquences proposent
    // toutes deux « compilation.mid », et mêleraient leurs octets dans un même fichier de travail.
    if (lot.nomsEcrits.has(cible.toLowerCase())) {
      e.arret = en ? `already written by this batch: ${nomFichier}` : `déjà écrit par ce lot : ${nomFichier}`;
      return echouer(e.arret);
    }
    if (!d.ecraser) {
      const presents = (await api.lireDossier(dossier, { extensions: [finDuNom] })) ?? [];
      if (presents.some((f) => f.nom.toLowerCase() === nomFichier.toLowerCase())) {
        e.arret = en ? `already in the output folder: ${nomFichier}` : `déjà dans le dossier de sortie : ${nomFichier}`;
        return echouer(e.arret);
      }
    }
    const ouvert = await api.ouvrirLot(cible, total).catch(() => null);
    if (!ouvert) {
      e.arret = traduire("msg.ecriture_refusee", cible);
      return echouer(e.arret);
    }
    e.chemin = ouvert.travail;
    e.cible = cible;
    e.lotId = ouvert.id;
    lot.nomsEcrits.set(cible.toLowerCase(), { noeudId: d.noeudId, index: lot.index });
    lot.aLaFin.set(d.noeudId, clore);
    e.rassembleur = d.commencer(d.valeur, e.chemin, api);
    e.journal.push(`  → ${cible}`);
    e.journal.push(en ? `    written as ${nomDe(e.chemin)} until the end of the batch` : `    écrit sous ${nomDe(e.chemin)} jusqu'à la fin du lot`);
  }

  const joint = await e.rassembleur.joindre(d.valeur);
  if ("refus" in joint) {
    if (joint.arret) e.arret = joint.refus;
    return echouer(joint.refus);
  }
  e.jointe = true;
  e.journal.push(ligne(lot.index, `${fichier.nom.padEnd(40)}${joint.detail}`));
  return terminer((nom) => `${rang(lot.index)} · ${nom}\n${joint.resume}`);
}

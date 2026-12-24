// plugins/lot-fichier-par-passe.ts — Ce que fait, à chaque passe d'un lot, une fin qui écrit un fichier par passe.
//
// LES TROIS TYPES ONT LES MÊMES REFUS ET LE MÊME JOURNAL : seuls changent l'extension et la façon de
// produire les octets. Écrits une fois par type, ils auraient divergé au premier qu'on aurait corrigé.
// Sorti de la fin audio le 2026-12-19, quand le MIDI et les séquences ont reçu la leur.

import type { PontDesFichiers } from "../../types/canaux-des-fichiers";
import { apresLEcriture, attenteDeLaFin, auteurDuChemin, estLeDossierDEntree } from "./lot-fin";
import { joindre, lotCourant, nomDuResultat, type LotCourant } from "./lotGlobal";
import { ecrireOuLever } from "./pont-electron";

/** Ce que l'exécuteur a lu, et ce qu'il sait produire. */
export interface DemandeFichierParPasse<T> {
  noeudId: string;
  /** Celui de la passe : voir `apresLEcriture`. */
  signal?: AbortSignal;
  en: boolean;
  /** L'entrée vient d'un nœud en erreur : la fiche porte `recoitLesEchecs`, et la passe a échoué en amont. */
  echecEnAmont: boolean;
  /** Ce que l'entrée porte, ou `null` quand elle ne porte rien de son type. */
  valeur: T | null;
  dossier: string;
  suffixe: string;
  /** Sans son point. */
  extension: string;
  ecraser: boolean;
  api: Partial<Pick<PontDesFichiers, "ecrireFichier" | "lireDossier">> | undefined;
  /** Les octets du fichier `nom`, et ce que le journal en dit. Lève quand la valeur ne s'écrit pas. */
  produire: (valeur: T, nom: string, source: string) => Promise<{ octets: ArrayBuffer | Uint8Array; detail: string }>;
}

interface Rendu { valeurs: [string | null]; message: string }

/** Une passe du lot : écrire le résultat sous le nom de sa source, ou dire pourquoi il ne l'est pas. */
export async function ecrireLeFichierDeLaPasse<T>(d: DemandeFichierParPasse<T>): Promise<Rendu> {
  const lot = lotCourant();
  if (!lot) return { valeurs: [null], message: d.en ? "No batch running." : "Aucun lot en cours." };

  // SON JOURNAL À ELLE : un lot peut porter une fin par type, et chacune rend compte de ses fichiers. UNE LIGNE
  // PAR RANG, rangée à sa place : une passe rejouée remplace la sienne (`lot-fin.ts`).
  const journal = (lot.etatsDesFins.get(d.noeudId) as string[] | undefined) ?? [];
  lot.etatsDesFins.set(d.noeudId, journal);
  const rendre = (message: string): Rendu => ({ valeurs: [Object.values(journal).join("\n")], message });

  // LUE TOUT DE SUITE, et non après l'écriture d'avant : l'état des boucles est celui de l'instant.
  const attente = attenteDeLaFin(d.noeudId, rangDe(lot));
  return attente ? rendre(attente) : apresLEcriture(journal, d.signal, () => ecrire(d, lot, journal, rendre));
}

const rangDe = (lot: LotCourant) => `${lot.index + 1}/${lot.fichiers.length}`;

async function ecrire<T>(d: DemandeFichierParPasse<T>, lot: LotCourant, journal: string[], rendre: (message: string) => Rendu): Promise<Rendu> {
  const { en } = d;
  const fichier = lot.fichiers[lot.index];
  const rang = rangDe(lot);
  const echouer = (raison: string) => {
    journal[lot.index] = `  ${rang.padStart(7)}  ${fichier?.nom ?? "?"}  — ${raison}`;
    return rendre(`${rang}\n${raison}`);
  };

  const dossier = d.dossier.trim();
  if (d.echecEnAmont) return echouer(en ? "not written: the pass failed upstream" : "non écrit : la passe a échoué en amont");
  if (!dossier) return echouer(en ? "output folder not set" : "dossier de sortie non réglé");
  if (!fichier) return echouer(en ? "pass out of range" : "passe hors du lot");
  if (d.valeur === null) return echouer(en ? "nothing on the input" : "rien sur l'entrée");

  // LE GARDE-FOU QUI COMPTE. À extension identique, écrire dans le dossier d'entrée écraserait
  // chaque source par son propre traitement. Le lot détruirait alors ce qu'il traite, et rien
  // ne le signalerait avant la fin — quand il n'y aurait plus rien à rattraper.
  if (estLeDossierDEntree(dossier, fichier)) {
    return echouer(en
      ? "output folder is the input folder — the batch would overwrite its own sources"
      : "le dossier de sortie est celui d'entrée — le lot écraserait ses propres sources");
  }

  const api = d.api;
  if (!api?.ecrireFichier || !api.lireDossier) return echouer(en ? "Electron required" : "Electron requis");

  try {
    // LE NOM DE SORTIE EST CELUI DE LA SOURCE, plus le suffixe. Un port « Nom » a existé sur la fin
    // audio, qui permettait de renommer depuis le graphe ; il demandait de comprendre deux ports pour
    // un usage rare, et deux fichiers renommés pareil s'écrasaient en silence. Retiré à la demande
    // de Fabien.
    const nom = nomDuResultat(fichier, d.extension, d.suffixe);
    const chemin = joindre(dossier, nom);

    // CE QUE CE LOT VIENT D'ÉCRIRE NE S'ÉCRASE PAS, même sous « Écraser » : « air.mid » et
    // « air.musicxml » d'un même dossier donnent le même nom, et le second effacerait le premier sans
    // un mot. Le réglage parle des fichiers d'avant le lot. SAUF CE QUE CETTE FIN A ÉCRIT ELLE-MÊME À CE
    // RANG : la passe a été coupée ensuite, puis rejouée, et son fichier porte le réglage d'avant.
    const auteur = auteurDuChemin(lot, chemin, d.noeudId);
    if (auteur === "autre") {
      return echouer(en ? `already written by this batch: ${nom}` : `déjà écrit par ce lot : ${nom}`);
    }

    // CE QUI EST DÉJÀ DANS LE DOSSIER DE SORTIE. Écrire par-dessus est le comportement qu'on
    // veut parfois — relancer un lot corrigé — et celui qu'on ne veut jamais par accident : un
    // lot relancé sans changer de suffixe passe sur ses propres résultats. Le dossier est relu
    // à chaque passe plutôt que gardé en mémoire : entre deux passes, l'utilisateur peut avoir
    // vidé ou rempli le dossier, et c'est l'état au moment d'écrire qui décide.
    // L'EXTENSION SE DEMANDE : sans elle, la liste ne porte ni MusicXML ni rien d'autre que l'audio et le MIDI.
    if (!d.ecraser && auteur === "personne") {
      const presents = (await api.lireDossier(dossier, { extensions: [`.${d.extension}`] })) ?? [];
      if (presents.some((f: { nom: string }) => f.nom.toLowerCase() === nom.toLowerCase())) {
        return echouer(en ? `already in the output folder: ${nom}` : `déjà dans le dossier de sortie : ${nom}`);
      }
    }

    const { octets, detail } = await d.produire(d.valeur, nom, fichier.nom);
    // UN REFUS LÈVE, et le `catch` ci-dessous le rend comme l'échec de ce fichier : le lot ne
    // l'inscrit pas parmi les fichiers écrits.
    await ecrireOuLever({ ecrireFichier: api.ecrireFichier }, chemin, octets);
    lot.nomsEcrits.set(chemin.toLowerCase(), { noeudId: d.noeudId, index: lot.index });
    journal[lot.index] = `  ${rang.padStart(7)}  ${nom.padEnd(40)}${detail.padStart(9)}`;
    return rendre(`${rang} · ${nom}\n${detail}`);
  } catch (e: unknown) {
    return echouer(e instanceof Error ? e.message : String(e));
  }
}

// plugins/lot-un-fichier.ts — Ce que fait, à chaque passe d'un lot, la fin qui rassemble tout en un fichier.
//
// LE FICHIER S'ÉCRIT AU FIL DES PASSES, et rien de lui ne reste en mémoire d'une passe à l'autre que
// la fin déjà écrite qu'un raccord peut relire (quelques secondes). Chaque passe convertit son
// résultat en octets, l'ajoute au bout du fichier par le pont, réécrit l'en-tête, et lâche tout. Le
// module d'écriture est `audio/wav-au-fil.ts` ; les deux canaux du pont, `electron/ipc-ecriture-au-fil.cjs`.
//
// L'EXÉCUTEUR DE LA FICHE NE FAIT QUE LIRE SES RÉGLAGES ET APPELER ICI. Ce module ne lit rien de
// l'interface : la profondeur d'écriture lui est donnée, et il s'éprouve sans écran.
//
// CE QUE LE LOT GARDE POUR LUI, d'une passe à l'autre : le chemin, le format fixé par le premier
// fichier joint, l'écriture en cours et son journal. Dans `etatsDesFins` du lot, sous l'identifiant du
// nœud : deux fins de ce genre dans un même graphe écrivent deux fichiers distincts.
//
// LE FICHIER S'ÉCRIT SOUS UN NOM DE TRAVAIL (D72-A, D73-A, décisions de Fabien du 2026-12-14). Mesuré
// avant : Attic tuée, ou sa page abattue, à 10 passes sur 30 laissait sous le nom final un WAV à
// l'en-tête valide de 10 passes, sans un mot, et « Écraser » perdait l'ancien fichier dès la première
// passe. Le lot s'ouvre donc au processus principal (`electron/lots-en-cours.cjs`), qui choisit le nom de
// travail, l'inscrit et le suit passe après passe ; il le renomme sur la cible à la dernière passe, ou
// à la sortie du lot quand la dernière passe n'atteint pas ce nœud (`aLaFin` du lot). Un lot coupé
// reste sous le nom de travail, et le principal le dit.

import { convertirVersFrequence } from "../audio/convertir-frequence";
import type { ProfondeurExport } from "../audio/io";
import { dispositionDe } from "../audio/multicanal";
import { creerCompilationWav, type CompilationWav } from "../audio/wav-au-fil";
import { traduire } from "../i18n";
import { assainirNomFichier, joindre, type LotCourant } from "./lotGlobal";

/** Les appels du pont dont la fin a besoin. Chacun rend une valeur fausse sur un refus. */
export interface PontAuFil {
  ecrireFichier: (chemin: string, donnees: Uint8Array) => Promise<unknown>;
  ajouterAuFichier: (chemin: string, donnees: Uint8Array) => Promise<unknown>;
  reecrireDansFichier: (chemin: string, position: number, donnees: Uint8Array) => Promise<unknown>;
  lireDossier: (chemin: string) => Promise<readonly { nom: string }[] | null>;
  /** Le lot ouvert au principal, et le fichier de travail qu'il a choisi pour `cible`. */
  ouvrirLot: (cible: string, total: number) => Promise<{ id: string; travail: string } | null>;
  avancerLot: (id: string, passes: number) => Promise<unknown>;
  /** « acheve » (renommé sur la cible), « tenu » (le renommage refusé), « arrete » ou « vide ». */
  cloreLot: (id: string, achever: boolean) => Promise<{ etat: string } | null>;
}

/** Ce que l'exécuteur a lu, et ce qu'il fournit. */
export interface DemandeUnFichier {
  lot: LotCourant | null;
  noeudId: string;
  audio: unknown;
  /** L'entrée vient d'un nœud en erreur : la fiche porte `recoitLesEchecs`, et la passe a échoué en amont. */
  echecEnAmont: boolean;
  dossier: string;
  nom: string;
  ecraser: boolean;
  /** En secondes. */
  chevauchement: number;
  bits: ProfondeurExport;
  en: boolean;
  api: Partial<PontAuFil> | undefined;
}

interface EtatUnFichier {
  /** Le fichier de travail, où les passes s'écrivent. */
  chemin: string;
  /** Le fichier qu'il devient à la fin du lot. */
  cible: string;
  /** Le lot au principal, ou `null` tant qu'il n'est pas ouvert. */
  lotId: string | null;
  clos: boolean;
  compilation: CompilationWav | null;
  journal: string[];
  /** Le rang de la dernière passe vue, pour nommer celles qui ne sont pas arrivées jusqu'ici. */
  dernierIndex: number;
  /** Pourquoi plus rien ne se joint : une fois posé, les passes suivantes le redisent sans écrire. */
  arret: string | null;
}

/** Une durée en heures, minutes et secondes, sans les heures quand il n'y en a pas. */
export function dureeLisible(secondes: number): string {
  const s = Math.max(0, secondes);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const reste = (s % 60).toFixed(1).padStart(4, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${reste}` : `${m}:${reste}`;
}

/** Une passe du lot : joindre le résultat au fichier, ou dire pourquoi il ne l'est pas. */
export async function joindreAuFichierUnique(d: DemandeUnFichier): Promise<{ valeurs: [string | null]; message: string }> {
  const { lot, en } = d;
  if (!lot) return { valeurs: [null], message: en ? "No batch running." : "Aucun lot en cours." };

  let etat = lot.etatsDesFins.get(d.noeudId) as EtatUnFichier | undefined;
  if (!etat) {
    etat = { chemin: "", cible: "", lotId: null, clos: false, compilation: null, journal: [], dernierIndex: -1, arret: null };
    lot.etatsDesFins.set(d.noeudId, etat);
  }
  const e = etat;
  const total = lot.fichiers.length;
  const rang = (i: number) => `${i + 1}/${total}`;
  const ligne = (i: number, texte: string) => `  ${rang(i).padStart(7)}  ${texte}`;
  const rendre = (message: string) => ({ valeurs: [e.journal.join("\n")] as [string], message });

  // UNE PASSE NE SE JOINT QU'UNE FOIS. Une boucle posée dans le graphe du lot peut rejouer ce nœud
  // plusieurs fois pour un même fichier : le joindre à chaque fois le répéterait dans le résultat.
  if (lot.index <= e.dernierIndex) {
    return rendre(`${rang(lot.index)}\n${en ? "pass already joined" : "passe déjà jointe"}`);
  }
  // UNE PASSE EN ÉCHEC EN AMONT ARRIVE ICI, la fiche portant `recoitLesEchecs` : un fichier illisible,
  // ou un composant en échec entre le début et cette fin. Elle se nomme à son rang, plus bas, et le
  // journal reste affiché quand c'est la dernière. Une passe où cette fin n'a pas tourné du tout se
  // lit encore à la suivante, par l'écart des rangs.
  const enAmont = en ? "not joined: the pass failed upstream" : "non joint : la passe a échoué en amont";
  for (let i = e.dernierIndex + 1; i < lot.index; i++) {
    e.journal.push(ligne(i, `${lot.fichiers[i]?.nom ?? "?"}  — ${enAmont}`));
  }
  e.dernierIndex = lot.index;

  const fichier = lot.fichiers[lot.index];
  const nomDe = (c: string) => c.slice(Math.max(c.lastIndexOf("\\"), c.lastIndexOf("/")) + 1);
  // LA FIN DU LOT : le principal renomme le fichier de travail sur la cible, ou le laisse sous son nom.
  const clore = async (achever: boolean): Promise<string | null> => {
    if (!e.lotId || e.clos) return null;
    e.clos = true;
    const r = await Promise.resolve(d.api?.cloreLot?.(e.lotId, achever)).catch(() => null);
    return r?.etat ?? null;
  };
  // Ce que le journal du nœud dit d'une fin où le fichier ne prend pas son nom.
  const direLaFin = (etat: string | null): string | null => {
    const travail = nomDe(e.chemin);
    const cible = nomDe(e.cible);
    if (etat === "acheve" || etat === "vide") return null;
    if (etat === "arrete") {
      return en ? `the file is not finished: what was written stays in ${travail}; ${cible} was not touched`
        : `le fichier n'est pas fini : ce qui est écrit reste dans ${travail} ; ${cible} n'a pas été touché`;
    }
    return en ? `the result could not take the name ${cible} (open in another program?): it stays in ${travail}`
      : `le résultat n'a pas pu prendre le nom ${cible} (ouvert dans un autre programme ?) : il reste dans ${travail}`;
  };
  // APRÈS CHAQUE PASSE, jointe ou non : le principal la compte, et la dernière clôt le lot. Un fichier
  // arrêté en route (`e.arret`) ne prend pas son nom : il lui manque des passes.
  const terminer = async (composer: (nom: string) => string) => {
    if (e.lotId && !e.clos) await Promise.resolve(d.api?.avancerLot?.(e.lotId, lot.index + 1)).catch(() => null);
    let nom = nomDe(e.chemin);
    let fin: string | null = null;
    if (lot.index === total - 1 && e.lotId && !e.clos) {
      const etat = await clore(!e.arret);
      if (etat === "acheve") nom = nomDe(e.cible);
      fin = direLaFin(etat);
      if (fin) e.journal.push(`  ${fin}`);
    }
    return rendre(composer(nom) + (fin ? `\n${fin}` : ""));
  };
  const echouer = (raison: string) => {
    e.journal.push(ligne(lot.index, `${fichier?.nom ?? "?"}  — ${raison}`));
    return terminer(() => `${rang(lot.index)}\n${raison}`);
  };
  if (d.echecEnAmont) return echouer(enAmont);
  if (e.arret) return echouer(e.arret);

  const dossier = d.dossier.trim();
  const base = assainirNomFichier(d.nom).replace(/\.wav$/i, "");
  const api = d.api;
  if (!dossier) return echouer(en ? "output folder not set" : "dossier de sortie non réglé");
  if (!base) return echouer(en ? "file name empty" : "nom de fichier vide");
  if (!fichier) return echouer(en ? "pass out of range" : "passe hors du lot");
  if (!(d.audio instanceof AudioBuffer)) return echouer(en ? "nothing on the input" : "rien sur l'entrée");
  if (!api?.ecrireFichier || !api.ajouterAuFichier || !api.reecrireDansFichier || !api.lireDossier
    || !api.ouvrirLot || !api.avancerLot || !api.cloreLot) {
    return echouer(en ? "Electron required" : "Electron requis");
  }
  const audio = d.audio;
  const nomFichier = `${base}.wav`;

  // LE DOSSIER D'ENTRÉE NE REÇOIT PAS LE FICHIER : un second lot sur ce dossier le prendrait pour
  // une source, et le joindrait à lui-même.
  const sansFin = (c: string) => c.replace(/[\\/]+$/, "").toLowerCase();
  const dossierSource = fichier.chemin.slice(0, Math.max(fichier.chemin.lastIndexOf("\\"), fichier.chemin.lastIndexOf("/")));
  if (sansFin(dossier) === sansFin(dossierSource)) {
    return echouer(en
      ? "output folder is the input folder: a later batch would take the file for a source"
      : "le dossier de sortie est celui d'entrée : un lot suivant prendrait le fichier pour une source");
  }

  // LE PREMIER FICHIER JOINT FIXE LE FORMAT : sa fréquence, son nombre de canaux, et la profondeur
  // de la barre d'outils à ce moment. C'est aussi là que le fichier existant est refusé, ou le lot ouvert
  // pour le remplacer à sa fin.
  if (!e.compilation) {
    const cible = joindre(dossier, nomFichier);
    if (!d.ecraser) {
      const presents = (await api.lireDossier(dossier)) ?? [];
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
    lot.aLaFin.set(d.noeudId, (auBout) => clore(auBout && !e.arret));
    e.compilation = creerCompilationWav({
      canaux: audio.numberOfChannels, frequence: audio.sampleRate, bits: d.bits, masque: dispositionDe(audio)?.masque ?? 0,
    });
    e.journal.push(`  → ${cible}`);
    e.journal.push(en ? `    written as ${nomDe(e.chemin)} until the end of the batch` : `    écrit sous ${nomDe(e.chemin)} jusqu'à la fin du lot`);
  }
  const compilation = e.compilation;
  const f = compilation.format;

  // LES AUTRES Y SONT AMENÉS, et le journal le dit : le nombre de canaux par les règles de mélange de
  // Web Audio (un mono est copié sur chaque canal, une stéréo repliée en mono en est la moyenne).
  // LA FRÉQUENCE, ELLE, NE DIFFÈRE PAS DANS UN GRAPHE : le moteur porte la sortie de chaque nœud à la
  // fréquence de travail du projet (`porterALaFrequenceDeTravail`), et un fichier à 48 kHz arrive ici
  // à 44,1 kHz. Relevé le 2026-12-12 en écrivant la spec. La conversion reste pour le cas où la
  // fréquence de travail changerait en cours de lot, par le filtre du projet.
  let porte: AudioBuffer;
  const conversions: string[] = [];
  try {
    porte = await convertirVersFrequence(audio, f.frequence, f.canaux);
  } catch (err: unknown) {
    return echouer(err instanceof Error ? err.message : String(err));
  }
  if (audio.sampleRate !== f.frequence) conversions.push(`${audio.sampleRate} Hz`);
  if (audio.numberOfChannels !== f.canaux) {
    const n = audio.numberOfChannels;
    conversions.push(en ? `${n} channel${n > 1 ? "s" : ""}` : `${n} ${n > 1 ? "canaux" : "canal"}`);
  }

  const voies = Array.from({ length: f.canaux }, (_, c) => porte.getChannelData(c));
  const ops = compilation.joindre(voies, Math.max(0, d.chevauchement) * f.frequence);
  if (!Array.isArray(ops)) {
    // L'ORDRE PRIME : sauter ce fichier et joindre un suivant plus court rendrait un résultat dont il
    // manque un morceau au milieu. Plus rien ne se joint.
    e.arret = en ? "the file would exceed 4 GiB, the size limit of a WAV" : "le fichier dépasserait 4 Gio, la taille limite d'un WAV";
    return echouer(e.arret);
  }
  try {
    for (const op of ops) {
      const ecrit = op.genre === "creer" ? await api.ecrireFichier(e.chemin, op.octets)
        : op.genre === "ajouter" ? await api.ajouterAuFichier(e.chemin, op.octets)
          : await api.reecrireDansFichier(e.chemin, op.position, op.octets);
      if (!ecrit) throw new Error(traduire("msg.ecriture_refusee", e.chemin));
    }
  } catch (err: unknown) {
    // UNE ÉCRITURE REFUSÉE OU INTERROMPUE ARRÊTE LE FICHIER : on ne sait plus ce qu'il contient au-delà
    // du dernier en-tête écrit, qui reste valide et dit ce qui a été joint jusque-là.
    e.arret = err instanceof Error ? err.message : String(err);
    return echouer(e.arret);
  }

  const duree = dureeLisible(audio.duration);
  const de = conversions.length ? `  ${en ? "converted from" : "converti depuis"} ${conversions.join(", ")}` : "";
  e.journal.push(ligne(lot.index, `${fichier.nom.padEnd(40)}${duree.padStart(10)}${de}`));
  return terminer((nom) => `${rang(lot.index)} · ${nom}\n${dureeLisible(compilation.trames / f.frequence)}`);
}

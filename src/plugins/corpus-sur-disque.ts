// plugins/corpus-sur-disque.ts — Un corpus étiqueté dans un dossier : le lire, l'écrire.
//
// LA FORME, décision E3 de Fabien du 2026-12-21 :
//
//   mon-corpus/
//     pieces.tsv     une ligne par pièce, une colonne par étiquette (`audio/apprentissage/table-corpus.ts`)
//     midi/          les pièces, un fichier MIDI chacune
//     corpus.json    le nom, la langue, le compte
//
// SEULE LA TABLE COMPTE. Sans elle, tous les fichiers MIDI du dossier sont lus, sans étiquette ; avec
// elle, ceux qu'elle ne nomme pas sont laissés de côté et comptés. `corpus.json` n'apporte que le nom.
//
// HUIT FICHIERS À LA FOIS : un corpus en compte des milliers, et chaque lecture traverse le pont.

import type { PontDesFichiers } from "../../types/canaux-des-fichiers";
import { mesureDeLaPiece } from "../audio/apprentissage/grille";
import type { Langue } from "../audio/apprentissage/etiquettes";
import { sequenceDepuisMidiDInstruments, sequenceVersMidiDInstruments } from "../audio/apprentissage/midi-corpus";
import { ecrireTable, lireTable, texteDeTable, type LigneDeTable } from "../audio/apprentissage/table-corpus";
import type { Corpus, PieceDuCorpus } from "../audio/corpus";
import { tonaliteDesNotes } from "../audio/corpus-tonalite";
import { empreinteEntiere } from "../audio/empreinte-de-corpus";
import { MidiIllisible } from "../audio/lire-midi";
import { assainirNomFichier, EXTENSIONS_MIDI, joindre } from "./lotGlobal";
import { octetsLus } from "./partition-source";
import { ecrireOuLever } from "./pont-electron";

export const TABLE = "pieces.tsv", CARTE = "corpus.json", MIDIS = "midi";
const FORMAT = "attic-corpus-etiquete", A_LA_FOIS = 8;

type PontDeLecture = Pick<PontDesFichiers, "lireDossier" | "lireBinaire">;

/** Fait `n` choses, huit de front, en s'arrêtant au signal. L'ordre des résultats est celui des rangs. */
async function parVagues<R>(n: number, faire: (i: number) => Promise<R>, suivi: (faits: number) => void): Promise<R[]> {
  const fruits: R[] = [];
  for (let i = 0; i < n; i += A_LA_FOIS) {
    fruits.push(...await Promise.all(Array.from({ length: Math.min(A_LA_FOIS, n - i) }, (_, k) => faire(i + k))));
    suivi(Math.min(n, i + A_LA_FOIS));
  }
  return fruits;
}

const dernierNom = (chemin: string) => chemin.replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) ?? "";

export interface LectureDuDossier {
  corpus: Corpus;
  /** Une table a-t-elle dit ce que chaque pièce est ? */
  table: boolean;
  /** Les fichiers qu'on n'a pas su lire, et ceux qui n'ont pas de note. */
  refuses: string[];
  /** Ce que la table nomme et que le dossier n'a pas, puis l'inverse. */
  introuvables: string[];
  horsTable: number;
  /** Les pièces dont la tonalité est estimée sur les notes, faute d'être écrite. */
  estimees: number;
  tonalitesPerdues: string[];
  /** Les pièces qui changent de mesure en route : la plus longue est gardée. */
  mesuresMultiples: number;
}

/** Lit un dossier, ou rend `null` s'il ne s'ouvre pas. Un fichier abîmé se compte et n'arrête rien. */
export async function lireLeCorpus(
  api: PontDeLecture, dossier: string, limite: number, langueParDefaut: Langue, suivi: (faits: number, total: number) => void,
): Promise<LectureDuDossier | null> {
  const trouves = await api.lireDossier(dossier, { extensions: [...EXTENSIONS_MIDI], recursif: true });
  if (!trouves) return null;
  const relatif = (f: { nom: string; relatif?: string }) => (f.relatif ?? f.nom).replace(/\\/g, "/");
  const fichiers = [...trouves].sort((a, b) => (relatif(a) < relatif(b) ? -1 : 1));
  const parNom = new Map(fichiers.map((f) => [relatif(f).toLowerCase(), f]));
  const octetsDeTable = octetsLus(await api.lireBinaire(joindre(dossier, TABLE)).catch(() => null));
  const table = octetsDeTable ? lireTable(texteDeTable(octetsDeTable)) : null;
  const introuvables: string[] = [], refuses: string[] = [];
  const aLire = (table?.lignes ?? fichiers.map((f): LigneDeTable => ({ fichier: relatif(f), tonalite: null, etiquettes: {}, phrases: [] })))
    .flatMap((ligne) => {
      const fichier = parNom.get(ligne.fichier.toLowerCase());
      if (!fichier) introuvables.push(ligne.fichier);
      return fichier ? [{ ligne, fichier }] : [];
    }).slice(0, limite > 0 ? limite : undefined);
  let estimees = 0, mesuresMultiples = 0;
  const lues = await parVagues(aLire.length, async (i): Promise<PieceDuCorpus | null> => {
    const { ligne, fichier } = aLire[i], octets = octetsLus(await api.lireBinaire(fichier.chemin).catch(() => null));
    try {
      const { sequence, mesure, mesures } = octets ? sequenceDepuisMidiDInstruments(octets) : { sequence: null, mesure: "", mesures: 0 };
      if (!sequence?.notes.length || !sequence.notes.every((n) => Number.isFinite(n.debut) && Number.isFinite(n.fin))) { refuses.push(ligne.fichier); return null; }
      const melodiques = { ...sequence, notes: sequence.notes.filter((n) => n.canal === undefined) };
      if (!ligne.tonalite) estimees++;
      if (mesures > 1) mesuresMultiples++;
      const source = ligne.fichier.split("/").at(-1)!.replace(/\.midi?$/i, "");
      return {
        source, sequence: { ...sequence, titre: source }, metrique: ligne.etiquettes.mesure ?? mesure,
        tonalite: ligne.tonalite ?? tonaliteDesNotes(melodiques),
        ...(Object.keys(ligne.etiquettes).length ? { etiquettes: ligne.etiquettes } : {}),
        ...(ligne.phrases.length ? { phrases: ligne.phrases } : {}), ...(ligne.groupe ? { groupe: ligne.groupe } : {}),
      };
    } catch (e) {
      if (!(e instanceof MidiIllisible)) throw e;
      refuses.push(ligne.fichier);
      return null;
    }
  }, (faits) => suivi(faits, aLire.length));
  const carte = await lireLaCarte(api, dossier), langue = table?.langue ?? carte.langue ?? langueParDefaut;
  return {
    corpus: { pieces: lues.filter((p) => p !== null), nom: carte.nom || dernierNom(dossier), langue },
    table: table !== null, refuses, introuvables, horsTable: table ? fichiers.length - new Set(table.lignes.map((l) => l.fichier.toLowerCase())).size + introuvables.length : 0,
    estimees, tonalitesPerdues: table?.tonalitesPerdues ?? [], mesuresMultiples,
  };
}

async function lireLaCarte(api: Pick<PontDesFichiers, "lireBinaire">, dossier: string): Promise<{ nom?: string; langue?: Langue; empreinte?: string }> {
  try {
    const octets = octetsLus(await api.lireBinaire(joindre(dossier, CARTE)));
    const c = octets ? JSON.parse(new TextDecoder().decode(octets)) as { format?: string; nom?: unknown; langue?: unknown; empreinte?: unknown } : {};
    if (c.format !== FORMAT) return {};
    return {
      ...(typeof c.nom === "string" ? { nom: c.nom } : {}), ...(c.langue === "fr" || c.langue === "en" ? { langue: c.langue } : {}),
      ...(typeof c.empreinte === "string" ? { empreinte: c.empreinte } : {}),
    };
  } catch {
    return {};
  }
}

/** Le nom de fichier de chaque pièce : celui de sa source, et jamais deux fois le même. */
export function nomsDesFichiers(pieces: readonly PieceDuCorpus[]): string[] {
  const pris = new Set<string>();
  return pieces.map((p, i) => {
    const base = assainirNomFichier(p.source.replace(/\.(midi?|musicxml|xml|mxl|mei|krn|abc|tsv)$/i, "")) || `piece-${String(i + 1).padStart(4, "0")}`;
    let nom = base;
    for (let k = 2; pris.has(nom.toLowerCase()); k++) nom = `${base}-${k}`;
    pris.add(nom.toLowerCase());
    return `${nom}.mid`;
  });
}

export interface EcritureDuDossier {
  /** Les pièces écrites, et celles qui ne l'ont pas été, faute de note. */
  ecrites: number;
  vides: number;
  /** Les notes entre deux touches, arrondies au demi-ton : la grille d'un modèle n'en porte pas d'autre. */
  arrondies: number;
}

/**
 * Ce qu'un dossier porte déjà : rien, ce corpus même, ou un autre.
 *
 * L'EMPREINTE EST CELLE DU CORPUS ÉCRIT, non celle de la table : une étiquette corrigée dans un tableur
 * laisse le dossier « identique », et relancer le graphe n'efface pas la correction.
 */
export async function etatDuDossier(api: Pick<PontDesFichiers, "lireBinaire">, dossier: string, corpus: Corpus): Promise<"libre" | "identique" | "autre"> {
  const table = octetsLus(await api.lireBinaire(joindre(dossier, TABLE)).catch(() => null));
  if (!table) return "libre";
  return (await lireLaCarte(api, dossier)).empreinte === empreinteEntiere(corpus) ? "identique" : "autre";
}

/** Écrit un corpus dans un dossier : les pièces, puis la table, puis la carte. Lève au premier refus. */
export async function ecrireLeCorpus(
  api: Pick<PontDesFichiers, "ecrireFichier">, dossier: string, corpus: Corpus, nom: string, suivi: (faits: number, total: number) => void,
): Promise<EcritureDuDossier> {
  const langue = corpus.langue ?? "fr", pieces = corpus.pieces.filter((p) => p.sequence.notes.length > 0), noms = nomsDesFichiers(pieces);
  let arrondies = 0;
  await parVagues(pieces.length, async (i) => {
    const p = pieces[i];
    arrondies += p.sequence.notes.filter((n) => Math.abs(n.note - Math.round(n.note)) > 1e-6).length;
    await ecrireOuLever(api, joindre(joindre(dossier, MIDIS), noms[i]), sequenceVersMidiDInstruments(p.sequence, mesureDeLaPiece(p), p.tonalite));
  }, (faits) => suivi(faits, pieces.length));
  await ecrireOuLever(api, joindre(dossier, TABLE), ecrireTable(pieces.map((p, i) => ({
    fichier: `${MIDIS}/${noms[i]}`, tonalite: p.tonalite, etiquettes: p.etiquettes ?? {}, phrases: p.phrases ?? [], ...(p.groupe ? { groupe: p.groupe } : {}),
  })), langue));
  await ecrireOuLever(api, joindre(dossier, CARTE), JSON.stringify({
    format: FORMAT, version: 1, nom, langue, pieces: pieces.length, ...(corpus.part ? { part: corpus.part } : {}),
    empreinte: empreinteEntiere(corpus),
  }, null, 2));
  return { ecrites: pieces.length, vides: corpus.pieces.length - pieces.length, arrondies };
}

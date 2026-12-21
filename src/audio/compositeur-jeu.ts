// audio/compositeur-jeu.ts — Jouer nœud par nœud le graphe que le compositeur bâtit, jusqu'au mélangeur
// MIDI, et en lire les notes : ce que les gardes du compositeur comparent.
//
// POURQUOI CE MODULE. Le diagnostic du 2026-11-29 l'a mesuré : « un tango » et « de la techno »
// rendaient le même morceau note pour note, et rien ne le voyait, aucun garde ne jouant le graphe. Un
// garde qui ne lit que les réglages passe sur deux styles identiques. Les gardes du lot L1 jouent donc
// le graphe, chaque nœud par `lancerFiche` quand ses entrées sont là, comme
// `compositeur-sons-midi.test.ts`, et comparent les notes rendues.
//
// CE QUI N'EST PAS JOUÉ : le groove, le point d'écoute, la chaîne des sons et la chaîne de fin, qui
// traitent de l'audio. Les notes se comparent donc sur la grille de l'harmonie, avant que le groove
// les déplace.

import type { ParametreDef } from "../core/types";
import type { GrapheBati } from "./compositeur-graphe";
import { CHAINE_DE_FIN, SORTES } from "./compositeur-roles";
import { lancerFiche } from "./lancer-fiche";
import { notesDuMidi } from "./midi";

/** Ce qu'il faut d'une fiche pour la jouer ici. */
export interface FicheJouable {
  id: string;
  parametres: readonly ParametreDef[];
  entrees?: readonly unknown[];
  executer: (ctx: never) => Promise<unknown>;
}

/** Ce qu'un graphe a rendu : les valeurs de chaque nœud par sa clé, et les nœuds en faute. */
export interface Jeu {
  valeurs: Map<string, unknown[]>;
  fautes: { cle: string; message: string }[];
}

const HORS_JEU = new Set(["note", "groove", "ecoute", "repartition", "mix", "sortie", ...CHAINE_DE_FIN.map((n) => n.cle)]);

/** Joue le graphe jusqu'au mélangeur MIDI, chaque nœud quand les nœuds qui le nourrissent ont rendu. */
export function jouerJusquAuMelange(g: GrapheBati, fiches: ReadonlyMap<string, FicheJouable>): Promise<Jeu> {
  // LE GROOVE ET LE SYNTHÉ D'UNE VOIX AU SYNTHÉ (décision 7 du plan du synthé) traitent son MIDI après sa
  // place, puis en font de l'audio : ils ne sont pas joués non plus.
  return jouerNoeuds(g, fiches, g.noeuds.filter((n) => !HORS_JEU.has(n.cle) && !["banque", "sampler", "groove", "synthe"].includes(n.sous ?? "")));
}

/** Joue les nœuds qui mènent aux clés données, elles comprises, l'audio compris (lot 3 du plan du synthé). */
export function jouerVers(g: GrapheBati, fiches: ReadonlyMap<string, FicheJouable>, cibles: readonly string[]): Promise<Jeu> {
  const voulus = new Set<string>();
  const remonter = (cle: string) => {
    if (voulus.has(cle)) return;
    voulus.add(cle);
    for (const a of g.aretes) if (a.vers === cle) remonter(a.de);
  };
  for (const c of cibles) remonter(c);
  return jouerNoeuds(g, fiches, g.noeuds.filter((n) => voulus.has(n.cle)));
}

async function jouerNoeuds(g: GrapheBati, fiches: ReadonlyMap<string, FicheJouable>, actifs: readonly GrapheBati["noeuds"][number][]): Promise<Jeu> {
  const cles = new Set(actifs.map((n) => n.cle));
  const valeurs = new Map<string, unknown[]>();
  const fautes: Jeu["fautes"] = [];
  const restants = [...actifs];
  while (restants.length > 0) {
    const i = restants.findIndex((n) => g.aretes.filter((a) => a.vers === n.cle && cles.has(a.de)).every((a) => valeurs.has(a.de)));
    if (i < 0) throw new Error(`graphe sans ordre : ${restants.map((n) => n.cle).join(", ")}`);
    const [n] = restants.splice(i, 1);
    const fiche = fiches.get(n.ficheId);
    if (!fiche) throw new Error(`fiche inconnue « ${n.ficheId} »`);
    // UNE ENTRÉE DYNAMIQUE, celle du mélangeur audio, prend tous ses câbles : chacun va à `lancerFiche` comme
    // une entrée de plus, que `ctx.entrees()` rend toutes.
    const dynamique = (fiche.entrees?.[0] as { dynamique?: boolean } | undefined)?.dynamique === true;
    const entrees = dynamique ? g.aretes.filter((x) => x.vers === n.cle).map((a) => valeurs.get(a.de)?.[a.sortie] ?? null)
      : (fiche.entrees ?? []).map((_, k) => {
        const a = g.aretes.find((x) => x.vers === n.cle && x.entree === k);
        return a ? valeurs.get(a.de)?.[a.sortie] ?? null : null;
      });
    const r = await lancerFiche(fiche as never, n.parametres, { entrees });
    if (r.levee !== null || r.erreurRendue) fautes.push({ cle: n.cle, message: r.levee ?? r.message });
    valeurs.set(n.cle, r.valeurs);
  }
  return { valeurs, fautes };
}

/** Une note jouée : son départ, en temps depuis le début du morceau, et sa hauteur. */
export interface NoteJouee { temps: number; hauteur: number }

/** Le nœud qui rend la voix d'un rôle : le dernier de sa chaîne qui a été posé. */
export function finDeChaine(g: GrapheBati, role: string): string | undefined {
  const v = g.voix.find((x) => x.role === role);
  if (!v) return undefined;
  const poses = new Set(g.noeuds.map((n) => n.cle));
  return SORTES[v.sorte].chaine.map((sous) => (sous ? `${role}.${sous}` : role)).filter((c) => poses.has(c)).at(-1);
}

/** Les notes de la voix d'un rôle, rangées par départ puis par hauteur ; aucune quand le rôle est absent. */
export async function notesDuRole(jeu: Jeu, g: GrapheBati, role: string): Promise<NoteJouee[]> {
  const cle = finDeChaine(g, role);
  const tempo = Number(g.noeuds.find((n) => n.cle === "harmonie")?.parametres["Tempo"] ?? 120);
  // LE TEMPO QUE LE FICHIER PORTE, EN MICROSECONDES ENTIÈRES PAR NOIRE (476 190 pour 126), et non le
  // tempo exact : compté avec ce dernier, l'écart grandissait avec le morceau, 0,24 ms au bout de 128
  // mesures, et une note du premier temps se lisait à 3,999 (relevé le 2026-12-01, décision F1).
  // En 6/8 et en 12/8 un temps est une noire et demie, et c'est la noire que le fichier arrondit.
  const noires = g.noeuds.find((n) => n.cle === "harmonie")?.parametres["Division du temps"] === "ternaire" ? 1.5 : 1;
  const usParTemps = noires * Math.round(60_000_000 / (tempo * noires));
  const notes = cle ? await notesDuMidi(jeu.valeurs.get(cle)?.[0]) : null;
  return (notes ?? [])
    .map((x) => ({ temps: Math.round(((x.debut * 1_000_000) / usParTemps) * 1000) / 1000, hauteur: x.note }))
    .sort((a, b) => a.temps - b.temps || a.hauteur - b.hauteur);
}

/** Les accords de chaque section, tels que l'harmonie les écrit sur sa sortie « Accords ». */
export const accordsDe = (jeu: Jeu): string[] => String(jeu.valeurs.get("harmonie")?.[1] ?? "").split("\n").filter((l) => l !== "");

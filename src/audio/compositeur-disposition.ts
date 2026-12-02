// audio/compositeur-disposition.ts — Où poser chaque nœud du graphe que le compositeur bâtit.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 3 (plan du 2026-11-28). LA DISPOSITION EST CELLE DES DEUX
// EXEMPLES SOUNDHELIX, pour qu'un graphe bâti se lise comme eux : la note en haut, l'harmonie et la
// matrice en tête de la première colonne, les motifs générés sous elles ; une voix par rangée dans la
// deuxième colonne ; le roulement et la cymbale à droite de la batterie ; le mélangeur, le groove et
// l'écoute à droite, à mi-hauteur des voix.

import { CHAINE_DE_FIN } from "./compositeur-roles";

/** Ce que la disposition lit d'un nœud. */
interface Posable { cle: string; role?: string; sous?: string; position: { x: number; y: number } }

const COLONNES = { sources: 40, voix: 480, roulement: 900, cymbale: 1320, melange: 1320, groove: 1740, ecoute: 2120 };
const HAUT = 520;
const RANGEE_VOIX = 220;
const RANGEE_SOURCE = 320;

/**
 * LA CHAÎNE DES SONS (lot 5) prend la place du point d'écoute et s'étend à sa droite : le répartiteur,
 * puis le point d'écoute, le mélangeur audio et la sortie, à mi-hauteur ; sous eux, une rangée par voix
 * jouée par un son, sa banque sous le répartiteur et son sampler sous le point d'écoute. Sans elle, la
 * disposition est celle des deux exemples.
 */
const PAS_SONS = 420;
const SOUS_LA_CHAINE = 320;

/**
 * LA PLACE DE CHAQUE VOIX (2026-11-30) : son « Panoramique MIDI » se pose sur la rangée de la voix,
 * dans une colonne à droite de la cymbale, et tout ce qui suit le mélangeur se décale d'un pas.
 */
const COLONNE_PLACE = 1320 + PAS_SONS;

/**
 * LA CHAÎNE DE FIN (décision S4, 2026-11-30) : la réverbération, le normaliseur et le limiteur se posent à
 * mi-hauteur, un pas après l'autre, à droite du dernier nœud audio ; la sortie des sons vient après eux.
 */
const FIN = CHAINE_DE_FIN.map((n) => n.cle);

/**
 * UNE VOIX AU SYNTHÉ (décision 7 du plan du synthé, 2026-12-02) pose son groove puis son synthé sur sa
 * rangée, un pas après l'autre à droite de sa place ; tout ce qui suit le mélangeur MIDI se décale de deux
 * pas, pour que ces nœuds ne tombent pas sur ceux de mi-hauteur.
 */
const SUR_LA_RANGEE: Readonly<Record<string, number>> = { groove: 1, synthe: 2 };

/** Pose chaque nœud, et rend la liste dans le même ordre, positions remplies. */
export function disposer<N extends Posable>(noeuds: N[], roles: readonly string[]): N[] {
  const rangDe = (role: string | undefined) => Math.max(0, role === undefined ? 0 : roles.indexOf(role));
  const milieu = HAUT + RANGEE_VOIX * Math.floor(Math.max(0, roles.length - 1) / 2);
  const avecSons = noeuds.some((n) => n.cle === "repartition");
  const surSons = [...new Set(noeuds.filter((n) => n.sous === "banque").map((n) => n.role))];
  const avecSynthes = noeuds.some((n) => n.sous === "synthe");
  const d = (noeuds.some((n) => n.sous === "place") ? COLONNE_PLACE + PAS_SONS - COLONNES.melange : 0) + (avecSynthes ? 2 * PAS_SONS : 0);
  // LE DERNIER NŒUD AUDIO : le mélangeur audio, un pas après le point d'écoute ; sans lui, le point
  // d'écoute, ou le synthé de la seule voix.
  const ecoute = COLONNES.ecoute + d + (avecSons ? PAS_SONS : 0);
  const dernier = noeuds.some((n) => n.cle === "mix") ? ecoute + PAS_SONS
    : noeuds.some((n) => n.cle === "ecoute") ? ecoute : COLONNE_PLACE + PAS_SONS * SUR_LA_RANGEE.synthe;
  const fin = FIN.filter((c) => noeuds.some((n) => n.cle === c));
  let source = 0;
  return noeuds.map((n) => {
    const pos = (x: number, y: number) => ({ ...n, position: { x, y } });
    if (n.cle === "note") return pos(40, 40);
    if (n.cle === "harmonie") return pos(COLONNES.sources, HAUT);
    if (n.cle === "matrice") return pos(COLONNES.sources, HAUT + RANGEE_SOURCE);
    if (n.cle === "melange") return pos(COLONNES.melange + d, milieu);
    if (n.cle === "groove") return pos(COLONNES.groove + d, milieu);
    if (n.cle === "ecoute") return pos(ecoute, milieu);
    if (n.cle === "repartition") return pos(COLONNES.ecoute + d, milieu);
    if (n.cle === "mix") return pos(ecoute + PAS_SONS, milieu);
    if (fin.includes(n.cle)) return pos(dernier + PAS_SONS * (1 + fin.indexOf(n.cle)), milieu);
    if (n.cle === "sortie") return pos(dernier + PAS_SONS * (1 + fin.length), milieu);
    if (n.sous === "banque" || n.sous === "sampler") {
      const y = milieu + SOUS_LA_CHAINE + RANGEE_VOIX * Math.max(0, surSons.indexOf(n.role));
      return pos(COLONNES.ecoute + d + (n.sous === "sampler" ? PAS_SONS : 0), y);
    }
    const y = HAUT + RANGEE_VOIX * rangDe(n.role);
    if (!n.sous) return pos(COLONNES.voix, y);
    if (n.sous === "roulement") return pos(COLONNES.roulement, y);
    if (n.sous === "cymbale") return pos(COLONNES.cymbale, y);
    if (n.sous === "place") return pos(COLONNE_PLACE, y);
    if (n.sous !== undefined && Object.hasOwn(SUR_LA_RANGEE, n.sous)) return pos(COLONNE_PLACE + PAS_SONS * SUR_LA_RANGEE[n.sous], y);
    // LES MOTIFS ET LE RYTHME EUCLIDIEN n'ont pas d'entrée : ils se rangent sous la matrice.
    return pos(COLONNES.sources, HAUT + RANGEE_SOURCE * (2 + source++));
  });
}

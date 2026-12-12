// vues-domaine/selecteur-zones-midi-calcul.ts — La géométrie du sélecteur multi-zones MIDI, sans React.
//
// AUCUNE GÉOMÉTRIE DANS LA VUE, comme pour le rouleau de séquence : ce qui se démontre sur des
// nombres vit ici, avec ses tests, et `SelecteurZonesMidi.tsx` ne fait que tracer et écouter le
// pointeur.
//
// LE DESSIN EST EN SECONDES ET EN RANGÉES. L'abscisse d'une note est son instant, son ordonnée la
// rangée de sa hauteur, l'aigu en haut ; la vue cadre la fenêtre par la `viewBox` de son SVG. Zoomer
// ou faire défiler ne recalcule donc pas la position des notes, seulement lesquelles se voient.
//
// LE ZOOM ET LE DÉFILEMENT SONT CEUX D'`axe-temps.ts`, sur une largeur nominale : seule la fraction
// de la largeur où tombe le pointeur compte, et non la taille du nœud en pixels.

import type { Zone } from "../audio/dosage";
import { aimanter, positionMusicale, type Aimant, type GrilleMesures } from "../audio/grille-mesures";
import { hauteurJouee, type Note } from "../audio/note";
import { nomNote } from "../audio/nom-note";
import {
  defilementAncre, defilementPourCentrer, fenetre, tempsDepuisX, zoomAjuste, zoomBorne, zoomMolette, type Fenetre,
} from "./axe-temps";
import { estNoire } from "./clavier-disposition";
import { bandeDeNuance, bornesDeHauteur } from "./rouleau-calcul";

/** La largeur nominale de l'axe, en unités d'`axe-temps.ts`. */
export const L_AXE = 1000;
/** Les notes dessinées au plus dans la fenêtre ; au-delà, les premières dans l'ordre du temps. */
export const NOTES_VISIBLES_MAX = 3000;
/** Les traits au plus dans la fenêtre : au-delà, on ne trace que les barres, puis une sur deux… */
export const TRAITS_MAX = 160;
/** Les numéros de mesure écrits sous le dessin, au plus. */
export const ETIQUETTES_MAX = 12;
/** Une sélection plus courte n'est pas une zone : c'est un clic. */
export const DUREE_MIN = 0.001;
/** Ce qu'un cran de défilement à la molette déplace, en part de la fenêtre. */
const CRAN_DEFILEMENT = 0.1;

/** Ce que la vue retient de son cadrage : le zoom en pourcentage, et la première seconde visible. */
export type Cadrage = { pct: number; defil: number };

/** Les rangées du clavier : l'aigu en haut, une rangée par demi-ton, les noires et les do repérés. */
export interface Clavier { aigue: number; rangees: number; noires: number[]; dos: { y: number; nom: string }[] }

export function clavierDe(notes: readonly Note[]): Clavier {
  const { basse, aigue } = bornesDeHauteur(notes);
  const noires: number[] = [];
  const dos: { y: number; nom: string }[] = [];
  for (let h = basse; h <= aigue; h++) {
    if (estNoire(h)) noires.push(aigue - h);
    if (((h % 12) + 12) % 12 === 0) dos.push({ y: aigue - h, nom: nomNote(h) });
  }
  return { aigue, rangees: aigue - basse + 1, noires, dos };
}

export interface NoteVue { x: number; largeur: number; y: number; voix: number; nuance: number; titre: string }

/**
 * Les notes qui touchent la fenêtre, dans l'ordre du temps, et combien n'ont pas été dessinées.
 * Une note trop brève pour se voir reçoit la largeur minimale demandée.
 */
export function notesVisibles(
  notes: readonly Note[], c: Clavier, debut: number, fin: number, largeurMin: number,
): { notes: NoteVue[]; laissees: number } {
  const dedans = notes.filter((n) => n.fin >= debut && n.debut <= fin).sort((a, b) => a.debut - b.debut);
  const gardees = dedans.slice(0, NOTES_VISIBLES_MAX);
  return {
    notes: gardees.map((n) => ({
      x: n.debut,
      largeur: Math.max(n.fin - n.debut, largeurMin),
      y: c.aigue - hauteurJouee(n),
      voix: Math.max(0, Math.floor(n.voix ?? 0)),
      nuance: bandeDeNuance(n.velocite),
      titre: `${nomNote(n.note)} · ${n.debut.toFixed(3)}–${n.fin.toFixed(3)} s`,
    })),
    laissees: dedans.length - gardees.length,
  };
}

export interface Traits { mesures: { t: number; numero: number }[]; temps: number[]; etiquettes: { t: number; numero: number }[] }

/**
 * Les barres, les temps et les numéros de mesure de la fenêtre. TROP SERRÉS, LES TRAITS NE DISENT
 * PLUS RIEN : les temps tombent d'abord, puis les barres sont prises une sur deux, sur trois…
 */
export function traitsVisibles(g: GrilleMesures, debut: number, fin: number): Traits {
  const toutes = g.mesures.map((t, i) => ({ t, numero: i + 1 })).filter((m) => m.t >= debut && m.t <= fin);
  const sautBarres = Math.max(1, Math.ceil(toutes.length / TRAITS_MAX));
  const mesures = toutes.filter((m) => (m.numero - 1) % sautBarres === 0);
  const temps = g.temps.filter((t) => t >= debut && t <= fin);
  const saut = Math.max(1, Math.ceil(toutes.length / ETIQUETTES_MAX));
  return {
    mesures,
    temps: temps.length <= TRAITS_MAX ? temps : [],
    etiquettes: toutes.filter((m) => (m.numero - 1) % saut === 0),
  };
}

/** La fenêtre d'un cadrage, et le zoom en unités par seconde. */
export function fenetreDe(c: Cadrage, duree: number): { zoom: number; f: Fenetre } {
  const zoom = zoomAjuste(L_AXE, duree, c.pct);
  return { zoom, f: fenetre(L_AXE, zoom, duree, c.defil) };
}

/** L'instant sous le pointeur, posé à `fraction` de la largeur du dessin. */
export function instantDuPointeur(c: Cadrage, duree: number, fraction: number): number {
  const { zoom, f } = fenetreDe(c, duree);
  return Math.max(0, Math.min(duree, tempsDepuisX(Math.max(0, Math.min(1, fraction)) * L_AXE, f.debutVisible, zoom)));
}

/**
 * Le cadrage après un cran de molette. Vertical, il zoome en gardant sous le pointeur l'instant qui
 * y était ; horizontal, il fait défiler d'un dixième de la fenêtre.
 */
export function cadrageApresMolette(c: Cadrage, duree: number, fraction: number, deltaX: number, deltaY: number): Cadrage {
  const { f } = fenetreDe(c, duree);
  if (Math.abs(deltaX) > Math.abs(deltaY)) {
    const defil = f.debutVisible + Math.sign(deltaX) * CRAN_DEFILEMENT * f.largeurVisible;
    return { pct: c.pct, defil: Math.max(0, Math.min(f.maxDefilement, defil)) };
  }
  const x = Math.max(0, Math.min(1, fraction)) * L_AXE;
  const vise = instantDuPointeur(c, duree, fraction);
  const pct = zoomMolette(c.pct, deltaY);
  return { pct, defil: defilementAncre(vise, x, zoomAjuste(L_AXE, duree, pct), L_AXE, duree) };
}

/** Le cadrage à un autre zoom, choisi au curseur : la fenêtre garde son milieu. */
export function cadrageAuZoom(c: Cadrage, duree: number, pct: number): Cadrage {
  const { f } = fenetreDe(c, duree);
  const p = zoomBorne(pct);
  return { pct: p, defil: defilementPourCentrer(f.debutVisible + f.largeurVisible / 2, fenetreDe({ pct: p, defil: 0 }, duree).f) };
}

/** Le cadrage centré sur l'instant désigné à `fraction` de la barre de défilement. */
export function cadrageCentreSur(c: Cadrage, duree: number, fraction: number): Cadrage {
  return { pct: c.pct, defil: defilementPourCentrer(Math.max(0, Math.min(1, fraction)) * duree, fenetreDe(c, duree).f) };
}

/** La sélection tracée de `depart` à `t`, ses deux bords aimantés. */
export function selectionGlissee(depart: number, t: number, g: GrilleMesures, aimant: Aimant): Zone {
  const a = aimanter(depart, g, aimant);
  const b = aimanter(t, g, aimant);
  return { debut: Math.min(a, b), duree: Math.abs(b - a) };
}

/** La sélection déplacée : `prise` est l'écart entre son début et le point saisi. Sa durée ne change pas. */
export function selectionDeplacee(sel: Zone, prise: number, t: number, g: GrilleMesures, aimant: Aimant): Zone {
  const debut = aimanter(t - prise, g, aimant);
  return { debut: Math.max(0, Math.min(Math.max(0, g.duree - sel.duree), debut)), duree: sel.duree };
}

/** Les zones avec la sélection en plus, triées par début ; rien si la sélection n'est qu'un clic. */
export function zonesAvecAjout(zones: readonly Zone[], sel: Zone): Zone[] | null {
  if (!(sel.duree > DUREE_MIN)) return null;
  return [...zones, { debut: Number(sel.debut.toFixed(6)), duree: Number(sel.duree.toFixed(6)) }]
    .sort((a, b) => a.debut - b.debut);
}

/**
 * Une zone dite en mesures et temps, « 3.1 → 5.1 », lue sur la grille du fichier reçu. Si le tempo
 * a changé en amont depuis qu'elle a été tracée, ses secondes n'ont pas bougé et ce libellé le montre.
 */
export function libelleZone(z: Zone, g: GrilleMesures): string {
  const dire = (t: number) => { const p = positionMusicale(t, g); return `${p.mesure}.${p.temps}`; };
  return `${dire(z.debut)} → ${dire(z.debut + z.duree)}`;
}

/** La même zone en secondes, pour le survol. */
export function secondesDeZone(z: Zone): string {
  return `${z.debut.toFixed(2)}–${(z.debut + z.duree).toFixed(2)} s`;
}

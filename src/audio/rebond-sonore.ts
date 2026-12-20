// audio/rebond-sonore.ts — Un cercle qui rebondit sur les parois, et les notes que chaque choc déclenche.
//
// Le mouvement et la musique viennent d'une seule suite de rebonds : chaque segment va d'une paroi à
// la suivante, et c'est l'instant de l'impact qui date la note. La trajectoire dessinée et la séquence
// retournée ne peuvent donc pas diverger, comme pour `cercle-pulsant`.
//
// Le carré de jeu est normalisé de 0 à 100. Le cercle part du centre (50, 50), avec une direction
// tirée au sort dans un quadrant puis réfléchie par les parois. Sa vitesse est celle du segment qui
// arrive ; le mode choisit celle du segment suivant : une nouvelle vitesse tirée au sort, une vitesse
// réduite, ou une vitesse augmentée. Chaque impact tire une fréquence entre 110 et 880 Hz et la porte
// sur une note brève de la séquence, sans arrondir : une fréquence aléatoire ne tombe pas sur un
// demi-ton, et le flux « séquence » garde ces hauteurs fractionnaires.
//
// LE CERCLE NE TIENT QU'UNE NOTE. Relevé le 2026-12-20 sur trois cents graines, à trente secondes, après
// la résolution que le rendu applique (`sansRecouvrementDeHauteur`) : 167 des 4 868 notes en Aléatoire,
// 730 des 10 486 en Croissante et 54 des 2 571 en Décroissante commençaient sous la précédente, qui
// sonnait encore à une autre hauteur. La note s'arrête donc à l'impact suivant, et l'enveloppe commune
// (`enveloppe-de-note.ts`) l'éteint sans saut.
//
// Le tirage vient du générateur commun du dépôt, passé en paramètre : ce module reste pur et se
// démontre sous vitest sans dépendre d'un contexte audio.

import { noteMidiDeFrequence } from "./commun";
import type { Note } from "./note";
import type { Sequence } from "./sequence";

/** Les trois façons de faire évoluer la vitesse entre deux rebonds. */
export const MODES_VITESSE_REBOND = ["aleatoire", "decroissante", "croissante"] as const;
export type ModeVitesseRebond = typeof MODES_VITESSE_REBOND[number];

export const MODE_VITESSE_REBOND_PAR_DEFAUT: ModeVitesseRebond = "aleatoire";

export const DUREE_REBOND_MIN = 10;
export const DUREE_REBOND_MAX = 60;
export const DUREE_REBOND_DEFAUT = 30;

/** Rayon du cercle dans le carré de 0 à 100 : le centre s'arrête à cette distance des parois. */
export const RAYON_REBOND = 3.2;

/** La plage de fréquences tirées à chaque impact, en hertz. */
export const FREQUENCE_REBOND_MIN = 110;
export const FREQUENCE_REBOND_MAX = 880;

/** Durée de la note déclenchée par un impact, en secondes, si l'impact suivant ne l'arrête pas avant. */
export const DUREE_NOTE_REBOND = 0.12;

const COTE = 100;
const CENTRE = COTE / 2;
const VITESSE_INITIALE_MIN = 28;
const VITESSE_INITIALE_MAX = 44;
const VITESSE_ALEATOIRE_MIN = 24;
const VITESSE_ALEATOIRE_MAX = 56;
const FACTEUR_DECROISSANT = 0.88;
const FACTEUR_CROISSANT = 1.12;
const VITESSE_PLANCHER = 8;
const VITESSE_PLAFOND = 96;
const MARGE_FIN = 0.001;
const REBONDS_MAX = 2000;
const VELOCITE_REBOND = 100;

export type ParoiRebond = "gauche" | "droite" | "haut" | "bas";

export interface PointTrajectoireRebond {
  temps: number;
  x: number;
  y: number;
}

export interface RebondSonore {
  /** Instant de l'impact sur la paroi, en secondes depuis le lancement. */
  temps: number;
  /** Position de l'impact dans le carré de 0 à 100. */
  x: number;
  y: number;
  paroi: ParoiRebond;
  /** Fréquence tirée à cet impact, en hertz. */
  frequence: number;
  /** La même fréquence en demi-tons MIDI, fraction comprise. */
  note: number;
  /** Vitesse du segment qui arrive à cette paroi, en unités de carré par seconde. */
  vitesse: number;
}

export interface ResultatRebondSonore {
  /** La séquence produite : une note brève par impact, et la durée demandée. */
  sequence: Sequence;
  /** Les impacts dans l'ordre, avec leur fréquence et leur position. */
  rebonds: RebondSonore[];
  /** Le tracé complet, du centre au dernier point à la durée demandée. */
  trajectoire: PointTrajectoireRebond[];
}

export interface OptionsRebondSonore {
  duree: number;
  mode: ModeVitesseRebond;
  /** Générateur commun du dépôt, par exemple `creerAleatoire(graine)`. */
  aleatoire: () => number;
}

/** Ramène une durée dans les bornes du réglage. */
export function normaliserDureeRebond(duree: number): number {
  if (!Number.isFinite(duree)) return DUREE_REBOND_DEFAUT;
  return Math.max(DUREE_REBOND_MIN, Math.min(DUREE_REBOND_MAX, Math.round(duree)));
}

/** Lit un identifiant ou un libellé français ou anglais, et retombe sur Aléatoire. */
export function normaliserModeVitesseRebond(valeur: unknown): ModeVitesseRebond {
  const texte = String(valeur ?? "").trim().toLowerCase();
  if (texte === "decroissante" || texte === "décroissante" || texte === "decreasing") return "decroissante";
  if (texte === "croissante" || texte === "increasing") return "croissante";
  if (texte === "aleatoire" || texte === "aléatoire" || texte === "random") return "aleatoire";
  return MODE_VITESSE_REBOND_PAR_DEFAUT;
}

const borner = (valeur: number, min: number, max: number) => Math.max(min, Math.min(max, valeur));

/**
 * Simule le rebond et rend la séquence et le tracé qui en découlent.
 *
 * La durée est ramenée dans [10, 60] et le mode inconnu vaut Aléatoire. La fonction est déterministe
 * pour un même générateur : c'est la graine passée au générateur qui fixe la trajectoire, les vitesses
 * et les fréquences.
 */
export function genererRebondSonore(options: OptionsRebondSonore): ResultatRebondSonore {
  const duree = normaliserDureeRebond(options.duree);
  const mode = options.mode;
  const aleatoire = options.aleatoire;

  const min = RAYON_REBOND;
  const max = COTE - RAYON_REBOND;
  let x = CENTRE;
  let y = CENTRE;
  // Un angle dans le premier quadrant, assez loin des axes pour qu'aucun rebond ne s'éternise.
  const angle = (0.25 + aleatoire() * (Math.PI / 2 - 0.5));
  const signeX = aleatoire() < 0.5 ? -1 : 1;
  const signeY = aleatoire() < 0.5 ? -1 : 1;
  let vitesse = VITESSE_INITIALE_MIN + aleatoire() * (VITESSE_INITIALE_MAX - VITESSE_INITIALE_MIN);
  let vx = signeX * Math.cos(angle) * vitesse;
  let vy = signeY * Math.sin(angle) * vitesse;

  const trajectoire: PointTrajectoireRebond[] = [{ temps: 0, x, y }];
  const rebonds: RebondSonore[] = [];
  const notes: Note[] = [];
  let temps = 0;

  for (let etape = 0; etape < REBONDS_MAX; etape++) {
    const dtX = vx > 0 ? (max - x) / vx : vx < 0 ? (min - x) / vx : Infinity;
    const dtY = vy > 0 ? (max - y) / vy : vy < 0 ? (min - y) / vy : Infinity;
    const dt = Math.min(dtX, dtY);
    if (!Number.isFinite(dt) || dt <= 0) break;

    if (temps + dt >= duree - MARGE_FIN) {
      const reste = duree - temps;
      x = borner(x + vx * reste, min, max);
      y = borner(y + vy * reste, min, max);
      trajectoire.push({ temps: duree, x, y });
      temps = duree;
      break;
    }

    temps += dt;
    x = borner(x + vx * dt, min, max);
    y = borner(y + vy * dt, min, max);

    const toucheX = Math.abs(dt - dtX) <= 1e-9;
    const toucheY = Math.abs(dt - dtY) <= 1e-9;
    const paroi: ParoiRebond = toucheX
      ? (x <= min + 1e-6 ? "gauche" : "droite")
      : (y <= min + 1e-6 ? "haut" : "bas");

    const frequence = FREQUENCE_REBOND_MIN + aleatoire() * (FREQUENCE_REBOND_MAX - FREQUENCE_REBOND_MIN);
    const note = noteMidiDeFrequence(frequence);
    rebonds.push({ temps, x, y, paroi, frequence, note, vitesse });
    // La note précédente s'arrête à l'instant où celle-ci commence.
    const precedente = notes[notes.length - 1];
    if (precedente && precedente.fin > temps) precedente.fin = temps;
    notes.push({
      note,
      velocite: VELOCITE_REBOND,
      debut: temps,
      fin: Math.min(duree, temps + DUREE_NOTE_REBOND),
    });
    trajectoire.push({ temps, x, y });

    if (toucheX) vx = -vx;
    if (toucheY) vy = -vy;

    if (mode === "aleatoire") {
      vitesse = VITESSE_ALEATOIRE_MIN + aleatoire() * (VITESSE_ALEATOIRE_MAX - VITESSE_ALEATOIRE_MIN);
    } else if (mode === "decroissante") {
      vitesse = Math.max(VITESSE_PLANCHER, vitesse * FACTEUR_DECROISSANT);
    } else {
      vitesse = Math.min(VITESSE_PLAFOND, vitesse * FACTEUR_CROISSANT);
    }
    const magnitude = Math.hypot(vx, vy);
    if (magnitude > 0) {
      vx = (vx / magnitude) * vitesse;
      vy = (vy / magnitude) * vitesse;
    }
  }

  const dernier = trajectoire[trajectoire.length - 1];
  if (dernier.temps < duree - MARGE_FIN) {
    const reste = duree - dernier.temps;
    trajectoire.push({
      temps: duree,
      x: borner(x + vx * reste, min, max),
      y: borner(y + vy * reste, min, max),
    });
  }

  // Deux impacts au même instant en flottants, un coin frôlé, laisseraient une note arrêtée là où elle
  // commence : elle n'a rien à faire entendre.
  return {
    sequence: { notes: notes.filter((n) => n.fin > n.debut), duree },
    rebonds,
    trajectoire,
  };
}

/**
 * L'animation du rebond, en SVG SMIL, pour la vue du nœud.
 *
 * Le cercle rouge suit exactement les points de la trajectoire aux instants calculés par
 * `genererRebondSonore` : `keyTimes` porte leurs instants rapportés à la durée, et les valeurs de
 * `cx` et `cy` sont leurs coordonnées. La boucle repart du centre à la fin de la durée.
 */
export function svgRebondSonore(resultat: ResultatRebondSonore, taille = 240): string {
  const duree = Math.max(0.1, resultat.sequence.duree ?? 0);
  const points = resultat.trajectoire;
  const cle = (valeur: number) => (valeur / duree).toFixed(6);
  const arrondi = (valeur: number) => valeur.toFixed(3);
  const keyTimes = points.map((p) => cle(p.temps)).join(";");
  const valeursX = points.map((p) => arrondi(p.x)).join(";");
  const valeursY = points.map((p) => arrondi(p.y)).join(";");
  const chemin = points.map((p, i) => `${i === 0 ? "M" : "L"} ${arrondi(p.x)} ${arrondi(p.y)}`).join(" ");
  const impacts = resultat.rebonds.map((r) =>
    `<circle cx="${arrondi(r.x)}" cy="${arrondi(r.y)}" r="1" fill="#e63946" fill-opacity="0.32" />`).join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COTE} ${COTE}" width="${taille}" height="${taille}">
  <rect width="${COTE}" height="${COTE}" fill="#0b0d14" />
  <rect x="0.5" y="0.5" width="${COTE - 1}" height="${COTE - 1}" fill="none" stroke="#3c4250" stroke-width="1" />
  <path d="${chemin}" fill="none" stroke="#e63946" stroke-opacity="0.2" stroke-width="0.4" stroke-dasharray="1.4 1.4" />
  ${impacts}
  <circle cx="${CENTRE}" cy="${CENTRE}" r="7" fill="#e63946" opacity="0.16">
    <animate attributeName="cx" dur="${arrondi(duree)}s" repeatCount="indefinite" keyTimes="${keyTimes}" values="${valeursX}" />
    <animate attributeName="cy" dur="${arrondi(duree)}s" repeatCount="indefinite" keyTimes="${keyTimes}" values="${valeursY}" />
  </circle>
  <circle cx="${CENTRE}" cy="${CENTRE}" r="${RAYON_REBOND}" fill="#e63946" stroke="#fff" stroke-width="0.5">
    <animate attributeName="cx" dur="${arrondi(duree)}s" repeatCount="indefinite" keyTimes="${keyTimes}" values="${valeursX}" />
    <animate attributeName="cy" dur="${arrondi(duree)}s" repeatCount="indefinite" keyTimes="${keyTimes}" values="${valeursY}" />
  </circle>
</svg>`;
}

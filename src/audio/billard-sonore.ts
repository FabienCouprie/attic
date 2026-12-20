// audio/billard-sonore.ts — Plusieurs billes colorées qui rebondissent et s'entrechoquent.
//
// Même principe que `rebond-sonore` : la trajectoire et la séquence viennent de la même suite
// d'événements. Chaque bille part avec sa couleur, sa fréquence de départ et sa vitesse ; elle rebondit
// sur les parois, où un tirage aléatoire remplace sa fréquence et déclenche une note, et elle percute
// les autres billes, où les deux fréquences courantes sonnent ensemble. Les chocs entre billes sont
// élastiques à masses égales : les composantes normales des vitesses s'échangent.
//
// La simulation est événementielle : entre deux chocs, chaque bille avance en ligne droite, et on
// calcule l'instant exact du prochain choc contre une paroi ou contre une autre bille. La trajectoire
// ne porte donc que les sommets utiles, et les instants de la séquence sont ceux du mouvement.
//
// CHAQUE BILLE EST UNE VOIX, ET UNE VOIX NE TIENT QU'UNE NOTE. Relevé le 2026-12-20 sur trois cents
// graines, à quatre billes et dix secondes : 262 des 9 107 impacts trouvaient encore la note précédente
// de la même bille, l'ancienne fréquence sonnant sous la nouvelle ; et 60 des 1 761 chocs entre billes
// n'en faisaient entendre qu'une. Les deux billes tombaient sur le même demi-ton, 454 et 477 Hz par
// exemple, et le rendu, qui tient un canal pour une voix MIDI, les fondait en une seule note. Une note
// s'arrête donc à l'impact suivant de sa bille, et passe pour cela par l'enveloppe commune, qui l'éteint
// sans saut ; et chaque bille porte sa voix et son canal, si bien que le rendu et le fichier MIDI la
// tiennent à part des autres.

import { CANAL_PERCUSSION } from "./batterie-midi";
import { noteMidiDeFrequence } from "./commun";
import type { Note } from "./note";
import type { Sequence } from "./sequence";
import {
  DUREE_NOTE_REBOND, DUREE_REBOND_DEFAUT, DUREE_REBOND_MAX, DUREE_REBOND_MIN,
  FREQUENCE_REBOND_MAX, FREQUENCE_REBOND_MIN, MODE_VITESSE_REBOND_PAR_DEFAUT,
  MODES_VITESSE_REBOND, RAYON_REBOND, normaliserDureeRebond, normaliserModeVitesseRebond,
  type ModeVitesseRebond, type ParoiRebond,
} from "./rebond-sonore";

export const BILLES_BILLARD_MIN = 2;
export const BILLES_BILLARD_MAX = 10;
export const BILLES_BILLARD_DEFAUT = 4;

export const DUREE_BILLARD_MIN = DUREE_REBOND_MIN;
export const DUREE_BILLARD_MAX = DUREE_REBOND_MAX;
export const DUREE_BILLARD_DEFAUT = DUREE_REBOND_DEFAUT;
export const FREQUENCE_BILLARD_MIN = FREQUENCE_REBOND_MIN;
export const FREQUENCE_BILLARD_MAX = FREQUENCE_REBOND_MAX;
export const DUREE_NOTE_BILLARD = DUREE_NOTE_REBOND;
export const RAYON_BILLARD = RAYON_REBOND;

export type ModeVitesseBillard = ModeVitesseRebond;
export const MODES_VITESSE_BILLARD = MODES_VITESSE_REBOND;
export const MODE_VITESSE_BILLARD_PAR_DEFAUT = MODE_VITESSE_REBOND_PAR_DEFAUT;
export const normaliserModeVitesseBillard = normaliserModeVitesseRebond;
export const normaliserDureeBillard = normaliserDureeRebond;
export type ParoiBillard = ParoiRebond;

/** Dix teintes distinctes, dans l'ordre des billes. */
export const COULEURS_BILLARD = [
  "#e63946", "#f4a261", "#ffd166", "#2ec4b6", "#4d96ff",
  "#9b5de5", "#f15bb5", "#80ed99", "#00bbf9", "#c77dff",
] as const;

const COTE = 100;
const CENTRE = COTE / 2;
const RAYON_DEPART = 22;
const VITESSE_INITIALE_MIN = 28;
const VITESSE_INITIALE_MAX = 44;
const VITESSE_ALEATOIRE_MIN = 24;
const VITESSE_ALEATOIRE_MAX = 56;
const FACTEUR_DECROISSANT = 0.88;
const FACTEUR_CROISSANT = 1.12;
const VITESSE_PLANCHER = 8;
const VITESSE_PLAFOND = 96;
const VELOCITE_BILLARD = 100;
const MARGE_FIN = 0.001;
const TOLERANCE = 1e-7;
const EVENEMENTS_MAX = 5000;

export interface BilleBillard {
  rang: number;
  couleur: string;
  frequenceDepart: number;
  frequenceFinale: number;
}

export interface PointTrajectoireBille {
  temps: number;
  x: number;
  y: number;
}

export interface ImpactBillard {
  temps: number;
  genre: "paroi" | "bille";
  /** La bille qui frappe la paroi, ou les deux billes qui s'entrechoquent. */
  billes: number[];
  /** Pour un impact de paroi seulement. */
  paroi?: ParoiBillard;
  /** Position de l'impact dans le carré de 0 à 100. */
  x: number;
  y: number;
  /** Une fréquence pour une paroi, les deux fréquences courantes pour un choc entre billes. */
  frequences: number[];
  /** Les mêmes fréquences en demi-tons MIDI, sans arrondi. */
  notes: number[];
  /** Vitesse de la bille avant un impact de paroi. */
  vitesse?: number;
}

export interface ResultatBillardSonore {
  sequence: Sequence;
  billes: BilleBillard[];
  impacts: ImpactBillard[];
  /** Une trajectoire par bille, du départ au dernier point à la durée demandée. */
  trajectoires: PointTrajectoireBille[][];
}

export interface OptionsBillardSonore {
  duree: number;
  mode: ModeVitesseBillard;
  billes: number;
  /** Générateur commun du dépôt, par exemple `creerAleatoire(graine)`. */
  aleatoire: () => number;
}

export function normaliserNombreBilles(valeur: number): number {
  if (!Number.isFinite(valeur)) return BILLES_BILLARD_DEFAUT;
  return Math.max(BILLES_BILLARD_MIN, Math.min(BILLES_BILLARD_MAX, Math.round(valeur)));
}

/**
 * Le canal MIDI d'une bille : son rang, le dixième canal, celui de la batterie, étant sauté. C'est la
 * règle de l'écriture par voix (`corpus-midi.ts`) : la dixième bille joue sur le onzième canal.
 */
export const canalDeBille = (rang: number): number => (rang >= CANAL_PERCUSSION ? rang + 1 : rang);

interface BilleEtat {
  rang: number;
  couleur: string;
  frequenceDepart: number;
  frequence: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  trajectoire: PointTrajectoireBille[];
}

const borner = (valeur: number, min: number, max: number) => Math.max(min, Math.min(max, valeur));
const minPos = RAYON_BILLARD;
const maxPos = COTE - RAYON_BILLARD;

function ajouterPoint(b: BilleEtat, temps: number, x = b.x, y = b.y): void {
  const dernier = b.trajectoire[b.trajectoire.length - 1];
  if (dernier && Math.abs(dernier.temps - temps) <= 1e-7) {
    dernier.temps = temps;
    dernier.x = x;
    dernier.y = y;
    return;
  }
  b.trajectoire.push({ temps, x, y });
}

function tempsParoi(b: BilleEtat): number {
  let t = Infinity;
  if (b.vx > 1e-12) t = Math.min(t, (maxPos - b.x) / b.vx);
  else if (b.vx < -1e-12) t = Math.min(t, (minPos - b.x) / b.vx);
  if (b.vy > 1e-12) t = Math.min(t, (maxPos - b.y) / b.vy);
  else if (b.vy < -1e-12) t = Math.min(t, (minPos - b.y) / b.vy);
  return Math.max(0, t);
}

function tempsChoc(a: BilleEtat, b: BilleEtat): number {
  const rx = b.x - a.x, ry = b.y - a.y;
  const vx = b.vx - a.vx, vy = b.vy - a.vy;
  const a2 = vx * vx + vy * vy;
  if (a2 < 1e-18) return Infinity;
  const b2 = 2 * (rx * vx + ry * vy);
  const c = rx * rx + ry * ry - (2 * RAYON_BILLARD) ** 2;
  if (c <= 0) return b2 < -1e-12 ? 0 : Infinity;
  if (b2 >= 0) return Infinity;
  const disc = b2 * b2 - 4 * a2 * c;
  if (disc < 0) return Infinity;
  const racine = Math.sqrt(disc);
  const t1 = (-b2 - racine) / (2 * a2);
  if (t1 > 1e-12) return t1;
  const t2 = (-b2 + racine) / (2 * a2);
  return t2 > 1e-12 ? t2 : Infinity;
}

function nouvelleVitesse(mode: ModeVitesseBillard, vitesse: number, aleatoire: () => number): number {
  if (mode === "aleatoire") return VITESSE_ALEATOIRE_MIN + aleatoire() * (VITESSE_ALEATOIRE_MAX - VITESSE_ALEATOIRE_MIN);
  if (mode === "decroissante") return Math.max(VITESSE_PLANCHER, vitesse * FACTEUR_DECROISSANT);
  return Math.min(VITESSE_PLAFOND, vitesse * FACTEUR_CROISSANT);
}

/**
 * Simule les billes et rend la séquence, les impacts et une trajectoire par bille.
 *
 * Le nombre de billes est ramené dans [2, 10], la durée dans [10, 60], et un mode inconnu vaut
 * Aléatoire. Chaque bille reçoit une couleur distincte et une fréquence de départ tirée dans la
 * même plage que les impacts de paroi.
 */
export function genererBillardSonore(options: OptionsBillardSonore): ResultatBillardSonore {
  const duree = normaliserDureeRebond(options.duree);
  const mode = normaliserModeVitesseRebond(options.mode);
  const nombre = normaliserNombreBilles(options.billes);
  const aleatoire = options.aleatoire;

  const rotation = aleatoire() * 2 * Math.PI;
  const ecartAngle = nombre === 2 ? 0.12 : 0.45;
  const billes: BilleEtat[] = [];
  for (let i = 0; i < nombre; i++) {
    const angle = rotation + (i * 2 * Math.PI) / nombre;
    const x = CENTRE + RAYON_DEPART * Math.cos(angle);
    const y = CENTRE + RAYON_DEPART * Math.sin(angle);
    const frequenceDepart = FREQUENCE_BILLARD_MIN
      + aleatoire() * (FREQUENCE_BILLARD_MAX - FREQUENCE_BILLARD_MIN);
    const vitesse = VITESSE_INITIALE_MIN + aleatoire() * (VITESSE_INITIALE_MAX - VITESSE_INITIALE_MIN);
    const versCentre = Math.atan2(CENTRE - y, CENTRE - x);
    const direction = versCentre + (aleatoire() * 2 - 1) * ecartAngle;
    billes.push({
      rang: i,
      couleur: COULEURS_BILLARD[i],
      frequenceDepart,
      frequence: frequenceDepart,
      x, y,
      vx: Math.cos(direction) * vitesse,
      vy: Math.sin(direction) * vitesse,
      trajectoire: [{ temps: 0, x, y }],
    });
  }

  const impacts: ImpactBillard[] = [];
  const notes: Note[] = [];
  let temps = 0;
  let evenements = 0;
  // La note que chaque bille fait sonner : la suivante l'arrête à l'instant où elle commence.
  const enCours: (Note | undefined)[] = [];
  const jouer = (rang: number, note: number) => {
    const precedente = enCours[rang];
    if (precedente && precedente.fin > temps) precedente.fin = temps;
    const jouee: Note = {
      note, velocite: VELOCITE_BILLARD, debut: temps, fin: Math.min(duree, temps + DUREE_NOTE_BILLARD),
      canal: canalDeBille(rang), voix: rang,
    };
    notes.push(jouee);
    enCours[rang] = jouee;
  };

  while (evenements < EVENEMENTS_MAX) {
    let dt = duree - temps;
    const parois = billes.map(tempsParoi);
    for (const t of parois) if (t < dt) dt = t;
    for (let i = 0; i < billes.length; i++) {
      for (let j = i + 1; j < billes.length; j++) {
        const t = tempsChoc(billes[i], billes[j]);
        if (t < dt) dt = t;
      }
    }

    if (!Number.isFinite(dt) || dt >= duree - temps - MARGE_FIN) {
      const reste = duree - temps;
      for (const b of billes) {
        b.x = borner(b.x + b.vx * reste, minPos, maxPos);
        b.y = borner(b.y + b.vy * reste, minPos, maxPos);
        ajouterPoint(b, duree);
      }
      temps = duree;
      break;
    }

    temps += dt;
    for (const b of billes) {
      b.x = borner(b.x + b.vx * dt, minPos, maxPos);
      b.y = borner(b.y + b.vy * dt, minPos, maxPos);
    }

    for (let i = 0; i < billes.length; i++) {
      const b = billes[i];
      const toucheGauche = b.x <= minPos + 1e-5 && b.vx < 0;
      const toucheDroite = b.x >= maxPos - 1e-5 && b.vx > 0;
      const toucheHaut = b.y <= minPos + 1e-5 && b.vy < 0;
      const toucheBas = b.y >= maxPos - 1e-5 && b.vy > 0;
      if (parois[i] > dt + TOLERANCE || !(toucheGauche || toucheDroite || toucheHaut || toucheBas)) continue;
      if (toucheGauche) b.x = minPos;
      if (toucheDroite) b.x = maxPos;
      if (toucheHaut) b.y = minPos;
      if (toucheBas) b.y = maxPos;
      const vitesse = Math.hypot(b.vx, b.vy);
      const frequence = FREQUENCE_BILLARD_MIN + aleatoire() * (FREQUENCE_BILLARD_MAX - FREQUENCE_BILLARD_MIN);
      b.frequence = frequence;
      const note = noteMidiDeFrequence(frequence);
      ajouterPoint(b, temps);
      impacts.push({
        temps, genre: "paroi", billes: [i],
        paroi: toucheGauche || toucheDroite ? (toucheGauche ? "gauche" : "droite") : (toucheHaut ? "haut" : "bas"),
        x: b.x, y: b.y, frequences: [frequence], notes: [note], vitesse,
      });
      jouer(i, note);
      if (toucheGauche || toucheDroite) b.vx = -b.vx;
      if (toucheHaut || toucheBas) b.vy = -b.vy;
      const suivante = nouvelleVitesse(mode, vitesse, aleatoire);
      if (vitesse > 0) {
        b.vx = (b.vx / vitesse) * suivante;
        b.vy = (b.vy / vitesse) * suivante;
      }
      evenements++;
    }

    for (let i = 0; i < billes.length; i++) {
      for (let j = i + 1; j < billes.length; j++) {
        const a = billes[i], b = billes[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 0 || dist > 2 * RAYON_BILLARD + 1e-4) continue;
        const nx = dx / dist, ny = dy / dist;
        let vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn >= -1e-9) continue;
        if (dist < 2 * RAYON_BILLARD) {
          const correction = (2 * RAYON_BILLARD - dist) / 2;
          a.x = borner(a.x - nx * correction, minPos, maxPos);
          a.y = borner(a.y - ny * correction, minPos, maxPos);
          b.x = borner(b.x + nx * correction, minPos, maxPos);
          b.y = borner(b.y + ny * correction, minPos, maxPos);
        }
        vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        a.vx += vn * nx; a.vy += vn * ny;
        b.vx -= vn * nx; b.vy -= vn * ny;
        ajouterPoint(a, temps);
        ajouterPoint(b, temps);
        const f1 = a.frequence, f2 = b.frequence;
        const n1 = noteMidiDeFrequence(f1), n2 = noteMidiDeFrequence(f2);
        impacts.push({
          temps, genre: "bille", billes: [i, j],
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
          frequences: [f1, f2], notes: [n1, n2],
        });
        jouer(i, n1);
        jouer(j, n2);
        evenements++;
      }
    }
  }

  if (temps < duree - MARGE_FIN) {
    const reste = duree - temps;
    for (const b of billes) {
      b.x = borner(b.x + b.vx * reste, minPos, maxPos);
      b.y = borner(b.y + b.vy * reste, minPos, maxPos);
      ajouterPoint(b, duree);
    }
  }
  // Une bille frappée deux fois au même instant, par une paroi puis une bille ou par deux billes, rejoue
  // la même fréquence : la première note, arrêtée là où elle commence, n'a rien à faire entendre.
  const jouees = notes.filter((n) => n.fin > n.debut).sort((a, b) => a.debut - b.debut);

  return {
    sequence: { notes: jouees, duree },
    billes: billes.map((b) => ({
      rang: b.rang, couleur: b.couleur,
      frequenceDepart: b.frequenceDepart, frequenceFinale: b.frequence,
    })),
    impacts,
    trajectoires: billes.map((b) => b.trajectoire),
  };
}

/**
 * L'animation des billes, en SVG SMIL. Chaque bille reçoit sa couleur et ses propres `keyTimes` :
 * elle suit exactement sa trajectoire aux instants calculés par `genererBillardSonore`.
 */
export function svgBillardSonore(resultat: ResultatBillardSonore, taille = 240): string {
  const duree = Math.max(0.1, resultat.sequence.duree ?? 0);
  const arrondi = (valeur: number) => valeur.toFixed(3);
  const cle = (valeur: number) => (valeur / duree).toFixed(6);
  const couleurs = resultat.billes.map((b) => b.couleur);
  const traces = resultat.trajectoires.map((points, i) => {
    const chemin = points.map((p, k) => `${k === 0 ? "M" : "L"} ${arrondi(p.x)} ${arrondi(p.y)}`).join(" ");
    return `<path d="${chemin}" fill="none" stroke="${couleurs[i]}" stroke-opacity="0.18" stroke-width="0.4" stroke-dasharray="1.4 1.4" />`;
  }).join("\n  ");
  const impacts = resultat.impacts.map((impact) =>
    `<circle cx="${arrondi(impact.x)}" cy="${arrondi(impact.y)}" r="0.9" fill="${couleurs[impact.billes[0]]}" fill-opacity="0.3" />`).join("\n  ");
  const billes = resultat.trajectoires.map((points, i) => {
    const keyTimes = points.map((p) => cle(p.temps)).join(";");
    const valeursX = points.map((p) => arrondi(p.x)).join(";");
    const valeursY = points.map((p) => arrondi(p.y)).join(";");
    const couleur = couleurs[i];
    const anim = (attribut: string, valeurs: string) =>
      `<animate attributeName="${attribut}" dur="${arrondi(duree)}s" repeatCount="indefinite" keyTimes="${keyTimes}" values="${valeurs}" />`;
    return `<g>
    <circle class="billard-halo" cx="${CENTRE}" cy="${CENTRE}" r="7" fill="${couleur}" opacity="0.16">
      ${anim("cx", valeursX)}
      ${anim("cy", valeursY)}
    </circle>
    <circle class="billard-bille" cx="${CENTRE}" cy="${CENTRE}" r="${RAYON_BILLARD}" fill="${couleur}" stroke="#fff" stroke-width="0.5">
      ${anim("cx", valeursX)}
      ${anim("cy", valeursY)}
    </circle>
  </g>`;
  }).join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COTE} ${COTE}" width="${taille}" height="${taille}">
  <rect width="${COTE}" height="${COTE}" fill="#0b0d14" />
  <rect x="0.5" y="0.5" width="${COTE - 1}" height="${COTE - 1}" fill="none" stroke="#3c4250" stroke-width="1" />
  ${traces}
  ${impacts}
  ${billes}
</svg>`;
}

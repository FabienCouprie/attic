// ui/pose-palette.ts — Où tombe un composant posé depuis la palette sans être glissé.
//
// Décision D2 de Fabien, le 2026-12-12 : AU CENTRE DE LA PARTIE VISIBLE DU CANEVAS, le nœud centré
// sur ce point ; si la place est déjà prise, un pas de 28 px en diagonale, le même que pour plusieurs
// fichiers lâchés ensemble (`positionsEnCascade`), jusqu'à une place libre. Trois poses de suite font
// donc un escalier, où l'en-tête de chaque nœud dépasse du précédent.
//
// POURQUOI PAS LA PLACE AU HASARD QUE `ajouterNoeud` PREND SANS POSITION. Elle est tirée dans le
// repère du GRAPHE, x de 120 à 320 et y de 80 à 320, et non dans celui de la vue : après un
// déplacement ou un zoom, le composant serait posé hors de l'écran, et l'on croirait que le geste n'a
// rien fait.
//
// POURQUOI « VISIBLE ». L'inspecteur qu'on tire s'étend PAR-DESSUS le canevas
// (`.inspecteur-panneau-deploye`) : le centre du canevas peut alors être sous lui. Ce qu'un panneau
// couvre à droite est donc retiré avant de prendre le centre.
//
// CE MODULE NE POSE RIEN : il rend un point. La pose passe par `ajouterNoeud`, le même chemin que le
// glisser, depuis `hooks/useDepot.ts`.

import { positionsEnCascade } from "./fichiers-deposes";
import type { Rectangle } from "./infobulle-fiche";

interface Point { x: number; y: number }

/** Le pas de l'escalier, celui de `positionsEnCascade` : de quoi voir chaque en-tête dépasser. */
export const PAS_DE_POSE = 28;

/** Au-delà, on pose au centre même : soixante-quatre nœuds empilés en diagonale ne se voient plus. */
const MARCHES = 64;

/**
 * Le point de l'écran au centre de ce qu'on voit du canevas.
 *
 * Un panneau qui le recouvre par la droite, sur une partie de sa hauteur, en retire ce qu'il couvre.
 * Un panneau qui couvrirait le canevas entier ne retire rien : il n'y aurait plus de centre visible,
 * et celui du canevas vaut mieux qu'aucun.
 */
export function centreVisible(canevas: Rectangle, couvrants: readonly Rectangle[]): Point {
  let droite = canevas.right;
  for (const c of couvrants) {
    const memeHauteur = c.top < canevas.bottom && c.bottom > canevas.top;
    if (memeHauteur && c.left > canevas.left && c.left < droite && c.right >= droite) droite = c.left;
  }
  return { x: (canevas.left + droite) / 2, y: (canevas.top + canevas.bottom) / 2 };
}

/**
 * Le coin haut-gauche du nœud posé : centré sur `centre`, puis descendu d'une marche tant qu'un nœud
 * occupe déjà la place, à moins d'un demi-pas près sur les deux axes.
 *
 * L'ARRONDI EST FAIT AU DÉPART, et non à chaque marche : deux poses successives s'écartent alors
 * d'exactement un pas, ce que l'épreuve de bout en bout relève.
 */
export function positionDePose(
  centre: Point, taille: { width: number; height: number }, noeuds: readonly { position: Point }[],
): Point {
  const depart = { x: Math.round(centre.x - taille.width / 2), y: Math.round(centre.y - taille.height / 2) };
  const prise = (p: Point) => noeuds.some((n) =>
    Math.abs(n.position.x - p.x) < PAS_DE_POSE / 2 && Math.abs(n.position.y - p.y) < PAS_DE_POSE / 2);
  return positionsEnCascade(depart, MARCHES, PAS_DE_POSE).find((p) => !prise(p)) ?? depart;
}

import type { FicheUI } from "./registre-actif";
// src/ui/tailles-noeuds.ts — La taille de naissance de chaque composant sur le canevas.
//
// EXTRAIT D'`App.tsx` POUR ETRE INVENTORIE. La hauteur qu'un composant recoit a sa creation decide
// de ce que ses vues peuvent montrer : une vue dont la hauteur se deduit d'un ancetre n'affiche
// rien dans un noeud ne de 162 pixels. Ce choix vivait dans `App.tsx`, ou rien ne pouvait le lire ;
// il est ici pour que `docs/inventaire-ui.ts` le porte dans INTERFACE.md, et qu'un changement de
// taille se voie dans un diff plutot que de se decouvrir a l'ecran.

/**
 * Les composants qui montrent une image par `SongseeVue`, et naissent donc assez grands pour la voir.
 *
 * LA VUE GARDE SA POIGNÉE EN PERMANENCE depuis le 2026-10-28, donc son cadre aussi : un nœud né à la
 * taille ordinaire, 240 sur 140, ne laisserait qu'une vingtaine de pixels à l'image une fois
 * l'en-tête, le message, les ports et le statut posés. Quatre étaient déjà déclarés à 320 × 320 ;
 * quatre autres tombaient sur la règle ordinaire et débordaient de leur cadre au premier run. Le
 * goniomètre, qui emploie la même vue, garde la taille qui lui est déclarée plus bas.
 */
export const VUES_IMAGE = new Set([
  "rendu-image", "entree-image", "lecteur-svg",
  "texte-image", "texte-image-moss", "texte-image-klein", "visualisation-songsee", "visualiseur-courbe",
  "spectrogramme-image",
]);

/**
 * Les composants à image qui portent aussi un lecteur audio, et donc une ligne de plus sous l'image.
 *
 * MESURÉ PLUTÔT QUE SUPPOSÉ : à 320 × 320, une fois le lecteur apparu, l'image d'« Attracteur / IFS »
 * ne gardait qu'environ 65 px de haut. À 480, il lui en reste plus de deux cents.
 */
export const VUES_IMAGE_AVEC_LECTEUR = new Set(["attracteur-ifs", "camelot", "spectrogramme-fractal"]);

export function tailleDefaut(def: FicheUI): { width: number; height: number } {
  // LE COMPTE QUI DÉCIDE DE LA HAUTEUR EST CELUI QUI SERA DESSINÉ, et non celui que la fiche
  // déclare. Un nœud extensible montre son `defaut` à la naissance : le séparateur de canaux
  // déclare seize sorties et n'en dessine deux, et la règle le faisait naître haut de 448 pixels
  // pour en montrer quatorze vides. Voir `ui/ports-extensibles.ts`.
  const nbPorts = Math.max(
    def.entreesExtensibles?.defaut ?? def.entrees.filter((p) => !p.ferme).length,
    def.sortiesExtensibles?.defaut ?? def.sorties.filter((p) => !p.ferme).length,
    1,
  );
  const nbParams = def.parametres.length;
  let w = 260;
  // LES TROIS CLAVIERS NAISSENT ASSEZ LARGES POUR MONTRER LEURS QUATRE-VINGT-HUIT TOUCHES, demande
  // de Fabien. La largeur d'une blanche se deduit de la place offerte : a 660 px de noeud, elle
  // fait douze pixels, ce qui se joue encore a la souris. En dessous de 500, les touches se
  // resserrent jusqu'a huit pixels, puis le clavier se remet a defiler.
  if (def.id === "clavier-melodie") return { width: 660, height: 260 };
  // Un peu plus haut que le precedent : une ligne de plus, qui dit quelle banque est chargee.
  if (def.id === "clavier-sfz") return { width: 660, height: 300 };
  // La pluie de notes prend la moitie de la hauteur, d'ou un noeud plus haut que les deux autres.
  if (def.id === "clavier-apprentissage") return { width: 660, height: 380 };
  // Le reseau isomorphe n'a pas de touches a dessiner mais QUARANTE ET UNE CASES EN QUATRE RANGEES,
  // chacune portant trois lignes : sa lettre, son degre et sa hauteur. La largeur se partage entre
  // onze cases au plus, et la hauteur entre quatre rangees plus la barre des commandes.
  if (def.id === "clavier-isomorphe") return { width: 640, height: 300 };
  // La liste a cocher des instruments : onze lignes et leurs intitules de famille.
  // L'arbre se deplie en largeur : une mesure a trois etages ne se lit pas dans 260 pixels.
  if (def.id === "arbre-rythmique") return { width: 620, height: 280 };
  if (def.id === "orchestre-csound") return { width: 340, height: 420 };
  if (def.id === "visualiseur-forme-onde") return { width: 420, height: 240 };
  if (def.id === "analyseur-spectre") return { width: 420, height: 300 };
  if (def.id === "spectrogramme") return { width: 420, height: 300 };
  if (def.id === "oscillateur") return { width: 420, height: 340 };
  if (def.id === "reponse-filtre") return { width: 420, height: 300 };
  if (def.id === "noms-instruments") return { width: 300, height: 320 };
  if (def.id === "styles-musicaux") return { width: 300, height: 320 };
  if (def.id === "emotions") return { width: 300, height: 320 };
  if (def.id === "tessitures-voix") return { width: 300, height: 320 };
  if (def.id === "generateur-script-ia") return { width: 380, height: 400 };
  if (def.id === "detecteur-accords") return { width: 320, height: 340 };
  if (def.id === "vu-metre") return { width: 300, height: 260 };
  // Le tracé libre a besoin de largeur pour ses points et de hauteur pour se déformer à la souris.
  if (def.id === "courbe-libre") return { width: 300, height: 240 };
  // Le carré du mélange fait 220 pixels, plus la ligne du bouton d'écoute.
  if (def.id === "melange-soundfont") return { width: 300, height: 430 };
  if (def.id === "goniometre") return { width: 330, height: 470 };
  if (def.id === "score-esthetique") return { width: 420, height: 380 };
  if (def.id === "comparaison-esthetique") return { width: 380, height: 300 };
  // Une barre par valeur d'étiquette, et la vue défile au-delà : de quoi lire trois étiquettes sans défiler.
  if (def.id === "decrire-corpus") return { width: 340, height: 420 };
  if (def.id === "partager-corpus") return { width: 340, height: 460 };
  // Les deux courbes, leur légende et l'état : de quoi suivre un apprentissage sans agrandir le nœud.
  if (def.id === "apprentissage" || def.id === "modele-appris") return { width: 380, height: 400 };
  if (def.id === "eprouver-modele") return { width: 360, height: 400 };
  // Les instruments, deux bandes de notes et leur légende.
  if (def.id === "composer-modele") return { width: 380, height: 470 };
  if (def.id === "colorsynth") return { width: 280, height: 220 };
  if (def.id === "generateur-pochette") return { width: 300, height: 420 };
  if (VUES_IMAGE.has(def.id)) return { width: 320, height: 320 };
  if (VUES_IMAGE_AVEC_LECTEUR.has(def.id)) return { width: 320, height: 480 };
  // L'animation occupe toute la place laissée par l'en-tête, les trois ports et le lecteur : sans
  // hauteur déclarée, le nœud naissait à la hauteur de son seul contenu et l'image recevait 8 px.
  if (def.id === "cercle-pulsant") return { width: 300, height: 500 };
  // Le carré du rebond fait 220 pixels, plus le lecteur et ses deux ports.
  if (def.id === "rebond-sonore") return { width: 300, height: 470 };
  // Le carré du billard fait 220 pixels, plus le lecteur et ses deux ports.
  if (def.id === "billard-sonore") return { width: 300, height: 470 };
  if (def.id === "partition-verovio" || def.id === "partition-guitare" || def.id === "partition-piano") return { width: 420, height: 320 };
  // Le rouleau : le dessin fait 190 px a lui seul, et il lui faut encore ses deux regles, son
  // en-tete et la legende des voix. En largeur, c'est le temps qui commande — a 260 px, deux notes
  // voisines se touchent et l'on ne voit plus laquelle attaque la premiere.
  if (def.id === "rouleau-sequence") return { width: 520, height: 340 };
  // Les cercles : le dessin est carre, et c'est la plus petite pastille qui commande. A 300 px de
  // large, une place sur quarante-huit fait 5 px de rayon, ce qui se vise encore ; en dessous, non.
  // La hauteur ajoute la barre du compte au-dessus du dessin.
  if (def.id === "cercle-rythmique" || def.id === "cercle-melodique") return { width: 320, height: 400 };
  if (def.id.startsWith("vexflow-")) {
    const largeur = Number(def.parametres.find((p) => p.nom === "Largeur" || p.nomEn === "Width")?.defaut ?? 500);
    const hauteur = Number(def.parametres.find((p) => p.nom === "Hauteur" || p.nomEn === "Height")?.defaut ?? 160);
    return { width: largeur, height: hauteur };
  }
  // LE QUIZ ET LE PARCOURS NAISSENT ASSEZ GRANDS POUR QU'ON LISE SANS DÉFILER — demandé par Fabien.
  // Ils prenaient la taille ordinaire, 240 sur 140, où la question tient et où les propositions
  // tombent sous le bord : il fallait agrandir le nœud avant de pouvoir répondre.
  //
  // LES DEUX HAUTEURS SONT MESURÉES, non estimées. À 400 px de large, le contenu du quiz demande de
  // 215 à 231 px tant qu'on n'a pas répondu, et de 299 à 361 une fois l'explication ouverte, relevé
  // sur douze questions tirées. Le parcours demande de 147 à 254 px selon l'exercice, et 184 avec
  // l'indice déplié. L'habillage du nœud (en-tête, rangée de ports, statut) en ajoute 140.
  if (def.id === "quiz") return { width: 400, height: 500 };
  if (def.id === "parcours") return { width: 400, height: 430 };
  if (def.id === "galerie-exposition") return { width: 280, height: 280 };
  if (def.id === "gestion-nodes") return { width: 280, height: 220 };
  if (def.id === "couleur-suno-ia") return { width: 300, height: 260 };
  if (def.id === "source-texte") return { width: 280, height: 200 };
  if (def.id === "sortie-texte") return { width: 280, height: 250 };
  // La même zone qu'une sortie texte, plus la ligne du bouton et du compte.
  if (def.id === "modifier-texte") return { width: 300, height: 280 };
  // Deux dessins l'un sous l'autre, la barre de défilement et le pied : à la taille d'avant, celui
  // du bas tombait sous sa hauteur minimale et les deux se serraient à ne plus rien montrer.
  if (def.id === "visualiseur-multipiste") return { width: 420, height: 340 };
  if (def.id === "python-processor") return { width: 380, height: 300 };
  if (def.id === "sequenceur-batterie-avance") return { width: 480, height: 360 };
  if (def.id === "sequenceur-melodique") return { width: 460, height: 400 };
  if (def.id === "sequenceur-accords") return { width: 480, height: 380 };
  if (def.id === "enveloppe-adsr") return { width: 420, height: 300 };
  if (def.id === "selecteur-multi-zones") return { width: 460, height: 340 };
  // Le rouleau, sa règle, le zoom, la ligne de la sélection et la liste des zones, l'un sous l'autre.
  if (def.id === "selecteur-multi-zones-midi") return { width: 480, height: 420 };
  if (def.id === "collection-lecteur-musique") return { width: 380, height: 320 };
  if (def.id.startsWith("collection-")) return { width: 380, height: 280 };
  if (def.id === "lecteur-analyse") return { width: 380, height: 300 };
  if (def.id === "classificateur-genre") return { width: 380, height: 300 };
  if (def.id === "multi-reservoirs") return { width: 280, height: 540 };
  // Le film en haut, six bandes dessous : un nœud étroit ne montrerait ni l'un ni les autres. Il se
  // redimensionne ensuite, la vue suivant sa boîte.
  // LA LIGNE DE TEMPS A BESOIN DE LARGEUR, et c'est toute la raison de son déménagement. Elle vivait
  // dans un volet de 280 pixels, dont 182 utiles après les étiquettes de piste : l'échelle y faisait
  // tenir le montage entier, donc un pixel valait 0,32 seconde sur une pièce de cinquante secondes.
  // À 560, le même pixel vaut 0,1 seconde, et le zoom fait le reste. La hauteur tient les quatre
  // pistes par défaut, sa règle et son transport ; elle se règle ensuite, la vue suivant sa boîte.
  if (def.id === "montage") return { width: 560, height: 420 };
  if (def.id === "maquette") return { width: 560, height: 380 };
  if (def.id === "montage-video") return { width: 520, height: 560 };
  // Une seule bande sous l'image, donc moins haut que le montage.
  if (def.id === "extrait-video") return { width: 480, height: 420 };
  // Nodes standard : largeur fixe, hauteur = contenu réel (en-tête + ports + statut)
  void nbParams; void w;
  return { width: 240, height: nbPorts * 22 + 96 };
}

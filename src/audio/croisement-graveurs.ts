// audio/croisement-graveurs.ts — Les inerties et les coïncidences des trois graveurs par Verovio :
// « Partition gravée », « Partition piano » et « Partition guitare ».
//
// RELEVÉES LE 2026-12-09, à leur premier croisement vrai. Jusque-là la passe ne voyait rien : chaque
// gravure tirait ses identifiants au hasard, si bien que tout réglage paraissait agir sous toute valeur
// (`plugins/verovio-outil.ts`), et le piano comme la guitare tombaient à chaque lancer sur l'absence de
// `DOMParser` au banc de node (`docs/croisement-nomenclatures.test.ts`). Chacun part de deux airs
// (`croisement-bases.ts`), pour que « Page » ait deux pages où choisir.
//
// QUATRE NATURES, chacune dite dans la documentation du réglage :
//  1. « DÉROULÉ » MET TOUTE LA PIÈCE SUR UN SEUL SYSTÈME, et la largeur de page n'a plus rien à régler ;
//  2. EN « POINT FIXE », LES MAINS DU PIANO NE SE DÉPLACENT PAS, et l'écart ne sert qu'à compter, dans
//     le message, les accords qu'aucune main ne tient ;
//  3. UNE NOTATION D'UNE SEULE PORTÉE N'EN OFFRE PAS D'AUTRE à la guitare ;
//  4. « PAGES » À « TOUTES », LE DÉFAUT, LES REND TOUTES, et « Page » n'a rien à choisir.
// Et une coïncidence : la notation d'essai est de l'ABC, que « Auto » reconnaît.
//
// SOUS UN « FORMAT » QUI N'EST PAS CELUI DU TEXTE, rien n'est inerte : le texte est refusé, puisque rien
// n'en est lu (`rienDeLu`, dans `audio/verovio.ts`), et un lancer refusé ne décide rien. Ces gravures
// vertes et vides faisaient 18 inerties au premier croisement, avant la décision de Fabien de les refuser.
import type { CoincidenceInscrite, InertieConditionnee } from "./croisement-registre";
import { BASES_PROPRES } from "./croisement-bases";

const GRAVEURS = ["partition-verovio", "partition-piano", "partition-guitare"];
const DEROULE = "sous « Déroulé », toute la pièce tient sur un seul système, aussi large qu'il faut, et la largeur de page n'a rien à régler ; dit dans sa documentation";

export const INERTIES_DES_GRAVEURS: InertieConditionnee[] = [
  ...GRAVEURS.map((id) => ({ ou: `${id}·Largeur`, quand: { reglage: "Déroulé", valeurs: ["oui"] }, raison: DEROULE })),
  ...GRAVEURS.map((id) => ({
    ou: `${id}·Page`, quand: { reglage: "Pages", valeurs: ["toutes"] },
    raison: "sous « Toutes », toutes les pages sont rendues dans un seul SVG, et il n'y en a aucune à choisir ; sous « Une seule », la base à deux airs fait agir « Page » ; dit dans sa documentation",
  })),
  { ou: "partition-piano·Écart", quand: { reglage: "Partage", valeurs: ["fixe"] }, raison: "en point fixe, chaque note va à la main que le point de partage lui donne, et les mains ne se déplacent pas : l'écart ne sert plus qu'à compter, dans le message, les accords qu'aucune main ne tient ; dit dans sa documentation" },
  {
    ou: "partition-guitare·Portée", quand: { reglage: "Notation", valeurs: [String(BASES_PROPRES["partition-guitare"].reglages.Notation)] },
    raison: "la notation d'essai est de l'ABC à une seule voix, donc à une seule portée, et il n'y en a pas d'autre à transcrire ; plusieurs voix ABC sont refusées, et `plugins/partition-guitare.test.ts` éprouve le réglage sur un MusicXML à deux portées ; dit dans sa documentation",
  },
];

export const COINCIDENCES_DES_GRAVEURS: CoincidenceInscrite[] = GRAVEURS.map((id) => ({
  ou: `${id}·Format`, valeurs: ["auto", "abc"],
  raison: "la notation d'essai est de l'ABC, que « Auto » reconnaît à ses champs d'en-tête : l'imposer rend la même gravure",
}));

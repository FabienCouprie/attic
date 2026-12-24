// ui/infobulle-fiche.ts — Ce qu'une infobulle de catalogue montre, et où elle se pose.
//
// Le survol d'un nœud de la palette n'avait que l'attribut `title` : une infobulle du
// système, qui met une seconde à venir, s'en va toute seule, et n'affiche qu'un bloc de
// texte brut. On ne pouvait pas y lire les ports, alors que c'est ce qu'on cherche en
// parcourant le catalogue — ce que ce nœud prend, ce qu'il rend.
//
// Le contenu et le placement vivent ici, hors du composant : la suite de tests ne couvre
// pas les `.tsx`, et un panneau qui sort de l'écran ou qui montre un port en français en
// anglais sont exactement les défauts qu'un test attrape.

import type { FormePort } from "../core/typesFlux";
import { nomFiche, resumeFiche } from "./libelles-fiche";
import type { FicheUI } from "./registre-actif";

export interface PortInfobulle {
  nom: string;
  type: string;
  libelleType: string;
  couleur: string;
  /** La forme du point, qui distingue deux types là où la couleur ne suffit plus. */
  forme: FormePort;
}

export interface ContenuInfobulle {
  nom: string;
  resume: string;
  entrees: PortInfobulle[];
  sorties: PortInfobulle[];
  /**
   * Le nom sous lequel ce composant se DIT, quand il diffère de celui qu'on lit.
   *
   * ═══ POURQUOI ICI, ET PAS DANS LA NOTICE ═══
   *
   * 140 composants portent un nom que le moteur vocal ne sait pas prononcer, et se disent donc
   * autrement : « Flanger » se dit « effet de balayage ». Sans le montrer quelque part, on ne peut
   * pas le deviner.
   *
   * LA NOTICE EST LE MAUVAIS ENDROIT, et c'est son propre contrat qui le dit : il proscrit « la
   * recette et l'adresse au lecteur ». « Dites X pour poser ce composant » en est une. Et ce serait
   * une SECONDE ÉCRITURE du champ de la fiche, dans deux langues, qui pourrait en diverger.
   *
   * L'INFOBULLE EST L'ENDROIT OÙ L'ON DEMANDE « qu'est-ce que ce composant ». Elle est générée
   * depuis la fiche, donc une seule écriture ; elle paraît au survol dans la palette comme sur le
   * nœud ; et elle ne porte cette ligne que lorsqu'il y a quelque chose à dire.
   *
   * ELLE NE DÉPEND PAS DE LA LANGUE DE L'INTERFACE, mais de celle du MOTEUR VOCAL. Le lexique
   * anglais n'a aucun manque relevé : un nom parlé n'existe qu'en français, et c'est pourquoi ce
   * champ ne se traduit pas.
   */
  seDit?: string;
}

/** De quoi habiller un port : la couleur et la forme de son flux, et le nom de son type. */
export interface SourceTypes {
  couleurFlux: (type: string) => string;
  formeFlux: (type: string) => FormePort;
  libelleType: (type: string) => string;
}

type Port = { nom?: string; nomEn?: string; type?: string; ferme?: boolean };

const port = (p: Port, lang: string, types: SourceTypes): PortInfobulle => {
  const type = p.type ?? "";
  return {
    nom: (lang === "en" && p.nomEn ? p.nomEn : p.nom) ?? "",
    type,
    libelleType: types.libelleType(type),
    couleur: types.couleurFlux(type),
    forme: types.formeFlux(type),
  };
};

/** Nom, résumé et ports d'une fiche, dans la langue affichée. */
export function contenuInfobulle(def: FicheUI, lang: string, types: SourceTypes): ContenuInfobulle {
  return {
    nom: nomFiche(def, lang),
    resume: resumeFiche(def, lang),
    entrees: (def.entrees ?? []).filter((p) => !p.ferme).map((p) => port(p as Port, lang, types)),
    sorties: (def.sorties ?? []).filter((p) => !p.ferme).map((p) => port(p as Port, lang, types)),
    seDit: def.nomDicte,
  };
}

export interface Rectangle { left: number; top: number; right: number; bottom: number }
export interface Taille { largeur: number; hauteur: number }

/**
 * Où poser le panneau : à droite de l'entrée survolée, aligné sur son haut.
 *
 * La palette est collée au bord gauche et défile ; un panneau posé sans réfléchir sort
 * par le bas sur les dernières entrées d'une famille, et par la droite quand la fenêtre
 * est étroite — il bascule alors à gauche de l'entrée. Le résultat est toujours dans la
 * fenêtre, avec une marge, même si le panneau est plus grand qu'elle : mieux vaut un
 * panneau rogné en bas qu'un panneau dont le titre est hors champ.
 */
export function positionInfobulle(
  cible: Rectangle,
  panneau: Taille,
  fenetre: Taille,
  marge = 8,
): { left: number; top: number } {
  let left = cible.right + marge;
  if (left + panneau.largeur > fenetre.largeur - marge) {
    const aGauche = cible.left - marge - panneau.largeur;
    left = aGauche >= marge ? aGauche : Math.max(marge, fenetre.largeur - marge - panneau.largeur);
  }
  let top = cible.top;
  if (top + panneau.hauteur > fenetre.hauteur - marge) top = fenetre.hauteur - marge - panneau.hauteur;
  if (top < marge) top = marge;
  return { left: Math.round(left), top: Math.round(top) };
}

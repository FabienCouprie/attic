// ui/DessinSur.tsx — Le cadre où une vue pose un dessin SVG reçu en texte.
//
// C'EST LE SEUL CHEMIN D'UN TEXTE SVG VERS LA PAGE : `ui/dessin-sur.ts` refait le dessin balise par
// balise et écarte ce qui s'exécuterait, et ce cadre pose le résultat. Aucune vue n'écrit plus de
// HTML brut ; `src/docs/puits-html.test.ts` le tient.
//
// LE DESSIN EST POSÉ AVANT LA PEINTURE, par un effet de mise en page : le cadre ne paraît jamais vide
// le temps d'une image, comme il ne le paraissait pas quand React y écrivait le texte lui-même. Et il
// n'est refait que si le texte change : un nœud qui se redessine garde le sien, et l'animation SMIL
// qu'il porte ne repart pas de zéro.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { ATTRIBUT_DU_CADRE, dessinSur } from "./dessin-sur";

interface Props {
  /** Le texte SVG, tel que le nœud l'a reçu. */
  svg: string;
  className: string;
  /** Le cadre, pour la vue qui pilote le dessin posé (l'horloge de l'animation, calée sur le son). */
  boite?: RefObject<HTMLDivElement | null>;
}

export function DessinSur({ svg, className, boite }: Props) {
  const propre = useRef<HTMLDivElement | null>(null);
  const cadre = boite ?? propre;
  useLayoutEffect(() => {
    const hote = cadre.current;
    if (!hote) return;
    const { racines, ecartes } = dessinSur(svg, hote.ownerDocument);
    hote.replaceChildren(...racines);
    // CE QUI EST ÉCARTÉ SE DIT, au lieu de manquer au dessin sans raison : un graveur qui se mettrait à
    // écrire une balise que la liste ne connaît pas se lirait ici, et non à l'œil.
    if (ecartes.length > 0) console.warn(`[attic] dessin SVG : ${ecartes.length} forme(s) écartée(s) — ${ecartes.join(", ")}`);
  }, [svg, cadre]);
  // LE CADRE SE DÉSIGNE : une feuille de style n'est gardée que si son identifiant n'est porté par
  // rien d'autre qu'un dessin, et c'est à cet attribut qu'un dessin se reconnaît.
  return <div ref={cadre} className={className} {...{ [ATTRIBUT_DU_CADRE]: "" }} />;
}

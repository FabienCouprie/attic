// vues-domaine/ApercuDeSortie.tsx — La petite onde en face d'un port de sortie.
//
// ELLE DIT SI UNE SORTIE CONTIENT QUELQUE CHOSE avant qu'on la branche et qu'on l'écoute. L'exécuteur rend un
// aperçu par sortie dans son canal d'affichage (`AffichageDesSorties`) ; cette vue dessine celui de son rang,
// et ne calcule rien d'autre que son tracé. L'échelle, commune aux sorties d'un même calcul, est décidée
// par `audio/apercu-de-sorties.ts`.
//
// QUATRE ÉTATS, QUATRE ASPECTS :
//   - rien n'a été calculé : rien n'est dessiné, un trait passerait pour un silence ;
//   - la sortie porte un son : l'onde, avec sa crête au survol ;
//   - elle a été calculée et elle est muette : un trait gris ;
//   - le calcul ne la remplit pas (`null`) : « non calculée », et aucun trait.
//
// CE N'EST PAS LA VUE D'UN COMPOSANT PARTICULIER : tout exécuteur à plusieurs sorties audio qui rend des
// `apercus` la reçoit en ajoutant son identifiant à son entrée de `vues.tsx`.
import { useMemo } from "react";

import { versDb } from "../audio/decibels";
import { traduire } from "../i18n";
import type { AffichageDesSorties } from "../plugins/formes-des-canaux";
import type { VueProps } from "../ui/registre-vues";
import { affichageDe } from "./lire-canaux";
import { cheminOnde } from "./onde-piste";
import "./apercu-de-sortie.css";

/** Sous le plus petit pas d'un fichier 16 bits, −90 dBFS, une sortie est dite muette. */
const SILENCE = 1 / 32768;

/** Le repère du tracé. Sa largeur est étirée à la place du port, une colonne tous les pas. */
const HAUTEUR = 100;

export function ApercuDeSortie({ data, rang = 0 }: VueProps) {
  const apercu = affichageDe<AffichageDesSorties>(data)?.apercus?.[rang];
  const hauteurs = apercu && apercu.crete > SILENCE ? apercu.hauteurs : null;
  const pas = hauteurs ? hauteurs.length - 1 : 1;
  const trace = useMemo(() => (hauteurs ? cheminOnde(hauteurs, 0, pas, 0, HAUTEUR) : null), [hauteurs, pas]);
  if (apercu === undefined) return null;
  if (apercu === null) {
    return <span className="attic-apercu-sortie attic-apercu-absent" title={traduire("apercuSortie.absente")}>{traduire("apercuSortie.nonCalculee")}</span>;
  }
  if (!trace) return <span className="attic-apercu-sortie attic-apercu-muet" title={traduire("apercuSortie.silence")} />;
  return (
    <span className="attic-apercu-sortie" title={traduire("apercuSortie.crete", Math.round(versDb(apercu.crete)))}>
      <svg viewBox={`0 0 ${pas} ${HAUTEUR}`} preserveAspectRatio="none" aria-hidden="true"><path d={trace} /></svg>
    </span>
  );
}

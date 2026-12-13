// ui/ouvrir-pendant-une-prise.ts — Aucun projet ne s'ouvre pendant une prise : on dit laquelle arrêter.
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION LE 2026-12-13. « Importer un projet » pendant une prise de 11 s
// l'arrêtait, le micro se fermait, et le fichier était entier sous `prises/`. Mais ni le projet ouvert
// ni celui d'avant ne la portaient : elle n'était plus rattachée à rien, et rien ne le disait.
//
// CE QUE FABIEN A DÉCIDÉ (D35-B) : refuser d'ouvrir un autre projet tant qu'une prise tourne, en
// nommant le nœud qui enregistre. Les trois captures sont concernées : le micro, le son du système et
// le MIDI. LE REFUS VIENT AVANT TOUT DIALOGUE DE FICHIER, là où il y en a un : choisir un fichier pour
// se l'entendre refuser ensuite serait un geste perdu. « RECHARGER LE FICHIER », qu'offre l'avis d'un
// fichier changé ailleurs, remplace lui aussi le graphe et perdrait la prise de la même façon : il est
// refusé aussi, par sa propre phrase.
import { langueCourante, traduire } from "../i18n";
import { alerter } from "./boite-attic";
import { capturesEnCours, type SorteDeCapture } from "./captures-en-cours";
import { nomFiche } from "./libelles-fiche";
import { registreUI } from "./registre-actif";

/** La fiche du nœud de chaque sorte de capture : voir `ui/Inspector.tsx`, qui monte leurs panneaux. */
export const FICHE_DE_LA_SORTE: Record<SorteDeCapture, string> = {
  micro: "enregistreur-audio", systeme: "capture-systeme-audio", midi: "capture-midi",
};

/** Ce qu'on allait faire : ouvrir un autre projet, ou relire celui de la fenêtre. */
export type OuvertureRefusee = "ouvrir" | "recharger";

/**
 * Le nom que le canevas montre sur le nœud ; l'identifiant de sa fiche si le registre ne la connaît pas.
 * L'écran d'une chute le dit aussi (`ui/prises-sous-la-chute.tsx`).
 */
export function nomDuNoeud(sorte: SorteDeCapture): string {
  const ficheId = FICHE_DE_LA_SORTE[sorte];
  try {
    const def = registreUI().trouverDef(ficheId);
    return (def && nomFiche(def, langueCourante())) || ficheId;
  } catch { return ficheId; }
}

/** Le message du refus, ou `null` si aucune prise ne tourne. Deux nœuds de même nom n'en font qu'un. */
export function refusPendantUnePrise(
  quoi: OuvertureRefusee,
  sortes: readonly SorteDeCapture[] = capturesEnCours().map((c) => c.sorte),
  nommer: (s: SorteDeCapture) => string = nomDuNoeud,
): string | null {
  if (!sortes.length) return null;
  const [ouvre, ferme] = langueCourante() === "en" ? ["“", "”"] : ["« ", " »"];
  const noms = [...new Set(sortes.map(nommer))].map((n) => `${ouvre}${n}${ferme}`).join(", ");
  const cle = `prise.${quoi}Pendant${sortes.length > 1 ? "Plusieurs" : ""}`;
  return traduire(cle).replace("{noms}", noms);
}

/** Vrai si une prise tourne : le refus est dit, dans la boîte d'Attic (D41-A), et rien ne s'ouvre. */
export function refuserPendantUnePrise(quoi: OuvertureRefusee): boolean {
  const refus = refusPendantUnePrise(quoi);
  if (refus) void alerter(refus);
  return refus !== null;
}

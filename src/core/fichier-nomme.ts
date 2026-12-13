// core/fichier-nomme.ts — Le fichier qu'un nœud nomme sans le porter.
//
// UN NŒUD PEUT NOMMER UN FICHIER QU'IL N'A PLUS : un projet rouvert garde le nom et le chemin du
// fichier chargé (`core/saisies.ts`), et l'ouverture le relit de là ; si le fichier a été déplacé,
// effacé, ou si le projet vient d'une autre machine, le nœud reste avec le nom seul.
//
// CE QUI SE PASSAIT ALORS, mesuré le 2026-12-12 dans l'application : la réverbération rendait en
// silence une IR générée de 2,4 s au lieu de la sienne, le Sampler MIDI finissait « Terminé » sans un
// son, l'Entrée PDF tombait en erreur sans message, et le rapport d'ouverture n'en disait rien.
// Fabien a décidé le 2026-12-12 (V3 et V4) que la perte se dit : à l'ouverture, par le rapport, et au
// lancement, par une erreur du nœud qui nomme le fichier. Ce module est leur seule définition de
// « nommé sans être porté ».
import { GENRES_DE_SAISIE } from "./saisies";

export interface FichierNomme {
  /** Le nom du fichier, tel que la vue le montre ; vide si le nœud n'a gardé que son chemin. */
  nom: string;
  /** Son chemin sur le disque ; vide si le nœud n'en a jamais eu, en mode web par exemple. */
  chemin: string;
}

const texte = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * Le fichier de ce genre que le nœud nomme sans le porter ; `null` s'il le porte, ou s'il n'en nomme
 * aucun.
 *
 * `cheminRegle` est le réglage « Chemin » des fiches qui gardent là le leur, l'« Entrée PDF » par
 * exemple : leur genre n'a pas de champ de chemin à elles.
 *
 * `nomRegle` est la valeur du réglage qui nommait le fichier avant que le genre garde son nom, sous la
 * forme « nom@date » qui sert au cache : sans champ de nom, il en tient lieu, sa date ôtée. C'est tout ce
 * qu'un projet Pure Data d'avant le 2026-12-13 garde de son patch (H3). Le domaine le donne : le cœur
 * ne sait pas quelle fiche porte un tel réglage.
 */
export function fichierNommeAbsent(
  data: Record<string, unknown> | undefined, genre: string, cheminRegle = "", nomRegle = "",
): FichierNomme | null {
  const g = GENRES_DE_SAISIE[genre];
  if (!g?.fichier || !data) return null;
  const porte = data[g.fichier];
  if (typeof Blob !== "undefined" && porte instanceof Blob) return null;
  const nom = (g.nom ? texte(data[g.nom]) : "") || nomRegle.replace(/@\d+$/, "");
  const chemin = (g.chemin ? texte(data[g.chemin]) : "") || cheminRegle;
  return nom || chemin ? { nom, chemin } : null;
}

/** Le fichier, en une ligne : son chemin, qui porte son nom, ou son nom seul. */
export function fichierEnClair(f: FichierNomme): string {
  return f.chemin || f.nom;
}

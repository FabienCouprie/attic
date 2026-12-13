// plugins/fichier-attendu.ts — L'échec à rendre quand un nœud nomme un fichier qu'il ne porte plus.
//
// CE QUI SE PASSAIT AVANT, mesuré le 2026-12-12 dans l'application sur un projet rouvert qui avait
// perdu ses fichiers : la « Réverbération à convolution » rendait en silence une IR générée de 2,4 s
// au lieu de la sienne de 0,5 s, le « Sampler MIDI » finissait « Terminé » sans un son, l'« Entrée
// PDF » tombait en erreur sans message. Le code dit le reste : le « Classificateur de genre » retombe
// sur son modèle intégré puis sur l'heuristique, le « Séparateur IA » sur le modèle MDX embarqué. Le
// son changeait, et rien ne disait pourquoi.
//
// FABIEN A DÉCIDÉ LE 2026-12-12 (V4) QUE LE NŒUD ÉCHOUE ET NOMME LE FICHIER, et que la réverbération
// et les deux modèles offrent un « Retirer » qui revient à ce qu'ils font sans fichier. Un nœud qui n'a
// jamais eu de fichier n'est pas concerné : il garde son comportement d'avant, IR générée comprise.
//
// UN FICHIER SANS CHEMIN SE DIT AUTREMENT, décidé par Fabien le 2026-12-13 (R2). Mesuré dans
// l'application, une IR dont le projet ne garde que le nom faisait dire « Replacez-la à ce chemin »,
// sans aucun chemin. Chaque message a donc son pendant, qui demande de charger le fichier de nouveau.
//
// S'ÉCRIT EN DEUX LIGNES, comme `entreeAudio` de `plugins/lire-entree.ts` :
//
//     const manque = fichierManquant(ctx, "reponseImpulsionnelle", { cle: "msg.ir_introuvable", cleSansChemin: "msg.ir_introuvable_sans_chemin" });
//     if (manque) return manque;
import { traduire } from "../i18n";
import { fichierEnClair, fichierNommeAbsent } from "../core/fichier-nomme";

/** Le résultat d'échec, autant de valeurs que la fiche a de sorties. */
export interface FichierManquant {
  valeurs: null[];
  erreur: true;
  message: string;
}

interface OptionsFichierManquant {
  /** Le nombre de sorties de la fiche, une par défaut. */
  sorties?: number;
  /** Le message, avec `{__VAR_0__}` pour le fichier ; `msg.fichier_introuvable` par défaut. */
  cle?: string;
  /** Le message quand le projet ne garde que le nom du fichier ; `msg.fichier_introuvable_sans_chemin` par défaut. */
  cleSansChemin?: string;
  /** Le réglage « Chemin » des fiches qui gardent là le leur, l'« Entrée PDF ». */
  cheminRegle?: string;
  /** Le réglage qui nommait le fichier, « nom@date », pour les projets d'avant : le « Patch » de Pure Data. */
  nomRegle?: string;
}

/** L'échec à rendre quand le nœud nomme un fichier de ce genre sans le porter ; `null` sinon. */
export function fichierManquant(
  ctx: { noeud: { data: Record<string, unknown> } }, genre: string, options: OptionsFichierManquant = {},
): FichierManquant | null {
  const absent = fichierNommeAbsent(ctx.noeud.data, genre, options.cheminRegle ?? "", options.nomRegle ?? "");
  if (!absent) return null;
  return {
    valeurs: Array.from({ length: options.sorties ?? 1 }, () => null),
    erreur: true,
    message: traduire(absent.chemin
      ? options.cle ?? "msg.fichier_introuvable"
      : options.cleSansChemin ?? "msg.fichier_introuvable_sans_chemin", fichierEnClair(absent)),
  };
}

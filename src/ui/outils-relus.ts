// ui/outils-relus.ts — Les fichiers des sous-nœuds d'un outil, relus à l'ouverture et à la reprise de la séance.
//
// UN OUTIL PERDAIT LES FICHIERS DE SES SOUS-NŒUDS, mesuré le 2026-12-13 dans l'application. Une entrée
// audio et une réverbération groupées en outil étaient « Terminé » dans la séance ; après une reprise
// comme après une réouverture, l'outil échouait sur « Branche sans résultat : entree-audio », et aucun
// rapport ne paraissait. Une réverbération groupée rendait une IR générée de 2,4 s au lieu de la sienne.
// La définition d'un outil ne gardait ni le chemin ni l'IR (`serialiserMeta`), et rien ne relisait ses
// sous-nœuds : `rechargerFichiersPersistes` ne voit que les nœuds du canevas.
//
// FABIEN A DÉCIDÉ (H4-A) qu'un outil garde de chaque sous-nœud ce que la table garde d'un nœud, que
// l'ouverture et la reprise relisent ces fichiers DANS LA DÉFINITION DE L'OUTIL, et que le rapport nomme
// ce qui manque (`fichiersIntrouvables`, qui descend dans les outils). Ce module est la relecture.
//
// LA DÉFINITION EST RÉENREGISTRÉE, et non modifiée en place : `enregistrerMeta` la remplace dans la table
// que lit l'aplatissement, et l'écouteur de `ui/metasLocaux.ts` la réécrit sans ses fichiers, comme
// avant. Seuls les outils que le graphe emploie sont relus, imbriqués compris (`metasEmployes`) ; un outil
// dont aucun sous-nœud n'a reçu de fichier n'est pas réenregistré.
import { enregistrerMeta, metasEmployes, tousLesMetas, type MetaComposant } from "../core";
import { rechargerFichiersPersistes } from "./rechargerFichiers";

/** Les fichiers qu'un paquet porte pour les sous-nœuds d'un outil : par outil, par sous-nœud, par champ. */
export type FichiersDesOutils = ReadonlyMap<string, ReadonlyMap<string, Readonly<Record<string, Blob>>>>;

/** Les sous-nœuds, ceux qui ont un fichier dans le paquet étant des copies qui le portent. */
function avecCeQuePortePaquet(m: MetaComposant, portes: FichiersDesOutils | undefined): MetaComposant["sousNoeuds"] {
  const parSousNoeud = portes?.get(m.id);
  if (!parSousNoeud) return m.sousNoeuds;
  return m.sousNoeuds.map((sn) => {
    const champs = parSousNoeud.get(sn.id);
    return champs ? { ...sn, data: { ...sn.data, ...champs } } : sn;
  });
}

/**
 * Relit les fichiers des sous-nœuds des outils que ces nœuds emploient, et réenregistre chaque outil qui
 * en a reçu un. Rend les identifiants des outils réenregistrés.
 *
 * CE QUE LE PAQUET PORTE PASSE AVANT LE DISQUE, comme pour un nœud du canevas (`avecLesMedias`) : un
 * sous-nœud qui porte déjà son fichier n'est pas relu.
 */
export async function relireLesOutils(
  noeuds: readonly { data: { ficheId: string } }[], portes?: FichiersDesOutils,
): Promise<string[]> {
  const relus: string[] = [];
  for (const m of metasEmployes(noeuds, tousLesMetas())) {
    const avant = avecCeQuePortePaquet(m, portes);
    const apres = await rechargerFichiersPersistes(avant, { adresses: false });
    if (avant === m.sousNoeuds && apres.every((n, i) => n === avant[i])) continue;
    enregistrerMeta({ ...m, sousNoeuds: apres });
    relus.push(m.id);
  }
  return relus;
}

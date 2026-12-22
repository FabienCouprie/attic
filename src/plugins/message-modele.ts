// plugins/message-modele.ts — Ce qu'un nœud dit quand son modèle n'est pas encore sur le disque.
//
// POURQUOI UN SEUL ENDROIT. Chaque nœud à modèle a d'abord dit la chose à sa façon, ou ne l'a pas
// dite : une attente de plusieurs minutes passait pour un gel, et une taille écrite en dur était
// juste pour un paquet et fausse d'un facteur soixante pour un autre. La taille vient maintenant de
// l'inventaire du processus principal, et la note ne paraît que lorsqu'un paquet manque vraiment : un
// avertissement qui paraît à chaque exécution finit par ne plus rien vouloir dire.
//
// ═══ TROIS SORTES DE NŒUDS, ET UNE NOTE POUR CHACUNE (2026-12-21) ═══
//
// Une seule note servait à tous : « le modèle est récupéré d'abord, la première fois seulement ».
// Elle n'était vraie que de dix nœuds sur cinquante-quatre. Les autres l'affichaient, puis échouaient
// faute de modèle, et leur erreur ne disait le plus souvent qu'un chemin de fichier.
//
//   · LE MOTEUR PREND SON PAQUET LUI-MÊME (`PRENNENT_LEUR_PAQUET`) : la note d'origine, qui est vraie ;
//   · LE NŒUD SE RABAT SUR HUGGING FACE (`SE_RABATTENT_SUR_HUGGING_FACE`) : il aboutit si le réseau
//     répond, et l'icône des modèles garde son paquet sur le disque ;
//   · TOUS LES AUTRES : ils ne peuvent pas aboutir, et la note renvoie à l'icône.
//
// LA TROISIÈME EST LE CAS PAR DÉFAUT, ET C'EST VOULU : un nœud neuf qu'on oublierait de classer
// enverra prendre un modèle qu'il aurait pris seul, ce qui ne trompe personne ; l'inverse promettait
// un téléchargement qui n'a jamais lieu. `electron/paquets-pris-par-les-moteurs.test.ts` confronte la première
// liste aux canaux du processus principal.
//
// ═══ LE RENVOI RESTE DANS L'ERREUR ═══
//
// La note d'avancement vit le temps que l'échec la remplace, souvent moins d'une seconde. Le manque
// est donc noté dans le recueil du nœud qui tourne, et le moteur l'écrit dans son message d'échec
// (`ouvrirRecueil`, `core/services-domaine.ts`). Rien ne s'écrit d'un nœud qui a réussi, ni d'un nœud
// dont le message nomme déjà l'icône.
//
// LE CHAMP `noeuds` DU MANIFESTE EST CE QUI RELIE un paquet à ses nœuds, et c'est ce module qui le
// lit. S'en tromper rend le message muet : `message-modele.test.ts` apparie les deux.
import { formaterOctets, type EtatModeles } from "../ui/etat-modeles";
import { traduire } from "../i18n";

/** Les nœuds dont le moteur, dans le processus principal, prend lui-même le paquet qui manque. */
export const PRENNENT_LEUR_PAQUET: ReadonlySet<string> = new Set([
  "bruitage-ia", "chanter-melodie", "composer-midi", "texte-image-klein", "texte-image-moss",
  "composer-midi-skytnt", "continuer-midi-skytnt",
  "accompagner-midi-midigenai", "continuer-midi-midigenai", "inserer-midi-midigenai",
]);

/** Les nœuds dont le worker prend chez Hugging Face ce que le disque n'a pas. */
export const SE_RABATTENT_SUR_HUGGING_FACE: ReadonlySet<string> = new Set([
  "tts-francais", "tts-kokoro", "tts-mms", "tts-speecht5", "dire-melodie",
]);

/**
 * Ce qui manque à ce nœud pour tourner : la taille à prendre, et les paquets concernés.
 *
 * `ecartes` NOMME LES PAQUETS QU'UN RÉGLAGE DU NŒUD ÉCARTE pour cette exécution. Le manifeste dit
 * ce dont un nœud PEUT avoir besoin ; un nœud qui choisit entre deux modèles n'a besoin que de
 * l'un, et annoncer l'autre ferait prendre un téléchargement qui ne sert pas.
 */
export function manqueAuNoeud(
  etat: EtatModeles | null | undefined,
  noeudId: string,
  ecartes: readonly string[] = [],
): { octets: number; paquets: string[] } | null {
  const modeles = etat?.modeles;
  if (!Array.isArray(modeles)) return null;
  let octets = 0;
  const paquets: string[] = [];
  for (const m of modeles) {
    if (!m?.noeuds?.includes(noeudId)) continue;
    if (ecartes.includes(m.id)) continue;
    // `partiel` compte comme absent : un fichier à moitié pris se reprend en entier.
    if (m.complet && !m.partiel) continue;
    octets += m.octets ?? 0;
    paquets.push(m.id);
  }
  return paquets.length > 0 ? { octets, paquets } : null;
}

/** La note de ce nœud, selon ce qui va se passer sans son modèle. Voir l'en-tête. */
function noteDuManque(noeudId: string, octets: number): string {
  const taille = formaterOctets(octets);
  if (PRENNENT_LEUR_PAQUET.has(noeudId)) return traduire("progress.modele.premiere_fois", taille);
  if (SE_RABATTENT_SUR_HUGGING_FACE.has(noeudId)) return traduire("progress.modele.repli", taille);
  return traduire("progress.modele.absent", taille);
}

/**
 * Le texte à afficher avant un calcul dont le modèle peut manquer.
 *
 * `action` est ce que le nœud dit de lui-même — « Génération du son… » — et il n'est pas touché :
 * homogénéiser veut dire que la NOTE SUR LE MODÈLE est la même partout, pas que les nœuds disent la
 * même chose de leur propre travail.
 */
export function texteAvecModele(
  action: string,
  etat: EtatModeles | null | undefined,
  noeudId: string,
  ecartes: readonly string[] = [],
): string {
  const manque = manqueAuNoeud(etat, noeudId, ecartes);
  if (!manque) return action;
  const note = noteDuManque(noeudId, manque.octets);
  return action ? `${action} ${note}` : note;
}

/** Ce qui manque au nœud qui tourne, s'il l'a annoncé et si son moteur ne le prend pas lui-même. */
interface RecueilDuModele { octets: number }

/** Les recueils ouverts, du plus ancien au plus récent. Le moteur n'exécute qu'un nœud à la fois. */
const recueils: RecueilDuModele[] = [];

/**
 * Ouvre le recueil d'un nœud. La fonction rendue le ferme, et rend la ligne à écrire dans le message
 * d'un nœud en échec dont le modèle manquait, ou rien.
 */
export function ouvrirRecueilDuModele(): (echec?: { message: string }) => string | undefined {
  const recueil: RecueilDuModele = { octets: 0 };
  recueils.push(recueil);
  return (echec) => {
    const i = recueils.lastIndexOf(recueil);
    if (i >= 0) recueils.splice(i, 1);
    if (!echec || recueil.octets === 0 || echec.message.includes(traduire("barre.modeles"))) return undefined;
    return traduire("progress.modele.absent", formaterOctets(recueil.octets));
  };
}

/** L'inventaire, ou `null` hors de l'application de bureau. */
async function inventaire(): Promise<EtatModeles | null> {
  const api = typeof window !== "undefined" ? window.api : null;
  if (!api?.modelesEtat) return null;
  try {
    return await api.modelesEtat();
  } catch {
    // Le processus principal n'est pas joignable : mieux vaut le message seul que pas de message.
    return null;
  }
}

/**
 * Annonce le travail, et ce que l'absence du modèle va lui faire.
 *
 * L'appel se place JUSTE AVANT le calcul bloquant : `onProgress` remplace la ligne d'état, donc un
 * message émis plus tôt serait recouvert et l'avertissement ne tiendrait pas pendant l'attente.
 * ET APRÈS LE CONTRÔLE DES ENTRÉES : un nœud qui échoue faute d'entrée n'a pas échoué faute de modèle,
 * et son message ne doit pas le dire. `ecartes` : voir `manqueAuNoeud`.
 */
export async function annoncerModele(
  ctx: { onProgress?: (texte: string) => void },
  noeudId: string,
  action: string,
  ecartes: readonly string[] = [],
): Promise<void> {
  // LE RECUEIL SE PREND AVANT L'ATTENTE : après elle, le nœud arrêté entre-temps a pu laisser la place.
  const recueil = recueils.at(-1);
  const etat = await inventaire();
  if (recueil && !PRENNENT_LEUR_PAQUET.has(noeudId)) recueil.octets = manqueAuNoeud(etat, noeudId, ecartes)?.octets ?? 0;
  const texte = texteAvecModele(action, etat, noeudId, ecartes);
  // RIEN À DIRE VEUT DIRE NE RIEN DIRE. Les nœuds dont l'avancement vient d'ailleurs — le score
  // esthétique, les deux voix — passent une action vide : quand le modèle est déjà là, le texte est
  // vide à son tour, et l'émettre effacerait la ligne d'état que le calcul est en train d'écrire.
  // Deux tests du score esthétique l'ont attrapé, l'un comptant un avancement de trop, l'autre
  // lisant une chaîne vide là où il attendait « A · ».
  if (texte) ctx.onProgress?.(texte);
}

// plugins/parametre-calcul.ts — Le périphérique sur lequel un modèle tourne, déclaré une fois.
//
// ═══ CE QUE CES IDENTIFIANTS SONT, ET POURQUOI ILS NE VALENT PAS PARTOUT ═══
//
// Ce sont les périphériques que comprennent les binaires joints par le PONT NATIF, ceux
// d'audio.cpp, d'acestep.cpp et de stable-diffusion.cpp : la chaîne vide pour « laisse le moteur
// choisir », puis `CPU`, `Vulkan0`, `Vulkan1`. Ils voyagent tels quels jusqu'au binaire, qui les lit.
//
// ═══ CUDA 0 N'EST PLUS OFFERT : AUCUN DES TROIS BINAIRES LIVRÉS NE LE CONNAÎT ═══
//
// Les trois sont des builds VULKAN (`scripts/outils-manifest.json`), et l'option échouait sur
// chacun, mesuré le 2026-10-31 sur la machine de développement : `audiocpp_cli` sort en code 1 sur
// « CUDA backend requested but it is not registered in this build », `ace-lm` sur « --device CUDA0
// not found. Available: Vulkan0 Vulkan1 CPU », `sd-cli` sur « backend 'CUDA0' was not found ». Le
// nœud tombait donc en erreur, pendant que l'inspecteur, qui ne trouvait pas l'identifiant dans sa
// liste, affichait « Automatique ».
//
// UN PROJET QUI LE PORTE RETOMBE SUR « AUTOMATIQUE », par `optionsHeritees` et non par un repli
// écrit dans chaque pont : `valeurCanoniqueChoix` (`i18n.tsx`) rend telle quelle une valeur qu'il ne
// reconnaît pas, et elle serait arrivée au binaire. « Automatique » plutôt qu'un numéro de carte,
// parce que ce numéro dépend de la machine : `Vulkan0` est le circuit intégré sur celle de
// développement.
//
// HUIT DÉCLARATIONS PORTAIENT CETTE LISTE, identiques identifiant pour identifiant, et rien ne
// les tenait ensemble. Un périphérique ajouté au moteur aurait dû être écrit huit fois, et c'est
// la neuvième copie — celle qu'on oublie — qui aurait fait diverger deux nœuds voisins.
//
// ═══ ET ELLE NE VAUT PAS POUR TOUS LES NŒUDS À MODÈLE, CE QUI EST MESURÉ ═══
//
// « Bruitage IA » passe par Stable Audio 3, qui tourne sous DIRECTML et non sous Vulkan ou CUDA :
// voir `electron/stable-audio-3.cjs`, dont la table des fournisseurs ne connaît que `auto`,
// `carte` et `processeur`. Lui donner CETTE liste-ci rendrait TROIS OPTIONS SUR QUATRE INERTES, et
// en silence : `FOURNISSEURS[calcul] ?? FOURNISSEURS.auto` retombe sur « auto » pour tout
// identifiant qu'il ne connaît pas. Un réglage qui ne peut rien changer est précisément ce que le
// contrat de composant interdit, et c'est pourquoi ce nœud garde son vocabulaire.
//
// DE MÊME, LES NŒUDS QUI TOURNENT DANS LA PAGE n'ont rien à faire de ces noms : `audio/ia.ts`
// choisit entre « CPU (WASM) » et « GPU (WebGPU) », et Demucs comme l'esthétique tournent sous
// `onnxruntime-node` en processeur dur. Trois moteurs, trois vocabulaires ; un seul est ici.
//
// ═══ LA PHRASE D'INVARIANCE APPARTIENT AU NŒUD, ET NON À LA LISTE ═══
//
// Chacun dit ce que le périphérique NE change PAS chez lui — les instants trouvés, les mots, les
// tours de parole, les notes, le texte rendu —, et « Restaurer un compressé » va jusqu'à donner
// sa mesure. C'est la seule part du texte qui diffère d'un nœud à l'autre, et c'est la seule qui
// vaut d'être lue : elle est donc passée en argument plutôt que perdue dans la mise en commun.
//
// ═══ LES DEUX FABRIQUES PASSENT PAR `reglagePartage` (`plugins/fiche.ts`) ═══
//
// C'est ce qui garde le nom « Calcul » littéral. Un objet rendu tel quel l'élargissait à `string`,
// et chaque fiche qui reprenait le réglage perdait la vérification de tous ses noms.
import { reglagePartage } from "./fiche";

/**
 * Les périphériques que les binaires du pont acceptent. La chaîne vide les laisse choisir.
 *
 * UNE LISTE ET NON UN CHAMP LIBRE. Le contrat des réglages le dit : dès qu'on peut mettre une
 * glissière, une liste déroulante ou un sélecteur, il faut le faire, et le champ libre n'est
 * légitime que pour ce qui n'est pas une valeur. Les périphériques sont une poignée de noms que
 * le moteur reconnaît ; ils se choisissent, ils ne s'écrivent pas.
 */
const CALCULS = [
  { id: "", fr: "Automatique", en: "Automatic" },
  { id: "CPU", fr: "Processeur", en: "Processor" },
  { id: "Vulkan0", fr: "Vulkan 0", en: "Vulkan 0" },
  { id: "Vulkan1", fr: "Vulkan 1", en: "Vulkan 1" },
];

/** Les identifiants, pour le garde qui refuse qu'une seconde liste apparaisse ailleurs. */
export const IDS_CALCUL: readonly string[] = CALCULS.map((c) => c.id);

/**
 * Les valeurs retirées de la liste, et l'identifiant qu'un projet qui les porte lit désormais.
 *
 * L'IDENTIFIANT ET SON LIBELLÉ : l'inspecteur enregistre le premier, un graphe écrit à la main peut
 * porter le second, que `valeurCanoniqueChoix` résolvait par son rang. Aucun graphe livré ne porte
 * l'un ou l'autre, relevé le 2026-10-31. Voir l'en-tête pour la raison du retrait.
 */
export const CALCULS_RETIRES: Readonly<Record<string, string>> = { CUDA0: "", "CUDA 0": "" };

const COMMUN_FR = "« Automatique » laisse le moteur prendre ce qu'il juge le meilleur, ce qui n'est"
  + " pas toujours la carte graphique : une machine à deux cartes expose souvent le circuit intégré"
  + " en premier, et les deux numéros sont là pour les départager. « Processeur » tourne partout,"
  + " et bien plus lentement.";

const COMMUN_EN = "« Automatic » lets the engine take what it deems best, which is not always the"
  + " graphics card: a machine with two cards often exposes the integrated one first, and the two"
  + " numbers are there to tell them apart. « Processor » runs everywhere, and far more slowly.";

/**
 * Le réglage de périphérique d'un nœud du pont.
 *
 * `invariance` dit ce que le choix NE change PAS sur CE nœud — ce que l'utilisateur a besoin de
 * savoir avant d'y toucher. L'omettre ne laisse que le texte commun, ce qui convient aux nœuds
 * dont le rendu varie légitimement d'un périphérique à l'autre.
 */
export const parametreCalcul = (invariance?: string, invarianceEn?: string) => reglagePartage({
  nom: "Calcul", nomEn: "Compute", type: "choix" as const,
  options: CALCULS.map((c) => c.fr), optionsEn: CALCULS.map((c) => c.en),
  optionIds: CALCULS.map((c) => c.id),
  optionsHeritees: CALCULS_RETIRES,
  defaut: "Automatique", defautEn: "Automatic",
  doc: `Le périphérique de calcul.${invariance ? ` ${invariance}` : ""} ${COMMUN_FR}`,
  docEn: `The compute device.${invarianceEn ? ` ${invarianceEn}` : ""} ${COMMUN_EN}`,
});

/** Le réglage sans phrase d'invariance, pour les nœuds qui n'en déclarent pas. */
export const PARAMETRE_CALCUL = parametreCalcul();

// ═══ LE SECOND VOCABULAIRE : DIRECTML, ET IL EST DÉCLARÉ ICI POUR LA MÊME RAISON ═══
//
// Les nœuds qui tournent sous `onnxruntime-node` ne choisissent pas entre Vulkan et CUDA mais
// entre le processeur et la carte, DirectML n'exposant qu'elle. Deux nœuds l'emploient, et ils
// l'écrivaient chacun de leur côté — la même duplication que celle du pont, en plus petit.
//
// « AUTOMATIQUE » REPLIE, LES DEUX AUTRES NON, et ce n'est pas un détail de style : le paquet
// musical de Stable Audio est exporté en int4, que DirectML refuse à l'initialisation avec
// `80070057`. Qui demande un périphérique veut savoir s'il répond, et non obtenir l'autre sans
// être prévenu.

const CALCULS_DML = [
  { id: "auto", fr: "Automatique", en: "Automatic" },
  { id: "carte", fr: "Carte graphique", en: "Graphics card" },
  { id: "processeur", fr: "Processeur", en: "Processor" },
];

/** Les identifiants DirectML, pour le garde. */
export const IDS_CALCUL_DML: readonly string[] = CALCULS_DML.map((c) => c.id);

const DML_FR = "« Automatique » essaie la carte graphique et retombe sur le processeur si elle"
  + " refuse le modèle. « Carte graphique » et « Processeur » imposent l'un ou l'autre, et"
  + " signalent un refus plutôt que d'employer l'autre sans prévenir. Sur une machine à plusieurs"
  + " cartes, la carte graphique est celle que le système désigne comme la plus performante. Les"
  + " cartes de la machine suivent dans la liste, par leur nom, pour en imposer une autre ; un graphe"
  + " qui nomme une carte absente de la machine où il s'ouvre refuse de s'exécuter plutôt que d'en"
  + " prendre une autre. Sous Linux, où DirectML n'existe pas, aucune carte n'est offerte, « Carte"
  + " graphique » refuse et « Automatique » calcule au processeur.";

const DML_EN = "« Automatic » tries the graphics card and falls back to the processor if it"
  + " refuses the model. « Graphics card » and « Processor » impose one or the other, and report"
  + " a refusal rather than using the other without warning. On a machine with several cards, the"
  + " graphics card is the one the system designates as the highest-performing. The machine's cards"
  + " follow in the list, by name, to impose another one; a graph that names a card absent from the"
  + " machine where it opens refuses to run rather than take another. On Linux, where DirectML does"
  + " not exist, no card is offered, « Graphics card » refuses and « Automatic » computes on the"
  + " processor.";

// ═══ UNE CARTE NOMMÉE, ENREGISTRÉE PAR SON NOM ═══
//
// Décision de Fabien du 2026-12-05 : le réglage offre aussi les cartes de la machine, par le nom que
// Chromium leur donne, et une carte absente de la machine est refusée. La valeur enregistrée est
// `carte:` suivi de ce nom ; le préfixe est déclaré sur le réglage (`prefixeMachine`), ce qui la
// fait reconnaître à l'exécution au lieu de la remplacer par le défaut. Le processus principal porte
// le même préfixe, et c'est lui qui trouve le numéro ou refuse : voir `electron/calcul-automatique.cjs`.

/** Le préfixe d'une carte nommée ; `electron/calcul-automatique.cjs` porte le même. */
export const PREFIXE_CARTE = "carte:";

/** Les cartes de la machine, pour la liste de l'inspecteur ; vide hors de l'application de bureau. */
export async function cartesDeLaMachine(): Promise<{ valeur: string; libelle: string }[]> {
  const api = typeof window !== "undefined" ? (window as unknown as { api?: { cartesDirectML?: () => Promise<unknown> } }).api : undefined;
  const liste = await api?.cartesDirectML?.();
  return Array.isArray(liste)
    ? liste.filter((c) => typeof c?.valeur === "string" && typeof c?.nom === "string").map((c) => ({ valeur: c.valeur, libelle: c.nom }))
    : [];
}

/** Le réglage de périphérique d'un nœud qui tourne sous `onnxruntime-node`. */
export const parametreCalculDirectML = (mesure?: string, mesureEn?: string) => reglagePartage({
  nom: "Calcul", nomEn: "Compute", type: "choix" as const,
  options: CALCULS_DML.map((c) => c.fr), optionsEn: CALCULS_DML.map((c) => c.en),
  optionIds: CALCULS_DML.map((c) => c.id),
  prefixeMachine: PREFIXE_CARTE,
  defaut: "Automatique", defautEn: "Automatic",
  doc: `Le périphérique de calcul.${mesure ? ` ${mesure}` : ""} ${DML_FR}`,
  docEn: `The compute device.${mesureEn ? ` ${mesureEn}` : ""} ${DML_EN}`,
});

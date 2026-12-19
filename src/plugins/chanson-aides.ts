// plugins/chanson-aides.ts — Ce que les six nœuds d'ACE-Step partagent : les langues, le
// périphérique, les réglages de rendu, les canaux et le passage d'un audio au processus principal.
//
// UN FICHIER D'AIDES ET NON UN IMPORT CROISÉ. `chanson-locale.ts` porte les deux nœuds de départ
// et `chanson-variantes.ts` les quatre autres ; si l'un tirait ces pièces de l'autre, le cycle
// d'imports laisserait un tableau de réglages à `undefined` au moment où une fiche l'étale, selon
// l'ordre d'évaluation des modules. Les pièces communes n'ont donc aucune dépendance sur les
// fiches, et les deux fichiers de fiches en dépendent tous les deux.
import { langueCourante, traduire } from "../i18n";
import { lecteurDe, reglagePartage, type ContexteQuiDeclare } from "./fiche";
import { entreeAudio, sansEntree } from "./lire-entree";
import { PARAMETRE_CALCUL } from "./parametre-calcul";
import { messageEchecPont } from "./pont-electron";
import { relayerProgression } from "./progression-pont";
import type { ContexteDeRelais } from "./progression-pont";
import type { RuntimeAudio, ValeurAudio } from "../audio/types-domaine";
import type { ContexteExecution, ParametreDef } from "../core";
import type { DemandeA, ReponseDe } from "../../types/canaux-des-moteurs";

/**
 * Les dix langues que l'amont donne pour les mieux tenues.
 *
 * LE MOTEUR N'EN VALIDE AUCUNE : il recopie ce qu'on lui passe, `xx` et `klingon` compris. La
 * liste ne peut donc pas venir de lui, et elle ne vient pas non plus des cinquante et quelques
 * langues que le modèle annonce pour les paroles : dix sont données comme les mieux chantées, et
 * ce sont celles-là. Au-delà, le chant se dégrade sans que rien ne prévienne.
 */
export const LANGUES = ["fr", "en", "es", "de", "it", "pt", "ru", "ja", "ko", "zh"];

/**
 * Les trois débruiteurs qu'un rendu peut prendre, et le paquet du manifeste qui porte chacun.
 *
 * L'IDENTIFIANT VOYAGE, JAMAIS LE FICHIER : `electron/acestep-plan.cjs` tient la correspondance
 * avec les noms de fichier et refuse ce qu'il ne connaît pas. Le paquet sert à l'annonce du
 * téléchargement, qui ne doit parler que du débruiteur choisi ; `choix-modele-chanson.test.ts`
 * apparie les trois tables.
 *
 * MESURÉ LE 2026-10-31 sur un même plan, graine 4242, vingt secondes, RTX 2060 : un pas coûte le même
 * prix sur les deux (8,56 s et 8,71 s pour huit pas), la base prend cinquante pas quand on la laisse
 * faire (53,6 s), la carte reste à 2 004 Mio, et les deux rendent un morceau différent du même
 * plan (corrélation 0,16 à 0,20).
 *
 * LE SFT EST ARRIVÉ LE 2026-12-09, à la demande du propriétaire : le modèle de base affiné, cinquante
 * pas comme elle, le même temps de rendu et la même place sur la carte, mesurés le même jour.
 */
export const MODELES_RENDU = [
  { id: "rapide", fr: "Rapide", en: "Fast", paquet: "acestep-debruiteur" },
  { id: "base", fr: "Base", en: "Base", paquet: "acestep-debruiteur-base" },
  { id: "sft", fr: "SFT", en: "SFT", paquet: "acestep-debruiteur-sft" },
] as const;

/** Le choix du débruiteur, sur les quatre rendus qui peuvent prendre l'un ou l'autre. */
export const PARAMETRE_MODELE = reglagePartage({
  nom: "Modèle", nomEn: "Model", type: "choix" as const,
  options: MODELES_RENDU.map((m) => m.fr), optionsEn: MODELES_RENDU.map((m) => m.en),
  optionIds: MODELES_RENDU.map((m) => m.id),
  defaut: MODELES_RENDU[0].fr, defautEn: MODELES_RENDU[0].en,
  doc: "Le débruiteur qui rend le son. « Pas de débruitage » à zéro, « Rapide » débruite en huit pas, « Base » et « SFT » en cinquante, ce qui allonge le calcul d'autant. Chacun rend un morceau différent du même plan. « SFT » est le modèle de base affiné par apprentissage supervisé. « Base » et « SFT » sont deux fichiers de modèle de plus, pris depuis le panneau des modèles.",
  docEn: "The denoiser that renders the sound. With « Denoising steps » at zero, « Fast » denoises in eight steps, « Base » and « SFT » in fifty, which lengthens the computation as much. Each renders a different piece from the same plan. « SFT » is the base model refined by supervised fine-tuning. « Base » and « SFT » are two further model files, taken from the models panel.",
});

/**
 * Le débruiteur choisi, à passer au pont.
 *
 * SEULES LES FICHES QUI OFFRENT CE CHOIX L'APPELLENT, et le compilateur exige qu'elles déclarent
 * « Modèle ». « Accompagner une voix » ne l'offre pas : elle ne l'appelle pas, et le pont ne reçoit
 * rien, ce qui laisse `electron/acestep-plan.cjs` donner à sa tâche le modèle de base. Avant, le rendu
 * commun lisait « Modèle » pour tous, et retombait sur la chaîne vide chez elle.
 */
export function modeleChoisi<N extends string>(ctx: ContexteQuiDeclare<N, "Modèle">) {
  const id = lecteurDe<"Modèle">(ctx).paramTexte("Modèle", "");
  return id ? { modele: id } : {};
}

/**
 * Le message d'un rendu que le processus principal a refusé.
 *
 * LE CAS, RELEVÉ PAR FABIEN LE 2026-12-09 : « Reprendre une chanson » sur « SFT » ne rendait rien.
 * Son application de développement tournait depuis 01:07:31, et `E:\attic` avait reçu le SFT à
 * 02:02:45. La page, servie par Vite, offrait « SFT », et le panneau, qui relit le manifeste à chaque
 * appel, l'a fait prendre ; le processus principal, lui, avait chargé `electron/acestep-plan.cjs` au
 * démarrage, avec deux débruiteurs, et répondait « Modèle inconnu : « sft ». ». C'est le cas de
 * `pont-electron.ts` pour un canal absent, sur un choix au lieu d'un canal.
 *
 * LE REFUS N'EST TRADUIT QUE POUR UN CHOIX QUE LA PAGE OFFRE : la page et le processus principal ne
 * peuvent alors être en désaccord que si l'un est plus vieux que l'autre. Un identifiant que la page
 * ne connaît pas non plus (un graphe d'une autre version) garde le refus brut. La reconnaissance se
 * fait sur le texte du processus principal, qui est celui de son ancienne version : il n'y a pas d'autre
 * signe à lire, et ne pas reconnaître rend le message brut, comme avant.
 */
export function messageRefusRendu(journal: string | undefined, modele: unknown): string {
  const texte = journal ?? "";
  const choix = MODELES_RENDU.find((m) => m.id === modele);
  if (choix && texte.includes(`Modèle inconnu : « ${choix.id} »`)) {
    return traduire("msg.chanson.modelePrincipalPerime", langueCourante() === "en" ? choix.en : choix.fr);
  }
  return texte.slice(-240);
}

/**
 * Les paquets que le choix écarte, pour que l'annonce du téléchargement n'en parle pas.
 *
 * LE MANIFESTE RELIE LES DEUX DÉBRUITEURS AUX QUATRE RENDUS, puisque chacun peut servir ; c'est le
 * réglage qui dit lequel sert à cette exécution. Sans cette exclusion, choisir le rapide ferait
 * annoncer les 1,9 Go de la base, et l'inverse.
 */
export function paquetsEcartes<N extends string>(ctx: ContexteQuiDeclare<N, "Modèle">): string[] {
  const id = lecteurDe<"Modèle">(ctx).paramTexte("Modèle", MODELES_RENDU[0].id) || MODELES_RENDU[0].id;
  return MODELES_RENDU.filter((m) => m.id !== id).map((m) => m.paquet);
}

/**
 * La correction DCW, sur les quatre rendus qui choisissent leur débruiteur.
 *
 * ELLE EST DÉCOCHÉE PAR DÉFAUT, par décision du propriétaire du 2026-12-07, et décochée elle ne
 * transmet rien : la requête du moteur reste celle d'avant ce réglage. Cochée, le processus principal
 * écrit les trois champs de `DCW_OFFICIEL` (`electron/acestep-plan.cjs`), où sont la mesure et ses
 * réserves : l'aigu revient sur les deux débruiteurs, et sur le rapide la voix se dégrade, une prise.
 *
 * HORS DE `PARAMETRES_RENDU`, COMME « Modèle ». « Accompagner une voix » étale cette liste, et la
 * même décision ne lui offre pas la correction : rien n'y est mesuré, sa tâche ne tournant que sur la
 * base. Les quatre fiches qui l'offrent la déclarent donc une à une, à côté de « Modèle ».
 */
export const PARAMETRE_DCW = reglagePartage({
  nom: "Correction DCW", nomEn: "DCW correction", type: "case" as const, defaut: 0,
  doc: "Correction différentielle dans le domaine des ondelettes, appliquée à chaque étape de débruitage en mode double, à 0,05 sur la bande basse et 0,02 sur la bande haute. Cochée, le rendu gagne de l'aigu, sur « Rapide » comme sur « Base », et une voix peut y perdre de sa netteté. Décochée, aucune correction n'est appliquée.",
  docEn: "Differential correction in the wavelet domain, applied at every denoising step in double mode, at 0.05 on the low band and 0.02 on the high band. Checked, the render gains treble, on « Fast » as on « Base », and a voice may lose some of its clarity. Unchecked, no correction is applied.",
});

/**
 * La correction DCW à passer au pont, ou rien.
 *
 * DÉCOCHÉE, LE CHAMP RESTE ABSENT, et c'est ce qui garde la requête d'avant : `appliquerTache`
 * n'écrit les champs du moteur que sur `true`. Seules les fiches qui déclarent le réglage l'appellent,
 * et le compilateur l'exige.
 */
export function dcwDe<N extends string>(ctx: ContexteQuiDeclare<N, "Correction DCW">) {
  return lecteurDe<"Correction DCW">(ctx).paramNombre("Correction DCW", 0) >= 0.5 ? { dcw: true } : {};
}

/**
 * Les réglages que tout rendu partage : le débruitage, le périphérique et le découpage du
 * décodage. Les quatre nœuds qui appellent le moteur de rendu les portent tous, et aucun ne les
 * recopie.
 *
 * ZÉRO DONNE LA VALEUR DU MODÈLE, pour les pas comme pour le glissement : le champ n'est pas posé,
 * et le moteur résout seul huit pas et trois sur le rapide, cinquante et un sur la base, mesuré le
 * 2026-10-31. C'est ce qui permet de changer de débruiteur sans retoucher deux réglages taillés pour
 * l'autre.
 */
export const PARAMETRES_RENDU = [
  reglagePartage({ nom: "Pas de débruitage", nomEn: "Denoising steps", type: "nombre" as const, plage: [0, 50], pas: 1, defaut: 0,
    doc: "Nombre d'étapes de débruitage. À zéro, celui du modèle : huit pour « Rapide », cinquante pour « Base » et « SFT ».",
    docEn: "Number of denoising steps. At zero, the model's own: eight for « Fast », fifty for « Base » and « SFT »." }),
  reglagePartage({ nom: "Glissement", nomEn: "Shift", type: "nombre" as const, plage: [0, 6], pas: 0.5, defaut: 0,
    doc: "Déplace les instants auxquels le débruitage travaille. À zéro, la valeur du modèle : trois pour « Rapide », un pour « Base » et « SFT ».",
    docEn: "Moves the instants at which denoising works. At zero, the model's own value: three for « Fast », one for « Base » and « SFT »." }),
  // LE SEUL RÉGLAGE DONT L'EFFET SUR LE SON EST NET, et il n'était offert que par un nœud sur six.
  // Le moteur lit `guidance_scale` et `acestep-plan.cjs` sait l'écrire depuis l'origine ; seul
  // « Accompagner une voix » le passait, de sorte que les cinq autres rendus tournaient sur le
  // défaut du moteur sans que personne puisse y toucher.
  //
  // MESURÉ SUR UN MÊME PLAN, MÊME GRAINE, dix secondes, sur une RTX 2060 :
  //
  //   non posé   −23,62 dB   centroïde 2 626 Hz   6,64 % de l'énergie au-dessus de 10 kHz
  //   3          −22,20 dB   centroïde 2 375 Hz   5,92 %
  //   7,5        −21,67 dB   centroïde 2 684 Hz   7,60 %
  //   15         −19,81 dB   centroïde 2 866 Hz   10,37 %
  //
  // La tendance est monotone de 3 à 15, là où le même banc sur « Pas de débruitage » ne donnait
  // que du bruit : 2 866, 3 007, 2 686 et 2 821 Hz pour 8, 16, 32 et 50 pas, soit quatre fois le
  // temps pour rien. C'est donc ici que se règle le son, et non là.
  //
  // ZÉRO DONNE LA VALEUR DU MODÈLE, comme pour les pas et le glissement : la page ne transmet rien,
  // et `electron/acestep-plan.cjs` pose un sur « Rapide », sept et demi sur « Base » et sept sur
  // « SFT » (ce dernier par décision du propriétaire du 2026-12-09). Le moteur,
  // lui, ne fait pas suivre : absent, son guidage vaut 1,0 pour tous, la base comprise.
  //
  // LE DÉFAUT EST ZÉRO SUR LES QUATRE RENDUS DEPUIS LE 2026-12-07, par décision du propriétaire. Il
  // était de 7,5 sur les deux débruiteurs. Mesuré ce jour-là sur une voix seule de vingt secondes,
  // quatre plans : de 1 à 7,5, le rapport harmoniques sur bruit médian du rapide baisse sur quatre
  // plans sur quatre, de 1,8 dB en moyenne, et le moteur avertit lui-même qu'un guidage au-dessus
  // de 1 sature un modèle distillé ; celui de la base passe de 15,5 à 18,4 dB, une seule prise. La
  // table, ses mesures et leurs réserves sont dans `acestep-plan.cjs`.
  //
  // CE QUE CELA CHANGE AUX GRAPHES DÉJÀ ENREGISTRÉS. Un projet qui porte « Guidage » à 7,5 le
  // garde, sur l'un comme sur l'autre débruiteur. Un projet écrit avant ce réglage ne porte pas la
  // clé : il retombe ici, et retrouve sur « Rapide » la requête qu'il envoyait alors. Un projet qui
  // porte zéro sur « Base » rend désormais à 7,5 là où le moteur prenait 1,0 ; un le lui rend.
  //
  // CE QUE 7,5 COÛTAIT AUX TROIS RENDUS QUI PARTENT D'UN AUDIO, mesuré sur une reprise de dix
  // secondes :
  //
  //   sans guidage   corrélation à la source 0,2099   centroïde 4 995 Hz   15,96 % au-dessus de 10 kHz
  //   à 7,5          corrélation à la source 0,1408   centroïde 4 461 Hz   13,82 %
  //
  // DEUX CHOSES À EN TIRER. La reprise perdait un tiers de sa ressemblance à ce qu'on lui demande
  // de reprendre. Et elle devenait MOINS brillante, c'est-à-dire l'inverse de ce que le guidage
  // fait sur une génération sans source, où il monte l'aigu : le raisonnement qui vaut pour
  // « Rendre une chanson » ne se transporte donc pas tel quel ici.
  //
  // CE QUE LA MESURE NE DIT PAS : qu'un guidage haut sonne MIEUX, ni qu'un guidage bas sonne mieux.
  // Elle dit qu'il monte le niveau et l'aigu, et qu'il abaisse la périodicité de la voix sur le
  // rapide ; en diffusion, le prix habituel en est la saturation et les artefacts, et cela s'écoute.
  reglagePartage({ nom: "Guidage", nomEn: "Guidance", type: "curseur" as const, plage: [0, 20], pas: 0.5, defaut: 0,
    doc: "Poids de la description du plan dans le rendu. À zéro, celui du modèle : un pour « Rapide », sept et demi pour « Base », sept pour « SFT ». En montant, le rendu suit la description de plus près, et le risque d'artefacts croît avec elle. Sur un rendu qui part d'une entrée « Audio », monter le guidage éloigne aussi le résultat de cet audio.",
    docEn: "How much weight the plan's description carries in the render. At zero, the model's own: one for « Fast », seven and a half for « Base », seven for « SFT ». Higher up, the render follows the description more closely, and the risk of artefacts grows with it. On a render that starts from an « Audio » input, raising the guidance also moves the result away from that audio." }),
  PARAMETRE_CALCUL,
  reglagePartage({ nom: "Tuile du décodeur", nomEn: "Decoder tile", type: "nombre" as const, plage: [64, 1024], pas: 64, defaut: 256,
    unite: "trames", uniteEn: "frames",
    doc: "Trames latentes décodées d'un bloc, à vingt-cinq par seconde. La mémoire demandée suit cette taille, et non la durée du morceau.",
    docEn: "Latent frames decoded at once, at twenty-five per second. The memory required follows this size, not the piece's length." }),
  reglagePartage({ nom: "Recouvrement", nomEn: "Overlap", type: "nombre" as const, plage: [0, 128], pas: 8, defaut: 32,
    unite: "trames", uniteEn: "frames",
    doc: "Trames décodées en plus de part et d'autre de chaque tuile, et jetées ensuite. C'est ce qui empêche une jointure de s'entendre.",
    docEn: "Frames decoded on each side of every tile, then dropped. This is what keeps a seam from being heard." }),
];

/** Les noms des réglages de rendu, tels que le compilateur les tient. */
type NomDeRendu = (typeof PARAMETRES_RENDU)[number]["nom"];

/** Les deux canaux du processus principal, nommes une fois : on les appelle et on les reconnait. */
export const CANAL_PLANIFIER = "acestep:planifier";
export const CANAL_RENDRE = "acestep:rendre";

export const api = () => (globalThis as unknown as Window).api;

/**
 * Un audio d'entrée en octets de WAV, ou néant si rien n'est branché.
 *
 * LE MOTEUR NE LIT QUE DES FICHIERS pour l'audio source et pour le timbre : la requête JSON ne
 * porte aucun des deux. Le processus principal les écrit sur disque, et c'est ici que la mémoire
 * du navigateur devient des octets transmissibles.
 */
export async function octetsWav(valeur: unknown): Promise<Uint8Array | undefined> {
  if (!(valeur instanceof AudioBuffer)) return undefined;
  const { bufferVersWavBlob } = await import("../audio/io");
  return new Uint8Array(await bufferVersWavBlob(valeur).arrayBuffer());
}

/** Branche l'avancement du moteur sur celui du nœud, et rend de quoi se débrancher. */
export function suivre(ctx: ContexteDeRelais) {
  return relayerProgression(ctx, api()?.acestepProgression);
}

/**
 * Le guidage à passer au moteur, ou rien.
 *
 * ZÉRO NE SE TRANSMET PAS : le champ reste absent, et `appliquerTache` pose alors le guidage du
 * débruiteur retenu, qu'il est seul à connaître quand c'est la tâche qui l'impose. Un zéro écrit
 * dans la requête ne suivrait pas le modèle : le moteur le lit comme 1,0 pour tous
 * (`pipeline-synth-ops.cpp` d'acestep.cpp).
 */
export function guidageDe<N extends string>(ctx: ContexteQuiDeclare<N, "Guidage">) {
  const g = lecteurDe<"Guidage">(ctx).paramNombre("Guidage", 0);
  return Number.isFinite(g) && g > 0 ? { guidage: g } : {};
}

/**
 * Les mêmes réglages de rendu, avec d'autres valeurs par défaut quand le modèle n'est pas le même.
 *
 * UN REMPLACEMENT SE NOMME PAR UN RÉGLAGE DE RENDU, et ne renomme rien : une clé mal écrite ne
 * remplacerait rien sans un mot, le compilateur la refuse.
 */
export function parametresRenduAvec(
  remplacements: { [Nom in NomDeRendu]?: Partial<Omit<ParametreDef, "nom">> },
): (typeof PARAMETRES_RENDU)[number][] {
  return PARAMETRES_RENDU.map((p) => {
    const r = remplacements[p.nom];
    return r ? { ...p, ...r } : p;
  });
}

/**
 * Les trois entrées que tout rendu partant d'un audio existant partage.
 *
 * QUATRE FICHES LES PARTAGENT, et c'est ce qui a fait manquer le sous-type du plan au premier
 * passage : la déclaration ne vit dans aucun tableau `entrees`, elle est posée ici et reprise par
 * « Reprendre la chanson », « Retoucher la chanson », « Prolonger la chanson » et « Accompagner une
 * voix ». Le garde de `plugins/sous-types-texte.test.ts` lit le REGISTRE, pas la source : il les a
 * nommées toutes les quatre.
 */
export const ENTREES_SOURCE = [
  { nom: "Plan", nomEn: "Plan", type: "texte" as const, sousType: "plan" as const },
  { nom: "Audio", nomEn: "Audio", type: "audio" as const },
  { nom: "Timbre", nomEn: "Timbre", type: "audio" as const, requis: false },
];

export const SORTIE_AUDIO = [{ nom: "Audio", type: "audio" as const, sousType: "stereo" as const }];

/**
 * Le paragraphe de la correction DCW, écrit une fois pour les quatre notices qui le portent : les
 * trois d'ici par `NOTICE_RENDU_FR`, et « Rendre une chanson », qui écrit ses réglages elle-même.
 */
export const NOTICE_DCW_FR =
  "« Correction DCW » applique à chaque étape de débruitage une correction différentielle dans le "
  + "domaine des ondelettes (Yu, Sun, Zeng, Chu et Zhan, 2026), en mode double, à 0,05 sur la "
  + "bande basse et 0,02 sur la bande haute. Cochée, le rendu gagne de l'aigu, sur « Rapide » comme "
  + "sur « Base », et une voix peut y perdre de sa netteté. Décochée, aucune correction n'est "
  + "appliquée.\n\n";
export const NOTICE_DCW_EN =
  "« DCW correction » applies at every denoising step a differential correction in the wavelet "
  + "domain (Yu, Sun, Zeng, Chu and Zhan, 2026), in double mode, at 0.05 on the low band and 0.02 "
  + "on the high band. Checked, the render gains treble, on « Fast » as on « Base », and a voice may "
  + "lose some of its clarity. Unchecked, no correction is applied.\n\n";

/** Le paragraphe des réglages partagés, écrit une fois pour toutes les notices qui le portent. */
export const NOTICE_RENDU_FR =
  "« Modèle » choisit le débruiteur qui rend le son. « Rapide », « Base » et « SFT » rendent chacun "
  + "un morceau différent du même plan ; « SFT » est le modèle de base affiné par apprentissage "
  + "supervisé. « Base » et « SFT » sont deux fichiers de modèle de plus, pris depuis le panneau des "
  + "modèles ; quand le modèle choisi est absent, le composant le signale et ne rend rien.\n\n"
  + NOTICE_DCW_FR
  + "« Pas de débruitage » décide du nombre d'étapes. À zéro, le modèle prend le sien : huit pour "
  + "« Rapide », cinquante pour « Base » et « SFT ». Le calcul s'allonge avec le nombre d'étapes.\n\n"
  + "« Glissement » déplace les instants auxquels le débruitage travaille. À zéro, le modèle prend "
  + "sa propre valeur : trois pour « Rapide », un pour « Base » et « SFT ».\n\n"
  + "« Guidage » décide du poids que la description du plan porte dans le rendu. À zéro, le modèle "
  + "prend le sien : un pour « Rapide », sept et demi pour « Base », sept pour « SFT ». En montant, "
  + "le rendu suit la description de plus près, et le risque d'artefacts croît avec elle. Sur un rendu "
  + "qui part d'une entrée « Audio », monter le guidage éloigne aussi le résultat de cet audio.\n\n"
  + "« Calcul » nomme le périphérique employé.\n\n"
  + "« Tuile du décodeur » et « Recouvrement » décident du découpage du décodage audio. La mémoire "
  + "demandée suit la taille de la tuile, jamais la durée du morceau. Le recouvrement est ce qui "
  + "empêche une jointure de s'entendre.\n\n";

export const NOTICE_RENDU_EN =
  "« Model » chooses the denoiser that renders the sound. « Fast », « Base » and « SFT » each render "
  + "a different piece from the same plan; « SFT » is the base model refined by supervised "
  + "fine-tuning. « Base » and « SFT » are two further model files, taken from the models panel; when "
  + "the chosen model is missing, the component reports it and returns nothing.\n\n"
  + NOTICE_DCW_EN
  + "« Denoising steps » decides the number of steps. At zero, the model takes its own: eight for "
  + "« Fast », fifty for « Base » and « SFT ». The computation lengthens with the number of steps.\n\n"
  + "« Shift » moves the instants at which denoising works. At zero, the model takes its own value: "
  + "three for « Fast », one for « Base » and « SFT ».\n\n"
  + "« Guidance » decides how much weight the plan's description carries in the render. At zero, "
  + "the model takes its own: one for « Fast », seven and a half for « Base », seven for « SFT ». "
  + "Higher up, the render follows the description more closely, and the risk of artefacts grows with "
  + "it. On a render that starts from an « Audio » input, raising the guidance also moves the result "
  + "away from that audio.\n\n"
  + "« Compute » names the device used.\n\n"
  + "« Decoder tile » and « Overlap » decide how the audio decoding is cut up. The memory required "
  + "follows the tile size, never the piece's length. The overlap is what keeps a seam from being "
  + "heard.\n\n";

export const NOTICE_TIMBRE_FR =
  "L'entrée « Timbre » reçoit un audio dont la couleur sonore est reprise ; elle est facultative.\n\n";
export const NOTICE_TIMBRE_EN =
  "The « Timbre » input receives an audio whose tone colour is taken up; it is optional.\n\n";

export const SORTIE_NOTICE_FR = "La sortie « Audio » rend le son, en stéréo à quarante-huit kilohertz.";
export const SORTIE_NOTICE_EN = "The « Audio » output returns the sound, in stereo at forty-eight kilohertz.";

/**
 * Le rendu commun aux nœuds qui partent d'un audio existant.
 *
 * `supplements` reçoit l'audio d'entrée pour ce qui en dépend : le prolongement a besoin de sa
 * durée, que seul le rendu connaît.
 *
 * L'ANNONCE DU MODÈLE EST PASSÉE EN FONCTION, ET NON FAITE ICI. `message-modele.test.ts` apparie
 * le champ `noeuds` du manifeste aux annonces en balayant les sources pour `annoncerModele(ctx,
 * "…")` : un identifiant transmis par variable échapperait à ce balayage, et l'appariement se
 * romprait sans que rien ne le dise. L'identifiant reste donc écrit en clair dans chaque fiche, et
 * c'est ce qui le rend vérifiable. L'ordre, lui, reste ici : on n'annonce pas de téléchargement
 * avant d'avoir constaté qu'il y a de quoi travailler.
 *
 * LA FICHE DÉCLARE TOUS LES RÉGLAGES DE RENDU, et le compilateur l'exige. `supplements` reçoit son
 * contexte sous ses propres noms : ce qu'elle y lit est vérifié comme dans son exécuteur. Le
 * débruiteur n'est pas lu ici, puisque « Accompagner une voix » ne l'offre pas : les fiches qui
 * l'offrent passent `modeleChoisi` dans leurs suppléments.
 */
export async function rendreSurAudio<N extends string>(
  ctx: ContexteQuiDeclare<N, NomDeRendu>, annoncer: () => Promise<unknown>,
  supplements: (ctx: ContexteExecution<ValeurAudio, RuntimeAudio, N>, source: AudioBuffer) => Partial<DemandeA<"acestep:rendre">>,
) {
  const lu = lecteurDe<NomDeRendu>(ctx);
  const pont = api();
  if (!pont?.acestepRendre) {
    return { valeurs: [null], erreur: true, message: traduire("msg.n_cessite_electron") };
  }
  const plan = ctx.entree(0);
  if (typeof plan !== "string" || plan.trim() === "") {
    return { valeurs: [null], erreur: true, message: traduire("msg.chanson.aucunPlan") };
  }
  const source = entreeAudio(ctx, 1);
  if (sansEntree(source)) return source;

  await annoncer();
  const [audioSource, audioTimbre] = [await octetsWav(source), await octetsWav(ctx.entree(2))];
  const debrancher = suivre(ctx);
  try {
    let r: ReponseDe<"acestep:rendre">;
    let propres: Partial<DemandeA<"acestep:rendre">> = {};
    try {
      propres = supplements(ctx, source);
      r = await pont.acestepRendre({
        plan, audioSource, audioTimbre,
        pas: lu.paramNombre("Pas de débruitage", 0),
        shift: lu.paramNombre("Glissement", 0),
        peripherique: lu.paramTexte("Calcul", "").trim(),
        tuile: lu.paramNombre("Tuile du décodeur", 256),
        recouvrement: lu.paramNombre("Recouvrement", 32),
        ...guidageDe(lu),
        ...propres,
      });
    } catch (erreur) {
      // Même cas que pour les deux premiers nœuds : le canal peut manquer au processus principal.
      return { valeurs: [null], erreur: true, message: messageEchecPont(erreur, CANAL_RENDRE) };
    }
    if (!r.ok || !r.donnees) {
      // UN PROCESSUS PRINCIPAL PLUS VIEUX QUE LA PAGE se dit en clair : voir `messageRefusRendu`.
      return { valeurs: [null], erreur: true, message: messageRefusRendu(r.journal, propres.modele) };
    }
    const { decoderBlob } = await import("../audio");
    const audio = await decoderBlob(new Blob([new Uint8Array(r.donnees)]), ctx.runtime);
    return {
      valeurs: [audio],
      message: traduire("msg.chanson.rendu",
        audio.duration.toFixed(1), String(audio.sampleRate), String(audio.numberOfChannels)),
    };
  } finally {
    debrancher();
  }
}

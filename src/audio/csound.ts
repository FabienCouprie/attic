// audio/csound.ts — Enveloppe autour de Csound compilé en WebAssembly.
//
// Csound est un langage de synthèse écrit en 1986 par Barry Vercoe au MIT, descendant direct
// de MUSIC 11 et donc de MUSIC V — la lignée qui a inventé la synthèse numérique. Il compte
// environ mille neuf cents opcodes, dont plusieurs n'ont aucun équivalent ailleurs, et son
// portage WebAssembly permet de le faire tourner ici sans rien installer.
//
// Un programme Csound se compose de deux parties, et cette séparation est sa marque de
// fabrique : l'ORCHESTRE définit des instruments, la PARTITION dit quand les jouer et avec
// quels arguments. Les deux tiennent dans un fichier CSD.
//
// Cinq pièges ont été trouvés à la mesure pendant l'intégration, et ce module existe
// surtout pour les enfermer une fois pour toutes :
//
//  1. UNE SEULE INSTANCE. Créer un Csound par rendu fonctionne trois fois puis se BLOQUE
//     sans erreur au quatrième. L'instance est donc unique, au niveau du module, et réutilisée
//     — cinq rendus successifs mesurés à 127, 124, 101, 97 puis 91 ms, sans fuite.
//  2. SON SYSTÈME DE FICHIERS N'ÉCRASE RIEN, et c'est le piège le plus vicieux des cinq parce
//     qu'il réussit silencieusement. Voir `nomDuContenu`.
//  3. LA SORTIE EST BRUTE, ET SE LIT APRÈS `cleanup()`. Le système de fichiers de
//     `@csound/browser` VIDE un fichier dès qu'on y écrit à la position zéro. Or `cleanup()` écrit
//     d'abord le dernier tampon de sortie, puis le WAV y réécrit son en-tête : il n'en restait que
//     les quatre-vingts octets de l'en-tête. Le WAV se lisait donc AVANT `cleanup()`, sans ce
//     dernier tampon, et le rendu s'arrêtait au multiple de 2 048 trames qui précède la fin de la
//     partition, jusqu'à 46 ms perdues (relevé du 2026-12-06). Une sortie sans en-tête (`-h`) n'a
//     rien à réécrire : lue après `cleanup()`, elle porte toutes les trames calculées. Mais rien ne
//     s'efface dans ce système de fichiers (`unlink` n'y fait rien) : chaque sortie lue est vidée
//     par le rendu suivant, qui y écrit un octet à la position zéro (voir `viderSorties`).
//  4. CSOUND CALCULE À LA FRÉQUENCE DU CONTEXTE AUDIO QUI LE PORTE, et ignore tout `sr` écrit
//     dans l'orchestre comme `--sample-rate`. Livré à lui-même, `@csound/browser` se crée un
//     contexte à la fréquence de la carte son, 48 kHz ici, et c'est le décodeur du navigateur qui
//     ramenait ensuite son rendu à la fréquence du projet : le son changeait d'une machine à
//     l'autre, et sa conversion passait par un autre moteur que celui d'Attic. L'instance reçoit
//     donc un contexte à la fréquence du projet, décision de Fabien du 2026-12-06 ; sa sortie se
//     lit à SA fréquence, et seul un projet qui en a changé depuis l'y fait porter, par le
//     rééchantillonneur d'Attic, comme toute autre sortie.
//  5. LA SORTIE PEUT DÉPASSER L'UNITÉ — crête de 2,18 mesurée sur un morphing spectral.
//     Csound ne limite pas, c'est à l'appelant de le faire.

import { bufferVersWavBlob } from "./io";
import { mixdownMono } from "./commun";

import { hauteurJouee, type Note } from "./note";
import { frequenceDeTravail } from "./frequence-de-travail";
import { frequenceDeNoteMidi } from "./commun";
import { convertirVersFrequence } from "./convertir-frequence";
/**
 * La fréquence de ce que le nœud rend : celle du projet.
 *
 * L'instance calcule à la fréquence que le projet avait quand elle a été créée (point 4) ; un rendu
 * n'y est porté que si le projet en a changé depuis. ELLE SUIT LE PROJET depuis le point 5 : elle
 * valait 44 100 en dur, de sorte qu'un projet déclaré à 48 kHz recevait du 44,1.
 */
export const FREQUENCE_ECH = () => frequenceDeTravail();

/**
 * Garde-fou : un orchestre qui ne s'arrête jamais ne doit pas figer le graphe.
 *
 * Un tampon de 4096 trames à 48 kHz fait douze appels par seconde de son : dix mille appels
 * couvrent donc largement un quart d'heure d'audio. Un plafond démesuré ne protégeait de
 * rien — avec quatre millions d'appels, un orchestre sans fin bloquait le graphe un quart
 * d'heure avant d'abandonner, et l'on ne savait pas pourquoi.
 */
const BLOCS_MAX = 10_000;

/**
 * Nombre de tentatives par rendu.
 *
 * Un rendu sur dix se perd : Csound annonce dans ses messages avoir écrit ses deux mille blocs
 * de huit kilo-octets, la partition va bien jusqu'à son terme, la crête annoncée est bonne — et
 * le fichier de sortie ne contient que son en-tête de quatre-vingts octets, avant comme après
 * `cleanup()`, à cinq lectures d'affilée. Les données n'arrivent jamais jusqu'au système de
 * fichiers virtuel, et rien du côté de l'appelant ne distingue un rendu perdu d'un rendu réussi
 * avant d'avoir lu le fichier.
 *
 * « JAMAIS DEUX DE SUITE » ÉTAIT FAUX, et c'est ce qui a fait monter ce nombre de trois à cinq.
 *
 * La première mesure portait sur quarante rendus : quatre pertes, toutes rattrapées à la première
 * reprise, d'où la conclusion que les pertes étaient indépendantes et que trois tentatives
 * ramenaient un rendu sur dix à un sur mille. Remesuré le 2026-10-24 sur CENT VINGT rendus, les
 * reprises rendues visibles dans la console :
 *
 *   9 pertes sur 129 tentatives                    7 % par tentative — le « un sur dix » tient
 *   7 rendus sur 120 perdent au moins une fois     5,8 %
 *   2 de ces 7 perdent une SECONDE fois            29 %, et non les ~7 % de l'indépendance
 *
 * Les pertes sont donc CORRÉLÉES : une instance qui vient d'en perdre une est quatre fois plus
 * susceptible d'en perdre une seconde. Avec ce conditionnel, trois tentatives laissent passer un
 * rendu sur deux cents — et non un sur mille. Cinq le ramènent à un sur deux mille quatre cents.
 *
 * UNE REPRISE NE COÛTE QUE SUR L'ÉCHEC, et le son est déjà écrit : il ne se réécrit pas. Monter ce
 * nombre n'a donc pas de prix sur les quatre-vingt-quatorze pour cent de rendus qui aboutissent du
 * premier coup.
 *
 * ET LA REPRISE COUVRE AUSSI LA PARTITION QUI NE SE TERMINE PAS, ce qui N'EST PAS ÉPROUVÉ et doit
 * être lu comme tel. `sansFin` sortait de la boucle, de sorte que les reprises ne protégeaient que
 * du mode ci-dessus. Ce second mode a été vu deux fois sur quatre-vingts rendus, puis zéro fois sur
 * cent vingt : environ un pour cent, trop rare pour qu'une reprise ait pu être observée en train de
 * le rattraper. La reprise est gardée parce qu'elle ne coûte rien et que le mode existe, non parce
 * qu'une mesure l'a validée.
 *
 * DEPUIS LA SORTIE BRUTE (2026-12-08), UNE PERTE SE RECONNAÎT AU COMPTE, et non plus à un fichier de
 * moins de 128 octets : la sortie doit porter chaque trame que l'instance dit avoir calculée. Relevé
 * le même jour sur « Particules » par défaut, six cents rendus de chaque voie sur une même instance :
 * l'ancienne boucle (WAV lu avant `cleanup()`) a rendu une fois l'en-tête seul, la nouvelle aucune
 * perte. Une contre zéro ne prouve pas que les pertes ont disparu : les tentatives restent.
 *
 * SAUF QUAND UNE NOTE A ÉTÉ REFUSÉE À L'INITIALISATION : voir `noteRefusee`. La cause est alors dans
 * l'orchestre, et la reprendre ne la change pas : relevé le 2026-11-27, cinq tentatives sur cinq
 * portaient la même INIT ERROR, sur diskin2, soundin et un fichier stéréo lu par une seule sortie.
 */
const TENTATIVES = 5;

export interface OptionsCsd {
  orchestre: string;
  partition: string;
  /** Options de ligne de commande supplémentaires. */
  options?: string[];
  nchnls?: number;
  ksmps?: number;
  /** Graine du hasard : Csound est reproductible si on la fixe. */
  graine?: number;
}

/**
 * Assemble un fichier CSD.
 *
 * `sr` n'est volontairement PAS écrit : le portage WebAssembly l'impose de toute façon, et
 * l'inscrire donnerait l'illusion d'un réglage qui n'en est pas un. `0dbfs = 1` fixe le
 * plein niveau à un, ce qui est la convention moderne et celle d'Attic.
 */
/**
 * Le nom du fichier de sortie tel qu'il est écrit dans le CSD.
 *
 * Il est SUBSTITUÉ par un nom unique juste avant le rendu : deux rendus ne doivent pas écrire
 * le même chemin, faute de quoi `readFile` rend une fois sur dix l'entrée de répertoire du
 * rendu précédent — c'est-à-dire l'en-tête de quatre-vingts octets laissé par son `cleanup()`,
 * et le nœud annonçait alors « l'orchestre n'a rien produit » sans rien avoir à se reprocher.
 * Mesuré à trois échecs sur vingt rendus identiques, zéro après.
 *
 * « .raw » ET NON PLUS « .wav » depuis le 2026-12-08 : le fichier n'a pas d'en-tête (`-h`), il
 * porte les échantillons en flottants de 32 bits, canaux entrelacés (point 3 de l'en-tête).
 */
export const NOM_SORTIE = "sortie.raw";

export function construireCsd(o: OptionsCsd): string {
  // « -b 4096 » fixe le tampon logiciel à 4096 trames, ce qui n'a rien d'esthétique : c'est
  // le nombre d'échantillons que Csound calcule par appel de `performBuffer`, donc le pas
  // de notre boucle de rendu. Mesuré dans l'application, une boucle par bloc de ksmps
  // demandait des milliers d'allers-retours vers le worklet et mettait près d'une minute
  // par nœud ; avec ce tampon, il en faut une soixantaine pour cinq secondes.
  //
  // « -h » écrit la sortie SANS EN-TÊTE, ce qui la garde entière (point 3 de l'en-tête du module).
  const options = [`-o ${NOM_SORTIE}`, "-h", "--format=float", "-m0", "-d", "-b 4096",
    ...(o.options ?? [])];
  const entetes = [
    `ksmps = ${Math.max(1, Math.floor(o.ksmps ?? 32))}`,
    `nchnls = ${Math.max(1, Math.min(2, Math.floor(o.nchnls ?? 1)))}`,
    "0dbfs = 1",
    o.graine !== undefined ? `seed ${Math.max(0, Math.floor(o.graine))}` : "",
  ].filter(Boolean);
  return [
    "<CsoundSynthesizer>",
    "<CsOptions>",
    options.join(" "),
    "</CsOptions>",
    "<CsInstruments>",
    ...entetes,
    o.orchestre.trim(),
    "</CsInstruments>",
    "<CsScore>",
    o.partition.trim(),
    // Le « e » final ferme la partition : sans lui, Csound n'a aucune raison de s'arrêter.
    /(^|\n)\s*e\s*(\n|$)/.test(o.partition) ? "" : "e",
    "</CsScore>",
    "</CsoundSynthesizer>",
  ].filter((l) => l !== "").join("\n");
}

// ── D'où vient le code ──────────────────────────────────────────────────────────
//
// Un orchestre et une partition peuvent venir de deux endroits : du champ de l'inspecteur, où
// l'utilisateur les écrit, ou d'un autre nœud du graphe qui les a produits. La règle d'Attic est
// celle d'ABC → MIDI et de la continuation Stable Audio : une entrée texte branchée et non vide
// gagne, et le champ de l'inspecteur reste l'exemple qui travaille quand rien n'est branché.
//
// La partition a une source de plus, le MIDI, et c'est elle qui l'emporte sur les deux autres.
// Ce qui manquait n'était pas la règle mais sa VISIBILITÉ : on éditait un champ que le nœud
// ignorait sans un mot. D'où ces fonctions, qui rendent la source choisie pour que le nœud
// puisse la nommer.

/** D'où vient un texte : de l'entrée branchée, ou du champ de l'inspecteur. */
export type Provenance = "port" | "inspecteur";

export function texteBranche(port: unknown, champ: string): { texte: string; provenance: Provenance } {
  return typeof port === "string" && port.trim()
    ? { texte: port, provenance: "port" }
    : { texte: champ, provenance: "inspecteur" };
}

/** Les trois sources possibles d'une partition, dans l'ordre de priorité. */
export type SourcePartition = "midi" | "port" | "inspecteur";

/**
 * Choisit la source de la partition, et dit ce qui a été laissé de côté.
 *
 * Le MIDI l'emporte : une note branchée est un acte plus explicite qu'un champ resté rempli, et
 * plus explicite aussi qu'un texte que le graphe a produit. Quand les deux entrées sont
 * branchées à la fois, celle qui n'a pas servi est rendue dans `ignoree` — pour être dite, pas
 * pour être tue.
 */
export function sourcePartition(
  notesMidi: number, port: unknown,
): { source: SourcePartition; ignoree: "port" | null } {
  const porteDuTexte = typeof port === "string" && port.trim().length > 0;
  if (notesMidi > 0) return { source: "midi", ignoree: porteDuTexte ? "port" : null };
  if (porteDuTexte) return { source: "port", ignoree: null };
  return { source: "inspecteur", ignoree: null };
}

/**
 * L'orchestre lit-il ce fichier d'entrée ?
 *
 * Un son branché sur un nœud Csound est écrit dans le système de fichiers virtuel, et il ne s'y
 * passe rien de plus : c'est l'orchestre qui décide de le lire, par `diskin2` ou `soundin`. Un
 * son branché et un orchestre qui ne le nomme jamais est donc presque toujours un oubli, et le
 * nœud rendait jusqu'ici un son inchangé sans rien dire.
 *
 * Les commentaires sont retirés avant de chercher : un `diskin2` mis en commentaire pendant un
 * essai ne doit pas passer pour une lecture. Csound commente par point-virgule, par double
 * barre oblique, et par blocs à l'étoile comme en C.
 */
export function orchestreLit(orchestre: string, nom: string): boolean {
  const sansCommentaires = orchestre
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((l) => l.replace(/(;|\/\/).*$/, ""))
    .join("\n");
  return sansCommentaires.includes(nom);
}

export type NoteCsound = Note;

/**
 * Écrit une partition depuis des notes MIDI.
 *
 * La convention retenue, et elle est documentée dans les nœuds : `p4` porte la FRÉQUENCE en
 * hertz plutôt que le numéro de note, et `p5` l'amplitude de zéro à un. C'est ce qui permet
 * d'écrire un orchestre sans se soucier de la conversion, et c'est l'usage le plus répandu
 * dans les exemples de Csound.
 */
export function partitionDepuisNotes(notes: NoteCsound[], instrument = 1): string {
  return [...notes]
    .sort((a, b) => a.debut - b.debut || a.note - b.note)
    .map((n) => {
      const duree = Math.max(0.01, n.fin - n.debut);
      // `p4` PORTE LA HAUTEUR JOUÉE, écart du pitch bend compris (`Note.ecart`) ; `p6` garde la touche,
      // le numéro de note entier qu'un orchestre peut employer comme indice.
      const frequence = frequenceDeNoteMidi(hauteurJouee(n));
      return `i${instrument} ${n.debut.toFixed(4)} ${duree.toFixed(4)} `
        + `${frequence.toFixed(3)} ${(n.velocite / 127).toFixed(3)} ${n.note}`;
    })
    .join("\n");
}

/**
 * Ne garde des messages de Csound que ce qui aide.
 *
 * Csound est bavard : il imprime sa version, ses modules, et dessine même les tables de
 * fonction en ASCII. Ce qui intéresse l'utilisateur d'un nœud, ce sont les erreurs.
 */
export function messagesUtiles(messages: string[]): string[] {
  const interessant = /error|erreur|warning|attention|unknown opcode|syntax|cannot|illegal|not found|used before|undefined/i;
  const bruit = /^--Csound version|^\[commit|^libsndfile|^graphics suppressed|^sr =|^0dBFS|^orch now loaded|^audio buffered|^rtaudio|^reading \d|^writing \d|^SECTION|^ftable|^new alloc|^inactive allocs|^end of score|^Elapsed time|^\d+ \d+ sample blks|^B\s+\d|^\s*[_.'\- ]+$/;
  return messages
    .flatMap((m) => m.split("\n"))
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !bruit.test(l))
    .filter((l) => interessant.test(l) || /^instr \d+|^Score finished/.test(l) === false)
    .slice(0, 40);
}

/**
 * Cherche la première ligne d'erreur, pour le message du nœud.
 *
 * Csound termine TOUJOURS par « 0 errors in performance », qui annonce l'absence d'erreur et
 * contient le mot. Cette ligne se faisait prendre pour la cause de tous les rendus vides ou
 * silencieux, et le nœud l'affichait à l'utilisateur comme explication — la pire des réponses,
 * puisqu'elle dit le contraire de ce qu'elle semble dire. Un bilan non nul, lui, est gardé :
 * les vraies lignes d'erreur le précèdent de toute façon, et c'est la première qui est rendue.
 */
export function premiereErreur(messages: string[]): string | null {
  for (const ligne of messages.flatMap((m) => m.split("\n"))) {
    if (/^\s*0 errors? in performance/i.test(ligne.trim())) continue;
    if (/error|unknown opcode|syntax error|used before|cannot find/i.test(ligne)) {
      return ligne.trim().slice(0, 200);
    }
  }
  return null;
}

/**
 * La note que Csound a refusée à l'initialisation, quand il en a refusé une.
 *
 * UNE NOTE REFUSÉE PEUT EMPÊCHER LA FIN DE LA PARTITION, et c'est ce que le refus nommait mal.
 * Relevé le 2026-11-27 : un orchestre qui lit « entree2.wav » sans qu'aucun son ne porte ce nom fait
 * imprimer « INIT ERROR … diskin2: entree2.wav: failed to open file », puis « Score finished in
 * csoundPerformKsmps() with 2 » et « end of score » ; `performBuffer` ne rend pourtant que des zéros,
 * le plafond de blocs est atteint, et le composant accusait la partition après cinq tentatives de
 * quatre à cinq secondes en tout. Même chose par soundin, et par un diskin2 à une sortie sur un
 * fichier stéréo. Une note refusée parmi d'autres qui jouent, elle, laisse la partition finir.
 *
 * Elle ne se cherche donc que dans les messages d'une tentative qui a tapé le plafond, et la ligne
 * rendue est celle de Csound, qui nomme l'opcode, le fichier et la raison.
 */
export function noteRefusee(messages: string[]): string | null {
  for (const ligne of messages.flatMap((m) => m.split("\n"))) {
    if (/^\s*INIT ERROR/.test(ligne)) return ligne.trim().slice(0, 200);
  }
  return null;
}

/**
 * Ramène la crête du rendu à `seuil` quand elle le dépasse, par UN SEUL GAIN sur tout le tampon.
 *
 * Csound ne borne rien : un orchestre mal réglé rend des crêtes au-delà de un, et le buffer
 * saturerait à la lecture. Rien n'est écrasé : la forme d'onde reste intacte, et un rendu sous le
 * seuil ressort tel quel. Mais un rendu qui le dépasse descend tout entier, sa crête posée sur le
 * seuil : deux rendus au-delà ressortent à la même crête, quel que soit leur écart d'avant. Le
 * « Volume » du nœud s'applique ensuite : à 80 %, son défaut, une sortie limitée vaut 0,76.
 *
 * Rend la crête d'avant la limitation, que le nœud annonce.
 */
export function limiter(canaux: Float32Array[], seuil = 0.95): number {
  let crete = 0;
  for (const c of canaux) {
    for (let i = 0; i < c.length; i++) crete = Math.max(crete, Math.abs(c[i]));
  }
  if (crete <= seuil) return crete;
  const gain = seuil / crete;
  for (const c of canaux) {
    for (let i = 0; i < c.length; i++) c[i] *= gain;
  }
  return crete;
}

// ── Exécution ───────────────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
let instance: any = null;
let chargement: Promise<any> | null = null;
let addModuleAdapte = false;
/**
 * Les noms déjà présents dans le système de fichiers virtuel.
 *
 * Il suit l'instance : elle n'est jamais détruite, ses fichiers ne s'effacent pas, et comme
 * chaque nom vaut pour un seul contenu, savoir qu'un nom est là suffit à ne pas le réécrire.
 */
const fichiersEcrits = new Set<string>();
/** Numéro de rendu, qui donne au fichier de sortie un nom que personne n'a encore porté. */
let numeroRendu = 0;

/**
 * Fait accepter le worklet de Csound par la politique de sécurité de l'application.
 *
 * Csound charge son AudioWorklet depuis une URL « data: ». Or le CSP d'Attic autorise
 * « blob: » dans script-src mais PAS « data: », si bien que `addModule` échouait sur
 * « AbortError: Unable to load a worklet's module » — et seulement dans l'application, une
 * page de test isolée n'ayant aucun CSP. Diagnostic mesuré : un worklet en blob passe, le
 * même en data: est refusé.
 *
 * On convertit donc la data: URL en blob avant de la passer. L'alternative était d'ajouter
 * « data: » au script-src de l'application, ce qui aurait relâché sa sécurité pour tous ses
 * scripts au bénéfice d'une seule dépendance. Le correctif est ici, et il est neutre pour
 * tous les autres appelants : une URL qui n'est pas en data: passe telle quelle.
 */
function adapterAddModule(): void {
  if (addModuleAdapte || typeof AudioWorklet === "undefined") return;
  addModuleAdapte = true;
  const original = AudioWorklet.prototype.addModule;
  AudioWorklet.prototype.addModule = function (url: string, options?: WorkletOptions) {
    if (typeof url === "string" && url.startsWith("data:")) {
      const virgule = url.indexOf(",");
      const entete = url.slice(0, virgule);
      const charge = url.slice(virgule + 1);
      const source = entete.includes(";base64") ? atob(charge) : decodeURIComponent(charge);
      const blob = URL.createObjectURL(new Blob([source], { type: "application/javascript" }));
      return original.call(this, blob, options);
    }
    return original.call(this, url, options);
  };
}

/**
 * L'instance unique, créée à la première demande, dans un contexte à la fréquence du projet.
 *
 * On ne la détruit jamais : la détruire pour en recréer une mène au blocage décrit en tête
 * de fichier. Elle est remise à zéro entre deux rendus, ce qui suffit. C'est aussi pourquoi un
 * projet qui change de fréquence ne la recrée pas : son rendu est porté (point 4).
 */
async function obtenirCsound(): Promise<any> {
  if (instance) return instance;
  if (!chargement) {
    chargement = (async () => {
      adapterAddModule();
      const { Csound } = await import("@csound/browser");
      const audioContext = new AudioContext({ sampleRate: FREQUENCE_ECH() });
      const cs = await Csound({ useWorker: false, useSAB: false, autoConnect: false, audioContext });
      if (!cs) throw new Error("Csound n'a pas pu être initialisé");
      instance = cs;
      return cs;
    })();
  }
  return chargement;
}

export interface EntreeFichier {
  nom: string;
  buffer: AudioBuffer;
  /**
   * Garder les deux canaux. Par défaut le fichier est écrit en MONO, et ce n'est pas un
   * détail : `diskin2` de Csound exige que le nombre de sorties demandées corresponde au
   * nombre de canaux du fichier, et refuse la note sinon. Un orchestre écrit pour du mono
   * — ce que tout le monde écrit d'abord — échouait donc dès qu'on lui branchait un son
   * stéréo, avec pour seule trace « number of output args inconsistent with number of file
   * channels » au fond des messages. Le mono par défaut rend le nœud prévisible ; qui lit
   * deux canaux dans son orchestre demande explicitement le stéréo.
   */
  stereo?: boolean;
}

/**
 * Nomme un fichier d'après son CONTENU, parce que le système de fichiers de Csound n'écrase pas.
 *
 * Mesuré sur `@csound/browser` 6.17.3 : écrire deux fois le même chemin avec des octets
 * différents laisse le PREMIER contenu en place, et `readdir("/")` montre alors trois entrées
 * du même nom après trois écritures — la couche JavaScript empile des entrées de répertoire au
 * lieu de remplacer le fichier, et la lecture rend toujours la première. `unlink()` tient sa
 * promesse sans rien effacer : le fichier se relit juste après. Une réécriture plus courte ne
 * tronque pas davantage.
 *
 * Conséquence dans l'application, et c'est ainsi que le défaut a été signalé : le premier son
 * branché sur un nœud Csound restait dans la sortie pour toute la session, même débranché,
 * même remplacé par un autre. L'orchestre lisait « entree1.wav », et ce nom désignait pour
 * toujours le premier son écrit.
 *
 * Le contournement ne peut donc pas être d'effacer : il faut ne jamais réutiliser un nom pour
 * un contenu différent. Le nom devient une empreinte des octets, ce qui donne les deux
 * propriétés voulues d'un coup : deux sons différents ont deux fichiers, et le MÊME son
 * réexécuté retrouve le sien sans rien écrire — un graphe relancé à l'identique n'accumule
 * rien. L'empreinte est un FNV-1a sur 64 bits, en deux moitiés indépendantes ; sur un mégaoctet
 * elle coûte moins d'une milliseconde, à comparer aux dizaines de millisecondes du rendu.
 */
export function nomDuContenu(octets: Uint8Array, suffixe: string): string {
  // FNV-1a, deux graines différentes : 32 bits collisionneraient une fois sur deux à
  // soixante-cinq mille fichiers, et une collision ramènerait exactement le défaut corrigé ici.
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < octets.length; i++) {
    a = ((a ^ octets[i]) * 0x01000193) >>> 0;
    b = ((b ^ octets[i]) * 0x85ebca6b) >>> 0;
  }
  const hexa = a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
  return `e${hexa}-${suffixe}`;
}

/**
 * Remplace un nom de fichier dans un CSD, partout où il apparaît.
 *
 * Les noms apparaissent entre guillemets dans l'orchestre (`diskin2 "entree1.wav", 1`) et dans
 * la partition (`f1 0 0 1 "entree1.wav" 0 0 0`), parfois plusieurs fois. Un remplacement
 * littéral suffit et évite d'échapper quoi que ce soit ; les appelants continuent d'écrire les
 * noms simples qu'ils ont toujours écrits, sans rien savoir de tout ceci.
 */
export function substituerNom(csd: string, ancien: string, nouveau: string): string {
  return csd.split(ancien).join(nouveau);
}

/**
 * Ajoute au CSD le code qui VIDE les sorties déjà lues : un octet écrit à la position zéro de chacune.
 *
 * RIEN NE S'EFFACE DANS CE SYSTÈME DE FICHIERS. Lu dans `@csound/browser` 6.17.3 : `unlink` trouve
 * l'entrée par son chemin, puis supprime la clé qui vaut l'entrée elle-même au lieu de son numéro, et
 * n'efface donc rien. Une sortie brute de quatre secondes en stéréo, 1,4 Mo, resterait en mémoire à
 * chaque rendu, pour toute la session. Mais une écriture à la position zéro remplace tout le contenu
 * du fichier, la règle même qui vidait le WAV (point 3 de l'en-tête) : `fprints`, exécuté à
 * l'initialisation de l'orchestre, ouvre le fichier en écriture et y écrit un octet. Mesuré le
 * 2026-12-08 : une sortie d'une seconde, 176 384 octets, en garde un.
 *
 * Le code va en FIN d'orchestre : il ne décale aucune ligne de celui qu'on rend, et les erreurs de
 * Csound gardent les numéros de ligne de l'utilisateur.
 */
export function viderSorties(csd: string, noms: readonly string[]): string {
  const fin = csd.lastIndexOf("</CsInstruments>");
  if (noms.length === 0 || fin < 0) return csd;
  const code = noms.map((n) => `fprints "/${n}", "x"\n`).join("");
  return csd.slice(0, fin) + code + csd.slice(fin);
}

/**
 * Les sorties lues que le prochain rendu videra (voir `viderSorties`) : celles du dernier rendu, et
 * celles qu'un orchestre refusé à la compilation n'a pas pu vider.
 */
const sortiesAVider: string[] = [];

/**
 * Range une sortie brute dans un AudioBuffer : flottants de 32 bits dans l'ordre de la machine,
 * petit-boutiste partout où Attic tourne, canaux entrelacés, à la fréquence de l'instance.
 */
export function audioDuBrut(octets: Uint8Array, canaux: number, fe: number): AudioBuffer {
  const utiles = octets.byteLength - (octets.byteLength % (4 * canaux));
  const echantillons = new Float32Array(octets.buffer.slice(octets.byteOffset, octets.byteOffset + utiles));
  const trames = echantillons.length / canaux;
  const audio = new AudioBuffer({ numberOfChannels: canaux, length: Math.max(1, trames), sampleRate: fe });
  for (let c = 0; c < canaux; c++) {
    const canal = new Float32Array(trames);
    for (let i = 0; i < trames; i++) canal[i] = echantillons[i * canaux + c];
    audio.copyToChannel(canal, c);
  }
  return audio;
}

/** Réduit un buffer à un canal, par moyenne. */
function versMono(buffer: AudioBuffer): AudioBuffer {
  if (buffer.numberOfChannels === 1) return buffer;
  const mono = new AudioBuffer({
    numberOfChannels: 1, length: buffer.length, sampleRate: buffer.sampleRate,
  });
  mono.copyToChannel(mixdownMono(buffer), 0);
  return mono;
}

export interface ResultatCsound {
  audio: AudioBuffer | null;
  erreur: string | null;
  messages: string[];
  /** Nombre de blocs de contrôle calculés : proportionnel à la durée rendue. */
  blocs: number;
  ms: number;
  /** Crête avant limitation : au-delà de 1, l'orchestre sature. */
  crete: number;
}

/**
 * Rend un CSD et en ramène un AudioBuffer à la fréquence du projet, toutes trames calculées.
 *
 * Les fichiers d'entrée sont écrits en WAV dans le système de fichiers virtuel, où
 * `diskin2` et `soundin` savent les lire par leur nom.
 */
/**
 * File d'attente : les rendus passent UN À UN.
 *
 * L'instance de Csound étant unique et portant son propre état — orchestre compilé, fichiers,
 * position dans la partition —, deux nœuds qui rendraient en même temps se marcheraient
 * dessus : le second compilerait par-dessus le premier, et les boucles de blocs
 * s'entremêleraient. Le moteur d'Attic exécute en ordre topologique, mais rien ne garantit
 * qu'il n'exécutera jamais deux branches indépendantes de front, et ce serait alors
 * indéboguable. La file rend la question sans objet.
 */
let queue: Promise<unknown> = Promise.resolve();

export function rendreCsd(
  csd: string, entrees: EntreeFichier[] = [],
): Promise<ResultatCsound> {
  const suivant = queue.then(() => rendreCsdSansFile(csd, entrees), () => rendreCsdSansFile(csd, entrees));
  queue = suivant.catch(() => undefined);
  return suivant;
}

async function rendreCsdSansFile(
  csd: string, entrees: EntreeFichier[] = [],
): Promise<ResultatCsound> {
  const debut = performance.now();
  const messages: string[] = [];
  const vide: ResultatCsound = { audio: null, erreur: null, messages, blocs: 0, ms: 0, crete: 0 };
  let csound: any;
  try {
    csound = await obtenirCsound();
  } catch (e) {
    return { ...vide, erreur: e instanceof Error ? e.message : String(e) };
  }

  const collecter = (m: string) => { messages.push(String(m)); };
  csound.on?.("message", collecter);
  try {
    // Chaque entrée est écrite sous un nom tiré de ses octets, et le CSD est réécrit pour
    // lire ce nom-là. Les noms les plus longs d'abord : un nom ne doit pas être substitué
    // dans le résultat de la substitution d'un autre.
    let programme = csd;
    for (const e of [...entrees].sort((x, y) => y.nom.length - x.nom.length)) {
      const buffer = e.stereo ? e.buffer : versMono(e.buffer);
      const octets = new Uint8Array(await bufferVersWavBlob(buffer).arrayBuffer());
      const nom = nomDuContenu(octets, e.nom);
      // Déjà écrit : le fichier porte le même contenu, puisque son nom EST son contenu.
      if (!fichiersEcrits.has(nom)) {
        await csound.fs.writeFile(`/${nom}`, octets);
        fichiersEcrits.add(nom);
      }
      programme = substituerNom(programme, e.nom, nom);
    }
    // `performBuffer` calcule un tampon entier par appel là où `performKsmps` n'en fait
    // qu'un bloc de contrôle : autant de résultat pour bien moins d'allers-retours. On
    // retombe sur `performKsmps` si le portage ne l'expose pas.
    const avancer: () => Promise<number> = typeof csound.performBuffer === "function"
      ? () => csound.performBuffer()
      : () => csound.performKsmps();

    let octets = new Uint8Array(0);
    let attendus = 0;
    let nbCanaux = 1;
    let fe = FREQUENCE_ECH();
    let blocs = 0;
    let sansFin = false;
    // Ce qui reste des tentatives perdues : leur trace « (tentative N perdue : …) », et rien d'autre.
    const pertes: string[] = [];
    for (let essai = 1; essai <= TENTATIVES; essai++) {
      // La sortie porte un nom neuf à chaque tentative. Ce nom-là ne s'accumule pas : le rendu
      // suivant le vide (`viderSorties`), et il ne reste qu'une entrée d'un octet.
      const nomSortie = `sortie-${++numeroRendu}.raw`;
      // LES MESSAGES NE PORTENT QUE LA TENTATIVE EN COURS, précédée des traces des pertes.
      //
      // Ils s'accumulaient d'une tentative à l'autre, et la reprise imprime tout une seconde fois :
      // relevé le 2026-12-08, le rapport du nœud montrait chaque ligne en double, de part et d'autre
      // de la trace, et l'épreuve des p-fields lisait chaque note deux fois. Le rapport s'arrêtant à
      // quarante lignes, la tentative perdue pouvait même en chasser celle qui a été retenue.
      //
      // COUPER ICI SUPPOSE QUE LES MESSAGES D'UNE TENTATIVE SONT TOUS ARRIVÉS. Ils voyagent sur un
      // autre port que les appels, et en retard sur eux : ceux de `compileCsdText` n'arrivent
      // qu'après qu'il a rendu la main. Mais sur cent cinquante rendus mesurés le 2026-12-13, aucun
      // n'est arrivé après le `reset()` de sa tentative, ni dans les cent millisecondes suivantes.
      if (essai > 1) messages.splice(0, messages.length, ...pertes);
      // Les messages de CETTE tentative commencent ici : une note refusée se lit dans les siens.
      const depuis = messages.length;
      const aVider = sortiesAVider.splice(0);
      const code = await csound.compileCsdText(
        viderSorties(substituerNom(programme, NOM_SORTIE, nomSortie), aVider));
      if (code !== 0) {
        // L'orchestre refusé n'a rien vidé : le rendu suivant s'en chargera.
        sortiesAVider.push(...aVider);
        // Remettre l'instance à zéro même ici : la laisser avec un orchestre à moitié compilé
        // fait que le rendu SUIVANT ne s'arrête jamais — mesuré, et c'est indéchiffrable.
        await csound.reset?.();
        return {
          ...vide,
          erreur: premiereErreur(messages) ?? `compilation refusée (code ${code})`,
          ms: performance.now() - debut,
        };
      }
      await csound.start();
      blocs = 0;
      while (blocs < BLOCS_MAX && (await avancer()) === 0) blocs++;
      sansFin = blocs >= BLOCS_MAX;

      // CE QUE LA SORTIE DOIT PORTER, demandé à l'instance avant `cleanup()` : sa fréquence, ses
      // canaux, et chaque trame calculée, quatre octets par canal.
      fe = Number(await csound.getSr());
      nbCanaux = Math.max(1, Number(await csound.getNchnls()));
      attendus = Number(await csound.getCurrentTimeSamples()) * nbCanaux * 4;
      // LIRE APRÈS cleanup() : c'est lui qui écrit le dernier tampon (point 3 de l'en-tête).
      await csound.cleanup?.();
      octets = (await csound.fs.readFile(`/${nomSortie}`)) ?? new Uint8Array(0);
      await csound.reset?.();
      sortiesAVider.push(nomSortie);
      // Pas d'effacement des entrées : `unlink()` résout sans effacer (voir `nomDuContenu`), et
      // les fichiers n'ont plus besoin de disparaître puisqu'un nom ne désigne qu'un contenu.

      // LA REPRISE COUVRE AUSSI LA PARTITION QUI NE SE TERMINE PAS, et c'est ce qui manquait.
      //
      // `sansFin` SORTAIT de la boucle : les trois tentatives ne protégeaient donc que de la perte à
      // quatre-vingts octets. Or c'est l'autre mode qui se produit — mesuré sur « Particules » avec
      // ses réglages par défaut, donc une partition IDENTIQUE à chaque rendu : une perte sur
      // quarante au repos, une sur quarante sous charge, et les deux fois `sansFin`. Une partition
      // qui se termine trente-neuf fois sur quarante n'est pas une partition sans fin.
      //
      // ET LA SORTIE EST COMPLÈTE OU PERDUE, au compte près : autant d'octets que de trames
      // calculées. Un fichier plus court n'est plus pris pour un rendu.
      if (!sansFin && octets.length > 0 && octets.length === attendus) break;
      // Une note refusée à l'initialisation explique le plafond : elle est rendue telle que Csound
      // l'a dite, sans reprise ni trace de perte, le moteur n'ayant rien perdu.
      const refusee = sansFin ? noteRefusee(messages.slice(depuis)) : null;
      if (refusee) return { ...vide, erreur: refusee, blocs, ms: performance.now() - debut };
      const perdue = sansFin
        ? `tentative ${essai} perdue : ${blocs} blocs sans fin de partition`
        : `tentative ${essai} perdue : ${octets.length} octets écrits sur ${attendus}`;
      pertes.push(`(${perdue})`);
      messages.push(`(${perdue})`);
      // ET LA PERTE LAISSE UNE TRACE DANS LA CONSOLE, parce qu'elle est invisible autrement. Les
      // messages partent sur une sortie du composant, que l'appelant ne lit pas toujours : un rendu
      // repris se présente comme un rendu réussi, et l'on ne sait pas que le moteur a bégayé. C'est
      // ce qui a rendu la mesure de ce défaut si longue — le banc d'empreintes ne voyait que les
      // échecs définitifs, jamais les reprises qui les évitaient.
      console.warn(`[csound] ${perdue}`);
    }

    // CE MESSAGE N'ACCUSE PLUS LA PARTITION SEULE, et il dit combien de fois il a essayé.
    //
    // Il disait « la partition ne se termine pas : vérifiez qu'elle finit par « e » » après UNE
    // SEULE tentative — `sansFin` sortait alors de la boucle. Or le moteur a ce défaut aussi :
    // mesuré sur « Particules » avec ses réglages par défaut, donc une partition IDENTIQUE à chaque
    // rendu, le plafond a été atteint deux fois sur quatre-vingts. Une partition qui se termine
    // trente-neuf fois sur quarante n'est pas une partition sans fin, et le message envoyait
    // chercher au mauvais endroit.
    //
    // CE QUE LE COMPTE DES TENTATIVES APPREND AU LECTEUR. Y arriver demande maintenant que les cinq
    // tapent le plafond. Pour une partition réellement infinie, c'est ce qui arrive à coup sûr ;
    // pour le défaut du moteur, il faudrait cinq pertes consécutives. Le message donne donc les
    // deux pistes dans cet ordre, et renvoie aux traces de la console, qui disent si le moteur a
    // bégayé aux tentatives précédentes.
    if (sansFin) {
      return {
        ...vide,
        erreur: `la partition n'a pas atteint son terme : les ${TENTATIVES} tentatives ont toutes`
          + ` tapé le plafond de ${BLOCS_MAX} blocs. Si elle est de votre main, vérifiez qu'elle`
          + " finit par « e » et qu'aucune durée n'est infinie. Sinon, le moteur a le même défaut :"
          + " voyez les traces « [csound] tentative … perdue » dans la console.",
        blocs,
        ms: performance.now() - debut,
      };
    }
    if (octets.length === 0 || octets.length !== attendus) {
      return {
        ...vide,
        // Les tailles sont dites : une sortie plus courte que les trames calculées est une panne
        // du côté de Csound, pas une erreur d'orchestre.
        erreur: premiereErreur(messages) ?? (octets.length === 0
          ? "l'orchestre n'a rien produit (fichier de sortie vide)"
          : `la sortie est incomplète : ${octets.length} octets lus pour ${attendus} calculés`),
        blocs,
        ms: performance.now() - debut,
      };
    }

    // Lue À SA FRÉQUENCE, celle de l'instance, puis portée à celle du projet par le
    // rééchantillonneur d'Attic, si le projet en a changé depuis la création de l'instance.
    const audio = await convertirVersFrequence(audioDuBrut(octets, nbCanaux, fe), FREQUENCE_ECH());
    const canaux: Float32Array[] = [];
    for (let c = 0; c < audio.numberOfChannels; c++) canaux.push(audio.getChannelData(c));
    const crete = limiter(canaux);
    // Recopie explicite : `getChannelData` peut rendre une vue ou une copie selon
    // l'implémentation, et l'on veut que la limitation compte dans les deux cas.
    for (let c = 0; c < audio.numberOfChannels; c++) {
      audio.copyToChannel(new Float32Array(canaux[c]), c);
    }

    // Un orchestre peut « réussir » en ne produisant que du silence : Csound signale alors
    // une erreur d'initialisation et rend un fichier plein de zéros. Mesuré sur un
    // diskin2 mal apparié, le nœud annonçait un succès de trois secondes muettes. On
    // remonte donc l'erreur quand le rendu est silencieux — et faute d'erreur imprimée, on le
    // dit quand même, plutôt que de rendre un buffer vide en annonçant un succès.
    // Relevé le 2026-11-27, ce diskin2 mal apparié ne vient plus jusqu'ici : sa note refusée empêche
    // la fin de partition, et c'est `noteRefusee` qui la nomme. Ce chemin reste pour le rendu muet.
    if (crete < 1e-6) {
      return {
        ...vide,
        erreur: premiereErreur(messages) ?? "le rendu est silencieux",
        blocs,
        ms: performance.now() - debut,
      };
    }
    return { audio, erreur: null, messages, blocs, ms: performance.now() - debut, crete };
  } catch (e) {
    return {
      ...vide,
      erreur: e instanceof Error ? e.message : String(e),
      ms: performance.now() - debut,
    };
  } finally {
    csound.removeListener?.("message", collecter);
  }
}

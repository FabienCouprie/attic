// audio/echecs-lisibles.ts — Ce que disent les échecs de Web Audio, dans les mots de la personne.
//
// POURQUOI. Un nœud qui lève affiche le message de son exception (`core/execution.ts`,
// `enregistrerLEchec`). Ceux de Web Audio sont écrits par Chromium, en anglais, dans ses termes, et
// deux d'entre eux ont été vus le 2026-12-13 sans rien dire de leur cause :
//
//   • « Unable to decode audio data » : `decodeAudioData` refuse un fichier abîmé, d'un format qu'il
//     ne lit pas, OU TROP LONG. La garde de `duree-decodable.ts` dit la longueur quand l'en-tête la
//     porte ; ce message couvre le reste.
//   • « Failed to execute 'startRendering' on 'OfflineAudioContext': startRendering failed to create
//     AudioBuffer(2, 286650, 44100) » : un effet n'a pas pu réserver son tampon. Mesuré page pleine
//     (vers 16,8 Go dans un processus de rendu) : un écho de 6,5 s le levait, et toute la suite disait
//     « Entrée en erreur ». Rien ne parlait de mémoire.
//   • « Array buffer allocation failed » : la même cause, levée par JavaScript quand un nœud fabrique
//     lui-même un tableau. Vu à l'épreuve de D22-A, page pleine, sur un oscillateur analogique. Le
//     message ne dit ni durée ni canaux ; le nôtre non plus.
//
// LE MOTEUR POSE LA QUESTION, LE DOMAINE RÉPOND : `ServicesDomaine.messageDEchec`. Le cœur ne sait
// pas ce qu'est un tampon audio, et un seul endroit traduit l'échec de tous les nœuds.
//
// RECONNAÎTRE PAR CE QUI NE SE TRADUIT PAS. Le premier se reconnaît à son nom, `EncodingError`, que
// la norme fixe ; le second à la forme `AudioBuffer(canaux, longueur, fréquence)`, que Chromium écrit
// en chiffres ; le troisième à son texte, que V8 écrit en anglais quelle que soit la langue, sur une
// `RangeError`. Une erreur que rien ne reconnaît garde son message.

import { traduire } from "../i18n";
import { dureeDecodable, dureeLisible, kHz } from "./duree-decodable";

const TAMPON_REFUSE = /failed to create AudioBuffer\((\d+), (\d+), (\d+(?:\.\d+)?)\)/;

// ═══ UN FICHIER CHOISI QUI N'EST PLUS SUR LE DISQUE (D28-B, décision de Fabien du 2026-12-13) ═══
//
// MESURÉ LE 2026-12-13 : un son choisi par le sélecteur d'un nœud n'est lu qu'au calcul. Effacé
// entre-temps, le nœud tombait en erreur avec, pour seule cause, le texte de Chromium : « A requested
// file or directory could not be found at the time an operation was processed. » Un son relu à
// l'ouverture de la séance, lui, est en mémoire et passe. La lecture reste au calcul ; c'est la
// cause qui se dit. Ce texte se reconnaît à son nom, `NotFoundError`, ET à ses mots : le micro
// absent lève lui aussi une `NotFoundError`, « Requested device not found », qui n'est pas celle-ci.
const FICHIER_INTROUVABLE = /file or directory could not be found/i;

/** Le refus du navigateur de lire un fichier choisi qui a disparu du disque depuis. */
export function estFichierDisparu(erreur: unknown): boolean {
  const e = erreur as { name?: unknown; message?: unknown } | null | undefined;
  return e?.name === "NotFoundError" && typeof e.message === "string" && FICHIER_INTROUVABLE.test(e.message);
}

/** Ce même refus, que celui qui lisait le fichier a désigné : par son chemin, ou à défaut son nom. */
export class FichierDisparu extends Error {
  readonly designation: string;
  constructor(designation: string) {
    super(traduire("erreur.fichier.disparu_var_0", designation));
    this.name = "FichierDisparu";
    this.designation = designation;
  }
}

/** Le nom des canaux : « mono », « stéréo », « 6 canaux ». */
function canaux(n: number): string {
  if (n === 1) return traduire("erreur.canaux.mono");
  if (n === 2) return traduire("erreur.canaux.stereo");
  return traduire("erreur.canaux.n_var_0", n);
}

/** Le message lisible d'un échec de Web Audio, ou null si ce n'en est pas un qu'on connaît. */
export function messageLisibleDeLAudio(erreur: unknown): string | null {
  const e = erreur as { name?: unknown; message?: unknown } | null | undefined;
  // Désigné par son lecteur, le fichier se nomme ; sinon, c'est celui du nœud (D28-B).
  if (erreur instanceof FichierDisparu) return traduire("erreur.fichier.disparu_var_0", erreur.designation);
  if (estFichierDisparu(erreur)) return traduire("erreur.fichier.disparu");
  if (e?.name === "EncodingError") {
    return traduire("erreur.decodage.illisible_var_0_var_1", dureeDecodable(44100), dureeDecodable(48000));
  }
  const m = typeof e?.message === "string" ? TAMPON_REFUSE.exec(e.message) : null;
  if (m) {
    const [n, longueur, frequence] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (!(frequence > 0)) return null;
    return traduire("erreur.memoire.tampon_var_0_var_1_var_2",
      dureeLisible(longueur / frequence, "haut"), canaux(n), kHz(frequence));
  }
  if (erreur instanceof RangeError && erreur.message === "Array buffer allocation failed") {
    return traduire("erreur.memoire.tableau");
  }
  return null;
}

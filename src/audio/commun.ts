// audio/commun.ts — Extrait de l'ancien monolithe DSP.
import { fft } from "./fft";
import { echantillonCubique } from "./interpolation";
import { valeurUnique } from "./courbe";

// Noms français ET anglais comme clés directement : évite d'avoir besoin
// d'optionIds sur chaque paramètre "Clé" pour retrouver la bonne tonique
// quel que soit la langue de l'interface (ctx.paramTexte renvoie la valeur
// brute stockée, dans la langue où elle a été choisie). Mêmes alias que
// traduireCle() plus bas dans generation.ts.
export const DEMI_TONS_CLE: Record<string, number> = {
  Do: 0, C: 0,
  "Do#": 1, "C#": 1,
  Ré: 2, D: 2,
  "Mi♭": 3, Eb: 3, "D#": 3,
  Mi: 4, E: 4,
  Fa: 5, F: 5,
  "Fa#": 6, "F#": 6,
  Sol: 7, G: 7,
  "Sol#": 8, "G#": 8,
  La: 9, A: 9,
  "Si♭": 10, Bb: 10, "A#": 10,
  Si: 11, B: 11,
};


export function frequenceDeNoteMidi(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * L'inverse : la hauteur en demi-tons d'une fréquence, fraction comprise.
 *
 * ELLE NE S'ARRONDIT PAS, et c'est ce qui la rend utile. Un partiel d'un spectre, une fréquence
 * relevée par un suiveur de hauteur, un degré d'intonation juste : aucun ne tombe sur un demi-ton,
 * et c'est l'écart qui porte l'information. Le calcul est continu dans les deux sens, donc
 * `noteMidiDeFrequence(frequenceDeNoteMidi(x))` rend `x`, virgule comprise.
 *
 * Une fréquence nulle ou négative n'a pas de hauteur : le logarithme rendrait `-Infinity` ou
 * `NaN`, et l'appelant hériterait d'une note impossible sans rien voir venir.
 */
export function noteMidiDeFrequence(frequence: number): number {
  if (!Number.isFinite(frequence) || frequence <= 0) return Number.NaN;
  return 69 + 12 * Math.log2(frequence / 440);
}


export interface PositionZone {
  debut: number;
  duree: number;
}


export const TAILLE_FFT = 2048;

export const SAUT_FFT = TAILLE_FFT / 2;

export const TAILLE_FFT_BRUIT = 8192;

export const SAUT_FFT_BRUIT = TAILLE_FFT_BRUIT / 2;

const TAILLE_FFT_HAUTEUR = 2048;

const SAUT_ANALYSE_HAUTEUR = TAILLE_FFT_HAUTEUR / 4;


export function frequenceDepuisValeur(v: number, min: number, max: number): number {
  const n = Math.max(0, Math.min(255, v)) / 255;
  return min + (max - min) * n;
}


export function creerFenetreHann(taille: number): Float64Array {
  const fenetre = new Float64Array(taille);
  for (let i = 0; i < taille; i++) {
    fenetre[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (taille - 1)));
  }
  return fenetre;
}


/**
 * Downmix multi-canal vers mono (moyenne des canaux) — étape commune à
 * plusieurs analyses spectrales/temporelles qui ne travaillent que sur un
 * signal mono (chroma, MFCC, centroïde...).
 */
/**
 * Remplace par zéro tout échantillon non fini, et rend la liste des canaux qui en portaient.
 *
 * POURQUOI CETTE FONCTION EXISTE. Un NaN dans un tampon audio est le pire des défauts silencieux :
 * il ne se voit pas, il ne s'entend pas là où il est né, et il contamine TOUT ce qui l'additionne
 * ensuite — un seul échantillon suffit à rendre muette une somme de six canaux. Le relevé du
 * 2026-10-21 en a trouvé dans la sortie de la continuation spectrale, dont le modèle diverge
 * parfois pendant l'entraînement.
 *
 * ELLE N'EXPLIQUE RIEN, ELLE CONSTATE. Un composant qui l'emploie doit DIRE ce qu'elle a trouvé,
 * en nommant les canaux : étouffer la trace rendrait le défaut invisible une seconde fois.
 *
 * Le tampon est modifié EN PLACE : `getChannelData` rend une vue sur les données du canal, et non
 * une copie, de sorte qu'écrire dans le tableau écrit dans le tampon. Un `copyToChannel` pour
 * reposer la ligne a été écrit puis retiré — défaut planté, aucun cas n'a bougé, parce qu'il ne
 * faisait que recopier la vue sur elle-même. C'est l'appelant qui vient de fabriquer ce tampon ;
 * rien d'autre ne le tient encore.
 */
export function assainirNonFinis(buffer: AudioBuffer): number[] {
  const touches: number[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const x = buffer.getChannelData(c);
    let vu = false;
    for (let i = 0; i < x.length; i++) {
      if (!Number.isFinite(x[i])) { x[i] = 0; vu = true; }
    }
    if (vu) touches.push(c);
  }
  return touches;
}

/**
 * Les canaux ramenés à une voie, en moyenne : `+= x / n` dans un `Float32Array`, canal après canal.
 *
 * C'EST L'ARITHMÉTIQUE QUI FAIT LE CANONIQUE, pas l'idée. Seize copies de cette boucle vivaient
 * dans le dépôt (relevé du 2026-10-31, lot 4 de la revue) ; celles qui l'écrivaient ainsi l'ont
 * rejointe, au bit près. Celles qui sommaient puis divisaient, ou accumulaient en double précision
 * (`esthetique.mixerMono`, `multicanal.versMono`, `analyse-genre`, les accords, les vues du
 * spectre), n'arrondissent pas pareil et restent chez elles : les rapprocher changerait leur son.
 *
 * Le type de retour est explicite parce que `copyToChannel` exige un tampon à nous, non partagé.
 */
export function mixdownMono(buffer: AudioBuffer): Float32Array<ArrayBuffer> {
  return melangerVoies(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)));
}

/**
 * Le même mélange, sur les canaux eux-mêmes : c'est lui qui porte l'arithmétique.
 *
 * UN WORKER N'A PAS DE TAMPON AUDIO, seulement ses canaux ; il mélange donc par ici, au bit près
 * comme `mixdownMono`. ET LA BOUCLE NE RELIT PLUS LE TAMPON à chaque échantillon : `buffer.length` et
 * `buffer.numberOfChannels` sont des accesseurs du navigateur, et l'ancienne boucle les appelait
 * deux fois par échantillon. Relevé le 2026-11-07 sur l'« Analyse émotionnelle », qui mélangeait
 * dans la page avant d'envoyer : de 9 à 10 ms de gel pour trois secondes de stéréo.
 */
export function melangerVoies(canaux: readonly Float32Array[]): Float32Array<ArrayBuffer> {
  const longueur = canaux[0]?.length ?? 0;
  const n = canaux.length;
  const mono = new Float32Array(longueur);
  for (let c = 0; c < n; c++) {
    const ch = canaux[c];
    for (let i = 0; i < longueur; i++) mono[i] += ch[i] / n;
  }
  return mono;
}


/**
 * Décalage (en échantillons) où `extraitCentre` prend son extrait dans le
 * buffer d'origine — 0 si le buffer est déjà assez court pour ne pas être
 * tronqué. Exporté séparément (et utilisé PAR `extraitCentre` ci-dessous,
 * source unique) pour qu'un consommateur en aval (ex. un nœud d'étirement
 * temporel recevant un chemin d'alignement calculé sur cet extrait) puisse
 * replacer un indice d'échantillon/de trame dans le référentiel du buffer
 * complet, sans avoir à redupliquer ce calcul.
 */
export function decalageExtraitCentre(buffer: AudioBuffer, dureeMaxS: number): number {
  const longueurMax = Math.floor(dureeMaxS * buffer.sampleRate);
  if (buffer.length <= longueurMax) return 0;
  return Math.floor((buffer.length - longueurMax) / 2);
}

/**
 * Extrait central d'un buffer, plafonné à `dureeMaxS` — évite les
 * intros/outros silencieux ou atypiques (fade-in, applaudissements...), plus
 * représentatif du corps de la piste, et borne le coût de calcul des analyses
 * qui tournent sur un extrait plutôt que le buffer entier. Retourne le buffer
 * tel quel si déjà assez court (aucun coût ni changement de comportement sur
 * les pistes courtes).
 */
export function extraitCentre(buffer: AudioBuffer, dureeMaxS: number): AudioBuffer {
  const longueurMax = Math.floor(dureeMaxS * buffer.sampleRate);
  if (buffer.length <= longueurMax) return buffer;
  const debut = decalageExtraitCentre(buffer, dureeMaxS);
  const extrait = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels,
    length: longueurMax,
    sampleRate: buffer.sampleRate,
  });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    extrait.copyToChannel(buffer.getChannelData(c).subarray(debut, debut + longueurMax), c);
  }
  return extrait;
}


/**
 * Étire la durée sans toucher à la hauteur — vocodeur de phase.
 *
 * LE SAUT DE SYNTHÈSE EST BORNÉ, et ce n'est pas un détail de confort. Le recollement additionne des
 * trames fenêtrées par une Hann et divise par la somme de leurs carrés ; cette somme ne reste
 * remplie que si les trames se recouvrent d'au moins trois quarts. L'ancienne version fixait le saut
 * d'ANALYSE et calculait celui de synthèse par `ha × facteur` : à facteur 4, il atteignait la taille
 * de la fenêtre, le recouvrement tombait à zéro, et l'on divisait par une enveloppe qui touchait
 * zéro. Mesuré sur un son de crête 0,77 : crête 1,4 à +20 demi-tons, **73 à +24 demi-tons** — c'est-
 * à-dire à l'intérieur même de la plage du curseur de « Changement de tonalité » —, et jusqu'à 200 à
 * +36. « Changement de tempo » à 25 % et « Glissando de tonalité » étaient touchés de la même façon.
 *
 * On fixe donc le saut du côté qui décide de l'enveloppe : à l'étirement, c'est la SYNTHÈSE qui doit
 * garder son recouvrement, et le saut d'analyse se déduit du facteur ; au raccourcissement, c'est
 * l'inverse. Les deux règles se rejoignent à facteur 1.
 */
/** La longueur que `etirerDureeVoie` rendra, utile pour dimensionner avant de calculer. */
export function longueurEtiree(
  longueur: number, facteur: number, tailleFenetre: number = TAILLE_FFT_HAUTEUR,
): number {
  const n = Math.max(256, Math.min(16384, 2 ** Math.round(Math.log2(Math.max(2, tailleFenetre)))));
  return Math.max(n, Math.round(longueur * facteur));
}

/**
 * L'étirement d'UNE voie, sans `AudioBuffer`.
 *
 * POURQUOI CE CŒUR EST SÉPARÉ. Le calcul n'a jamais eu besoin du Web Audio : `AudioBuffer` ne
 * servait que de récipient à des `Float32Array`. Or c'est lui qui empêchait ce traitement, et tous
 * ceux qui en dépendent, de sortir du fil de l'interface : `AudioBuffer` n'existe pas dans un
 * worker. Le corps de la boucle est déplacé sans qu'une seule opération change, ce qui garantit un
 * son identique ; les empreintes des composants concernés le vérifient.
 */
export function etirerDureeVoie(
  src: Float32Array, facteur: number | Float32Array, tailleFenetre: number = TAILLE_FFT_HAUTEUR,
): Float32Array {
  // La fenêtre d'analyse, en puissance de deux (la transformée l'exige) ; le saut en est le quart.
  const n = Math.max(256, Math.min(16384, 2 ** Math.round(Math.log2(Math.max(2, tailleFenetre)))));
  const nbBins = n / 2 + 1;
  const saut = n === TAILLE_FFT_HAUTEUR ? SAUT_ANALYSE_HAUTEUR : n / 4;
  const fixe = valeurUnique(facteur);
  let haFixe = 0, hsFixe = 0;
  if (fixe !== null) {
    haFixe = fixe >= 1 ? Math.max(1, Math.round(saut / fixe)) : saut;
    hsFixe = fixe >= 1 ? saut : Math.max(1, Math.round(saut * fixe));
  }
  const fenetre = creerFenetreHann(n);
  // La courbe se lit sur la SOURCE, comme dans Paulstretch : elle décrit le geste posé sur le matériau,
  // et la durée de sortie est la somme des sauts de synthèse que ses valeurs demandent.
  const facteurs = typeof facteur === "number" ? null : facteur;
  const facteurA = (pos: number) => {
    if (fixe !== null) return fixe;
    const tableau = facteurs as Float32Array;
    const i = Math.min(tableau.length - 1, Math.max(0, Math.floor(pos)));
    return tableau[i] ?? 1;
  };
  let longueurSortie: number;
  if (fixe !== null) {
    longueurSortie = Math.max(n, Math.round(src.length * fixe));
  } else {
    let p = 0, totale = 0;
    while (p < src.length) {
      const f = facteurA(p);
      const ha = f >= 1 ? Math.max(1, Math.round(saut / f)) : saut;
      const hs = f >= 1 ? saut : Math.max(1, Math.round(saut * f));
      p += ha;
      totale += hs;
    }
    longueurSortie = Math.max(n, totale);
  }

  const sortie = new Float64Array(longueurSortie);
  const enveloppe = new Float64Array(longueurSortie);
  const phasePrecedente = new Float64Array(nbBins);
  const phaseSynthese = new Float64Array(nbBins);
  let premiereTrame = true;

  let posAnalyse = 0;
  let posSynthese = 0;
  while (posAnalyse < src.length) {
    const f = facteurA(posAnalyse);
    const ha = fixe !== null ? haFixe : f >= 1 ? Math.max(1, Math.round(saut / f)) : saut;
    const hs = fixe !== null ? hsFixe : f >= 1 ? saut : Math.max(1, Math.round(saut * f));
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const idx = posAnalyse + i;
      re[i] = (idx < src.length ? src[idx] : 0) * fenetre[i];
    }
    fft(re, im, false);

    for (let b = 0; b < nbBins; b++) {
      const magnitude = Math.hypot(re[b], im[b]);
      const phase = Math.atan2(im[b], re[b]);

      if (premiereTrame) {
        phaseSynthese[b] = phase;
      } else {
        const omegaBin = (2 * Math.PI * b) / n;
        let deltaPhase = phase - phasePrecedente[b] - omegaBin * ha;
        deltaPhase -= 2 * Math.PI * Math.round(deltaPhase / (2 * Math.PI));
        const frequenceInstantanee = omegaBin + deltaPhase / ha;
        phaseSynthese[b] += frequenceInstantanee * hs;
      }
      phasePrecedente[b] = phase;

      re[b] = magnitude * Math.cos(phaseSynthese[b]);
      im[b] = magnitude * Math.sin(phaseSynthese[b]);
      if (b > 0 && b < n - b) {
        re[n - b] = re[b];
        im[n - b] = -im[b];
      }
    }
    premiereTrame = false;

    fft(re, im, true);
    for (let i = 0; i < n; i++) {
      const pos = posSynthese + i;
      if (pos >= longueurSortie) break;
      sortie[pos] += re[i] * fenetre[i];
      enveloppe[pos] += fenetre[i] * fenetre[i];
    }

    posAnalyse += ha;
    posSynthese += hs;
  }

  const out = new Float32Array(longueurSortie);
  for (let i = 0; i < longueurSortie; i++) {
    out[i] = enveloppe[i] > 1e-6 ? sortie[i] / enveloppe[i] : 0;
  }
  return out;
}

export function etirerDuree(
  entree: AudioBuffer, facteur: number | Float32Array, tailleFenetre: number = TAILLE_FFT_HAUTEUR,
): AudioBuffer {
  const fixe = valeurUnique(facteur);
  let longueurSortie: number;
  if (fixe !== null) {
    longueurSortie = longueurEtiree(entree.length, fixe, tailleFenetre);
  } else {
    const premiere = etirerDureeVoie(entree.getChannelData(0), facteur, tailleFenetre);
    longueurSortie = premiere.length;
    const resultat = new AudioBuffer({
      numberOfChannels: entree.numberOfChannels, length: longueurSortie, sampleRate: entree.sampleRate,
    });
    resultat.getChannelData(0).set(premiere);
    for (let c = 1; c < entree.numberOfChannels; c++) {
      resultat.getChannelData(c).set(etirerDureeVoie(entree.getChannelData(c), facteur, tailleFenetre));
    }
    return resultat;
  }
  const resultat = new AudioBuffer({
    numberOfChannels: entree.numberOfChannels,
    length: longueurSortie,
    sampleRate: entree.sampleRate,
  });
  for (let c = 0; c < entree.numberOfChannels; c++) {
    resultat.getChannelData(c).set(etirerDureeVoie(entree.getChannelData(c), fixe, tailleFenetre));
  }
  return resultat;
}

// Changement de tempo : c'est exactement l'étape d'étirement du changement de
// tonalité, utilisée seule (sans le rééchantillonnage qui suit) — la durée
// change, la hauteur reste intacte grâce à la correction de phase.

/** Le rééchantillonnage d'UNE voie, sans `AudioBuffer`. Même remarque que `etirerDureeVoie`. */
export function reechantillonnerVoie(
  src: Float32Array, ratio: number, longueurCible: number,
): Float32Array {
  const dst = new Float32Array(longueurCible);
  // LE NOYAU VIT DANS `audio/interpolation.ts`, EXTRAIT PLUTÔT QUE RECOPIÉ. La formule
  // Catmull-Rom était écrite ici, et deux chemins de lecture d'échantillon s'en passaient — ils
  // interpolaient en linéaire, à vingt décibels de parasites de plus. Une seule écriture, et les
  // trois s'en servent. Les bords rendent zéro, comme ici depuis toujours.
  const lire = (i: number) => (i >= 0 && i < src.length ? src[i] : 0);
  for (let i = 0; i < longueurCible; i++) dst[i] = echantillonCubique(lire, i * ratio);
  return dst;
}



export interface TrameFFT {
  re: Float64Array;
  im: Float64Array;
}


export function tramesDepuisBuffer(
  donnees: Float32Array,
  fftTaille: number,
  saut: number,
  fenetre: Float64Array
): TrameFFT[] {
  const trames: TrameFFT[] = [];
  for (let debut = 0; debut + fftTaille <= donnees.length; debut += saut) {
    const re = new Float64Array(fftTaille);
    const im = new Float64Array(fftTaille);
    for (let i = 0; i < fftTaille; i++) re[i] = donnees[debut + i] * fenetre[i];
    fft(re, im, false);
    trames.push({ re, im });
  }
  return trames;
}


/**
 * Contexte audio destiné au SEUL décodage de fichiers (`decodeAudioData`).
 *
 * `new AudioContext()` ouvre un vrai périphérique de SORTIE, alors que décoder
 * n'a rien à jouer. Conséquence : sur une machine sans sortie audio — poste dont
 * l'audio est désactivé, session distante, serveur, runner d'intégration
 * continue — la construction échoue (« DeviceUnavailable: No output device
 * available ») et le nœud tombe en erreur alors que rien ne devait sortir par
 * les haut-parleurs. Un `OfflineAudioContext` fait exactement le même travail
 * sans réclamer de périphérique.
 *
 * La fréquence est fixée à 48 kHz parce que `decodeAudioData` RÉÉCHANTILLONNE
 * toujours vers la fréquence du contexte : la valeur n'est donc pas neutre. Un
 * `AudioContext` adopte celle de la carte son — mesuré à 48 kHz ici, valeur
 * usuelle sous Chromium/Electron —, si bien que le résultat d'une conversion
 * dépendait jusqu'ici du matériel de l'utilisateur. Le figer rend le décodage
 * déterministe d'une machine à l'autre, et conserve le comportement observé.
 */
const SR_DECODAGE = 48000;

export function contexteDecodage(): OfflineAudioContext {
  return new OfflineAudioContext(1, 1, SR_DECODAGE);
}

/**
 * Ramène un tampon sous la pleine échelle, s'il la dépasse — et seulement dans ce cas.
 *
 * Plusieurs générateurs additionnent des voix ou des bandes sans normaliser : trois voix de synthé
 * à pleine échelle, quatre bandes saturées, une grosse caisse et un charleston qui tombent ensemble.
 * Leur crête dépassait 1, et l'export l'écrêtait. Sous 0,99, rien n'est touché : le son d'un nœud
 * qui restait dans la pleine échelle ne change pas d'un bit.
 */
export function plafonnerCrete<T extends { numberOfChannels: number; getChannelData: (c: number) => Float32Array }>(b: T, plafond = 0.99): T {
  let crete = 0;
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > crete) crete = a; }
  }
  if (crete <= plafond) return b;
  const k = plafond / crete;
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    for (let i = 0; i < x.length; i++) x[i] *= k;
  }
  return b;
}

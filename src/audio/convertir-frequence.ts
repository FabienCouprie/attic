// audio/convertir-frequence.ts — Porter un son à la fréquence de travail du projet.
//
// ═══ UN SEUL ENDROIT, ET C'EST LA MOITIÉ DE L'OBJET ═══
//
// Point 5 d'une revue du dépôt : « aucune fréquence d'échantillonnage commune au graphe ; la
// conversion est laissée au navigateur ». La seconde moitié est le vrai problème : la conversion
// AVAIT LIEU, partout où un `OfflineAudioContext` s'en mêlait — 43 sites dans le seul dossier
// `audio` —, sans que personne ne la demande ni n'en choisisse la qualité.
//
// Le moteur la demande désormais, une fois, à la sortie de chaque nœud : tout ce qui circule sur une
// arête est à la fréquence du projet. L'invariant rend le reste simple — aucun nœud ne peut plus
// recevoir deux fréquences, et aucun composant n'a à s'en soucier.
//
// ═══ ET CE N'EST PAS CELUI DU NAVIGATEUR, PARCE QU'IL EST LINÉAIRE ═══
//
// LA MESURE A RENVERSÉ MON PREMIER JET, qui se contentait d'un `OfflineAudioContext` nommé. Relevé
// sur une conversion 44,1 → 48 kHz, en rapport de la raie aux parasites — instrument partagé dans
// `mesure-raie.ts` :
//
//     celui du navigateur    62,26 dB
//     interpolation linéaire 62,27 dB      ← le même chiffre à trois millièmes près
//     interpolation cubique  88,76 dB
//     CE MODULE            126,7  dB       ← +64 dB sur ce qui avait lieu (89,3 jusqu'au 2026-12-06)
//
// DEUX CANDIDATS AU MÊME CHIFFRE, c'est la leçon que `mesure-raie.ts` porte en en-tête : ou bien
// c'est le plancher de la mesure, ou bien ils font la même chose. Ce n'est pas le plancher, puisque
// le cubique le dépasse de vingt-six décibels avec le MÊME instrument et la MÊME fenêtre. Donc le
// rééchantillonnage d'un `AudioBufferSourceNode` est une interpolation LINÉAIRE — ce que la
// spécification permet, et que Chromium comme `node-web-audio-api` font.
//
// Les quarante-trois conversions implicites du dépôt étaient donc de la pire des trois qualités, et
// passer par un `OfflineAudioContext` « choisi » aurait gardé exactement ce défaut en le nommant.
//
// ═══ LE REPLIEMENT, QUI EST L'AUTRE MOITIÉ ═══
//
// `interpolation.test.ts` l'écrivait déjà, et le renvoyait à plus tard : « vers l'aigu, c'est le
// repliement qui domine, et aucun interpolateur n'y peut rien sans un filtre AVANT la décimation.
// C'est un autre chantier. » C'est celui-ci. Descendre de 48 à 44,1 kHz sans filtrer replie tout ce
// qui passe au-dessus de 22 050 Hz dans la bande — un 23 kHz revient à 21 100 Hz, audible, et aucune
// interpolation ne l'enlèvera après coup. MESURÉ sur ce sinus, au milieu du signal (aux bords, c'est
// l'attaque du sinus qu'on lirait, et non un repliement) :
//
//     interpolation linéaire nue      −13,2 dB
//     interpolation cubique nue       −11,4 dB      ← c'est la DÉCIMATION qui replie, pas l'interpolateur
//     passe-bas puis cubique         −102,8 dB      ← ce module jusqu'au 2026-12-06
//     CE MODULE                      −119,0 dB
//
// L'ANCIEN EN-TÊTE ANNONÇAIT −112,6 dB, ET C'ÉTAIT UNE ANNULATION DE HASARD : mesuré sur toute la
// sortie, l'attaque aux bords et le repliement établi s'y compensaient. Le milieu du signal dit −102,8.
//
// ═══ ET LA COURBE DANS LA BANDE, QUE LE CUBIQUE PERDAIT ═══
//
// Jusqu'au 2026-12-06, ce module filtrait (sinus cardinal de 191 rangs fenêtré en Blackman, coupure à
// 0,47 de la plus basse fréquence, en descendant seulement) puis interpolait en Catmull-Rom. Les deux
// mesures ci-dessus prenaient une raie à 1 kHz et une raie au-dessus de Nyquist ; aucune ne demandait
// ce que devenait un 16 kHz. Relevé sinus par sinus le 2026-12-06 :
//
//                       10 kHz    12,5 kHz    16 kHz    20 kHz
//     48 → 44,1 kHz    −0,28 dB   −0,64 dB   −1,54 dB  −3,33 dB
//     44,1 → 48 kHz    −0,38 dB   −0,86 dB   −2,07 dB  −4,44 dB
//
// Le filtre n'y était pour rien (−0,001 dB à 20 kHz) : la perte était la transformée du noyau de
// Catmull-Rom, au millième de décibel. Le même noyau rendait chaque raie aiguë une seconde fois, en
// IMAGE inharmonique à départ − f : un 16 kHz porté de 44,1 à 48 kHz revenait à 19,9 kHz, à −13,7 dB.
// Sur un vrai morceau à 48 kHz porté à 44,1, la couleur par tiers d'octave perdait 1,35 dB à 16 kHz.
//
// UN INTERPOLATEUR À QUATRE POINTS NE PEUT PAS ÊTRE PLAT PRÈS DE NYQUIST : sa réponse est fixée par sa
// longueur, aucun réglage n'y change rien. D'où UN SEUL ÉTAGE, le sinus cardinal fenêtré pris à la
// position exacte de chaque échantillon de sortie (J. O. Smith et P. Gossett, « A flexible
// sampling-rate conversion method », ICASSP 1984). Le même noyau est le passe-bas en descendant et
// l'interpolateur dans les deux sens. Mesuré au pas de 100 Hz sur cinq couples de fréquences : écart
// de 0,00007 dB au pire jusqu'au bord de la bande passante, images sous −108 dB. L'aller-retour
// 48 → 44,1 → 48 kHz du même morceau rend sa couleur à 0,000 dB d'écart efficace.
//
// CE QU'IL COÛTE : en descendant, ~150 rangs par échantillon de SORTIE, moins que les 191 par
// échantillon d'ENTRÉE qu'il remplace — 109 ms pour dix secondes de mono de 48 à 44,1 kHz, au lieu de
// 196. En montant, dix fois le cubique : 107 ms au lieu de 10, un centième du temps réel, hors du fil.
//
// ET `DEPENDANCES-AUDIO.md` CLASSE CE MODULE « RENDU », à cause du seul `OfflineAudioContext` qui y
// reste — celui du changement de NOMBRE DE CANAUX. Le rééchantillonnage, lui, est pur :
// `reechantillonnerCanal` ne touche que des `Float32Array`, et peut donc partir dans un fil
// d'exécution séparé. C'est ce qui compte pour le chantier temps réel, où la conversion est sur le
// chemin de chaque bloc.

/**
 * LE GABARIT DU NOYAU, en fraction de la plus basse des deux fréquences.
 *
 * LA BANDE PASSANTE VA JUSQU'À 20 kHz POUR 44,1 kHz ; LA BANDE COUPÉE COMMENCE AU NYQUIST LE PLUS BAS.
 * La transition tient donc entière sous Nyquist, et c'était déjà la raison de l'ancienne coupure à
 * 0,47 : un repliement est un son qui n'existait pas, une coupure est un son absent. Ce qui est perdu
 * entre 20 et 22,05 kHz est le prix du non-repliement ; le −6 dB tombe à 21 kHz.
 */
const PASSANTE = 20000 / 44100;
const COUPEE = 0.5;

/**
 * L'ATTÉNUATION DE LA BANDE COUPÉE, en décibels. Elle fixe aussi l'ondulation de la bande passante, un
 * cent-millième en amplitude. β et la longueur suivent les formules de la fenêtre de Kaiser
 * (J. F. Kaiser, 1974) : β = 0,1102 (A − 8,7), N = (A − 8) / (2,285 Δω).
 */
const ATTENUATION = 100;
const BETA = 0.1102 * (ATTENUATION - 8.7);

/** Au-delà de ce nombre de coefficients, les phases ne se gardent plus : chacune se recalcule. */
const COEFFICIENTS_GARDES = 1 << 20;

function besselI0(x: number): number {
  let somme = 1, terme = 1;
  for (let k = 1; k < 50; k++) { terme *= (x / (2 * k)) ** 2; somme += terme; }
  return somme;
}

/**
 * La fenêtre de Kaiser sur [0, 1], TABULÉE UNE FOIS ET LUE EN LINÉAIRE. Une phase qui ne se garde pas
 * se recalcule à chaque échantillon de sortie, et la série de Bessel y coûterait cinquante termes par
 * rang. Au pas de 1/16 384, l'erreur de lecture reste sous le millionième de la fenêtre.
 */
const PAS_FENETRE = 16384;
let fenetre: Float64Array | null = null;
function fenetreKaiser(r: number): number {
  if (!fenetre) {
    fenetre = new Float64Array(PAS_FENETRE + 2);
    const i0 = besselI0(BETA);
    for (let i = 0; i < fenetre.length; i++) {
      const u = Math.min(1, i / PAS_FENETRE);
      fenetre[i] = besselI0(BETA * Math.sqrt(1 - u * u)) / i0;
    }
  }
  const p = r * PAS_FENETRE, i = Math.floor(p);
  return fenetre[i] + (fenetre[i + 1] - fenetre[i]) * (p - i);
}

/**
 * Les 2K poids d'une phase : le noyau pris à `frac + K − 1 − k` échantillons de source du rang `k`.
 *
 * PAS DE NORMALISATION PAR PHASE : le gain en continu de chaque phase s'écarte de un de l'ondulation de
 * la bande passante, un cent-millième, et normaliser n'a rien changé au relevé.
 */
function poids(frac: number, K: number, demi: number, fc: number): Float64Array {
  const w = new Float64Array(2 * K);
  for (let k = 0; k < 2 * K; k++) {
    const t = frac + K - 1 - k, a = Math.abs(t);
    if (a >= demi) continue;
    const sinc = t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t);
    w[k] = sinc * fenetreKaiser(a / demi);
  }
  return w;
}

const pgcd = (a: number, b: number): number => (b === 0 ? a : pgcd(b, a % b));

/**
 * Un canal, porté de `depart` à `arrivee`, par un sinus cardinal fenêtré en Kaiser.
 *
 * LA COUPURE SUIT LA PLUS BASSE DES DEUX FRÉQUENCES, dans les deux sens : en descendant, elle retire
 * ce qui se replierait ; en montant, les images de la bande au-dessus de l'ancien Nyquist.
 *
 * LES PHASES SE GARDENT QUAND LES FRÉQUENCES SONT ENTIÈRES : de 48 à 44,1 kHz, la position d'un
 * échantillon de sortie ne prend que 147 parties fractionnaires distinctes, et chaque jeu de poids se
 * calcule une fois. Les bords sont réfléchis : un bord à zéro ferait un clic au début et à la fin.
 */
export function reechantillonnerCanal(
  x: ArrayLike<number>, depart: number, arrivee: number,
): Float32Array<ArrayBuffer> {
  // LE TYPE DE RETOUR EST EXPLICITE, et ce n'est pas une coquetterie : `copyToChannel` exige un
  // `Float32Array<ArrayBuffer>`, et un tableau venu d'un `getChannelData` est typé sur
  // `ArrayBufferLike` — qui pourrait être partagé. On recopie donc dans un tableau à nous.
  if (depart === arrivee) { const m = new Float32Array(x.length); m.set(x); return m; }
  const bas = Math.min(depart, arrivee);
  const fc = (((PASSANTE + COUPEE) / 2) * bas) / depart; // cycles par échantillon de source
  const transition = ((COUPEE - PASSANTE) * bas) / depart;
  const demi = (Math.ceil((ATTENUATION - 8) / (2.285 * 2 * Math.PI * transition)) + 1) / 2;
  const K = Math.ceil(demi);
  const len = x.length;
  const lire = (i: number) => x[i < 0 ? Math.min(-i, len - 1) : i >= len ? Math.max(0, 2 * len - 2 - i) : i];
  const n = Math.max(1, Math.round((len * arrivee) / depart));
  const y = new Float32Array(n);

  const entieres = Number.isInteger(depart) && Number.isInteger(arrivee);
  const g = entieres ? pgcd(depart, arrivee) : 1;
  const garder = entieres && (arrivee / g) * 2 * K <= COEFFICIENTS_GARDES;
  const phases: (Float64Array | undefined)[] = garder ? new Array(arrivee / g) : [];
  for (let j = 0; j < n; j++) {
    let i0: number, w: Float64Array;
    if (entieres) {
      const reste = (j * depart) % arrivee;
      i0 = (j * depart - reste) / arrivee;
      if (garder) w = phases[reste / g] ??= poids(reste / arrivee, K, demi, fc);
      else w = poids(reste / arrivee, K, demi, fc);
    } else {
      const pos = (j * depart) / arrivee;
      i0 = Math.floor(pos);
      w = poids(pos - i0, K, demi, fc);
    }
    const base = i0 - K + 1;
    let s = 0;
    if (base >= 0 && base + 2 * K <= len) for (let k = 0; k < 2 * K; k++) s += w[k] * x[base + k];
    else for (let k = 0; k < 2 * K; k++) s += w[k] * lire(base + k);
    y[j] = s;
  }
  return y;
}

/** Le calcul d'un canal, dans le fil ou hors de lui. Il reçoit une copie, qu'il peut garder. */
export type PorterCanal = (
  x: Float32Array, depart: number, arrivee: number,
) => Float32Array<ArrayBuffer> | Promise<Float32Array<ArrayBuffer>>;

/**
 * Le son, porté à `frequence` — et le MÊME OBJET quand il y est déjà.
 *
 * L'identité dans le cas ordinaire n'est pas une optimisation accessoire : c'est ce qui rend
 * l'invariant du moteur gratuit. Un graphe entier à 44 100 Hz ne paie rien du tout, et l'économie de
 * mémoire du dépôt compte les tampons — une copie par nœud et par run s'y verrait.
 *
 * `canaux` permet d'en changer le nombre au passage, ce dont la table de montage a besoin : elle
 * mélange des pistes mono et stéréo et doit les amener au même compte. Le nombre de canaux se règle
 * APRÈS la fréquence, et par `OfflineAudioContext` : le mélange de canaux n'a pas de question de
 * qualité, ses règles sont écrites dans la spécification, et le tampon y arrive déjà à la bonne
 * fréquence — donc rien n'y est rééchantillonné en linéaire.
 *
 * `porter` calcule UN canal, et c'est par lui que le moteur sort ce calcul du fil de l'interface :
 * voir `porterALaFrequenceDeTravail` dans `plugins/apercu-domaine.ts`. Le travailleur ne peut pas
 * être créé ICI, parce qu'il importe ce module pour `reechantillonnerCanal` : Vite refuse un
 * travailleur qui se crée lui-même. Sans `porter`, le calcul a lieu dans le fil, comme en test.
 */
export async function convertirVersFrequence(
  buffer: AudioBuffer, frequence: number, canaux = buffer.numberOfChannels,
  porter: PorterCanal = reechantillonnerCanal,
): Promise<AudioBuffer> {
  if (buffer.sampleRate === frequence && buffer.numberOfChannels === canaux) return buffer;
  if (buffer.length < 1) return buffer;

  let porte = buffer;
  if (buffer.sampleRate !== frequence) {
    const voies = await Promise.all(Array.from({ length: buffer.numberOfChannels },
      (_, c) => porter(buffer.getChannelData(c).slice(), buffer.sampleRate, frequence)));
    porte = new AudioBuffer({
      numberOfChannels: buffer.numberOfChannels, length: voies[0].length, sampleRate: frequence,
    });
    voies.forEach((voie, c) => porte.copyToChannel(voie, c));
  }
  if (porte.numberOfChannels === canaux) return porte;

  const offline = new OfflineAudioContext(canaux, porte.length, frequence);
  const source = offline.createBufferSource();
  source.buffer = porte;
  source.connect(offline.destination);
  source.start(0);
  return offline.startRendering();
}

/**
 * Le son porté à `frequence` PAR LE MOTEUR DU NAVIGATEUR, et non par le filtre de ce module.
 *
 * CE SONT DEUX MOTEURS, ET ILS NE RENDENT PAS LES MÊMES ÉCHANTILLONS. `convertirVersFrequence`
 * filtre et interpole ici même, pour que l'invariant de fréquence du projet ne dépende pas de ce que
 * Chromium fait d'un `OfflineAudioContext`. Mais six modules rééchantillonnaient par le navigateur
 * — une réponse impulsionnelle à amener à la fréquence du son, un tampon à porter aux 16 kHz d'un
 * modèle, un MP3 à écrire — et chacun écrivait le même bloc de huit lignes (relevé du 2026-10-31,
 * lot 4 de la revue : `concret`, `convolution`, `io`, `objets-sonores`, `debruitage-ia`,
 * `melangeur-logistique`, plus `isoler-voix`, `sherpa-asr` et `vosk-asr`). Les faire passer par le
 * filtre d'ici aurait changé leur son ; ce bloc est donc écrit une fois, et c'est tout.
 *
 * `longueur` SE DONNE PARCE QUE LES COPIES NE LA CALCULAIENT PAS TOUTES PAREIL : `Math.ceil` de la
 * durée pour six, `Math.round` pour une, `length × arrivée ÷ départ` pour deux, et un flottant ne
 * tombe pas toujours du même côté de l'entier selon le chemin. Le défaut est la formule des six ;
 * un appelant qui en avait une autre la passe, et ses échantillons restent les mêmes au bit près.
 */
export async function reechantillonnerParLeNavigateur(
  buffer: AudioBuffer, frequence: number,
  { canaux = buffer.numberOfChannels, longueur = Math.max(1, Math.ceil(buffer.duration * frequence)) } = {},
): Promise<AudioBuffer> {
  const hors = new OfflineAudioContext(canaux, longueur, frequence);
  const source = hors.createBufferSource();
  source.buffer = buffer;
  source.connect(hors.destination);
  source.start(0);
  return hors.startRendering();
}

/**
 * Une voie rééchantillonnée en LINÉAIRE : le repli des transcripteurs quand le navigateur manque.
 *
 * Deux d'entre eux l'écrivaient chacun, à l'identique. Ce n'est pas le filtre de
 * `reechantillonnerCanal`, et ce n'est pas voulu pour le son : un transcripteur veut des mots, et il
 * l'a choisi pour sa vitesse.
 */
export function reechantillonnerLineaire(x: Float32Array, depart: number, arrivee: number): Float32Array {
  if (depart === arrivee) return x;
  const ratio = arrivee / depart;
  const nb = Math.floor(x.length * ratio);
  const out = new Float32Array(nb);
  for (let i = 0; i < nb; i++) {
    const pos = i / ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    out[i] = idx + 1 < x.length ? x[idx] * (1 - frac) + x[idx + 1] * frac : x[Math.min(idx, x.length - 1)];
  }
  return out;
}

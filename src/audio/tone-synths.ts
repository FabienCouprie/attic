// audio/tone-synths.ts — Synthetiseurs instrumentaux propulses par Tone.js.
// Rendu offline : aucune sortie haut-parleur, production directe d'AudioBuffer.

import { creerAleatoire } from "../core/hasard";
import { plafonnerCrete } from "./commun";
import { calculerCordePincee } from "./corde-pincee";
import { Note } from "tonal";
import { frequenceDeTravail } from "./frequence-de-travail";
import { relierMetalEnArbre } from "./somme-en-arbre";
import {
  cleEchantillon, echantillonsRequis, placerPercussions, secondesDeclenchement,
  type Echantillon,
} from "./percussions-placement";

export interface OptionsMembraneSynth {
  /** Un nom de note, ou une fréquence en hertz quand la hauteur tombe entre deux touches. */
  note: string | number;
  duree: number;
  volume: number;
  pitchDecay?: number;
  octaves?: number;
  decay?: number;
  release?: number;
  sampleRate?: number;
}

export interface OptionsMetalSynth {
  /** Un nom de note, ou une fréquence en hertz quand la hauteur tombe entre deux touches. */
  note: string | number;
  duree: number;
  volume: number;
  harmonicity?: number;
  modulationIndex?: number;
  resonance?: number;
  octaves?: number;
  attack?: number;
  decay?: number;
  release?: number;
  sampleRate?: number;
}

function audioBufferDepuisTone(toneBuffer: unknown): AudioBuffer {
  const buffer = (toneBuffer as any).get?.() as AudioBuffer | undefined;
  return buffer ?? (toneBuffer as AudioBuffer);
}

/**
 * Genere un coup de grosse caisse synthetique avec Tone.MembraneSynth.
 * Le rendu est fait en offline pour obtenir un AudioBuffer directement.
 */
export async function genererMembraneSynth(opts: OptionsMembraneSynth): Promise<AudioBuffer> {
  const {
    note,
    duree,
    volume,
    pitchDecay = 0.05,
    octaves = 4,
    decay = 0.4,
    release = 1.4,
    sampleRate = frequenceDeTravail(),
  } = opts;

  const { MembraneSynth, Offline } = await import("tone");

  const dureeTotale = Math.max(0.1, duree, decay + release + 0.05);
  const velocity = Math.max(0, Math.min(1, volume / 100));

  const toneBuffer = await Offline(
    () => {
      const synth = new MembraneSynth({
        pitchDecay,
        octaves,
        oscillator: { type: "sine" },
        envelope: {
          attack: 0.001,
          decay,
          sustain: 0.01,
          release,
          attackCurve: "exponential",
        },
      }).toDestination();
      synth.volume.value = 0;
      synth.triggerAttackRelease(note, "8n", 0, velocity);
    },
    dureeTotale,
    2,
    sampleRate,
  );

  return audioBufferDepuisTone(toneBuffer);
}

export interface OptionsPolySynth {
  /** Des noms de notes, ou des fréquences en hertz quand la hauteur tombe entre deux touches. */
  notes: (string | number)[];
  dureeNote: number;
  volume: number;
  waveform?: string;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  sampleRate?: number;
}

/**
 * Genere un accord polyphonique avec Tone.PolySynth (Synth + ADSR).
 * Le rendu est fait en offline pour obtenir un AudioBuffer directement.
 *
 * TROIS NOTES ENSEMBLE NE SONT PAS REPRODUCTIBLES AU DERNIER BIT, et c'est accepté, décision O4-B de
 * Fabien (2026-12-20). Chaque voix rejoint une même sortie, et Chromium les somme dans un ordre qui
 * change d'un rendu à l'autre (`somme-en-arbre.ts`) : 41 630 échantillons sur 136 710 diffèrent,
 * jusqu'à 1,2e-7, et l'empreinte à neuf décimales n'a pas bougé sur cinq rendus. Les voix naissent
 * dans une méthode privée de Tone, qu'il faudrait recouvrir pour les relier autrement.
 */
export async function genererPolySynth(opts: OptionsPolySynth): Promise<AudioBuffer> {
  const {
    notes,
    dureeNote,
    volume,
    waveform = "triangle",
    attack = 0.01,
    decay = 0.1,
    sustain = 0.3,
    release = 1,
    sampleRate = frequenceDeTravail(),
  } = opts;

  const { PolySynth, Synth, Offline } = await import("tone");

  const dureeTotale = Math.max(0.1, dureeNote + release + 0.05);
  const velocity = Math.max(0, Math.min(1, volume / 100));

  const toneBuffer = await Offline(
    () => {
      const synth = new PolySynth(Synth, {
        oscillator: { type: waveform as any },
        envelope: { attack, decay, sustain, release },
      }).toDestination();
      synth.volume.value = 0;
      synth.triggerAttackRelease(notes, dureeNote, 0, velocity);
    },
    dureeTotale,
    2,
    sampleRate,
  );

  // Trois voix de Tone.js à pleine échelle s'additionnent sans normalisation : 1,71 mesuré dans le
  // navigateur. Plafonné ici, à la sortie du synthé — et non dans le convertisseur commun, qui sert
  // aussi aux parties d'un mélange qu'on ne doit pas plafonner une à une.
  //
  // ET LE PLAFOND SUIT LE VOLUME, sans quoi le réglage ne commande plus rien passé la moitié de sa
  // course. `plafonnerCrete` ne plafonne pas, il NORMALISE : il divise le tampon par sa crête dès
  // qu'elle dépasse la valeur reçue. Fixé à 0,99, il ramenait au même niveau tout ce qui le
  // dépassait — crête 0,99000 et valeur efficace 0,079842 identiques à 50, 75 et 100, quand le
  // réglage agissait encore en dessous. C'est l'algèbre rencontrée ailleurs sur les mêmes réglages :
  // un gain global ne survit pas à une normalisation par la crête, il faut que la normalisation le
  // porte.
  return plafonnerCrete(audioBufferDepuisTone(toneBuffer), 0.99 * velocity);
}

export interface OptionsModulationSynth {
  /** Un nom de note, ou une fréquence en hertz quand la hauteur tombe entre deux touches. */
  note: string | number;
  duree: number;
  volume: number;
  mode: "FM" | "AM";
  harmonicity?: number;
  modulationIndex?: number;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  sampleRate?: number;
}

/**
 * Genere une note avec modulation de frequence (FM) ou d'amplitude (AM).
 * Le rendu est fait en offline pour obtenir un AudioBuffer directement.
 */
export async function genererModulationSynth(opts: OptionsModulationSynth): Promise<AudioBuffer> {
  const {
    note,
    duree,
    volume,
    mode,
    harmonicity = 3,
    modulationIndex = 10,
    attack = 0.01,
    decay = 0.1,
    sustain = 0.3,
    release = 0.5,
    sampleRate = frequenceDeTravail(),
  } = opts;

  const { FMSynth, AMSynth, Offline } = await import("tone");

  const dureeTotale = Math.max(0.1, duree, attack + decay + release + 0.05);
  const velocity = Math.max(0, Math.min(1, volume / 100));

  const toneBuffer = await Offline(
    () => {
      const SynthClass = mode === "AM" ? AMSynth : FMSynth;
      const synth = new SynthClass({
        harmonicity,
        modulationIndex,
        envelope: { attack, decay, sustain, release },
      }).toDestination();
      synth.volume.value = 0;
      // LA NOTE SE RELÂCHE ASSEZ TÔT POUR QUE LE RELÂCHEMENT S'ENTENDE dans la durée demandée, qui est
      // celle du tampon. Relâchée à la fin du tampon, elle n'y laissait jamais entendre son « Release »
      // tant que la durée dépassait l'enveloppe, ce qui est le cas aux défauts : la passe de croisement
      // l'a vu inerte sous chaque mode (lot 3e, 2026-11-15). Elle ne se relâche jamais avant d'avoir
      // fini son attaque et sa décroissance.
      synth.triggerAttackRelease(note, Math.max(attack + decay, duree - release), 0, velocity);
    },
    dureeTotale,
    2,
    sampleRate,
  );

  return audioBufferDepuisTone(toneBuffer);
}

export interface OptionsPluckSynth {
  /** Un nom de note, ou une fréquence en hertz quand la hauteur tombe entre deux touches. */
  note: string | number;
  duree: number;
  volume: number;
  attackNoise?: number;
  dampening?: number;
  resonance?: number;
  release?: number;
  sampleRate?: number;
  /** Le hasard du bruit qui pince la corde ; absent, il est tiré au sort à chaque rendu. */
  aleatoire?: () => number;
}

/**
 * Génère une note de corde pincée par synthèse Karplus-Strong, calculée dans `audio/corde-pincee.ts`,
 * en stéréo, les deux canaux identiques.
 *
 * LA BOUCLE N'EST PLUS FAITE DE NŒUDS TONE.JS (2026-11-15) : un retard pris dans une boucle du graphe
 * Web Audio ne descend pas sous 128 échantillons, et la corde ne jouait pas sa note.
 *
 * LE RELÂCHEMENT : la résonance descend à zéro sur « Release », et la descente finit avec le son ;
 * un relâchement plus long que la durée allonge le son d'autant. Il n'agissait sur rien : il
 * n'allongeait le tampon que s'il dépassait la durée.
 */
export async function genererPluckSynth(opts: OptionsPluckSynth): Promise<AudioBuffer> {
  const {
    note,
    duree,
    volume,
    attackNoise = 1,
    dampening = 4000,
    resonance = 0.7,
    release = 1,
    sampleRate = frequenceDeTravail(),
    aleatoire,
  } = opts;

  const freq = typeof note === "number" ? note : Note.freq(note);
  if (freq === null) throw new Error(`Note invalide : ${note}`);
  const son = calculerCordePincee({
    frequence: freq,
    sampleRate,
    duree: Math.max(0.1, duree, release + 0.05),
    bruit: Math.max(attackNoise / freq, 0.001),
    coupure: dampening,
    resonance,
    debutRelache: Math.max(0, duree - release),
    relache: release,
    volume: Math.max(0, Math.min(1, volume / 100)),
    aleatoire,
  });
  const tampon = new AudioBuffer({ numberOfChannels: 2, length: son.length, sampleRate });
  tampon.copyToChannel(son, 0);
  tampon.copyToChannel(son, 1);
  return tampon;
}

export interface OptionsDrumSynth {
  notes: { note: number; velocite: number; debut: number; fin: number }[];
  volume: number;
  sampleRate?: number;
  /**
   * La graine du bruit des percussions. Absente, le rendu est celui qu'il a toujours été.
   *
   * POURQUOI UNE BATTERIE A BESOIN D'UNE GRAINE. Tone fabrique son bruit avec `Math.random`, et
   * surtout il démarre chaque frappe à un DÉCALAGE TIRÉ AU HASARD dans ce bruit —
   * `_source.start(temps, Math.random() * (buffer.duration - 0.001))`. Une caisse claire n'est donc
   * jamais deux fois la même, et aucun réglage du composant ne pouvait y changer quoi que ce soit.
   *
   * CE QUE CELA COÛTAIT, MESURÉ : « Boîte à groove » annonce « graine 4242 » dans son propre message
   * et rendait `0.172357839` puis `0.170609203` sur deux passes du banc. Le composant déclarait une
   * graine qu'il n'honorait pas, et le garde du son des exemples a dû l'écarter pour cette raison.
   */
  graine?: number;
}

/**
 * Réglages Tone de chaque voix de percussion.
 *
 * Les valeurs sont celles du rendu d'origine, déplacées ici sans y toucher : ce
 * tableau existe pour qu'une voix puisse être instanciée SEULE, le temps de
 * rendre son son une fois.
 *
 * `queue` est la durée de son qui suit la fin du déclenchement (decay + release,
 * plus une marge) : elle borne la longueur de l'échantillon à rendre.
 */
/**
 * LE KIT ÉTAIT DÉSÉQUILIBRÉ DE UN À HUIT, et quatre voix écrêtaient. Mesuré sur une frappe seule au
 * volume maximal, avant correction : la crash montait à 2,123, le charley ouvert à 2,087, le charley
 * fermé à 1,930, la caisse claire à 1,367 ; le clap, à l'autre bout, ne faisait que 0,250 quand la
 * grosse caisse en faisait 0,786. Tout ce qui passe un s'écrête à la lecture, et le reste s'entend
 * de travers : on montait le volume pour un clap qu'on n'entendait pas, et la cymbale saturait.
 *
 * LE NIVEAU EST UN FACTEUR MESURÉ, non un réglage au jugé. Chacun est le rapport entre la cible et
 * la crête relevée sur une frappe seule, la cible étant celle de la grosse caisse, que personne
 * n'avait à redresser. Le kit sort donc au même niveau d'une voix à l'autre, et une frappe seule
 * reste sous un même à plein volume. Des frappes qui se recouvrent peuvent encore s'additionner :
 * c'est le propre d'un mélange, et la marge laissée sous un le supporte.
 */
const VOIX_PERCUSSION: Record<string, {
  type: "membrane" | "metal" | "bruit";
  options: Record<string, unknown>;
  queue: number;
  /** Le facteur appliqué à l'échantillon rendu, pour que les voix sortent au même niveau. */
  niveau: number;
}> = {
  kick: {
    type: "membrane", queue: 1.85, niveau: 1,
    options: { pitchDecay: 0.05, octaves: 4, oscillator: { type: "sine" },
      envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1.4, attackCurve: "exponential" } },
  },
  // La caisse claire est un corps et un bruit joués ensemble : les deux portent le même facteur,
  // sans quoi le réglage changerait leur dosage l'un par rapport à l'autre.
  snare: {
    type: "membrane", queue: 0.75, niveau: 0.585,
    options: { pitchDecay: 0.02, octaves: 2, oscillator: { type: "sine" },
      envelope: { attack: 0.001, decay: 0.2, sustain: 0.01, release: 0.5, attackCurve: "exponential" } },
  },
  snareNoise: {
    type: "bruit", queue: 0.35, niveau: 0.585,
    options: { noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.1 } },
  },
  clap: {
    type: "bruit", queue: 0.2, niveau: 3.2,
    options: { noise: { type: "brown" },
      envelope: { attack: 0.001, decay: 0.1, sustain: 0, release: 0.05 } },
  },
  hihat: {
    type: "metal", queue: 0.2, niveau: 0.415,
    options: { harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5,
      envelope: { attack: 0.001, decay: 0.1, sustain: 0, release: 0.05, attackCurve: "linear" } },
  },
  hihatOpen: {
    type: "metal", queue: 0.55, niveau: 0.383,
    options: { harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5,
      envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.1, attackCurve: "linear" } },
  },
  crash: {
    type: "metal", queue: 2.6, niveau: 0.377,
    options: { harmonicity: 4, modulationIndex: 40, resonance: 3000, octaves: 2,
      envelope: { attack: 0.001, decay: 1.5, sustain: 0, release: 1.0, attackCurve: "linear" } },
  },
  // LA CLOCHE : un métal court et accordé, harmonicité haute pour le battement de deux partiels
  // serrés qui fait sa sonorité, et une résonance basse pour qu'elle reste dans le médium.
  cowbell: {
    type: "metal", queue: 0.5, niveau: 0.228,
    options: { harmonicity: 12, modulationIndex: 20, resonance: 800, octaves: 0.5,
      envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.1, attackCurve: "linear" } },
  },
  // LES CLAVES : un choc de bois, donc très bref et très aigu, sans queue. La décroissance courte
  // est ce qui les distingue de la cloche, qui emploie le même genre de synthèse.
  claves: {
    type: "metal", queue: 0.15, niveau: 0.357,
    options: { harmonicity: 8, modulationIndex: 16, resonance: 5000, octaves: 0.8,
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.03, attackCurve: "linear" } },
  },
  lowTom: {
    type: "membrane", queue: 0.75, niveau: 1.027,
    options: { pitchDecay: 0.04, octaves: 3, oscillator: { type: "sine" },
      envelope: { attack: 0.001, decay: 0.3, sustain: 0.01, release: 0.4, attackCurve: "exponential" } },
  },
  highTom: {
    type: "membrane", queue: 0.75, niveau: 1.017,
    options: { pitchDecay: 0.03, octaves: 3, oscillator: { type: "sine" },
      envelope: { attack: 0.001, decay: 0.3, sustain: 0.01, release: 0.4, attackCurve: "exponential" } },
  },
};

/**
 * Les facteurs de niveau seuls, pour qu'un test puisse les relire.
 *
 * LE RENDU LUI-MÊME NE SE MESURE PAS EN TEST, et c'est ce qui justifie cette exposition. Le polyfill
 * Web Audio de Node ne rend pas `MetalSynth` comme un navigateur : la même frappe de charley ouvert
 * y sort à 1,5 × 10⁸ au lieu de 0,8. Les crêtes sont donc relevées dans l'application, et ce qu'un
 * test peut tenir ici est la table : que chaque voix jouée ait son facteur, qu'aucun ne soit absurde,
 * et que les deux moitiés de la caisse claire gardent le même.
 */
export const NIVEAUX_PERCUSSION: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(Object.entries(VOIX_PERCUSSION).map(([nom, v]) => [nom, v.niveau])),
);

/**
 * Rendu d'une piste MIDI batterie avec des synthétiseurs de percussion.
 * Utilise Tone.js MembraneSynth, MetalSynth et NoiseSynth.
 * Les notes General MIDI sont mappées : 36 kick, 38 snare, 39 clap,
 * 41/45/47 toms graves, 42/46 charley, 48/50 toms aigus, 49 crash, 56 cloche, 75 claves.
 *
 * CHAQUE SON EST RENDU UNE FOIS, puis recopié à chaque frappe. Poser toutes les
 * frappes sur un même synthé de Tone coûtait un temps quadratique dans leur
 * nombre — 200 frappes sur une seule voix demandaient 78 s de calcul, et le nœud
 * Groove Box 537 s pour 150 s de musique. Voir audio/percussions-placement.ts
 * pour la mesure complète et ce que la recopie suppose.
 */
/**
 * Mélange une graine et le nom d'un échantillon en une graine propre à cet échantillon.
 *
 * CHAQUE FRAPPE REPART D'UN POINT CONNU, et c'est ce qui rend la substitution sûre. Si l'on semait
 * une seule fois pour toute la batterie, le rendu dépendrait de l'ORDRE dans lequel les voix sont
 * rendues et du nombre de nombres que Tone consomme pour chacune — deux choses qu'une mise à jour
 * de Tone changerait sans prévenir. Ici, la caisse claire a sa suite, le charleston la sienne.
 */
function graineDEchantillon(graine: number, cle: string): number {
  let h = graine >>> 0;
  for (let i = 0; i < cle.length; i++) h = (Math.imul(h ^ cle.charCodeAt(i), 0x01000193) >>> 0);
  return h >>> 0;
}

/**
 * Rend un échantillon en substituant le hasard de Tone, quand une graine est donnée.
 *
 * LA SUBSTITUTION D'UNE GLOBALE SE JUSTIFIE ICI, ET SA FENÊTRE EST ÉTROITE. Tone consomme son
 * hasard DANS LE RAPPEL SYNCHRONE de `Offline` — la fabrication du tampon de bruit et le choix du
 * décalage de départ s'y font tous les deux —, et non pendant l'attente du rendu. Aucun autre code
 * ne peut donc s'intercaler et consommer la suite à notre place.
 *
 * ET LE SON NE CHANGE PAS. On garde l'algorithme de Tone, on lui donne seulement une suite
 * reproductible. Refaire le bruit nous-mêmes aurait changé le timbre de toutes les batteries du
 * catalogue pour réparer leur reproductibilité, ce qui est un bien mauvais marché.
 */
export async function avecHasardSeme<T>(graine: number | undefined, cle: string, faire: () => Promise<T>): Promise<T> {
  if (graine === undefined) return await faire();
  const vrai = Math.random;
  Math.random = creerAleatoire(graineDEchantillon(graine, cle));
  try {
    return await faire();
  } finally {
    Math.random = vrai;
  }
}

export async function rendreBatterieMidi(opts: OptionsDrumSynth): Promise<AudioBuffer> {
  const { notes, volume, sampleRate = frequenceDeTravail(), graine } = opts;

  const dureeTotale = notes.length > 0
    ? Math.max(0.5, Math.max(...notes.map((n) => n.fin)) + 0.5)
    : 0.5;
  const gain = Math.max(0, Math.min(1, volume / 100));

  const longueur = Math.ceil(dureeTotale * sampleRate);
  const gauche = new Float32Array(longueur);
  const droite = new Float32Array(longueur);

  if (notes.length > 0) {
    const { Gain, MembraneSynth, MetalSynth, NoiseSynth, Offline } = await import("tone");

    const echantillons = new Map<string, Echantillon>();
    for (const d of echantillonsRequis(notes)) {
      const def = VOIX_PERCUSSION[d.voix];
      if (!def) continue;
      // Inutile de rendre une queue plus longue que le morceau : l'ancien rendu
      // coupait les sons au bout du tampon, la recopie fait de même.
      const duree = Math.min(dureeTotale, secondesDeclenchement(d.duree) + def.queue);
      const rendu = await avecHasardSeme(graine, `${d.voix}|${d.duree}|${d.hauteur}`, () => Offline(
        () => {
          // Vélocité 1 et volume 0 dB : les deux sont des gains exacts, la
          // recopie applique le produit. Vérifié dans l'app avant d'y compter.
          const synthe = def.type === "membrane" ? new MembraneSynth(def.options as any)
            : def.type === "metal" ? new MetalSynth(def.options as any)
            : new NoiseSynth(def.options as any);
          if (synthe instanceof MetalSynth) relierMetalEnArbre(synthe, () => new Gain());
          synthe.toDestination();
          if (d.hauteur === null) (synthe as any).triggerAttackRelease(d.duree, 0, 1);
          else (synthe as any).triggerAttackRelease(d.hauteur, d.duree, 0, 1);
        },
        duree,
        2,
        sampleRate,
      ));
      const buf = audioBufferDepuisTone(rendu);
      // COPIE, et non la vue rendue par `getChannelData` : l'échantillon survit
      // au tampon de Tone, qui est libéré à la sortie de cette itération. Sous
      // node-web-audio-api la mémoire est détenue par Rust, et garder la vue
      // faisait planter le worker de test sur une violation d'accès — un
      // usage-après-libération qui, dans le navigateur, aurait tenu par chance.
      // LE NIVEAU DE LA VOIX S'APPLIQUE ICI, une fois pour toutes. L'échantillon est rendu puis
      // recopié à chaque frappe : le régler à la source coûte une multiplication par voix, là où le
      // régler à la pose en coûterait une par frappe.
      const gauche = new Float32Array(buf.getChannelData(0));
      const droite = new Float32Array(buf.getChannelData(1));
      if (def.niveau !== 1) {
        for (let i = 0; i < gauche.length; i++) { gauche[i] *= def.niveau; droite[i] *= def.niveau; }
      }
      echantillons.set(cleEchantillon(d), { gauche, droite });
    }

    placerPercussions({ frappes: notes, echantillons, sortie: { gauche, droite }, sampleRate, gain });
  }

  // LE TAMPON S'ARRÊTE À LA DERNIÈRE TRACE DE SON, et non 0,5 s après la dernière note : la marge
  // servait à laisser sonner les percussions, mais un son éteint y laissait un silence final. Un
  // rendu entièrement muet garde sa longueur, pour ne pas changer un cas sans signal.
  let dernier = longueur - 1;
  while (dernier >= 0 && Math.abs(gauche[dernier]) <= 1e-7 && Math.abs(droite[dernier]) <= 1e-7) dernier--;
  const longueurSortie = dernier >= 0 ? dernier + 1 : longueur;
  const sortie = new AudioBuffer({ numberOfChannels: 2, length: longueurSortie, sampleRate });
  sortie.copyToChannel(gauche.subarray(0, longueurSortie), 0);
  sortie.copyToChannel(droite.subarray(0, longueurSortie), 1);
  return sortie;
}

/**
 * Genere un son metallique synthetique avec Tone.MetalSynth.
 * Le rendu est fait en offline pour obtenir un AudioBuffer directement.
 */
export async function genererMetalSynth(opts: OptionsMetalSynth): Promise<AudioBuffer> {
  const {
    note,
    duree,
    volume,
    harmonicity = 5.1,
    modulationIndex = 32,
    resonance = 4000,
    octaves = 1.5,
    attack = 0.001,
    decay = 1.4,
    release = 0.2,
    sampleRate = frequenceDeTravail(),
  } = opts;

  const { Gain, MetalSynth, Offline } = await import("tone");

  const dureeTotale = Math.max(0.1, duree, decay + release + 0.05);
  const velocity = Math.max(0, Math.min(1, volume / 100));

  const toneBuffer = await Offline(
    () => {
      const synth = new MetalSynth({
        harmonicity,
        modulationIndex,
        resonance,
        octaves,
        envelope: {
          attack,
          decay,
          sustain: 0,
          release,
          attackCurve: "linear",
        },
      }).toDestination();
      relierMetalEnArbre(synth, () => new Gain());
      synth.volume.value = 0;
      synth.triggerAttackRelease(note, "16n", 0, velocity);
    },
    dureeTotale,
    2,
    sampleRate,
  );

  // 2,44 mesuré dans le navigateur au réglage par défaut. Plafonné à la sortie du synthé, et le
  // plafond SUIT LE VOLUME.
  //
  // C'EST ICI, ET NON DANS LA VÉLOCITÉ, QUE LE RÉGLAGE AGIT. `MetalSynth` ne suit presque pas la
  // vélocité qu'on lui passe : mesuré, la valeur efficace allait de 0,004915 à 0,005080 entre les
  // volumes 10 et 100, trois virgule quatre pour cent sur toute la course. Le reste était effacé par
  // la normalisation, qui ramenait à 0,99 un son sorti à 2,44 quelle que soit la vélocité. Le
  // plafond proportionnel rend donc au réglage le seul effet qu'il annonce, le niveau de sortie.
  return plafonnerCrete(audioBufferDepuisTone(toneBuffer), 0.99 * velocity);
}

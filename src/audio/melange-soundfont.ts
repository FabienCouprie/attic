// audio/melange-soundfont.ts — Géométrie, poids et mélange du composant « Mélange SoundFont ».
//
// Les trois points jaunes forment un triangle équilatéral centré sur le carré du graphe, de
// coordonnées 0 à 100. Le point rouge s'y déplace ; chaque couche reçoit un poids proportionnel à
// l'inverse du carré de sa distance au point jaune correspondant, normalisé pour que la somme des
// trois poids vaille un. Sur un sommet exact, la couche correspondante sonne seule.
//
// Le mélange est linéaire, échantillon par échantillon, sur la plus longue des trois couches. Les
// rendus SoundFont étant normalisés sous un, une combinaison convexe reste bornée par un sans
// normalisation supplémentaire.

export interface PointMelange {
  x: number;
  y: number;
}

const CENTRE_X = 50;
const CENTRE_Y = 50;
const RAYON = 36;
const SQRT3 = Math.sqrt(3);

/** Le centre du carré, position de départ du point rouge. */
export const CENTRE_MELANGE: PointMelange = { x: CENTRE_X, y: CENTRE_Y };

/** Les trois points jaunes fixes, sommets d'un triangle équilatéral centré sur le carré. */
export const POINTS_MELANGE: readonly [PointMelange, PointMelange, PointMelange] = [
  { x: CENTRE_X, y: CENTRE_Y - RAYON },
  { x: CENTRE_X - (RAYON * SQRT3) / 2, y: CENTRE_Y + RAYON / 2 },
  { x: CENTRE_X + (RAYON * SQRT3) / 2, y: CENTRE_Y + RAYON / 2 },
];

/** Les trois presets par défaut : piano, cordes, flûte. */
export const SONS_MELANGE_PAR_DEFAUT = [0, 48, 73] as const;

/** Le volume par défaut des trois rendus, comme celui des autres nœuds MIDI. */
export const VOLUME_MELANGE_PAR_DEFAUT = 80;

/** Arrondit une coordonnée au centième et la borne dans le carré de 0 à 100. */
export function arrondirCoordonnee(valeur: number): number {
  if (!Number.isFinite(valeur)) return CENTRE_X;
  return Math.round(Math.min(100, Math.max(0, valeur)) * 100) / 100;
}

/** Écrit une position dans sa forme texte canonique, `x:y`. */
export function formaterPosition(position: PointMelange): string {
  return `${arrondirCoordonnee(position.x)}:${arrondirCoordonnee(position.y)}`;
}

/** Lit la position canonique. Un texte vide ou illisible rend le centre. */
export function lirePosition(texte: string): PointMelange {
  const morceaux = String(texte ?? "").trim().split(":");
  if (morceaux.length !== 2 || morceaux[0].trim() === "" || morceaux[1].trim() === "") {
    return { ...CENTRE_MELANGE };
  }
  const x = Number(morceaux[0]);
  const y = Number(morceaux[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { ...CENTRE_MELANGE };
  return { x: arrondirCoordonnee(x), y: arrondirCoordonnee(y) };
}

/** La position de départ, écrite comme le réglage caché l'attend. */
export const TEXTE_POSITION_CENTRE = formaterPosition(CENTRE_MELANGE);

/**
 * Les trois poids de la position, dans l'ordre des points jaunes.
 *
 * Si la position coïncide avec un point jaune, ce point reçoit tout le poids et les deux autres
 * zéro. Partout ailleurs, le poids suit l'inverse du carré de la distance.
 */
export function poidsMelange(
  position: PointMelange,
  points: readonly [PointMelange, PointMelange, PointMelange] = POINTS_MELANGE,
): [number, number, number] {
  const carres: [number, number, number] = [
    (points[0].x - position.x) ** 2 + (points[0].y - position.y) ** 2,
    (points[1].x - position.x) ** 2 + (points[1].y - position.y) ** 2,
    (points[2].x - position.x) ** 2 + (points[2].y - position.y) ** 2,
  ];
  const sommet = carres.findIndex((d2) => d2 <= 1e-12);
  if (sommet === 0) return [1, 0, 0];
  if (sommet === 1) return [0, 1, 0];
  if (sommet === 2) return [0, 0, 1];
  const inverses: [number, number, number] = [1 / carres[0], 1 / carres[1], 1 / carres[2]];
  const total = inverses[0] + inverses[1] + inverses[2];
  return [inverses[0] / total, inverses[1] / total, inverses[2] / total];
}

/**
 * Le mélange linéaire de plusieurs couches audio, sur la plus longue.
 *
 * Les poids doivent être aussi nombreux que les couches. Une couche plus courte que la sortie est
 * complétée par des zéros ; une couche sans canal supplémentaire n'ajoute rien au-delà du sien.
 */
export function melangerCouches(
  couches: readonly AudioBuffer[],
  poids: readonly number[],
): AudioBuffer {
  if (couches.length === 0 || couches.length !== poids.length) {
    throw new Error("Mélange : une couche par poids est nécessaire.");
  }
  const sampleRate = couches[0].sampleRate;
  const canaux = Math.max(...couches.map((c) => c.numberOfChannels));
  const longueur = Math.max(...couches.map((c) => c.length));
  const sortie = new AudioBuffer({ numberOfChannels: canaux, length: longueur, sampleRate });
  for (let i = 0; i < couches.length; i++) {
    const poidsCouche = poids[i];
    if (!poidsCouche) continue;
    const couche = couches[i];
    for (let canal = 0; canal < couche.numberOfChannels; canal++) {
      const source = couche.getChannelData(canal);
      const cible = sortie.getChannelData(canal);
      for (let n = 0; n < source.length; n++) cible[n] += source[n] * poidsCouche;
    }
  }
  return sortie;
}

/** Une empreinte courte et stable d'un tableau d'octets, par FNV-1a sur 32 bits. */
export function empreinteOctets(octets: Uint8Array): string {
  let h = 2166136261;
  for (let i = 0; i < octets.length; i++) {
    h ^= octets[i] ?? 0;
    h = Math.imul(h, 16777619);
  }
  return `${octets.length.toString(36)}-${(h >>> 0).toString(36)}`;
}

/**
 * La signature des couches : elle identifie le MIDI, le SoundFont, les trois sons et le volume.
 *
 * Elle ne contient pas la position : déplacer le point rouge ne périme pas les couches déjà
 * rendues, et un nouveau lancement à réglages égaux rend la même signature.
 */
export function signatureDesCouches(
  midi: Uint8Array,
  nomSoundFont: string,
  sons: readonly number[],
  volume: number,
): string {
  return [empreinteOctets(midi), nomSoundFont, sons.join(","), String(volume)].join("|");
}

/** Vrai si les couches désignées ont été rendues avec exactement ces trois sons et ce volume. */
export function reglagesDesCouchesAJour(
  reglages: { sons: readonly number[]; volume: number } | undefined,
  sons: readonly number[],
  volume: number,
): boolean {
  return !!reglages
    && reglages.sons.length === 3
    && reglages.sons.every((valeur, i) => valeur === sons[i])
    && reglages.volume === volume;
}

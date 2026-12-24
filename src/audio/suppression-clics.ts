// audio/suppression-clics.ts — Retrouver les clics par l'erreur de prédiction, et les remplacer par
// interpolation autorégressive.
//
// ═══ LE DÉFAUT QUE CE FICHIER CORRIGE, MESURÉ LE 2026-12-23 ═══
//
// LA VERSION D'AVANT DÉTRUISAIT LA MUSIQUE QU'ELLE DEVAIT RÉPARER. Elle comparait l'écart entre deux
// échantillons voisins à sa MOYENNE sur tout le fichier — la variable s'appelait `mediane`, et la
// documentation du réglage disait « dérivée médiane » —, puis elle remplaçait cinq millisecondes de
// chaque côté du dépassement par une rampe en cosinus. Sur six sons de vingt secondes qui n'ont AUCUN
// clic, aux réglages par défaut, elle réécrivait de 14 à 28 % des échantillons, et 87 % d'un
// enregistrement de trompette ; le rapport signal sur bruit de la sortie tombait entre −2,2 et
// 3,5 dB. Chaque dépassement effaçait dix millisecondes, et une moyenne prise sur tout le fichier met
// un passage fort au-dessus du seuil d'un bout à l'autre.
//
// ═══ LA MÉTHODE ═══
//
// 1. L'ERREUR DE PRÉDICTION, ET NON LA DÉRIVÉE. Un modèle autorégressif d'ordre 32, estimé par
//    blocs, prédit chaque échantillon des précédents : la musique se prédit bien, un clic non. C'est
//    la détection de S. V. Vaseghi et P. J. W. Rayner (« Detection and suppression of impulsive noise
//    in speech communication systems », IEE Proceedings I 137(1), 1990), reprise par S. J. Godsill et
//    P. J. W. Rayner, « Digital Audio Restoration », Springer, 1998, chapitre 5.
//
// 2. UNE ÉCHELLE LOCALE, PRISE DES DEUX CÔTÉS, ET SUR LES MAXIMA. Le seuil multiplie le niveau que
//    l'erreur atteint d'ordinaire autour de l'échantillon : pour chaque tranche de 256 échantillons,
//    son maximum ; de chaque côté, la médiane des trois tranches voisines ; et le plus fort des deux
//    côtés. LES MAXIMA, PARCE QU'UNE TROMPETTE A DES IMPULSIONS : son erreur de prédiction porte une
//    pointe à chaque période, que la médiane prenait pour un clic — 15 224 événements en vingt
//    secondes, 2,8 % du son réécrits. LES DEUX CÔTÉS, PARCE QU'UNE ATTAQUE N'EST PAS UN CLIC : après
//    elle, l'erreur reste forte, et le côté droit relève le seuil.
//
// 3. UNE ATTAQUE EST LAISSÉE. Si l'amplitude efficace des 220 échantillons qui suivent l'événement
//    (5 ms à 44,1 kHz) dépasse quatre fois celle des 220 qui le précèdent, c'est le début d'une
//    note : rien n'est remplacé.
//
// 4. L'ÉTENDUE DU CLIC SE CHOISIT, elle ne se fixe pas. Pour chaque longueur possible, l'énergie de
//    l'erreur de prédiction qui reste quand ces échantillons sont remplacés, plus une pénalité de
//    trois variances par échantillon : un échantillon de musique libéré ne fait gagner qu'une
//    variance, un échantillon de clic bien davantage. Un événement plus long que la « Fenêtre »
//    n'est pas un clic, et il est laissé.
//
// 5. LE REMPLACEMENT EST L'INTERPOLATION LSAR (Godsill et Rayner, § 5.2 ; A. J. E. M. Janssen,
//    R. N. J. Veldhuis et L. B. Vries, IEEE Trans. ASSP 34(2), 1986) : les échantillons qui rendent
//    minimale l'énergie de l'erreur de prédiction, sous un modèle d'ordre 128 estimé de part et
//    d'autre. Pour un processus autorégressif gaussien de paramètres connus, c'est l'estimation que
//    rendrait un lisseur de Kalman.
//
// 6. ET IL N'A LIEU QUE S'IL GAGNE. L'interpolation a une erreur attendue, la trace de son inverse
//    fois la variance du modèle. Le clic estimé — l'écart entre ce qui est là et ce qui serait
//    interpolé — doit la dépasser deux fois ; sinon, remplacer ferait plus de tort que le clic. Et
//    une interpolation qui dépasse deux fois le niveau voisin est refusée : c'est le modèle qui
//    s'emballe, pas le clic qui est gros.
//
// CE QUI RESTE FAIBLE, MESURÉ LE 2026-12-24 : un crépitement dense et faible sur une musique forte
// et tonale. Sur une trompette à soixante petits clics par seconde, le rapport signal sur bruit brut
// passe de 37,2 à 27,3 dB, quand le rapport blanchi, qui pèse l'aigu des clics, monte un peu.
//
// CE QUI EST PAYÉ. Le calcul est bien plus lent que l'ancien seuil sur la dérivée, et c'est pourquoi
// le composant calcule hors du fil de l'interface.
import { valeurA } from "./courbe";
import { levinson, rhoDepuisAr } from "./inpainting";

/** Ordre du modèle de détection, et de celui qui choisit l'étendue d'un clic. */
const ORDRE = 32;
/** Ordre du modèle qui remplace : plus long, pour tenir les partielles d'un son tenu. */
const ORDRE_REMPLACEMENT = 128;
/** Le modèle de détection s'estime par blocs, sur une fenêtre deux fois plus large. */
const BLOC = 1024;
/** Les tranches de l'échelle locale, et combien on en prend de chaque côté. */
const TRANCHE = 256;
const COTES = 3;
/** Échantillons de contexte, de chaque côté, pour estimer le modèle d'un clic. */
const CONTEXTE_ETENDUE = 1024;
const CONTEXTE_REMPLACEMENT = 2048;
/** Pénalité d'un échantillon remplacé, en variances de l'erreur de prédiction. */
const PENALITE = 3;
/** Le clic estimé doit dépasser tant de fois l'erreur attendue de l'interpolation. */
const GAIN_EXIGE = 2;
/** Une interpolation qui dépasse tant de fois le niveau voisin est refusée. */
const ENVELOPPE = 2;
/** Rapport d'amplitude après / avant au-delà duquel un événement est une attaque. */
const ATTAQUE = 4;
const DUREE_ATTAQUE = 220;
/** Deux passes : la seconde reprend ce que la première a laissé, une queue de clic surtout. */
const PASSES = 2;

export interface ReglagesClicsVoie {
  /** Multiple de l'échelle locale ; une courbe le fait varier au fil du son. */
  seuil: number | Float32Array;
  /** Largeur maximale d'un clic, en millisecondes. */
  fenetreMs: number;
  sr: number;
}

export interface BilanClics {
  signal: Float32Array;
  /** Les passages remplacés, comptés une fois même s'ils ont été repris par la seconde passe. */
  clics: number;
  echantillons: number;
}

/** Autocorrélation pondérée par une fenêtre de Hann de x[d, f), ajoutée à `r` ; rend Σ h². */
function autocorrelationPonderee(x: Float32Array, d: number, f: number, p: number, r: Float64Array): number {
  const debut = Math.max(0, d), fin = Math.min(x.length, f), n = fin - debut;
  if (n <= p + 1) return 0;
  const w = new Float64Array(n);
  let h2 = 0;
  for (let i = 0; i < n; i++) {
    const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n);
    h2 += h * h;
    w[i] = x[debut + i] * h;
  }
  for (let k = 0; k <= p; k++) {
    let s = 0;
    for (let i = k; i < n; i++) s += w[i] * w[i - k];
    r[k] += s;
  }
  return h2;
}

/** L'énergie de l'erreur de prédiction que laisse le prédicteur `a` sur l'autocorrélation `r`. */
function erreurResiduelle(a: Float64Array, r: Float64Array): number {
  let e = 0;
  for (let k = 0; k < a.length; k++) e += a[k] * r[k];
  return e;
}

/**
 * Le prédicteur d'une autocorrélation, un milliardième de bruit blanc ajouté : c'est le réglage avec
 * lequel la méthode a été mesurée, et il éloigne la récursion de Levinson d'un coefficient de
 * réflexion égal à un, où elle s'arrête.
 */
function predicteur(r: Float64Array): Float64Array {
  const q = Float64Array.from(r);
  q[0] = q[0] * (1 + 1e-9) + 1e-20;
  return levinson(q);
}

interface Modele { a: Float64Array; variance: number }

/**
 * Le modèle d'un passage [d0, f0), estimé de part et d'autre, à distance `p` du passage.
 *
 * LA VARIANCE EST CELLE DU CÔTÉ LE PLUS FORT, et non la moyenne des deux : avant une attaque, le côté
 * gauche est calme, et une variance moyenne y faisait remplacer des dizaines d'échantillons d'une
 * musique que le modèle ne sait pas prédire.
 */
function modele(x: Float32Array, d0: number, f0: number, p: number, contexte: number): Modele {
  const rg = new Float64Array(p + 1), rd = new Float64Array(p + 1);
  const hg = autocorrelationPonderee(x, d0 - contexte - p, d0 - p, p, rg);
  const hd = autocorrelationPonderee(x, f0 + p, f0 + p + contexte, p, rd);
  const a = predicteur(rg.map((v, k) => v + rd[k]));
  const vg = hg > 0 ? erreurResiduelle(predicteur(rg), rg) / hg : 0;
  const vd = hd > 0 ? erreurResiduelle(predicteur(rd), rd) / hd : 0;
  return { a, variance: Math.max(vg, vd, 1e-14) };
}

/**
 * Le facteur de Cholesky en bande de la matrice LSAR de `m` inconnues contiguës.
 *
 * La matrice des inconnues [s, s+m) est le bloc de tête de celle des inconnues [s, s+M) : un seul
 * facteur sert donc à toutes les longueurs essayées.
 */
function facteurBande(rho: Float64Array, m: number): Float64Array {
  const p = rho.length - 1, P = p + 1, L = new Float64Array(m * P);
  for (let i = 0; i < m; i++) {
    for (let j = Math.max(0, i - p); j <= i; j++) {
      let v = rho[i - j];
      for (let k = Math.max(0, i - p); k < j; k++) v -= L[i * P + (i - k)] * L[j * P + (j - k)];
      L[i * P + (i - j)] = i === j ? Math.sqrt(Math.max(v, 1e-30)) : v / L[j * P];
    }
  }
  return L;
}

/** Les `m` échantillons à partir de `s` qui rendent minimale l'erreur de prédiction de `a`. */
function interpoler(x: Float32Array, s: number, m: number, rho: Float64Array, L: Float64Array): Float64Array {
  const p = rho.length - 1, P = p + 1, z = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    let b = 0;
    for (let d = -p; d <= p; d++) {
      const j = i + d;
      if (j < 0 || j >= m) b -= rho[Math.abs(d)] * x[s + j];
    }
    z[i] = b;
  }
  for (let i = 0; i < m; i++) {
    let v = z[i];
    for (let k = Math.max(0, i - p); k < i; k++) v -= L[i * P + (i - k)] * z[k];
    z[i] = v / L[i * P];
  }
  for (let i = m - 1; i >= 0; i--) {
    let v = z[i];
    for (let k = i + 1; k <= Math.min(m - 1, i + p); k++) v -= L[k * P + (k - i)] * z[k];
    z[i] = v / L[i * P];
  }
  return z;
}

/** Trace de l'inverse de la matrice LSAR : l'erreur attendue de l'interpolation, en variances. */
function traceInverse(L: Float64Array, m: number, p: number): number {
  const P = p + 1, u = new Float64Array(m);
  let t = 0;
  for (let j = 0; j < m; j++) {
    for (let i = j; i < m; i++) {
      let v = i === j ? 1 : 0;
      for (let k = Math.max(j, i - p); k < i; k++) v -= L[i * P + (i - k)] * u[k];
      u[i] = v / L[i * P];
      t += u[i] * u[i];
    }
  }
  return t;
}

/** L'énergie de l'erreur de prédiction sur [s, fin) quand [s, s+m) vaut z. */
function energieRestante(x: Float32Array, a: Float64Array, s: number, fin: number, m: number, z: Float64Array): number {
  const p = a.length - 1;
  let E = 0;
  for (let n = s; n < fin; n++) {
    let v = 0;
    for (let k = 0; k <= p; k++) {
      const i = n - k;
      v += a[k] * (i >= s && i < s + m ? z[i - s] : x[i]);
    }
    E += v * v;
  }
  return E;
}

/** L'erreur de prédiction de chaque échantillon, le modèle s'estimant par blocs. */
function erreurParBlocs(y: Float32Array): Float32Array {
  const n = y.length, e = new Float32Array(n);
  const blocs = Math.ceil(n / BLOC);
  for (let b = 0; b < blocs; b++) {
    const d = b * BLOC, f = Math.min(n, d + BLOC), r = new Float64Array(ORDRE + 1);
    autocorrelationPonderee(y, d - BLOC / 2, f + BLOC / 2, ORDRE, r);
    const a = predicteur(r);
    for (let i = Math.max(d, ORDRE); i < f; i++) {
      let v = 0;
      for (let k = 0; k <= ORDRE; k++) v += a[k] * y[i - k];
      e[i] = v;
    }
  }
  return e;
}

function mediane(v: number[]): number {
  if (v.length === 0) return 0;
  const t = [...v].sort((u, w) => u - w), m = t.length >> 1;
  return t.length % 2 ? t[m] : 0.5 * (t[m - 1] + t[m]);
}

/** L'échelle de chaque tranche : la médiane des maxima voisins, du côté le plus fort. */
function echelleDesDeuxCotes(e: Float32Array): Float64Array {
  const tranches = Math.ceil(e.length / TRANCHE), max = new Float64Array(tranches);
  for (let h = 0; h < tranches; h++) {
    let m = 0;
    for (let i = h * TRANCHE; i < Math.min(e.length, (h + 1) * TRANCHE); i++) m = Math.max(m, Math.abs(e[i]));
    max[h] = m;
  }
  const echelle = new Float64Array(tranches);
  for (let h = 0; h < tranches; h++) {
    const gauche: number[] = [], droite: number[] = [];
    for (let j = 1; j <= COTES; j++) {
      if (h - j >= 0) gauche.push(max[h - j]);
      if (h + j < tranches) droite.push(max[h + j]);
    }
    echelle[h] = Math.max(mediane(gauche), mediane(droite), 1e-5);
  }
  return echelle;
}

/** Les dépassements, groupés en événements quand moins de deux ordres les séparent. */
function evenements(e: Float32Array, echelle: Float64Array, seuil: number | Float32Array): [number, number][] {
  const liste: [number, number][] = [];
  let cour: [number, number] | null = null;
  for (let i = ORDRE; i < e.length; i++) {
    if (Math.abs(e[i]) <= valeurA(seuil, i) * echelle[(i / TRANCHE) | 0]) continue;
    if (cour && i - cour[1] <= 2 * ORDRE) cour[1] = i;
    else { if (cour) liste.push(cour); cour = [i, i]; }
  }
  if (cour) liste.push(cour);
  return liste;
}

/** Le niveau après l'événement dépasse-t-il de loin celui d'avant ? */
function estUneAttaque(y: Float32Array, premier: number, dernier: number): boolean {
  let avant = 0, apres = 0;
  for (let i = Math.max(0, premier - 3 - DUREE_ATTAQUE); i < premier - 3; i++) avant += y[i] * y[i];
  for (let i = dernier + 16; i < Math.min(y.length, dernier + 16 + DUREE_ATTAQUE); i++) apres += y[i] * y[i];
  return apres > ATTAQUE * ATTAQUE * Math.max(avant, 1e-12);
}

/**
 * L'interpolation sort-elle de l'enveloppe du signal qui l'entoure ?
 *
 * UN MODÈLE D'ORDRE 128 PEUT ÊTRE MAL CONDITIONNÉ, et l'interpolation s'emballe alors : mesuré sur un
 * enregistrement de trompette, un clic d'énergie 0,47 en laissait une de 170 après sa réparation.
 * La règle du gain ne l'arrête pas — un écart énorme ressemble, pour elle, à un énorme clic —, d'où
 * ce garde-fou : jamais plus de deux fois la plus forte valeur des 128 échantillons de chaque côté.
 */
function horsDeLEnveloppe(y: Float32Array, s: number, m: number, z: Float64Array): boolean {
  let autour = 0, dedans = 0;
  for (let i = Math.max(0, s - ORDRE_REMPLACEMENT); i < s; i++) autour = Math.max(autour, Math.abs(y[i]));
  for (let i = s + m; i < Math.min(y.length, s + m + ORDRE_REMPLACEMENT); i++) autour = Math.max(autour, Math.abs(y[i]));
  for (let i = 0; i < m; i++) dedans = Math.max(dedans, Math.abs(z[i]));
  return dedans > ENVELOPPE * autour;
}

/** Les longueurs essayées : une à une jusqu'à 16, puis de plus en plus espacées. */
function longueurs(max: number): number[] {
  const g: number[] = [];
  for (let m = 1; m <= max; m += m < 16 ? 1 : m < 32 ? 2 : m < 64 ? 4 : m < 128 ? 8 : 16) g.push(m);
  if (g[g.length - 1] !== max) g.push(max);
  return g;
}

/**
 * Le début et la longueur du clic que porte un événement, ou `null`.
 *
 * LA PLAGE D'ÉNERGIE S'ARRÊTE AVANT L'ÉVÉNEMENT SUIVANT, encore intact : sans cette borne, libérer les
 * échantillons qui le précèdent faisait baisser l'erreur de SON clic, et la zone s'étendait d'un clic
 * à l'autre, sur toute la musique entre les deux.
 */
function etendue(
  y: Float32Array, premier: number, suivant: number, largeurMax: number,
): { s: number; m: number } | null {
  let meilleur: { cout: number; s: number; m: number } | null = null;
  for (let s = premier - 3; s <= premier; s++) {
    const mMax = Math.min(largeurMax, y.length - s - ORDRE_REMPLACEMENT - 1, suivant - s - ORDRE);
    if (s < ORDRE_REMPLACEMENT || mMax < 1) continue;
    const { a, variance } = modele(y, s, s + mMax, ORDRE, CONTEXTE_ETENDUE);
    const rho = rhoDepuisAr(a), L = facteurBande(rho, mMax);
    for (const m of longueurs(mMax)) {
      const z = interpoler(y, s, m, rho, L);
      const cout = energieRestante(y, a, s, s + mMax + ORDRE, m, z) / variance + PENALITE * m;
      if (!meilleur || cout < meilleur.cout) meilleur = { cout, s, m };
    }
  }
  return meilleur && { s: meilleur.s, m: meilleur.m };
}

/** Une voie, rendue sans ses clics. */
export function supprimerClicsVoie(x: Float32Array, o: ReglagesClicsVoie): BilanClics {
  const n = x.length, y = Float32Array.from(x), remplace = new Uint8Array(n);
  const largeurMax = Math.max(1, Math.round((o.fenetreMs / 1000) * o.sr));
  for (let passe = 0; passe < PASSES; passe++) {
    const e = erreurParBlocs(y);
    const liste = evenements(e, echelleDesDeuxCotes(e), o.seuil);
    for (let k = 0; k < liste.length; k++) {
      const [premier, dernier] = liste[k];
      const suivant = k + 1 < liste.length ? liste[k + 1][0] - 2 : n;
      if (dernier - premier + 1 > largeurMax || estUneAttaque(y, premier, dernier)) continue;
      const zone = etendue(y, premier, suivant, largeurMax);
      if (!zone || zone.m >= largeurMax) continue;
      const { s, m } = zone;
      // L'ordre du remplacement s'arrête, lui aussi, avant l'événement suivant.
      const q = Math.max(ORDRE, Math.min(ORDRE_REMPLACEMENT, suivant - (s + m) - 1));
      const { a, variance } = modele(y, s, s + m, q, CONTEXTE_REMPLACEMENT);
      const rho = rhoDepuisAr(a), L = facteurBande(rho, m), z = interpoler(y, s, m, rho, L);
      if (horsDeLEnveloppe(y, s, m, z)) continue;
      let ecart = 0;
      for (let i = 0; i < m; i++) ecart += (y[s + i] - z[i]) ** 2;
      if (ecart <= GAIN_EXIGE * variance * traceInverse(L, m, q)) continue;
      for (let i = 0; i < m; i++) { y[s + i] = z[i]; remplace[s + i] = 1; }
    }
  }
  let clics = 0, echantillons = 0;
  for (let i = 0; i < n; i++) {
    if (!remplace[i]) continue;
    echantillons++;
    if (i === 0 || !remplace[i - 1]) clics++;
  }
  return { signal: y, clics, echantillons };
}

/** Le tampon entier, voie par voie : le seuil modulé se lit au même échantillon sur chacune. */
export function supprimerClics(buffer: AudioBuffer, seuil: number | Float32Array, fenetreMs: number): AudioBuffer {
  const resultat = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels, length: buffer.length, sampleRate: buffer.sampleRate,
  });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const { signal } = supprimerClicsVoie(buffer.getChannelData(c), { seuil, fenetreMs, sr: buffer.sampleRate });
    resultat.getChannelData(c).set(signal);
  }
  return resultat;
}

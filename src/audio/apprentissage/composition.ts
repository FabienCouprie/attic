// audio/apprentissage/composition.ts — Composer avec un modèle, sur le processeur seul.
//
// PAS BESOIN DE CARTE GRAPHIQUE POUR COMPOSER : un signe à la fois, en gardant ce que les signes d'avant
// ont donné (les clés et les valeurs de chaque attention), un processeur en écrit plusieurs centaines par
// seconde. Le calcul est celui de `moteur-carte.ts`, écrit une seconde fois ; l'épreuve
// `tests-e2e/apprentissage-moteur.spec.ts` compare les deux pertes à quatre décimales.
//
// UNE PIÈCE PLUS LONGUE QUE CE QUE LE MODÈLE VOIT se compose par une fenêtre qui glisse : quand elle est
// pleine, le modèle relit la demande, la fiche, puis les dernières mesures, et continue. C'est ce que les
// extraits du corpus lui ont appris (`suites.ts`).
//
// DEUX ENDROITS OÙ LA GRAMMAIRE FAISAIT JOUER CE QUE LE MODÈLE NE VOULAIT PAS, mesurés le 2026-12-21 sur un
// modèle appris de 6 586 vrais MIDI :
//   · UNE NUANCE AU MILIEU D'UN ACCORD. Un accord s'écrit du grave à l'aigu. Après une nuance, dans un accord déjà
//     chargé, le modèle croit ouvrir un autre accord et veut une note plus basse ; seule une plus haute est permise,
//     et l'accord grimpait jusqu'à la note 127. La nuance est donc reprise si, après elle, moins de la moitié des
//     chances va à ce qui est permis. Dans de vraies pièces, cette part ne descend pas sous 97 %.
//   · LA DERNIÈRE MESURE. Une mesure de plus y est interdite, et ses chances allaient à d'autres instruments :
//     quatre fois plus que dans une mesure ordinaire. Vouloir une mesure de plus, c'est y vouloir finir.

import type { FormeModele } from "./configuration";
import { LECTURE, vuesDesPoids } from "./configuration";
import { Grammaire, type Contraintes } from "./grammaire";
import { aLEchelle, appuyer, COUCHES_DE_LECTURE, ouvreLesNotes, signesDits } from "./idee";
import { reduire, SANS_JEU, SORTIES_DU_JEU, surpriseDuJeu, tirerLeJeu, type JeuDeNote } from "./jeu";
import { BARRE, FIN, SUITE, type Codeur } from "./vocabulaire";

/** Une suite de blocs qui lit une ligne à la fois, en gardant les clés et les valeurs de chaque attention. */
class Traversee {
  private readonly w: Map<string, Float32Array>;
  private readonly prefixe: string;
  private readonly cles: Float32Array[];
  private readonly valeurs: Float32Array[];
  private readonly d: number;
  private readonly h: number;

  constructor(forme: FormeModele, w: Map<string, Float32Array>, couches: number, prefixe = "") {
    const n = forme.contexte * forme.largeur, caches = () => Array.from({ length: couches }, () => new Float32Array(n));
    this.w = w; this.prefixe = prefixe; this.d = forme.largeur; this.h = forme.tetes;
    this.cles = caches(); this.valeurs = caches();
  }

  /** Fait passer la ligne `x`, de la place `p`, par tous les blocs, sur place. */
  passer(x: Float32Array, p: number): void {
    const { d, h } = this, dh = d / h;
    for (let c = 0; c < this.cles.length; c++) {
      const w = (nom: string) => this.w.get(`${this.prefixe}${nom}.${c}`)!;
      const y = norme(x, w("gainA")), k = this.cles[c], v = this.valeurs[c];
      const q = produit(y, w("question"), d, new Float32Array(d));
      produit(y, w("cle"), d, k.subarray(p * d, p * d + d));
      produit(y, w("valeur"), d, v.subarray(p * d, p * d + d));
      const s = new Float32Array(d), a = new Float32Array(p + 1);
      for (let t = 0; t < h; t++) {
        const b = t * dh;
        let haut = -Infinity, somme = 0;
        for (let j = 0; j <= p; j++) {
          let z = 0;
          for (let i = 0; i < dh; i++) z += q[b + i] * k[j * d + b + i];
          a[j] = z / Math.sqrt(dh);
          if (a[j] > haut) haut = a[j];
        }
        for (let j = 0; j <= p; j++) { a[j] = Math.exp(a[j] - haut); somme += a[j]; }
        for (let j = 0; j <= p; j++) {
          const z = a[j] / somme;
          for (let i = 0; i < dh; i++) s[b + i] += z * v[j * d + b + i];
        }
      }
      ajouter(x, produit(s, w("rendu"), d, new Float32Array(d)));
      const m = produit(norme(x, w("gainB")), w("monte"), 4 * d, new Float32Array(4 * d));
      for (let i = 0; i < m.length; i++) if (m[i] < 0) m[i] = 0;
      ajouter(x, produit(m, w("descend"), d, new Float32Array(d)));
    }
  }
}

/** Un modèle prêt à lire et à prédire, un signe à la fois. */
export class Lecteur {
  readonly forme: FormeModele;
  readonly mots: number;
  /** Les deux lois du dernier signe lu : elles ne valent que s'il finit une note, chez un transformeur probabiliste. */
  readonly loisDuJeu = new Float32Array(SORTIES_DU_JEU);
  private readonly w: Map<string, Float32Array>;
  private readonly corps: Traversee;
  private place = 0;
  /** Ce que l'idée ajoute à chaque choix, une fois les notes ouvertes ; ce qu'elle pèse de plus sur chaque signe, si on l'appuie ; et si l'on y est. */
  private pensee: Float32Array | null = null;
  private appui: Float32Array | null = null;
  private dansLesNotes = false;

  constructor(forme: FormeModele, mots: number, poids: Float32Array) {
    this.forme = forme;
    this.mots = mots;
    this.w = vuesDesPoids(forme, mots, poids);
    this.corps = new Traversee(forme, this.w, forme.couches);
  }

  /** Combien de signes ont été lus depuis le départ. */
  get lus(): number { return this.place; }
  recommencer(): void { this.place = 0; this.dansLesNotes = false; }
  /** Oublie le dernier signe lu : le suivant prendra sa place. Il ne doit pas avoir ouvert les notes. */
  oublier(): void { this.place--; }

  /**
   * Donne au modèle l'idée de la pièce, ou la lui retire : elle vaut jusqu'à la suivante. À force un, elle pèse comme
   * pendant l'apprentissage ; au-delà, elle ne pèse plus qu'entre les signes plausibles (`appuyer`).
   */
  penser(idee: Float32Array | null, force = 1): void {
    const d = this.forme.largeur, table = this.w.get("table")!;
    const pensee = idee && this.forme.idee ? produit(idee.map((x) => Math.min(1, force) * x), this.w.get("ideeRendue")!, d, new Float32Array(d)) : null;
    this.pensee = pensee;
    this.appui = pensee && force > 1 ? new Float32Array(this.mots).map((_, v) => (force - 1) * pensee.reduce((s, x, i) => s + x * table[v * d + i], 0)) : null;
  }

  private plonger(signe: number, p: number): Float32Array {
    const d = this.forme.largeur, x = new Float32Array(d), table = this.w.get("table")!, places = this.w.get("places")!;
    for (let i = 0; i < d; i++) x[i] = table[signe * d + i] + places[p * d + i];
    return x;
  }

  /** L'idée d'un extrait, là où se rangent celles que l'on tire. */
  lireLIdee(suite: readonly number[]): Float32Array { return aLEchelle(this.resumer(suite), this.w.get("ideeEchelle")!); }

  /** Ce que le petit réseau tire d'un extrait entier, moins ce que sa fiche en faisait attendre, avant de le ramener à l'échelle des autres. */
  resumer(suite: readonly number[]): Float32Array {
    const d = this.forme.largeur, n = this.forme.idee!, t = new Traversee(this.forme, this.w, COUCHES_DE_LECTURE, LECTURE), resume = new Float32Array(d), gain = this.w.get("gainIdee")!;
    let notes = 0;
    suite.slice(0, this.forme.contexte).forEach((signe, p) => {
      const x = this.plonger(signe, p);
      t.passer(x, p);
      if (!notes && !ouvreLesNotes(signe)) return;
      notes++;
      ajouter(resume, norme(x, gain));
    });
    const lue = produit(resume.map((x) => x / Math.max(1, notes)), this.w.get("ideeLue")!, n, new Float32Array(n));
    const attendue = produit(signesDits(suite, suite.length, this.mots), this.w.get("ideeAttendue")!, n, new Float32Array(n));
    return lue.map((x, i) => x - attendue[i]);
  }

  /**
   * Lit un signe, et rend la note que le modèle donne à chaque signe qui pourrait suivre. `force` et `retard`
   * sont ceux de la note que le signe d'avant a finie, en unités réduites.
   */
  lire(signe: number, force = 0, retard = 0): Float32Array {
    const d = this.forme.largeur, p = this.place++, w = this.w, table = w.get("table")!;
    if (p >= this.forme.contexte) throw new Error("le modèle ne voit pas plus loin");
    const x = this.plonger(signe, p);
    this.dansLesNotes ||= ouvreLesNotes(signe);
    const lu = w.get("jeuLu"), rendu = w.get("jeuRendu");
    if (lu && (force || retard)) for (let i = 0; i < d; i++) x[i] += force * lu[i] + retard * lu[d + i];
    this.corps.passer(x, p);
    const z = norme(x, w.get("gainFinal")!), notes = new Float32Array(this.mots);
    if (this.pensee && this.dansLesNotes) ajouter(z, this.pensee);
    if (rendu) produit(z, rendu, SORTIES_DU_JEU, this.loisDuJeu);
    for (let j = 0; j < this.mots; j++) {
      let u = 0;
      const b = j * d;
      for (let i = 0; i < d; i++) u += z[i] * table[b + i];
      notes[j] = u;
    }
    if (this.appui && this.dansLesNotes) appuyer(notes, this.appui);
    return notes;
  }
}

function produit(x: Float32Array, W: Float32Array, s: number, r: Float32Array): Float32Array {
  r.fill(0);
  for (let i = 0; i < x.length; i++) {
    const a = x[i];
    if (a === 0) continue;
    const b = i * s;
    for (let j = 0; j < s; j++) r[j] += a * W[b + j];
  }
  return r;
}

function norme(x: Float32Array, gain: Float32Array): Float32Array {
  let s = 0;
  for (const v of x) s += v * v;
  const r = 1 / Math.sqrt(s / x.length + 1e-6), y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] * r * gain[i];
  return y;
}

function ajouter(x: Float32Array, y: Float32Array): void {
  for (let i = 0; i < x.length; i++) x[i] += y[i];
}

/** Lit une suite entière avec le jeu de ses notes, deux nombres par signe, et rend ce que le modèle dit du signe suivant. */
function lireLaSuite(l: Lecteur, suite: readonly number[], jeux?: ArrayLike<number>, surChaque?: (notes: Float32Array, i: number) => void): Float32Array {
  l.recommencer();
  let notes: Float32Array = new Float32Array(0);
  for (let i = 0; i < suite.length; i++) {
    const joue = jeux && i > 0 && jeux[2 * i - 2] !== SANS_JEU;
    notes = joue ? l.lire(suite[i], jeux[2 * i - 2], jeux[2 * i - 1]) : l.lire(suite[i]);
    surChaque?.(notes, i);
  }
  return notes;
}

/** La perte d'une suite : de combien le modèle s'étonne de chaque signe à partir du rang `des`, et du jeu de la note qu'il suit. */
export function pertesDe(l: Lecteur, suite: readonly number[], des: number, jeux?: ArrayLike<number>): number[] {
  const pertes: number[] = [];
  lireLaSuite(l, suite.slice(0, Math.min(suite.length - 1, l.forme.contexte)), jeux, (notes, i) => {
    if (i + 1 < des) return;
    let haut = -Infinity, somme = 0;
    for (const x of notes) if (x > haut) haut = x;
    for (const x of notes) somme += Math.exp(x - haut);
    const [force, retard] = jeux && jeux[2 * i] !== SANS_JEU ? surpriseDuJeu(l.loisDuJeu, jeux[2 * i], jeux[2 * i + 1]) : [0, 0];
    pertes.push(Math.log(somme) + haut - notes[suite[i + 1]] + force + retard);
  });
  return pertes;
}

/** Tire un signe parmi les permis : plus la fantaisie est haute, plus les signes rares ont leur chance. */
export function tirer(notes: Float32Array, permis: (i: number) => boolean, fantaisie: number, r: () => number): number {
  const rangs: number[] = [];
  let haut = -Infinity;
  for (let i = 0; i < notes.length; i++) if (permis(i)) { rangs.push(i); if (notes[i] > haut) haut = notes[i]; }
  if (rangs.length === 0) return FIN;
  if (fantaisie <= 0) return rangs.find((i) => notes[i] === haut)!;
  const chances = rangs.map((i) => Math.exp((notes[i] - haut) / fantaisie));
  let u = r() * chances.reduce((s, x) => s + x, 0);
  for (let k = 0; k < rangs.length; k++) { u -= chances[k]; if (u <= 0) return rangs[k]; }
  return rangs[rangs.length - 1];
}

/** La part des chances qui va aux signes permis : à un, le modèle est libre ; près de zéro, il ne voulait rien de ce qu'on lui laisse. */
export function partPermise(notes: Float32Array, permis: (i: number) => boolean): number {
  let haut = -Infinity, toutes = 0, permises = 0;
  for (const x of notes) if (x > haut) haut = x;
  for (let i = 0; i < notes.length; i++) {
    const x = Math.exp(notes[i] - haut);
    toutes += x;
    if (permis(i)) permises += x;
  }
  return permises / toutes;
}

/** Donne à la fin les chances d'une mesure de plus, sur place. */
export function finirPlutot(notes: Float32Array, barre: number): void {
  const haut = Math.max(notes[FIN], notes[barre]);
  notes[FIN] = haut + Math.log(Math.exp(notes[FIN] - haut) + Math.exp(notes[barre] - haut));
  notes[barre] = -Infinity;
}

export interface DemandeDeComposition {
  phrase: string;
  contraintes?: Contraintes;
  fantaisie: number;
  /** L'idée de la pièce, pour un transformeur variationnel, et combien elle penche les choix. */
  idee?: Float32Array;
  force?: number;
  /** Combien de signes le modèle a appris à voir : au-delà, ses places n'ont jamais servi. */
  vus: number;
}

/** Au-delà, une pièce qui ne s'arrête pas est coupée à sa dernière mesure. */
export const SIGNES_AU_PLUS = 20000;

/** Une composition : ses signes, fiche comprise et demande ôtée, et le jeu de chaque note au rang du signe qui la finit. */
export interface Composition { suite: number[]; jeux?: (JeuDeNote | undefined)[] }

/** Compose une pièce. La fantaisie élargit le choix des signes et, de même, les lois normales du jeu. */
export function composer(l: Lecteur, co: Codeur, o: DemandeDeComposition, r: () => number, progres?: (mesures: number) => void): Composition {
  const fenetre = Math.min(o.vus, l.forme.contexte), grammaire = new Grammaire(co, o.contraintes);
  const demande = co.demande(o.phrase).slice(-Math.floor(fenetre / 4));
  l.penser(o.idee ?? null, o.force);
  let notes = lireLaSuite(l, demande), dernieres = 0, sansNuance = false;
  const suite: number[] = [], jeux: (JeuDeNote | undefined)[] = [], estNuance = (i: number) => co.signes[i].famille === "NUANCE", permis = (i: number) => grammaire.permis(i);
  const rendre = (s: number[]): Composition => ({ suite: s, ...(l.forme.jeu ? { jeux: jeux.slice(0, s.length) } : {}) });
  while (suite.length < SIGNES_AU_PLUS) {
    const s = tirer(notes, sansNuance ? (i) => permis(i) && !estNuance(i) : permis, o.fantaisie, r), aVerifier = grammaire.dansUnAccord && estNuance(s);
    sansNuance = false;
    suite.push(s);
    jeux.push(undefined);
    if (s === FIN) return rendre(suite);
    grammaire.avancer(s);
    if (grammaire.ouvertes !== dernieres) { dernieres = grammaire.ouvertes; progres?.(dernieres); }
    if (l.lus >= fenetre - 1) {
      // LA FENÊTRE GLISSE : la demande, la fiche, le signe qui dit « ceci est une suite », puis les
      // dernières mesures, jusqu'à la moitié de ce que le modèle voit.
      const rangs = reprise(co, suite, Math.floor(fenetre / 2));
      notes = lireLaSuite(l, [...demande, ...rangs.map((i) => suite[i] ?? SUITE)], [...demande.map(() => undefined), ...rangs.map((i) => jeux[i])]
        .flatMap((j) => (j ? reduire(j) : [SANS_JEU, SANS_JEU])));
    } else {
      const avant = jeux[suite.length - 2], suivantes = avant ? l.lire(s, ...reduire(avant)) : l.lire(s);
      if (aVerifier && partPermise(suivantes, permis) < 0.5) {
        // LA NUANCE EST REPRISE, et l'on tire de nouveau, sans nuance. Quand la fenêtre glisse, un signe sur
        // plusieurs centaines, elle ne l'est pas : le modèle a déjà relu autre chose.
        l.oublier();
        grammaire.oublierLaNuance();
        suite.pop();
        jeux.pop();
        sansNuance = true;
        continue;
      }
      notes = suivantes;
    }
    if (grammaire.mesuresFaites) finirPlutot(notes, BARRE);
    if (l.forme.jeu && co.finitUneNote(s)) jeux[suite.length - 1] = tirerLeJeu(l.loisDuJeu, o.fantaisie, r);
  }
  // Coupée à la dernière mesure entière, et refermée.
  return rendre([...suite.slice(0, Math.max(1, suite.lastIndexOf(co.rang("BARRE")!))), FIN]);
}

/**
 * Ce que le modèle relit d'une composition en cours quand sa vue est pleine : la fiche, puis `SUITE`, puis les
 * dernières mesures, dans la place offerte. Rend des rangs de `suite`, et -1 pour `SUITE`.
 */
export function reprise(co: Codeur, suite: readonly number[], place: number): number[] {
  const barre = co.rang("BARRE")!, debuts = suite.flatMap((s, i) => (s === barre ? [i] : []));
  const rangs = [...suite.keys()], tete = rangs.slice(0, debuts[0] ?? suite.length);
  let depart = debuts.find((i) => suite.length - i <= place);
  // Une mesure plus longue que la place se reprend par sa fin, et non par rien.
  depart ??= Math.max(debuts[0] ?? 0, suite.length - place);
  return depart === debuts[0] ? rangs : [...tete, -1, ...rangs.slice(depart)];
}

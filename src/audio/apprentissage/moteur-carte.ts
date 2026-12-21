// audio/apprentissage/moteur-carte.ts — Apprendre sur la carte graphique, sans bibliothèque.
//
// CE QUE FAIT UN PAS : des jetons entrent, le modèle prédit chaque jeton suivant, la perte dit de combien
// il se trompe, la passe arrière dit de quel côté bouger chaque poids, et AdamW les bouge un peu. Tout
// tient dans une liste d'envois fixée une fois : seuls les jetons et le taux changent d'un pas à l'autre.
//
// LE MOTEUR NE CONNAÎT NI LE CORPUS, NI LES MESURES : il reçoit des lots de jetons. La boucle qui choisit
// les lots, mesure et s'arrête est dans `boucle.ts`, et s'essaie sans carte.
//
// IL TOURNE DANS UN OUVRIER (`workers/apprentissage-worker.ts`), où WebGPU existe aussi : la lecture des
// pertes et la préparation des lots ne prennent rien au fil de la page.

import { LECTURE as DE_LECTURE, nombreDePoids, poidsDuModele, type FormeModele } from "./configuration";
import { GROUPES_EN_LARGEUR, NUANCEURS, PRODUIT, type NomDeNuanceur } from "./nuanceurs";
import type { Mesure, MoteurApprenant, ReprisePoids } from "./boucle";
import { COUCHES_DE_LECTURE, PART_D_UN_LOT, placesDesNotes, PRIX_D_UN_NOMBRE, signesDits, tirerDesIdees } from "./idee";
import { PLANCHERS, POIDS_DU_JEU, SANS_JEU, SORTIES_DU_JEU } from "./jeu";
import { MUETTE, type Lot } from "./suites";

/** Les drapeaux de WebGPU, aux valeurs de sa norme : TypeScript en porte les types, non les constantes. */
const USAGE = { MAP_READ: 0x1, COPY_SRC: 0x4, COPY_DST: 0x8, UNIFORM: 0x40, STORAGE: 0x80 } as const, LECTURE = 0x1;

interface Envoi { tuyau: GPUComputePipeline; liaisons: GPUBindGroup; groupes: [number, number, number]; reglages?: GPUBuffer }
interface PoidsSurCarte { nom: string; nombre: number; decroit: boolean; p: GPUBuffer; g: GPUBuffer; m: GPUBuffer; v: GPUBuffer; maj?: Envoi }
type Pas2 = readonly [number, number];
/** Un envoi, ou un tampon à remettre à zéro avant la suite. */
type Etape = Envoi | { efface: GPUBuffer };
const POIDS_D_UN_BLOC = ["gainA", "question", "cle", "valeur", "rendu", "gainB", "monte", "descend"] as const;
/** Un bloc : ses poids, et ce que l'aller laisse au retour. */
type Bloc = Record<(typeof POIDS_D_UN_BLOC)[number], PoidsSurCarte> & Record<"n1" | "Q" | "K" | "W" | "A" | "C" | "xm" | "n2" | "H", GPUBuffer>;

/** Les tampons de travail du retour, que tous les blocs se prêtent. */
type Travail = Record<"dn" | "dH" | "dC" | "dV" | "dQ" | "dK" | "dS", GPUBuffer>;
const cases = (n: number) => Math.ceil(n / 64);

/** La carte graphique est absente, ou ne se laisse pas prendre : le message le dit, sans repli lent. */
export class CarteAbsente extends Error {}

export interface OptionsDuMoteur {
  forme: FormeModele;
  mots: number;
  /** La longueur d'un extrait, au plus le contexte du modèle, et le nombre d'extraits d'un pas. */
  rangee: number;
  lot: number;
  poids: Float32Array;
  reprise?: ReprisePoids;
}

export class MoteurCarte implements MoteurApprenant {
  readonly carte: string;
  readonly rangee: number;
  readonly lot: number;
  /** Se règle si la carte est perdue : l'attente en cours ne finirait jamais sans cela. */
  readonly perdue: Promise<never>;
  private readonly dev: GPUDevice;
  private readonly forme: FormeModele;
  private readonly mots: number;
  private readonly places: number;
  private readonly tuyaux = new Map<NomDeNuanceur, GPUComputePipeline>();
  private readonly poids: PoidsSurCarte[] = [];
  private readonly avant: Etape[] = [];
  private readonly arriere: Etape[] = [];
  private readonly majs: Envoi[] = [];
  private perte!: Envoi;
  private perteDuJeu?: Envoi;
  private pas = 0;
  private utiles = 1;
  private notes = 1;
  private jetons!: GPUBuffer; private cibles!: GPUBuffer; private pertes!: GPUBuffer;
  private lecture!: GPUBuffer;
  /** Le jeu à rendre, au rang du signe qui finit la note, et le jeu lu, une place plus loin. */
  private jeux?: GPUBuffer; private lus?: GPUBuffer;
  /** Le hasard de l'idée de chaque extrait, les places où elle s'ajoute et se lit, les rangées qui en ont une, et ce que la fiche en dit déjà. */
  private idee?: Record<"hasard" | "masque" | "moyenne" | "pleines" | "dits" | "releves", GPUBuffer> & { tirer: Envoi };
  private extraits = 1;

  private constructor(dev: GPUDevice, carte: string, o: OptionsDuMoteur) {
    this.dev = dev; this.carte = carte; this.forme = o.forme; this.mots = o.mots;
    this.rangee = o.rangee; this.lot = o.lot; this.places = o.rangee * o.lot;
    this.perdue = dev.lost.then((i) => { throw new Error(`carte graphique perdue : ${i.message || i.reason}`); });
    this.perdue.catch(() => {});
  }

  static async creer(o: OptionsDuMoteur): Promise<MoteurCarte> {
    const gpu = (globalThis.navigator as Navigator | undefined)?.gpu;
    const adaptateur = await gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
    if (!adaptateur) throw new CarteAbsente();
    const { maxStorageBufferBindingSize, maxBufferSize } = adaptateur.limits;
    const dev = await adaptateur.requestDevice({ requiredLimits: { maxStorageBufferBindingSize, maxBufferSize } });
    const { vendor, architecture } = adaptateur.info;
    const m = new MoteurCarte(dev, [vendor, architecture].filter(Boolean).join(" ") || "WebGPU", o);
    // UNE ERREUR DE VALIDATION NE LÈVE PAS D'ELLE-MÊME en WebGPU : elle se demande, ou elle se perd.
    dev.pushErrorScope("validation"); dev.pushErrorScope("out-of-memory");
    for (const [nom, code] of Object.entries({ produit: PRODUIT, ...NUANCEURS })) {
      m.tuyaux.set(nom as NomDeNuanceur, await dev.createComputePipelineAsync({ layout: "auto", compute: { module: dev.createShaderModule({ code }), entryPoint: "main" } }));
    }
    m.poser(o);
    m.enchainer();
    const memoire = await dev.popErrorScope(), validation = await dev.popErrorScope();
    if (memoire || validation) { dev.destroy(); throw new Error(`la carte graphique refuse ce modèle : ${(memoire ?? validation)!.message.slice(0, 300)}`); }
    return m;
  }

  /** Une perte par signe, et deux par place pour le jeu : la force et le retard. */
  private get nombreDePertes(): number { return this.places * (this.forme.jeu ? 3 : 1); }

  private tampon(n: number): GPUBuffer {
    return this.dev.createBuffer({ size: n * 4, usage: USAGE.STORAGE | USAGE.COPY_DST | USAGE.COPY_SRC });
  }

  private reglages(donnees: ArrayBuffer): GPUBuffer {
    const b = this.dev.createBuffer({ size: donnees.byteLength, usage: USAGE.UNIFORM | USAGE.COPY_DST });
    this.dev.queue.writeBuffer(b, 0, donnees);
    return b;
  }

  private lier(nom: NomDeNuanceur, tampons: GPUBuffer[]): { tuyau: GPUComputePipeline; liaisons: GPUBindGroup } {
    const tuyau = this.tuyaux.get(nom)!;
    return { tuyau, liaisons: this.dev.createBindGroup({ layout: tuyau.getBindGroupLayout(0), entries: tampons.map((buffer, binding) => ({ binding, resource: { buffer } })) }) };
  }

  private poser(o: OptionsDuMoteur): void {
    let rang = 0;
    for (const { nom, nombre, decroit } of poidsDuModele(this.forme, this.mots)) {
      const q: PoidsSurCarte = { nom, nombre, decroit, p: this.tampon(nombre), g: this.tampon(nombre), m: this.tampon(nombre), v: this.tampon(nombre) };
      const ecrire = (b: GPUBuffer, source: Float32Array) => this.dev.queue.writeBuffer(b, 0, source as Float32Array<ArrayBuffer>, rang, nombre);
      ecrire(q.p, o.poids);
      if (o.reprise) { ecrire(q.m, o.reprise.m); ecrire(q.v, o.reprise.v); }
      this.poids.push(q);
      rang += nombre;
    }
    this.pas = o.reprise?.pas ?? 0;
    this.lecture = this.dev.createBuffer({ size: Math.max(rang, this.nombreDePertes) * 4, usage: USAGE.COPY_DST | USAGE.MAP_READ });
  }

  /** C = échelle × A × B : chaque matrice dit son pas d'une ligne à l'autre et d'une colonne à l'autre. */
  private produit(
    liste: Etape[], A: GPUBuffer, B: GPUBuffer, C: GPUBuffer,
    [lignes, cols, dedans]: readonly [number, number, number], [ai, ak]: Pas2, [bk, bj]: Pas2, [ci, cj]: Pas2,
    { lots = 1, tetes = 1, a = [0, 0] as Pas2, b = [0, 0] as Pas2, c = [0, 0] as Pas2, ech = 1, cumul = 0 } = {},
  ): void {
    const u = new ArrayBuffer(80);
    new Uint32Array(u).set([lignes, cols, dedans, lots, ai, ak, a[0], a[1], bk, bj, b[0], b[1], ci, cj, c[0], c[1], tetes, cumul]);
    new Float32Array(u)[18] = ech;
    liste.push({ ...this.lier("produit", [A, B, C, this.reglages(u)]), groupes: [Math.ceil(lignes / 32), Math.ceil(cols / 32), lots * tetes] });
  }

  private op(
    liste: Etape[], nom: NomDeNuanceur, tampons: GPUBuffer[],
    { n = 0, d = 0, a = 0, b = 0, x = 0, y = 0, z = 0 }: { n?: number; d?: number; a?: number; b?: number; x?: number; y?: number; z?: number }, groupes: number,
  ): Envoi {
    const u = new ArrayBuffer(32);
    new Uint32Array(u).set([n, d, a, b]);
    new Float32Array(u).set([x, y, z], 4);
    const reglages = this.reglages(u);
    const e: Envoi = { ...this.lier(nom, [...tampons, reglages]), groupes: [Math.min(groupes, GROUPES_EN_LARGEUR), Math.ceil(groupes / GROUPES_EN_LARGEUR), 1], reglages };
    liste.push(e);
    return e;
  }

  private poidsNomme(nom: string): PoidsSurCarte { return this.poids.find((p) => p.nom === nom)!; }

  /** Un bloc du nom donné : ses poids, et ses tampons. */
  private bloc(prefixe: string, i: number): Bloc {
    const { places: N, rangee: T, lot: B, forme: { largeur: d, tetes: h } } = this, t = (n: number) => this.tampon(n);
    const poids = Object.fromEntries(POIDS_D_UN_BLOC.map((nom) => [nom, this.poidsNomme(`${prefixe}${nom}.${i}`)])) as Pick<Bloc, (typeof POIDS_D_UN_BLOC)[number]>;
    return { ...poids, n1: t(N * d), Q: t(N * d), K: t(N * d), W: t(N * d), A: t(B * h * T * T), C: t(N * d), xm: t(N * d), n2: t(N * d), H: t(N * 4 * d) };
  }

  /** Les mesures communes des attentions : comment une tête se range dans une ligne, et dans la table d'attention. */
  private get rangement() {
    const { rangee: T, lot: B, forme: { largeur: d, tetes: h } } = this, dh = d / h;
    return { dh, parTete: { lots: B, tetes: h }, pasT: [T * d, dh] as Pas2, pasA: [h * T * T, T * T] as Pas2, r: 1 / Math.sqrt(dh) };
  }

  /** L'aller d'un bloc : l'attention, puis l'étage dense, chacun ajouté à ce qui passe. */
  private aller(l: Etape[], b: Bloc, x: GPUBuffer, sortie: GPUBuffer, tmp: GPUBuffer): void {
    const { places: N, rangee: T, lot: B, forme: { largeur: d, tetes: h } } = this, { dh, parTete, pasT, pasA, r } = this.rangement;
    this.op(l, "norme", [x, b.gainA.p, b.n1], { n: N, d }, cases(N));
    for (const [w, s] of [[b.question, b.Q], [b.cle, b.K], [b.valeur, b.W]] as const) this.produit(l, b.n1, w.p, s, [N, d, d], [d, 1], [d, 1], [d, 1]);
    this.produit(l, b.Q, b.K, b.A, [T, T, dh], [d, 1], [1, d], [T, 1], { ...parTete, a: pasT, b: pasT, c: pasA, ech: r });
    this.op(l, "douceur", [b.A], { n: B * h * T, d: T }, B * h * T);
    this.produit(l, b.A, b.W, b.C, [T, dh, T], [T, 1], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT });
    this.produit(l, b.C, b.rendu.p, tmp, [N, d, d], [d, 1], [d, 1], [d, 1]);
    this.op(l, "ajouter", [x, tmp, b.xm], { n: N * d }, cases(N * d));
    this.op(l, "norme", [b.xm, b.gainB.p, b.n2], { n: N, d }, cases(N));
    this.produit(l, b.n2, b.monte.p, b.H, [N, 4 * d, d], [d, 1], [4 * d, 1], [4 * d, 1]);
    this.op(l, "redresser", [b.H], { n: N * 4 * d }, cases(N * 4 * d));
    this.produit(l, b.H, b.descend.p, tmp, [N, d, 4 * d], [4 * d, 1], [d, 1], [d, 1]);
    this.op(l, "ajouter", [b.xm, tmp, sortie], { n: N * d }, cases(N * d));
  }

  /** Le retour d'un bloc : `dx` entre avec le gradient de sa sortie, et sort avec celui de son entrée. */
  private retour(l: Etape[], b: Bloc, x: GPUBuffer, dx: GPUBuffer, { dn, dH, dC, dV, dQ, dK, dS }: Travail): void {
    const { places: N, rangee: T, lot: B, forme: { largeur: d, tetes: h } } = this, { dh, parTete, pasT, pasA, r } = this.rangement;
    this.produit(l, b.H, dx, b.descend.g, [4 * d, d, N], [1, 4 * d], [d, 1], [d, 1]);
    this.produit(l, dx, b.descend.p, dH, [N, 4 * d, d], [d, 1], [1, d], [4 * d, 1]);
    this.op(l, "redresserArriere", [b.H, dH], { n: N * 4 * d }, cases(N * 4 * d));
    this.produit(l, b.n2, dH, b.monte.g, [d, 4 * d, N], [1, d], [4 * d, 1], [4 * d, 1]);
    this.produit(l, dH, b.monte.p, dn, [N, d, 4 * d], [4 * d, 1], [1, 4 * d], [d, 1]);
    this.op(l, "gainArriere", [b.n2, b.gainB.p, dn, b.gainB.g], { n: N, d }, cases(d));
    this.op(l, "normeArriere", [b.xm, b.gainB.p, dn, dx], { n: N, d }, cases(N));
    this.produit(l, b.C, dx, b.rendu.g, [d, d, N], [1, d], [d, 1], [d, 1]);
    this.produit(l, dx, b.rendu.p, dC, [N, d, d], [d, 1], [1, d], [d, 1]);
    this.produit(l, b.A, dC, dV, [T, dh, T], [1, T], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT });
    this.produit(l, dC, b.W, dS, [T, T, dh], [d, 1], [1, d], [T, 1], { ...parTete, a: pasT, b: pasT, c: pasA });
    this.op(l, "douceurArriere", [b.A, dS], { n: B * h * T, d: T }, B * h * T);
    this.produit(l, dS, b.K, dQ, [T, dh, T], [T, 1], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT, ech: r });
    this.produit(l, dS, b.Q, dK, [T, dh, T], [1, T], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT, ech: r });
    ([[b.question, dQ], [b.cle, dK], [b.valeur, dV]] as const).forEach(([w, g], j) => {
      this.produit(l, b.n1, g, w.g, [d, d, N], [1, d], [d, 1], [d, 1]);
      this.produit(l, g, w.p, dn, [N, d, d], [d, 1], [1, d], [d, 1], { cumul: j ? 1 : 0 });
    });
    this.op(l, "gainArriere", [b.n1, b.gainA.p, dn, b.gainA.g], { n: N, d }, cases(d));
    this.op(l, "normeArriere", [x, b.gainA.p, dn, dx], { n: N, d }, cases(N));
  }

  /** Une suite de blocs, de l'entrée donnée à la sortie, et son retour. */
  private suite(prefixe: string, n: number, entree: GPUBuffer, tmp: GPUBuffer): { blocs: Bloc[]; xs: GPUBuffer[]; aller: (l: Etape[]) => void; retour: (l: Etape[], dx: GPUBuffer, w: Travail) => void } {
    const blocs = Array.from({ length: n }, (_, i) => this.bloc(prefixe, i)), xs = [entree, ...blocs.map(() => this.tampon(this.places * this.forme.largeur))];
    return {
      blocs, xs,
      aller: (l) => blocs.forEach((b, i) => this.aller(l, b, xs[i], xs[i + 1], tmp)),
      retour: (l, dx, w) => { for (let i = n - 1; i >= 0; i--) this.retour(l, blocs[i], xs[i], dx, w); },
    };
  }

  /** Écrit une fois la liste des envois : l'aller, le retour, puis la mise à jour des poids. */
  private enchainer(): void {
    const { places: N, rangee: T, lot: B, mots: V, forme: { largeur: d, tetes: h, couches } } = this;
    const t = (n: number) => this.tampon(n), q = (nom: string) => this.poidsNomme(nom), av = this.avant, ar = this.arriere;
    const table = q("table"), placesP = q("places"), gf = q("gainFinal");
    this.jetons = t(N); this.cibles = t(N); this.pertes = t(this.nombreDePertes);
    const jeu = this.forme.jeu ? { lu: q("jeuLu"), rendu: q("jeuRendu"), lus: (this.lus = t(2 * N)), jeux: (this.jeux = t(2 * N)), sortie: t(N * SORTIES_DU_JEU) } : null, J = SORTIES_DU_JEU;
    const logits = t(N * V), z = t(N * d), tmp = t(N * d), entree = t(N * d), dx = t(N * d);
    const travail: Travail = { dn: t(N * d), dH: t(N * 4 * d), dC: t(N * d), dV: t(N * d), dQ: t(N * d), dK: t(N * d), dS: t(B * h * T * T) }, { dn } = travail;
    const corps = this.suite("", couches, entree, tmp);

    const idee = this.forme.idee ? this.lireLIdee(this.forme.idee, tmp) : null, etat = idee ? t(N * d) : z;
    for (const x of idee ? [entree, idee.plongee] : [entree]) this.op(av, "plonger", [this.jetons, table.p, placesP.p, x], { n: N * d, d, a: T }, cases(N * d));
    if (jeu) this.produit(av, jeu.lus, jeu.lu.p, entree, [N, d, 2], [2, 1], [d, 1], [d, 1], { cumul: 1 });
    corps.aller(av);
    this.op(av, "norme", [corps.xs[couches], gf.p, etat], { n: N, d }, cases(N));
    idee?.pencher(av, etat, z);
    this.produit(av, z, table.p, logits, [N, V, d], [d, 1], [1, d], [V, 1]);
    if (jeu) this.produit(av, z, jeu.rendu.p, jeu.sortie, [N, J, d], [d, 1], [J, 1], [J, 1]);

    this.perte = this.op(ar, "croisee", [logits, this.cibles, this.pertes], { n: N, d: V, x: 1 / N }, cases(N));
    this.produit(ar, logits, z, table.g, [V, d, N], [1, V], [d, 1], [d, 1]);
    this.produit(ar, logits, table.p, dn, [N, d, V], [V, 1], [d, 1], [d, 1]);
    if (jeu) {
      this.perteDuJeu = this.op(ar, "loiNormale", [jeu.sortie, jeu.jeux, this.pertes], { n: N, x: 1 / N, y: PLANCHERS[0], z: PLANCHERS[1] }, cases(N));
      this.produit(ar, z, jeu.sortie, jeu.rendu.g, [d, J, N], [1, d], [J, 1], [J, 1]);
      this.produit(ar, jeu.sortie, jeu.rendu.p, dn, [N, d, J], [J, 1], [1, J], [d, 1], { cumul: 1 });
    }
    idee?.recevoir(ar, dn);
    this.op(ar, "gainArriere", [etat, gf.p, dn, gf.g], { n: N, d }, cases(d));
    ar.push({ efface: dx });
    this.op(ar, "normeArriere", [corps.xs[couches], gf.p, dn, dx], { n: N, d }, cases(N));
    corps.retour(ar, dx, travail);
    if (jeu) this.produit(ar, jeu.lus, dx, jeu.lu.g, [2, d, N], [1, 2], [d, 1], [d, 1]);
    const dPlongee = idee?.retour(ar, dx, travail) ?? dx;
    this.op(ar, "tableArriere", [this.jetons, dPlongee, table.g], { n: N, d, a: V }, cases(V * d));
    this.op(ar, "placeArriere", [dPlongee, placesP.g], { n: N, d, a: T, b: B }, cases(T * d));
    for (const p of this.poids) p.maj = this.op(this.majs, "adam", [p.p, p.g, p.m, p.v], { n: p.nombre }, cases(p.nombre));
  }

  /**
   * Le petit réseau qui résume un extrait en une idée, et en penche les choix du modèle : voir `idee.ts`.
   *
   * Il lit les mêmes signes que le corps, une fois plongés, et fait la moyenne de ce qu'il en tire sur les notes.
   */
  private lireLIdee(K: number, tmp: GPUBuffer) {
    const { places: N, rangee: T, lot: B, mots: V, forme: { largeur: d } } = this, t = (n: number) => this.tampon(n), du = t(B * d);
    const plongee = t(N * d), lecture = this.suite(DE_LECTURE, COUCHES_DE_LECTURE, plongee, tmp), sortie = lecture.xs[COUCHES_DE_LECTURE];
    const gain = this.poidsNomme("gainIdee"), lue = this.poidsNomme("ideeLue"), echelle = this.poidsNomme("ideeEchelle"), attendue = this.poidsNomme("ideeAttendue"), rendue = this.poidsNomme("ideeRendue");
    const zl = t(N * d), resume = t(B * d), lues = t(B * K), z = t(B * K), u = t(B * d), hasard = t(B * K), masque = t(N), moyenne = t(N), pleines = t(B), dits = t(B * V), releves = t(B * V), racine = t(K * K);
    const parExtrait = { lots: B, a: [T, 0] as Pas2 }, lignes = [T * d, 0] as Pas2, une = [d, 0] as Pas2;
    return {
      plongee,
      /** Lit l'idée de chaque extrait, puis l'ajoute à ce que le modèle retient à chaque place des notes. */
      pencher: (l: Etape[], etat: GPUBuffer, penche: GPUBuffer) => {
        lecture.aller(l);
        this.op(l, "norme", [sortie, gain.p, zl], { n: N, d }, cases(N));
        this.produit(l, moyenne, zl, resume, [1, d, T], [T, 1], [d, 1], [d, 1], { ...parExtrait, b: lignes, c: une });
        this.produit(l, resume, lue.p, lues, [B, K, d], [d, 1], [K, 1], [K, 1]);
        // CE QUE LA FICHE FAISAIT ATTENDRE EN EST RETRANCHÉ, puis se corrige de ce qui reste : l'idée ne redit pas la demande.
        this.produit(l, dits, attendue.p, lues, [B, K, V], [V, 1], [K, 1], [K, 1], { ech: -1, cumul: 1 });
        this.produit(l, releves, lues, attendue.p, [V, K, B], [1, V], [K, 1], [K, 1], { cumul: 1 });
        const tirer = this.op(l, "tirerIdee", [lues, pleines, hasard, z, echelle.p, racine], { d: K, a: B }, 1);
        this.idee = { hasard, masque, moyenne, pleines, dits, releves, tirer };
        this.produit(l, z, rendue.p, u, [B, d, K], [K, 1], [d, 1], [d, 1]);
        this.produit(l, masque, u, tmp, [T, d, 1], [1, 1], [d, 1], [d, 1], { ...parExtrait, b: une, c: lignes });
        this.op(l, "ajouter", [etat, tmp, penche], { n: N * d }, cases(N * d));
      },
      /** Ce que les choix demandent à l'idée, à toutes les places de ses notes. */
      recevoir: (l: Etape[], dn: GPUBuffer) => this.produit(l, masque, dn, du, [1, d, T], [T, 1], [d, 1], [d, 1], { ...parExtrait, b: lignes, c: une }),
      /** Rend le gradient des signes plongés : ce que le corps en demande, plus ce qu'en demande la lecture. */
      retour: (l: Etape[], dx: GPUBuffer, w: Travail) => {
        const dz = t(B * K), dLues = t(B * K), dResume = t(B * d), dLu = t(N * d), somme = t(N * d);
        this.produit(l, z, du, rendue.g, [K, d, B], [1, K], [d, 1], [d, 1]);
        this.produit(l, du, rendue.p, dz, [B, K, d], [d, 1], [1, d], [K, 1]);
        this.op(l, "ideeArriere", [racine, pleines, dz, dLues], { d: K, a: B }, cases(B));
        this.produit(l, resume, dLues, lue.g, [d, K, B], [1, d], [K, 1], [K, 1]);
        this.produit(l, dLues, lue.p, dResume, [B, d, K], [K, 1], [1, K], [d, 1]);
        this.produit(l, moyenne, dResume, w.dn, [T, d, 1], [1, 1], [d, 1], [d, 1], { ...parExtrait, b: une, c: lignes });
        this.op(l, "gainArriere", [zl, gain.p, w.dn, gain.g], { n: N, d }, cases(d));
        l.push({ efface: dLu });
        this.op(l, "normeArriere", [sortie, gain.p, w.dn, dLu], { n: N, d }, cases(N));
        lecture.retour(l, dLu, w);
        this.op(l, "ajouter", [dx, dLu, somme], { n: N * d }, cases(N * d));
        return somme;
      },
    };
  }

  private jouer(enc: GPUCommandEncoder, liste: readonly Etape[]): void {
    let passe: GPUComputePassEncoder | null = null, courant: GPUComputePipeline | null = null;
    for (const e of liste) {
      if ("efface" in e) { passe?.end(); passe = null; courant = null; enc.clearBuffer(e.efface); continue; }
      passe ??= enc.beginComputePass();
      if (e.tuyau !== courant) { passe.setPipeline(e.tuyau); courant = e.tuyau; }
      passe.setBindGroup(0, e.liaisons);
      passe.dispatchWorkgroups(...e.groupes);
    }
    passe?.end();
  }

  /** `part` est ce que ce lot met de lui dans l'échelle de l'idée ; il corrige aussi ce que la fiche fait attendre. */
  private charger(lot: Lot, part = 0): void {
    const { jetons, cibles, jeux } = lot;
    this.dev.queue.writeBuffer(this.jetons, 0, jetons as Uint32Array<ArrayBuffer>);
    this.dev.queue.writeBuffer(this.cibles, 0, cibles as Uint32Array<ArrayBuffer>);
    this.utiles = 0;
    for (const c of cibles) if (c !== MUETTE) this.utiles++;
    const parSigne = new Float32Array([1 / Math.max(1, this.utiles)]);
    this.dev.queue.writeBuffer(this.perte.reglages!, 16, parSigne);
    if (this.idee && this.forme.idee) {
      const places = { ...placesDesNotes(lot, this.rangee), hasard: tirerDesIdees(this.lot * this.forme.idee, lot.graine) };
      this.extraits = Math.max(1, places.pleines.reduce((s, x) => s + x, 0));
      const dits = signesDits(jetons, this.rangee, this.mots), releves = part ? dits.map((x) => x / this.extraits) : new Float32Array(dits.length);
      for (const [nom, x] of Object.entries({ ...places, dits, releves })) this.dev.queue.writeBuffer(this.idee[nom as keyof typeof places], 0, x as Float32Array<ArrayBuffer>);
      this.echanger(0);
      this.dev.queue.writeBuffer(this.idee.tirer.reglages!, 16, new Float32Array([part]));
    }
    if (!this.jeux || !this.lus || !jeux) return;
    // CE QUI A ÉTÉ JOUÉ SE LIT UNE PLACE PLUS LOIN, dans le même extrait : le jeu d'une note connaît celui d'avant.
    const lus = new Float32Array(jeux.length);
    this.notes = 0;
    for (let i = 0; i < jeux.length; i += 2) {
      if (jeux[i] === SANS_JEU) continue;
      this.notes++;
      if ((i / 2 + 1) % this.rangee) { lus[i + 2] = jeux[i]; lus[i + 3] = jeux[i + 1]; }
    }
    this.dev.queue.writeBuffer(this.jeux, 0, jeux as Float32Array<ArrayBuffer>);
    this.dev.queue.writeBuffer(this.lus, 0, lus);
    this.dev.queue.writeBuffer(this.perteDuJeu!.reglages!, 16, parSigne.map((x) => POIDS_DU_JEU * x));
  }

  /** Donne à chaque extrait du lot l'idée de celui qui vient `rang` rangées plus loin : à zéro, la sienne. */
  private echanger(rang: number): void { this.dev.queue.writeBuffer(this.idee!.tirer.reglages!, 12, new Uint32Array([rang])); }

  private async lire(source: GPUBuffer, n: number): Promise<Float32Array> {
    const enc = this.dev.createCommandEncoder();
    enc.copyBufferToBuffer(source, 0, this.lecture, 0, n * 4);
    this.dev.queue.submit([enc.finish()]);
    return this.rendre(n);
  }

  private async rendre(n: number): Promise<Float32Array> {
    await Promise.race([this.lecture.mapAsync(LECTURE, 0, n * 4), this.perdue]);
    const r = new Float32Array(this.lecture.getMappedRange(0, n * 4).slice(0));
    this.lecture.unmap();
    return r;
  }

  /** La perte moyenne du dernier lot envoyé, une place valant une place quel que soit son poids. */
  private async lirePerte(): Promise<Mesure> {
    const l = await this.lire(this.pertes, this.nombreDePertes);
    let signes = 0, force = 0, retard = 0;
    for (let i = 0; i < this.places; i++) signes += l[i];
    if (this.forme.jeu) for (let i = this.places; i < l.length; i += 2) { force += l[i]; retard += l[i + 1]; }
    const notes = Math.max(1, this.notes);
    return {
      perte: (signes + force + retard + (this.forme.idee ? this.extraits * this.forme.idee * PRIX_D_UN_NOMBRE : 0)) / Math.max(1, this.utiles),
      ...(this.forme.jeu ? { jeu: [force / notes, retard / notes] } : {}),
    };
  }

  async evaluer(lot: Lot): Promise<Mesure> {
    this.charger(lot);
    const m = await this.mesurer();
    if (!this.idee) return m;
    // CE QUE L'IDÉE APPREND se mesure en la retirant : la surprise de plus, quand chaque extrait reçoit celle d'un autre.
    this.echanger(1);
    return { ...m, idee: ((await this.mesurer()).perte - m.perte) * Math.max(1, this.utiles) / this.extraits };
  }

  private async mesurer(): Promise<Mesure> {
    const enc = this.dev.createCommandEncoder();
    this.jouer(enc, [...this.avant, this.perte, ...(this.perteDuJeu ? [this.perteDuJeu] : [])]);
    this.dev.queue.submit([enc.finish()]);
    return this.lirePerte();
  }

  apprendre(lot: Lot, taux: number, decroissance: number): void {
    this.charger(lot, Math.max(PART_D_UN_LOT, 1 / (this.pas + 1)));
    this.pas++;
    for (const p of this.poids) {
      this.dev.queue.writeBuffer(p.maj!.reglages!, 16, new Float32Array([taux, 1 - 0.9 ** this.pas, 1 - 0.95 ** this.pas, p.decroit ? decroissance : 0]));
    }
    this.envoyer(true);
  }

  /** Les gradients d'un lot sans rien changer au modèle, dans l'ordre des poids : pour les prouver. */
  async gradients(lot: Lot): Promise<Float32Array> {
    this.charger(lot);
    this.envoyer(false);
    return this.rassembler("g");
  }

  private envoyer(mettreAJour: boolean): void {
    const enc = this.dev.createCommandEncoder();
    this.jouer(enc, [...this.avant, ...this.arriere, ...(mettreAJour ? this.majs : [])]);
    this.dev.queue.submit([enc.finish()]);
  }

  /** Attend que la carte ait fini ce qu'elle a reçu : sans cela les envois s'empilent sans borne. */
  async souffler(): Promise<void> {
    await Promise.race([this.dev.queue.onSubmittedWorkDone(), this.perdue]);
  }

  private async rassembler(quoi: "p" | "g" | "m" | "v"): Promise<Float32Array> {
    const enc = this.dev.createCommandEncoder();
    let o = 0;
    for (const p of this.poids) { enc.copyBufferToBuffer(p[quoi], 0, this.lecture, o * 4, p.nombre * 4); o += p.nombre; }
    this.dev.queue.submit([enc.finish()]);
    return this.rendre(nombreDePoids(this.forme, this.mots));
  }

  lirePoids(): Promise<Float32Array> { return this.rassembler("p"); }

  async lireReprise(): Promise<ReprisePoids> {
    return { pas: this.pas, m: await this.rassembler("m"), v: await this.rassembler("v") };
  }

  fermer(): void { this.dev.destroy(); }
}

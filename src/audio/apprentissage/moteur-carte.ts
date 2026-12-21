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

import { nombreDePoids, poidsDuModele, type FormeModele } from "./configuration";
import { GROUPES_EN_LARGEUR, NUANCEURS, PRODUIT, type NomDeNuanceur } from "./nuanceurs";
import type { Mesure, MoteurApprenant, ReprisePoids } from "./boucle";
import { PLANCHERS, POIDS_DU_JEU, SANS_JEU, SORTIES_DU_JEU } from "./jeu";
import { MUETTE, type Lot } from "./suites";

/** Les drapeaux de WebGPU, aux valeurs de sa norme : TypeScript en porte les types, non les constantes. */
const USAGE = { MAP_READ: 0x1, COPY_SRC: 0x4, COPY_DST: 0x8, UNIFORM: 0x40, STORAGE: 0x80 } as const, LECTURE = 0x1;

interface Envoi { tuyau: GPUComputePipeline; liaisons: GPUBindGroup; groupes: [number, number, number]; reglages?: GPUBuffer }
interface PoidsSurCarte { nom: string; nombre: number; decroit: boolean; p: GPUBuffer; g: GPUBuffer; m: GPUBuffer; v: GPUBuffer; maj?: Envoi }
type Pas2 = readonly [number, number];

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
  private readonly avant: Envoi[] = [];
  private readonly arriere: Envoi[] = [];
  private readonly majs: Envoi[] = [];
  /** Le rang, dans la passe arrière, où le gradient qui descend est remis à zéro. */
  private efface = 0;
  private perte!: Envoi;
  private perteDuJeu?: Envoi;
  private pas = 0;
  private utiles = 1;
  private notes = 1;
  private jetons!: GPUBuffer; private cibles!: GPUBuffer; private pertes!: GPUBuffer; private dx!: GPUBuffer;
  private lecture!: GPUBuffer;
  /** Le jeu à rendre, au rang du signe qui finit la note, et le jeu lu, une place plus loin. */
  private jeux?: GPUBuffer; private lus?: GPUBuffer;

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

  /** Une perte par signe, puis, pour un transformeur probabiliste, deux par place : la force et le retard. */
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
    liste: Envoi[], A: GPUBuffer, B: GPUBuffer, C: GPUBuffer,
    [lignes, cols, dedans]: readonly [number, number, number], [ai, ak]: Pas2, [bk, bj]: Pas2, [ci, cj]: Pas2,
    { lots = 1, tetes = 1, a = [0, 0] as Pas2, b = [0, 0] as Pas2, c = [0, 0] as Pas2, ech = 1, cumul = 0 } = {},
  ): void {
    const u = new ArrayBuffer(80);
    new Uint32Array(u).set([lignes, cols, dedans, lots, ai, ak, a[0], a[1], bk, bj, b[0], b[1], ci, cj, c[0], c[1], tetes, cumul]);
    new Float32Array(u)[18] = ech;
    liste.push({ ...this.lier("produit", [A, B, C, this.reglages(u)]), groupes: [Math.ceil(lignes / 32), Math.ceil(cols / 32), lots * tetes] });
  }

  private op(
    liste: Envoi[], nom: NomDeNuanceur, tampons: GPUBuffer[],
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

  /** Écrit une fois la liste des envois : l'aller, le retour, puis la mise à jour des poids. */
  private enchainer(): void {
    const { places: N, rangee: T, lot: B, mots: V, forme: { largeur: d, tetes: h, couches } } = this;
    const dh = d / h, t = (n: number) => this.tampon(n), cases = (n: number) => Math.ceil(n / 64);
    const q = (nom: string) => this.poids.find((p) => p.nom === nom)!;
    const av = this.avant, ar = this.arriere;
    const parTete = { lots: B, tetes: h }, pasT: Pas2 = [T * d, dh], pasA: Pas2 = [h * T * T, T * T], r = 1 / Math.sqrt(dh);
    const table = q("table"), placesP = q("places"), gf = q("gainFinal");
    this.jetons = t(N); this.cibles = t(N); this.pertes = t(this.nombreDePertes);
    const jeu = this.forme.jeu ? { lu: q("jeuLu"), rendu: q("jeuRendu"), lus: (this.lus = t(2 * N)), jeux: (this.jeux = t(2 * N)), sortie: t(N * SORTIES_DU_JEU) } : null, J = SORTIES_DU_JEU;
    const logits = t(N * V), xs = Array.from({ length: couches + 1 }, () => t(N * d)), z = t(N * d), tmp = t(N * d);
    const dx = (this.dx = t(N * d)), dn = t(N * d), dH = t(N * 4 * d), dC = t(N * d), dV = t(N * d), dQ = t(N * d), dK = t(N * d), dS = t(B * h * T * T);
    const blocs = Array.from({ length: couches }, (_, i) => ({
      g1: q(`gainA.${i}`), q: q(`question.${i}`), k: q(`cle.${i}`), v: q(`valeur.${i}`), o: q(`rendu.${i}`),
      g2: q(`gainB.${i}`), a: q(`monte.${i}`), b: q(`descend.${i}`),
      n1: t(N * d), Q: t(N * d), K: t(N * d), W: t(N * d), A: t(B * h * T * T), C: t(N * d), xm: t(N * d), n2: t(N * d), H: t(N * 4 * d),
    }));

    this.op(av, "plonger", [this.jetons, table.p, placesP.p, xs[0]], { n: N * d, d, a: T }, cases(N * d));
    if (jeu) this.produit(av, jeu.lus, jeu.lu.p, xs[0], [N, d, 2], [2, 1], [d, 1], [d, 1], { cumul: 1 });
    blocs.forEach((b, i) => {
      this.op(av, "norme", [xs[i], b.g1.p, b.n1], { n: N, d }, cases(N));
      for (const [w, s] of [[b.q, b.Q], [b.k, b.K], [b.v, b.W]] as const) this.produit(av, b.n1, w.p, s, [N, d, d], [d, 1], [d, 1], [d, 1]);
      this.produit(av, b.Q, b.K, b.A, [T, T, dh], [d, 1], [1, d], [T, 1], { ...parTete, a: pasT, b: pasT, c: pasA, ech: r });
      this.op(av, "douceur", [b.A], { n: B * h * T, d: T }, B * h * T);
      this.produit(av, b.A, b.W, b.C, [T, dh, T], [T, 1], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT });
      this.produit(av, b.C, b.o.p, tmp, [N, d, d], [d, 1], [d, 1], [d, 1]);
      this.op(av, "ajouter", [xs[i], tmp, b.xm], { n: N * d }, cases(N * d));
      this.op(av, "norme", [b.xm, b.g2.p, b.n2], { n: N, d }, cases(N));
      this.produit(av, b.n2, b.a.p, b.H, [N, 4 * d, d], [d, 1], [4 * d, 1], [4 * d, 1]);
      this.op(av, "redresser", [b.H], { n: N * 4 * d }, cases(N * 4 * d));
      this.produit(av, b.H, b.b.p, tmp, [N, d, 4 * d], [4 * d, 1], [d, 1], [d, 1]);
      this.op(av, "ajouter", [b.xm, tmp, xs[i + 1]], { n: N * d }, cases(N * d));
    });
    this.op(av, "norme", [xs[couches], gf.p, z], { n: N, d }, cases(N));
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
    this.op(ar, "gainArriere", [z, gf.p, dn, gf.g], { n: N, d }, cases(d));
    this.efface = ar.length;
    this.op(ar, "normeArriere", [xs[couches], gf.p, dn, dx], { n: N, d }, cases(N));
    for (let i = couches - 1; i >= 0; i--) {
      const b = blocs[i];
      this.produit(ar, b.H, dx, b.b.g, [4 * d, d, N], [1, 4 * d], [d, 1], [d, 1]);
      this.produit(ar, dx, b.b.p, dH, [N, 4 * d, d], [d, 1], [1, d], [4 * d, 1]);
      this.op(ar, "redresserArriere", [b.H, dH], { n: N * 4 * d }, cases(N * 4 * d));
      this.produit(ar, b.n2, dH, b.a.g, [d, 4 * d, N], [1, d], [4 * d, 1], [4 * d, 1]);
      this.produit(ar, dH, b.a.p, dn, [N, d, 4 * d], [4 * d, 1], [1, 4 * d], [d, 1]);
      this.op(ar, "gainArriere", [b.n2, b.g2.p, dn, b.g2.g], { n: N, d }, cases(d));
      this.op(ar, "normeArriere", [b.xm, b.g2.p, dn, dx], { n: N, d }, cases(N));
      this.produit(ar, b.C, dx, b.o.g, [d, d, N], [1, d], [d, 1], [d, 1]);
      this.produit(ar, dx, b.o.p, dC, [N, d, d], [d, 1], [1, d], [d, 1]);
      this.produit(ar, b.A, dC, dV, [T, dh, T], [1, T], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT });
      this.produit(ar, dC, b.W, dS, [T, T, dh], [d, 1], [1, d], [T, 1], { ...parTete, a: pasT, b: pasT, c: pasA });
      this.op(ar, "douceurArriere", [b.A, dS], { n: B * h * T, d: T }, B * h * T);
      this.produit(ar, dS, b.K, dQ, [T, dh, T], [T, 1], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT, ech: r });
      this.produit(ar, dS, b.Q, dK, [T, dh, T], [1, T], [d, 1], [d, 1], { ...parTete, a: pasA, b: pasT, c: pasT, ech: r });
      ([[b.q, dQ], [b.k, dK], [b.v, dV]] as const).forEach(([w, g], j) => {
        this.produit(ar, b.n1, g, w.g, [d, d, N], [1, d], [d, 1], [d, 1]);
        this.produit(ar, g, w.p, dn, [N, d, d], [d, 1], [1, d], [d, 1], { cumul: j ? 1 : 0 });
      });
      this.op(ar, "gainArriere", [b.n1, b.g1.p, dn, b.g1.g], { n: N, d }, cases(d));
      this.op(ar, "normeArriere", [xs[i], b.g1.p, dn, dx], { n: N, d }, cases(N));
    }
    this.op(ar, "tableArriere", [this.jetons, dx, table.g], { n: N, d, a: V }, cases(V * d));
    this.op(ar, "placeArriere", [dx, placesP.g], { n: N, d, a: T, b: B }, cases(T * d));
    if (jeu) this.produit(ar, jeu.lus, dx, jeu.lu.g, [2, d, N], [1, 2], [d, 1], [d, 1]);
    for (const p of this.poids) p.maj = this.op(this.majs, "adam", [p.p, p.g, p.m, p.v], { n: p.nombre }, cases(p.nombre));
  }

  private jouer(enc: GPUCommandEncoder, liste: readonly Envoi[]): void {
    const passe = enc.beginComputePass();
    let courant: GPUComputePipeline | null = null;
    for (const e of liste) {
      if (e.tuyau !== courant) { passe.setPipeline(e.tuyau); courant = e.tuyau; }
      passe.setBindGroup(0, e.liaisons);
      passe.dispatchWorkgroups(...e.groupes);
    }
    passe.end();
  }

  private charger({ jetons, cibles, jeux }: Lot): void {
    this.dev.queue.writeBuffer(this.jetons, 0, jetons as Uint32Array<ArrayBuffer>);
    this.dev.queue.writeBuffer(this.cibles, 0, cibles as Uint32Array<ArrayBuffer>);
    this.utiles = 0;
    for (const c of cibles) if (c !== MUETTE) this.utiles++;
    const parSigne = new Float32Array([1 / Math.max(1, this.utiles)]);
    this.dev.queue.writeBuffer(this.perte.reglages!, 16, parSigne);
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
    return { perte: (signes + force + retard) / Math.max(1, this.utiles), ...(this.forme.jeu ? { jeu: [force / notes, retard / notes] } : {}) };
  }

  async evaluer(lot: Lot): Promise<Mesure> {
    this.charger(lot);
    const enc = this.dev.createCommandEncoder();
    this.jouer(enc, [...this.avant, this.perte, ...(this.perteDuJeu ? [this.perteDuJeu] : [])]);
    this.dev.queue.submit([enc.finish()]);
    return this.lirePerte();
  }

  apprendre(lot: Lot, taux: number, decroissance: number): void {
    this.charger(lot);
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
    this.jouer(enc, [...this.avant, ...this.arriere.slice(0, this.efface)]);
    enc.clearBuffer(this.dx);
    this.jouer(enc, this.arriere.slice(this.efface));
    if (mettreAJour) this.jouer(enc, this.majs);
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

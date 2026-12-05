// audio/text2midi-composition.ts — La boucle de text2midi : tirer jeton après jeton, sous les champs imposés.
//
// LE DÉCODAGE CONTRAINT DU LOT 0, RÈGLE POUR RÈGLE (décision D2 de Fabien du 2026-12-05, « Oui, champs
// imposés »). Le modèle et sa passe ne changent pas : à chaque pas, les jetons qui contrediraient un champ
// reçoivent une probabilité nulle, puis on tire parmi les autres à la température demandée.
//   — instruments : seuls leurs `Program_*`, la batterie (`Program_-1`, `PitchDrum_*`) si elle est permise ;
//   — mesure : seul son `TimeSig_*` ;
//   — tempo : le `Tempo_*` le plus proche est posé au début, puis plus aucun ;
//   — gamme : seuls les `Pitch_*` dont la classe y est ;
//   — polyphonie : au plus tant de notes par attaque, et un instrument ne rejoue pas une hauteur à
//     l'attaque où il l'a déjà jouée.
// Toujours : PAD, BOS et MASK interdits ; dans une mesure, la position avance et reste dans la mesure.
//
// DEUX ÉCARTS À LA RÉFÉRENCE, voulus. Le doublon est refusé aussi à la batterie (`PitchDrum_*`), qui le
// perd au décodage tout autant ; et il ne l'est que si la polyphonie est bornée : « Polyphonie » à 0
// laisse au modèle tout ce qu'il écrit.
//
// CHAQUE RÈGLE A ÉTÉ MESURÉE AU LOT 0, et aucune n'est un ornement. Sans le début imposé, interdire la
// batterie retire au modèle son premier jeton favori et la grammaire se défait ; sans la grammaire du
// temps, les champs imposés font reculer la position ; sans la borne de polyphonie, la masse que le
// modèle donnait aux frappes se reporte sur des centaines de notes empilées sur une seule attaque.
//
// LE DÉBUT SUIT L'ORDRE QUE LE MODÈLE ÉCRIT LUI-MÊME : `Bar`, `TimeSig`, `Position_0`, puis `Tempo` quand
// il est imposé. Une mesure laissée au modèle garde sa place, et le modèle en choisit la valeur ; un tempo
// laissé au modèle n'en a pas, comme dans la référence du lot 0 : il l'écrit où il veut, ou pas du tout.
// La référence imposait 4/4 quand la mesure était libre ; ici, elle l'est pour de bon.

/** Les champs que le nœud impose. Un champ laissé au modèle vaut `null`, ou 0 pour un nombre. */
export interface ChampsText2midi {
  /** Les programmes General MIDI permis, ou `null` pour les laisser au modèle. */
  instruments: readonly number[] | null;
  /** La batterie est-elle permise ? Elle ne fait que l'être : rien ne la force à jouer. */
  batterie: boolean;
  /** « 3/4 », ou `null`. */
  mesure: string | null;
  /** En BPM, ou 0. */
  tempo: number;
  /** Les classes de hauteur permises (0 = do), ou `null`. */
  classes: readonly number[] | null;
  /** Le plus de notes par attaque, ou 0 pour ne pas borner. */
  polyphonie: number;
  /** Le jeton de fin arrête-t-il la génération ? Sinon, il est interdit et la longueur est celle demandée. */
  finPermise: boolean;
}

/** Les positions d'un temps : la plus fine résolution du tokeniseur publié (`beat_res`). */
const POSITIONS_PAR_TEMPS = 12;

const valeur = (nom: string) => nom.slice(nom.indexOf("_") + 1);

/** Le jeton de tempo du vocabulaire le plus proche d'un tempo demandé. */
export function jetonDeTempo(noms: readonly string[], bpm: number): number {
  let meilleur = -1;
  noms.forEach((n, i) => {
    if (n.startsWith("Tempo_") && (meilleur < 0 || Math.abs(Number(valeur(n)) - bpm) < Math.abs(Number(valeur(noms[meilleur])) - bpm))) meilleur = i;
  });
  if (meilleur < 0) throw new Error("Le vocabulaire ne porte aucun jeton de tempo.");
  return meilleur;
}

/**
 * Ce qui est permis à chaque pas, et ce que la suite écrite en a déjà fait.
 *
 * `impose()` dit le jeton qu'un pas n'a pas le choix d'écrire, ce qui épargne au modèle une passe
 * inutile ; `masquer()` met à moins l'infini ce qu'un pas ne peut pas écrire ; `avancer()` lit le jeton
 * retenu.
 */
export class DecodageContraint {
  readonly debut: number;
  readonly fin: number;
  private readonly noms: readonly string[];
  private readonly interdits: Uint8Array;
  /** Le début imposé : à chaque pas, les jetons permis. */
  private readonly prefixe: number[][];
  private readonly positions = new Map<number, number>();
  private readonly programmes: number[] = [];
  private readonly hauteurs = new Map<string, number>();
  private readonly notes: number[] = [];
  private readonly frappes: number[] = [];
  private readonly permis: ReadonlySet<number> | null;
  private pas = 0;
  private positionsParMesure: number;
  private derniere = -1;
  private notesAttaque = 0;
  /** L'instrument courant tel que le décodage le voit : le piano tant qu'aucun `Program_*` n'est écrit. */
  private programme = 0;
  private dernierEstProgramme = false;
  private jouees = new Set<string>();
  fini = false;
  private readonly champs: ChampsText2midi;

  constructor(noms: readonly string[], champs: ChampsText2midi) {
    this.noms = noms;
    this.champs = champs;
    const id = (n: string) => {
      const i = noms.indexOf(n);
      if (i < 0) throw new Error(`Le vocabulaire ne porte pas ${n}.`);
      return i;
    };
    this.debut = id("BOS_None");
    this.fin = id("EOS_None");
    const famille = (f: string) => noms.flatMap((n, i) => (n.startsWith(`${f}_`) ? [i] : []));
    if (champs.mesure && !noms.includes(`TimeSig_${champs.mesure}`)) throw new Error(`Le modèle ne connaît pas la mesure ${champs.mesure}.`);

    this.interdits = new Uint8Array(noms.length);
    const interdire = (i: number) => { this.interdits[i] = 1; };
    ["PAD_None", "BOS_None", "MASK_None"].forEach((n) => interdire(id(n)));
    if (!champs.finPermise) interdire(this.fin);
    const permis = champs.instruments ? new Set(champs.instruments) : null;
    this.permis = permis;
    noms.forEach((n, i) => {
      const v = valeur(n);
      if (n.startsWith("Program_")) {
        const p = Number(v);
        this.programmes.push(i);
        if (p === -1 ? !champs.batterie : permis !== null && !permis.has(p)) interdire(i);
      } else if (n.startsWith("PitchDrum_")) {
        if (!champs.batterie) interdire(i);
        this.hauteurs.set(`-1:${v}`, i);
        this.frappes.push(i);
      } else if (n.startsWith("Pitch_")) {
        if (champs.classes && !champs.classes.includes(Number(v) % 12)) interdire(i);
        this.hauteurs.set(`p:${v}`, i);
        this.notes.push(i);
      } else if (n.startsWith("TimeSig_")) {
        if (champs.mesure && v !== champs.mesure) interdire(i);
      } else if (n.startsWith("Tempo_")) {
        // LE TEMPO IMPOSÉ EST POSÉ PAR LE DÉBUT, et tout jeton de tempo est ensuite interdit, le même
        // aussi : sans cela, le modèle le répète sur des positions vides.
        if (champs.tempo > 0) interdire(i);
      } else if (n.startsWith("Position_")) {
        this.positions.set(i, Number(v));
      }
    });

    this.positionsParMesure = DecodageContraint.positionsDe(champs.mesure ?? "4/4");
    const libres = (ids: number[]) => ids.filter((i) => !this.interdits[i]);
    this.prefixe = [
      [id("Bar_None")],
      champs.mesure ? [id(`TimeSig_${champs.mesure}`)] : libres(famille("TimeSig")),
      [id("Position_0")],
      ...(champs.tempo > 0 ? [[jetonDeTempo(noms, champs.tempo)]] : []),
    ];
  }

  /** Les positions d'une mesure, à douze par temps : 48 en 4/4, 36 en 3/4, 72 en 6/8. */
  static positionsDe(mesure: string): number {
    return Number(mesure.split("/")[0]) * POSITIONS_PAR_TEMPS;
  }

  /** Le jeton que ce pas doit écrire, s'il n'en a qu'un de permis. */
  impose(): number | null {
    const p = this.prefixe[this.pas];
    return p && p.length === 1 ? p[0] : null;
  }

  /** Met à moins l'infini, dans `logits`, tout ce que ce pas ne peut pas écrire. */
  masquer(logits: Float32Array): void {
    const p = this.prefixe[this.pas];
    if (p) {
      const permis = new Set(p);
      for (let i = 0; i < logits.length; i++) if (!permis.has(i)) logits[i] = -Infinity;
      return;
    }
    for (let i = 0; i < logits.length; i++) if (this.interdits[i]) logits[i] = -Infinity;
    // DANS UNE MESURE, LA POSITION AVANCE ET Y RESTE.
    for (const [i, pos] of this.positions) if (pos >= this.positionsParMesure || pos <= this.derniere) logits[i] = -Infinity;
    if (this.champs.polyphonie > 0 && this.notesAttaque >= this.champs.polyphonie) {
      for (const i of this.programmes) logits[i] = -Infinity;
    }
    // UNE HAUTEUR VA À L'INSTRUMENT COURANT, celui que le décodage lui donnera, et non à sa famille de
    // jeton. Une frappe écrite sous un instrument mélodique y devient une note, que la gamme n'a pas
    // filtrée ; une hauteur écrite avant tout instrument va au piano, que les instruments imposés ont pu
    // écarter. Le modèle n'écrit ni l'une ni l'autre de lui-même, mais un champ qui lui retire son
    // premier choix peut l'y pousser. La référence du lot 0 laissait passer les deux.
    if (this.programme !== -1) {
      for (const i of this.frappes) logits[i] = -Infinity;
      if (this.permis && !this.permis.has(this.programme)) for (const i of this.notes) logits[i] = -Infinity;
    }
    // UN INSTRUMENT NE REJOUE PAS UNE HAUTEUR À L'ATTAQUE OÙ IL L'A JOUÉE : le décodage fond les deux
    // notes en une, et ces jetons seraient perdus pour la polyphonie.
    if (this.champs.polyphonie > 0 && this.dernierEstProgramme) {
      const famille = this.programme === -1 ? "-1" : "p";
      for (const cle of this.jouees) {
        const [p, h] = cle.split(":");
        if (Number(p) !== this.programme) continue;
        const i = this.hauteurs.get(`${famille}:${h}`);
        if (i !== undefined) logits[i] = -Infinity;
      }
    }
  }

  /** Lit le jeton retenu à ce pas. */
  avancer(jeton: number): void {
    const nom = this.noms[jeton] ?? "";
    this.pas++;
    this.dernierEstProgramme = false;
    if (nom === "Bar_None") {
      this.derniere = -1;
      this.notesAttaque = 0;
      this.jouees.clear();
    } else if (nom.startsWith("Position_")) {
      this.derniere = Number(valeur(nom));
      this.notesAttaque = 0;
      this.jouees.clear();
    } else if (nom.startsWith("Program_")) {
      this.programme = Number(valeur(nom));
      this.notesAttaque++;
      this.dernierEstProgramme = true;
    } else if (nom.startsWith("Pitch_") || nom.startsWith("PitchDrum_")) {
      this.jouees.add(`${this.programme}:${valeur(nom)}`);
    } else if (nom.startsWith("TimeSig_")) {
      this.positionsParMesure = DecodageContraint.positionsDe(valeur(nom));
    } else if (jeton === this.fin) {
      this.fini = true;
    }
  }
}

/**
 * Un jeton tiré de `logits` à la température donnée, `u` uniforme dans [0, 1).
 *
 * LES LOGITS MASQUÉS NE PÈSENT RIEN. Le calcul part du plus grand des permis, ce qui garde les
 * exponentielles finies à toute température.
 */
export function tirer(logits: Float32Array, temperature: number, u: number): number {
  let max = -Infinity;
  for (const l of logits) if (l > max) max = l;
  if (max === -Infinity) throw new Error("Aucun jeton n'est permis à ce pas.");
  const poids = new Float64Array(logits.length);
  let somme = 0;
  for (let i = 0; i < logits.length; i++) {
    poids[i] = logits[i] === -Infinity ? 0 : Math.exp((logits[i] - max) / temperature);
    somme += poids[i];
  }
  let cible = u * somme;
  let dernier = -1;
  for (let i = 0; i < poids.length; i++) {
    if (!poids[i]) continue;
    dernier = i;
    cible -= poids[i];
    if (cible < 0) return i;
  }
  return dernier;
}

export interface OptionsComposition {
  /** Les logits du dernier pas, pour la suite donnée (BOS en tête). */
  pas: (jetons: readonly number[]) => Promise<Float32Array>;
  contraintes: DecodageContraint;
  /** Le nombre de jetons à écrire, début imposé compris. */
  longueur: number;
  temperature: number;
  aleatoire: () => number;
  /** Rappelé après chaque jeton, avec le nombre de jetons écrits. */
  surJeton?: (ecrits: number) => void;
  /** Lève pour arrêter : rappelé avant chaque passe du modèle. */
  verifierArret?: () => void;
  /** Retouche les logits du modèle avant les contraintes, la suite écrite en main : un style appris. */
  orienter?: (logits: Float32Array, jetons: readonly number[]) => void;
}

/** Les jetons écrits, sans BOS, jusqu'à la longueur demandée ou au jeton de fin. */
export async function composerJetons(o: OptionsComposition): Promise<number[]> {
  const jetons = [o.contraintes.debut];
  while (jetons.length - 1 < o.longueur && !o.contraintes.fini) {
    let jeton = o.contraintes.impose();
    if (jeton === null) {
      o.verifierArret?.();
      const logits = Float32Array.from(await o.pas(jetons));
      o.orienter?.(logits, jetons);
      o.contraintes.masquer(logits);
      jeton = tirer(logits, o.temperature, o.aleatoire());
    }
    jetons.push(jeton);
    o.contraintes.avancer(jeton);
    o.surJeton?.(jetons.length - 1);
  }
  return jetons.slice(1);
}

// audio/sf2-ecriture.ts — Écrire un fichier SoundFont 2.
//
// L'ÉCRIVAIN ÉTAIT RÉSERVÉ AUX TESTS, dans `sf2-essai.ts`, et il en sort le 2026-11-29 pour que les
// sons d'Attic entrent dans un SoundFont : `sf2-presets.ts` y écrit des presets faits de banques du
// sampler, le point d'écoute MIDI les relit par `analyserSF2`, et l'export les pose sur le disque.
// Les trois voient donc les mêmes octets. `sf2-essai.ts` garde ses noms pour les tests.
//
// CE QUI A CHANGÉ EN SORTANT DES TESTS, et pourquoi chacun.
//
//  1. UN SEUL TAMPON TYPÉ, et non plus un tableau de nombres poussés un à un puis recopiés à chaque
//     chunk. Un son de dix secondes en stéréo fait près de deux millions d'octets.
//  2. LA LISTE `INFO`, que la norme SoundFont 2.01 déclare obligatoire et que l'écrivain d'essai
//     n'écrivait pas : `ifil` (la version, 2.01, ou 2.04 en vingt-quatre bits), `isng` (le moteur
//     visé, « EMU8000 »), `INAM` (le nom de la banque), et `ISFT`, l'outil qui l'a écrite. FluidR3
//     porte les quatre, et cinq autres.
//  3. LES PAIRES STÉRÉO : un échantillon porte son type (1 mono, 2 droite, 4 gauche) et le rang de
//     celui qui lui est lié, `wSampleLink`. L'écrivain d'essai écrivait tout en mono, sans lien.
//  4. LA CORRECTION DE HAUTEUR de l'échantillon, en cents, `chPitchCorrection`.
//
// LES VINGT-QUATRE BITS, décision de Fabien du 2026-12-07 : un échantillon qui porte ses huit bits bas
// (`bas`) les fait écrire dans un chunk `sm24`, juste après `smpl`, et la version passe à 2.04. C'est
// la règle que FluidSynth 2.6.3 suit, mesurée sur sept fichiers (`sm24Entendu`, dans `soundfont.ts`) :
// sous 2.01, ou à une autre taille qu'un octet par point arrondi au pair, le chunk est ignoré. Un
// lecteur qui ne le lit pas joue les seize bits hauts de `smpl` : le son entier, chaque point
// tronqué vers le bas au pas de seize bits plutôt qu'arrondi au plus proche.
//
// CE QU'IL ÉCRIT : RIFF `sfbk` ; la liste `INFO` ; la liste `sdta` et son `smpl`, chaque échantillon
// suivi des quarante-six points nuls que la norme demande, puis le `sm24` s'il y a des bits bas ; la
// liste `pdta` et ses neuf sous-chunks,
// chacun fini par son enregistrement terminal. Les modulateurs sont vides : un lecteur applique ses
// modulateurs par défaut, vélocité et contrôleurs compris. Une zone se donne par la liste de ses
// générateurs, dans l'ordre où la norme les veut : la plage de touches d'abord, celle des vélocités
// ensuite, et celui qui la termine (instrument 41, échantillon 53) en dernier. Une zone qui n'en a
// pas est une zone globale.
//
// LES NOMS SONT EN LATIN-1, sur vingt octets : c'est ce que le format réserve, et ce qu'`analyserSF2`
// relit caractère par caractère. Un caractère hors de cette table s'écrit « ? ».

export interface EchantillonEcrit {
  nom: string;
  donnees: Int16Array;
  /** Les huit bits bas de chaque point, pour un échantillon sur vingt-quatre bits : point = donnée + bas / 256. */
  bas?: Uint8Array;
  taux: number;
  noteOriginale: number;
  /** Correction de hauteur de l'échantillon, en cents, de −99 à 99. */
  correction?: number;
  /** Bornes de la boucle, relatives au début de l'échantillon ; la fin est le premier point après elle. */
  boucle?: [number, number];
  /** `sfSampleType` : 1 mono, 2 droite, 4 gauche. Mono à défaut. */
  type?: 1 | 2 | 4;
  /** `wSampleLink` : le rang de l'échantillon lié, pour une paire stéréo. */
  lien?: number;
}

/** Générateurs d'une zone : `[type, valeur]`, la valeur signée ou une plage déjà empaquetée. */
export type ZoneEcrite = Array<[number, number]>;

export interface InstrumentEcrit { nom: string; zones: ZoneEcrite[] }
export interface PresetEcrit { nom: string; programme: number; banque: number; zones: ZoneEcrite[] }

/** Ce que la liste `INFO` dit de la banque. */
export interface InfoSF2 {
  /** `INAM`. Vide, `analyserSF2` nomme la banque d'après son premier preset. */
  nom?: string;
}

/** Les numéros des générateurs que les presets d'Attic écrivent, ceux de la norme. */
export const GEN = {
  pan: 17, relachement: 38, instrument: 41, touches: 43, velocites: 44, attenuation: 48,
  accordGros: 51, accordFin: 52, echantillon: 53, modes: 54, classe: 57, racine: 58,
} as const;

/** Une plage de touches ou de vélocités, telle que les générateurs 43 et 44 la portent. */
export const plage = (bas: number, haut: number) => (bas & 0xff) | ((haut & 0xff) << 8);

const NUL_APRES_ECHANTILLON = 46;

/** Un tampon d'octets qui grandit, et les chunks RIFF dont la taille s'écrit à leur fermeture. */
class Octets {
  private buf: Uint8Array;
  private vue: DataView;
  n = 0;
  constructor(capacite: number) {
    this.buf = new Uint8Array(Math.max(64, capacite));
    this.vue = new DataView(this.buf.buffer);
  }
  private place(k: number) {
    if (this.n + k <= this.buf.length) return;
    const neuf = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    neuf.set(this.buf.subarray(0, this.n));
    this.buf = neuf;
    this.vue = new DataView(neuf.buffer);
  }
  u8(x: number) { this.place(1); this.buf[this.n++] = x & 0xff; }
  u16(x: number) { this.place(2); this.vue.setUint16(this.n, x & 0xffff, true); this.n += 2; }
  u32(x: number) { this.place(4); this.vue.setUint32(this.n, x >>> 0, true); this.n += 4; }
  cc(id: string) { for (let i = 0; i < 4; i++) this.u8(id.charCodeAt(i)); }
  /** Un nom de taille fixe, complété de zéros. */
  nom(s: string, taille: number) { for (let i = 0; i < taille; i++) this.u8(i < s.length ? latin1(s, i) : 0); }
  /** Un texte fini par un zéro, de longueur paire, comme les sous-chunks de `INFO`. */
  texte(s: string) {
    const t = s.slice(0, 255);
    for (let i = 0; i < t.length; i++) this.u8(latin1(t, i));
    this.u8(0);
    if ((t.length + 1) % 2) this.u8(0);
  }
  echantillons(d: Int16Array) {
    this.place(2 * d.length);
    for (let i = 0; i < d.length; i++) this.vue.setInt16(this.n + 2 * i, d[i], true);
    this.n += 2 * d.length;
  }
  octets(d: Uint8Array) { this.place(d.length); this.buf.set(d, this.n); this.n += d.length; }
  zeros(k: number) { this.place(k); this.buf.fill(0, this.n, this.n + k); this.n += k; }
  /** Ouvre un chunk : son identifiant, puis sa taille, écrite à la fermeture. */
  ouvrir(id: string, type?: string): number {
    this.cc(id); const pos = this.n; this.u32(0);
    if (type) this.cc(type);
    return pos;
  }
  fermer(pos: number) {
    this.vue.setUint32(pos, this.n - pos - 4, true);
    if ((this.n - pos - 4) % 2) this.u8(0);
  }
  chunk(id: string, ecrire: () => void) { const p = this.ouvrir(id); ecrire(); this.fermer(p); }
  enArrayBuffer(): ArrayBuffer { return this.buf.slice(0, this.n).buffer; }
}

function latin1(s: string, i: number): number {
  const c = s.charCodeAt(i);
  return c < 256 ? c : 0x3f;
}

/** Les sacs et les générateurs d'une suite de zones, et l'indice du premier sac de chaque entité. */
function ecrireSacs(o: Octets, sac: string, gen: string, entites: ReadonlyArray<{ zones: ZoneEcrite[] }>): number[] {
  const premiers: number[] = [];
  let nbSacs = 0, nbGens = 0;
  o.chunk(sac, () => {
    for (const ent of entites) {
      premiers.push(nbSacs);
      for (const zone of ent.zones) { o.u16(nbGens); o.u16(0); nbSacs++; nbGens += zone.length; }
    }
    o.u16(nbGens); o.u16(0);
  });
  premiers.push(nbSacs);
  o.chunk(sac === "pbag" ? "pmod" : "imod", () => { for (let i = 0; i < 10; i++) o.u8(0); });
  o.chunk(gen, () => {
    for (const ent of entites) for (const zone of ent.zones) for (const [type, valeur] of zone) { o.u16(type); o.u16(valeur); }
    o.u32(0);
  });
  return premiers;
}

/** Le fichier entier, prêt pour `analyserSF2` et pour un lecteur SoundFont. */
export function ecrireSF2(
  echantillons: readonly EchantillonEcrit[], instruments: readonly InstrumentEcrit[], presets: readonly PresetEcrit[],
  info: InfoSF2 = {},
): ArrayBuffer {
  const points = echantillons.reduce((s, e) => s + e.donnees.length + NUL_APRES_ECHANTILLON, 0);
  const avecBas = echantillons.some((e) => e.bas);
  const o = new Octets((avecBas ? 3 : 2) * points + 4096 + 64 * (echantillons.length + instruments.length + presets.length));
  const riff = o.ouvrir("RIFF", "sfbk");

  const liste = o.ouvrir("LIST", "INFO");
  o.chunk("ifil", () => { o.u16(2); o.u16(avecBas ? 4 : 1); });
  o.chunk("isng", () => o.texte("EMU8000"));
  o.chunk("INAM", () => o.texte(info.nom ?? ""));
  o.chunk("ISFT", () => o.texte("Attic"));
  o.fermer(liste);

  const debuts: number[] = [];
  const sdta = o.ouvrir("LIST", "sdta");
  o.chunk("smpl", () => {
    let pos = 0;
    for (const ech of echantillons) {
      debuts.push(pos);
      o.echantillons(ech.donnees);
      for (let i = 0; i < NUL_APRES_ECHANTILLON; i++) o.u16(0);
      pos += ech.donnees.length + NUL_APRES_ECHANTILLON;
    }
  });
  // Un octet par point de `smpl`, nuls pour un échantillon qui n'a pas de bits bas, et un de plus
  // quand le nombre de points est impair : la taille que `sm24Entendu` exige, dans le chunk même.
  if (avecBas) o.chunk("sm24", () => {
    for (const ech of echantillons) {
      if (ech.bas) o.octets(ech.bas.subarray(0, ech.donnees.length));
      o.zeros(ech.donnees.length - (ech.bas ? Math.min(ech.bas.length, ech.donnees.length) : 0) + NUL_APRES_ECHANTILLON);
    }
    if (points % 2) o.u8(0);
  });
  o.fermer(sdta);

  const pdta = o.ouvrir("LIST", "pdta");
  const pos = o.n;
  let premiersPresets: number[] = [];
  // Le `phdr` nomme le premier sac de chaque preset, que `ecrireSacs` ne connaît qu'en écrivant
  // `pbag` : il est écrit d'abord avec des zéros, puis réécrit à sa place.
  const ecrirePhdr = () => o.chunk("phdr", () => {
    presets.forEach((p, i) => {
      o.nom(p.nom, 20); o.u16(p.programme); o.u16(p.banque); o.u16(premiersPresets[i] ?? 0);
      o.u32(0); o.u32(0); o.u32(0);
    });
    o.nom("EOP", 20); o.u16(0); o.u16(0); o.u16(premiersPresets[presets.length] ?? 0); o.u32(0); o.u32(0); o.u32(0);
  });
  ecrirePhdr();
  premiersPresets = ecrireSacs(o, "pbag", "pgen", presets);
  const finPresets = o.n;
  o.n = pos; ecrirePhdr(); o.n = finPresets;

  const posInst = o.n;
  let premiersInst: number[] = [];
  const ecrireInst = () => o.chunk("inst", () => {
    instruments.forEach((ins, i) => { o.nom(ins.nom, 20); o.u16(premiersInst[i] ?? 0); });
    o.nom("EOI", 20); o.u16(premiersInst[instruments.length] ?? 0);
  });
  ecrireInst();
  premiersInst = ecrireSacs(o, "ibag", "igen", instruments);
  const finInst = o.n;
  o.n = posInst; ecrireInst(); o.n = finInst;

  o.chunk("shdr", () => {
    echantillons.forEach((ech, i) => {
      const debut = debuts[i];
      const [b0, b1] = ech.boucle ?? [0, 0];
      o.nom(ech.nom, 20); o.u32(debut); o.u32(debut + ech.donnees.length);
      o.u32(debut + b0); o.u32(debut + b1); o.u32(ech.taux);
      o.u8(ech.noteOriginale); o.u8(ech.correction ?? 0); o.u16(ech.lien ?? 0); o.u16(ech.type ?? 1);
    });
    o.nom("EOS", 20); for (let i = 0; i < 26; i++) o.u8(0);
  });
  o.fermer(pdta);
  o.fermer(riff);
  return o.enArrayBuffer();
}

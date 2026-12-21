// audio/sf2-fusion-octets.ts — Des fichiers SoundFont 2 réunis en un, sur leurs octets.
//
// LE LOT 2 DE LA FUSION DE SOUNDFONT (décision 1 de Fabien, 2026-12-04 : les fichiers `.sf2` entrent
// aussi). Un fichier venu d'ailleurs porte ce qu'`analyserSF2` ne lit pas : ses modulateurs, ses
// LFO, ses envois de chorus et de réverbe, et d'autres générateurs. Le réécrire par l'écrivain du
// chantier les perdrait. La fusion recopie donc chaque enregistrement tel qu'il est, et ne touche
// qu'aux nombres qui désignent un autre enregistrement :
//
//  · les points de chaque fichier suivent ceux des fichiers qui le précèdent dans `smpl`, si bien que
//    ses en-têtes d'échantillon (début, fin, bornes de boucle) se décalent du nombre de points qui le
//    précèdent, et son lien stéréo du nombre d'échantillons qui le précèdent ;
//  · le générateur 53 de ses zones d'instrument désigne un échantillon, et se décale de même ;
//  · le générateur 41 de ses zones de preset désigne un instrument, et se décale du nombre
//    d'instruments qui le précèdent ;
//  · les indices de sacs, de générateurs et de modulateurs sont recalculés en écrivant.
//
// UNE BOUCLE MAL ÉCRITE GARDE LE SENS QU'ELLE AVAIT (2026-12-08). Un lecteur corrige une boucle hors
// de son échantillon d'après le début de l'échantillon et la longueur de `smpl` (`boucleJouee`) ; la
// fusion change les deux. Le début de boucle de FM SWEEP, écrit 91 887 points avant son échantillon,
// est échangé avec la fin depuis l'original, mais ramené au début de l'échantillon depuis la fusion :
// FluidSynth bouclait les seize derniers points d'un côté, presque tout l'échantillon de l'autre.
// Quand le décalage change ainsi la boucle jouée, la fusion écrit celle que l'original fait jouer ;
// sinon les bornes sont décalées comme les autres nombres, et une boucle bien formée ne bouge pas.
//
// À N FICHIERS DEPUIS LE 2026-12-08, pour « Fusion d'un dossier de SoundFont » : enchaîner les
// fusions deux à deux recopierait le résultat grandissant à chaque fichier, cent soixante fois sur le
// dossier de validation. La fusion de deux fichiers est le cas N = 2, et ses cas n'ont pas bougé.
//
// UN PRESET ÉCARTÉ PAR LA RÈGLE DE DOUBLON PERD SON EN-TÊTE ET SES SACS ; ses instruments et ses
// échantillons restent, sans preset qui les désigne, ce que la norme permet. UN PRESET DÉPLACÉ ne
// change que sa banque et son programme, dans son en-tête ; ses zones sont recopiées.
//
// LA LISTE `INFO` EST REFAITE : version 2.01, moteur, nom de la banque, outil. La date, l'auteur, le
// produit, le copyright et le commentaire de chaque fichier y sont gardés, joints quand ils
// diffèrent, et les références de ROM reprises du premier qui en porte. Le chunk `sm24` (les
// huit bits de poids faible d'un échantillon sur vingt-quatre) n'est gardé que si chaque fichier qui
// porte des points le porte ; sinon il est laissé, les points restant sur seize bits, et le relevé
// le dit. Gardé, il fait écrire la version 2.04, sans laquelle aucun lecteur ne l'entend (relevé le
// 2026-12-05 sur FluidSynth). Renommer un fichier est le fusionner avec un fichier vide (`renommerOctetsSF2`).
//
// LES INDICES SONT DES MOTS DE SEIZE BITS : une fusion qui passerait 65 535 sacs, générateurs,
// modulateurs, instruments ou échantillons est refusée, plutôt qu'écrite avec des indices repliés.

import { ecrireSF2 } from "./sf2-ecriture";
import { sm24Entendu } from "./soundfont";

const RECORD = { phdr: 38, pbag: 4, pmod: 10, pgen: 4, inst: 22, ibag: 4, imod: 10, igen: 4, shdr: 46 } as const;
type Table = keyof typeof RECORD;

/** Une entité (preset ou instrument) : son en-tête, puis ses zones, chacune ses générateurs et modulateurs. */
interface Entite { entete: Uint8Array; zones: Array<{ gens: Uint8Array[]; mods: Uint8Array[] }> }

interface Tables {
  info: Map<string, Uint8Array>; smpl: Uint8Array; sm24: Uint8Array | null;
  presets: Entite[]; instruments: Entite[]; echantillons: Uint8Array[];
}

/** Le plus grand indice qu'un mot de seize bits porte : sacs, générateurs, instruments, échantillons. */
const MOT = 0xffff;

const cc = (o: Uint8Array, p: number) => String.fromCharCode(o[p], o[p + 1], o[p + 2], o[p + 3]);
const u16 = (o: Uint8Array, p: number) => o[p] | (o[p + 1] << 8);
const u32 = (o: Uint8Array, p: number) => (o[p] | (o[p + 1] << 8) | (o[p + 2] << 16) | (o[p + 3] << 24)) >>> 0;

/** Les sous-chunks d'un intervalle, par identifiant ; une liste est rangée sous `LIST:type`. */
function sousChunks(o: Uint8Array, debut: number, fin: number): Map<string, Uint8Array> {
  const m = new Map<string, Uint8Array>();
  for (let p = debut; p + 8 <= fin;) {
    const id = cc(o, p), taille = u32(o, p + 4);
    if (taille > fin - p - 8) break;
    m.set(id === "LIST" ? `LIST:${cc(o, p + 8)}` : id, o.subarray(id === "LIST" ? p + 12 : p + 8, p + 8 + taille));
    p += 8 + taille + (taille % 2);
  }
  return m;
}

/** Les entités d'une famille, chacune avec ses zones, lues dans leurs quatre tables. */
function entites(entetes: Uint8Array, taille: number, sacs: Uint8Array, gens: Uint8Array, mods: Uint8Array, rangDuSac: number): Entite[] {
  const n = entetes.length / taille - 1;
  const sac = (k: number) => ({ g: u16(sacs, 4 * k), m: u16(sacs, 4 * k + 2) });
  const liste: Entite[] = [];
  for (let i = 0; i < n; i++) {
    const de = u16(entetes, taille * i + rangDuSac), a = u16(entetes, taille * (i + 1) + rangDuSac);
    const zones = [];
    for (let z = de; z < a; z++) {
      const s0 = sac(z), s1 = sac(z + 1);
      zones.push({
        gens: Array.from({ length: s1.g - s0.g }, (_, k) => gens.subarray(4 * (s0.g + k), 4 * (s0.g + k + 1))),
        mods: Array.from({ length: s1.m - s0.m }, (_, k) => mods.subarray(10 * (s0.m + k), 10 * (s0.m + k + 1))),
      });
    }
    liste.push({ entete: entetes.subarray(taille * i, taille * (i + 1)), zones });
  }
  return liste;
}

/** Les tables d'un fichier, prêtes à recopier. */
function lireTables(octets: ArrayBuffer): Tables {
  const o = new Uint8Array(octets);
  if (cc(o, 0) !== "RIFF" || cc(o, 8) !== "sfbk") throw new Error("pas un fichier SoundFont 2");
  const haut = sousChunks(o, 12, Math.min(o.length, 8 + u32(o, 4)));
  const sdta = haut.get("LIST:sdta"), pdta = haut.get("LIST:pdta");
  if (!sdta || !pdta) throw new Error("fichier SoundFont 2 sans sdta ou pdta");
  const s = sousChunks(sdta, 0, sdta.length), t = sousChunks(pdta, 0, pdta.length);
  const table = (id: Table) => {
    const c = t.get(id);
    if (!c || c.length % RECORD[id] !== 0) throw new Error(`table ${id} absente ou mal formée`);
    return c;
  };
  const shdr = table("shdr");
  const info = haut.get("LIST:INFO");
  const infoLue = info ? sousChunks(info, 0, info.length) : new Map<string, Uint8Array>();
  const smpl = s.get("smpl") ?? new Uint8Array(0), sm24 = s.get("sm24"), ifil = infoLue.get("ifil");
  // Un `sm24` qu'aucun lecteur n'entend (`sm24Entendu`) est tenu pour absent : le garder, sous une
  // version 2.04, ferait entendre ce que le fichier n'a jamais fait entendre.
  const entendu = !!sm24 && !!ifil && ifil.length >= 4 && sm24Entendu(u16(ifil, 0), u16(ifil, 2), sm24.length, smpl.length / 2);
  return {
    info: infoLue,
    smpl,
    sm24: entendu ? sm24.subarray(0, smpl.length / 2) : null,
    presets: entites(table("phdr"), 38, table("pbag"), table("pgen"), table("pmod"), 24),
    instruments: entites(table("inst"), 22, table("ibag"), table("igen"), table("imod"), 20),
    echantillons: Array.from({ length: shdr.length / 46 - 1 }, (_, i) => shdr.subarray(46 * i, 46 * (i + 1))),
  };
}

/**
 * Les champs texte de la liste `INFO` que la fusion garde : date, auteur, produit, copyright et
 * commentaire, chacun avec la longueur que la norme lui permet et ce qui joint deux valeurs.
 */
const INFO_GARDEE: ReadonlyArray<readonly [string, number, string]> = [
  ["ICRD", 255, " ; "], ["IENG", 255, " ; "], ["IPRD", 255, " ; "], ["ICOP", 255, " ; "], ["ICMT", 65535, "\n"],
];

/** Un champ texte de la liste `INFO`, jusqu'à son premier octet nul. */
function texteDe(c: Uint8Array | undefined): string {
  let s = "";
  for (const x of c ?? []) {
    if (x === 0) break;
    s += String.fromCharCode(x);
  }
  return s.trim();
}

/** La banque et le programme d'un en-tête de preset, écrits `banque.programme`. */
const rangDeLEntete = (e: Uint8Array) => `${u16(e, 22)}.${u16(e, 20)}`;

/** Les presets d'un fichier : banque, programme et nom, dans l'ordre du fichier. */
export function rangsDuFichier(octets: ArrayBuffer): Array<{ banque: number; programme: number; nom: string }> {
  return lireTables(octets).presets.map(({ entete: e }) => ({
    banque: u16(e, 22), programme: u16(e, 20),
    nom: String.fromCharCode(...e.subarray(0, 20)).split(String.fromCharCode(0))[0],
  }));
}

/** Un générateur recopié, son montant décalé quand il désigne un instrument (41) ou un échantillon (53). */
function decale(g: Uint8Array, type: number, de: number): Uint8Array {
  if (de === 0 || u16(g, 0) !== type) return g;
  const c = g.slice();
  const v = u16(c, 2) + de;
  c[2] = v & 0xff; c[3] = (v >> 8) & 0xff;
  return c;
}

/** Un tampon d'octets assemblé morceau par morceau. */
class Assemblage {
  morceaux: Uint8Array[] = [];
  taille = 0;
  ajouter(o: Uint8Array) { this.morceaux.push(o); this.taille += o.length; }
  u16(x: number) { this.ajouter(Uint8Array.of(x & 0xff, (x >> 8) & 0xff)); }
  u32(x: number) { this.ajouter(Uint8Array.of(x & 0xff, (x >> 8) & 0xff, (x >> 16) & 0xff, (x >>> 24) & 0xff)); }
  // Les mêmes octets que `Uint8Array.from(id, …)`, que `audio/boucle-de-tableau.test.ts` refuse : quatre caractères.
  cc(id: string) { this.ajouter(new Uint8Array(Array.from(id, (c) => c.charCodeAt(0)))); }
  texte(s: string, max = 255) {
    const t = Array.from(s.slice(0, max), (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 0x3f));
    t.push(0);
    if (t.length % 2) t.push(0);
    this.ajouter(Uint8Array.from(t));
  }
  /** Un chunk dont le corps est écrit par `corps` dans un assemblage à part. */
  chunk(id: string, corps: (a: Assemblage) => void, type?: string) {
    const a = new Assemblage();
    if (type) a.cc(type);
    corps(a);
    this.cc(id); this.u32(a.taille);
    for (const m of a.morceaux) this.ajouter(m);
    if (a.taille % 2) this.ajouter(Uint8Array.of(0));
  }
  versArrayBuffer(): ArrayBuffer {
    const sortie = new Uint8Array(this.taille);
    let p = 0;
    for (const m of this.morceaux) { sortie.set(m, p); p += m.length; }
    return sortie.buffer;
  }
}

/** Les quatre tables d'une famille d'entités, recalculées, avec leur enregistrement terminal. */
function ecrireFamille(pdta: Assemblage, liste: Entite[], noms: [Table, Table, Table, Table], fin: Uint8Array, rangDuSac: number) {
  const [tEntete, tSac, tMod, tGen] = noms;
  const total = (f: (z: Entite["zones"][number]) => number) => liste.reduce((n, e) => n + e.zones.reduce((m, z) => m + f(z), 0), 0);
  for (const [table, n] of [[tSac, total(() => 1)], [tGen, total((z) => z.gens.length)], [tMod, total((z) => z.mods.length)]] as const) {
    if (n > MOT) throw new Error(`${n} enregistrements ${table}, au-delà des ${MOT} qu'un fichier SoundFont 2 indexe`);
  }
  let sacs = 0, gens = 0, mods = 0;
  const entetes: Uint8Array[] = [];
  for (const e of liste) {
    const c = e.entete.slice();
    c[rangDuSac] = sacs & 0xff; c[rangDuSac + 1] = (sacs >> 8) & 0xff;
    entetes.push(c);
    sacs += e.zones.length;
  }
  const terminal = fin.slice();
  terminal[rangDuSac] = sacs & 0xff; terminal[rangDuSac + 1] = (sacs >> 8) & 0xff;
  pdta.chunk(tEntete, (a) => { for (const c of entetes) a.ajouter(c); a.ajouter(terminal); });
  pdta.chunk(tSac, (a) => {
    for (const e of liste) for (const z of e.zones) { a.u16(gens); a.u16(mods); gens += z.gens.length; mods += z.mods.length; }
    a.u16(gens); a.u16(mods);
  });
  pdta.chunk(tMod, (a) => { for (const e of liste) for (const z of e.zones) for (const m of z.mods) a.ajouter(m); a.ajouter(new Uint8Array(10)); });
  pdta.chunk(tGen, (a) => { for (const e of liste) for (const z of e.zones) for (const g of z.gens) a.ajouter(g); a.ajouter(new Uint8Array(4)); });
}

function terminalNomme(taille: number, nom: string): Uint8Array {
  const t = new Uint8Array(taille);
  for (let i = 0; i < nom.length; i++) t[i] = nom.charCodeAt(i);
  return t;
}

export interface FusionDOctets { octets: ArrayBuffer; sm24Laisse: boolean }

/** Une banque et un programme. */
export interface RangSF2 { banque: number; programme: number }

/** Un fichier qui entre dans une fusion, avec les presets qu'elle en écarte et ceux qu'elle déplace. */
export interface PartDeFusion {
  octets: ArrayBuffer;
  /** Les rangs `banque.programme` dont les presets sont écartés. */
  ecartes?: ReadonlySet<string>;
  /** Les presets écartés par leur place dans la liste des presets de leur fichier. */
  retires?: ReadonlySet<number>;
  /** Le rang neuf d'un preset, par sa place dans la liste des presets de son fichier. */
  deplaces?: ReadonlyMap<number, RangSF2>;
}

/**
 * La boucle que FluidSynth 2.6.3 joue d'un échantillon `[debut, fin)` dans un `smpl` de `n` points,
 * bornes lues en entiers non signés de 32 bits (règle lue dans son source, dix cas mesurés à l'octet
 * le 2026-12-08) : un début après la fin est échangé avec elle ; un début avant l'échantillon ou
 * au-delà de `smpl` devient `debut`, une fin dans ce cas devient `fin` ; puis les deux sont ramenées
 * dans `[debut, fin]`.
 */
function boucleJouee(debut: number, fin: number, de: number, a: number, n: number): [number, number] {
  if (de > a) [de, a] = [a, de];
  if (de < debut || de > n) de = debut;
  if (a < debut || a > n) a = fin;
  const dedans = (x: number) => Math.min(Math.max(x, debut), fin);
  return [dedans(de), dedans(a)];
}

/** Un nombre non signé de 32 bits écrit à l'octet `p`, replié modulo 2³² comme dans le fichier. */
function ecrireU32(c: Uint8Array, p: number, v: number) {
  c[p] = v & 0xff; c[p + 1] = (v >> 8) & 0xff; c[p + 2] = (v >> 16) & 0xff; c[p + 3] = (v >>> 24) & 0xff;
}

/**
 * Un en-tête d'échantillon dont les bornes et le lien stéréo sont décalés des fichiers qui le
 * précèdent ; sa boucle, celle que son fichier de `n` points faisait jouer quand le décalage dans un
 * `smpl` de `total` points en ferait jouer une autre.
 */
function echantillonDecale(s: Uint8Array, points: number, echantillons: number, n: number, total: number): Uint8Array {
  const c = s.slice();
  for (const p of [20, 24, 28, 32]) ecrireU32(c, p, u32(c, p) + points);
  const [de, a] = boucleJouee(u32(s, 20), u32(s, 24), u32(s, 28), u32(s, 32), n);
  const [deFusion, aFusion] = boucleJouee(u32(c, 20), u32(c, 24), u32(c, 28), u32(c, 32), total);
  if (deFusion !== de + points || aFusion !== a + points) { ecrireU32(c, 28, de + points); ecrireU32(c, 32, a + points); }
  // Le lien stéréo désigne un échantillon du même fichier ; un échantillon mono (type 1) n'en a pas.
  if ((u16(c, 44) & 0x7fff) !== 1) {
    const lien = u16(c, 42) + echantillons;
    c[42] = lien & 0xff; c[43] = (lien >> 8) & 0xff;
  }
  return c.every((x, i) => x === s[i]) ? s : c;
}

/** Les zones d'une entité, le générateur `type` de chacune décalé de `de`. */
const zonesDecalees = (e: Entite, type: number, de: number): Entite["zones"] =>
  e.zones.map((z) => ({ mods: z.mods, gens: z.gens.map((g) => decale(g, type, de)) }));

/** Un en-tête de preset porté à un autre rang : le programme (octet 20) et la banque (octet 22). */
function enteteAuRang(e: Uint8Array, r: RangSF2): Uint8Array {
  const c = e.slice();
  c[20] = r.programme & 0xff; c[21] = (r.programme >> 8) & 0xff;
  c[22] = r.banque & 0xff; c[23] = (r.banque >> 8) & 0xff;
  return c;
}

/**
 * Les fichiers réunis dans leur ordre : les presets de chacun à la suite, moins ceux que la règle
 * écarte, chacun à son rang ou à celui où la règle le déplace.
 */
export function fusionnerPlusieursOctetsSF2(parts: readonly PartDeFusion[], nom: string): FusionDOctets {
  const tables = parts.map((p) => lireTables(p.octets));
  const somme = (f: (t: Tables) => number) => tables.reduce((n, t) => n + f(t), 0);
  for (const [quoi, n] of [["échantillons", somme((t) => t.echantillons.length)], ["instruments", somme((t) => t.instruments.length)]] as const) {
    if (n > MOT) throw new Error(`${n} ${quoi}, au-delà des ${MOT} qu'un fichier SoundFont 2 indexe`);
  }
  // Le `sm24` se garde quand chaque fichier qui porte des points le porte aussi : un fichier vide
  // (celui d'un renommage) ne le fait pas perdre aux autres.
  const sansSm24 = (t: Tables) => t.smpl.length > 0 && !t.sm24;
  const unSm24 = tables.some((t) => !!t.sm24);
  const avecSm24 = unSm24 && !tables.some(sansSm24);
  const presets: Entite[] = [], instruments: Entite[] = [], echantillons: Uint8Array[] = [];
  let points = 0, nEch = 0, nInst = 0;
  const total = somme((t) => t.smpl.length / 2);
  tables.forEach((t, k) => {
    const { ecartes, retires, deplaces } = parts[k];
    for (const s of t.echantillons) echantillons.push(echantillonDecale(s, points, nEch, t.smpl.length / 2, total));
    for (const e of t.instruments) instruments.push({ entete: e.entete, zones: zonesDecalees(e, 53, nEch) });
    t.presets.forEach((e, i) => {
      if (ecartes?.has(rangDeLEntete(e.entete)) || retires?.has(i)) return;
      const vers = deplaces?.get(i);
      presets.push({ entete: vers ? enteteAuRang(e.entete, vers) : e.entete, zones: zonesDecalees(e, 41, nInst) });
    });
    points += t.smpl.length / 2; nEch += t.echantillons.length; nInst += t.instruments.length;
  });

  const riff = new Assemblage();
  riff.chunk("RIFF", (r) => {
    r.chunk("LIST", (info) => {
      // 2.04 quand le `sm24` est gardé : sous 2.01, FluidSynth et `analyserSF2` l'ignorent.
      info.chunk("ifil", (x) => { x.u16(2); x.u16(avecSm24 ? 4 : 1); });
      info.chunk("isng", (x) => x.texte("EMU8000"));
      info.chunk("INAM", (x) => x.texte(nom));
      for (const id of ["irom", "iver"]) {
        const brut = tables.map((t) => t.info.get(id)).find((c) => c !== undefined);
        if (brut) info.chunk(id, (x) => x.ajouter(brut));
      }
      for (const [id, max, joint] of INFO_GARDEE) {
        const v = [...new Set(tables.map((t) => texteDe(t.info.get(id))).filter((x) => x !== ""))].join(joint);
        if (v) info.chunk(id, (x) => x.texte(v, max));
      }
      info.chunk("ISFT", (x) => x.texte("Attic"));
    }, "INFO");
    r.chunk("LIST", (sdta) => {
      sdta.chunk("smpl", (x) => { for (const t of tables) x.ajouter(t.smpl); });
      // Un octet par point, et un de plus quand leur nombre est impair : la taille que `sm24Entendu` exige.
      if (avecSm24) sdta.chunk("sm24", (x) => {
        for (const t of tables) x.ajouter(t.sm24 ?? new Uint8Array(t.smpl.length / 2));
        if (points % 2) x.ajouter(new Uint8Array(1));
      });
    }, "sdta");
    r.chunk("LIST", (pdta) => {
      ecrireFamille(pdta, presets, ["phdr", "pbag", "pmod", "pgen"], terminalNomme(38, "EOP"), 24);
      ecrireFamille(pdta, instruments, ["inst", "ibag", "imod", "igen"], terminalNomme(22, "EOI"), 20);
      pdta.chunk("shdr", (x) => { for (const s of echantillons) x.ajouter(s); x.ajouter(terminalNomme(46, "EOS")); });
    }, "pdta");
  }, "sfbk");
  return { octets: riff.versArrayBuffer(), sm24Laisse: unSm24 && !avecSm24 };
}

/**
 * Les deux fichiers réunis : les presets du premier, puis ceux du second, moins ceux que la règle
 * écarte, donnés par leur rang `banque.programme` pour chaque fichier.
 */
export function fusionnerOctetsSF2(
  premier: ArrayBuffer, second: ArrayBuffer, o: { nom: string; ecartesDuPremier?: ReadonlySet<string>; ecartesDuSecond?: ReadonlySet<string> },
): FusionDOctets {
  return fusionnerPlusieursOctetsSF2([{ octets: premier, ecartes: o.ecartesDuPremier }, { octets: second, ecartes: o.ecartesDuSecond }], o.nom);
}

/** Un fichier SoundFont vide : ses tables n'ont que leur enregistrement terminal. */
const VIDE = () => ecrireSF2([], [], []);

/** Le même fichier, sa liste `INFO` refaite au nom donné ; tout le reste est recopié tel quel. */
export const renommerOctetsSF2 = (octets: ArrayBuffer, nom: string): ArrayBuffer => fusionnerOctetsSF2(octets, VIDE(), { nom }).octets;

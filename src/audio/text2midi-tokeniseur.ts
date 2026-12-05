// audio/text2midi-tokeniseur.ts — Le texte d'une consigne en identifiants T5, comme le lit text2midi.
//
// LA RÉFÉRENCE EST `T5Tokenizer` DE TRANSFORMERS 4.47.0 (`legacy=True`), appelé comme le code publié de
// text2midi l'appelle, sur le `spiece.model` de google/flan-t5-base : les identifiants de SentencePiece
// 0.2.0, tronqués à 511, suivis de `</s>`. Ce module refait SentencePiece pour un modèle unigramme :
// la lecture du fichier (un protobuf `ModelProto`), la normalisation (la table précompilée `nmt_nfkc`,
// un double tableau Darts sur les octets UTF-8, puis le traitement des espaces), et la segmentation de
// Viterbi de `EncodeOptimized`, scores en float32 compris, inconnus consécutifs fondus en un. Le garde
// est `text2midi-tokeniseur.test.ts`, qui compare ce module à T5Tokenizer sur 19 textes choisis pour
// ce que la normalisation a de délicat.
//
// UN ÉCART CONNU, ET ACCEPTÉ : T5Tokenizer reconnaît dans le texte ses jetons spéciaux écrits en
// toutes lettres (« </s> », « <pad> », « <unk> », « <extra_id_0> »…) et les remplace par leur
// identifiant. Ce module les lit comme du texte ordinaire. Une consigne de musique n'en contient pas.

/** Les types d'une pièce SentencePiece (`ModelProto.SentencePiece.Type`). */
const NORMALE = 1;
const INCONNUE = 2;
const CONTROLE = 3;
const UTILISATEUR = 4;
const INUTILISEE = 5;

/** `kUnkPenalty` : ce qu'un caractère inconnu coûte de plus que la pièce la moins probable. */
const PENALITE_INCONNU = 10;

/** Le blanc tel que SentencePiece l'écrit dans les pièces, « ▁ » (U+2581). */
const BLANC = [0xe2, 0x96, 0x81];

export interface ModeleSentencePiece {
  /** Les pièces normales, par leur texte. Les inutilisées, les inconnues et les contrôles n'y sont pas. */
  pieces: Map<string, number>;
  /** Les scores de toutes les pièces, par identifiant, en float32 comme SentencePiece les tient. */
  scores: Float32Array;
  /** La plus longue des pièces, en caractères : au-delà, rien ne peut correspondre. */
  longueurMax: number;
  inconnu: number;
  scoreInconnu: number;
  /** L'identifiant de `</s>`, que T5 ajoute à la fin. */
  fin: number;
  normaliseur: Normaliseur;
}

interface Normaliseur {
  /** Le double tableau Darts de la table précompilée, ou rien si le modèle n'en porte pas. */
  tableau: Uint32Array | null;
  /** Les remplacements, chaînes UTF-8 terminées par un zéro, que les feuilles du tableau désignent. */
  remplacements: Uint8Array;
  prefixeFactice: boolean;
  espacesSuperflus: boolean;
  echapperEspaces: boolean;
}

/* ---------- La lecture du fichier ---------- */

interface Champ {
  numero: number;
  nombre?: number;
  flottant?: number;
  octets?: Uint8Array;
}

/** Les champs d'un message protobuf, dans l'ordre, sans schéma. */
function champs(o: Uint8Array): Champ[] {
  let pos = 0;
  const varint = (): number => {
    let r = 0;
    let m = 1;
    for (;;) {
      if (pos >= o.length) throw new Error("spiece.model tronqué");
      const b = o[pos++];
      r += (b & 0x7f) * m;
      m *= 128;
      if (!(b & 0x80)) return r;
    }
  };
  const vue = new DataView(o.buffer, o.byteOffset, o.byteLength);
  const r: Champ[] = [];
  while (pos < o.length) {
    const cle = varint();
    const numero = Math.floor(cle / 8);
    const type = cle % 8;
    if (type === 0) r.push({ numero, nombre: varint() });
    else if (type === 1) pos += 8;
    else if (type === 2) {
      const n = varint();
      r.push({ numero, octets: o.subarray(pos, pos + n) });
      pos += n;
    } else if (type === 5) {
      r.push({ numero, flottant: vue.getFloat32(pos, true) });
      pos += 4;
    } else throw new Error(`spiece.model illisible : champ ${numero} de type ${type}`);
  }
  if (pos !== o.length) throw new Error("spiece.model tronqué");
  return r;
}

const texteUtf8 = new TextDecoder("utf-8", { fatal: true });

/** La valeur d'un champ booléen ou numérique, ou sa valeur par défaut s'il est absent. */
const nombre = (c: Champ[], numero: number, defaut: number): number =>
  c.findLast((x) => x.numero === numero)?.nombre ?? defaut;

/** Le normaliseur d'un `NormalizerSpec` : la table précompilée et les trois règles d'espace. */
function lireNormaliseur(spec: Champ[]): Normaliseur {
  const table = spec.findLast((x) => x.numero === 2)?.octets ?? new Uint8Array(0);
  let tableau: Uint32Array | null = null;
  let remplacements: Uint8Array = new Uint8Array(0);
  if (table.length) {
    const vue = new DataView(table.buffer, table.byteOffset, table.byteLength);
    const taille = vue.getUint32(0, true);
    if (taille % 4 || 4 + taille > table.length) throw new Error("spiece.model : table de normalisation illisible");
    tableau = new Uint32Array(taille / 4);
    for (let i = 0; i < tableau.length; i++) tableau[i] = vue.getUint32(4 + 4 * i, true);
    remplacements = table.subarray(4 + taille);
  }
  return {
    tableau, remplacements,
    prefixeFactice: nombre(spec, 3, 1) !== 0,
    espacesSuperflus: nombre(spec, 4, 1) !== 0,
    echapperEspaces: nombre(spec, 5, 1) !== 0,
  };
}

/**
 * Un `spiece.model`, lu.
 *
 * SEUL UN MODÈLE UNIGRAMME, SANS PIÈCE D'UTILISATEUR NI REPLI SUR LES OCTETS, EST ACCEPTÉ : c'est celui
 * de T5, et ce module ne refait que le chemin que ce modèle emprunte. Un autre est refusé plutôt que
 * segmenté autrement que SentencePiece ne l'aurait fait.
 */
export function lireModeleSentencePiece(octets: Uint8Array): ModeleSentencePiece {
  const modele = champs(octets);
  const entrainement = champs(modele.findLast((x) => x.numero === 2)?.octets ?? new Uint8Array(0));
  if (nombre(entrainement, 3, 1) !== 1) throw new Error("spiece.model : seul le modèle unigramme est pris en charge");
  if (nombre(entrainement, 24, 0) !== 0) throw new Error("spiece.model : le blanc en suffixe n'est pas pris en charge");

  const listes = modele.filter((x) => x.numero === 1);
  const pieces = new Map<string, number>();
  const scores = new Float32Array(listes.length);
  let inconnu = -1;
  let fin = -1;
  let longueurMax = 0;
  let scoreMin = Infinity;
  listes.forEach((liste, id) => {
    const c = champs(liste.octets!);
    const texte = texteUtf8.decode(c.findLast((x) => x.numero === 1)?.octets ?? new Uint8Array(0));
    const type = nombre(c, 3, NORMALE);
    scores[id] = c.findLast((x) => x.numero === 2)?.flottant ?? 0;
    if (type === NORMALE) {
      pieces.set(texte, id);
      longueurMax = Math.max(longueurMax, [...texte].length);
      scoreMin = Math.min(scoreMin, scores[id]);
    } else if (type === INCONNUE) inconnu = id;
    else if (type === CONTROLE && texte === "</s>") fin = id;
    else if (type !== CONTROLE && type !== INUTILISEE) {
      throw new Error(`spiece.model : pièce « ${texte} » de type ${type === UTILISATEUR ? "utilisateur" : type}, non prise en charge`);
    }
  });
  if (inconnu < 0 || fin < 0 || !pieces.size) throw new Error("spiece.model : pièce inconnue, </s> ou vocabulaire absent");
  return {
    pieces, scores, longueurMax, inconnu, fin,
    scoreInconnu: Math.fround(scoreMin - PENALITE_INCONNU),
    normaliseur: lireNormaliseur(champs(modele.findLast((x) => x.numero === 3)?.octets ?? new Uint8Array(0))),
  };
}

/* ---------- La normalisation ---------- */

/** La longueur en octets d'un caractère UTF-8, d'après son premier octet. */
const longueurUtf8 = (b: number): number => (b < 0x80 ? 1 : b < 0xe0 ? 2 : b < 0xf0 ? 3 : 4);

/**
 * La plus longue des règles de la table qui s'applique au début de `o[debut:]`, en octets lus et
 * octets écrits ; à défaut, le caractère recopié tel quel. C'est `commonPrefixSearch` de darts-clone,
 * dont SentencePiece garde la plus longue réponse.
 */
function prefixe(n: Normaliseur, o: Uint8Array, debut: number): [Uint8Array, number] {
  const a = n.tableau;
  let lus = 0;
  let valeur = 0;
  if (a) {
    const decalage = (u: number) => (u >>> 10) << ((u & (1 << 9)) >>> 6);
    let pos = decalage(a[0]);
    for (let i = debut; i < o.length; i++) {
      pos ^= o[i];
      const u = a[pos];
      // L'étiquette garde le bit de poids fort : une feuille ne passe jamais pour un octet.
      if (u === undefined || (u & 0x800000ff) !== o[i]) break;
      pos ^= decalage(u);
      if ((u >>> 8) & 1) {
        lus = i - debut + 1;
        valeur = a[pos] & 0x7fffffff;
      }
    }
  }
  if (lus) {
    const fin = n.remplacements.indexOf(0, valeur);
    return [n.remplacements.subarray(valeur, fin < 0 ? undefined : fin), lus];
  }
  const l = Math.min(longueurUtf8(o[debut]), o.length - debut);
  return [o.subarray(debut, debut + l), l];
}

const versUtf8 = new TextEncoder();

/**
 * Un texte normalisé comme SentencePiece le fait avant de segmenter (`Normalizer::Normalize`) : la
 * table appliquée, les blancs de tête et de queue ôtés, les blancs répétés réduits à un, un blanc ajouté
 * en tête, et chaque blanc écrit « ▁ ».
 */
export function normaliser(modele: ModeleSentencePiece, texte: string): string {
  const n = modele.normaliseur;
  const o = versUtf8.encode(texte);
  const estBlanc = (s: Uint8Array) => s.length === 1 && s[0] === 0x20;
  let i = 0;
  if (n.espacesSuperflus) {
    for (let p = prefixe(n, o, i); i < o.length && estBlanc(p[0]); p = prefixe(n, o, i)) i += p[1];
  }
  if (i >= o.length) return "";

  const sortie: number[] = [];
  const blanc = n.echapperEspaces ? BLANC : [0x20];
  if (n.prefixeFactice) sortie.push(...blanc);
  let blancAvant = n.espacesSuperflus;
  while (i < o.length) {
    const [s, lus] = prefixe(n, o, i);
    let k = 0;
    if (blancAvant) while (k < s.length && s[k] === 0x20) k++;
    if (k < s.length) {
      for (; k < s.length; k++) {
        if (s[k] === 0x20 && n.echapperEspaces) sortie.push(...BLANC);
        else sortie.push(s[k]);
      }
      blancAvant = n.espacesSuperflus && s[s.length - 1] === 0x20;
    }
    i += lus;
  }
  if (n.espacesSuperflus) {
    const finitParBlanc = () => sortie.length >= blanc.length && blanc.every((b, j) => sortie[sortie.length - blanc.length + j] === b);
    while (finitParBlanc()) sortie.length -= blanc.length;
  }
  return new TextDecoder().decode(Uint8Array.from(sortie));
}

/* ---------- La segmentation ---------- */

/**
 * Un texte normalisé en identifiants, par le chemin de plus haut score (`Model::EncodeOptimized`).
 *
 * LES SCORES S'ADDITIONNENT EN FLOAT32, et les égalités se tranchent comme en C++ : pour une même fin,
 * le premier chemin trouvé l'emporte, en parcourant les débuts dans l'ordre, puis les longueurs. Un
 * caractère qu'aucune pièce ne commence devient l'inconnu, et une suite d'inconnus n'en fait qu'un.
 */
export function segmenter(modele: ModeleSentencePiece, normalise: string): number[] {
  const car = Array.from(normalise);
  const n = car.length;
  const score = new Float32Array(n + 1);
  const debut = new Int32Array(n + 1).fill(-1);
  const id = new Int32Array(n + 1);
  const retenir = (fin: number, depuis: number, piece: number, s: number) => {
    const candidat = Math.fround(s + score[depuis]);
    if (debut[fin] === -1 || candidat > score[fin]) {
      score[fin] = candidat;
      debut[fin] = depuis;
      id[fin] = piece;
    }
  };
  for (let d = 0; d < n; d++) {
    let seul = false;
    let texte = "";
    for (let f = d; f < n && f - d < modele.longueurMax; f++) {
      texte += car[f];
      const piece = modele.pieces.get(texte);
      if (piece === undefined) continue;
      retenir(f + 1, d, piece, modele.scores[piece]);
      if (f === d) seul = true;
    }
    if (!seul) retenir(d + 1, d, modele.inconnu, modele.scoreInconnu);
  }
  const ids: number[] = [];
  for (let f = n; f > 0; f = debut[f]) ids.push(id[f]);
  ids.reverse();
  return ids.filter((x, k) => !(x === modele.inconnu && ids[k - 1] === modele.inconnu));
}

/** La longueur maximale de T5 (`model_max_length`), `</s>` compris. */
export const LONGUEUR_MAX_T5 = 512;

/** Un texte en identifiants T5, `</s>` compris, tronqué comme `T5Tokenizer(texte, truncation=True)`. */
export function tokeniserT5(modele: ModeleSentencePiece, texte: string, longueurMax = LONGUEUR_MAX_T5): number[] {
  return [...segmenter(modele, normaliser(modele, texte)).slice(0, longueurMax - 1), modele.fin];
}

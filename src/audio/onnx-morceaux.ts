// audio/onnx-morceaux.ts — Couper un modèle ONNX en morceaux, à des tenseurs nommés.
//
// POURQUOI COUPER. Un modèle ne rend que ses sorties déclarées et ne reçoit que ses entrées déclarées.
// Celui de la parole calcule en chemin la durée de chaque son et la courbe de hauteur, puis les emploie
// aussitôt : rien ne permet de les lire, ni d'en donner d'autres. Coupé à ces deux endroits, il devient
// trois modèles qui se suivent, et ce qui passe de l'un à l'autre se change au passage. Aucun poids
// n'est touché, et les trois morceaux ensemble font le calcul du modèle entier, une seule fois.
//
// POURQUOI LIRE LES OCTETS SOI-MÊME. Le fichier est un message Protocol Buffers de quatre-vingt-douze
// mégaoctets, presque entièrement fait de poids. Le décoder en objets demanderait une bibliothèque et
// une seconde copie de tout ; ici, un nœud ou un poids n'est qu'une tranche du fichier d'origine, dont
// on ne lit que les noms. Le morceau rendu recopie ces tranches telles quelles.
//
// CE QU'UN MORCEAU EMPORTE. Les nœuds dont ses sorties dépendent, en remontant de proche en proche et
// en s'arrêtant à ses entrées, et les poids que ces nœuds lisent. Un nœud dont deux morceaux dépendent
// est dans les deux. L'ordre des nœuds est celui du fichier, qui est un ordre de calcul.
//
// CE QU'IL NE SAIT PAS FAIRE. Un nœud qui porte un sous-graphe (`If`, `Loop`, `Scan`) peut lire un
// tenseur sans le déclarer : un tel modèle est refusé plutôt que coupé de travers.

/** Ce qu'un morceau reçoit. `type` est le code ONNX du tenseur : 1 pour float32, 7 pour int64. */
export interface EntreeDeMorceau { nom: string; type: number }

export interface Morceau { entrees: readonly EntreeDeMorceau[]; sorties: readonly string[] }

/** Les numéros de champ des messages ONNX qui servent ici (`onnx.proto3`). */
const CHAMP = {
  modeleGraphe: 7,
  grapheNoeud: 1, grapheNom: 2, graphePoids: 5, grapheEntree: 11, grapheSortie: 12, graphePoidsCreux: 15,
  noeudEntree: 1, noeudSortie: 2, noeudAttribut: 5,
  attributGraphe: 6, attributGraphes: 11,
  tenseurNom: 8,
} as const;

/** Un champ lu : son numéro, son type de fil, sa tranche entière et celle de son contenu. */
interface Champ { numero: number; fil: number; debut: number; contenu: number; fin: number }

const decodeur = new TextDecoder();
const encodeur = new TextEncoder();

function lireEntier(o: Uint8Array, p: number): [valeur: number, suite: number] {
  let v = 0, poids = 1;
  for (let i = p; i < o.length && i < p + 10; i++) {
    v += (o[i] & 0x7f) * poids;
    poids *= 128;
    if (o[i] < 0x80) return [v, i + 1];
  }
  throw new Error("ONNX : entier illisible");
}

/** Les champs d'un message, dans l'ordre du fichier. */
function* champs(o: Uint8Array, debut: number, fin: number): Generator<Champ> {
  let p = debut;
  while (p < fin) {
    const [cle, apres] = lireEntier(o, p);
    const fil = cle % 8, numero = Math.floor(cle / 8);
    let contenu = apres, suite: number;
    if (fil === 0) suite = lireEntier(o, apres)[1];
    else if (fil === 1) suite = apres + 8;
    else if (fil === 5) suite = apres + 4;
    else if (fil === 2) {
      const [longueur, c] = lireEntier(o, apres);
      contenu = c;
      suite = c + longueur;
    } else throw new Error("ONNX : champ illisible");
    if (numero === 0 || suite > fin) throw new Error("ONNX : fichier tronqué ou étranger");
    yield { numero, fil, debut: p, contenu, fin: suite };
    p = suite;
  }
}

const texte = (o: Uint8Array, c: Champ): string => decodeur.decode(o.subarray(c.contenu, c.fin));

function ecrireEntier(v: number): number[] {
  const s: number[] = [];
  while (v >= 128) { s.push((v % 128) + 128); v = Math.floor(v / 128); }
  s.push(v);
  return s;
}

const enTete = (numero: number, longueur: number): Uint8Array =>
  Uint8Array.from([...ecrireEntier(numero * 8 + 2), ...ecrireEntier(longueur)]);

/** Un champ de longueur variable, depuis des tranches. */
function champ(numero: number, tranches: readonly Uint8Array[]): Uint8Array[] {
  return [enTete(numero, tranches.reduce((s, t) => s + t.length, 0)), ...tranches];
}

/** La déclaration d'un tenseur : son nom, et son type quand il est connu. Sa forme n'est pas dite. */
function declaration(nom: string, type?: number): Uint8Array[] {
  const n = champ(1, [encodeur.encode(nom)]);
  return type === undefined ? n : [...n, ...champ(2, champ(1, [Uint8Array.from([8, type])]))];
}

interface Noeud { tranche: Uint8Array; entrees: string[]; sorties: string[] }

function lireNoeud(o: Uint8Array, c: Champ): Noeud {
  const n: Noeud = { tranche: o.subarray(c.debut, c.fin), entrees: [], sorties: [] };
  for (const f of champs(o, c.contenu, c.fin)) {
    if (f.numero === CHAMP.noeudEntree) n.entrees.push(texte(o, f));
    else if (f.numero === CHAMP.noeudSortie) n.sorties.push(texte(o, f));
    else if (f.numero === CHAMP.noeudAttribut) {
      for (const a of champs(o, f.contenu, f.fin)) {
        if (a.numero === CHAMP.attributGraphe || a.numero === CHAMP.attributGraphes) {
          throw new Error("ONNX : un nœud porte un sous-graphe, le modèle ne se coupe pas");
        }
      }
    }
  }
  return n;
}

function nomDuPoids(o: Uint8Array, c: Champ): string {
  for (const f of champs(o, c.contenu, c.fin)) if (f.numero === CHAMP.tenseurNom) return texte(o, f);
  return "";
}

function assembler(tranches: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const s = new Uint8Array(tranches.reduce((n, t) => n + t.length, 0));
  let p = 0;
  for (const t of tranches) { s.set(t, p); p += t.length; }
  return s;
}

/**
 * Les morceaux d'un modèle, chacun un fichier ONNX entier.
 *
 * Lève si une sortie demandée n'existe pas dans le modèle, ou si un morceau dépend d'une entrée du
 * modèle qu'il ne déclare pas : un modèle d'une autre version se dit, il ne rend pas un son faux.
 */
export function couperOnnx(o: Uint8Array, morceaux: readonly Morceau[]): Uint8Array<ArrayBuffer>[] {
  const autour: Uint8Array[] = [];
  let graphe: Champ | null = null;
  for (const c of champs(o, 0, o.length)) {
    if (c.numero === CHAMP.modeleGraphe && c.fil === 2) graphe = c;
    else autour.push(o.subarray(c.debut, c.fin));
  }
  if (!graphe) throw new Error("ONNX : aucun graphe");

  const noeuds: Noeud[] = [];
  const poids = new Map<string, Uint8Array>();
  let nom: Uint8Array[] = [];
  for (const c of champs(o, graphe.contenu, graphe.fin)) {
    if (c.numero === CHAMP.grapheNoeud) noeuds.push(lireNoeud(o, c));
    else if (c.numero === CHAMP.graphePoids) poids.set(nomDuPoids(o, c), o.subarray(c.debut, c.fin));
    else if (c.numero === CHAMP.grapheNom) nom = [o.subarray(c.debut, c.fin)];
    else if (c.numero === CHAMP.graphePoidsCreux) throw new Error("ONNX : poids creux, le modèle ne se coupe pas");
  }
  const producteur = new Map<string, number>();
  noeuds.forEach((n, i) => { for (const s of n.sorties) if (s) producteur.set(s, i); });

  return morceaux.map((m) => {
    const recus = new Set(m.entrees.map((e) => e.nom));
    const gardes = new Set<number>(), lus = new Set<string>();
    const pile = [...m.sorties];
    while (pile.length > 0) {
      const t = pile.pop() as string;
      if (t === "" || recus.has(t) || lus.has(t)) continue;
      lus.add(t);
      if (poids.has(t)) continue;
      const i = producteur.get(t);
      if (i === undefined) throw new Error(`ONNX : le tenseur « ${t} » manque au modèle`);
      if (gardes.has(i)) continue;
      gardes.add(i);
      pile.push(...noeuds[i].entrees);
    }
    const corps: Uint8Array[] = [
      ...noeuds.filter((_, i) => gardes.has(i)).map((n) => n.tranche),
      ...nom,
      ...[...poids].filter(([n]) => lus.has(n)).map(([, tranche]) => tranche),
      ...m.entrees.flatMap((e) => champ(CHAMP.grapheEntree, declaration(e.nom, e.type))),
      ...m.sorties.flatMap((s) => champ(CHAMP.grapheSortie, declaration(s))),
    ];
    return assembler([...autour, ...champ(CHAMP.modeleGraphe, corps)]);
  });
}

// audio/empreinte-de-corpus.ts — L'empreinte d'un corpus ou d'un modèle, sans en écrire le texte.
//
// POURQUOI. Le moteur compare ce qu'un nœud reçoit à ce qu'il avait reçu, et l'empreinte générique du cœur
// (`empreinteValeur`) écrit la valeur entière en une chaîne : chaque note, chaque champ. Un corpus de
// trois mille pièces de deux mille notes y ferait un demi-milliard de caractères, au-delà de ce qu'une
// chaîne peut contenir, dans le fil de la page et pour chaque nœud qui le lit. Et l'empreinte générique
// d'un tableau de nombres ne regarde que sa longueur : deux modèles appris passeraient pour le même.
//
// TOUT Y ENTRE, chaque champ et chaque nombre, comme dans l'empreinte générique : une valeur changée change
// l'empreinte. Seul le texte disparaît, remplacé par un hachage de soixante-quatre bits.
//
// CHAQUE OBJET N'EST LU QU'UNE FOIS. Une valeur posée sur un câble ne change plus : l'empreinte d'une
// séquence se garde, et un corpus décrit, réuni ou partagé ne relit pas ses notes.

const flottant = new Float64Array(1), entiers = new Uint32Array(flottant.buffer);
const connues = new WeakMap<object, readonly [number, number]>();

/** Deux hachages de trente-deux bits qui avancent ensemble. */
class Hachage {
  a = 0x811c9dc5;
  b = 0x9e3779b9;
  mot(x: number): void {
    this.a = Math.imul(this.a ^ x, 0x01000193);
    this.a ^= this.a >>> 15;
    this.b = Math.imul((this.b + x) | 0, 0x85ebca6b);
    this.b ^= this.b >>> 13;
  }
  nombre(x: number): void { flottant[0] = x; this.mot(entiers[0]); this.mot(entiers[1]); }
  texte(s: string): void { this.mot(s.length); for (let i = 0; i < s.length; i++) this.mot(s.charCodeAt(i)); }
  lire(): readonly [number, number] { return [this.a >>> 0, this.b >>> 0]; }
}

function hacher(v: unknown, h: Hachage): void {
  if (typeof v === "number") { h.mot(1); h.nombre(v); return; }
  if (typeof v === "string") { h.mot(2); h.texte(v); return; }
  if (v === null || typeof v !== "object") { h.mot(3); h.texte(String(v)); return; }
  const [a, b] = empreinteDObjet(v);
  h.mot(a);
  h.mot(b);
}

/** Un petit objet sans objet dedans, une note par exemple : le garder coûterait plus que le relire. */
const feuille = (o: object) => !Array.isArray(o) && !ArrayBuffer.isView(o) && Object.values(o).every((x) => x === null || typeof x !== "object");

function empreinteDObjet(o: object): readonly [number, number] {
  const connue = connues.get(o);
  if (connue) return connue;
  const h = new Hachage();
  if (o instanceof Float32Array) {
    const bits = new Uint32Array(o.buffer, o.byteOffset, o.length);
    h.mot(bits.length);
    for (let i = 0; i < bits.length; i++) h.mot(bits[i]);
  } else if (Array.isArray(o)) {
    h.mot(o.length);
    for (const x of o) hacher(x, h);
  } else {
    // LES CLÉS DANS L'ORDRE, pour que deux objets écrits dans un autre ordre aient la même empreinte.
    for (const k of Object.keys(o).sort()) { h.texte(k); hacher((o as Record<string, unknown>)[k], h); }
  }
  const lue = h.lire();
  if (!feuille(o)) connues.set(o, lue);
  return lue;
}

/** L'empreinte d'une valeur entière, en seize chiffres hexadécimaux. */
export function empreinteEntiere(v: object): string {
  return empreinteDObjet(v).map((x) => x.toString(16).padStart(8, "0")).join("");
}

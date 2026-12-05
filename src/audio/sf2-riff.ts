// audio/sf2-riff.ts — Les lectures élémentaires d'un fichier RIFF : un entier, un code de quatre lettres, un
// nom, et la recherche d'un chunk ou d'une liste.
//
// SORTIES DE `soundfont.ts` LE 2026-12-05, telles quelles, quand la lecture du `sm24` l'a fait passer la
// norme de quatre cents lignes de code. L'analyseur les emploie toutes ; elles ne savent rien du SoundFont.

export function lireUint8(v: DataView, pos: number): number {
  return v.getUint8(pos);
}

export function lireUint16(v: DataView, pos: number): number {
  return v.getUint16(pos, true);
}

export function lireUint32(v: DataView, pos: number): number {
  return v.getUint32(pos, true);
}

export function lireInt8(v: DataView, pos: number): number {
  return v.getInt8(pos);
}

export function lireQuatreCc(v: DataView, pos: number): string {
  return String.fromCharCode(v.getUint8(pos), v.getUint8(pos + 1), v.getUint8(pos + 2), v.getUint8(pos + 3));
}

export function lireChaine(v: DataView, pos: number, taille: number): string {
  let s = "";
  for (let i = 0; i < taille; i++) {
    const c = v.getUint8(pos + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

export function chercherSousChunk(v: DataView, pos: number, limite: number, id: string): { pos: number; taille: number } | null {
  let p = pos;
  while (p + 8 <= limite) {
    const cc = lireQuatreCc(v, p);
    const taille = lireUint32(v, p + 4);
    if (taille > limite - p - 8) break;
    if (cc === id) return { pos: p + 8, taille };
    p += 8 + taille + (taille % 2);
  }
  return null;
}

export function chercherList(v: DataView, pos: number, limite: number, id: string): { pos: number; taille: number } | null {
  let p = pos;
  while (p + 12 <= limite) {
    const cc = lireQuatreCc(v, p);
    const taille = lireUint32(v, p + 4);
    if (taille > limite - p - 8) break;
    if (cc === "LIST") {
      const type = lireQuatreCc(v, p + 8);
      if (type === id) return { pos: p + 12, taille: taille - 4 };
    }
    p += 8 + taille + (taille % 2);
  }
  return null;
}

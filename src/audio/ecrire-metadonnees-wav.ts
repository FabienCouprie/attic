// audio/ecrire-metadonnees-wav.ts — Réécrire les blocs de métadonnées d'un WAV sans son audio.
//
// L'AUDIO N'EST JAMAIS TOUCHÉ : les blocs RIFF sont relus tels quels, seuls `LIST/INFO`, `bext` et
// le bloc `id3 ` (qui porte aussi la pochette) sont modifiés ou ajoutés. Les blocs `fmt `, `data`,
// `iXML`, `fact` et tout bloc inconnu sont recopiés à l'identique, dans leur ordre. Le seul champ
// global réécrit est la taille RIFF, qui change avec la taille des blocs de métadonnées.

import { CHAMPS_PAR_CLE } from "./metadonnees-champs";
import { ErreurMetadonnees } from "./metadonnees-fichier";
import { ecrireBlocId3Wav } from "./ecrire-metadonnees-id3";

const enc = new TextEncoder();
const ascii = (o: Uint8Array, p: number, n: number): string => {
  let s = "";
  for (let i = p; i < p + n && i < o.length; i++) s += String.fromCharCode(o[i]);
  return s;
};
const vueDe = (o: Uint8Array) => new DataView(o.buffer, o.byteOffset, o.byteLength);

interface BlocRiff { id: string; donnees: Uint8Array }

function assembler(blocs: readonly BlocRiff[]): Uint8Array {
  let total = 12;
  for (const b of blocs) total += 8 + b.donnees.length + (b.donnees.length % 2);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  out.set(enc.encode("RIFF"), 0);
  v.setUint32(4, total - 8, true);
  out.set(enc.encode("WAVE"), 8);
  let p = 12;
  for (const b of blocs) {
    for (let i = 0; i < 4; i++) out[p + i] = b.id.charCodeAt(i);
    v.setUint32(p + 4, b.donnees.length, true);
    out.set(b.donnees, p + 8);
    p += 8 + b.donnees.length + (b.donnees.length % 2);
  }
  return out;
}

function lireBlocs(octets: Uint8Array): BlocRiff[] {
  if (octets.length < 12 || ascii(octets, 0, 4) !== "RIFF" || ascii(octets, 8, 4) !== "WAVE") {
    throw new ErreurMetadonnees("wav", "entete");
  }
  const v = vueDe(octets);
  const blocs: BlocRiff[] = [];
  let p = 12;
  while (p + 8 <= octets.length) {
    const id = ascii(octets, p, 4);
    const taille = v.getUint32(p + 4, true);
    const debut = p + 8;
    const fin = debut + taille;
    if (fin > octets.length) throw new ErreurMetadonnees("wav", "tronque");
    blocs.push({ id, donnees: octets.subarray(debut, fin) });
    p = fin + (taille % 2);
    if (p > octets.length) throw new ErreurMetadonnees("wav", "tronque");
  }
  return blocs;
}

// ── LIST/INFO ────────────────────────────────────────────────────────────────────────────────

const INFO_VERS_CLE: Record<string, string> = {
  INAM: "titre", IART: "artiste", IPRD: "album", ICRD: "annee", IGNR: "genre",
  ICMT: "commentaire", ISFT: "logiciel", ICOP: "copyright", ITRK: "piste", IPRT: "piste",
  IMUS: "compositeur", IENG: "ingenieur", ISBJ: "sujet", IKEY: "motsCles",
};

function lireSousBlocs(donnees: Uint8Array): BlocRiff[] {
  if (donnees.length < 4 || ascii(donnees, 0, 4) !== "INFO") return [];
  const v = vueDe(donnees);
  const blocs: BlocRiff[] = [];
  let p = 4;
  while (p + 8 <= donnees.length) {
    const id = ascii(donnees, p, 4);
    const taille = v.getUint32(p + 4, true);
    const debut = p + 8;
    const fin = debut + taille;
    if (fin > donnees.length) break;
    blocs.push({ id, donnees: donnees.subarray(debut, fin) });
    p = fin + (taille % 2);
  }
  return blocs;
}

function valeurInfo(texte: string): Uint8Array {
  const octets = enc.encode(texte);
  const out = new Uint8Array(octets.length + 1);
  out.set(octets);
  return out;
}

function assemblerInfo(sous: readonly BlocRiff[], mises: ReadonlyMap<string, string>): Uint8Array {
  const morceaux: BlocRiff[] = [];
  const emis = new Set<string>();
  const idDeCle = (cle: string): string => CHAMPS_PAR_CLE.get(cle)?.info ?? "";
  const ajouter = (id: string, valeur: string) => {
    morceaux.push({ id, donnees: valeurInfo(valeur) });
  };
  for (const b of sous) {
    const cle = INFO_VERS_CLE[b.id];
    if (cle && mises.has(cle)) {
      if (!emis.has(cle)) {
        const id = idDeCle(cle);
        if (id) ajouter(id, mises.get(cle)!);
        emis.add(cle);
      }
      continue;
    }
    morceaux.push(b);
  }
  for (const [cle, valeur] of mises) {
    if (emis.has(cle)) continue;
    const id = idDeCle(cle);
    if (id) ajouter(id, valeur);
  }
  const taille = 4 + morceaux.reduce((n, b) => n + 8 + b.donnees.length + (b.donnees.length % 2), 0);
  const out = new Uint8Array(taille);
  out.set(enc.encode("INFO"), 0);
  const v = new DataView(out.buffer);
  let p = 4;
  for (const b of morceaux) {
    for (let i = 0; i < 4; i++) out[p + i] = b.id.charCodeAt(i);
    v.setUint32(p + 4, b.donnees.length, true);
    out.set(b.donnees, p + 8);
    p += 8 + b.donnees.length + (b.donnees.length % 2);
  }
  return out;
}

// ── bext ─────────────────────────────────────────────────────────────────────────────────────

const BEXT_FIXE = 602;
const CHAMPS_BEXT: Record<string, [number, number]> = {
  description: [0, 256], origine: [256, 32], referenceOrigine: [288, 32],
  dateOrigine: [320, 10], heureOrigine: [330, 8],
};

function ecrireChampBext(bloc: Uint8Array, décalage: number, longueur: number, valeur: string): void {
  for (let i = 0; i < longueur; i++) bloc[décalage + i] = 0;
  for (let i = 0; i < Math.min(valeur.length, longueur); i++) {
    bloc[décalage + i] = valeur.charCodeAt(i) & 0x7f;
  }
}

function modifierBext(existant: Uint8Array | null, mises: ReadonlyMap<string, string>): Uint8Array {
  const histo = mises.get("historique");
  const taille = histo !== undefined
    ? BEXT_FIXE + histo.length
    : Math.max(BEXT_FIXE, existant?.length ?? 0);
  const out = new Uint8Array(taille);
  if (existant) out.set(existant.subarray(0, Math.min(existant.length, taille)), 0);
  // Un bext neuf est en version 1, comme celui qu'écrit `blocBext`.
  if (!existant) new DataView(out.buffer).setUint16(346, 1, true);
  for (const [champ, [décalage, longueur]] of Object.entries(CHAMPS_BEXT)) {
    const valeur = mises.get(champ);
    if (valeur !== undefined) ecrireChampBext(out, décalage, longueur, valeur);
  }
  if (histo !== undefined) {
    for (let i = 0; i < histo.length; i++) out[BEXT_FIXE + i] = histo.charCodeAt(i) & 0x7f;
  }
  return out;
}

// ── Orchestration d'un WAV ───────────────────────────────────────────────────────────────────

function repartir(champs: ReadonlyMap<string, string>): {
  info: Map<string, string>; bext: Map<string, string>; id3: Map<string, string>;
} {
  const info = new Map<string, string>(), bext = new Map<string, string>(), id3 = new Map<string, string>();
  for (const [cle, valeur] of champs) {
    const c = CHAMPS_PAR_CLE.get(cle);
    if (!c) continue;
    if (c.info) info.set(cle, valeur);
    if (c.bext) bext.set(c.bext, valeur);
    if (c.id3) id3.set(cle, valeur);
  }
  return { info, bext, id3 };
}

/** Écrit les métadonnées textuelles dans un WAV et rend le WAV entier, audio compris. */
export function ecrireMetadonneesWav(
  octets: Uint8Array, champs: ReadonlyMap<string, string>,
): Uint8Array {
  const blocs = lireBlocs(octets);
  const { info, bext, id3 } = repartir(champs);
  let infoFaite = false, bextFait = false, id3Fait = false;
  let apresFmt = -1;
  const resultat: BlocRiff[] = [];
  for (const b of blocs) {
    if (b.id === "LIST" && info.size > 0 && !infoFaite
      && b.donnees.length >= 4 && ascii(b.donnees, 0, 4) === "INFO") {
      resultat.push({ id: "LIST", donnees: assemblerInfo(lireSousBlocs(b.donnees), info) });
      infoFaite = true;
    } else if (b.id === "bext" && bext.size > 0 && !bextFait) {
      resultat.push({ id: "bext", donnees: modifierBext(b.donnees, bext) });
      bextFait = true;
    } else if ((b.id === "id3 " || b.id === "ID3 ") && id3.size > 0 && !id3Fait) {
      resultat.push({ id: b.id, donnees: ecrireBlocId3Wav(b.donnees, id3) });
      id3Fait = true;
    } else {
      resultat.push(b);
    }
    if (b.id === "fmt " && apresFmt < 0) apresFmt = resultat.length;
  }
  if (info.size > 0 && !infoFaite) resultat.push({ id: "LIST", donnees: assemblerInfo([], info) });
  if (id3.size > 0 && !id3Fait) resultat.push({ id: "id3 ", donnees: ecrireBlocId3Wav(null, id3) });
  if (bext.size > 0 && !bextFait) {
    const nouveau: BlocRiff = { id: "bext", donnees: modifierBext(null, bext) };
    if (apresFmt >= 0) resultat.splice(apresFmt, 0, nouveau);
    else resultat.push(nouveau);
  }
  return assembler(resultat);
}

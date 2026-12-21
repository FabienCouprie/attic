// audio/text2midi-style.ts — Un style appris sur un corpus, ajouté à chaque pas aux logits de text2midi.
//
// LA VOIE 1 DU CHANTIER, décidée par Fabien le 2026-12-05 : apprendre sur un corpus, comme « Apprendre
// sur un corpus », sans toucher au réseau. Le corpus est écrit en jetons REMI par l'encodeur de miditok
// refait (`text2midi-encodage.ts`), et un modèle de suites y compte ce qui suit quoi. À chaque pas, le
// logarithme de sa probabilité, multiplié par un poids, s'ajoute aux logits du modèle : c'est la fusion
// superficielle (« shallow fusion ») des modèles de langue en reconnaissance de la parole.
//
// LE MODÈLE EST UN N-GRAMME À LISSAGE DE WITTEN-BELL, interpolé de l'ordre 1 à l'ordre choisi, sur une
// VUE des jetons, et non sur les jetons eux-mêmes :
//   — une hauteur devient l'intervalle depuis la dernière hauteur du même instrument (`Intervalle_+4`),
//     si bien que le style ne dépend pas de la tonalité du corpus, et qu'un corpus en do vaut en mi ;
//   — un instrument devient « Programme » (ou « Batterie »), un tempo « Tempo », une mesure « Mesure » :
//     le style dit QUAND un instrument joue, un tempo change ou une mesure s'écrit, mais ni lequel ni
//     à quelle valeur, que les champs du nœud et le modèle gardent ;
//   — le reste (barre, position, vélocité, durée, frappe de batterie, fin) reste tel quel : la position
//     dans la mesure porte les temps forts, la durée le rythme.
// Un symbole jamais vu garde une probabilité, celle du niveau zéro (uniforme), et rien n'est interdit :
// les interdits sont l'affaire des contraintes, qui passent après.
//
// L'OCTAVE (option `registre`) : sans elle, la vue ne sait rien du registre ; la première hauteur est
// libre et les intervalles gardent où l'on est. Mesuré sur les chorals de Bach (2026-12-05) : une
// composition sur trois restait dans l'aigu sans elle, aucune avec ; avec le modèle, 1,103 bit par
// jeton avec elle contre 1,117 sans, sur des chorals écartés de l'apprentissage. L'ordre 8 y est le
// meilleur : 1,26 bit par symbole contre 1,30 à l'ordre 6 et 1,27 à l'ordre 12.

import { encoderRemi } from "./text2midi-encodage";
import { mesuresDuTokeniseur } from "./text2midi-remi";
import type { Sequence } from "./sequence";
import type { Cellule, ModeleDeStyle } from "./text2midi-style-valeur";
import { float32Depuis } from "./boucle-de-tableau";

// La forme du style vit à part, sans import, pour l'union des valeurs : voir `text2midi-style-valeur.ts`.
export { estStyleAppris, type ModeleDeStyle } from "./text2midi-style-valeur";

export const ORDRE_DU_STYLE = 8;

/** Ce que la vue retient de la suite déjà lue : l'instrument courant et la dernière hauteur de chacun. */
interface EtatDeVue { programme: string; dernieres: Map<string, number>; registre: boolean }
const etatNeuf = (registre = false): EtatDeVue => ({ programme: "0", dernieres: new Map(), registre });

const famille = (nom: string) => nom.slice(0, nom.indexOf("_"));
const valeur = (nom: string) => nom.slice(nom.indexOf("_") + 1);

/** Le symbole d'un jeton dans la vue du style, après la suite que l'état résume. */
export function symboleDe(nom: string, etat: EtatDeVue): string {
  switch (famille(nom)) {
    case "Program": return valeur(nom) === "-1" ? "Batterie" : "Programme";
    case "Tempo": return "Tempo";
    case "TimeSig": return "Mesure";
    case "Pitch": {
      const avant = etat.dernieres.get(etat.programme);
      const ecart = Number(valeur(nom)) - (avant ?? 0);
      const octave = etat.registre ? `@${Math.floor(Number(valeur(nom)) / 12)}` : "";
      return (avant === undefined ? "Hauteur" : `Intervalle_${ecart >= 0 ? "+" : ""}${ecart}`) + octave;
    }
    default: return nom;
  }
}

function avancer(nom: string, etat: EtatDeVue): void {
  const f = famille(nom);
  if (f === "Program") etat.programme = valeur(nom);
  else if (f === "Pitch") etat.dernieres.set(etat.programme, Number(valeur(nom)));
}

/** La vue d'une suite entière, `BOS` en tête : ce que le style compte. */
export function vueDe(noms: readonly string[], registre = false): string[] {
  const etat = etatNeuf(registre);
  return noms.map((n) => { const s = symboleDe(n, etat); avancer(n, etat); return s; });
}

/** Un style qui n'a encore rien appris. */
export function nouveauStyle(ordre = ORDRE_DU_STYLE, registre = false): ModeleDeStyle {
  return { format: "attic-style-text2midi", version: 1, ordre, registre, symboles: [], index: new Map(),
    tables: Array.from({ length: ordre }, () => new Map<string, Cellule>()), suites: 0, jetons: 0 };
}

/**
 * Ajoute une suite de jetons (par leur nom, sans `BOS` ni `EOS`) à ce que le style a appris.
 *
 * LA CLÉ D'UN CONTEXTE SE CONSTRUIT DE PROCHE EN PROCHE, celle de k symboles devant celle de k − 1 :
 * découper et joindre chaque contexte prenait 1,2 s sur les 361 chorals livrés, à l'ordre 8, contre
 * 0,85 s ainsi, pour les mêmes 119 355 contextes.
 */
export function ajouterAuStyle(m: ModeleDeStyle, suite: readonly string[]): void {
  const id = (s: string) => {
    let i = m.index.get(s);
    if (i === undefined) { m.index.set(s, (i = m.symboles.length)); m.symboles.push(s); }
    return i;
  };
  const vue = vueDe(["BOS_None", ...suite, "EOS_None"], m.registre).map(id);
  for (let i = 1; i < vue.length; i++) {
    let cle = "";
    for (let k = 0; k < m.ordre && k <= i; k++) {
      if (k > 0) cle = k === 1 ? String(vue[i - 1]) : `${vue[i - k]},${cle}`;
      let c = m.tables[k].get(cle);
      if (!c) m.tables[k].set(cle, (c = { comptes: new Map(), total: 0 }));
      c.comptes.set(vue[i], (c.comptes.get(vue[i]) ?? 0) + 1);
      c.total += 1;
    }
  }
  m.suites += 1;
  m.jetons += suite.length;
}

/** Apprend un style sur des suites de jetons (par leur nom, sans `BOS` ni `EOS`). */
export function apprendreStyle(suites: readonly (readonly string[])[], ordre = ORDRE_DU_STYLE, registre = false): ModeleDeStyle {
  const m = nouveauStyle(ordre, registre);
  for (const suite of suites) ajouterAuStyle(m, suite);
  return m;
}

/** Les probabilités de symboles candidats (−1 : jamais vu) après un contexte de symboles. */
export function loiDuStyle(m: ModeleDeStyle, contexte: readonly number[], candidats: readonly number[]): Float64Array {
  const p = new Float64Array(candidats.length).fill(1 / (m.symboles.length + 1));
  for (let k = 0; k < m.ordre && k <= contexte.length; k++) {
    const c = m.tables[k].get(contexte.slice(contexte.length - k).join(","));
    if (!c) break;
    const types = c.comptes.size;
    for (let i = 0; i < candidats.length; i++) {
      p[i] = ((c.comptes.get(candidats[i]) ?? 0) + types * p[i]) / (c.total + types);
    }
  }
  return p;
}

/**
 * Le suivi d'une composition : rappelé avec la suite écrite (ids, `BOS` en tête), il rend le
 * logarithme de la probabilité que le style donne à chaque jeton du vocabulaire comme suivant.
 */
export function suivreLeStyle(m: ModeleDeStyle, noms: readonly string[]): (jetons: readonly number[]) => Float32Array {
  const ids = m.index;
  let etat = etatNeuf(m.registre);
  let vue: number[] = [];
  let lus = 0;
  return (jetons) => {
    if (jetons.length < lus) { etat = etatNeuf(m.registre); vue = []; lus = 0; }
    for (; lus < jetons.length; lus++) {
      const n = noms[jetons[lus]];
      vue.push(ids.get(symboleDe(n, etat)) ?? -1);
      avancer(n, etat);
    }
    const parJeton = noms.map((n) => ids.get(symboleDe(n, etat)) ?? -1);
    const distincts = [...new Set(parJeton)];
    const p = loiDuStyle(m, vue.slice(Math.max(0, vue.length - m.ordre + 1)), distincts);
    const logDe = new Map(distincts.map((s, i) => [s, Math.log(p[i])]));
    return float32Depuis(parJeton, (s) => logDe.get(s)!);
  };
}

/** L'orientation d'une composition par un style, à ce poids : `OptionsComposition.orienter`. */
export function orienterParStyle(m: ModeleDeStyle, noms: readonly string[], poids: number) {
  const suivre = suivreLeStyle(m, noms);
  return (logits: Float32Array, jetons: readonly number[]) => {
    const l = suivre(jetons);
    for (let i = 0; i < logits.length; i++) logits[i] += poids * l[i];
  };
}

/** Une mesure écrite « n/d » (la première d'une liste) prise par le tokeniseur : x/2 devient 2x/4. */
function mesureDe(texte: string | undefined): [number, number] {
  const [n, d] = (texte ?? "4/4").split(",")[0].trim().split("/").map(Number);
  if (!(n > 0 && d > 0)) return [4, 4];
  return d === 2 ? [n * 2, 4] : [n, d];
}

/**
 * La mesure que `jetonsDeSequence` écrira pour ce texte : la première d'une liste, x/2 en 2x/4, et
 * 4/4 pour une mesure que le tokeniseur ne sait pas écrire, comme miditok.
 */
export function mesureEcrite(texte: string | undefined): string {
  const [n, d] = mesureDe(texte);
  return mesuresDuTokeniseur().includes(`${n}/${d}`) ? `${n}/${d}` : "4/4";
}

/**
 * Les jetons d'une séquence d'un corpus, sous un instrument : une seule piste, les notes triées par
 * attaque puis par hauteur (l'ordre qu'un fichier MIDI relu par symusic donne), au tempo de la
 * séquence, sous une seule mesure (`mesureEcrite`).
 */
export function jetonsDeSequence(seq: Sequence, o: { programme: number; mesure?: string }): string[] {
  const bpm = seq.tempo ?? 120;
  const tic = (s: number) => Math.round(((s * bpm) / 60) * 480);
  const notes = seq.notes.filter((n) => n.fin > n.debut).map((n) => ({
    debut: tic(n.debut), duree: Math.max(1, tic(n.fin) - tic(n.debut)),
    hauteur: Math.round(n.note), velocite: Math.min(127, Math.max(1, Math.round(n.velocite))),
  })).sort((a, b) => a.debut - b.debut || a.hauteur - b.hauteur);
  const [numerateur, denominateur] = mesureDe(o.mesure);
  return encoderRemi({
    ticsParNoire: 480,
    pistes: [{ programme: o.programme, batterie: false, notes }],
    tempos: [{ tic: 0, bpm }],
    mesures: [{ tic: 0, numerateur, denominateur }],
  });
}

// audio/compositeur-grille.ts — Lire la grille de vocabulaire du compositeur : des mots, et les réglages
// qu'ils posent sur les nœuds SoundHelix.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 1, plan validé par Fabien le 2026-11-28. Ses décisions :
// la grille est un TEXTE dans un réglage du nœud, une ligne par entrée, modifiable à la main (a) ; la
// phrase se lit par la grille seule, sans modèle de langue, et la même phrase donne le même morceau (b).
//
// LA GRAMMAIRE, ligne par ligne :
//   # un commentaire
//   [section]                        range les entrées qui suivent ; reprise dans la Lecture
//   mot | synonyme | synonym => cible.Réglage=valeur ; autre=valeur
//   => cible.Réglage=valeur          sans mot : seulement sous [toujours], posé avant toute phrase
//   [bloc nom]                       des lignes brutes jusqu'au prochain [ ; une valeur @nom les cite
// Une affectation se coupe au DERNIER point avant le signe = : la cible est ce qui le précède,
// `harmonie.Temps par mesure`, `batterie.roulement.Mode`, `{voix}.Instrument`. Sans point, elle est
// globale : `voix=melodie` dit qu'un mot nomme un rôle, `liaison=efface` qu'il relie deux propositions.
// Un mot peut porter deux cases : {n} prend un nombre entier, {note} un nom de note, do à si ou c à b,
// suivi de #, b, dièse, bémol, sharp ou flat ; la valeur reçoit le nombre, ou la classe de hauteur de
// 0 (do) à 11 (si).
//
// LE PLIAGE. Mots et cibles se comparent sans accents ni casse, « ’ ' - » valant une espace dans les
// mots ; les valeurs restent telles qu'écrites, puisqu'un motif de SoundHelix distingue la casse.

/** Une faute de grille, dite en français et en anglais, avec le numéro de sa ligne. */
export class FauteGrille extends Error {
  readonly en: string;
  readonly ligne: number;
  constructor(ligne: number, message: string, en: string) {
    super(`ligne ${ligne} : ${message}`);
    this.en = `line ${ligne}: ${en}`;
    this.ligne = ligne;
  }
}

/** Une affectation telle que la grille l'écrit, ses cases non encore remplies. */
export interface AffectationEcrite {
  /** La cible pliée, `null` pour une affectation globale. Une cible anglaise devient française. */
  cible: string | null;
  /** Le réglage tel qu'écrit, accents et casse gardés. */
  reglage: string;
  /** La valeur telle qu'écrite ; `@nom` y est déjà remplacé par le bloc. */
  valeur: string;
}

/** Une case d'un mot : un nombre ou un nom de note. */
export type Case = "n" | "note";

/** Un mot de la grille : ses jetons pliés, une case tenant la place d'un jeton. */
export type Motif = (string | { case: Case })[];

/** Une entrée : ses mots, ses affectations, la section et la ligne où elle est écrite. */
export interface EntreeGrille {
  motifs: Motif[];
  affectations: AffectationEcrite[];
  section: string;
  ligne: number;
}

/** Une grille lue. */
export interface Grille {
  /** Les entrées à mots, dans l'ordre de la grille : à longueur égale, la plus haute l'emporte. */
  entrees: EntreeGrille[];
  /** Les affectations de [toujours], dans l'ordre. */
  toujours: (AffectationEcrite & { ligne: number })[];
  /** Les rôles que la grille déclare, par `voix=`. */
  roles: string[];
}

/** Ce que vaut une liaison : effacée, ouvrant la proposition suivante, ou la coupant. */
export const LIAISONS = ["efface", "ouvre", "coupe"] as const;

/** Les cibles fixes, et leur nom anglais. */
const CIBLES_FIXES: Record<string, string> = {
  harmonie: "harmonie", harmony: "harmonie", matrice: "matrice", matrix: "matrice",
  melange: "melange", mixer: "melange", groove: "groove", ecoute: "ecoute", listening: "ecoute",
};

/** Sans accents ni casse. */
export function plierCle(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Le pliage des mots : sans accents ni casse, « ’ ' - » valant une espace. */
export function plier(s: string): string {
  return plierCle(s.replace(/[’'-]/g, " "));
}

/** Les jetons pliés d'un bout de phrase. */
export function jetons(s: string): string[] {
  const p = plier(s);
  return p === "" ? [] : p.split(" ");
}

const NOTES_FR: Record<string, number> = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
const NOTES_EN: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ALTERATIONS: Record<string, number> = { diese: 1, sharp: 1, bemol: -1, flat: -1 };

/** Un nom de note sur un jeton, et son altération collée : la classe de hauteur, ou null. */
function noteSeule(j: string): number | null {
  for (const table of [NOTES_FR, NOTES_EN]) {
    if (j in table) return table[j];
    const base = j.slice(0, -1), alt = j.slice(-1);
    if (base in table && (alt === "#" || alt === "b")) return (table[base] + (alt === "#" ? 1 : 11)) % 12;
  }
  return null;
}

/**
 * Les façons dont une case prend des jetons depuis `i` : sa longueur et sa valeur. Une note peut en
 * prendre deux, « do dièse » ; la correspondance la plus longue choisit.
 */
export function lireCase(c: Case, t: readonly string[], i: number): { longueur: number; valeur: string }[] {
  const j = t[i];
  if (j === undefined) return [];
  if (c === "n") return /^\d+$/.test(j) ? [{ longueur: 1, valeur: String(Number(j)) }] : [];
  const h = noteSeule(j);
  if (h === null) return [];
  const out = [{ longueur: 1, valeur: String(h) }];
  // UNE ALTÉRATION EN TOUTES LETTRES ne suit qu'une note nue : « sib bémol » n'est pas un la.
  const nue = j in NOTES_FR || j in NOTES_EN;
  const alt = t[i + 1] !== undefined ? ALTERATIONS[t[i + 1]] : undefined;
  if (nue && alt !== undefined) out.push({ longueur: 2, valeur: String((h + alt + 12) % 12) });
  return out;
}

/** Un mot de la grille, en jetons et en cases. */
function lireMotif(texte: string, ligne: number): Motif {
  return jetons(texte).map((j) => {
    const m = /^\{(\w+)\}$/.exec(j);
    if (!m) {
      if (j.includes("{") || j.includes("}")) throw new FauteGrille(ligne, `case mal écrite : « ${j} »`, `badly written slot: « ${j} »`);
      return j;
    }
    if (m[1] === "n" || m[1] === "note") return { case: m[1] as Case };
    throw new FauteGrille(ligne, `case inconnue : « {${m[1]}} » ; il n'y a que {n} et {note}`,
      `unknown slot: « {${m[1]}} »; there are only {n} and {note}`);
  });
}

/** Une affectation écrite, coupée au dernier point avant le signe =. */
function lireAffectation(texte: string, ligne: number, blocs: Map<string, string>): AffectationEcrite {
  const egal = texte.indexOf("=");
  const gauche = (egal < 0 ? texte : texte.slice(0, egal)).trim();
  let valeur = egal < 0 ? "oui" : texte.slice(egal + 1).trim();
  const point = gauche.lastIndexOf(".");
  const cible = point < 0 ? null : plierCle(gauche.slice(0, point));
  const reglage = (point < 0 ? gauche : gauche.slice(point + 1)).trim();
  if (reglage === "" || cible === "") {
    throw new FauteGrille(ligne, `affectation sans cible ou sans réglage : « ${texte.trim()} »`,
      `assignment without a target or a setting: « ${texte.trim()} »`);
  }
  if (valeur.startsWith("@")) {
    const bloc = blocs.get(plierCle(valeur.slice(1)));
    if (bloc === undefined) throw new FauteGrille(ligne, `bloc inconnu : « ${valeur} »`, `unknown block: « ${valeur} »`);
    valeur = bloc;
  }
  return { cible: cible === null ? null : (CIBLES_FIXES[cible.split(".")[0]] !== undefined
    ? [CIBLES_FIXES[cible.split(".")[0]], ...cible.split(".").slice(1)].join(".") : cible), reglage, valeur };
}

/** Les cases qu'un texte cite, {n} et {note}. */
const casesCitees = (s: string) => new Set([...s.matchAll(/\{(n|note)\}/g)].map((m) => m[1]));

/** Une section qui commence un bloc : « bloc nom » ou « block name ». */
const NOM_DE_BLOC = /^(?:bloc|block)\s+(.+)$/;

/**
 * Lit une grille. Une ligne fautive arrête la lecture et dit son numéro : une grille à moitié lue
 * bâtirait un morceau que la phrase ne décrit pas.
 */
export function lireGrille(texte: string): Grille {
  const lignes = texte.split(/\r?\n/);
  // LES BLOCS D'ABORD : une valeur @nom peut citer un bloc écrit plus bas.
  const blocs = new Map<string, string>();
  for (let i = 0, bloc: string | null = null, corps: string[] = []; i <= lignes.length; i++) {
    const l = lignes[i];
    const titre = l === undefined ? null : /^\s*\[(.*)\]\s*$/.exec(l);
    if (l === undefined || titre) {
      if (bloc !== null) blocs.set(bloc, corps.join("\n").replace(/\s+$/, ""));
      const m = titre ? NOM_DE_BLOC.exec(plierCle(titre[1])) : null;
      bloc = m ? m[1] : null;
      corps = [];
    } else if (bloc !== null && (corps.length > 0 || l.trim() !== "")) {
      corps.push(l.replace(/\s+$/, ""));
    }
  }

  const entrees: EntreeGrille[] = [];
  const toujours: (AffectationEcrite & { ligne: number })[] = [];
  let section = "";
  let dansUnBloc = false;
  lignes.forEach((brute, k) => {
    const ligne = k + 1;
    const l = brute.trim();
    const titre = /^\[(.*)\]$/.exec(l);
    if (titre) {
      section = titre[1].trim();
      dansUnBloc = NOM_DE_BLOC.test(plierCle(section));
      return;
    }
    if (dansUnBloc || l === "" || l.startsWith("#")) return;
    const fleche = l.indexOf("=>");
    if (fleche < 0) throw new FauteGrille(ligne, `il manque « => » entre les mots et les réglages`, `« => » is missing between the words and the settings`);
    const mots = l.slice(0, fleche).trim();
    const droite = l.slice(fleche + 2).trim();
    const affectations = droite === "" ? [] : droite.split(";").map((a) => a.trim()).filter((a) => a !== "")
      .map((a) => lireAffectation(a, ligne, blocs));
    const estToujours = ["toujours", "always"].includes(plierCle(section));
    if (mots === "") {
      if (!estToujours) throw new FauteGrille(ligne, `une ligne sans mot n'est permise que sous [toujours]`, `a line without words is only allowed under [always]`);
      for (const a of affectations) {
        if (a.cible?.split(".")[0] === "{voix}") throw new FauteGrille(ligne, `{voix} n'a pas de sens sous [toujours]`, `{voix} has no meaning under [always]`);
        if (casesCitees(a.valeur).size > 0) throw new FauteGrille(ligne, `une ligne sans mot n'a pas de case à citer`, `a line without words has no slot to cite`);
        toujours.push({ ...a, ligne });
      }
      return;
    }
    const textes = mots.split("|").map((m) => m.trim());
    if (textes.some((m) => m === "")) throw new FauteGrille(ligne, `un mot vide entre deux barres`, `an empty word between two bars`);
    const motifs = textes.map((m) => lireMotif(m, ligne));
    for (const a of affectations) {
      for (const c of casesCitees(a.valeur)) {
        if (!motifs.every((m) => m.some((j) => typeof j !== "string" && j.case === c))) {
          throw new FauteGrille(ligne, `la valeur cite {${c}}, que l'un des mots n'a pas`, `the value cites {${c}}, which one of the words lacks`);
        }
      }
      if (a.cible === null && plierCle(a.reglage) === "liaison" && !(LIAISONS as readonly string[]).includes(plierCle(a.valeur))) {
        throw new FauteGrille(ligne, `liaison inconnue : « ${a.valeur} » ; efface, ouvre ou coupe`, `unknown link: « ${a.valeur} »; efface, ouvre or coupe`);
      }
    }
    entrees.push({ motifs, affectations, section, ligne });
  });

  const roles = [...new Set(entrees.flatMap((e) => e.affectations)
    .filter((a) => a.cible === null && plierCle(a.reglage) === "voix").map((a) => plierCle(a.valeur)))];
  // LES CIBLES SE VÉRIFIENT À LA LECTURE : une faute de frappe dans un nom de rôle ne doit pas se
  // découvrir au graphe, sans numéro de ligne.
  const connues = new Set([...Object.values(CIBLES_FIXES), ...roles, "{voix}"]);
  for (const a of [...toujours, ...entrees.flatMap((e) => e.affectations.map((x) => ({ ...x, ligne: e.ligne })))]) {
    const tete = a.cible?.split(".")[0];
    if (tete !== undefined && !connues.has(tete)) {
      throw new FauteGrille(a.ligne, `cible inconnue : « ${tete} » ; un rôle se déclare par voix=`,
        `unknown target: « ${tete} »; a role is declared with voix=`);
    }
  }
  return { entrees, toujours, roles };
}

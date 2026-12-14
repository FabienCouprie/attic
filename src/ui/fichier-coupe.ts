// ui/fichier-coupe.ts — Un fichier de projet coupé ou abîmé sur le disque (D66-A et D67-A, décisions de
// Fabien du 2026-12-14).
//
// ═══ MESURÉ DANS ELECTRON 43 LE 2026-12-14, SUR UN PROFIL JETABLE ═══
//
// Un fichier coupé reste possible malgré l'écriture sûre de D18-A : son repli écrit en place quand un
// autre programme tient le fichier, la version 5.1.3 écrit en place, une clé se retire pendant
// l'écriture. P1.json enregistré, Attic quitté, puis le fichier coupé au milieu d'un nœud :
// - À LA RELANCE, la fenêtre « P1.json » montrait le graphe de la séance, sans un mot. Sans geste, rien
//   ne s'écrivait, ni au battement ni à la sortie : le fichier restait coupé. Après un geste, l'avis de
//   D20-A disait le fichier « changé dans une autre fenêtre, ou par un autre programme », une cause
//   fausse.
// - À L'OUVERTURE d'un fichier coupé, et à « Recharger le fichier » sur lui, l'alerte disait « ce n'est
//   pas un workflow Attic », alors que c'en est un.
//
// D66-A : le fichier que la séance reprend, relu une fois au premier battement, se réécrit depuis elle
// s'il est illisible, sans geste ni question, et un avis le dit une fois. D67-A : l'alerte d'ouverture
// dit qu'il s'arrête avant sa fin, et où. Voir `hooks/usePersistance.ts` et `hooks/useImportProjet.ts`.

/** Où un texte s'arrête, quand il s'arrête avant sa fin. */
export interface Coupure { ligne: number; caracteres: number }

const FIN = Symbol("fin");
const FAUX = Symbol("faux");
/** Le début d'un nombre, que le texte coupé laisse en route : « - », « 12. », « 1e ». */
const DEBUT_DE_NOMBRE = /^-?((0|[1-9]\d*)(\.\d*)?([eE][+-]?\d*)?)?$/;
const NOMBRE = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

/**
 * Le texte s'arrête-t-il avant sa fin, comme une écriture qui n'est pas allée au bout ?
 *
 * VRAI QUAND TOUT CE QU'IL PORTE SE LIT, et qu'il s'arrête en route : c'est le début d'un JSON valide. Un
 * texte vide l'est aussi. FAUX POUR UN TEXTE ABÎMÉ, qui se trompe avant sa fin : `{pas du json` n'est
 * pas coupé, il n'a jamais été un projet. On le lit comme `JSON.parse`, sans s'en remettre à son message,
 * qui change d'un moteur à l'autre.
 */
export function coupeAvantSaFin(texte: string): Coupure | null {
  const n = texte.length;
  let i = 0;
  const voir = () => {
    while (i < n && (texte[i] === " " || texte[i] === "\t" || texte[i] === "\n" || texte[i] === "\r")) i++;
    if (i >= n) throw FIN;
    return texte[i];
  };
  const mot = (m: string) => {
    for (const c of m) {
      if (i >= n) throw FIN;
      if (texte[i++] !== c) throw FAUX;
    }
  };
  const chaine = () => {
    i++;
    for (;;) {
      if (i >= n) throw FIN;
      const c = texte[i++];
      if (c === "\"") return;
      if (c < " ") throw FAUX;
      if (c !== "\\") continue;
      if (i >= n) throw FIN;
      const e = texte[i++];
      if (e === "u") mot4Hexa();
      else if (!"\"\\/bfnrt".includes(e)) throw FAUX;
    }
  };
  const mot4Hexa = () => {
    for (let k = 0; k < 4; k++) {
      if (i >= n) throw FIN;
      if (!"0123456789abcdefABCDEF".includes(texte[i++])) throw FAUX;
    }
  };
  const nombre = () => {
    const debut = i;
    while (i < n && "-+0123456789.eE".includes(texte[i])) i++;
    const lu = texte.slice(debut, i);
    if (i >= n) throw DEBUT_DE_NOMBRE.test(lu) ? FIN : FAUX;
    if (!NOMBRE.test(lu)) throw FAUX;
  };
  const suite = (fermant: string, element: () => void) => {
    i++;
    if (voir() === fermant) { i++; return; }
    for (;;) {
      element();
      const s = voir();
      i++;
      if (s === fermant) return;
      if (s !== ",") throw FAUX;
    }
  };
  const valeur = (): void => {
    const c = voir();
    if (c === "{") return suite("}", () => {
      if (voir() !== "\"") throw FAUX;
      chaine();
      if (voir() !== ":") throw FAUX;
      i++;
      valeur();
    });
    if (c === "[") return suite("]", valeur);
    if (c === "\"") return chaine();
    if (c === "t") return mot("true");
    if (c === "f") return mot("false");
    if (c === "n") return mot("null");
    if (c === "-" || (c >= "0" && c <= "9")) return nombre();
    throw FAUX;
  };
  try {
    valeur();
    return null;
  } catch (e) {
    // FAUX, ou la pile trop profonde d'un texte fait pour elle : ce n'est pas un projet coupé.
    if (e !== FIN) return null;
    return { ligne: texte.split("\n").length, caracteres: n };
  }
}

/** Ce que la relecture demande au pont : `fichier:lire-texte`, qui rend `null` sans fichier. */
interface PontLecture { lireTexte?: (chemin: string) => Promise<unknown> }

/**
 * Le texte du disque, quand il est là et que `JSON.parse` le refuse ; `null` sinon.
 *
 * NUL QUAND ON NE PEUT PAS LE SAVOIR : sans pont qui lise, sans fichier, ou si la lecture échoue. Un
 * fichier qui se lit, d'un format plus récent compris, n'est pas illisible.
 */
export async function texteIllisible(api: PontLecture | undefined, chemin: string): Promise<string | null> {
  if (typeof api?.lireTexte !== "function") return null;
  let disque: unknown;
  try {
    disque = await api.lireTexte(chemin);
  } catch {
    return null;
  }
  if (typeof disque !== "string") return null;
  try {
    JSON.parse(disque);
    return null;
  } catch {
    return disque;
  }
}

/** Le fichier que la séance a repris, relu une fois, et réécrit s'il est illisible (D66-A). */
export interface RepriseDuFichier {
  /**
   * Relit le fichier repris, au premier passage sur lui ; rend son texte s'il est illisible, `null`
   * sinon. Un autre fichier ne se relit pas : le fichier repris a été quitté, ou ne l'est pas encore.
   */
  relire(api: PontLecture | undefined, chemin: string | null): Promise<string | null>;
  /** Le fichier illisible attend d'être réécrit : ce qu'il porterait déjà ne compte plus. */
  aReecrire(chemin: string | null): boolean;
  /** Il vient d'être écrit : vrai la première fois, quand l'avis est à dire. */
  reecrit(chemin: string | null): boolean;
}

export function repriseDuFichier(fichierRepris: string | null): RepriseDuFichier {
  let aRelire = fichierRepris;
  let illisible: string | null = null;
  return {
    async relire(api, chemin) {
      if (!aRelire || chemin !== aRelire) return null;
      aRelire = null;
      const disque = await texteIllisible(api, chemin);
      if (disque !== null) illisible = chemin;
      return disque;
    },
    aReecrire: (chemin) => !!chemin && chemin === illisible,
    reecrit(chemin) {
      if (!chemin || chemin !== illisible) return false;
      illisible = null;
      return true;
    },
  };
}

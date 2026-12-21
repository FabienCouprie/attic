// plugins/corpus-recu.ts — Ce que les nœuds du générateur de modèle partagent : lire un corpus sur une
// entrée, dire un nombre, une étiquette.

import type { CompteDEtiquette } from "../audio/apprentissage/description";
import { nomDeCle, type Langue } from "../audio/apprentissage/etiquettes";
import { estCorpus, type Corpus } from "../audio/corpus";
import { langueCourante } from "../i18n";

export const en = () => langueCourante() === "en";
/** La phrase dans la langue de l'interface. */
export const dire = (fr: string, anglais: string): string => (en() ? anglais : fr);
/** Un nombre écrit à la façon de la langue : « 1 500 », « 1,500 ». L'espace est celle d'un clavier. */
export const compte = (n: number): string => n.toLocaleString(en() ? "en-US" : "fr-FR").replace(/[\u202f\u00a0]/g, " ");
export const pieces = (n: number): string => `${compte(n)} ${en() ? (n === 1 ? "piece" : "pieces") : n > 1 ? "pièces" : "pièce"}`;
export const enMesures = (n: number): string => `${compte(n)} ${en() ? (n === 1 ? "bar" : "bars") : n > 1 ? "mesures" : "mesure"}`;
export const pourCent = (x: number): string => `${Math.round(x * 100)} %`;
/** Un nombre à virgule, écrit à la façon de la langue. */
export const nombre = (x: number, decimales: number): string => { const t = x.toFixed(decimales); return en() ? t : t.replace(".", ","); };

/** Une durée faite pour être lue : « 45 s », « 1 min 32 s », « 2 h 05 min ». */
export function duree(secondes: number): string {
  const s = Math.max(0, Math.round(secondes)), m = Math.floor(s / 60);
  if (m === 0) return `${s} s`;
  return m < 60 ? `${m} min ${String(s % 60).padStart(2, "0")} s` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/**
 * Le corpus d'une entrée, ou ce qu'il faut dire à sa place.
 *
 * UN CORPUS EN FABRICATION S'ATTEND : la boucle qui le fabrique rejoue l'aval à chaque passe, et seule la
 * dernière a toutes les pièces. Ce n'est pas une faute, et le nœud ne se marque pas en erreur.
 */
export function corpusRecu(v: unknown, port: string): { corpus: Corpus } | { corpus: null; suite: { erreur?: boolean; message: string } } {
  if (!estCorpus(v) || v.pieces.length === 0) {
    return { corpus: null, suite: { erreur: true, message: dire(`Aucun corpus sur l'entrée « ${port} ».`, `No corpus on the « ${port} » input.`) } };
  }
  if (v.enCours) {
    const k = `${v.enCours.piece}/${v.enCours.pieces}`;
    return { corpus: null, suite: { message: dire(`corpus en fabrication, pièce ${k} : attend la dernière`, `corpus being made, piece ${k}: waits for the last one`) } };
  }
  return { corpus: v };
}

/** Une étiquette et ses valeurs sur une ligne : « genre : valse 310, marche 295 ». Au-delà de vingt valeurs, le reste se compte. */
export function ligneDEtiquette(e: CompteDEtiquette, l: Langue): string {
  const vues = e.valeurs.slice(0, 20).map((v) => `${v.valeur} ${compte(v.n)}`).join(", "), reste = e.valeurs.length - 20;
  return `${nomDeCle(e.cle, l)} : ${vues}${reste > 0 ? dire(` et ${compte(reste)} autres`, ` and ${compte(reste)} more`) : ""}`
    + (e.sans ? ` · ${dire(`${pieces(e.sans)} sans cette étiquette`, `${pieces(e.sans)} without this label`)}` : "");
}

/** Les premiers d'une liste, et le compte des autres. */
export const premiers = (l: readonly string[], n: number): string =>
  l.slice(0, n).join(", ") + (l.length > n ? dire(` et ${compte(l.length - n)} autres`, ` and ${compte(l.length - n)} more`) : "");

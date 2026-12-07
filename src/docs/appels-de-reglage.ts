// src/docs/appels-de-reglage.ts — Chaque appel de `reglageModule` écrit dans la source des greffons.
//
// POURQUOI CE FICHIER EXISTE, et c'est une fragilité de mes propres gardes qu'il répare.
//
// Deux contrats portent sur ce qu'un APPEL dit, et non sur ce qu'une fiche déclare : le repli des
// bornes quand un nœud ne les porte pas encore, et l'échelle d'une course en unité multiplicative.
// Ni l'un ni l'autre ne laisse de trace dans la définition, puisque ce sont des arguments. Il faut
// donc lire la source, et c'est ce que fait ce module.
//
// CE QU'IL RÉPARE. Mes deux premiers gardes lisaient une FENÊTRE DE LIGNES FIXE après l'appel, six
// pour l'un et sept pour l'autre. Un appel qui porte trois lignes de commentaire dépasse la fenêtre,
// et le garde annonce alors qu'un argument manque alors qu'il est écrit deux lignes plus bas : c'est
// arrivé sur la fréquence de l'aigu de la réverbération à réseau. Un garde qui ne voit pas tout
// l'appel rend un faux positif, ce qui est pire que de ne rien voir, puisqu'on le croit.
//
// LE BLOC SE LIT JUSQU'À SA FERMETURE, et non sur un nombre de lignes : les accolades et les
// parenthèses sont comptées depuis l'appel, et le bloc s'arrête quand le compte revient à zéro.
//
// LA FICHE D'UN APPEL EST CELLE QUI LE PRÉCÈDE LE PLUS PRÈS, un `id: "..."` ou un `effet("...")`.
// C'est une approximation, et la seule possible : un exécuteur est une fermeture, et le nom de sa
// fiche n'apparaît pas dans son texte. Un faux rattachement ferait comparer un appel à la mauvaise
// déclaration ; l'ordre d'un fichier de greffons rend le cas improbable, chaque fiche portant son
// `id` avant son `executer`.
//
// UN IDENTIFIANT PEUT PORTER UN POINT, et le motif l'a longtemps ignoré : `qwen2.5-lyrics` ne s'y
// lisait pas, et ses quatre lectures passaient à la fiche d'avant, relevé le 2026-11-11.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export interface AppelDeReglage {
  /** Le fichier de greffons, sans son chemin. */
  fichier: string;
  /** La ligne de l'appel, comptée depuis un. */
  ligne: number;
  /** L'identifiant de la fiche qui précède l'appel le plus près. */
  fiche: string;
  /** Le nom du réglage lu, tel que `reglage:` le donne. */
  reglage: string;
  /** Tout le texte de l'appel, de son ouverture à sa fermeture. */
  bloc: string;
}

/**
 * L'identifiant d'une fiche, écrit `id: "..."` ou `effet("...")`, point compris. Le garde du repli
 * (`plugins/repli-du-defaut.test.ts`) rattache ses appels de `paramNombre` par la même règle.
 */
export function idSurLaLigne(ligne: string): string | null {
  return (/id: "([a-z0-9.-]+)"/.exec(ligne) ?? /effet\("([a-z0-9.-]+)"/.exec(ligne))?.[1] ?? null;
}

/** Le texte d'un appel, lu depuis sa ligne jusqu'à ce que ses parenthèses se referment. */
function blocDepuis(lignes: string[], depart: number): string {
  let profondeur = 0;
  let vu = false;
  const morceaux: string[] = [];
  for (let i = depart; i < lignes.length; i++) {
    const ligne = lignes[i];
    morceaux.push(ligne);
    for (const c of ligne) {
      if (c === "(" || c === "{") { profondeur++; vu = true; }
      else if (c === ")" || c === "}") profondeur--;
    }
    if (vu && profondeur <= 0) break;
  }
  return morceaux.join(" ");
}

/** Tous les appels de `reglageModule` des fiches écrites à la main. */
export function appelsDeReglage(racineSrc: string): AppelDeReglage[] {
  const racine = join(racineSrc, "plugins");
  const out: AppelDeReglage[] = [];
  for (const fichier of readdirSync(racine)) {
    if (!/\.ts$/.test(fichier) || /\.test\./.test(fichier)) continue;
    const lignes = readFileSync(join(racine, fichier), "utf-8").split(/\r?\n/);
    let fiche = "";
    for (let i = 0; i < lignes.length; i++) {
      const id = idSurLaLigne(lignes[i]);
      if (id) fiche = id;
      if (!/reglageModule\(/.test(lignes[i])) continue;
      const bloc = blocDepuis(lignes, i);
      const r = /reglage: "([^"]+)"/.exec(bloc);
      if (!r) continue;
      out.push({ fichier, ligne: i + 1, fiche, reglage: r[1], bloc });
    }
  }
  return out;
}

// audio/compositeur-lecture.ts — Lire une phrase par la grille de vocabulaire : quels mots elle porte,
// et quels réglages ils posent.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 1 (plan du 2026-11-28). La lecture est DÉTERMINISTE et ne
// connaît que la grille, décision (b) de Fabien : la même phrase et la même grille rendent toujours la
// même lecture, et ce qui n'est pas lu se dit au lieu de se deviner.
//
// LES RÈGLES, dans l'ordre :
//   · La phrase se coupe d'abord aux signes « , ; . ! ? » et aux sauts de ligne : coupures DURES.
//   · Dans chaque morceau, la correspondance la plus longue l'emporte, cases comprises ; à longueur
//     égale, l'entrée la plus haute de la grille. Un mot qu'aucune entrée ne lit est IGNORÉ.
//   · Un mot de liaison coupe encore : `liaison=efface` (et, puis, mais) se retire et coupe en DOUCEUR ;
//     `ouvre` (avec) coupe en douceur et commence la proposition suivante ; `coupe` (sans) coupe
//     durement et la commence aussi. Une proposition qui ne fait que nommer des rôles se fond dans la
//     suivante à travers une coupure douce : « la basse et la batterie entrent tôt » vise les deux.
//   · {voix} vise les rôles que la proposition nomme ; à défaut ceux de la précédente, à défaut la
//     voix principale (`voix-principale=` de la grille). Chaque repli se dit.
//   · [toujours] se pose d'abord ; puis les mots, dans l'ordre de la phrase. Une affectation plus
//     tardive remplace la précédente sur le même réglage, et le remplacement entre deux mots se dit.

import { type EntreeGrille, type Grille, type Motif, lireCase, plierCle } from "./compositeur-grille";

/** Une affectation résolue : cases remplies, {voix} remplacé par un rôle. */
export interface Affectation { cible: string | null; reglage: string; valeur: string }

/** Un mot lu, et ce qu'il a posé. */
export interface Reconnu { mots: string; section: string; ligne: number; affectations: Affectation[] }

/** Un réglage qu'un mot a repris à un autre mot. */
export interface Remplacement { cle: string; avant: string; apres: string; motsAvant: string; motsApres: string }

/** Une proposition dont {voix} n'a pas trouvé de rôle nommé : vers qui elle s'est tournée. */
export interface Repli { mots: string; roles: string[]; raison: "precedente" | "principale" | "aucune" }

/** La lecture d'une phrase. */
export interface Lecture {
  /** Les réglages posés, un par cible et réglage, dans l'ordre où chacun a été posé la première fois. */
  affectations: Affectation[];
  reconnus: Reconnu[];
  ignores: string[];
  remplacements: Remplacement[];
  replis: Repli[];
  /** Les rôles que la phrase nomme, dans l'ordre. */
  rolesNommes: string[];
}

/** Un mot de la phrase : l'entrée qui l'a lu, ou aucune. */
interface Item { entree: EntreeGrille | null; mots: string; cases: Record<string, string> }

/** Une proposition, et la sorte de coupure qui la précède. */
interface Proposition { items: Item[]; douceAvant: boolean }

const globale = (e: EntreeGrille, reglage: string) =>
  e.affectations.find((a) => a.cible === null && plierCle(a.reglage) === reglage)?.valeur;

const liaisonDe = (e: EntreeGrille | null) => (e ? globale(e, "liaison") : undefined);
const roleDe = (e: EntreeGrille | null) => { const r = e ? globale(e, "voix") : undefined; return r === undefined ? undefined : plierCle(r); };

/** Ce qu'une entrée pose vraiment, hors des marques de rôle et de liaison. */
const poses = (e: EntreeGrille) => e.affectations.filter((a) => !(a.cible === null && ["voix", "liaison"].includes(plierCle(a.reglage))));

/** Les longueurs dont un mot de la grille lit la phrase depuis `i`, et ses cases. */
function correspondances(motif: Motif, t: readonly string[], i: number): { longueur: number; cases: Record<string, string> }[] {
  if (motif.length === 0) return [{ longueur: 0, cases: {} }];
  const [tete, ...reste] = motif;
  if (typeof tete === "string") {
    return t[i] === tete ? correspondances(reste, t, i + 1).map((c) => ({ ...c, longueur: c.longueur + 1 })) : [];
  }
  return lireCase(tete.case, t, i).flatMap((o) => correspondances(reste, t, i + o.longueur)
    .map((c) => ({ longueur: c.longueur + o.longueur, cases: { [tete.case]: o.valeur, ...c.cases } })));
}

/** Les mots d'un morceau de phrase : la plus longue correspondance, l'entrée la plus haute à égalité. */
function lireMorceau(morceau: string, grille: Grille): Item[] {
  const originaux = morceau.replace(/[’'-]/g, " ").trim().split(/\s+/).filter((m) => m !== "");
  const t = originaux.map(plierCle);
  const items: Item[] = [];
  for (let i = 0; i < t.length;) {
    let meilleur: { entree: EntreeGrille; longueur: number; cases: Record<string, string> } | null = null;
    for (const entree of grille.entrees) {
      for (const motif of entree.motifs) {
        for (const c of correspondances(motif, t, i)) {
          if (c.longueur > 0 && (!meilleur || c.longueur > meilleur.longueur)) meilleur = { entree, ...c };
        }
      }
    }
    const longueur = meilleur?.longueur ?? 1;
    items.push({ entree: meilleur?.entree ?? null, mots: originaux.slice(i, i + longueur).join(" "), cases: meilleur?.cases ?? {} });
    i += longueur;
  }
  return items;
}

/** Les propositions d'une phrase, coupures dures et liaisons comprises, les rôles seuls fondus. */
function propositions(phrase: string, grille: Grille): Proposition[] {
  const out: Proposition[] = [];
  for (const morceau of phrase.split(/[,;.!?\r\n]/)) {
    let courante: Proposition = { items: [], douceAvant: false };
    for (const item of lireMorceau(morceau, grille)) {
      const liaison = liaisonDe(item.entree);
      if (liaison === undefined) { courante.items.push(item); continue; }
      out.push(courante);
      courante = { items: liaison === "efface" ? [] : [item], douceAvant: liaison !== "coupe" };
    }
    out.push(courante);
  }
  // UNE PROPOSITION QUI NE FAIT QUE NOMMER se fond dans la suivante, si rien de dur ne les sépare.
  const fondues: Proposition[] = [];
  for (let k = 0; k < out.length; k++) {
    const p = out[k];
    const lues = p.items.filter((it) => it.entree);
    const nommeSeulement = lues.some((it) => roleDe(it.entree) !== undefined)
      && lues.every((it) => poses(it.entree!).length === 0);
    const suivante = out[k + 1];
    if (nommeSeulement && suivante && suivante.douceAvant) {
      suivante.items = [...p.items, ...suivante.items];
      suivante.douceAvant = p.douceAvant;
      continue;
    }
    if (p.items.length > 0) fondues.push(p);
  }
  return fondues;
}

const cleDe = (a: Affectation) => `${a.cible ?? ""}|${plierCle(a.reglage)}`;
const remplir = (valeur: string, cases: Record<string, string>) =>
  valeur.replace(/\{(n|note)\}/g, (tout, c: string) => cases[c] ?? tout);

/** Lit une phrase par une grille. */
export function lirePhrase(phrase: string, grille: Grille): Lecture {
  const etat = new Map<string, { a: Affectation; mots: string | null }>();
  const poser = (a: Affectation, mots: string | null, remplacements: Remplacement[]) => {
    const cle = cleDe(a);
    const avant = etat.get(cle);
    if (avant && avant.mots !== null && mots !== null && avant.a.valeur !== a.valeur) {
      remplacements.push({ cle: `${a.cible === null ? "" : `${a.cible}.`}${a.reglage}`, avant: avant.a.valeur, apres: a.valeur,
        motsAvant: avant.mots, motsApres: mots });
    }
    // LE RANG DU PREMIER DÉPÔT EST GARDÉ (une `Map` garde l'ordre d'insertion d'une clé réécrite),
    // pour que la lecture se lise dans l'ordre de la grille.
    etat.set(cle, { a, mots });
  };
  const lecture: Lecture = { affectations: [], reconnus: [], ignores: [], remplacements: [], replis: [], rolesNommes: [] };
  for (const a of grille.toujours) poser({ cible: a.cible, reglage: a.reglage, valeur: a.valeur }, null, lecture.remplacements);

  let precedents: string[] = [];
  for (const p of propositions(phrase, grille)) {
    const nommes = [...new Set(p.items.map((it) => roleDe(it.entree)).filter((r): r is string => r !== undefined))];
    for (const r of nommes) if (!lecture.rolesNommes.includes(r)) lecture.rolesNommes.push(r);
    const visees = p.items.some((it) => it.entree && poses(it.entree).some((a) => a.cible?.startsWith("{voix}")));
    let roles = nommes;
    if (roles.length === 0 && precedents.length > 0) {
      roles = precedents;
      if (visees) lecture.replis.push({ mots: p.items.map((it) => it.mots).join(" "), roles, raison: "precedente" });
    } else if (roles.length === 0 && visees) {
      const principale = etat.get("|voix-principale")?.a.valeur;
      roles = principale ? [plierCle(principale)] : [];
      lecture.replis.push({ mots: p.items.map((it) => it.mots).join(" "), roles, raison: principale ? "principale" : "aucune" });
    }
    if (nommes.length > 0) precedents = nommes;
    else if (roles.length > 0) precedents = roles;

    for (const it of p.items) {
      if (!it.entree) { lecture.ignores.push(it.mots); continue; }
      const resolues: Affectation[] = [];
      for (const a of poses(it.entree)) {
        const valeur = remplir(a.valeur, it.cases);
        const cibles = a.cible?.startsWith("{voix}") ? roles.map((r) => r + a.cible!.slice("{voix}".length)) : [a.cible];
        for (const cible of cibles) resolues.push({ cible, reglage: a.reglage, valeur });
      }
      const marque = roleDe(it.entree);
      if (resolues.length === 0 && marque === undefined) continue;
      for (const a of resolues) poser(a, it.mots, lecture.remplacements);
      lecture.reconnus.push({ mots: it.mots, section: it.entree.section, ligne: it.entree.ligne,
        affectations: marque !== undefined ? [{ cible: null, reglage: "voix", valeur: marque }, ...resolues] : resolues });
    }
  }
  lecture.affectations = [...etat.values()].map((x) => x.a);
  return lecture;
}

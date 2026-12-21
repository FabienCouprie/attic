// audio/apprentissage/usage.ts — Se servir d'un modèle : composer une pièce, relire ce qui a été composé,
// et l'éprouver sur des demandes qu'il n'a jamais vues.
//
// TROIS LECTURES D'UNE MÊME DEMANDE, qu'il ne faut pas confondre :
// - ce que la demande DIT, d'après les mots du corpus (`lexique.ts`) ;
// - ce que le modèle a COMPRIS, dans la fiche qu'il écrit avant les notes ;
// - ce que les notes JOUENT, relu par les mêmes mesures que le corpus (`etiquettes.ts`, `juge.ts`).
// Un modèle qui comprend sans jouer a trop peu appris les notes ; un modèle qui joue bien autre chose que
// ce qu'on lui dit n'a pas appris les mots.

import { creerAleatoire, graineDuTour } from "../../core/hasard";
import type { PieceDuCorpus } from "../corpus";
import { composer, Lecteur, pertesDe } from "./composition";
import { mesurerSurGrille } from "./etiquettes";
import type { PieceSurGrille } from "./grille";
import { autourDe, FORCE_DE_L_IDEE, PRIX_D_UN_NOMBRE, tirerDesIdees } from "./idee";
import { juger, justesseDu } from "./juge";
import { ceQueDit } from "./lexique";
import { empreinteDeGrille, type ModeleQuiSait } from "./modele";
import { aEcrire, decouper, ecrireExtrait, enSignes, formuler } from "./suites";
import { Codeur } from "./vocabulaire";

export interface ModelePret { lecteur: Lecteur; codeur: Codeur }

export const preparerModele = (m: ModeleQuiSait): ModelePret => ({
  lecteur: new Lecteur(m.forme, m.appris.vocabulaire.signes.length, m.appris.poids),
  codeur: new Codeur(m.appris.vocabulaire),
});

export interface ReglagesDeComposition {
  phrase: string;
  /** Les étiquettes imposées, « mesure » comprise. */
  fiche: Record<string, string>;
  /** Le nombre de mesures, ou zéro pour laisser le modèle finir quand il veut. */
  mesures: number;
  fantaisie: number;
  graine: number;
  /** L'idée de la pièce, pour un transformeur variationnel. */
  idee?: ChoixDeLIdee;
}

/**
 * D'où vient l'idée d'une pièce : tirée de `graine`, ou lue dans les pièces données.
 *
 * `part` va de la première à la seconde. Sans seconde pièce, le chemin mène à l'idée tirée de la graine : à
 * zéro on garde le caractère de la pièce donnée, et l'on s'en éloigne à mesure. `force` dit combien l'idée penche
 * les choix du modèle : un, comme pendant l'apprentissage ; zéro, pas du tout.
 */
export interface ChoixDeLIdee { graine: number; pieces?: PieceDuCorpus[]; part?: number; force?: number }

/** L'idée que le modèle lit dans une pièce : dans son début, autant qu'il en voit d'un coup. */
export function lireLIdeeDe(m: ModeleQuiSait, pret: ModelePret, p: PieceDuCorpus): Float32Array | null {
  const signes = enSignes(pret.codeur, p), [extrait] = decouper([signes], m.appris.vus);
  return extrait ? pret.lecteur.lireLIdee(ecrireExtrait(pret.codeur, signes, extrait).suite.slice(0, m.appris.vus)) : null;
}

export function ideeVoulue(m: ModeleQuiSait, pret: ModelePret, { graine, pieces = [], part = 0 }: ChoixDeLIdee): Float32Array {
  const tiree = tirerDesIdees(m.forme.idee!, graineDuTour(graine, 0));
  const [de, vers = tiree] = pieces.map((p) => lireLIdeeDe(m, pret, p) ?? tiree);
  return de ? de.map((x, i) => x + (vers[i] - x) * part) : tiree;
}

export interface PieceComposee {
  /** La fiche que le modèle a écrite, et ce que les notes jouent vraiment. */
  fiche: Record<string, string>;
  jouees: Record<string, string>;
  grille: PieceSurGrille;
  signes: number;
  /** Les nombres de l'idée suivie, pour un transformeur variationnel. */
  idee?: number[];
}

/** Ce que des notes jouent : les étiquettes mesurées, et l'avis des juges sur les autres. */
export function cequeJouent(m: ModeleQuiSait, g: PieceSurGrille): Record<string, string> {
  return {
    ...mesurerSurGrille(g, m.appris.langue),
    ...Object.fromEntries(m.appris.juges.map((j) => [j.cle, juger(j, g)])),
  };
}

export function composerUnePiece(m: ModeleQuiSait, pret: ModelePret, o: ReglagesDeComposition, progres?: (mesures: number) => void): PieceComposee {
  const { mesure, ...fiche } = o.fiche;
  const idee = m.forme.idee && o.idee ? ideeVoulue(m, pret, o.idee) : undefined;
  const { suite, jeux } = composer(pret.lecteur, pret.codeur, {
    phrase: o.phrase, fantaisie: o.fantaisie, vus: m.appris.vus, ...(idee ? { idee, force: o.idee?.force ?? FORCE_DE_L_IDEE } : {}),
    contraintes: { fiche, ...(mesure ? { mesure } : {}), ...(o.mesures > 0 ? { mesures: o.mesures } : {}) },
  }, creerAleatoire(o.graine), progres);
  const { etiquettes, grille } = pret.codeur.relire(suite, jeux);
  return { fiche: { ...etiquettes, mesure: grille.mesure }, jouees: cequeJouent(m, grille), grille, signes: suite.length, ...(idee ? { idee: [...idee] } : {}) };
}

/** Une demande d'épreuve : la phrase, et ce qu'elle dit. */
export interface DemandeDEpreuve { phrase: string; dites: Record<string, string> }

/**
 * Les demandes tirées des pièces du test, étalées sur toute la part.
 *
 * SEULE UNE ÉTIQUETTE QUE LA PHRASE DIT EST ATTENDUE : juger le mode d'une demande qui n'en parle pas
 * punirait le modèle d'avoir choisi.
 */
export function demandesDEpreuve(m: ModeleQuiSait, test: readonly PieceDuCorpus[], n: number): DemandeDEpreuve[] {
  const combien = Math.min(n, test.length);
  return Array.from({ length: combien }, (_, i) => {
    const p = test[Math.floor((i * test.length) / combien)];
    const phrase = formuler({ phrases: p.phrases ?? [], etiquettes: p.etiquettes ?? {} });
    return { phrase, dites: ceQueDit(m.appris.lexique, phrase) };
  });
}

export interface LigneDuBilan {
  cle: string;
  /** Combien de demandes parlent de cette étiquette, et combien sont comprises, puis jouées. */
  dites: number;
  comprises: number;
  jouees: number;
  /** La part qu'on tiendrait en répondant à la demande d'une autre pièce. */
  hasard: number;
  /** La justesse de la relecture, mesurée sur les vraies pièces du test ; `null` sans pièce à relire. */
  relecture: number | null;
}

export interface BilanDEpreuve {
  demandes: number;
  lignes: LigneDuBilan[];
  /** Les demandes dont tout ce qui est dit est joué. */
  entieres: number;
  /** La perte sur les pièces du test, à comparer à celle de la validation. */
  perte: number;
  perteDeValidation: number;
  /** Les pièces du test que le modèle a déjà lues en apprenant. */
  fuites: number;
  /** Les mots des demandes que le modèle ne connaît pas. */
  inconnus: string[];
}

/** La perte d'un modèle sur des pièces, un extrait chacune : la même mesure que celle de la validation. */
export function perteSur(m: ModeleQuiSait, pret: ModelePret, pieces: readonly PieceDuCorpus[]): number {
  let somme = 0, places = 0;
  pieces.forEach((p, rang) => {
    const signes = enSignes(pret.codeur, p), [extrait] = decouper([signes], m.appris.vus);
    if (!extrait) return;
    const { suite, des, jeux } = ecrireExtrait(pret.codeur, signes, extrait), lue = suite.slice(0, m.appris.vus);
    if (m.forme.idee) {
      // LA PERTE COMPTE CE QUE L'IDÉE A DIT D'AVANCE, comme pendant l'apprentissage : un bit par nombre.
      somme += PRIX_D_UN_NOMBRE * m.forme.idee;
      pret.lecteur.penser(autourDe(pret.lecteur.lireLIdee(lue), tirerDesIdees(m.forme.idee, rang + 1)));
    }
    for (const x of pertesDe(pret.lecteur, lue, des, jeux)) { somme += x; places++; }
  });
  pret.lecteur.penser(null);
  return places ? somme / places : NaN;
}

/** Rassemble l'épreuve : ce qui était dit, ce qui a été compris, ce qui est joué. */
export function dresserLeBilan(
  m: ModeleQuiSait, test: readonly PieceDuCorpus[], demandes: readonly DemandeDEpreuve[],
  composees: readonly Pick<PieceComposee, "fiche" | "jouees">[], perte: number,
): BilanDEpreuve {
  const ecrites = test.map(aEcrire), codeur = new Codeur(m.appris.vocabulaire);
  const cles = [...new Set(demandes.flatMap((d) => Object.keys(d.dites)))]
    .filter((k) => composees.some((c) => c.jouees[k] !== undefined))
    .sort((a, b) => ordre(m, a) - ordre(m, b));
  const lignes = cles.map((cle): LigneDuBilan => {
    const rangs = demandes.flatMap((d, i) => (d.dites[cle] ? [i] : []));
    const tenues = (quoi: "fiche" | "jouees") => rangs.filter((i) => composees[i][quoi][cle] === demandes[i].dites[cle]).length;
    let croisees = 0, paires = 0;
    for (const i of rangs) for (const j of rangs) if (i !== j) { paires++; if (composees[i].jouees[cle] === demandes[j].dites[cle]) croisees++; }
    const juge = m.appris.juges.find((j) => j.cle === cle);
    const relues = ecrites.filter((p) => p.etiquettes[cle]);
    return {
      cle, dites: rangs.length, comprises: tenues("fiche"), jouees: tenues("jouees"), hasard: paires ? croisees / paires : 0,
      relecture: juge ? justesseDu(juge, ecrites) : relues.length
        ? relues.filter((p) => mesurerSurGrille(p.grille, m.appris.langue)[cle] === p.etiquettes[cle]).length / relues.length : null,
    };
  });
  const connues = new Set(m.appris.carte.empreintes);
  return {
    demandes: demandes.length, lignes,
    entieres: demandes.filter((d, i) => cles.every((k) => !d.dites[k] || composees[i].jouees[k] === d.dites[k])).length,
    perte, perteDeValidation: m.appris.meilleur.validation,
    fuites: ecrites.filter((p) => connues.has(empreinteDeGrille(p.grille))).length,
    inconnus: [...new Set(demandes.flatMap((d) => codeur.inconnus(d.phrase)))],
  };
}

/** Les étiquettes libres d'abord, puis celles de la fiche, dans son ordre. */
const ordre = (m: ModeleQuiSait, cle: string): number => {
  if (m.appris.juges.some((j) => j.cle === cle)) return -1;
  const i = m.appris.vocabulaire.cles.indexOf(cle);
  return i < 0 ? 99 : i;
};

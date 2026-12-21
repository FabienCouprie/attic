// audio/apprentissage/corpus-exercice.ts — Un corpus fabriqué par des règles, pour un premier modèle.
//
// POURQUOI L'INVENTER PLUTÔT QUE LE CHERCHER. Un premier apprentissage doit réussir, et se comprendre :
// chaque pièce est courte, son genre est sûr puisqu'on l'a choisi, sa phrase dit vrai, et personne n'a
// de droits dessus. Ce n'est pas de la grande musique ; c'est un corpus où l'on voit si le modèle a
// appris.
//
// SEUL LE GENRE EST DONNÉ. Le tempo, la mesure, le mode, l'instrument et la batterie se lisent dans les
// notes, par « Décrire un corpus » : c'est ainsi que se préparera un vrai corpus.
//
// Règles de composition reprises de l'essai du 2026-12-21, dont elles ont servi à mesurer la méthode.

import { creerAleatoire } from "../../core/hasard";
import { CANAL_PERCUSSION } from "../batterie-midi";
import type { Corpus, PieceDuCorpus } from "../corpus";
import { degresDeGamme } from "../gammes";
import type { Note } from "../note";
import { nomDInstrument, type Langue } from "./etiquettes";
import { PAS_PAR_NOIRE } from "./grille";
import { normale, type Loi } from "./jeu";

type Genre = "valse" | "marche" | "berceuse" | "boogie" | "tango";
interface Regle { mesure: string; pas: number; nuance: number; motifs: number[][] }

/** Les cinq genres : leur mesure, leur nombre de doubles croches, et les attaques de leur mélodie. */
const GENRES: Record<Genre, Regle> = {
  valse: { mesure: "3/4", pas: 12, nuance: 4, motifs: [[0, 4, 8], [0, 8], [0, 4, 6, 8]] },
  marche: { mesure: "4/4", pas: 16, nuance: 6, motifs: [[0, 6, 8, 12], [0, 4, 8, 12], [0, 8, 14]] },
  berceuse: { mesure: "6/8", pas: 12, nuance: 2, motifs: [[0, 6], [0, 4, 6], [0, 6, 10]] },
  boogie: { mesure: "4/4", pas: 16, nuance: 4, motifs: [[2, 6, 8, 14], [0, 4, 6, 10], [0, 6, 8]] },
  tango: { mesure: "4/4", pas: 16, nuance: 4, motifs: [[0, 6, 8, 12], [0, 3, 6, 8], [2, 4, 8, 12]] },
};
const NOMS: Record<Langue, Record<Genre, string>> = {
  fr: { valse: "valse", marche: "marche", berceuse: "berceuse", boogie: "boogie", tango: "tango" },
  en: { valse: "waltz", marche: "march", berceuse: "lullaby", boogie: "boogie", tango: "tango" },
};
const TEMPOS = [[60, 80], [95, 115], [135, 165]] as const;
const DEGRES = { majeur: degresDeGamme("majeur"), mineur: degresDeGamme("mineur-harmonique") };
/** Les solistes, par leur programme General MIDI : piano, flûte, violon, trompette, orgue d'église. */
export const SOLISTES = [0, 73, 40, 56, 19] as const;
const BASSE = 32, ACCORDS = 24;
export const MESURES = 6;

const DIRE = {
  fr: {
    tempo: [["lent", "doucement", "tranquille"], ["modéré", "moyen"], ["rapide", "vif", "vite"]],
    mode: { majeur: ["en majeur", "joyeux"], mineur: ["en mineur", "triste"] },
    solo: { 0: ["au piano", "pour piano"], 73: ["à la flûte", "pour flûte"], 40: ["au violon", "pour violon"], 56: ["à la trompette", "pour trompette"], 19: ["à l'orgue", "pour orgue d'église"] },
    batterie: [["sans batterie", "sans percussions"], ["avec batterie", "avec percussions"]],
    debut: ["", "écris ", "je voudrais ", "compose "],
    genre: (g: string) => [`un air de ${g}`, g, `une pièce genre ${g}`], sansGenre: ["un air", "une pièce"],
  },
  en: {
    tempo: [["slow", "gentle", "quiet"], ["moderate", "medium"], ["fast", "lively", "quick"]],
    mode: { majeur: ["in major", "happy"], mineur: ["in minor", "sad"] },
    solo: { 0: ["on the piano", "for piano"], 73: ["on the flute", "for flute"], 40: ["on the violin", "for violin"], 56: ["on the trumpet", "for trumpet"], 19: ["on the organ", "for church organ"] },
    batterie: [["without drums", "without percussion"], ["with drums", "with percussion"]],
    debut: ["", "write ", "I would like ", "compose "],
    genre: (g: string) => [`a ${g} tune`, g, `a piece in the style of a ${g}`], sansGenre: ["a tune", "a piece"],
  },
} as const;

/** « Une valse lente », mais « un air de valse lent » : l'adjectif suit le genre de ce qu'il qualifie. */
const AU_FEMININ: Record<string, string> = { lent: "lente", modéré: "modérée", moyen: "moyenne", vif: "vive", joyeux: "joyeuse" };
const estFeminin = (sujet: string) => /^(une|valse|marche|berceuse)( |$)/.test(sujet);

interface Choix { genre: Genre; tempo: number; mode: "majeur" | "mineur"; solo: (typeof SOLISTES)[number]; batterie: boolean }
type Des = (() => number) & { dans: <T>(l: readonly T[]) => T };

function des(graine: number): Des {
  const r = creerAleatoire(graine) as Des;
  r.dans = (l) => l[Math.floor(r() * l.length)];
  return r;
}

/**
 * Comment une note se joue à la main : la loi de sa force, et celle de son retard en pas de grille.
 *
 * UNE LOI ÉCRITE, donc connue : on peut demander à un transformeur probabiliste de la retrouver. La mélodie
 * traîne un peu, la basse la devance, le deuxième temps de la valse arrive en avance et la caisse claire du
 * boogie en retard ; les temps forts pèsent plus, et la pièce enfle puis retombe.
 */
export function loiDuJeu(genre: Genre, voix: number, mesure: number, pos: number, velocite: number): { force: Loi; retard: Loi } {
  const temps = genre === "berceuse" ? 6 : 4, accent = pos === 0 ? 14 : pos % temps === 0 ? 0 : -8;
  const retard = voix === 0 ? 0.15 : voix === 1 ? -0.05 : genre === "valse" && pos === 4 ? -0.3 : genre === "boogie" && voix === 3 && pos % 8 === 4 ? 0.2 : 0;
  return {
    force: { moyenne: velocite + accent + 10 * Math.sin((Math.PI * (mesure + 0.5)) / MESURES) - 5, ecart: voix === 0 ? 7 : 4 },
    retard: { moyenne: retard, ecart: voix === 0 ? 0.1 : 0.05 },
  };
}

/** Rejoue des notes à la main, sans changer lesquelles : la même graine donne les mêmes notes sur la grille et à la main. */
function jouerALaMain(notes: readonly Note[], genre: Genre, bpm: number, r: () => number): Note[] {
  const { pas } = GENRES[genre], parSeconde = (bpm / 60) * 4, tirer = (l: Loi) => l.moyenne + l.ecart * normale(r);
  return notes.map((n) => {
    const place = Math.round(n.debut * parSeconde), { force, retard } = loiDuJeu(genre, n.voix ?? 0, Math.floor(place / pas), place % pas, n.velocite);
    const decalage = Math.max(-0.45, Math.min(0.45, tirer(retard))) * (60 / bpm / PAS_PAR_NOIRE), debut = Math.max(0, n.debut + decalage);
    return { ...n, velocite: Math.max(1, Math.min(127, Math.round(tirer(force)))), debut, fin: debut + n.fin - n.debut };
  }).sort((x, y) => x.debut - y.debut || (x.voix ?? 0) - (y.voix ?? 0));
}

/** Les notes d'une pièce : une mélodie sur six accords, une basse, un accompagnement propre au genre. */
function composer(c: Choix, ton: number, bpm: number, r: Des): Note[] {
  const { pas, nuance, motifs } = GENRES[c.genre], gamme = DEGRES[c.mode], croche = 60 / bpm / 4, notes: Note[] = [];
  const degre = (d: number, base: number) => base + ton + 12 * Math.floor(d / 7) + gamme[((d % 7) + 7) % 7];
  const poser = (voix: number, m: number, pos: number, dur: number, note: number, nu: number) => notes.push({
    note, velocite: nu * 16 + 8, debut: (m * pas + pos) * croche, fin: (m * pas + pos + dur) * croche, voix,
    ...(voix === 3 ? { canal: CANAL_PERCUSSION } : {}),
  });
  const accords = [0, r.dans([0, 3, 4, 5]), r.dans([0, 3, 4, 5]), r.dans([0, 3, 4, 5]), 4, 0];
  const motif = [r.dans(motifs), r.dans(motifs)];
  let d = r.dans([0, 2, 4]) + 7;
  for (let m = 0; m < MESURES; m++) {
    const a = accords[m], derniere = m === MESURES - 1, places = derniere ? [0] : motif[m % 2];
    places.forEach((p, i) => {
      d = i === 0 ? 7 * Math.round((d - a) / 7) + a + r.dans([0, 2, 4]) : d + r.dans([-2, -1, -1, 1, 1, 2]);
      d = derniere ? 7 : Math.max(3, Math.min(14, d));
      poser(0, m, p, (places[i + 1] ?? pas) - p, degre(d, 60), nuance + 1);
    });
    const basse = (p: number, k: number, dur: number) => poser(1, m, p, dur, degre(a + k, 36), nuance);
    const accord = (p: number, dur: number) => { for (const k of [0, 2, 4]) poser(2, m, p, dur, degre(a + k, 48), nuance - 1); };
    if (c.genre === "valse") { basse(0, 0, 4); accord(4, 4); accord(8, 4); }
    if (c.genre === "marche") { basse(0, 0, 4); basse(8, 4, 4); accord(4, 2); accord(12, 2); }
    if (c.genre === "berceuse") [0, 2, 4, 7, 4, 2].forEach((k, i) => basse(i * 2, k, 2));
    if (c.genre === "boogie") { [0, 0, 2, 2, 4, 4, 5, 4].forEach((k, i) => basse(i * 2, k, 2)); accord(8, 4); }
    if (c.genre === "tango") { basse(0, 0, 6); basse(6, 4, 2); basse(8, 0, 4); basse(12, 4, 4); accord(8, 2); }
    if (c.batterie) {
      const frappe = (p: number, tambour: number) => poser(3, m, p, 1, tambour, nuance);
      frappe(0, 36);
      frappe(c.genre === "berceuse" ? 6 : 4, 38);
      if (pas === 16) { frappe(8, 36); frappe(12, 38); }
    }
  }
  return notes.sort((x, y) => x.debut - y.debut || (x.voix ?? 0) - (y.voix ?? 0));
}

/** Une phrase tirée de gabarits. `tout` dit chaque étiquette ; sinon une sur quatre est tue. */
function phraser(c: Choix, l: Langue, r: Des, tout: boolean): string {
  const D = DIRE[l];
  const bouts = ([D.tempo[c.tempo], D.mode[c.mode], D.solo[c.solo], D.batterie[c.batterie ? 1 : 0]] as readonly (readonly string[])[])
    .filter(() => tout || r() > 0.25).map((x) => r.dans(x));
  for (let i = bouts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bouts[i], bouts[j]] = [bouts[j], bouts[i]]; }
  const sujet = tout || r() > 0.1 ? r.dans(D.genre(NOMS[l][c.genre])) : r.dans(D.sansGenre);
  const accordes = l === "fr" && estFeminin(sujet) ? bouts.map((b) => AU_FEMININ[b] ?? b) : bouts;
  return [r.dans(D.debut) + sujet, ...accordes].join(" ").trim();
}

/** Fabrique `n` pièces étiquetées par leur seul genre, chacune avec trois phrases, la première complète. */
export function corpusDExercice(n: number, graine: number, langue: Langue, aLaMain = false): Corpus {
  const genres = Object.keys(GENRES) as Genre[], pieces: PieceDuCorpus[] = [];
  for (let i = 0; i < n; i++) {
    // UNE GRAINE PAR PIÈCE : demander plus de pièces garde les premières telles quelles.
    const r = des((graine * 100003 + i) >>> 0);
    const c: Choix = { genre: r.dans(genres), tempo: Math.floor(r() * 3), mode: r() < 0.5 ? "majeur" : "mineur", solo: r.dans(SOLISTES), batterie: r() < 0.5 };
    const ton = Math.floor(r() * 12), [bas, haut] = TEMPOS[c.tempo], bpm = Math.round(bas + r() * (haut - bas));
    const { mesure } = GENRES[c.genre], source = `exercice-${String(i + 1).padStart(4, "0")}`;
    const nom = (p: number) => nomDInstrument(p, langue);
    const notes = composer(c, ton, bpm, r);
    pieces.push({
      source, metrique: mesure,
      // LA TONALITÉ EST ÉCRITE, puisque la règle l'a choisie : rien à estimer.
      tonalite: { tonique: ton, mode: c.mode, origine: "armure" },
      sequence: {
        notes: aLaMain ? jouerALaMain(notes, c.genre, bpm, creerAleatoire((graine * 100003 + i + 0x4d41494e) >>> 0)) : notes, tempo: bpm, titre: source,
        voix: [
          { numero: 0, nom: nom(c.solo), programme: c.solo }, { numero: 1, nom: nom(BASSE), programme: BASSE },
          ...(c.genre === "berceuse" ? [] : [{ numero: 2, nom: nom(ACCORDS), programme: ACCORDS }]),
          ...(c.batterie ? [{ numero: 3, nom: langue === "en" ? "drums" : "batterie", batterie: true }] : []),
        ],
      },
      etiquettes: { genre: NOMS[langue][c.genre] },
      phrases: [phraser(c, langue, r, true), phraser(c, langue, r, false), phraser(c, langue, r, false)],
    });
  }
  return { pieces, nom: langue === "en" ? "exercise" : "exercice", langue };
}

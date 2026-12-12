// audio/zones-midi-etat.ts — Ce qui est en vigueur sur une piste MIDI à un instant, pour le rappeler.
//
// POURQUOI CE MODULE EXISTE. Un passage coupé au milieu d'un fichier MIDI perd tout ce qui a été
// réglé avant lui : le programme du canal, son volume, l'étendue du pitch bend, le tempo. Joué seul,
// il sonnerait au piano, à 120 à la noire, au volume par défaut. « Extraire zones MIDI (sélecteur) »
// réémet donc au début de chaque zone l'état de chaque piste à cet instant (décision D7 de Fabien,
// 2026-12-12). Sorti de `zones-midi.ts` à la taille.
//
// L'ÉTAT EST UNE TABLE DE RÉGLAGES, une clé par chose réglable : un contrôleur d'un canal, son
// programme, son pitch bend, un paramètre RPN, le tempo de la piste. La valeur est l'événement à
// réémettre, sans son tick. Rejouer les événements d'avant la zone dans l'ordre et garder la dernière
// valeur de chaque clé donne exactement ce qui est en vigueur.
//
// CE QUI N'EST PAS UNE SIMPLE DERNIÈRE VALEUR, et pourquoi :
// - LES RPN ET NRPN. L'entrée de données (CC 6 et 38) écrit dans le paramètre SÉLECTIONNÉ à cet
//   instant (CC 101 et 100, ou 99 et 98). Rappeler la dernière valeur du CC 6 seule écrirait dans
//   le paramètre sélectionné en dernier, qui n'est souvent pas le bon, et souvent aucun (127, 127).
//   Chaque paramètre garde donc sa valeur, et on réémet sélection puis données, puis la sélection
//   finale, que des données venues dans la zone attendent peut-être.
// - LA REMISE À ZÉRO DES CONTRÔLEURS (CC 121) remet ce que la pratique recommandée RP-015 remet :
//   modulation, expression, pédales, sélection RPN, pitch bend et pression. Elle laisse le reste.
// - LES GESTES (CC 120 et 123, tout couper) ne sont pas des réglages : rien à rappeler.
// - LES MESSAGES SYSTÈME EXCLUSIFS ne sont pas rappelés : les rejouer hors de leur contexte est
//   risqué, et c'est la décision D7.
// - L'IDENTITÉ DE LA PISTE (son nom, celui de l'instrument, le port) est rappelée aussi : ce ne sont
//   pas des sons, mais une piste extraite qui perd son nom s'appelle autrement dans tout séquenceur.
//
// LES RÉGLAGES TOUCHÉS PLUS TÔT, enfin. Deux zones prises dans le désordre, ou qui se recouvrent,
// laissent derrière la première des réglages que l'état de la seconde n'a pas : un pitch bend posé
// à 0:10 fausserait une zone prise à 0:00 et placée après. Ce qui a été touché dans le fichier rendu
// et manque à l'état d'une zone y est remis à sa valeur par défaut, quand on la connaît.

import type { EvenementTick } from "./midi-recouvrement";

/** Un événement à réémettre, sans son tick. */
export type Reglage = Omit<EvenementTick, "tick">;

/** L'état d'une piste : par clé de réglage, l'événement qui le pose, dans l'ordre où il a été posé. */
export type EtatPiste = Map<string, Reglage>;

/** Les métas qui règlent la lecture, et celles qui nomment la piste. */
const METAS_RAPPELEES = new Set(["setTempo", "timeSignature", "keySignature", "trackName", "instrumentName", "portPrefix"]);
/** Les clés des métas qui nomment, sans rien régler. */
const NOMS = new Set(["meta:trackName", "meta:instrumentName"]);

/** Les contrôleurs qui sélectionnent un paramètre, et ceux qui y écrivent. */
const SELECTION: Record<number, ["rpn" | "nrpn", "msb" | "lsb"]> = { 101: ["rpn", "msb"], 100: ["rpn", "lsb"], 99: ["nrpn", "msb"], 98: ["nrpn", "lsb"] };
const DONNEES: Record<number, "msb" | "lsb"> = { 6: "msb", 38: "lsb" };

/** Ce que la remise à zéro des contrôleurs (CC 121) remet, et à quoi (RP-015). */
const REMIS_PAR_121: Record<number, number> = { 1: 0, 11: 127, 64: 0, 65: 0, 66: 0, 67: 0 };

/** Les contrôleurs qui ne règlent rien : couper tous les sons, couper toutes les notes. */
const GESTES = new Set([120, 123]);

/** Les valeurs par défaut d'un canal au début d'un fichier, celles du synthétiseur général MIDI. */
const DEFAUT_CC: Record<number, number> = { 7: 100, 8: 64, 10: 64, 11: 127 };
const DEFAUT_PARAMETRE: Record<string, [number, number]> = { "rpn:0:0": [2, 0], "rpn:0:1": [64, 0], "rpn:0:2": [64, 0] };

/** Un état vide. */
export const etatVide = (): EtatPiste => new Map();

type Selection = { genre: "rpn" | "nrpn"; msb: number; lsb: number };
type Donnee = { msb?: number; lsb?: number };

const controleur = (channel: number, controllerType: number, value: number): Reglage => ({ type: "controller", channel, controllerType, value });

/** La sélection en cours d'un canal, lue dans l'état. */
function selectionDe(etat: EtatPiste, canal: number): Selection {
  const s = etat.get(`sel:${canal}`) as { selection?: Selection } | undefined;
  return s?.selection ?? { genre: "rpn", msb: 127, lsb: 127 };
}

/** Fait passer un événement dans l'état. Les notes et ce qui ne règle rien n'y changent rien. */
export function appliquerEtat(etat: EtatPiste, e: EvenementTick): void {
  const canal = Number(e.channel ?? 0);
  // On efface avant de poser : une clé reposée passe en fin de table, et la table garde ainsi l'ordre
  // dans lequel les réglages ont été faits, celui dans lequel on les réémet.
  const poser = (cle: string, r: Reglage) => { etat.delete(cle); etat.set(cle, r); };
  if (METAS_RAPPELEES.has(e.type)) {
    const { tick: _t, deltaTime: _d, running: _r, ...r } = e;
    poser(`meta:${e.type}`, r);
  } else if (e.type === "programChange") {
    poser(`prog:${canal}`, { type: "programChange", channel: canal, programNumber: e.programNumber });
  } else if (e.type === "pitchBend") {
    poser(`bend:${canal}`, { type: "pitchBend", channel: canal, value: e.value });
  } else if (e.type === "channelAftertouch") {
    poser(`pres:${canal}`, { type: "channelAftertouch", channel: canal, amount: e.amount });
  } else if (e.type === "controller") {
    appliquerControleur(etat, canal, Number(e.controllerType), Number(e.value), poser);
  }
}

function appliquerControleur(etat: EtatPiste, canal: number, n: number, v: number, poser: (cle: string, r: Reglage) => void): void {
  if (GESTES.has(n) || n === 96 || n === 97) return; // l'incrément de données n'est pas suivi
  if (n in SELECTION) {
    const [genre, octet] = SELECTION[n];
    const avant = selectionDe(etat, canal);
    // Changer de genre repart de la sélection nulle : un MSB de NRPN ne garde pas le LSB d'un RPN.
    const s: Selection = avant.genre === genre ? { ...avant } : { genre, msb: 127, lsb: 127 };
    s[octet] = v;
    poser(`sel:${canal}`, { type: "selection", channel: canal, selection: s });
  } else if (n in DONNEES) {
    const s = selectionDe(etat, canal);
    if (s.msb === 127 && s.lsb === 127) return; // aucune sélection : la donnée ne va nulle part
    const cle = `par:${canal}:${s.genre}:${s.msb}:${s.lsb}`;
    const avant = (etat.get(cle) as { donnee?: Donnee } | undefined)?.donnee ?? {};
    poser(cle, { type: "parametre", channel: canal, genre: s.genre, msb: s.msb, lsb: s.lsb, donnee: { ...avant, [DONNEES[n]]: v } });
  } else if (n === 121) {
    for (const [cc, val] of Object.entries(REMIS_PAR_121)) poser(`cc:${canal}:${cc}`, controleur(canal, Number(cc), val));
    poser(`sel:${canal}`, { type: "selection", channel: canal, selection: { genre: "rpn", msb: 127, lsb: 127 } });
    poser(`bend:${canal}`, { type: "pitchBend", channel: canal, value: 0 });
    poser(`pres:${canal}`, { type: "channelAftertouch", channel: canal, amount: 0 });
  } else {
    poser(`cc:${canal}:${n}`, controleur(canal, n, v));
  }
}

/** La valeur par défaut d'un réglage, ou `null` quand on ne la connaît pas. */
function defautDe(cle: string): Reglage | null {
  const [genre, a, b, c, d] = cle.split(":");
  const canal = Number(a);
  if (genre === "meta") {
    if (a === "setTempo") return { type: "setTempo", meta: true, microsecondsPerBeat: 500000 };
    if (a === "timeSignature") return { type: "timeSignature", meta: true, numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 };
    if (a === "keySignature") return { type: "keySignature", meta: true, key: 0, scale: 0 };
    return null; // un nom n'a pas de défaut
  }
  if (genre === "prog") return { type: "programChange", channel: canal, programNumber: 0 };
  if (genre === "bend") return { type: "pitchBend", channel: canal, value: 0 };
  if (genre === "pres") return { type: "channelAftertouch", channel: canal, amount: 0 };
  if (genre === "cc") return controleur(canal, Number(b), DEFAUT_CC[Number(b)] ?? 0);
  if (genre === "sel") return { type: "selection", channel: canal, selection: { genre: "rpn", msb: 127, lsb: 127 } };
  const valeur = DEFAUT_PARAMETRE[`${b}:${c}:${d}`];
  if (genre === "par" && valeur) {
    return { type: "parametre", channel: canal, genre: b, msb: Number(c), lsb: Number(d), donnee: { msb: valeur[0], lsb: valeur[1] } };
  }
  return null;
}

/** Le rang d'un réglage dans le rappel : métas, banque, programme, contrôleurs, paramètres, sélection, hauteur. */
function rang(cle: string): number {
  const [genre, , n] = cle.split(":");
  if (genre === "meta") return 0;
  if (genre === "cc" && (n === "0" || n === "32")) return 1;
  return { prog: 2, cc: 3, par: 4, sel: 5, bend: 6, pres: 7 }[genre] ?? 8;
}

/** Les événements MIDI d'un réglage : un seul en général, une suite pour un paramètre ou une sélection. */
function enEvenements(r: Reglage): Reglage[] {
  const canal = Number(r.channel ?? 0);
  if (r.type === "selection") {
    const s = r.selection as Selection;
    const [m, l] = s.genre === "rpn" ? [101, 100] : [99, 98];
    return [controleur(canal, m, s.msb), controleur(canal, l, s.lsb)];
  }
  if (r.type === "parametre") {
    const [m, l] = r.genre === "rpn" ? [101, 100] : [99, 98];
    const d = r.donnee as Donnee;
    const suite = [controleur(canal, m, Number(r.msb)), controleur(canal, l, Number(r.lsb))];
    if (d.msb !== undefined) suite.push(controleur(canal, 6, d.msb));
    if (d.lsb !== undefined) suite.push(controleur(canal, 38, d.lsb));
    return suite;
  }
  return [r];
}

/**
 * Ce qu'il faut émettre au début d'une zone : l'état, et le défaut de chaque réglage déjà touché dans
 * le fichier rendu que l'état n'a pas. Rangé : la banque avant le programme, les paramètres avant la
 * sélection finale, le tempo avant le reste.
 *
 * LE NOM DE LA PISTE NE SE RAPPELLE QU'UNE FOIS : réémis au début de chaque zone mise bout à bout,
 * il se lirait comme un renommage au milieu de la piste.
 */
export function rappelEtat(etat: EtatPiste, touches: ReadonlySet<string>): Reglage[] {
  const cles = [...etat.keys()].filter((cle) => !(NOMS.has(cle) && touches.has(cle)));
  for (const cle of touches) if (!etat.has(cle) && defautDe(cle)) cles.push(cle);
  const ordonnees = cles.map((cle, i) => ({ cle, i })).sort((x, y) => rang(x.cle) - rang(y.cle) || x.i - y.i);
  // Les paramètres d'un canal se réémettent en déplaçant sa sélection ; la sélection finale, rangée
  // après eux, la remet là où le fichier l'avait laissée.
  return ordonnees.flatMap(({ cle }) => enEvenements(etat.get(cle) ?? (defautDe(cle) as Reglage)));
}

/** La valeur de la pédale de maintien d'un canal dans l'état, 0 si elle n'a jamais été touchée. */
export function pedaleDe(etat: EtatPiste, canal: number): number {
  return Number((etat.get(`cc:${canal}:64`) as { value?: number } | undefined)?.value ?? 0);
}

/** Les canaux dont l'état a réglé quelque chose. */
export function canauxDe(etat: EtatPiste): number[] {
  const out = new Set<number>();
  for (const cle of etat.keys()) if (!cle.startsWith("meta:")) out.add(Number(cle.split(":")[1]));
  return [...out];
}

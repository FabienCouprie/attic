// audio/midigenai/assemblage.ts — Mettre ce que le modèle écrit dans le morceau reçu, sans récrire le morceau.
//
// LES MODULES DE L'AUTEUR RÉCRIVENT LE FICHIER ENTIER : une piste par instrument, un canal par piste, et quinze
// canaux pour elles. Relevé le 2026-12-20 : un fichier qui joue sur ses seize canaux en ressortait avec deux
// instruments sur le même, donc un de perdu. Une suite y perdait en plus la pédale, les inflexions et les tempos.
//
// LE MORCEAU REÇU GARDE DONC SES ÉVÉNEMENTS ET SES CANAUX, et seules les notes neuves s'y ajoutent. Trois gestes :
//   · `superposer` les joue en même temps que lui, chacune sur un canal qu'il ne joue pas, s'il en reste ;
//   · `reecrire` les met à la place des siennes dans un passage, sur le canal du même instrument ;
//   · `prolonger` les met à sa suite, à un tempo donné.
//
// CE QU'IL PORTE N'EST PAS DÉPARTAGÉ. L'écriture commune écourte toute note que sa propre hauteur relance, ce qui
// changeait ici des dizaines de notes reçues. Seules les notes neuves se départagent, sur leur canal : l'une s'arrête
// à la reprise de sa hauteur, n'entre pas là où celle-ci s'attaque déjà, et referme celle qui sonne encore.
//
// UN CANAL NEUF REPART DE SES RÉGLAGES DE DÉPART, par la table d'état des zones MIDI. À la suite d'un morceau, un
// instrument déjà entendu retrouve les siens, tels qu'à l'instant `repere` : sans cela, une suite écrite après un
// fondu de fin, ou une pédale tenue, hériterait de la dernière valeur, et ne s'entendrait pas.
import { writeMidi } from "midi-file";
import { CANAUX_MELODIQUES, estOuverture, lireTour, type Tour } from "../boucle-midi-assemblage";
import { METAS_DU_TEMPS, REGLAGES_DE_CANAL } from "../midi-jointure";
import { comparerEvenementsMidi } from "../midi-ordre";
import type { EvenementTick } from "../midi-recouvrement";
import { CANAL_BATTERIE } from "../repartition-midi";
import { apparier, enDeltas } from "../zones-midi";
import { appliquerEtat, canauxDe, etatVide, pedaleDe, rappelEtat, type EtatPiste } from "../zones-midi-etat";
import { TEMPO_PAR_DEFAUT } from "./lecture";
import type { Midigen } from "./tasks.mjs";

/** Une note écrite par le modèle, en tics du fichier où elle entre. */
export interface NoteEcrite { tic: number; fin: number; hauteur: number; velocite: number }
/** Ce que le modèle écrit pour un instrument. */
export interface Partie { nom: string; programme: number; batterie: boolean; notes: NoteEcrite[] }
export interface Signature { tic: number; numerateur: number; denominateur: number }

/** Où la réponse se pose : le tic de sa première mesure, la résolution du fichier, et le tic où elle s'arrête. */
export interface Pose { depart: number; resolution: number; fin?: number }

const cleDe = (t: { program: number; isDrum: boolean }) => (t.isDrum ? "batterie" : String(t.program));

/**
 * Les notes que `ids` ajoute à la consigne `amorce`, et ses changements de mesure.
 *
 * LES JETONS SE DÉCODENT AVEC LEUR AMORCE : une suite commence dans la mesure où le morceau s'arrête, et ses
 * premières positions ne se comptent que depuis elle.
 */
export function lireLaReponse(mg: Midigen, amorce: readonly number[], ids: readonly number[], { depart, resolution, fin = Infinity }: Pose): { parties: Partie[]; signatures: Signature[] } {
  const lus = mg.tokenizer.decode([...amorce]), tout = mg.tokenizer.decode([...amorce, ...ids]);
  const deja = new Map(lus.tracks.map((t) => [cleDe(t), t.notes.length]));
  const enTic = (t: number) => depart + Math.round((t * resolution) / tout.tpq);
  const parties = tout.tracks.map((t) => ({
    nom: t.name, programme: t.program, batterie: t.isDrum,
    notes: t.notes.slice(deja.get(cleDe(t)) ?? 0).map((n) => {
      const tic = enTic(n.time);
      return { tic, fin: Math.min(fin, Math.max(tic + 1, enTic(n.time + n.duration))), hauteur: n.pitch, velocite: n.velocity };
    }).filter((n) => n.tic < fin),
  }));
  return {
    parties: parties.filter((p) => p.notes.length > 0),
    signatures: tout.timeSignatures.slice(lus.timeSignatures.length)
      .map((s) => ({ tic: enTic(s.time), numerateur: s.numerator, denominateur: s.denominator })),
  };
}

// ── Qui joue où ──

/** Un canal du morceau reçu : la piste de sa dernière note, l'instrument de celle-ci, et ses programmes. */
interface CanalJoue { piste: number; programme: number; programmes: { tick: number; numero: number }[] }

/** Les canaux où le morceau joue au moins une note. */
function canauxJoues(pistes: readonly EvenementTick[][]): Map<number, CanalJoue> {
  const ordre = pistes.flatMap((p, piste) => p.map((e) => ({ e, piste }))).sort((a, b) => comparerEvenementsMidi(a.e, b.e));
  const programmes = new Map<number, { tick: number; numero: number }[]>();
  const joues = new Map<number, CanalJoue>();
  for (const { e, piste } of ordre) {
    const canal = Number(e.channel ?? 0);
    if (e.type === "programChange") programmes.set(canal, [...(programmes.get(canal) ?? []), { tick: e.tick, numero: Number(e.programNumber) }]);
    else if (estOuverture(e)) joues.set(canal, { piste, programme: programmes.get(canal)?.at(-1)?.numero ?? 0, programmes: [] });
  }
  for (const [canal, c] of joues) c.programmes = programmes.get(canal) ?? [];
  return joues;
}

/** L'instrument qu'un canal garde de bout en bout entre deux tics, ou `null` s'il en change. */
function instrumentEntre({ programmes }: CanalJoue, de: number, a: number): number | null {
  if (programmes.some((p) => p.tick > de && p.tick < a)) return null;
  return (programmes.filter((p) => p.tick <= de).at(-1) ?? programmes[0])?.numero ?? 0;
}

/**
 * Une partie à écrire, son canal, et la piste du morceau qui la porte, s'il y en a une. `neuf` : le canal n'obéit
 * plus qu'à elle dès son départ ; il prend les réglages `etat` et le programme `programme`.
 */
interface Voix { notes: readonly NoteEcrite[]; nom: string; canal: number; piste: number | null; neuf: boolean; programme: number; etat: EtatPiste }

/**
 * Les canaux de parties jouées en même temps que le morceau, entre les tics `de` et `a`.
 *
 * QUAND AUCUN CANAL NE CONVIENT, LE MORCEAU PASSE AVANT : la partie joue alors sur un de ses canaux, de la même
 * famille si possible, avec l'instrument qui s'y trouve, plutôt que de le lui changer.
 */
function placerAvec(parties: readonly Partie[], pistes: readonly EvenementTick[][], { de, a, memeCanal }: { de: number; a: number; memeCanal: boolean }): Voix[] {
  const joues = canauxJoues(pistes);
  const pris = new Set<number>();
  return parties.map(({ nom, notes, programme, batterie }) => {
    const libres = CANAUX_MELODIQUES.filter((c) => !joues.has(c) && !pris.has(c));
    const occupes = CANAUX_MELODIQUES.filter((c) => joues.has(c));
    const instrument = (c: number) => instrumentEntre(joues.get(c)!, de, a);
    const meme = occupes.find((c) => instrument(c) === programme);
    const voisin = () => occupes.find((c) => (instrument(c) ?? -1) >> 3 === programme >> 3) ?? occupes[0];
    const canal = batterie ? CANAL_BATTERIE : (memeCanal ? meme ?? libres[0] : libres[0] ?? meme) ?? voisin() ?? CANAUX_MELODIQUES[0];
    pris.add(canal);
    const joue = joues.get(canal);
    return { notes, nom, canal, piste: joue?.piste ?? null, neuf: !joue, programme, etat: etatVide() };
  });
}

/** Les canaux d'une suite : celui du même instrument, puis un canal que le morceau n'a pas joué, puis n'importe lequel. */
function placerApres(parties: readonly Partie[], pistes: readonly EvenementTick[][], repere: number): Voix[] {
  const joues = canauxJoues(pistes);
  const pris = new Set<number>();
  return parties.map(({ nom, notes, programme, batterie }, rang) => {
    const disponibles = CANAUX_MELODIQUES.filter((c) => !pris.has(c));
    const meme = batterie ? CANAL_BATTERIE : disponibles.find((c) => joues.get(c)?.programme === programme);
    const canal = meme ?? disponibles.find((c) => !joues.has(c)) ?? disponibles[0] ?? CANAUX_MELODIQUES[rang % CANAUX_MELODIQUES.length];
    pris.add(canal);
    const retrouve = meme === undefined ? undefined : joues.get(canal);
    // LA BATTERIE GARDE LE KIT DU MORCEAU : le modèle n'en connaît qu'un, qu'il écrit en programme 0.
    return retrouve
      ? { notes, nom, canal, piste: retrouve.piste, neuf: true, programme: retrouve.programme, etat: reglagesAu(pistes, canal, repere) }
      : { notes, nom, canal, piste: null, neuf: true, programme, etat: etatVide() };
  });
}

/** Les gestes d'un jeu, qui ne règlent pas un instrument : molette, modulation, pression, pédales. */
const gestesDe = (canal: number) => [`bend:${canal}`, `pres:${canal}`, ...[1, 64, 65, 66, 67].map((cc) => `cc:${canal}:${cc}`)];

/** Les réglages d'un canal en vigueur à un tic, ceux du tic compris, sans ses gestes ni son programme. */
function reglagesAu(pistes: readonly EvenementTick[][], canal: number, tic: number): EtatPiste {
  const etat = etatVide();
  for (const e of pistes.flat().sort(comparerEvenementsMidi)) {
    if (e.tick <= tic && e.channel === canal && REGLAGES_DE_CANAL.has(e.type)) appliquerEtat(etat, e);
  }
  for (const cle of [...gestesDe(canal), `prog:${canal}`]) etat.delete(cle);
  return etat;
}

// ── L'écriture ──

/** Le morceau rendu, et le nombre de notes neuves qui y sont entrées. */
export interface Assemble { midi: Uint8Array; notes: number }

/**
 * Un événement d'une piste et son rang dans son tic : d'abord ce qui règle ou referme une note neuve, puis ce que le
 * morceau porte, dans son ordre à lui, puis les attaques neuves.
 */
interface Place { e: EvenementTick; rang: 0 | 1 | 2 }
/** Une note qui sonne : ses bornes, et l'événement qui la referme. */
interface Sonne { debut: number; fin: number; ferme: Place }

const cleDeNote = (canal: number, hauteur: number) => `${canal}/${hauteur}`;

/** Les notes des pistes, par canal et hauteur. */
function notesQuiSonnent(feuilles: readonly Place[][], fin: number): Map<string, Sonne[]> {
  const sons = new Map<string, Sonne[]>();
  for (const feuille of feuilles) {
    const place = new Map(feuille.map((p) => [p.e, p]));
    for (const n of apparier(feuille.map((p) => p.e), fin)) {
      const cle = cleDeNote(Number(n.on.channel ?? 0), Number(n.on.noteNumber));
      const memes = sons.get(cle) ?? [];
      memes.push({ debut: n.s, fin: n.e, ferme: place.get(n.off)! });
      sons.set(cle, memes);
    }
  }
  return sons;
}

/** Referme une note plus tôt. Sa fin passe alors avant ce que le morceau attaque au même tic. */
function arreterA(son: Sonne, tic: number): void {
  son.fin = tic;
  son.ferme.e = { ...son.ferme.e, tick: tic };
  son.ferme.rang = 0;
}

/**
 * Écrit les voix dans les pistes du morceau, à partir du tic `depart`, et rend le nombre de notes entrées.
 *
 * UN CANAL PORTE PARFOIS DEUX PARTIES NEUVES, passé quinze instruments : le programme se récrit donc devant chaque
 * note qui en change, et non une fois pour toutes.
 */
function ecrireVoix(feuilles: Place[][], voix: readonly Voix[], depart: number, finDuMorceau: number): number {
  const neufs = new Set(voix.filter((v) => v.neuf).map((v) => v.canal));
  const reglage = (e: EvenementTick) => REGLAGES_DE_CANAL.has(e.type) && neufs.has(Number(e.channel ?? 0));
  for (const [i, feuille] of feuilles.entries()) feuilles[i] = feuille.filter(({ e }) => !(reglage(e) && e.tick >= depart));
  const touches = etatVide();
  for (const e of feuilles.flat().map((p) => p.e).sort(comparerEvenementsMidi)) if (reglage(e)) appliquerEtat(touches, e);
  const sons = notesQuiSonnent(feuilles, finDuMorceau);

  const aEcrire: { v: Voix; feuille: Place[]; n: NoteEcrite }[] = [];
  const regles = new Set<number>();
  for (const v of voix) {
    const feuille: Place[] = v.piste === null ? [{ rang: 0, e: { type: "trackName", meta: true, text: v.nom, tick: 0 } }] : feuilles[v.piste];
    if (v.piste === null) feuilles.push(feuille);
    if (v.neuf && !regles.has(v.canal)) {
      regles.add(v.canal);
      // Le programme ne vient pas du rappel : il s'écrit devant les notes, ci-dessous.
      const siens = new Set([...touches.keys()].filter((cle) => cle.split(":")[1] === String(v.canal) && !cle.startsWith("prog:")));
      for (const r of rappelEtat(v.etat, siens)) feuille.push({ rang: 0, e: { ...r, tick: depart } as EvenementTick });
    }
    for (const n of v.notes) aEcrire.push({ v, feuille, n });
  }

  const enVigueur = new Map<number, number>();
  let entrees = 0;
  for (const { v, feuille, n } of aEcrire.sort((a, b) => a.n.tic - b.n.tic)) {
    const cle = cleDeNote(v.canal, n.hauteur);
    const memes = sons.get(cle) ?? [];
    if (memes.some((s) => s.debut === n.tic)) continue;
    for (const s of memes) if (s.debut < n.tic && s.fin > n.tic) arreterA(s, n.tic);
    const fin = memes.reduce((f, s) => (s.debut > n.tic ? Math.min(f, s.debut) : f), n.fin);
    if (v.neuf && enVigueur.get(v.canal) !== v.programme) {
      feuille.push({ rang: 0, e: { type: "programChange", channel: v.canal, programNumber: v.programme, tick: n.tic } });
      enVigueur.set(v.canal, v.programme);
    }
    const ferme: Place = { rang: 0, e: { type: "noteOff", channel: v.canal, noteNumber: n.hauteur, velocity: 0, tick: fin } };
    feuille.push({ rang: 2, e: { type: "noteOn", channel: v.canal, noteNumber: n.hauteur, velocity: n.velocite, tick: n.tic } }, ferme);
    memes.push({ debut: n.tic, fin, ferme });
    sons.set(cle, memes);
    entrees++;
  }
  return entrees;
}

const feuillesDe = (tour: Tour): Place[][] => tour.pistes.map((piste) => piste.map((e) => ({ e, rang: 1 })));

/** Écrit le fichier, toutes ses pistes finissant à `fin` au plus tôt. */
function ecrireFeuilles(feuilles: readonly Place[][], fin: number, resolution: number): Uint8Array {
  const tracks = feuilles.map((feuille) => enDeltas([...feuille].sort((a, b) => a.e.tick - b.e.tick || a.rang - b.rang).map((p) => p.e), fin));
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: resolution }, tracks } as never));
}

const finDe = (fin: number, parties: readonly Partie[]) => Math.max(fin, ...parties.flatMap((p) => p.notes.map((n) => n.fin)));

/** Joue les parties en même temps que le morceau, chacune sur un canal à elle tant qu'il en reste. */
export function superposer(recu: Uint8Array, parties: readonly Partie[]): Assemble {
  const tour = lireTour(recu, 0), feuilles = feuillesDe(tour);
  const notes = ecrireVoix(feuilles, placerAvec(parties, tour.pistes, { de: 0, a: tour.fin, memeCanal: false }), 0, tour.fin);
  return { midi: ecrireFeuilles(feuilles, finDe(tour.fin, parties), tour.resolution), notes };
}

/**
 * Remplace par les parties les notes que le morceau attaque entre les tics `de` et `a`. Une note tenue jusque dans
 * le passage s'arrête à son début ; tout le reste demeure.
 */
export function reecrire(recu: Uint8Array, { de, a }: { de: number; a: number }, parties: readonly Partie[]): Assemble {
  const tour = lireTour(recu, 0);
  // LES CANAUX SE CHOISISSENT AVANT LE RETRAIT : un instrument qui ne joue que dans ce passage y garde le sien.
  const voix = placerAvec(parties, tour.pistes, { de, a, memeCanal: true });
  const feuilles = feuillesDe(tour).map((feuille) => {
    const retires = new Set<EvenementTick>(), coupees = new Set<EvenementTick>();
    for (const n of apparier(feuille.map((p) => p.e), tour.fin)) {
      if (n.s >= de && n.s < a) { retires.add(n.on); retires.add(n.off); } else if (n.s < de && n.e > de) coupees.add(n.off);
    }
    return feuille.filter((p) => !retires.has(p.e)).map((p): Place => (coupees.has(p.e) ? { rang: 0, e: { ...p.e, tick: de } } : p));
  });
  const notes = ecrireVoix(feuilles, voix, de, tour.fin);
  return { midi: ecrireFeuilles(feuilles, finDe(tour.fin, parties), tour.resolution), notes };
}

/** Ce qui règle une suite : son tempo, ses changements de mesure, et le tic où lire les réglages des canaux. */
export interface Suite { parties: readonly Partie[]; signatures: readonly Signature[]; microsecondesParNoire: number; repere: number }

/**
 * Met les parties à la suite du morceau, qui garde tous ses événements jusqu'à leur première note. Une pédale qu'il
 * tient encore à sa fin s'y relâche : elle ferait sonner son dernier accord sous toute la suite.
 */
export function prolonger(recu: Uint8Array, { parties, signatures, microsecondesParNoire, repere }: Suite): Assemble {
  const tour = lireTour(recu, 0);
  const depart = Math.min(...parties.flatMap((p) => p.notes.map((n) => n.tic)));
  const voix = placerApres(parties, tour.pistes, Math.min(repere, depart));
  const feuilles = feuillesDe(tour).map((feuille) => feuille.filter(({ e }) => !(METAS_DU_TEMPS.has(e.type) && e.tick >= depart)));
  const notes = ecrireVoix(feuilles, voix, depart, tour.fin);

  // L'ÉTAT SE LIT LES VOIX ÉCRITES : leurs canaux ont déjà relâché leur pédale.
  const aLaFin = etatVide();
  for (const e of feuilles.flat().map((p) => p.e).sort(comparerEvenementsMidi)) appliquerEtat(aLaFin, e);
  for (const channel of canauxDe(aLaFin)) {
    if (pedaleDe(aLaFin, channel) >= 64) feuilles[0].push({ rang: 2, e: { type: "controller", channel, controllerType: 64, value: 0, tick: tour.fin } });
  }
  if (Number(aLaFin.get("meta:setTempo")?.microsecondsPerBeat ?? TEMPO_PAR_DEFAUT) !== microsecondesParNoire) {
    feuilles[0].push({ rang: 0, e: { type: "setTempo", meta: true, microsecondsPerBeat: microsecondesParNoire, tick: depart } });
  }
  for (const s of signatures) {
    feuilles[0].push({ rang: 0, e: { type: "timeSignature", meta: true, numerator: s.numerateur, denominator: s.denominateur, metronome: 24, thirtyseconds: 8, tick: s.tic } });
  }
  return { midi: ecrireFeuilles(feuilles, finDe(depart, parties), tour.resolution), notes };
}

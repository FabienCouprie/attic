// electron/openutau-syllabes.cjs — Une syllabe par note, et ce que chante une note sans parole.
//
// LE DÉFAUT, RELEVÉ PAR FABIEN LE 2026-12-19. Le composant donnait un mot entier à chaque note et
// posait `+` sur toutes celles qui restaient. OpenUtau ne rattache `+` au mot d'avant que si la note
// touche la précédente (`UPart.Validate` : `note.Prev.End == note.position`) ; derrière un silence,
// même d'un tic, il le prend pour un mot et le rendu s'arrête sur `Unrecognized phoneme "+"`. Une
// séquence tirée d'un fichier MIDI a presque toujours de ces silences.
//
// CE QUE FAIT CE MODULE. Il compte les syllabes de chaque mot dans les phonèmes qu'OpenUtau en rend,
// donne une note à chacune tant qu'il reste des notes, puis écrit le score. Tout y est pur : la
// phonémisation elle-même est l'affaire de `openutau.cjs`.
//
// DEUX ÉCRITURES, SELON LE SILENCE. Les notes d'un mot qui se touchent gardent l'écriture d'OpenUtau,
// `mot` puis `+` : c'est lui qui place les syllabes et les liaisons. Un mot qu'un silence coupe est
// écrit par ses phonèmes, `mot[p h o n]`, un morceau par groupe de notes qui se touchent. Quand une
// même syllabe reprend après un silence, sa voyelle est rechantée, et ses consonnes finales
// attendent le dernier morceau : « monde » sur trois notes séparées se chante « mon, on, onde ».
"use strict";

/** @typedef {[tone: number, durationTicks: number] | { rest: number }} EvenementMelodie */
/** @typedef {[lyric: string, tone: number, durationTicks: number] | { rest: number }} EvenementScore */
/** @typedef {{ attaque: string[], noyau: string[], coda: string[] }} Syllabe */
/** @typedef {{ mot: string, suites: string[] }} MotChante */

/** Les consonnes qui se lient à celle d'avant, par leur nom sans la langue. */
const LIQUIDES = new Set(["l", "r", "rx"]);
const SEMI_VOYELLES = new Set(["y", "w", "uy"]);
const NASALES = new Set(["m", "n", "ng"]);

/** @param {string} phoneme */
const sansLangue = (phoneme) => phoneme.slice(phoneme.lastIndexOf("/") + 1);

/** @param {string} parole */
const estSuite = (parole) => parole.startsWith("+");

/** `+` passe à la syllabe suivante ; `+~` et `+*` tiennent la voyelle sur place. @param {string} suite */
const avance = (suite) => !suite.startsWith("+~") && !suite.startsWith("+*");

/**
 * Les voyelles d'un dictionnaire de la voix (`dsdur/dsdict-*.yaml`), lues dans sa table `symbols`.
 *
 * @param {string} yaml
 * @returns {Set<string>}
 */
function voyellesDuDictionnaire(yaml) {
  const voyelles = new Set();
  for (const m of yaml.matchAll(/^\s*-\s*\{\s*symbol:\s*([^,}\s]+)\s*,\s*type:\s*vowel\s*\}/gm)) voyelles.add(m[1]);
  return voyelles;
}

/**
 * Combien des consonnes placées entre deux voyelles ouvrent la seconde syllabe : la dernière, plus
 * celles qu'une liquide ou une semi-voyelle lie à elle. « ami » coupe a-mi, « partir » par-tir,
 * « détroit » dé-troi, « taxi » tak-si.
 *
 * @param {string[]} consonnes
 */
function tailleAttaque(consonnes) {
  if (consonnes.length === 0) return 0;
  let debut = consonnes.length - 1;
  while (debut > 0) {
    const ici = sansLangue(consonnes[debut]);
    const avant = sansLangue(consonnes[debut - 1]);
    const lie = SEMI_VOYELLES.has(ici)
      ? !SEMI_VOYELLES.has(avant)
      : LIQUIDES.has(ici) && !LIQUIDES.has(avant) && !NASALES.has(avant) && !SEMI_VOYELLES.has(avant);
    if (!lie) break;
    debut -= 1;
  }
  return consonnes.length - debut;
}

/**
 * Les syllabes d'un mot. Un mot sans voyelle en fait une seule, toute en attaque.
 *
 * @param {string[]} phonemes
 * @param {Set<string>} voyelles
 * @returns {Syllabe[]}
 */
function enSyllabes(phonemes, voyelles) {
  /** @type {Syllabe[]} */
  const syllabes = [];
  /** @type {string[]} */
  let consonnes = [];
  for (const phoneme of phonemes) {
    if (!voyelles.has(phoneme)) { consonnes.push(phoneme); continue; }
    const taille = syllabes.length === 0 ? consonnes.length : tailleAttaque(consonnes);
    const coupe = consonnes.length - taille;
    if (syllabes.length > 0) syllabes[syllabes.length - 1].coda.push(...consonnes.slice(0, coupe));
    syllabes.push({ attaque: consonnes.slice(coupe), noyau: [phoneme], coda: [] });
    consonnes = [];
  }
  if (syllabes.length === 0) return [{ attaque: consonnes, noyau: [], coda: [] }];
  syllabes[syllabes.length - 1].coda.push(...consonnes);
  return syllabes;
}

/**
 * Les syllabes de chaque mot, lues dans les phonèmes d'un projet où le mot numéro `i` est seul sur la
 * note numéro `i`.
 *
 * @param {string[]} mots
 * @param {{ phoneme?: unknown, note?: unknown }[]} phonemes
 * @param {Set<string>} voyelles
 * @returns {Map<string, Syllabe[]>}
 */
function syllabesLues(mots, phonemes, voyelles) {
  /** @type {string[][]} */
  const parMot = mots.map(() => []);
  for (const p of phonemes) {
    if (typeof p?.phoneme === "string") parMot[Number(p.note ?? 0)]?.push(p.phoneme);
  }
  return new Map(mots.map((mot, i) => [mot, enSyllabes(parMot[i], voyelles)]));
}

/**
 * Les paroles groupées par mot, chacun avec les `+` que l'utilisateur a écrits derrière lui.
 *
 * @param {string[]} paroles
 * @returns {MotChante[]}
 */
function grouperParoles(paroles) {
  /** @type {MotChante[]} */
  const mots = [];
  for (const parole of paroles) {
    if (estSuite(parole) && mots.length > 0) mots[mots.length - 1].suites.push(parole);
    else mots.push({ mot: parole, suites: [] });
  }
  return mots;
}

/**
 * Les notes d'une mélodie, chacune avec ce qui la sépare de la précédente.
 *
 * @param {EvenementMelodie[]} evenements
 */
function notesDe(evenements) {
  /** @type {{ tone: number, duree: number, silence: number }[]} */
  const notes = [];
  let silence = 0;
  for (const evenement of evenements) {
    if (!Array.isArray(evenement)) { silence += evenement.rest; continue; }
    notes.push({ tone: evenement[0], duree: evenement[1], silence });
    silence = 0;
  }
  return notes;
}

/**
 * Faut-il connaître les syllabes ? Non quand chaque note a sa parole et qu'aucun `+` ne suit un
 * silence : le score s'écrit alors tel quel, sans l'appel de plus.
 *
 * @param {EvenementMelodie[]} evenements
 * @param {string[]} paroles
 */
function syllabesNecessaires(evenements, paroles) {
  const notes = notesDe(evenements);
  if (notes.length > paroles.length) return true;
  return notes.some((note, i) => note.silence > 0 && estSuite(paroles[i] ?? ""));
}

/**
 * Ce que chante chaque note d'un mot : `mot` et ses `+` si tout se touche, des phonèmes sinon.
 *
 * @param {MotChante} mot
 * @param {Syllabe[]} syllabes
 * @param {{ silence: number }[]} notes celles du mot, dans l'ordre
 * @returns {string[]}
 */
function parolesDuMot({ mot, suites }, syllabes, notes) {
  const paroles = [mot, ...suites];
  if (!notes.some((note, i) => i > 0 && note.silence > 0)) return paroles;

  const derniere = syllabes.length - 1;
  /** La syllabe que porte chaque note. @type {number[]} */
  const rangs = [0];
  for (const suite of suites) {
    const rang = rangs[rangs.length - 1];
    rangs.push(avance(suite) ? Math.min(rang + 1, derniere) : rang);
  }
  const racine = mot.replace(/\[.*\]/, "");
  for (let debut = 0; debut < notes.length;) {
    let fin = debut;
    while (fin + 1 < notes.length && notes[fin + 1].silence === 0) fin += 1;
    const dernierMorceau = fin === notes.length - 1;
    const premier = rangs[debut];
    const ultime = dernierMorceau ? derniere : rangs[fin];
    const reprise = debut > 0 && rangs[debut - 1] === premier;
    const continuee = !dernierMorceau && rangs[fin + 1] === ultime;
    const phonemes = [];
    for (let s = premier; s <= ultime; s++) {
      const { attaque, noyau, coda } = syllabes[s];
      // Un mot sans voyelle n'a que son attaque : la taire laisserait la note sans rien à chanter.
      if (!(reprise && s === premier) || noyau.length === 0) phonemes.push(...attaque);
      phonemes.push(...noyau);
      if (!(continuee && s === ultime)) phonemes.push(...coda);
    }
    paroles[debut] = `${racine}[${phonemes.join(" ")}]`;
    debut = fin + 1;
  }
  return paroles;
}

/**
 * Écrit le score : une syllabe par note tant qu'il reste des notes, dans l'ordre des mots. Un mot que
 * l'utilisateur a lui-même prolongé par `+` garde son écriture. Les notes qui restent après la
 * dernière syllabe tiennent la voyelle du dernier mot, et `sansParole` les compte.
 *
 * @param {EvenementMelodie[]} evenements
 * @param {string[]} paroles
 * @param {Map<string, Syllabe[]>} syllabesParMot vide quand `syllabesNecessaires` a dit non
 * @returns {{ notes: EvenementScore[], sansParole: number }}
 */
function repartirParoles(evenements, paroles, syllabesParMot) {
  const notes = notesDe(evenements);
  const mots = grouperParoles(paroles);
  /** @param {MotChante} m */
  const syllabesDe = (m) => syllabesParMot.get(m.mot) ?? [{ attaque: [], noyau: [], coda: [] }];
  let reste = notes.length - paroles.length;
  for (const mot of mots) {
    if (mot.suites.length > 0) continue;
    const prises = Math.min(reste, syllabesDe(mot).length - 1);
    for (let i = 0; i < prises; i++) mot.suites.push("+");
    reste -= prises;
  }
  const sansParole = Math.max(0, reste);
  for (let i = 0; i < sansParole; i++) mots[mots.length - 1].suites.push("+");

  /** @type {EvenementScore[]} */
  const score = [];
  let rang = 0;
  for (const mot of mots) {
    const siennes = notes.slice(rang, rang + 1 + mot.suites.length);
    const chantees = parolesDuMot(mot, syllabesDe(mot), siennes);
    siennes.forEach((note, i) => {
      if (note.silence > 0) score.push({ rest: note.silence });
      score.push([chantees[i], note.tone, note.duree]);
    });
    rang += siennes.length;
  }
  return { notes: score, sansParole };
}

module.exports = {
  voyellesDuDictionnaire, enSyllabes, syllabesLues, grouperParoles, syllabesNecessaires, repartirParoles,
};

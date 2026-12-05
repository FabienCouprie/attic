// audio/text2midi-encodage.ts — Une partition écrite en jetons REMI de text2midi : l'inverse du décodage.
//
// L'ENCODAGE EST CELUI DE MIDITOK 3.0.3, RÈGLE PAR RÈGLE : `MusicTokenizer.preprocess_score`, puis
// `_score_to_tokens` et `REMI._add_time_events`, dans la configuration du tokeniseur publié avec
// text2midi (`vocab_remi.pkl`, commit 9bc9147). Il sert à apprendre un style sur un corpus : les
// statistiques d'un morceau ne valent pour le modèle que comptées sur les jetons qu'il écrit lui-même.
// Le garde est `text2midi-encodage.test.ts`, qui compare cet encodage à celui de miditok sur des chorals,
// des suites réelles du modèle, des cas écrits à la main et des partitions tirées au hasard
// (`text2midi-encodage.miditok.json`).
//
// CE QUE FAIT MIDITOK, ET QU'IL FAUT REFAIRE À L'IDENTIQUE :
//   — les mesures que le vocabulaire n'a pas sont retirées, et un 4/4 est posé au tic 0 s'il n'y en a pas ;
//   — la partition est rééchantillonnée à 12 positions par temps (à 12 tics par noire en x/4, à 24 en
//     x/8), à l'arrondi de symusic, la moitié vers le haut ; une durée tombée à zéro vaut un tic ;
//   — les pistes d'un même programme sont fondues en une, leurs notes triées (tic, durée, hauteur,
//     vélocité) ; les autres gardent l'ordre de leurs notes ;
//   — une mesure qui tombe au milieu d'une barre est retardée à la suivante, et deux mesures égales
//     qui se suivent n'en font qu'une ;
//   — une hauteur hors de la tessiture (21 à 108, 27 à 87 à la batterie) est retirée, une piste vidée
//     aussi ; la vélocité et la durée vont à la plus proche du vocabulaire, à égalité vers le haut ;
//   — un tempo va au plus proche des 32 en microsecondes par noire ; de deux tempos au même tic, le
//     dernier reste ; sans tempo au tic 0, celui par défaut (121,29) y est posé.
//
// UN SEUL ÉCART, VOULU : une partition dont les mesures gardées mêlent les dénominateurs 4 et 8 est
// refusée. Miditok la rééchantillonne par sections, et le calcul de ses sections prend un indice
// relatif pour un indice absolu ; recopier ce défaut n'apprendrait rien de juste.

import { mesuresDuTokeniseur, type NoteRemi, type PartitionRemi } from "./text2midi-remi";

/** Une partition à encoder : celle du décodage, à une résolution quelconque. */
export interface PartitionAEncoder extends PartitionRemi {
  /** Les tics par noire de ses notes, de ses tempos et de ses mesures. */
  ticsParNoire: number;
}

/** Les positions par temps (`max_num_pos_per_beat`). */
const POSITIONS_PAR_TEMPS = 12;

const plage = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);

/** Les vélocités du vocabulaire : 32, de 3 à 127. */
const VELOCITES = plage(0, 32).map((i) => 3 + 4 * i);

/** Les durées du vocabulaire, (temps, position, résolution), tirées de `beat_res`, dans l'ordre. */
const DUREES: readonly (readonly [number, number, number])[] = [
  ...([[0, 1, 12], [1, 2, 4], [2, 4, 2], [4, 8, 1]] as const)
    .flatMap(([a, b, res]) => plage(a, b).flatMap((t) => plage(0, res).map((p) => [t, p, res] as const)))
    .filter(([t, p]) => t + p > 0),
  [8, 0, 1],
];

/** Les 32 tempos du vocabulaire (`np.linspace(40, 250, 32)` arrondi au centième). */
const TEMPOS = plage(0, 32).map((i) => Math.round((40 + (i * 210) / 31) * 100) / 100);
const nomDeTempo = (bpm: number) => (Number.isInteger(bpm) ? bpm.toFixed(1) : String(bpm));

/** Leurs microsecondes par noire, croissantes : l'ordre où miditok cherche le plus proche. */
const MSPQ_DES_TEMPOS = TEMPOS.map((t) => 60e6 / t).reverse();

/** Le tempo par défaut : celui des 32 qui est le plus proche de 120 (`default_tempo`). */
const TEMPO_PAR_DEFAUT = 121.29;

/** La tessiture du vocabulaire, borne haute exclue (`pitch_range`, `drums_pitch_range`). */
const TESSITURE = [21, 109] as const;
const TESSITURE_BATTERIE = [27, 88] as const;

/** Le plus proche dans un tableau croissant, à égalité le plus grand : `np_get_closest` de miditok. */
export function plusProche(croissant: readonly number[], v: number): number {
  let i = croissant.findIndex((a) => a >= v);
  if (i < 0) i = croissant.length;
  if (i === croissant.length || (i > 0 && Math.abs(v - croissant[i - 1]) < Math.abs(v - croissant[i]))) i -= 1;
  return croissant[i];
}

const ticsParTemps = (denominateur: number, tpq: number) => (denominateur === 4 ? tpq : Math.trunc((tpq * 4) / denominateur));
const ticsParMesure = (m: { numerateur: number; denominateur: number }, tpq: number) =>
  Math.trunc(ticsParTemps(m.denominateur, tpq) * m.numerateur);
const memeMesure = (a: { numerateur: number; denominateur: number }, b: { numerateur: number; denominateur: number }) =>
  a.numerateur === b.numerateur && a.denominateur === b.denominateur;

type Mesure = PartitionRemi["mesures"][number];
type Tempo = { tic: number; mspq: number };
interface Evenement { type: string; valeur: string; tic: number }

/** Les mesures gardées par le vocabulaire, un 4/4 posé au tic 0 s'il le faut. */
function mesuresAdmises(mesures: readonly Mesure[]): Mesure[] {
  const admises = new Set(mesuresDuTokeniseur());
  const gardees = mesures.filter((m) => admises.has(`${m.numerateur}/${m.denominateur}`)).map((m) => ({ ...m }));
  if (gardees.length === 0 || gardees[0].tic !== 0) gardees.unshift({ tic: 0, numerateur: 4, denominateur: 4 });
  return gardees;
}

/** `_preprocess_time_signatures` : une mesure retardée à la barre suivante, les doublons ôtés. */
function retarderLesMesures(ms: Mesure[], tpq: number): void {
  let i = 0;
  let parMesure = ticsParMesure(ms[0], tpq);
  let precedent = 0;
  while (i < ms.length) {
    if (i >= 1 && memeMesure(ms[i], ms[i - 1])) { ms.splice(i, 1); continue; }
    if (i >= 1 && ms[i].tic < ms[i - 1].tic) ms[i].tic = ms[i - 1].tic;
    const ecart = ms[i].tic - precedent;
    const barres = Math.floor(ecart / parMesure);
    if (ecart - barres * parMesure > 0) ms[i].tic = precedent + (barres + 1) * parMesure;
    parMesure = ticsParMesure(ms[i], tpq);
    precedent = ms[i].tic;
    if (i >= 1 && ms[i].tic === ms[i - 1].tic) {
      ms.splice(i - 1, 1);
      if (i >= 2 && memeMesure(ms[i - 1], ms[i - 2])) {
        ms.splice(i - 1, 1);
        parMesure = ticsParMesure(ms[i - 2], tpq);
        precedent = ms[i - 2].tic;
        i -= 1;
      }
      continue;
    }
    i += 1;
  }
  if (ms.length === 0) ms.push({ tic: 0, numerateur: 4, denominateur: 4 });
  else if (ms[0].tic !== 0) ms.unshift({ tic: 0, numerateur: 4, denominateur: 4 });
}

/** Les tempos au plus proche du vocabulaire, le dernier d'un même tic gardé, le défaut posé au tic 0. */
function temposDuVocabulaire(tempos: readonly Tempo[]): Tempo[] {
  const q = tempos.map((t) => ({ tic: t.tic, mspq: plusProche(MSPQ_DES_TEMPOS, t.mspq) }));
  const gardes = q.filter((t, i) => i + 1 === q.length || q[i + 1].tic !== t.tic);
  if (gardes.length === 0 || gardes[0].tic !== 0) gardes.unshift({ tic: 0, mspq: 60e6 / TEMPO_PAR_DEFAUT });
  return gardes;
}

const nomDuTempo = (mspq: number) => nomDeTempo(TEMPOS[plage(0, 32).reduce((b, i) =>
  (Math.abs(60e6 / TEMPOS[i] - mspq) < Math.abs(60e6 / TEMPOS[b] - mspq) ? i : b), 0)]);

/** La partition prétraitée comme `preprocess_score` : à la résolution du tokeniseur, prête à écrire. */
function pretraiter(p: PartitionAEncoder) {
  const parTic = <T extends { tic: number }>(a: readonly T[]) => a.map((x, i) => [x, i] as const)
    .sort((x, y) => x[0].tic - y[0].tic || x[1] - y[1]).map(([x]) => x);
  const mesures = mesuresAdmises(parTic(p.mesures));
  const denominateurs = new Set(mesures.map((m) => m.denominateur));
  if (denominateurs.size > 1) {
    throw new Error("les mesures de cette partition mêlent les dénominateurs 4 et 8, que l'encodeur ne sait pas écrire ensemble");
  }
  const tpq = (POSITIONS_PAR_TEMPS * Math.max(...denominateurs)) / 4;
  const f = tpq / p.ticsParNoire;
  const tic = (t: number) => (f === 1 ? t : Math.round(t * f));
  const duree = (d: number) => (f === 1 ? d : Math.max(1, Math.round(d * f)));

  let pistes = p.pistes.map((piste) => ({
    programme: piste.batterie ? -1 : piste.programme,
    notes: piste.notes.map((n) => ({ ...n, debut: tic(n.debut), duree: duree(n.duree) })),
  }));
  // LES PISTES D'UN MÊME PROGRAMME, FONDUES DANS LA PREMIÈRE : `merge_same_program_tracks`.
  pistes = pistes.flatMap((piste, i) => {
    const groupe = pistes.filter((q) => q.programme === piste.programme);
    if (groupe.length < 2) return [piste];
    if (pistes.findIndex((q) => q.programme === piste.programme) !== i) return [];
    const notes = groupe.flatMap((q) => q.notes)
      .sort((a, b) => a.debut - b.debut || a.duree - b.duree || a.hauteur - b.hauteur || a.velocite - b.velocite);
    return [{ programme: piste.programme, notes }];
  });
  const ms = mesures.map((m) => ({ ...m, tic: tic(m.tic) }));
  retarderLesMesures(ms, tpq);

  const parTemps = ticsParTemps(ms[0].denominateur, tpq);
  const durees = DUREES.map(([t, pos, res]) => Math.trunc(((t * res + pos) * parTemps) / res));
  const nomsDurees = new Map(DUREES.map((d, i) => [durees[i], d.join(".")]));
  const dureesCroissantes = [...durees].sort((a, b) => a - b);
  const pistesGardees = pistes.map((piste) => {
    const [bas, haut] = piste.programme === -1 ? TESSITURE_BATTERIE : TESSITURE;
    const notes: NoteRemi[] = piste.notes.filter((n) => n.hauteur >= bas && n.hauteur < haut).map((n) => ({
      ...n, velocite: plusProche(VELOCITES, n.velocite), duree: plusProche(dureesCroissantes, n.duree),
    }));
    return { programme: piste.programme, notes };
  }).filter((piste) => piste.notes.length > 0);

  const tempos = temposDuVocabulaire(parTic(p.tempos).map((t) => ({ tic: tic(t.tic), mspq: Math.round(60e6 / t.bpm) })));
  return { tpq, mesures: ms, tempos, pistes: pistesGardees, nomsDurees };
}

/** Les événements triés par tic, mesures et tempos d'abord, puis piste par piste : `_score_to_tokens`. */
function evenements(pre: ReturnType<typeof pretraiter>): Evenement[] {
  const tous: Evenement[] = [
    ...pre.mesures.map((m) => ({ type: "TimeSig", valeur: `${m.numerateur}/${m.denominateur}`, tic: m.tic })),
    ...pre.tempos.map((t) => ({ type: "Tempo", valeur: nomDuTempo(t.mspq), tic: t.tic })),
    ...pre.pistes.flatMap((piste) => piste.notes.flatMap((n) => [
      { type: "Program", valeur: String(piste.programme), tic: n.debut },
      { type: piste.programme === -1 ? "PitchDrum" : "Pitch", valeur: String(n.hauteur), tic: n.debut },
      { type: "Velocity", valeur: String(n.velocite), tic: n.debut },
      { type: "Duration", valeur: pre.nomsDurees.get(n.duree)!, tic: n.debut },
    ])),
  ];
  return tous.map((e, i) => [e, i] as const).sort((a, b) => a[0].tic - b[0].tic || a[1] - b[1]).map(([e]) => e);
}

/** Les barres, les positions et les mesures intercalées : `REMI._add_time_events`, sans silences. */
function avecLeTemps(evts: readonly Evenement[], tpq: number): string[] {
  const sortie: string[] = [];
  let barre = -1;
  let barreAuChangement = 0;
  let ticPrecedent = -1;
  let ticAuChangement = 0;
  let ticDeLaBarre = 0;
  const premiere = evts.find((e) => e.type === "TimeSig")?.valeur ?? "4/4";
  let mesure = premiere.split("/").map(Number);
  let parMesure = ticsParMesure({ numerateur: mesure[0], denominateur: mesure[1] }, tpq);
  let parPosition = Math.trunc(ticsParTemps(mesure[1], tpq) / POSITIONS_PAR_TEMPS);
  for (const e of evts) {
    if (e.tic !== ticPrecedent) {
      const nouvelles = barreAuChangement + Math.floor((e.tic - ticAuChangement) / parMesure) - barre;
      for (let i = 0; i < nouvelles; i++) {
        barre += 1;
        ticDeLaBarre = ticAuChangement + (barre - barreAuChangement) * parMesure;
        sortie.push("Bar_None");
        if (!(e.type === "TimeSig" && i + 1 === nouvelles)) sortie.push(`TimeSig_${mesure[0]}/${mesure[1]}`);
      }
      if (e.type !== "TimeSig") sortie.push(`Position_${Math.floor((e.tic - ticDeLaBarre) / parPosition)}`);
      ticPrecedent = e.tic;
    }
    if (e.type === "TimeSig") {
      mesure = e.valeur.split("/").map(Number);
      barreAuChangement += Math.floor((e.tic - ticAuChangement) / parMesure);
      ticAuChangement = e.tic;
      parMesure = ticsParMesure({ numerateur: mesure[0], denominateur: mesure[1] }, tpq);
      parPosition = Math.trunc(ticsParTemps(mesure[1], tpq) / POSITIONS_PAR_TEMPS);
      ticPrecedent -= 1;
    }
    sortie.push(`${e.type}_${e.valeur}`);
  }
  return sortie;
}

/**
 * Les jetons que miditok écrit pour cette partition, par leur nom, sans `BOS` ni `EOS`. Lève si les
 * mesures gardées mêlent les dénominateurs 4 et 8.
 */
export function encoderRemi(p: PartitionAEncoder): string[] {
  const pre = pretraiter(p);
  return avecLeTemps(evenements(pre), pre.tpq);
}

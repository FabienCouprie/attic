// audio/boucle-sequence-assemblage.ts — Réunir les séquences que les tours d'une boucle ont rendues.
//
// DEUX FAÇONS, les mêmes que pour un son et pour un fichier MIDI : bout à bout, ou empilées. Le
// placement bout à bout est partagé avec « Jointure de séquences », qui le calculait seule.
//
// CE QU'UNE BOUCLE DEMANDE DE PLUS QU'UNE JOINTURE. Une jointure reçoit des phrases étrangères l'une à
// l'autre et les fond en une ligne. Les tours d'une boucle sont au contraire des états d'UNE séquence :
// sa voix de basse reste sa voix de basse au tour suivant. Les fondre écrirait sur une seule portée ce
// qui en tenait deux. Les voix se continuent donc d'un tour à l'autre, par leur numéro.
//
// ET L'ÉCRITURE SUIT QUAND ELLE PEUT. Un arbre rythmique s'écrit mesure après mesure : les arbres des
// tours, mis à la suite, décrivent les tours mis à la suite. Ce n'est vrai que si les tours se touchent,
// au même tempo, et si chacun dure ce que son arbre dure ; `poserArbre` le vérifie sur les notes, et un
// arbre qui ne les décrit plus est écarté plutôt que gravé.

import { ecrireArbre, lireArbre } from "./arbre-rythmique";
import { dureeSequence, type InfoVoix, type Sequence } from "./sequence";
import { poserArbre, reunirVoix, voixDe } from "./voix";

/** Une séquence décalée dans le temps, ses notes et sa durée suivant. */
function decaler(s: Sequence, de: number): Sequence {
  if (de === 0) return s;
  return {
    ...s,
    notes: s.notes.map((n) => ({ ...n, debut: n.debut + de, fin: n.fin + de })),
    duree: (s.duree ?? 0) + de,
  };
}

/** Des séquences posées l'une après l'autre. */
export interface BoutABout {
  posees: Sequence[];
  /** La durée de l'ensemble, silence final de la dernière compris. */
  duree: number;
  /** Le tempo de la première qui en déclare un. */
  tempo: number | undefined;
  /** Combien des suivantes en déclarent un autre. */
  divergents: number;
}

/**
 * Pose chaque séquence là où la précédente finit, un silence entre deux, aucun après la dernière.
 *
 * LA FIN EST LA DURÉE DÉCLARÉE, non l'instant de la dernière note : une phrase qui se termine par un
 * silence le garde, et la suivante ne remonte pas dedans.
 */
export function poserBoutABout(sequences: readonly Sequence[], silence: number): BoutABout {
  const posees: Sequence[] = [];
  let curseur = 0;
  let tempo: number | undefined;
  let divergents = 0;
  for (const s of sequences) {
    if (tempo === undefined) tempo = s.tempo;
    else if (s.tempo !== undefined && s.tempo !== tempo) divergents++;
    posees.push(decaler(s, curseur));
    curseur += dureeSequence(s) + silence;
  }
  return { posees, duree: Math.max(0, curseur - (silence > 0 ? silence : 0)), tempo, divergents };
}

/** Ce que deviennent les voix d'un tour au suivant. */
export type VoixDesTours = "continuees" | "par-tour";

export interface ToursReunis { sequence: Sequence; divergents: number }

/** Le titre que tous les tours partagent, ou rien : celui du premier mentirait sur les autres. */
const titreCommun = (tours: readonly Sequence[]): string | undefined =>
  tours.every((t) => t.titre === tours[0]?.titre) ? tours[0]?.titre : undefined;

/** Les arbres de chaque tour mis à la suite, ou rien s'il en manque un. */
function arbresALaSuite(arbres: readonly (string | undefined)[]): string | undefined {
  if (arbres.length === 0 || arbres.some((a) => a === undefined)) return undefined;
  return ecrireArbre(arbres.flatMap((a) => lireArbre(a!)));
}

/**
 * Chaque tour sous ses propres voix, au nom du tour.
 *
 * LE NOM D'UNE VOIX SUIT CELUI DU TOUR, quand elle en a un : « Tour 2 · Basse ». Le nom du tour seul
 * rendrait deux portées homonymes d'un tour à deux voix, et une boucle dans une autre ne se lirait plus.
 */
const unirParTour = (tours: readonly Sequence[], nomDuTour: (rang: number) => string) =>
  reunirVoix(tours.map((s, i) => {
    const voix = voixDe(s).map(({ numero, nom, arbre }) =>
      ({ numero, arbre, nom: nom ? `${nomDuTour(i)} · ${nom}` : nomDuTour(i) }));
    return { sequence: { ...s, voix } };
  }));

/** Retire les champs absents, pour qu'une séquence simple reste aussi simple qu'elle est arrivée. */
const sansVide = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Met les tours bout à bout. `nomDuTour` nomme la voix d'un tour quand chacun a la sienne. */
export function mettreSequencesBoutABout(
  tours: readonly Sequence[], o: { silence: number; voix: VoixDesTours; nomDuTour: (rang: number) => string },
): ToursReunis {
  const { posees, duree, tempo, divergents } = poserBoutABout(tours, o.silence);
  const titre = titreCommun(tours);
  if (o.voix === "par-tour") {
    const { sequence } = unirParTour(posees, o.nomDuTour);
    return { sequence: sansVide({ ...sequence, tempo, duree, titre }), divergents };
  }

  const notes = posees.flatMap((s) => s.notes)
    .sort((a, b) => a.debut - b.debut || (a.voix ?? 0) - (b.voix ?? 0) || a.note - b.note);
  // LES VOIX SE LISENT SUR LES TOURS D'ORIGINE, où chaque arbre part de zéro : décalé, il ne
  // décrirait plus ses notes et `voixDe` l'écarterait.
  const lues = tours.map((t) => voixDe(t));
  const numeros = [...new Set(lues.flatMap((l) => l.map((v) => v.numero)))].sort((a, b) => a - b);
  const infos: InfoVoix[] = numeros.map((numero) => {
    const duTour = lues.map((l) => l.find((v) => v.numero === numero));
    const brut = arbresALaSuite(duTour.map((v) => v?.arbre));
    const siennes = notes.filter((n) => (n.voix ?? 0) === numero);
    const { arbre } = poserArbre({ notes: siennes, tempo }, brut);
    return sansVide({ numero, nom: duTour.find((v) => v?.nom !== undefined)?.nom, arbre });
  });

  // UNE SEULE VOIX, SANS NOM : la séquence reste ordinaire, son arbre la décrivant tout entière.
  const simple = infos.length <= 1 && infos[0]?.nom === undefined;
  return {
    sequence: sansVide<Sequence>(simple
      ? { notes, tempo, duree, titre, arbre: infos[0]?.arbre }
      : { notes, tempo, duree, titre, voix: infos }),
    divergents,
  };
}

/**
 * Empile les tours : tous commencent à zéro, et chacun garde ses voix sous des numéros à lui.
 *
 * LES INSTANTS NE BOUGENT PAS, les notes d'une séquence étant en secondes : deux tours de tempos
 * différents sonnent comme ils sonnaient, et seul le tempo d'écriture est celui du premier.
 */
export function empilerSequences(tours: readonly Sequence[], nomDuTour: (rang: number) => string): ToursReunis {
  const { sequence, tempoDivergent } = unirParTour(tours, nomDuTour);
  return { sequence: sansVide({ ...sequence, titre: titreCommun(tours) }), divergents: tempoDivergent };
}

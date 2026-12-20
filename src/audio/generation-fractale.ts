// audio/generation-fractale.ts — La musique tiree d'un motif deplie sur lui-meme.
//
// Une part de ce qui tenait dans un seul fichier, decoupee selon ses dependances. Aucune ligne
// de calcul n'a ete retouchee au passage ; la duree des notes l'a ete depuis, le 2026-11-26, et
// `genererMusiqueFractale` dit pourquoi.

import { type NoteEvenement } from "./midi-sequence";
import { DEMI_TONS_CLE, frequenceDeNoteMidi } from "./commun";
import { caractereOuSinus, type CaractereTimbreId } from "./timbres";
import { degresGammeMelodie } from "./generation-melodie";
import { CANTUS_FIRMUS, intervallesDaccord } from "./qualites-accords";
import { frequenceDeTravail } from "./frequence-de-travail";
import { relierEnArbre } from "./somme-en-arbre";

// LES MOTIFS VIENNENT DES TABLES COMMUNES, `qualites-accords.ts` pour les trois accords et
// `gammes.ts` pour le cantus firmus, qui est la gamme majeure et non un accord. Les clés restent
// les libellés que le réglage offre, et la table des accords les connaît en alias.
const MOTIFS_PREDEFINIS: Record<string, number[]> = {
  "Triade M": intervallesDaccord("Triade M"),
  "Triade m": intervallesDaccord("Triade m"),
  "Arpège 7": intervallesDaccord("Arpège 7"),
  "Cantus firmus": CANTUS_FIRMUS(),
};


/**
 * La note de la gamme la plus proche d'un intervalle en demi-tons, depuis la tonique.
 *
 * LES MOTIFS SONT ÉCRITS EN DEMI-TONS : « Triade M » vaut 0, 4, 7, et le réglage « Intervalles » se
 * saisit en demi-tons. Chaque valeur dépliée était pourtant lue comme un RANG de degré : « Triade M »
 * jouait do, sol, do, et à la profondeur 3 seuls quatre degrés sonnaient, si bien que les vingt-cinq
 * gammes ne rendaient que quatre musiques (passe de croisement, 2026-11-14). La valeur se pose
 * désormais sur la note de la gamme la plus proche, la plus grave à égale distance.
 */
function poserSurLaGamme(demiTons: number, decalageCle: number, degresGamme: number[], octaveBase: number): number {
  const octave = Math.floor(demiTons / 12);
  const classe = demiTons - octave * 12;
  let pose = degresGamme[0], ecart = Infinity;
  for (const d of [...degresGamme, degresGamme[0] + 12]) {
    if (Math.abs(d - classe) < ecart) { ecart = Math.abs(d - classe); pose = d; }
  }
  return octaveBase + decalageCle + octave * 12 + pose;
}


function deplierMotif(motif: number[], profondeur: number): number[] {
  if (profondeur <= 1) return motif;
  const sous = deplierMotif(motif, profondeur - 1);
  const resultat: number[] = [];
  for (const intervalle of motif) {
    for (const note of sous) {
      resultat.push(intervalle + note);
    }
  }
  return resultat;
}


export async function genererMusiqueFractale(
  typeMotif: string,
  intervallesPerso: string,
  profondeur: number,
  dureeMaxSec: number,
  tempo: number,
  valeurTemps: number,
  cle: string,
  gamme: string,
  timbre: string
): Promise<{ audio: AudioBuffer; notes: NoteEvenement[]; depliees: number }> {
  const sampleRate = frequenceDeTravail();
  const pMax = Math.min(profondeur, 6);
  const motif = typeMotif === "Personnalisé"
    ? intervallesPerso.split(",").map((s) => s.trim()).filter(Boolean).map(Number).filter((n) => Number.isFinite(n))
    : (MOTIFS_PREDEFINIS[typeMotif] ?? intervallesDaccord("maj"));
  if (motif.length === 0) motif.push(0);

  const degres = degresGammeMelodie(gamme);
  const decalageCle = DEMI_TONS_CLE[cle] ?? 0;

  const notesMidi = deplierMotif(motif, pMax);
  // LA DURÉE D'UNE NOTE EST UNE VALEUR EN TEMPS, QUE LE TEMPO CONVERTIT, depuis le 2026-11-26,
  // décision de Fabien. La mélodie entière était recalée pour remplir la durée demandée, ce qui
  // annulait le tempo : à 60, 120 ou 180 BPM, la même note de 8 s divisées par le nombre de notes.
  // La durée est désormais une longueur maximale : les notes qui n'y tiennent pas entières ne sont
  // pas jouées, et `depliees` dit combien le motif en donnait, pour que le nœud le dise.
  const dureeNote = Math.max(0.001, valeurTemps) * 60 / Math.max(1, tempo);
  const totalNotes = Math.max(1, Math.min(notesMidi.length, Math.floor(dureeMaxSec / dureeNote + 1e-9)));
  const dureeTotale = totalNotes * dureeNote;
  const offline = new OfflineAudioContext(2, Math.max(1, Math.ceil(dureeTotale * sampleRate)), sampleRate);
  const notes: NoteEvenement[] = [];
  // LES VOIX REJOIGNENT LA DESTINATION EN ARBRE, et non une à une : voir `somme-en-arbre.ts`.
  const voix: AudioNode[] = [];

  // Comparaisons sur l'id canonique (et non plus sur le libellé français brut) :
  // `caractereOuSinus` accepte l'id, l'ancien libellé FR et l'ancien libellé EN.
  //
  // LA SINUSOÏDE EST LA QUATRIÈME FORME, et non un cas à part. L'oscillateur de l'API en a un type,
  // « sine » ; la seule chose qui manquait était la branche qui le nomme. L'enveloppe, elle, ne
  // change pas avec elle : le caractère nomme un TIMBRE, et le sinus pur se définit par l'absence
  // de partiel ajouté, non par une attaque ou une retombée particulières.
  const caractere = caractereOuSinus(timbre);
  const formesOsc: Record<CaractereTimbreId | "pur", OscillatorType> = { pur: "sine", douce: "triangle", brillante: "sawtooth", percutante: "square" };
  const typeOsc = formesOsc[caractere];
  const attaque = caractere === "percutante" ? 0.001 : 0.005;
  const relache = caractere === "douce" ? 0.15 : 0.04;

  for (let i = 0; i < totalNotes; i++) {
    const midiSnappe = poserSurLaGamme(
      Math.round(notesMidi[i]),
      decalageCle,
      degres,
      48
    );
    const freq = frequenceDeNoteMidi(midiSnappe);
    const debut = i * dureeNote;
    const fin = debut + dureeNote;
    const volume = caractere === "percutante" ? 0.3 : 0.18;

    const osc = offline.createOscillator();
    osc.type = typeOsc;
    osc.frequency.value = freq;

    const gain = offline.createGain();
    gain.gain.setValueAtTime(0, debut);
    gain.gain.linearRampToValueAtTime(volume, debut + attaque);
    gain.gain.setValueAtTime(volume, Math.max(debut + attaque, fin - relache));
    gain.gain.linearRampToValueAtTime(0, fin);

    osc.connect(gain);
    voix.push(gain);
    osc.start(debut);
    osc.stop(fin + 0.01);
    notes.push({ note: midiSnappe, velocite: 100, debut, fin });
  }

  relierEnArbre(offline, voix, offline.destination);
  const audio = await offline.startRendering();
  return { audio, notes, depliees: notesMidi.length };
}

// --- Génération mélodique aléatoire ---------------------------------------


// Gammes pour les nœuds mélodiques (Mélodie aléatoire, Musique fractale,
// Sampler personnalisé, Mappeur Mandelbrot, Arpège de Koch, Automate
// cellulaire) : les mêmes modes/gammes que les générateurs d'accords
// (GAMMES_ACCORDS, plus bas dans ce fichier — degresGammeAccords est une
// function declaration, donc utilisable ici malgré l'ordre textuel), plus
// la gamme mineure harmonique, propre aux nœuds mélodiques.

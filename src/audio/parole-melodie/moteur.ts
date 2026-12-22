// audio/parole-melodie/moteur.ts — Dire un texte sur une mélodie, par Kokoro coupé en trois.
//
// LE MODÈLE CALCULE LUI-MÊME LA DURÉE ET LA HAUTEUR DE CE QU'IL DIT, et n'offre d'entrée ni pour l'une
// ni pour l'autre. Coupé à ces deux endroits (`audio/onnx-morceaux.ts`), il devient trois modèles :
//
//   · DURÉES : le texte, le style et la vitesse donnent les trames de chaque signe ;
//   · TIMBRE : ces trames donnent le texte étalé dans le temps, la hauteur et la force ;
//   · SON : les trois, et le style, donnent l'échantillon.
//
// Entre le premier et le deuxième, les trames deviennent celles de la musique ; entre le deuxième et le
// troisième, la hauteur aussi. Le texte, la force et le timbre restent ceux du modèle. Une phrase coûte
// une seule passe du modèle, dont le troisième morceau fait presque tout.
//
// CE MODULE TOURNE DANS UN WORKER (`workers/dire-melodie-worker.ts`) : une session d'onnxruntime-web
// calcule dans le fil qui l'appelle.
import * as ort from "onnxruntime-web";
import { preparerSession } from "../ia";
import { couperOnnx, type Morceau } from "../onnx-morceaux";
import { phrasesMusicales, type NoteADire } from "./phrases";
import { motsDe, noyaux, repartir, SYLLABES_PAR_SECONDE } from "./repartition";
import { attaque, courbeDeHauteur, ECHANTILLONS_PAR_TRAME, poserLaPhrase, TRAME } from "./intonation";

export const FREQUENCE = 24000;

/** Les tenseurs où le modèle se coupe, tels que son fichier les nomme. */
const T = {
  durees: "/encoder/Clip_output_0",
  etats: "/encoder/predictor/text_encoder/Concat_4_output_0",
  texte: "/encoder/MatMul_1_output_0",
  hauteur: "/encoder/Reshape_output_0",
  force: "/encoder/Reshape_1_output_0",
} as const;

const REEL = 1, ENTIER = 7;
const reels = (...noms: string[]) => noms.map((nom) => ({ nom, type: REEL }));
const SIGNES = { nom: "input_ids", type: ENTIER };

const MORCEAUX: readonly Morceau[] = [
  { entrees: [SIGNES, ...reels("style", "speed")], sorties: [T.durees, T.etats] },
  { entrees: [SIGNES, ...reels("style", T.durees, T.etats)], sorties: [T.texte, T.hauteur, T.force] },
  { entrees: reels(T.texte, T.hauteur, T.force, "style"), sorties: ["waveform"] },
];

/** Le modèle prêt à dire. */
export interface Parleur {
  /** Le rang de chaque signe phonétique que le modèle connaît. */
  signes: Record<string, number>;
  /** Le style de la voix : 256 valeurs par nombre de signes. */
  voix: Float32Array;
  sessions: ort.InferenceSession[];
}

export async function preparerParleur(modele: ArrayBuffer, signes: Record<string, number>, voix: Float32Array): Promise<Parleur> {
  const sessions: ort.InferenceSession[] = [];
  // UN MORCEAU À LA FOIS, chacun étant recopié dans la mémoire du moteur : les ouvrir de front en
  // garderait six en même temps.
  for (const morceau of couperOnnx(new Uint8Array(modele), MORCEAUX)) {
    sessions.push(await preparerSession(morceau.buffer, "CPU (WASM)"));
  }
  return { signes, voix, sessions };
}

export interface DemandeDeParole {
  /** Les notes, au registre de la voix. */
  notes: NoteADire[];
  /** La durée de la séquence, en secondes : le son ne finit pas avant elle. */
  duree: number;
  /** Le texte phonémisé, ligne par ligne. */
  lignes: string[];
  rythme: number;
}

/**
 * Ce que la page demande au worker. Les libellés d'avancement sont traduits par elle, `{__VAR_0__}` à
 * remplir. Le type est ici, et non dans le worker : la fiche le lit, et le worker importe du JavaScript
 * que tous les projets TypeScript qui lisent les fiches ne savent pas typer.
 */
export interface DemandeDire extends Omit<DemandeDeParole, "lignes"> {
  requestId: string;
  texte: string;
  baseMiroir: string;
  libelles: { charger: string; dire: string };
}

export type ResultatDeParole =
  | {
    ok: true;
    son: Float32Array;
    syllabes: number;
    /** Les phrases de la mélodie, et celles qui portent des paroles. */
    phrases: number;
    dites: number;
    retard: number;
  }
  | { ok: false; code: "texte-muet" }
  | { ok: false; code: "texte-trop-long"; syllabes: number; secondes: number };

const reel = (v: Float32Array, forme: number[]) => new ort.Tensor("float32", v, forme);

/** Le son d'une phrase ajouté à sa place, ses bords fondus : ils sont muets, mais pas au bit près. */
function ajouter(son: Float32Array, phrase: Float32Array, debut: number, de: number, a: number): void {
  const fondu = 240, bas = Math.max(de, -debut), haut = Math.min(a, phrase.length, son.length - debut);
  for (let i = bas; i < haut; i++) {
    son[debut + i] += phrase[i] * Math.min(1, (i - bas) / fondu, (haut - i) / fondu);
  }
}

/** Dit le texte sur la mélodie ; `avancement` reçoit les phrases faites et leur nombre. */
export async function direSurMelodie(
  p: Parleur, d: DemandeDeParole, avancement: (faites: number, total: number) => void,
): Promise<ResultatDeParole> {
  const mots = motsDe(d.lignes.map((l) => [...l].filter((c) => c in p.signes).join("")));
  if (mots.length === 0) return { ok: false, code: "texte-muet" };
  const phrases = phrasesMusicales(d.notes);
  const syllabes = mots.reduce((s, m) => s + m.syllabes, 0);
  const secondes = phrases.reduce((s, x) => s + x[x.length - 1].fin - x[0].debut, 0);
  if (syllabes > Math.max(1, SYLLABES_PAR_SECONDE * secondes)) return { ok: false, code: "texte-trop-long", syllabes, secondes };

  const [durees, timbre, voix] = p.sessions;
  // LES DURÉES DE TOUTES LES PHRASES D'ABORD : une phrase s'arrête là où la suivante commence à se dire,
  // et ce début dépend de la longueur de ses premières consonnes.
  const parties = [];
  for (const phrase of repartir(mots, phrases)) {
    const signes = ["$", ...phrase.ipa, "$"];
    const rang = Math.min(Math.max(signes.length - 2, 0), p.voix.length / 256 - 1);
    const style = reel(p.voix.slice(256 * rang, 256 * (rang + 1)), [1, 256]);
    // EN BOUCLE, et non par `from` avec une fonction (`audio/boucle-de-tableau.ts`).
    const rangs = new BigInt64Array(signes.length);
    for (const [j, c] of signes.entries()) rangs[j] = BigInt(p.signes[c] ?? 0);
    const ids = new ort.Tensor("int64", rangs, [1, signes.length]);
    const r = await durees.run({ input_ids: ids, style, speed: reel(Float32Array.of(1), [1]) });
    parties.push({ phrase, ids, style, etats: r[T.etats], noyau: noyaux(signes), naturelles: Array.from(r[T.durees].data as Float32Array) });
  }

  const morceaux: { son: Float32Array; debut: number; de: number; a: number }[] = [];
  let libre = 0, retard = 0, fin = d.duree;
  for (const [i, x] of parties.entries()) {
    avancement(i, parties.length);
    const suivante = parties[i + 1];
    const limite = suivante ? suivante.phrase.syllabes[0].t - attaque(suivante.naturelles, suivante.noyau) : Infinity;
    const pose = poserLaPhrase(x.phrase, x.naturelles, x.noyau, { rythme: d.rythme, libre, limite });
    const t = await timbre.run({
      input_ids: x.ids, style: x.style, [T.etats]: x.etats,
      [T.durees]: reel(Float32Array.from(pose.durees), [1, pose.durees.length]),
    });
    const hauteur = courbeDeHauteur(x.phrase, pose, t[T.hauteur].data as Float32Array);
    const s = await voix.run({ [T.texte]: t[T.texte], [T.force]: t[T.force], [T.hauteur]: reel(hauteur, [1, hauteur.length]), style: x.style });
    // Deux trames avant la première consonne, et quatre après la dernière, où la voix s'éteint.
    const premiere = pose.durees[0], derniere = pose.durees.reduce((a, b) => a + b, 0) - pose.durees[pose.durees.length - 1];
    morceaux.push({
      son: s.waveform.data as Float32Array, debut: Math.round(pose.origine * FREQUENCE),
      de: Math.max(0, premiere - 2) * ECHANTILLONS_PAR_TRAME, a: (derniere + 4) * ECHANTILLONS_PAR_TRAME,
    });
    libre = pose.fin;
    retard = Math.max(retard, pose.retard);
    fin = Math.max(fin, pose.fin + 4 * TRAME);
  }
  avancement(parties.length, parties.length);

  const son = new Float32Array(Math.ceil(fin * FREQUENCE));
  for (const m of morceaux) ajouter(son, m.son, m.debut, m.de, m.a);
  return { ok: true, son, syllabes, phrases: phrases.length, dites: new Set(parties.map((x) => x.phrase.rang)).size, retard };
}

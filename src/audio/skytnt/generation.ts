// audio/skytnt/generation.ts — La boucle de génération de midi-model (SkyTNT), côté page.
//
// Les deux graphes ONNX restent dans le processus principal (`electron/skytnt.cjs`), qui tient
// leurs caches ; ici vivent le tirage (générateur commun `core/hasard.ts`), les masques qui
// n'autorisent qu'un jeton d'événement puis les paramètres de cet événement, et l'écriture des
// événements. Le tirage suit `sample_top_p_k` de `app_onnx.py` : softmax à la température, tirage
// nucléaire à `topP`, borné aux `topK` premiers.
import {
  BOS_ID, CANAUX_INSTRUMENTS, EOS_ID, IDS_PARAMETRE, ID_EVENEMENT, ID_EVENEMENT_PAR_ID, MAX_TOKEN_SEQ,
  PAD_ID, type NomEvenement, type NomParametre,
} from "./constantes";
import { evenementVersJetons, parametresDe } from "./tokeniseur";

export interface PontSkyTnt {
  skytntOuvrir(options?: Record<string, never>): Promise<{
    ok?: boolean; fournisseur?: string; paquet?: string; dossier?: string; erreur?: string;
  }>;
  skytntDemarrer(): Promise<{ ok?: boolean; numero?: number; erreur?: string }>;
  skytntBasePas(options: { numero: number; x: number[][] }): Promise<{ ok?: boolean; hidden?: Float32Array; erreur?: string }>;
  skytntTokenPas(options: { numero: number; hidden?: Float32Array; jeton?: number }): Promise<{
    ok?: boolean; logits?: Float32Array; erreur?: string;
  }>;
  skytntLiberer(options: { numero: number }): Promise<{ ok?: boolean }>;
}

export interface OpenedSkyTnt { fournisseur: string; paquet: string }

export async function ouvrirSkyTnt(pont: PontSkyTnt): Promise<OpenedSkyTnt> {
  const ouvert = await pont.skytntOuvrir({});
  if (!ouvert?.ok) throw new Error(String(ouvert?.erreur ?? "midi-model : le paquet n'a pas pu être ouvert."));
  return { fournisseur: ouvert.fournisseur || "cpu", paquet: ouvert.paquet || "skytnt-midi" };
}

export interface OptionsComposition {
  instruments?: readonly string[];
  batterie?: string;
  tempo?: number;
  mesure?: string;
  tonalite?: string;
}

export interface AmorceComposition {
  x: number[][];
  disablePatchChange: boolean;
  disableChannels: number[];
  description: string;
}

const JETON_BOS = [BOS_ID, ...new Array(MAX_TOKEN_SEQ - 1).fill(PAD_ID)];

function evenementValide(ev: Parameters<typeof evenementVersJetons>[0]): number[] {
  const j = evenementVersJetons(ev);
  if (!j.length) throw new Error(`midi-model : événement impossible ${JSON.stringify(ev)}`);
  return j;
}

/** Construit les événements d'amorce de la composition libre, comme l'onglet « custom prompt ». */
export function amorceComposition(options: OptionsComposition = {}): AmorceComposition {
  const x: number[][] = [[...JETON_BOS]];
  const description: string[] = [];
  if (options.mesure && options.mesure !== "auto") {
    const [nn, dd] = options.mesure.split("/").map(Number);
    if (Number.isInteger(nn) && Number.isInteger(dd) && nn >= 1 && nn <= 16 && dd >= 2 && dd <= 16) {
      const exponent = Math.log2(dd);
      if (Number.isInteger(exponent) && exponent >= 1 && exponent <= 4) {
        x.push(evenementValide(["time_signature", 0, 0, 0, nn - 1, exponent - 1]));
        description.push(`mesure ${options.mesure}`);
      }
    }
  }
  if (options.tonalite && options.tonalite !== "auto") {
    const [sfTexte, miTexte] = options.tonalite.split(":");
    const sf = Number(sfTexte), mi = Number(miTexte);
    if (Number.isInteger(sf) && sf >= -7 && sf <= 7 && (mi === 0 || mi === 1)) {
      x.push(evenementValide(["key_signature", 0, 0, 0, sf + 7, mi]));
      description.push("tonalité");
    }
  }
  const bpm = Math.round(Number(options.tempo ?? 0));
  if (Number.isFinite(bpm) && bpm > 0) {
    x.push(evenementValide(["set_tempo", 0, 0, 0, Math.min(383, bpm)]));
    description.push(`${Math.min(383, bpm)} BPM`);
  }
  const programmes: number[] = [];
  for (const texte of options.instruments ?? []) {
    const programme = Number(texte);
    if (texte !== "" && Number.isInteger(programme) && programme >= 0 && programme <= 127) programmes.push(programme);
  }
  const instrumentsChoisis = [...new Set(programmes)].slice(0, CANAUX_INSTRUMENTS.length);
  const entrees: [number, number][] = instrumentsChoisis.map((programme, i) => [CANAUX_INSTRUMENTS[i], programme]);
  const kit = Number(options.batterie ?? -1);
  if (Number.isInteger(kit) && kit >= 0 && kit <= 127) entrees.push([9, kit]);
  entrees.forEach(([canal, programme], i) => {
    x.push(evenementValide(["patch_change", 0, 0, i + 1, canal, programme]));
  });
  const instrumentChoisi = instrumentsChoisis.length > 0;
  const disablePatchChange = instrumentChoisi;
  const disableChannels = instrumentChoisi
    ? Array.from({ length: 16 }, (_, c) => c).filter((c) => !entrees.some(([canal]) => canal === c))
    : [];
  if (instrumentChoisi) description.push(instrumentsChoisis.length > 1 ? "instruments imposés" : "instrument imposé");
  if (kit >= 0) description.push("batterie");
  return { x, disablePatchChange, disableChannels, description: description.join(" · ") };
}

export interface OptionsGeneration {
  amorce: number[][];
  maxEvenements: number;
  temperature: number;
  topK: number;
  topP: number;
  disablePatchChange?: boolean;
  disableControlChange?: boolean;
  disableChannels?: number[];
  aleatoire: () => number;
  signal?: AbortSignal;
  onProgress?: (n: number) => void;
}

export interface ResultatGeneration {
  sequence: number[][];
  generes: number;
  termine: boolean;
}

/** Tire un jeton parmi `autorises`, comme `sample_top_p_k` de l'auteur. */
export function tirerJeton(
  logits: Float32Array,
  autorises: readonly number[],
  temperature: number,
  topK: number,
  topP: number,
  aleatoire: () => number,
): number {
  const t = Math.max(1e-6, temperature);
  let max = -Infinity;
  const scores: { id: number; p: number }[] = [];
  for (const id of autorises) {
    const v = logits[id] / t;
    if (v > max) max = v;
  }
  let somme = 0;
  for (const id of autorises) {
    const p = Math.exp(logits[id] / t - max);
    scores.push({ id, p });
    somme += p;
  }
  if (!(somme > 0) || !Number.isFinite(somme)) throw new Error("midi-model : distribution de tirage vide.");
  for (const s of scores) s.p /= somme;
  scores.sort((a, b) => b.p - a.p || a.id - b.id);
  let cumul = 0;
  const retenus: { id: number; p: number }[] = [];
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    const avant = cumul;
    cumul += s.p;
    if (i < Math.max(1, topK) && avant <= topP) retenus.push(s);
    if (i >= Math.max(1, topK)) break;
  }
  const total = retenus.reduce((s, x) => s + x.p, 0);
  if (!(total > 0)) return autorises[0];
  let r = aleatoire() * total;
  for (const s of retenus) {
    r -= s.p;
    if (r <= 0) return s.id;
  }
  return retenus[retenus.length - 1].id;
}

const idsParametre = (nom: NomParametre): readonly number[] => IDS_PARAMETRE[nom];

/** La liste des jetons d'événement permis au premier jeton. */
export function evenementsAutorises(disablePatchChange: boolean, disableControlChange: boolean): number[] {
  const ids = Object.entries(ID_EVENEMENT)
    .filter(([nom]) => !(disablePatchChange && nom === "patch_change"))
    .filter(([nom]) => !(disableControlChange && nom === "control_change"))
    .map(([, id]) => id);
  return [...ids, EOS_ID];
}

/** La liste des jetons permis pour le paramètre `rang` de l'événement `nom`. */
export function parametresAutorises(nom: NomEvenement, rang: number, disableChannels: readonly number[]): number[] {
  const p = parametresDe(nom)[rang];
  const ids = idsParametre(p);
  if (p !== "channel" || disableChannels.length === 0) return [...ids];
  const base = ids[0];
  return ids.filter((id) => !disableChannels.includes(id - base));
}

/**
 * La boucle complète : l'amorce est passée au graphe de base, puis chaque événement est tiré jeton
 * par jeton par le graphe de jetons, avant de repasser au graphe de base. EOS termine la suite.
 */
export async function genererSkyTnt(pont: PontSkyTnt, options: OptionsGeneration): Promise<ResultatGeneration> {
  const { amorce, maxEvenements, temperature, topK, topP, aleatoire, signal, onProgress } = options;
  const disablePatchChange = options.disablePatchChange ?? false;
  const disableControlChange = options.disableControlChange ?? false;
  const disableChannels = options.disableChannels ?? [];
  if (!amorce.length) throw new Error("midi-model : l'amorce est vide.");
  const demarre = await pont.skytntDemarrer();
  if (!demarre?.ok || typeof demarre.numero !== "number") {
    throw new Error(String(demarre?.erreur ?? "midi-model : impossible d'ouvrir un flux de calcul."));
  }
  const numero = demarre.numero;
  const sequence: number[][] = amorce.map((row) => [...row]);
  let generes = 0;
  let termine = false;
  try {
    const base = async (x: number[][]) => {
      const r = await pont.skytntBasePas({ numero, x });
      if (!r?.ok || !r.hidden) throw new Error(String(r?.erreur ?? "midi-model : le graphe de base a refusé le pas."));
      return r.hidden;
    };
    const token = async (arg: { hidden?: Float32Array; jeton?: number }) => {
      const r = await pont.skytntTokenPas({ numero, ...arg });
      if (!r?.ok || !r.logits) throw new Error(String(r?.erreur ?? "midi-model : le graphe de jetons a refusé le pas."));
      return r.logits;
    };
    let hidden = await base(amorce);
    for (let n = 0; n < maxEvenements; n++) {
      if (signal?.aborted) throw signal.reason ?? new Error("aborted");
      const tete = tirerJeton(await token({ hidden }), evenementsAutorises(disablePatchChange, disableControlChange),
        temperature, topK, topP, aleatoire);
      if (tete === EOS_ID) { termine = true; break; }
      const nom = ID_EVENEMENT_PAR_ID[tete];
      if (!nom) throw new Error(`midi-model : jeton d'événement inconnu (${tete}).`);
      const params = parametresDe(nom);
      const jetons = [tete];
      let precedent = tete;
      for (let i = 0; i < params.length; i++) {
        if (signal?.aborted) throw signal.reason ?? new Error("aborted");
        const logits = await token({ jeton: precedent });
        const tirage = tirerJeton(logits, parametresAutorises(nom, i, disableChannels),
          temperature, topK, topP, aleatoire);
        jetons.push(tirage);
        precedent = tirage;
      }
      while (jetons.length < MAX_TOKEN_SEQ) jetons.push(PAD_ID);
      sequence.push(jetons);
      generes++;
      if (onProgress && (generes % 8 === 0 || generes === 1)) onProgress(generes);
      if (n + 1 < maxEvenements) hidden = await base([jetons]);
    }
    return { sequence, generes, termine };
  } finally {
    await pont.skytntLiberer({ numero }).catch(() => {});
  }
}

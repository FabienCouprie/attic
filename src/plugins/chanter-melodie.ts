// plugins/chanter-melodie.ts — Chanter une mélodie : une séquence et des paroles deviennent un chant.
//
// La conversion de la séquence en partition vit dans `audio/openutau/partition.ts` ; le pont
// `electron/openutau.cjs` donne une syllabe à chaque note, écrit le projet, rend le WAV et retire le
// silence de tête ; ici restent les entrées, les réglages, l'appel au pont et la mise en forme du
// rapport.
//
// PAS DE RÉGLAGE DE CALCUL : le pont passe toujours `--runner cpu`. Mesuré le 2026-12-17 sur le
// portable officiel, DirectML échoue sur un nœud Conv du modèle acoustique, là où le processeur
// rend la phrase.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { estSequence, type Sequence } from "../audio/sequence";
import { construirePartition } from "../audio/openutau/partition";
import { ErreurAnnulation, estAnnulation } from "../core/annulation";
import { choixLangues } from "../core/langues";
import { hasardDuNoeud } from "../core/hasard";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { annoncerModele } from "./message-modele";
import { messageEchecPont } from "./pont-electron";
import { relayerProgression } from "./progression-pont";
import { NOTICE_CHANTER_MELODIE, NOTICE_CHANTER_MELODIE_EN } from "./chanter-melodie-notices";

const en = () => langueCourante() === "en";
const CANAL = "openutau:rendre";

interface PhonemeRendu { phoneme: string; ms: number; endMs: number; note: number }
interface NoteRendue { lyric: string; tone: number; toneName: string; ms: number; endMs: number }
interface RapportOpenUtau {
  singerName?: string;
  dureeSourceSec?: number;
  sampleRate?: number;
  canaux?: number;
  /** Les notes venues après la dernière syllabe, chantées sur la voyelle du dernier mot. */
  sansParole?: number;
  notes?: NoteRendue[];
  phonemes?: PhonemeRendu[];
}
interface ResultatPont {
  ok: boolean;
  donnees?: Uint8Array;
  nom?: string;
  journal?: string;
  rapport?: RapportOpenUtau;
}
type PontOpenUtau = {
  openutauRendre: (options: Record<string, unknown>) => Promise<ResultatPont>;
};

const api = () => (typeof window !== "undefined"
  ? (window as unknown as { api?: Record<string, unknown> }).api
  : undefined);

function pontOpenUtau(): PontOpenUtau | null {
  const p = api();
  return p && typeof p.openutauRendre === "function" ? p as unknown as PontOpenUtau : null;
}

const echec = (message: string) => ({ valeurs: [null, null], erreur: true, message });

/** La fin d'un journal, reprise au début d'une ligne quand il faut le couper. */
function finDuJournal(journal: string, taille = 240): string {
  const entier = journal.trim();
  if (entier.length <= taille) return entier;
  const fin = entier.slice(-taille);
  return `… ${fin.slice(fin.indexOf("\n") + 1)}`;
}

function langueChoisie(valeur: string): string {
  const v = valeur.trim().toLowerCase();
  if (v === "fr" || v === "français" || v === "french") return "fr";
  if (v === "en" || v === "anglais" || v === "english") return "en";
  return valeur;
}

function messagePartition(code: string, paroles?: number, notes?: number, langue?: string): string {
  switch (code) {
    case "sequence-absente":
    case "sequence-vide":
      return en() ? "No sequence received." : "Aucune séquence reçue.";
    case "plusieurs-voix":
      return en()
        ? "The sequence carries several voices: keep only one."
        : "La séquence porte plusieurs voix : n'en garder qu'une.";
    case "notes-chevauchantes":
      return en()
        ? "The sequence carries notes that overlap: keep only one voice."
        : "La séquence porte des notes qui se chevauchent : n'en garder qu'une voix.";
    case "note-invalide":
      return en()
        ? "The sequence carries a note out of range or of zero duration."
        : "La séquence porte une note hors de portée ou de durée nulle.";
    case "paroles-vides":
      return en() ? "No lyrics received." : "Aucune parole reçue.";
    case "prolongation-en-tete":
      return en()
        ? "The lyrics start with « + », which extends a syllable: none comes before it."
        : "Les paroles commencent par « + », qui prolonge une syllabe : aucune ne la précède.";
    case "trop-de-paroles":
      return en()
        ? `${paroles} lyrics for ${notes} notes: at most one lyric per note.`
        : `${paroles} paroles pour ${notes} notes : une parole par note au plus.`;
    case "langue-inconnue":
      return en() ? `Unknown language: ${langue}.` : `Langue inconnue : ${langue}.`;
    default:
      return en() ? "The melody cannot be sung." : "La mélodie ne peut pas être chantée.";
  }
}

function tableDesPhonemes(rapport: RapportOpenUtau | undefined): string {
  const phonemes = rapport?.phonemes ?? [];
  if (phonemes.length === 0) return en() ? "No phoneme." : "Aucun phonème.";
  const entete = en()
    ? `${phonemes.length} phonemes · ${rapport?.singerName ?? "voice"}`
    : `${phonemes.length} phonèmes · ${rapport?.singerName ?? "voix"}`;
  const lignes = phonemes.map((p) =>
    `${p.ms.toFixed(1)}..${p.endMs.toFixed(1)} ms  note ${p.note}  ${p.phoneme}`);
  return [entete, ...lignes].join("\n");
}

export const fiches = ([
  fiche({
    id: "chanter-melodie", nom: "Chanter une mélodie", nomEn: "Sing a Melody",
    univers: "Entrées", famille: "Génération",
    resume: "Chante une mélodie reçue en séquence, avec les paroles fournies, par la voix CHiAKi.",
    resumeEn: "Sings a melody received as a sequence, with the given lyrics, in CHiAKi's voice.",
    notice: NOTICE_CHANTER_MELODIE,
    noticeEn: NOTICE_CHANTER_MELODIE_EN,
    entrees: [
      { nom: "Séquence", nomEn: "Sequence", type: "sequence" },
      { nom: "Paroles", nomEn: "Lyrics", type: "texte", sousType: "paroles" },
    ],
    sorties: [
      { nom: "Audio", type: "audio", sousType: "mono" },
      { nom: "Phonèmes", nomEn: "Phonemes", type: "texte" },
    ],
    parametres: [
      { nom: "Langue", nomEn: "Language", type: "choix",
        ...choixLangues(["fr", "en"]),
        defaut: "Français", defautEn: "French",
        doc: "La langue chantée, « Français » ou « Anglais » ; elle choisit le phonémiseur qui découpe les paroles en phonèmes.",
        docEn: "The sung language, « French » or « English »; it chooses the phonemizer that splits the lyrics into phonemes." },
      { nom: "Étapes acoustiques", nomEn: "Acoustic steps", type: "nombre",
        plage: [1, 100], pas: 1, defaut: 20,
        doc: "Nombre d'étapes de diffusion du modèle acoustique, de 1 à 100. Le calcul s'allonge avec le nombre d'étapes.",
        docEn: "Number of diffusion steps of the acoustic model, from 1 to 100. The computation lengthens with the number of steps." },
      { nom: "Étapes de variance", nomEn: "Variance steps", type: "nombre",
        plage: [1, 100], pas: 1, defaut: 40,
        doc: "Nombre d'étapes du modèle de variance, de 1 à 100, qui règle l'énergie et la respiration. Le calcul s'allonge avec le nombre d'étapes.",
        docEn: "Number of steps of the variance model, from 1 to 100, which sets energy and breathiness. The computation lengthens with the number of steps." },
      { nom: "Étapes de hauteur", nomEn: "Pitch steps", type: "nombre",
        plage: [1, 100], pas: 1, defaut: 10,
        doc: "Nombre d'étapes du modèle de hauteur, de 1 à 100, qui prédit la courbe de hauteur. Le calcul s'allonge avec le nombre d'étapes.",
        docEn: "Number of steps of the pitch model, from 1 to 100, which predicts the pitch curve. The computation lengthens with the number of steps." },
      { nom: "Charger la hauteur chantée", nomEn: "Load sung pitch", type: "case", defaut: 1,
        doc: "Coché, la courbe de hauteur prédite par la voix est chargée avant le rendu ; décoché, chaque note est chantée sur sa hauteur écrite, sans cette courbe.",
        docEn: "Checked, the pitch curve predicted by the voice is loaded before the render; unchecked, each note is sung at its written pitch, without that curve." },
      { nom: "Graine", nomEn: "Seed", type: "nombre", graine: true,
        plage: [0, 999999], pas: 1, defaut: 1,
        doc: "Fixe les tirages du modèle et du vocodeur : la même graine et les mêmes réglages rendent le même son sur la même machine. À zéro, une graine est tirée à chaque exécution et le message la donne.",
        docEn: "Fixes the draws of the model and the vocoder: the same seed and settings return the same sound on the same machine. At zero, a seed is drawn at each run and the message gives it." },
    ],
    async executer(ctx) {
      const pont = pontOpenUtau();
      if (!pont) return echec(traduire("msg.n_cessite_electron"));
      const sequence = ctx.entree(0);
      if (!estSequence(sequence) || sequence.notes.length === 0) {
        return echec(en() ? "No sequence received." : "Aucune séquence reçue.");
      }
      const paroles = ctx.entree(1);
      if (typeof paroles !== "string" || !paroles.trim()) {
        return echec(en() ? "No lyrics received." : "Aucune parole reçue.");
      }
      const langue = langueChoisie(ctx.paramTexte("Langue", "fr"));
      const partition = construirePartition({ sequence: sequence as Sequence, paroles, langue });
      if (!partition.ok) {
        return echec(messagePartition(partition.code, partition.paroles, partition.notes, partition.langue));
      }
      const pas = Math.min(100, Math.max(1, Math.round(ctx.paramNombre("Étapes acoustiques", 20))));
      const pasVariance = Math.min(100, Math.max(1, Math.round(ctx.paramNombre("Étapes de variance", 40))));
      const pasHauteur = Math.min(100, Math.max(1, Math.round(ctx.paramNombre("Étapes de hauteur", 10))));
      const chargerHauteur = ctx.paramNombre("Charger la hauteur chantée", 1) >= 0.5;
      const { graine } = hasardDuNoeud(ctx.paramNombre("Graine", 1));

      await annoncerModele(ctx, "chanter-melodie", en() ? "Singing the melody…" : "Chant de la mélodie…");
      ctx.onProgress?.(en() ? "Singing the melody…" : "Chant de la mélodie…");
      const debrancher = relayerProgression(ctx, undefined);
      try {
        let r: ResultatPont;
        try {
          r = await pont.openutauRendre({
            partition: partition.partition,
            langue,
            chargerHauteur,
            pas,
            pasVariance,
            pasHauteur,
            graine,
          });
        } catch (erreur) {
          if (ctx.signal?.aborted) throw new ErreurAnnulation();
          return echec(messageEchecPont(erreur, CANAL));
        }
        if (!r.ok || !r.donnees) {
          if (ctx.signal?.aborted) throw new ErreurAnnulation();
          return echec(finDuJournal(r.journal ?? "") || (en() ? "The render failed." : "Le rendu a échoué."));
        }
        const { decoderBlob } = await import("../audio");
        const audio = await decoderBlob(new Blob([new Uint8Array(r.donnees)]), ctx.runtime);
        const rapport = r.rapport;
        const details: string[] = [
          `${partition.notes} ${en() ? "notes" : "notes"}`,
          `${audio.duration.toFixed(1)} s`,
          `${audio.sampleRate} Hz`,
          en() ? `seed ${graine}` : `graine ${graine}`,
        ];
        const sansParole = rapport?.sansParole ?? 0;
        if (sansParole > 0) {
          details.push(en()
            ? `${sansParole} ${sansParole > 1 ? "notes" : "note"} without lyrics, on the last vowel`
            : `${sansParole} ${sansParole > 1 ? "notes" : "note"} sans parole, sur la dernière voyelle`);
        }
        if (partition.microtons > 0) {
          details.push(en() ? `${partition.microtons} rounded microtones` : `${partition.microtons} microtons arrondis`);
        }
        if (partition.horsTessiture > 0) {
          details.push(en()
            ? `${partition.horsTessiture} notes outside C3-G5`
            : `${partition.horsTessiture} notes hors de C3-G5`);
        }
        if (rapport?.singerName) details.push(rapport.singerName);
        return {
          valeurs: [audio, tableDesPhonemes(rapport)],
          message: details.join(" · "),
        };
      } catch (erreur) {
        if (estAnnulation(erreur)) throw erreur;
        if (ctx.signal?.aborted) throw new ErreurAnnulation();
        return echec(messageEchecPont(erreur, CANAL));
      } finally {
        debrancher();
      }
    },
  }),
] as FicheAudio[]).map(avecDoc);

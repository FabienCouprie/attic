// plugins/qwen3-asr.ts — Le composant « Qwen3-ASR » : un audio en entrée, un texte en sortie.
//
// MÊME MOTEUR QUE « Transcrire », PRISE PLUS SIMPLE. Le pont `qwen3asr:transcrire` et le modèle
// Qwen3-ASR 0.6B existent déjà dans le dépôt ; ce composant-ci les expose seul, sous le nom du
// modèle, avec un seul port d'entrée et un seul port de sortie.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { octetsWav } from "./chanson-aides";
import { avecDoc } from "./notices";
import { annoncerModele } from "./message-modele";
import { messageEchecPont } from "./pont-electron";
import { parametreCalcul } from "./parametre-calcul";
import { relayerProgression } from "./progression-pont";
import type { ContexteDeRelais } from "./progression-pont";
import { entreeAudio, sansEntree } from "./lire-entree";

const CANAL = "qwen3asr:transcrire";

const api = () => (globalThis as unknown as { api?: Record<string, (...a: unknown[]) => Promise<unknown>> }).api;

/** Branche l'avancement du moteur sur celui du nœud, et rend de quoi se débrancher. */
function suivre(ctx: ContexteDeRelais) {
  return relayerProgression(ctx, api()?.qwen3AsrProgression);
}

export const fiches = ([
  fiche({
    id: "qwen3-asr",
    nomDicte: "transcription audio", nomDicteEn: "audio transcription",
    nom: "Qwen3-ASR", nomEn: "Qwen3-ASR",
    univers: "Autres", famille: "Speech to Text",
    resume: "Transcrit la parole reçue sur l'entrée audio avec Qwen3-ASR, et rend le texte.",
    resumeEn: "Transcribes the speech received on the audio input with Qwen3-ASR, and returns the text.",
    notice: "Le composant « Qwen3-ASR » transcrit la parole reçue sur l'entrée « Audio », d'après le "
      + "modèle Qwen3-ASR 0.6B. La langue est reconnue seule, parmi trente et une, sans réglage.\n\n"
      + "« Calcul » choisit le périphérique sur lequel le moteur tourne. Il change le temps de calcul "
      + "et non le texte rendu.\n\n"
      + "La sortie « Texte » rend la transcription.",
    noticeEn: "The « Qwen3-ASR » component transcribes the speech received on the « Audio » input, after "
      + "the Qwen3-ASR 0.6B model. The language is recognized by itself, among thirty-one, without a "
      + "setting.\n\n"
      + "« Compute » chooses the device the engine runs on. It changes the compute time and not the "
      + "returned text.\n\n"
      + "The « Text » output returns the transcription.",
    entrees: [{ nom: "Audio", nomEn: "Audio", type: "audio" }],
    sorties: [{ nom: "Texte", nomEn: "Text", type: "texte" }],
    parametres: [
      parametreCalcul(
        "Il change le temps de calcul et non le texte rendu.",
        "It changes the compute time and not the returned text."),
    ],
    async executer(ctx) {
      const pont = api();
      if (!pont?.qwen3AsrTranscrire) {
        return { valeurs: [null], erreur: true, message: traduire("msg.n_cessite_electron") };
      }
      const buffer = entreeAudio(ctx, 0);
      if (sansEntree(buffer)) return buffer;
      const audio = await octetsWav(buffer);
      if (!audio) {
        return { valeurs: [null], erreur: true, message: traduire("msg.aucune_entr_e_audio") };
      }

      await annoncerModele(ctx, "qwen3-asr", traduire("progress.parakeet.modele"));
      const debrancher = suivre(ctx);
      let r: { ok: boolean; texte?: string; releves?: { rtf: number | null }; journal?: string };
      try {
        r = await pont.qwen3AsrTranscrire({
          audio,
          calcul: ctx.paramTexte("Calcul", "").trim(),
        }) as typeof r;
      } catch (erreur) {
        return { valeurs: [null], erreur: true, message: messageEchecPont(erreur, CANAL) };
      } finally {
        debrancher();
      }
      if (!r.ok) {
        return { valeurs: [null], erreur: true, message: (r.journal ?? "").slice(-240) };
      }

      const texte = (r.texte ?? "").trim();
      if (!texte) {
        return { valeurs: [null], erreur: true, message: traduire("msg.dater.rienEntendu") };
      }
      return {
        valeurs: [texte],
        message: traduire("msg.transcrit_var_0_var_1", texte.slice(0, 60), texte.length > 60 ? "…" : ""),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

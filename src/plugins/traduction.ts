// plugins/traduction.ts — Node de traduction OPUS-MT dans « Autres » :
// texte → texte multilingue (paires de langues, modèle léger).

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { installerGardeWorker, terminerSurArret } from "./garde-worker";

let opusWorkers: Map<string, Worker> = new Map();

function getOpusWorker(modelId: string): Worker {
  if (!opusWorkers.has(modelId)) {
    const w = new Worker(new URL("../workers/opus-worker.js", import.meta.url), { type: "module" });
    // Un worker mort doit faire échouer la traduction, et sortir du cache : sinon le nœud attendrait
    // indéfiniment, et toutes les traductions suivantes de la même paire aussi.
    installerGardeWorker(w, () => { opusWorkers.delete(modelId); });
    opusWorkers.set(modelId, w);
  }
  return opusWorkers.get(modelId)!;
}

function libererOpusWorker(modelId: string): void {
  const w = opusWorkers.get(modelId);
  if (w) { w.terminate(); opusWorkers.delete(modelId); }
}

/**
 * L'anglais vers le portugais : le modèle d'une seule paire, `opus-mt-en-pt`, n'est plus publié (401, relevé le
 * 2026-12-21). Celui-ci traduit vers les langues romanes, et `code` lui dit laquelle.
 */
export const VERS_LE_PORTUGAIS = { model: "Xenova/opus-mt-en-ROMANCE", code: ">>pt<<" };

/**
 * L'anglais vers le japonais : FuguMT, de staka. `opus-mt-en-ja` n'est plus publié non plus, et
 * `opus-mt-en-jap`, essayé le 2026-12-21, ne connaît que la langue de la Bible.
 */
export const VERS_LE_JAPONAIS = { model: "Kadonox/fugumt-en-ja-onnx" };

// Les paires de langues : un modèle chacune, de 315 à 510 Mo
const Paires_OPUS: { id: string; nom: string; nomEn: string; model: string; code?: string }[] = [
  { id: "fr-en", nom: "Français → Anglais", nomEn: "French → English", model: "Xenova/opus-mt-fr-en" },
  { id: "en-fr", nom: "Anglais → Français", nomEn: "English → French", model: "Xenova/opus-mt-en-fr" },
  { id: "en-es", nom: "Anglais → Espagnol", nomEn: "English → Spanish", model: "Xenova/opus-mt-en-es" },
  { id: "es-en", nom: "Espagnol → Anglais", nomEn: "Spanish → English", model: "Xenova/opus-mt-es-en" },
  { id: "en-de", nom: "Anglais → Allemand", nomEn: "English → German", model: "Xenova/opus-mt-en-de" },
  { id: "de-en", nom: "Allemand → Anglais", nomEn: "German → English", model: "Xenova/opus-mt-de-en" },
  { id: "en-it", nom: "Anglais → Italien", nomEn: "English → Italian", model: "Xenova/opus-mt-en-it" },
  { id: "it-en", nom: "Italien → Anglais", nomEn: "Italian → English", model: "Xenova/opus-mt-it-en" },
  { id: "en-ja", nom: "Anglais → Japonais", nomEn: "English → Japanese", ...VERS_LE_JAPONAIS },
  { id: "ja-en", nom: "Japonais → Anglais", nomEn: "Japanese → English", model: "Xenova/opus-mt-ja-en" },
  { id: "en-zh", nom: "Anglais → Chinois", nomEn: "English → Chinese", model: "Xenova/opus-mt-en-zh" },
  { id: "zh-en", nom: "Chinois → Anglais", nomEn: "Chinese → English", model: "Xenova/opus-mt-zh-en" },
  { id: "en-ru", nom: "Anglais → Russe", nomEn: "English → Russian", model: "Xenova/opus-mt-en-ru" },
  { id: "ru-en", nom: "Russe → Anglais", nomEn: "Russian → English", model: "Xenova/opus-mt-ru-en" },
  { id: "en-pt", nom: "Anglais → Portugais", nomEn: "English → Portuguese", ...VERS_LE_PORTUGAIS },
  { id: "en-nl", nom: "Anglais → Néerlandais", nomEn: "English → Dutch", model: "Xenova/opus-mt-en-nl" },
  { id: "en-ar", nom: "Anglais → Arabe", nomEn: "English → Arabic", model: "Xenova/opus-mt-en-ar" },
  { id: "en-hi", nom: "Anglais → Hindi", nomEn: "English → Hindi", model: "Xenova/opus-mt-en-hi" },
];

export const fiches: FicheAudio[] = ([
  fiche({
    id: "traduction-opus", nom: "Traduction OPUS-MT", nomEn: "OPUS-MT Translation",
    univers: "Autres", famille: "Texte",
    resume: "Traduit un texte entre paires de langues (OPUS-MT, modèle léger).",
    resumeEn: "Translates text between language pairs (OPUS-MT, lightweight model).",
    entrees: [{ nom: "Texte", nomEn: "Text", type: "texte" }],
    sorties: [{ nom: "Texte", nomEn: "Text", type: "texte" }],
    parametres: [
      { nom: "Paire", nomEn: "Pair", type: "choix",
        // `optionIds` porte l'identité stable (« fr-en »), `options`/`optionsEn`
        // seulement l'affichage : les ids servaient jusqu'ici de libellés côté
        // français, qui voyait donc « fr-en » là où l'anglais lisait
        // « French → English » (le champ `nom` existait mais n'était pas utilisé).
        // `executer` compare toujours à `p.id`, que paramTexte renvoie désormais
        // quelle que soit la langue — et les projets déjà enregistrés stockent
        // justement cet id.
        optionIds: Paires_OPUS.map((p) => p.id),
        options: Paires_OPUS.map((p) => p.nom), optionsEn: Paires_OPUS.map((p) => p.nomEn),
        defaut: "fr-en",
        doc: "Paire de langues source → cible. Chaque paire a son modèle, de 315 à 510 Mo.",
        docEn: "Source → target language pair. Each pair has its own model, 315 to 510 MB." },
    ],
    async executer(ctx) {
      const texte = ctx.entree(0);
      if (typeof texte !== "string" || !texte.trim()) return { valeurs: [null], message: traduire("msg.branchez_un_texte_port_bleu") };
      const paireId = ctx.paramTexte("Paire", "fr-en");
      const paire = Paires_OPUS.find((p) => p.id === paireId) ?? Paires_OPUS[0];
      const w = getOpusWorker(paire.model);
      return terminerSurArret(w, ctx.signal, () => new Promise((resolve) => {
        const onMessage = (e: MessageEvent) => {
          const msg = e.data;
          if (msg.type === "progress") ctx.onProgress(msg.msg);
          else if (msg.type === "done") {
            libererOpusWorker(paire.model);
            resolve({ valeurs: [msg.text], message: traduire("msg.var_0_var_1_var_2_2", paire.nom, msg.text.slice(0, 60), msg.text.length > 60 ? "…" : "") });
          } else if (msg.type === "error") {
            libererOpusWorker(paire.model);
            resolve({ valeurs: [null], erreur: true, message: traduire("msg.erreur_opus_mt_var_0", msg.msg) });
          }
        };
        w.addEventListener("message", onMessage);
        w.postMessage({ text: texte, modelId: paire.model, code: paire.code });
      }));
   },
 }),
] as FicheAudio[]).map(avecDoc);

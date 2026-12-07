// plugins/ollama.ts — Nœud « LLM Ollama » : génération de texte via un serveur
// Ollama local (Llama, Qwen, Mistral, Phi…). L'appel HTTP passe par le main
// process (IPC) pour contourner la CSP et le CORS du renderer ; repli fetch
// direct en mode web/dev. Attic ne télécharge aucun modèle — c'est Ollama qui
// gère téléchargement, cache et exécution (hors du renderer → pas de saturation
// mémoire WASM, cf. modèles Transformers.js).
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";

// `format` : forçage de sortie côté décodeur Ollama ("json", ou un schéma
// JSON complet sur les versions récentes). Contrairement à une consigne dans
// le prompt (« réponds UNIQUEMENT en JSON »), c'est appliqué au niveau du
// GRAMMAIRE de génération — le modèle ne peut PAS produire de prose, même s'il
// « veut » raisonner à voix haute avant de répondre. Vérifié nécessaire contre
// un vrai serveur (qwen3:4b) : avec une simple consigne + /no_think + exemple,
// le modèle épuisait tout son budget de tokens en raisonnement libre sans
// jamais atteindre le JSON (voir prompt-graphe.ts:genererViaOllama).
// `keepAlive` : combien de temps Ollama garde le modèle chargé après la réponse, en secondes. Zéro le
// décharge aussitôt, ce qu'il faut quand un autre moteur a besoin de la carte juste après (voir
// `moss-mise-en-page.ts`) ; absent, le serveur garde le sien, cinq minutes.
export interface OptsOllama { model: string; prompt: string; thinking?: boolean; options?: Record<string, unknown>; timeout?: number; format?: "json" | Record<string, unknown>; keepAlive?: number }
export interface RepOllama { reponse?: string; erreur?: string }

export async function ollamaGenerer(opts: OptsOllama): Promise<RepOllama> {
  const api = (window as unknown as { api?: { ollamaGenerer?: (o: OptsOllama) => Promise<RepOllama> } }).api;
  if (api?.ollamaGenerer) return api.ollamaGenerer(opts); // Electron : passe par le main
  try {
    const r = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: opts.model,
        messages: [{ role: "user", content: opts.prompt }],
        stream: false,
        think: opts.thinking || false,
        options: opts.options || {},
        ...(opts.format ? { format: opts.format } : {}),
        ...(opts.keepAlive !== undefined ? { keep_alive: opts.keepAlive } : {}),
      }),
    });
    if (!r.ok) {
      let detail = "";
      try { const b = await r.json(); if (b && b.error) detail = ` — ${b.error}`; } catch { /* corps non-JSON */ }
      return { erreur: `Ollama HTTP ${r.status}${detail}` };
    }
    const d = await r.json();
    return { reponse: d?.message?.content ?? d?.response ?? "" };
  } catch (e) {
    return { erreur: `Serveur Ollama injoignable sur :11434 (lancez « ollama serve ») — ${(e as Error)?.message || e}` };
  }
}

export interface RepModelesOllama { modeles?: string[]; erreur?: string }

/**
 * La liste des modèles installés.
 *
 * MÊME REPLI QUE `ollamaGenerer`, ET POUR LA MÊME RAISON. La génération savait se passer du
 * processus principal en appelant le serveur directement ; la liste, elle, ne le savait pas, et
 * l'éditeur de code annonçait « demande l'application de bureau » hors d'Electron alors que le
 * serveur répondait très bien. Dans l'application rien ne change, c'est toujours le pont qui sert.
 */
export async function ollamaModeles(): Promise<RepModelesOllama> {
  const api = (window as unknown as { api?: { ollamaModeles?: () => Promise<RepModelesOllama> } }).api;
  if (api?.ollamaModeles) return api.ollamaModeles();
  try {
    const r = await fetch("http://127.0.0.1:11434/api/tags");
    if (!r.ok) return { erreur: `Ollama HTTP ${r.status}` };
    const d = await r.json();
    return { modeles: (d?.models ?? []).map((m: { name: string }) => m.name).filter(Boolean) };
  } catch (e) {
    return { erreur: `Serveur Ollama injoignable sur :11434 (lancez « ollama serve ») — ${(e as Error)?.message || e}` };
  }
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "ollama-llm", nomDicte: "modèle de langue local", nomDicteEn: "local language model", nom: "LLM Ollama", nomEn: "Ollama LLM",
    univers: "Autres", famille: "Texte",
    resume: "Génère du texte via un modèle local Ollama (Llama, Qwen, Mistral…).",
    resumeEn: "Generates text via a local Ollama model (Llama, Qwen, Mistral…).",
    notice: "Interroge un serveur Ollama local (port 11434). Installez Ollama (ollama.com), lancez « ollama serve », puis tirez un modèle : « ollama pull llama3.2 » ou « ollama pull qwen2.5 ». Le prompt vient du paramètre, ou de l'entrée texte si elle est connectée. ",
    noticeEn: "Queries a local Ollama server (port 11434). Install Ollama (ollama.com), run « ollama serve », then pull a model: « ollama pull llama3.2 » or « ollama pull qwen2.5 ». The prompt comes from the parameter, or from the text input if connected. ",
    entrees: [{ nom: "Prompt", nomEn: "Prompt", type: "texte", sousType: "prompt", requis: false }],
    sorties: [{ nom: "Texte", nomEn: "Text", type: "texte" }],
    parametres: [
      { nom: "Modèle", nomEn: "Model", type: "texte", defaut: "qwen3:4b",
        doc: "Nom du modèle Ollama installé (voir « ollama list »). Ex : llama3.2, qwen3:4b, mistral, phi3.",
        docEn: "Installed Ollama model name (see « ollama list »). E.g. llama3.2, qwen3:4b, mistral, phi3.", defautEn: "qwen3:4b" },
      { nom: "Prompt", nomEn: "Prompt", type: "texte", defaut: "Write the lyrics of a short song about the sea and freedom.",
        doc: "Instruction envoyée au modèle. Ignoré si une entrée texte est connectée.",
        docEn: "Instruction sent to the model. Ignored if a text input is connected.", defautEn: "Write the lyrics of a short song about the sea and freedom." },
      { nom: "Température", nomEn: "Temperature", plage: [0, 2], pas: 0.1, defaut: 0.8,
        doc: "Créativité. Élevée = plus varié/aléatoire ; basse = plus déterministe.",
        docEn: "Creativity. High = more varied/random; low = more deterministic." },
      { nom: "Max tokens", nomEn: "Max tokens", plage: [32, 8192], pas: 32, defaut: 4096,
        doc: "Longueur maximale de la réponse (num_predict). Les modèles avec thinking (Qwen3) ont besoin de plus de tokens.",
        docEn: "Maximum response length (num_predict). Models with thinking mode (Qwen3) need more tokens." },
      { nom: "Délai max", nomEn: "Timeout", plage: [30, 1800], pas: 30, defaut: 600, unite: "s",
        doc: "Délai avant abandon. Le premier appel à un modèle doit le charger en mémoire : comptez plusieurs minutes pour un gros modèle (Qwen3.6 = 24 Go). Les appels suivants sont bien plus rapides tant que le modèle reste résident.",
        docEn: "Timeout before aborting. The first call to a model must load it into memory: allow several minutes for a large model (Qwen3.6 = 24 GB). Subsequent calls are much faster while the model stays resident." },
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const prompt = (typeof entree === "string" && entree.trim()) ? entree : ctx.paramTexte("Prompt", "");
      if (!prompt.trim()) return { valeurs: [null], message: traduire("msg.aucun_prompt_param_tre_ou_entr_e_texte") };
      const model = ctx.paramTexte("Modèle", "llama3.2").trim() || "llama3.2";
      ctx.onProgress(traduire("progress.ollama_var_0", model));
      const res = await ollamaGenerer({
        model, prompt,
        options: { temperature: ctx.paramNombre("Température", 0.8), num_predict: ctx.paramNombre("Max tokens", 4096) },
        timeout: ctx.paramNombre("Délai max", 600) * 1000,
      });
      if (res.erreur) return { valeurs: [null], erreur: true, message: traduire("msg.ollama_var_0", res.erreur) };
      const texte = (res.reponse || "").trim();
      if (!texte) return { valeurs: [null], erreur: true, message: traduire("msg.r_ponse_vide_d_ollama_rifiez_le_mod_le_et_le_serveur") };
      return { valeurs: [texte], message: texte };
   },
 }),
] as FicheAudio[]).map(avecDoc);

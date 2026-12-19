// plugins/couleur-suno-ia.ts — Nœud « Couleur → Suno IA » :
// prend 1 ou 2 couleurs, utilise un LLM (DistilGPT-2) pour générer un script
// Suno/Udio avec variabilité (graine aléatoire). Combine la psychologie des
// couleurs (mapping statique) avec la créativité du LLM (génération textuelle).

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { installerGardeWorker, terminerSurArret } from "./garde-worker";
import { creerAleatoire } from "../core";
import { COULEURS, NOMS_COULEURS, IDS_COULEURS, cleCouleur, profilCouleur, fusionnerProfils, profilVersScript } from "../audio";

let worker: Worker | null = null;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("../workers/textgen-worker.js", import.meta.url), { type: "module" });
    // Le garde-fou transforme la mort du worker en erreur du nœud : sans lui, un worker qui meurt
    // avant de répondre laisse le nœud « en cours » pour toujours. `worker = null` pour que la
    // tentative suivante en reconstruise un, au lieu de reparler à un mort.
    installerGardeWorker(worker, () => { worker = null; });
  }
  return worker;
}

function makeRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

const COULEURS_EN = NOMS_COULEURS.map((c) => COULEURS[c].en);

export const fiches: FicheAudio[] = ([
  fiche({
    id: "couleur-suno-ia", nom: "Couleur → Son IA", nomEn: "Color → Sound AI",
    univers: "Autres", famille: "Génération",
    resume: "Génère un script Suno/Udio par IA depuis 1 ou 2 couleurs avec variabilité.",
    resumeEn: "Generates a Suno/Udio script via AI from 1 or 2 colors with variability.",
    entrees: [],
    sorties: [{ nom: "Script", nomEn: "Script", type: "texte" }],
    parametres: [
      { nom: "Couleur 1", nomEn: "Color 1", type: "choix",
        options: NOMS_COULEURS, optionsEn: COULEURS_EN, optionIds: IDS_COULEURS,
        defaut: "Bleu",
        doc: "Première couleur (mapping psychologique → émotion, mode, tempo, instruments, styles).",
        docEn: "First color (psychological mapping → emotion, mode, tempo, instruments, styles).", defautEn: "Blue" },
      { nom: "Couleur 2", nomEn: "Color 2", type: "choix",
        options: ["(aucune)", ...NOMS_COULEURS], optionsEn: ["(none)", ...COULEURS_EN],
        optionIds: ["aucune", ...IDS_COULEURS],
        defaut: "(aucune)",
        doc: "Seconde couleur facultative. Si présente, les profils sont fusionnés.",
        docEn: "Optional second color. If present, profiles are fused.", defautEn: "(none)" },
      { nom: "Variabilité", nomEn: "Variability", plage: [0, 100], pas: 1, defaut: 70, unite: "%",
        doc: "Contrôle la variabilité des scripts générés. Élevée = le LLM est plus créatif ; basse = reste proche du template.",
        docEn: "Controls variability of generated scripts. High = LLM is more creative; low = stays close to template." },
      { nom: "Graine", graine: true, nomEn: "Seed", plage: [0, 999999], pas: 1, defaut: 0,
        doc: "Graine aléatoire (0 = nouveau script à chaque exécution). Même graine = même script.",
        docEn: "Random seed (0 = new script each run). Same seed = same script." },
    ],
    async executer(ctx) {
      const c1Nom = ctx.paramTexte("Couleur 1", "Bleu");
      const c2Nom = ctx.paramTexte("Couleur 2", "(aucune)");
      const variabilite = ctx.paramNombre("Variabilité", 70);
      const graine = ctx.paramNombre("Graine", 0) || Math.floor(Math.random() * 99999) + 1;

      // 1. Construire le profil musical depuis les couleurs
      const p1 = profilCouleur(c1Nom);
      if (!p1) return { valeurs: [null], message: traduire("msg.couleur_1_inconnue_var_0", c1Nom) };

      // `cleCouleur` résout indifféremment l'id canonique, le nom français ou
      // l'anglais vers la clé de COULEURS — indexer COULEURS directement avec
      // la valeur du paramètre ne marchait qu'en français.
      const cle1 = cleCouleur(c1Nom)!;
      const cle2 = cleCouleur(c2Nom);
      let profil;
      let couleursLabel: string[];
      if (cle2) {
        const p2 = profilCouleur(c2Nom);
        if (!p2) return { valeurs: [null], message: traduire("msg.couleur_2_inconnue_var_0", c2Nom) };
        profil = fusionnerProfils(p1, p2, c1Nom, c2Nom, creerAleatoire(graine));
        couleursLabel = [COULEURS[cle1].en, COULEURS[cle2].en];
      } else {
        profil = p1;
        couleursLabel = [COULEURS[cle1].en];
      }

      // 2. Générer le script de base (template structuré)
      const scriptBase = profilVersScript(profil, couleursLabel, "en");

      // 3. Construire un prompt pour le LLM qui enrichit le script
      const temperature = 0.3 + (variabilite / 100) * 1.0; // 0.3 (stable) → 1.3 (créatif)
      const llmPrompt = `You are a music prompt engineer for Suno AI. Based on this color-inspired music profile, write a creative and unique Suno prompt. Add descriptive adjectives, mood words, and production details. Keep it under 200 words.

Color profile:
${scriptBase}

Write a single creative Suno prompt paragraph:`;

      // 4. Appeler le LLM (DistilGPT-2) via le worker
      ctx.onProgress(traduire("progress.g_n_ration_du_script_ia"));
      const w = getWorker();
      // Libellés traduits ici (le worker n'a pas accès au contexte i18n) ;
      // les {__VAR_N__} sont laissés en place, c'est le worker qui les remplit.
      const labels = {
        load: traduire("progress.textgen.load_model"),
        download: traduire("progress.textgen.download"),
        generate: traduire("progress.textgen.generate"),
        generate_pct: traduire("progress.textgen.generate_pct"),
      };
      const llmText = await terminerSurArret(w, ctx.signal, () => new Promise<string | null>((resolve) => {
        const requestId = makeRequestId();
        const onMessage = (e: MessageEvent) => {
          const msg = e.data;
          if (msg.requestId !== requestId) return;
          if (msg.type === "progress") ctx.onProgress(msg.msg);
          else if (msg.type === "done") {
            w.removeEventListener("message", onMessage);
            resolve(msg.text);
          } else if (msg.type === "error") {
            w.removeEventListener("message", onMessage);
            resolve(null);
          }
        };
        w.addEventListener("message", onMessage);
        w.postMessage({
          prompt: llmPrompt,
          modelId: "Xenova/distilgpt2",
          task: "text-generation",
          maxTokens: 120,
          temperature,
          repetitionPenalty: 1.4,
          labels,
          requestId,
        });
      }));

      // 5. Combiner le template structuré + l'enrichissement LLM
      let scriptFinal: string;
      if (llmText && llmText.length > 20) {
        scriptFinal = `=== Color → Suno AI Script ===
Colors: ${couleursLabel.join(" + ")}
Seed: ${graine}

--- Structured Profile ---
${scriptBase}

--- AI-Generated Prompt ---
${llmText}

--- Tags ---
${[...profil.styles.map((s: any) => s.en).map((s: string) => s.toLowerCase().replace(/\s+/g, "-")),
  profil.emotion.en.toLowerCase().replace(/[,×]/g, "").split(/\s+/).slice(0, 3).join("-"),
  profil.voix.en.toLowerCase().replace(/\s+/g, "-"),
].join(", ")}
`;
      } else {
        // Fallback : utiliser seulement le template si le LLM échoue
        scriptFinal = `=== Color → Suno Script ===\nColors: ${couleursLabel.join(" + ")}\nSeed: ${graine}\n\n${scriptBase}`;
      }

      return {
        valeurs: [scriptFinal],
        message: traduire("msg.script_g_n_r_var_0_graine_var_1_var_2_caract_res", couleursLabel.join(" + "), graine, scriptFinal.length),
      };
   },
 }),
] as FicheAudio[]).map(avecDoc);

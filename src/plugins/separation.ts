// plugins/separation.ts — Nœuds separation (issus du découpage de complements.ts).

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { annoncerModele } from "./message-modele";
import { avecDoc } from "./notices";
import { couperAuSignal } from "./arret-des-travaux";
import { lireModeleEmbarque } from "../modele-embarque";
import { fiches as isolationDeVoix } from "./isoler-voix";
import { entreeAudio, sansEntree } from "./lire-entree";
import { fichierManquant } from "./fichier-attendu";
import { inferer, telechargerDepuisUrl } from "./onnx-hors-fil";
import type { ResultatSeparation } from "../audio/ia";
import { apercusDeSorties } from "../audio/apercu-de-sorties";
import type { AffichageDesSorties } from "./formes-des-canaux";

/** Le paquet du manifeste que chaque choix de « Modèle » emploie. */
const PAQUETS: Record<string, string> = { "Demucs 6s": "htdemucs-6s", "Demucs (HT)": "htdemucs-fp16", "MDX-Net": "separation-mdx" };

const separateurSixPistes: FicheAudio[] = ([
  fiche({
    id: "separateur-ia", nom: "Séparateur IA", nomEn: "AI Separator", univers: "Traitement", famille: "Effets",
    resume: "Sépare les sources audio via IA (Demucs 4/6 stems, MDX-Net).",
    resumeEn: "Separates audio sources via AI (Demucs 4/6 stems, MDX-Net).",
    notice: "Sépare une piste en stems. Demucs (HT) = 4 pistes (batterie, basse, voix, autre). Demucs 6s = 6 pistes (batterie, basse, voix, autre, guitare, piano). MDX-Net = voix + instrumental. Les modèles par défaut se récupèrent par l'icône « Récupérer les modèles IA » de la barre d'outils : 258 Mo pour Demucs 6s, 166 Mo pour Demucs (HT), 30 Mo pour MDX-Net. Un modèle .onnx personnel se charge par le bouton du composant, ou par une URL. À la fin du calcul, une petite forme d'onde paraît en face de chaque sortie. Toutes ont la même échelle, celle de la plus forte crête du calcul, et leur hauteur suit la racine carrée du niveau : une piste faible reste visible, un résidu se réduit à un trait. Un trait gris signale une sortie muette, « non calculée » une sortie que le modèle choisi ne rend pas. Le survol donne la crête en décibels.",
    noticeEn: "Splits a track into stems. Demucs (HT) = 4 stems (drums, bass, vocals, other). Demucs 6s = 6 stems (drums, bass, vocals, other, guitar, piano). MDX-Net = vocals + instrumental. The default models are fetched with the « Fetch the AI models » icon of the toolbar: 258 MB for Demucs 6s, 166 MB for Demucs (HT), 30 MB for MDX-Net. An .onnx model of one's own is loaded from the node's button, or given by a URL. Once the computation is done, a small waveform appears beside each output. All of them share one scale, set by the highest peak of the computation, and their height follows the square root of the level: a quiet stem stays visible, a residue shrinks to a line. A grey line marks a silent output, « not computed » an output that the chosen model does not return. Hovering gives the peak in decibels.",
    // Ses sorties audio sont des pairs : aucune ne represente le noeud a elle seule, et un
    // lecteur generique en designerait une au hasard.
    sansApercuAudio: true,
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Batterie", nomEn: "Drums", type: "audio" },{ nom: "Basse", nomEn: "Bass", type: "audio" },{ nom: "Voix", nomEn: "Vocals", type: "audio" },{ nom: "Autre", nomEn: "Other", type: "audio" },{ nom: "Guitare", nomEn: "Guitar", type: "audio" },{ nom: "Piano", nomEn: "Piano", type: "audio" }],
    parametres: [
      { nom:"Modèle", nomEn:"Model", type:"choix", options:["Demucs 6s","Demucs (HT)","MDX-Net"], optionsEn:["Demucs 6s","Demucs (HT)","MDX-Net"], defaut:"Demucs 6s",
        doc:"Architecture de séparation. Demucs (HT) = 4 pistes, Demucs 6s = 6 pistes (+ guitare + piano), MDX-Net = voix/instrumental.",
        docEn:"Separation architecture. Demucs (HT) = 4 stems, Demucs 6s = 6 stems (+ guitar + piano), MDX-Net = vocals/instrumental.", defautEn: "Demucs 6s" },
      { nom:"URL du modèle", nomEn:"Model URL", type:"texte", defaut:"", doc:"Adresse d'un modèle .onnx, lue quand « Modèle » vaut MDX-Net. Vide = le modèle par défaut.", docEn:"Address of an .onnx model, read when « Model » is MDX-Net. Empty = the default model.", defautEn: "" },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0, { sorties: 6 }); if (sansEntree(a)) return a;
      const modele = ctx.paramTexte("Modèle","Demucs (HT)");
      const api = window.api;
      const nulls6 = [null,null,null,null,null,null];
      // CE QUE CONTIENT CHAQUE SORTIE, réduit une fois ici : la vue en face des ports n'a plus qu'à le dessiner
      // (`audio/apercu-de-sorties.ts`). Un échec n'en rend aucun, et les ports restent nus.
      const separe = async (valeurs: (AudioBuffer | null)[], message: string) =>
        ({ valeurs, message, affichage: { apercus: await apercusDeSorties(a, valeurs) } satisfies AffichageDesSorties });

      // UN MODÈLE NOMMÉ QUE LE NŒUD NE PORTE PLUS échoue et se nomme, au lieu du MDX embarqué (V4).
      const manque = modele === "MDX-Net" ? fichierManquant(ctx, "modele", { sorties: 6, cle: "msg.modele_introuvable", cleSansChemin: "msg.modele_introuvable_sans_chemin" }) : null;
      if (manque) return manque;
      // TROIS PAQUETS POUR CE SEUL NŒUD, et le réglage « Modèle » dit lequel sert : les deux autres sont
      // écartés, sans quoi l'annonce réclamait 454 Mo pour un MDX-Net de 30. Un modèle personnel, par
      // le bouton ou par une URL, les écarte tous les trois.
      const personnel = modele === "MDX-Net" && !!(ctx.noeud.data.modeleFichier || ctx.paramTexte("URL du modèle", ""));
      await annoncerModele(ctx, "separateur-ia", "", Object.entries(PAQUETS).filter(([m]) => personnel || m !== modele).map(([, p]) => p));

      // ── Demucs 4-stem (natif) ──
      if (modele === "Demucs (HT)") {
        if (!api?.separerDemucs) return { valeurs:nulls6, message:traduire("msg.demucs_n_cessite_l_application_de_bureau") };
        const canaux: Float32Array[] = [];
        for (let ch = 0; ch < a.numberOfChannels; ch++) canaux.push(a.getChannelData(ch));
        ctx.onProgress(traduire("progress.s_paration_demucs_4_stem_natif"));
        const rep = await couperAuSignal(ctx.signal, () => api.separerDemucs({ utiliserModeleEmbarque: true, canaux }));
        if (!rep?.ok) return { valeurs:nulls6, message: rep?.erreur || "Échec Demucs." };
        const versBuffer = (st: [Float32Array, Float32Array] | null): AudioBuffer | null => {
          if (!st) return null;
          const buf = new AudioBuffer({ numberOfChannels: 2, length: st[0].length, sampleRate: a.sampleRate });
          buf.copyToChannel(new Float32Array(st[0]), 0);
          buf.copyToChannel(new Float32Array(st[1]), 1);
          return buf;
        };
        const s = rep.stems;
        return separe([versBuffer(s.batterie), versBuffer(s.basse), versBuffer(s.voix), versBuffer(s.autre), null, null], traduire("msg.s_par_4_pistes_batterie_basse_voix_autre"));
      }

      // ── Demucs 6-stem (natif) ──
      if (modele === "Demucs 6s") {
        if (!api?.separerDemucs) return { valeurs:nulls6, message:traduire("msg.demucs_6s_n_cessite_l_application_de_bureau") };
        const canaux: Float32Array[] = [];
        for (let ch = 0; ch < a.numberOfChannels; ch++) canaux.push(a.getChannelData(ch));
        ctx.onProgress(traduire("progress.s_paration_demucs_6_stem_natif"));
        const rep = await couperAuSignal(ctx.signal, () => api.separerDemucs({ utiliserModeleEmbarque: true, canaux, modele6s: true }));
        if (!rep?.ok) return { valeurs:nulls6, message: rep?.erreur || "Échec Demucs 6s." };
        const versBuffer = (st: [Float32Array, Float32Array] | null): AudioBuffer | null => {
          if (!st) return null;
          const buf = new AudioBuffer({ numberOfChannels: 2, length: st[0].length, sampleRate: a.sampleRate });
          buf.copyToChannel(new Float32Array(st[0]), 0);
          buf.copyToChannel(new Float32Array(st[1]), 1);
          return buf;
        };
        const s = rep.stems;
        return separe([versBuffer(s.batterie), versBuffer(s.basse), versBuffer(s.voix), versBuffer(s.autre), versBuffer(s.guitare), versBuffer(s.piano)], traduire("msg.s_par_6_pistes_batterie_basse_voix_autre_guitare_piano"));
      }

      // ── MDX-Net : par le worker d'inférence, hors du fil (modèle plus léger) ──
      const url = ctx.paramTexte("URL du modèle","");
      let octets: ArrayBuffer | null = null;
      const fichier = ctx.noeud.data.modeleFichier as File | undefined;
      if (fichier) {
        octets = await fichier.arrayBuffer();
      } else if (url) {
        ctx.onProgress(traduire("progress.chargement_du_mod_le"));
        octets = await telechargerDepuisUrl(url, (p: number) => ctx.onProgress(traduire("progress.mod_le_var_0", Math.round(p))));
      } else {
        ctx.onProgress(traduire("progress.chargement_du_mod_le_mdx_embarqu"));
        // Par le processus principal dans l'app : `fetch("oonx/…")` ne trouve pas
        // le modèle une fois installée — voir modele-embarque.ts.
        octets = await lireModeleEmbarque("oonx/modele-separation.onnx");
      }
      if (!octets) return { valeurs:nulls6, message:traduire("msg.mod_le_mdx_non_disponible") };
      ctx.onProgress(traduire("progress.pr_paration_de_la_session"));
      const canaux = Array.from({ length: a.numberOfChannels }, (_, c) => a.getChannelData(c));
      const r = await inferer<ResultatSeparation>(
        { type: "separer-mdx", cle: modele, modele: octets, fournisseur: "Auto", canaux },
        { signal: ctx.signal, surAvancement: (p) => ctx.onProgress(traduire("progress.s_paration_var_0", Math.round(p))) },
      );
      // Les pistes reviennent en tableaux, un worker n'ayant pas d'`AudioBuffer`.
      const enSon = (piste: Float32Array[] | null): AudioBuffer | null => {
        if (!piste) return null;
        const buf = new AudioBuffer({ numberOfChannels: piste.length, length: piste[0].length, sampleRate: a.sampleRate });
        piste.forEach((c, i) => buf.copyToChannel(new Float32Array(c), i));
        return buf;
      };
       return separe([null, null, enSon(r.voix), enSon(r.autre), null, null], traduire("msg.s_par_voix_instrumental"));
   },
 }),
] as FicheAudio[]).map(avecDoc);

// LE SÉPARATEUR DE VOIX SORT PAR ICI, avec celui à six pistes dont il est le proche : tous deux
// défont un mélange par un modèle appris. Le registre de `index.ts` dépasse la norme de taille et
// n'a donc pas le droit de grossir ; ce qu'on y ajouterait va ailleurs, et l'ailleurs d'une famille
// est sa propre entrée.
export const fiches = [...separateurSixPistes, ...isolationDeVoix];

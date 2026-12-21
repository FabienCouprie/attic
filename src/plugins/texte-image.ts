// plugins/texte-image.ts — Nœud de génération d'image texte→image via SDXS-512
// (ONNX Runtime, dans son processus de calcul). Pipeline lourd (encodeur CLIP + UNet 1 pas
// + décodeur TAESD) exécuté en natif — voir electron/sdxs-image.cjs.
//
// Modèle pris par l'icône des modèles, sur la release `assets` (~680 Mo, quantifié int8) : l'installeur
// ne le porte pas.
// L'utilisateur peut aussi choisir un autre paquet via le paramètre « Chemin modèle »,
// pourvu qu'il soit rangé dans le dossier des modèles (D16-A).
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { annoncerModele } from "./message-modele";
import { avecDoc } from "./notices";
import { couperAuSignal } from "./arret-des-travaux";
import { estAnnulation } from "../core/annulation";
import { parametreCalculDirectML } from "./parametre-calcul";

function fileDepuisRgba(rgba: ArrayLike<number>, width: number, height: number, nom: string): Promise<File> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) {
      reject(new Error("Contexte 2D indisponible"));
      return;
    }
    const imageData = new ImageData(Uint8ClampedArray.from(rgba), width, height);
    ctx2d.putImageData(imageData, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Canvas.toBlob a retourné null"));
        return;
      }
      resolve(new File([blob], nom, { type: "image/png" }));
    }, "image/png");
  });
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "texte-image",
    nom: "Texte → image",
    nomEn: "Text to image",
    univers: "Entrées",
    famille: "Image",
    resume: "Génère une image 512×512 à partir d’un prompt texte via SDXS-512 (ONNX, 1 pas, local).",
    resumeEn: "Generates a 512×512 image from a text prompt using SDXS-512 (ONNX, 1 step, local).",
    entrees: [{ nom: "Prompt", nomEn: "Prompt", type: "texte", sousType: "prompt", requis: false }],
    sorties: [{ nom: "Image", type: "image" }],
    parametres: [
      {
        nom: "Prompt", nomEn: "Prompt", type: "texte", defaut: "a red apple on a wooden table, photo",
        doc: "Description textuelle de l’image à générer (en anglais pour de meilleurs résultats).",
        docEn: "Text description of the image to generate (English for best results).", defautEn: "a red apple on a wooden table, photo",
      },
      {
        nom: "Graine", graine: true, nomEn: "Seed", type: "curseur", plage: [-1, 999999], pas: 1, defaut: -1,
        doc: "Graine aléatoire. -1 = aléatoire.",
        docEn: "Random seed. -1 = random.",
      },
      {
        // UN DOSSIER PRIS DANS CELUI DES MODÈLES, ET NULLE PART AILLEURS (D16-A) : un graphe reçu pose ce
        // réglage, et le dossier qu'il nommait s'ouvrait en natif, où qu'il soit. C'est le principal
        // qui juge, et non le sélecteur : voir `electron/chemin-de-modele.cjs`.
        nom: "Chemin modèle", nomEn: "Model path", type: "dossier", defaut: "",
        doc: "Dossier d’un paquet SDXS-512 rangé dans le dossier des modèles, sous oonx/ (vide = le modèle par défaut, oonx/sdxs-512-texte-image). Un dossier pris ailleurs est refusé.",
        docEn: "Folder of an SDXS-512 bundle kept in the models folder, under oonx/ (empty = the default model, oonx/sdxs-512-texte-image). A folder taken elsewhere is refused.", defautEn: "",
      },
      parametreCalculDirectML(
        "Sur une carte graphique dédiée de six gigaoctets, l'image se rend en un tiers de seconde, contre une douzaine de secondes au processeur ; la première image coûte quelques secondes de plus, le temps que le pilote compile.",
        "On a dedicated graphics card with six gigabytes, the image renders in a third of a second, against a dozen seconds on the processor; the first image costs a few seconds more, while the driver compiles.",
      ),
    ],
    async executer(ctx) {
      const api = typeof window !== "undefined" ? window.api : null;
      if (!api?.genererImageSdxs) {
        return { valeurs: [null], erreur: true, message: traduire("msg.texte_image_n_cessite_l_application_de_bureau") };
      }

      const promptEntree = ctx.entree(0);
      const prompt = typeof promptEntree === "string" && promptEntree.trim()
        ? promptEntree
        : ctx.paramTexte("Prompt", "a red apple on a wooden table, photo");
      let seed = ctx.paramNombre("Graine", -1);
      if (seed < 0) seed = Math.floor(Math.random() * 1_000_000);
      const modelPath = ctx.paramTexte("Chemin modèle", "");

      // Un paquet nommé par « Chemin modèle » remplace celui du manifeste, qui n'est alors pas demandé.
      await annoncerModele(ctx, "texte-image", traduire("progress.g_n_ration_image_en_cours"), modelPath.trim() ? ["sdxs-512"] : []);

      try {
        const rep = await couperAuSignal(ctx.signal, () => api.genererImageSdxs({
          prompt, seed, modelPath,
          calcul: ctx.paramTexte("Calcul", "auto") || "auto",
        }));
        if (!rep?.ok) {
          const messageErreur = rep?.erreur ?? "inconnue";
          const estIntrouvable = typeof messageErreur === "string" && messageErreur.includes("introuvable");
          return {
            valeurs: [null], erreur: true,
            message: estIntrouvable ? traduire("msg.texte_image_mod_le_introuvable") : traduire("msg.erreur_texte_image_var_0", messageErreur),
          };
        }
        const fichier = await fileDepuisRgba(rep.rgba, rep.width, rep.height, `texte-image-${seed}.png`);
        // UN TEXTE COUPÉ SE DIT (T14-A) : sans quoi une scène décrite en fin de texte manque à l'image, et
        // rien n'explique pourquoi.
        const coupe = rep.texteLuJusqua ? traduire("msg.texte_trop_long_var_0", rep.texteLuJusqua) : "";
        return {
          valeurs: [fichier],
          message: traduire("msg.texte_image_seed_var_0", seed) + coupe,
        };
      } catch (err: any) {
        if (estAnnulation(err)) throw err;
        return { valeurs: [null], erreur: true, message: traduire("msg.erreur_texte_image_var_0", err?.message ?? err) };
      }
    },
  }),
] as FicheAudio[]).map(avecDoc);

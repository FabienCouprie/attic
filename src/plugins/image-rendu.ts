// plugins/image-rendu.ts — Nœud « Rendu image » : affiche une image reçue sur
// son entrée et la transmet inchangée sur sa sortie. Permet de visualiser une
// image n'importe où dans le graphe sans interruption de la chaîne.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "rendu-image", nomDicteEn: "image rendering",
    nom: "Rendu image",
    nomEn: "Image Renderer",
    univers: "Visualisation",
    famille: "Image",
    resume: "Affiche une image et la transmet inchangée.",
    resumeEn: "Displays an image and passes it through unchanged.",
    entrees: [{ nom: "Image", type: "image" }],
    sorties: [{ nom: "Image", type: "image" }],
    parametres: [],
    async executer(ctx) {
      const image = ctx.entree(0);
      if (!(image instanceof File)) {
        return { valeurs: [null], message: traduire("msg.connecter.image") };
      }
      return {
        valeurs: [image],
        message: traduire("msg.fichier.taille", image.name, image.size.toLocaleString()),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

// plugins/entree-pdf.ts — Nœud d'entrée PDF : charge un fichier .pdf depuis
// l'inspecteur et le transmet sur sa sortie 'Fichier' (type générique
// "fichier", déjà enregistré dans le registre de flux mais jusqu'ici inutilisé
// par aucun nœud).
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { avecDoc } from "./notices";
import { fichierManquant } from "./fichier-attendu";
import { traduire } from "../i18n";

const entreesPdf: FicheAudio[] = [
  fiche({
    id: "entree-pdf",
    nom: "Entrée PDF",
    nomEn: "PDF input",
    univers: "Entrées",
    famille: "Texte",
    resume: "Charge un fichier PDF et le transmet sur sa sortie.",
    resumeEn: "Loads a PDF file and passes it to its output.",
    entrees: [],
    sorties: [{ nom: "Fichier", nomEn: "File", type: "fichier" }],
    parametres: [
      { nom: "Chemin", nomEn: "Path", type: "texte", defaut: "", defautEn: "", hidden: true,
        doc: "Chemin du fichier PDF chargé depuis l'inspecteur.",
        docEn: "Path of the PDF file loaded from the inspector." },
    ],
    async executer(ctx) {
      const fichier = ctx.noeud.data.pdfFichier as File | undefined;
      if (!fichier) {
        // UN PDF NOMMÉ QUE LE NŒUD NE PORTE PLUS se nomme ; l'erreur n'avait pas de message (V4).
        return fichierManquant(ctx, "pdf", { cheminRegle: ctx.paramTexte("Chemin", "") }) ?? { valeurs: [null], erreur: true };
      }
      return {
        valeurs: [fichier],
        message: traduire("msg.fichier.taille", fichier.name, fichier.size.toLocaleString()),
      };
    },
  }),
];

export const fiches: FicheAudio[] = entreesPdf.map(avecDoc) as FicheAudio[];

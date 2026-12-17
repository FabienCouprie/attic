// plugins/texte-image-klein.ts — Une image tirée d'un texte ou d'une image, par FLUX.2 [klein] 4B.
//
// LE MOTEUR EST stable-diffusion.cpp, lancé par le processus principal (`electron/sdcpp.cjs`). Le
// transformeur Klein 4B distillé est publié sous Apache-2.0 ; il partage le VAE de FLUX.2 avec
// MOSS-Image et demande Qwen3-4B comme encodeur de texte. Sans image d'entrée il tire depuis le
// bruit ; avec l'entrée « Image », il édite l'image de référence selon le prompt (`-r`).
import { fiche, reglagePartage } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { resoudreGraine } from "../core/hasard";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { annoncerModele } from "./message-modele";
import { messageEchecPont } from "./pont-electron";
import { parametreCalcul } from "./parametre-calcul";
import { relayerProgression } from "./progression-pont";

const CANAL = "sdcpp:klein";

const PROMPT_DEFAUT = "an old brass gramophone in a dusty attic, morning light, film photography";

const COTE_DEFAUT = 1024;
const ETAPES_DEFAUT = 4;
const GUIDAGE_DEFAUT = 1;

const api = () => (globalThis as unknown as { api?: Record<string, (...a: unknown[]) => Promise<unknown>> }).api;

/** Une image que le moteur ne sait pas lire : il refuse le SVG avant même de charger ses poids. */
const estSvg = (f: File) => f.type === "image/svg+xml" || /\.svgz?$/i.test(f.name);

const cote = <N extends string>(nom: N, nomEn: string, doc: string, docEn: string) => reglagePartage({
  nom, nomEn, type: "curseur" as const, plage: [256, 1536], pas: 64, defaut: COTE_DEFAUT, unite: "px", doc, docEn,
});

export const fiches = ([
  fiche({
    id: "texte-image-klein", nom: "Texte → image (Klein)", nomEn: "Text to image (Klein)",
    univers: "Entrées", famille: "Image",
    resume: "Tire une image d'un texte ou transforme une image par le texte, avec FLUX.2 [klein] 4B.",
    resumeEn: "Draws an image from a text or edits an image with the text, using FLUX.2 [klein] 4B.",
    notice: "Le composant « Texte → image (Klein) » tire une image d'un texte reçu sur l'entrée « Prompt », "
      + "ou transforme l'image reçue sur l'entrée « Image » selon ce texte, avec FLUX.2 [klein] 4B.\n\n"
      + "« Prompt » décrit l'image ou la transformation demandée. L'entrée « Prompt » remplace le réglage "
      + "quand elle reçoit un texte. Le modèle a appris en anglais.\n\n"
      + "L'entrée « Image », facultative, donne l'image de référence à transformer. Le PNG, le JPEG et le "
      + "WebP sont lus ; une image SVG est refusée. Sans image, le modèle part du bruit seul.\n\n"
      + "« Largeur » et « Hauteur » fixent la taille de l'image, ramenée à un multiple de seize. Le modèle "
      + "a appris sur 1024 pixels de côté.\n\n"
      + "« Étapes » est le nombre de pas de débruitage. Le modèle distillé emploie quatre étapes.\n\n"
      + "« Guidage » règle à quel point l'image suit le texte. Le modèle distillé emploie un guidage de 1.\n\n"
      + "« Graine » fixe le tirage de départ. À moins un, elle est tirée au sort, et le message dit laquelle "
      + "a servi. La même graine rend la même image sur un même périphérique de calcul.\n\n"
      + "« Calcul » nomme le périphérique employé.\n\n"
      + "À la première exécution, les fichiers du modèle sont téléchargés, et le message en annonce le poids. "
      + "La sortie « Image » rend un PNG. Le message donne la graine retenue et la taille, et signale "
      + "l'image de référence quand elle a servi.",
    noticeEn: "The « Text to image (Klein) » component draws an image from a text received on the « Prompt » "
      + "input, or edits the image received on the « Image » input according to that text, with FLUX.2 "
      + "[klein] 4B.\n\n"
      + "« Prompt » describes the image or the requested transformation. The « Prompt » input replaces the "
      + "setting when it receives a text. The model learned in English.\n\n"
      + "The optional « Image » input gives the reference image to edit. PNG, JPEG and WebP are read; an SVG "
      + "image is refused. Without an image, the model starts from noise alone.\n\n"
      + "« Width » and « Height » set the image size, rounded to a multiple of sixteen. The model learned on "
      + "1024 pixels a side.\n\n"
      + "« Steps » is the number of denoising steps. The distilled model uses four steps.\n\n"
      + "« Guidance » sets how closely the image follows the text. The distilled model uses a guidance of 1.\n\n"
      + "« Seed » fixes the starting draw. At minus one, it is drawn at random, and the message says which one "
      + "was used. The same seed gives the same image on the same compute device.\n\n"
      + "« Compute » names the device used.\n\n"
      + "On the first run, the model files are downloaded, and the message announces their weight. The « Image » "
      + "output returns a PNG. The message gives the seed used and the size, and mentions the reference image "
      + "when one was used.",
    entrees: [
      { nom: "Prompt", nomEn: "Prompt", type: "texte", sousType: "prompt", requis: false },
      { nom: "Image", nomEn: "Image", type: "image", requis: false },
    ],
    sorties: [{ nom: "Image", nomEn: "Image", type: "image" }],
    parametres: [
      { nom: "Prompt", nomEn: "Prompt", type: "texte", defaut: PROMPT_DEFAUT, defautEn: PROMPT_DEFAUT,
        doc: "La description de l'image ou de la transformation demandée. Le modèle a appris en anglais.",
        docEn: "The description of the image or requested transformation. The model learned in English." },
      cote("Largeur", "Width",
        "La largeur de l'image, ramenée à un multiple de seize. Le modèle a appris sur 1024 pixels de côté.",
        "The width of the image, rounded to a multiple of sixteen. The model learned on 1024 pixels a side."),
      cote("Hauteur", "Height",
        "La hauteur de l'image, ramenée à un multiple de seize. Le modèle a appris sur 1024 pixels de côté.",
        "The height of the image, rounded to a multiple of sixteen. The model learned on 1024 pixels a side."),
      { nom: "Étapes", nomEn: "Steps", type: "curseur", plage: [1, 20], pas: 1, defaut: ETAPES_DEFAUT, unite: "",
        doc: "Le nombre de pas de débruitage. Le modèle distillé emploie quatre étapes.",
        docEn: "The number of denoising steps. The distilled model uses four steps." },
      { nom: "Guidage", nomEn: "Guidance", type: "curseur", plage: [1, 10], pas: 0.5, defaut: GUIDAGE_DEFAUT, unite: "",
        doc: "À quel point l'image suit le texte. Le modèle distillé emploie un guidage de 1.",
        docEn: "How closely the image follows the text. The distilled model uses a guidance of 1." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "curseur", plage: [-1, 999999], pas: 1, defaut: -1,
        doc: "Le tirage de départ. À moins un, il est tiré au sort et le message dit lequel a servi.",
        docEn: "The starting draw. At minus one, it is drawn at random and the message says which one was used." },
      parametreCalcul(),
    ],
    async executer(ctx) {
      const pont = api();
      if (!pont?.sdcppKlein) {
        return { valeurs: [null], erreur: true, message: traduire("msg.n_cessite_electron") };
      }
      const entree = ctx.entree(0);
      const prompt = typeof entree === "string" && entree.trim() ? entree.trim()
        : ctx.paramTexte("Prompt", PROMPT_DEFAUT).trim();
      if (!prompt) return { valeurs: [null], erreur: true, message: traduire("msg.klein.sans_prompt") };
      const image = ctx.entree(1);
      const fichier = image instanceof Blob && image.size > 0 ? image : null;
      if (fichier instanceof File && estSvg(fichier)) {
        return { valeurs: [null], erreur: true, message: traduire("msg.klein.depart_svg") };
      }
      const reference = fichier ? new Uint8Array(await fichier.arrayBuffer()) : undefined;
      const graine = resoudreGraine(ctx.paramNombre("Graine", -1));
      const largeur = Math.round(ctx.paramNombre("Largeur", COTE_DEFAUT) / 16) * 16;
      const hauteur = Math.round(ctx.paramNombre("Hauteur", COTE_DEFAUT) / 16) * 16;

      await annoncerModele(ctx, "texte-image-klein", traduire("progress.klein"));
      const debrancher = relayerProgression(ctx, pont.sdcppKleinProgression);
      let r: { ok: boolean; png?: Uint8Array; journal?: string };
      try {
        r = await pont.sdcppKlein({
          prompt,
          ...(reference ? { reference } : {}),
          graine,
          etapes: Math.round(ctx.paramNombre("Étapes", ETAPES_DEFAUT)),
          guidage: ctx.paramNombre("Guidage", GUIDAGE_DEFAUT),
          largeur, hauteur,
          calcul: ctx.paramTexte("Calcul", "").trim(),
        }) as typeof r;
      } catch (erreur) {
        return { valeurs: [null], erreur: true, message: messageEchecPont(erreur, CANAL) };
      } finally {
        debrancher();
      }
      if (!r.ok || !r.png) {
        return { valeurs: [null], erreur: true, message: (r.journal ?? "").slice(-240) };
      }
      const rendu = new File([new Uint8Array(r.png) as unknown as BlobPart], `klein-${graine}.png`, { type: "image/png" });
      const message = traduire("msg.klein.fait", graine, largeur, hauteur)
        + (fichier ? traduire("msg.klein.depart") : "");
      return { valeurs: [rendu], message };
    },
  }),
] as FicheAudio[]).map(avecDoc);

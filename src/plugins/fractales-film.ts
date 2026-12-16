// plugins/fractales-film.ts — Le générateur vidéo à figures fractales.
//
// Le dessin vit dans `audio/fractales-film.ts` et l'encodage dans `audio/video-rendu.ts`, éprouvés ;
// ce fichier n'est que la prise. Comme le générateur vidéo du cercle, le composant n'a aucun port
// d'entrée : il se suffit à lui-même et rend un film muet sur sa sortie « Vidéo ».

import type { AffichageFilm } from "./formes-des-canaux";
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { Respiration } from "../core/respirer";
import { pulsations, type OptionsPulsations } from "../audio/cercle-pulsant";
import {
  dessinerFractal, etatFractalALInstant, figureDepuisNom, NOMS_FIGURES_FRACTALES,
  NOMS_FIGURES_FRACTALES_EN, FIGURES_FRACTALES, type OptionsFilmFractal,
} from "../audio/fractales-film";
import { paletteDepuisPrompt } from "./pochette-palettes";
import { creerAleatoire } from "../core/hasard";
import { encoderFilm, nombreDImages } from "../audio/video-rendu";
import { enMo } from "../core/octets";

const en = () => langueCourante() === "en";

const DEFINITIONS: Record<string, { l: number; h: number }> = {
  "960 × 540": { l: 960, h: 540 },
  "1280 × 720": { l: 1280, h: 720 },
  "1920 × 1080": { l: 1920, h: 1080 },
};

export const fiches: FicheAudio[] = ([
  fiche({
    id: "fractales-film",
    nom: "Générateur vidéo fractal", nomEn: "Fractal Video Generator",
    univers: "Collections", famille: "Export",
    resume: "Dessine une suite de figures fractales animées, image par image, et rend un film MP4 muet.",
    resumeEn: "Draws a succession of animated fractal figures, frame by frame, and returns a silent MP4 film.",
    notice: "Fabrique un film muet : six figures fractales se succèdent à l'écran, rendues en MP4.\n\nLe cycle parcourt le Flocon de Koch, le Triangle de Sierpiński, la Poussière de Cantor, la Courbe du dragon, la Fougère de Barnsley et l'Ensemble de Mandelbrot. Chaque figure se construit pendant sa durée : les récurrences descendent niveau par niveau, la fougère se densifie point par point, l'ensemble de Mandelbrot grandit par un zoom. La rémanence laisse les traits précédents s'effacer sous la figure suivante, et la composition additive éclaircit les croisements.\n\n« Durée » fixe la durée du film, « Durée par figure » le temps passé sur chaque figure avant de passer à la suivante, et « Profondeur » la finesse de la récurrence. « Figure de départ » choisit celle par laquelle le cycle commence.\n\n« Pulsation initiale », « Pulsation finale », « Teinte », « Parcours de teinte », « Saturation », « Clarté », « Respiration » et « Graine » règlent la suite de pulsations dont dépendent l'échelle et la couleur des figures. « Prompt » donne quelques mots dont se déduit la palette ; laissé vide, la couleur suit la teinte des pulsations.\n\n« Définition » et « Cadence » fixent le nombre d'images à calculer, la durée multipliée par la cadence. « Débit » fixe le poids du fichier, en mégabits par seconde. « Rémanence » règle la longueur des traînées : haute, l'image s'efface vite ; basse, tout traîne.\n\nLa sortie « Vidéo » rend le film. Il se regarde aussi dans le composant et s'enregistre par son bouton ; tant qu'il n'est pas enregistré, le fichier n'existe qu'en mémoire. Le message donne le nombre d'images, le poids et le temps de calcul.",
    noticeEn: "Builds a silent film: six fractal figures follow one another on screen, rendered as MP4.\n\nThe cycle runs through the Koch snowflake, the Sierpinski triangle, Cantor dust, the Dragon curve, the Barnsley fern and the Mandelbrot set. Each figure is built during its time: the recursions descend level by level, the fern thickens point by point, the Mandelbrot set grows through a zoom. Trailing lets the previous strokes fade beneath the next figure, and additive composition brightens crossings.\n\n« Duration » sets the length of the film, « Time per figure » the time spent on each figure before moving to the next, and « Depth » the fineness of the recursion. « Starting figure » chooses the one the cycle begins with.\n\n« Initial rate », « Final rate », « Hue », « Hue journey », « Saturation », « Lightness », « Breathing » and « Seed » set the series of pulses that the figures' scale and colour depend on. « Prompt » gives a few words from which the palette is deduced; left empty, the colour follows the pulses' hue.\n\n« Definition » and « Frame rate » set the number of frames to compute, the duration times the rate. « Bitrate » sets the file's weight, in megabits per second. « Trailing » sets how long the trails last: high, the image clears fast; low, everything trails.\n\nThe « Video » output returns the film. It is also watched inside the node and saved by its button; until it is saved, the file exists only in memory. The message gives the number of frames, the weight and the computing time.",
    entrees: [],
    sorties: [{ nom: "Vidéo", nomEn: "Video", type: "video" }],
    // Un film de plusieurs mégaoctets ne se garde pas d'une exécution à l'autre.
    jamaisCache: true,
    parametres: [
      { nom: "Durée", nomEn: "Duration", type: "curseur", plage: [2, 120], pas: 1, defaut: 20, unite: "s",
        doc: "Durée du film. Elle multiplie la cadence pour donner le nombre d'images à calculer.",
        docEn: "Length of the film. It multiplies the frame rate to give the number of frames to compute." },
      { nom: "Durée par figure", nomEn: "Time per figure", type: "curseur", plage: [0.5, 10], pas: 0.1, defaut: 3, unite: "s",
        doc: "Temps pendant lequel une figure occupe l'écran avant la suivante. Le cycle des six figures recommence après la sixième.",
        docEn: "Time a figure fills the screen before the next one. The six-figure cycle starts over after the sixth." },
      { nom: "Profondeur", nomEn: "Depth", type: "curseur", plage: [1, 5], pas: 1, defaut: 4,
        doc: "Finesse de la récurrence de chaque figure. Plus elle est haute, plus les niveaux descendent bas et plus le dessin coûte de calcul.",
        docEn: "Fineness of each figure's recursion. The higher it is, the deeper the levels go and the more the drawing costs." },
      { nom: "Figure de départ", nomEn: "Starting figure", type: "choix",
        options: NOMS_FIGURES_FRACTALES, optionsEn: NOMS_FIGURES_FRACTALES_EN, optionIds: [...FIGURES_FRACTALES],
        defaut: "Flocon de Koch", defautEn: "Koch snowflake",
        doc: "Figure par laquelle le cycle commence. Les six figures se succèdent dans l'ordre : Flocon de Koch, Triangle de Sierpiński, Poussière de Cantor, Courbe du dragon, Fougère de Barnsley, Ensemble de Mandelbrot.",
        docEn: "Figure the cycle begins with. The six figures follow in order: Koch snowflake, Sierpinski triangle, Cantor dust, Dragon curve, Barnsley fern, Mandelbrot set." },
      { nom: "Pulsation initiale", nomEn: "Initial rate", type: "curseur", plage: [0.2, 12], pas: 0.1, defaut: 1.6, unite: "/s",
        doc: "Frappes par seconde au début.", docEn: "Strikes per second at the start." },
      { nom: "Pulsation finale", nomEn: "Final rate", type: "curseur", plage: [0.2, 12], pas: 0.1, defaut: 3.2, unite: "/s",
        doc: "Frappes par seconde à la fin. Différente de l'initiale, le rythme s'accélère ou ralentit tout du long.",
        docEn: "Strikes per second at the end. Different from the initial one, the rhythm speeds up or slows down throughout." },
      { nom: "Teinte", nomEn: "Hue", type: "curseur", plage: [0, 359], pas: 1, defaut: 210, unite: "°",
        doc: "Couleur de départ.", docEn: "Starting colour." },
      { nom: "Parcours de teinte", nomEn: "Hue journey", type: "curseur", plage: [-720, 720], pas: 15, defaut: 150, unite: "°",
        doc: "De combien la couleur tourne sur toute la durée.", docEn: "How far the colour turns over the whole duration." },
      { nom: "Saturation", nomEn: "Saturation", type: "curseur", plage: [0, 100], pas: 1, defaut: 70, unite: "%",
        doc: "Saturation des couleurs.", docEn: "Colour saturation." },
      { nom: "Clarté", nomEn: "Lightness", type: "curseur", plage: [0, 100], pas: 1, defaut: 55, unite: "%",
        doc: "Clarté des couleurs.", docEn: "Colour lightness." },
      { nom: "Respiration", nomEn: "Breathing", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Amplitude de la variation de l'échelle d'une frappe à l'autre.", docEn: "How much the scale varies from one strike to the next." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "curseur", plage: [0, 999999], pas: 1, defaut: 7,
        doc: "Graine du tirage. Même graine, même film.", docEn: "Seed of the draw. Same seed, same film." },
      { nom: "Définition", nomEn: "Definition", type: "choix",
        options: Object.keys(DEFINITIONS), optionsEn: Object.keys(DEFINITIONS),
        optionIds: Object.keys(DEFINITIONS), defaut: "1280 × 720", defautEn: "1280 × 720",
        doc: "Taille de l'image. Elle pèse sur le temps d'encodage, qui est la part principale du calcul.",
        docEn: "Picture size. It weighs on the encoding time, which is the main part of the computation." },
      { nom: "Cadence", nomEn: "Frame rate", type: "curseur", plage: [12, 60], pas: 1, defaut: 30, unite: "/s",
        doc: "Images par seconde. Le nombre d'images à calculer est la durée multipliée par cette cadence.",
        docEn: "Frames per second. The number of frames to compute is the duration times this rate." },
      { nom: "Débit", nomEn: "Bitrate", type: "curseur", plage: [1, 20], pas: 1, defaut: 6, unite: "Mb/s",
        doc: "Débit de l'image. Il fixe le poids du fichier : la durée multipliée par le débit.",
        docEn: "Picture bitrate. It sets the file's weight: the duration times the bitrate." },
      { nom: "Rémanence", nomEn: "Trailing", type: "curseur", plage: [2, 100], pas: 1, defaut: 24, unite: "%",
        doc: "Part du fond reposée à chaque image. Haute, l'image précédente s'efface vite ; basse, tout laisse une traînée.",
        docEn: "Share of background laid down at each frame. High, the previous frame clears fast; low, everything leaves a trail." },
      { nom: "Prompt", nomEn: "Prompt", type: "texte", defaut: "", defautEn: "",
        doc: "Quelques mots dont se déduit la palette : feu, océan, forêt, nuit, néon, pastel, synthwave, sépia et une dizaine d'autres mondes. Laissé vide, la couleur suit la teinte des pulsations.",
        docEn: "A few words from which the palette is deduced: fire, ocean, forest, night, neon, pastel, synthwave, sepia and a dozen other worlds. Left empty, the colour follows the pulses' hue." },
    ],
    async executer(ctx) {
      const o: OptionsPulsations = {
        dureeSec: ctx.paramNombre("Durée", 20),
        pulsationDebut: ctx.paramNombre("Pulsation initiale", 1.6),
        pulsationFin: ctx.paramNombre("Pulsation finale", 3.2),
        teinteDebut: ctx.paramNombre("Teinte", 210),
        teinteParcours: ctx.paramNombre("Parcours de teinte", 150),
        saturation: ctx.paramNombre("Saturation", 70) / 100,
        clarte: ctx.paramNombre("Clarté", 55) / 100,
        respiration: ctx.paramNombre("Respiration", 80) / 100,
        graine: Math.round(ctx.paramNombre("Graine", 7)),
      };
      const invite = ctx.paramTexte("Prompt", "").trim();
      const p = pulsations(o);
      const options: OptionsFilmFractal = {
        dureeFigure: ctx.paramNombre("Durée par figure", 3),
        profondeur: Math.round(ctx.paramNombre("Profondeur", 4)),
        figureDebut: figureDepuisNom(ctx.paramTexte("Figure de départ", "koch")),
        graine: o.graine,
        palette: invite ? paletteDepuisPrompt(invite, creerAleatoire(o.graine || 1)) : [],
      };
      const def = DEFINITIONS[ctx.paramTexte("Définition", "1280 × 720")] ?? DEFINITIONS["1280 × 720"];
      const cadence = Math.round(ctx.paramNombre("Cadence", 30));
      const remanence = ctx.paramNombre("Rémanence", 24) / 100;
      const images = nombreDImages(o.dureeSec, cadence);
      ctx.onProgress?.(en() ? `${images} frames to encode…` : `${images} images à encoder…`);

      const rendu = await encoderFilm({
        largeur: def.l, hauteur: def.h, cadence, dureeSec: o.dureeSec,
        debit: Math.round(ctx.paramNombre("Débit", 6)) * 1_000_000,
        souffle: new Respiration(),
        signal: ctx.signal,
        dessiner: (cx, t) => dessinerFractal(cx, etatFractalALInstant(p, t, options), def.l, def.h, remanence, options.palette),
        avancement: (part) => ctx.onProgress?.(
          en() ? `encoding ${Math.round(part * 100)} %` : `encodage ${Math.round(part * 100)} %`),
      });

      const nomFilm = `fractales-${o.graine}-${Math.round(o.dureeSec)}s.mp4`;
      const mo = enMo(rendu.blob.size).toFixed(1);
      return {
        valeurs: [new File([rendu.blob], nomFilm, { type: "video/mp4" })],
        affichage: { url: URL.createObjectURL(rendu.blob), nom: nomFilm, octets: rendu.blob.size } satisfies AffichageFilm,
        message: en()
          ? `${rendu.images} frames · ${def.l}×${def.h} · ${mo} MB · ${(rendu.msTotal / 1000).toFixed(1)} s`
          : `${rendu.images} images · ${def.l}×${def.h} · ${mo} Mo · ${(rendu.msTotal / 1000).toFixed(1)} s`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

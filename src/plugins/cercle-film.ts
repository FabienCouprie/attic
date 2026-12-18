// plugins/cercle-film.ts — Le générateur vidéo : le cercle pulsant, ou les figures fractales.
//
// Le dessin du cercle vit dans `audio/cercle-film.ts`, celui des figures fractales dans
// `audio/fractales-film.ts`, et l'encodage dans `audio/video-rendu.ts`, éprouvés ; ce fichier n'est
// que la prise. Les deux films sont réunis sous l'identifiant historique `cercle-film`, la case
// « Fractal » choisit le mode ; les réglages propres à un mode sont masqués dans l'autre.
//
// AUCUN PORT, NI D'ENTRÉE NI DE SORTIE, d'après la décision de Fabien : le composant est purement
// illustratif, il ne sert qu'à l'export. Six composants du catalogue sont déjà dans ce cas, dont
// « Carte sonore », rangé comme celui-ci dans « Collections › Export ». Il se suffit à lui-même :
// il invente sa musique, la dessine, et rend un fichier qu'un bouton enregistre.
//
// IL NE SE MET PAS EN CACHE. Vingt secondes de film pèsent une quinzaine de mégaoctets, et les
// retenir d'une exécution à l'autre coûterait plus que de les refaire.

import type { AffichageFilm } from "./formes-des-canaux";
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { Respiration } from "../core/respirer";
import { pulsations, type OptionsPulsations } from "../audio/cercle-pulsant";
import { dessinerImage, etatALInstant, OPTIONS_FILM, type OptionsFilm } from "../audio/cercle-film";
import {
  dessinerFractal, etatFractalALInstant, figureDepuisNom, NOMS_FIGURES_FRACTALES,
  NOMS_FIGURES_FRACTALES_EN, FIGURES_FRACTALES, type OptionsFilmFractal,
} from "../audio/fractales-film";
import { FIGURES, NOMS_FIGURES, NOMS_FIGURES_EN } from "../audio/superforme";
import { NOMS_STYLES } from "../audio/styles-film";
import { paletteDepuisPrompt } from "./pochette-palettes";
import { creerAleatoire } from "../core/hasard";
import { encoderFilm, nombreDImages } from "../audio/video-rendu";
import { enMo } from "../core/octets";

const en = () => langueCourante() === "en";

/** Les définitions offertes, et leur hauteur. Le seizième-neuvième, partout. */
const DEFINITIONS: Record<string, { l: number; h: number }> = {
  "960 × 540": { l: 960, h: 540 },
  "1280 × 720": { l: 1280, h: 720 },
  "1920 × 1080": { l: 1920, h: 1080 },
};

/** Vrai quand la case « Fractal » est cochée dans les données du nœud. */
const estFractal = (data: Record<string, unknown>): boolean => {
  const params = data.parametres as Record<string, unknown> | undefined;
  const n = Number(params?.Fractal ?? 0);
  return !Number.isNaN(n) && n !== 0;
};
const visibleEnFractal = (data: Record<string, unknown>) => estFractal(data);
const visibleEnCercle = (data: Record<string, unknown>) => !estFractal(data);

export const fiches: FicheAudio[] = ([
  fiche({
    id: "cercle-film",
    nom: "Générateur vidéo", nomEn: "Video Generator",
    univers: "Collections", famille: "Export",
    resume: "Dessine une figure animée ou une suite de figures fractales, image par image, avec rémanence et palette, et rend un film MP4 muet.",
    resumeEn: "Draws an animated figure or a succession of fractal figures, frame by frame, with trails and palette, and returns a silent MP4 film.",
    notice: "Le Générateur vidéo fabrique un film muet, rendu en MP4, image par image sur un canevas. La case « Fractal » choisit ce qui se dessine : décochée, une figure animée par une suite de pulsations ; cochée, six figures fractales qui se succèdent. Les réglages propres au mode actif sont seuls visibles dans l'inspecteur.\n\nDans le mode du cercle, la rémanence couvre l'image précédente d'un fond translucide au lieu de l'effacer, et les formes laissent une traînée. Les figures se composent en mode additif : deux formes qui se croisent s'éclaircissent au lieu de se masquer. Quatre figures se superposent : le noyau bat au centre, un anneau naît à chaque frappe et s'éteint, des particules partent en rayons, et un polygone tourne autour du noyau, son nombre de sommets suivant la case Camelot de la couleur.\n\nDans le mode fractal, le cycle parcourt le Flocon de Koch, le Triangle de Sierpiński, la Poussière de Cantor, la Courbe du dragon, la Fougère de Barnsley et l'Ensemble de Mandelbrot. Chaque figure se construit pendant sa durée : les récurrences descendent niveau par niveau, la fougère se densifie point par point, l'ensemble de Mandelbrot grandit par un zoom. La rémanence efface les traits précédents sous la figure suivante, et la composition additive éclaircit les croisements.\n\n« Fractal » coche le mode à figures fractales ; décochée, le film montre la figure animée du cercle. « Durée » fixe la durée du film. Dans le mode fractal, « Durée par figure » donne le temps passé sur chaque figure avant la suivante, « Profondeur » la finesse de la récurrence, et « Figure de départ » celle par laquelle le cycle commence.\n\n« Pulsation initiale », « Pulsation finale », « Teinte », « Parcours de teinte », « Saturation », « Clarté », « Respiration » et « Graine » règlent la suite de pulsations, donc le rythme et la couleur de l'image, dans les deux modes. « Définition » et « Cadence » fixent le nombre d'images à calculer, qui est ce que le film coûte : la durée multipliée par la cadence. « Débit » fixe le poids du fichier, en mégabits par seconde. « Rémanence » règle la longueur des traînées : haute, l'image s'efface vite ; basse, tout traîne. « Prompt » donne quelques mots dont se déduit la palette, et laissé vide, la couleur suit la teinte des pulsations.\n\nDans le mode du cercle seulement, « Particules » donne leur nombre par frappe et zéro les supprime, et « Vie d'un anneau » donne le temps qu'il met à s'ouvrir et disparaître. « Figure » et « Figure d'arrivée » nomment les deux formes entre lesquelles le film se déforme, « Morphing » dit quelle part du trajet est parcourue sur la durée, et « Style » choisit la main qui trace les contours.\n\nLa sortie « Vidéo » rend le film. Il se regarde aussi dans le composant et s'enregistre par son bouton ; tant qu'il n'est pas enregistré, le fichier n'existe qu'en mémoire. Le message donne le nombre d'images, le poids et le temps de calcul.",
    noticeEn: "The Video Generator builds a silent film, rendered as MP4, frame by frame on a canvas. The « Fractal » box chooses what is drawn: unchecked, an animated figure driven by a series of pulses; checked, six fractal figures following one another. Only the settings of the active mode are shown in the inspector.\n\nIn circle mode, trailing covers the previous frame with a translucent background instead of erasing it, and the shapes leave a trail. The figures compose in additive mode: two shapes that cross brighten instead of masking each other. Four figures overlay: the core beats at the centre, a ring is born at each strike and dies out, particles leave along rays, and a polygon turns around the core, its number of vertices following the colour's Camelot slot.\n\nIn fractal mode, the cycle runs through the Koch snowflake, the Sierpinski triangle, Cantor dust, the Dragon curve, the Barnsley fern and the Mandelbrot set. Each figure is built during its time: the recursions descend level by level, the fern thickens point by point, the Mandelbrot set grows through a zoom. Trailing lets the previous strokes fade beneath the next figure, and additive composition brightens crossings.\n\n« Fractal » checks fractal mode; unchecked, the film shows the animated circle figure. « Duration » sets the length of the film. In fractal mode, « Time per figure » gives the time spent on each figure before the next one, « Depth » the fineness of the recursion, and « Starting figure » the one the cycle begins with.\n\n« Initial rate », « Final rate », « Hue », « Hue journey », « Saturation », « Lightness », « Breathing » and « Seed » set the series of pulses, hence the rhythm and the colour of the image, in both modes. « Definition » and « Frame rate » set the number of frames to compute, which is what the film costs: the duration times the frame rate. « Bitrate » sets the file's weight, in megabits per second. « Trailing » sets how long the trails last: high, the image clears fast; low, everything trails. « Prompt » gives a few words from which the palette is deduced, and left empty, the colour follows the pulses' hue.\n\nIn circle mode only, « Particles » gives their number per strike and zero removes them, and « Ring life » gives the time a ring takes to open and vanish. « Shape » and « Target shape » name the two forms the film morphs between, « Morphing » says how much of the journey is travelled over the duration, and « Style » chooses the hand that draws the outlines.\n\nThe « Video » output returns the film. It is also watched inside the node and saved by its button; until it is saved, the file exists only in memory. The message gives the number of frames, the weight and the computing time.",
    // AUCUNE ENTRÉE : le composant invente sa musique et son image, il ne reçoit rien. UNE SORTIE
    // « Vidéo », en revanche, décidée avec Fabien : le film se branche alors là où un film s'attend,
    // et l'export ne dépend plus du seul bouton de la vue.
    entrees: [],
    sorties: [{ nom: "Vidéo", nomEn: "Video", type: "video" }],
    // Un film de quinze mégaoctets ne se garde pas d'une exécution à l'autre.
    // SANS `affichageAutonome` : le film passe par le canal d'affichage et le message par le chemin
    // ordinaire, comme pour tout composant qui ne pilote pas lui-même sa vue.
    jamaisCache: true,
    // Un graphe enregistré sous l'ancien identifiant `fractales-film` ouvre celui-ci en mode fractal.
    reglagesHerites: { "fractales-film": { Fractal: 1 } },
    parametres: [
      { nom: "Fractal", nomEn: "Fractal", type: "case", plage: [0, 1], pas: 1, defaut: 0,
        doc: "Cochée, dessine les six figures fractales au lieu de la figure animée du cercle. Décochée, les réglages propres aux fractales sont masqués ; cochée, ceux du cercle le sont.",
        docEn: "Checked, draws the six fractal figures instead of the animated circle figure. Unchecked, the fractal settings are hidden; checked, the circle settings are." },
      { nom: "Durée", nomEn: "Duration", type: "curseur", plage: [2, 120], pas: 1, defaut: 20, unite: "s",
        doc: "Durée du film. Elle multiplie la cadence pour donner le nombre d'images à calculer, qui est ce que le rendu coûte.",
        docEn: "Length of the film. It multiplies the frame rate to give the number of frames to compute, which is what the render costs." },
      { nom: "Durée par figure", nomEn: "Time per figure", type: "curseur", plage: [0.5, 10], pas: 0.1, defaut: 3, unite: "s", visible: visibleEnFractal,
        doc: "Temps pendant lequel une figure fractale occupe l'écran avant la suivante. Le cycle des six figures recommence après la sixième. Sans effet quand « Fractal » est décochée.",
        docEn: "Time a fractal figure fills the screen before the next one. The six-figure cycle starts over after the sixth. No effect when « Fractal » is unchecked." },
      { nom: "Profondeur", nomEn: "Depth", type: "curseur", plage: [1, 5], pas: 1, defaut: 4, visible: visibleEnFractal,
        doc: "Finesse de la récurrence des figures fractales. Plus elle est haute, plus les niveaux descendent bas et plus le dessin coûte de calcul. Sans effet quand « Fractal » est décochée.",
        docEn: "Fineness of the fractal figures' recursion. The higher it is, the deeper the levels go and the more the drawing costs. No effect when « Fractal » is unchecked." },
      { nom: "Figure de départ", nomEn: "Starting figure", type: "choix", visible: visibleEnFractal,
        options: NOMS_FIGURES_FRACTALES, optionsEn: NOMS_FIGURES_FRACTALES_EN, optionIds: [...FIGURES_FRACTALES],
        defaut: "Flocon de Koch", defautEn: "Koch snowflake",
        doc: "Figure fractale par laquelle le cycle commence. Les six figures se succèdent dans l'ordre : Flocon de Koch, Triangle de Sierpiński, Poussière de Cantor, Courbe du dragon, Fougère de Barnsley, Ensemble de Mandelbrot. Sans effet quand « Fractal » est décochée.",
        docEn: "Fractal figure the cycle begins with. The six figures follow in order: Koch snowflake, Sierpinski triangle, Cantor dust, Dragon curve, Barnsley fern, Mandelbrot set. No effect when « Fractal » is unchecked." },
      { nom: "Pulsation initiale", nomEn: "Initial rate", type: "curseur", plage: [0.2, 12], pas: 0.1, defaut: 1.6, unite: "/s",
        doc: "Frappes par seconde au début.", docEn: "Strikes per second at the start." },
      { nom: "Pulsation finale", nomEn: "Final rate", type: "curseur", plage: [0.2, 12], pas: 0.1, defaut: 3.2, unite: "/s",
        doc: "Frappes par seconde à la fin. Différente de l'initiale, le rythme s'accélère ou ralentit tout du long.",
        docEn: "Strikes per second at the end. Different from the initial one, the rhythm speeds up or slows down throughout." },
      { nom: "Teinte", nomEn: "Hue", type: "curseur", plage: [0, 359], pas: 1, defaut: 210, unite: "°",
        doc: "Couleur de départ. Elle donne aussi la tonalité dans le mode du cercle, par la case Camelot du secteur où elle tombe.",
        docEn: "Starting colour. It also gives the key in circle mode, through the Camelot slot of the sector it falls in." },
      { nom: "Parcours de teinte", nomEn: "Hue journey", type: "curseur", plage: [-720, 720], pas: 15, defaut: 150, unite: "°",
        doc: "De combien la couleur tourne sur toute la durée. Dans le mode du cercle, le polygone change de nombre de sommets à chaque case traversée.",
        docEn: "How far the colour turns over the whole duration. In circle mode, the polygon changes its number of vertices at each slot crossed." },
      { nom: "Saturation", nomEn: "Saturation", type: "curseur", plage: [0, 100], pas: 1, defaut: 70, unite: "%",
        doc: "Saturation des couleurs. Dans le mode du cercle, au-dessus de la moitié les cases Camelot sont majeures, en dessous mineures.",
        docEn: "Colour saturation. In circle mode, above half the Camelot slots are major, below minor." },
      { nom: "Clarté", nomEn: "Lightness", type: "curseur", plage: [0, 100], pas: 1, defaut: 55, unite: "%",
        doc: "Clarté des couleurs.", docEn: "Colour lightness." },
      { nom: "Respiration", nomEn: "Breathing", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Amplitude de la variation de l'échelle d'une frappe à l'autre.",
        docEn: "How much the scale varies from one strike to the next." },
      { nom: "Graine", nomEn: "Seed", graine: true, type: "curseur", plage: [0, 999999], pas: 1, defaut: 7,
        doc: "Graine du tirage. Même graine, même film.", docEn: "Seed of the draw. Same seed, same film." },
      { nom: "Définition", nomEn: "Definition", type: "choix",
        options: Object.keys(DEFINITIONS), optionsEn: Object.keys(DEFINITIONS),
        optionIds: Object.keys(DEFINITIONS), defaut: "1280 × 720", defautEn: "1280 × 720",
        doc: "Taille de l'image. Elle pèse sur le temps d'encodage, qui est la part principale du calcul.",
        docEn: "Picture size. It weighs on the encoding time, which is the main part of the computation." },
      { nom: "Cadence", nomEn: "Frame rate", type: "curseur", plage: [12, 60], pas: 1, defaut: 30, unite: "/s",
        doc: "Images par seconde. Le nombre d'images à calculer est la durée multipliée par cette cadence, et c'est lui qui fixe le temps de rendu.",
        docEn: "Frames per second. The number of frames to compute is the duration times this rate, and that is what sets the render time." },
      { nom: "Débit", nomEn: "Bitrate", type: "curseur", plage: [1, 20], pas: 1, defaut: 6, unite: "Mb/s",
        doc: "Débit de l'image. Il fixe le poids du fichier : la durée multipliée par le débit.",
        docEn: "Picture bitrate. It sets the file's weight: the duration times the bitrate." },
      { nom: "Rémanence", nomEn: "Trailing", type: "curseur", plage: [2, 100], pas: 1, defaut: 24, unite: "%",
        doc: "Part du fond reposé à chaque image. Haute, l'image précédente s'efface vite ; basse, tout laisse une traînée.",
        docEn: "Share of background laid down at each frame. High, the previous frame clears fast; low, everything leaves a trail." },
      { nom: "Particules", nomEn: "Particles", type: "curseur", plage: [0, 40], pas: 1, defaut: 14, visible: visibleEnCercle,
        doc: "Nombre de particules lancées par chaque frappe dans le mode du cercle. À zéro, il n'y en a aucune. Sans effet quand « Fractal » est cochée.",
        docEn: "Number of particles thrown by each strike in circle mode. At zero there are none. No effect when « Fractal » is checked." },
      { nom: "Vie d'un anneau", nomEn: "Ring life", type: "curseur", plage: [0.2, 6], pas: 0.1, defaut: 1.6, unite: "s", visible: visibleEnCercle,
        doc: "Temps qu'un anneau met à s'ouvrir et à disparaître dans le mode du cercle. Long, les anneaux se superposent. Sans effet quand « Fractal » est cochée.",
        docEn: "Time a ring takes to open and vanish in circle mode. Long, the rings overlap. No effect when « Fractal » is checked." },
      { nom: "Figure", nomEn: "Shape", type: "choix", visible: visibleEnCercle,
        options: NOMS_FIGURES, optionsEn: NOMS_FIGURES_EN, optionIds: NOMS_FIGURES,
        defaut: "Cercle", defautEn: "Circle",
        doc: "La figure de départ dans le mode du cercle. Toutes sont des réglages d'une même équation, la superformule de Gielis, ce qui permet de passer de l'une à l'autre sans rupture. Sans effet quand « Fractal » est cochée.",
        docEn: "The starting shape in circle mode. All are settings of one same equation, the Gielis superformula, which allows passing from one to another without a break. No effect when « Fractal » is checked." },
      { nom: "Figure d'arrivée", nomEn: "Target shape", type: "choix", visible: visibleEnCercle,
        options: NOMS_FIGURES, optionsEn: NOMS_FIGURES_EN, optionIds: NOMS_FIGURES,
        defaut: "Étoile", defautEn: "Star",
        doc: "La figure vers laquelle le film se déforme au fil de la durée dans le mode du cercle. Sans effet quand « Fractal » est cochée.",
        docEn: "The shape the film deforms towards over the duration in circle mode. No effect when « Fractal » is checked." },
      { nom: "Style", nomEn: "Style", type: "choix", visible: visibleEnCercle,
        options: NOMS_STYLES, optionsEn: NOMS_STYLES, optionIds: NOMS_STYLES,
        defaut: "Style 5", defautEn: "Style 5",
        doc: "La main qui trace dans le mode du cercle : 1 un trait fin seul ; 2 le contour et ses cordes ; 3 le rayon ondulé ; 4 des points semés ; 5 cinq contours emboîtés ; 6 un aplat et un demi-disque ; 7 des rayures ; 8 des tesselles ; 9 une croix à chaque sommet ; 10 un trait épais et une ombre ; 11 trois copies cyan, magenta et blanc ; 12 trois traits larges transparents. Sans effet quand « Fractal » est cochée.",
        docEn: "The hand that draws in circle mode: 1 a thin stroke alone; 2 the outline and its chords; 3 the rippled radius; 4 sown dots; 5 five nested outlines; 6 a flat fill and a half disc; 7 stripes; 8 tesserae; 9 a cross at each vertex; 10 a thick stroke and a shadow; 11 three cyan, magenta and white copies; 12 three wide translucent strokes. No effect when « Fractal » is checked." },
      { nom: "Prompt", nomEn: "Prompt", type: "texte", defaut: "", defautEn: "",
        doc: "Quelques mots dont se déduit la palette : feu, océan, forêt, nuit, néon, pastel, synthwave, sépia et une dizaine d'autres mondes. Laissé vide, la couleur suit la teinte des pulsations.",
        docEn: "A few words from which the palette is deduced: fire, ocean, forest, night, neon, pastel, synthwave, sepia and a dozen other worlds. Left empty, the colour follows the pulses' hue." },
      { nom: "Morphing", nomEn: "Morphing", type: "curseur", plage: [0, 100], pas: 1, defaut: 100, unite: "%", visible: visibleEnCercle,
        doc: "Quelle part du trajet vers la figure d'arrivée est parcourue sur la durée, dans le mode du cercle. À zéro, la figure de départ tient tout le film ; à cent, il finit exactement sur la figure d'arrivée. Sans effet quand « Fractal » est cochée.",
        docEn: "How much of the journey towards the target shape is travelled over the duration, in circle mode. At zero the starting shape holds the whole film; at a hundred it ends exactly on the target shape. No effect when « Fractal » is checked." },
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
      const fractal = ctx.paramNombre("Fractal", 0) !== 0;
      const def = DEFINITIONS[ctx.paramTexte("Définition", "1280 × 720")] ?? DEFINITIONS["1280 × 720"];
      const cadence = Math.round(ctx.paramNombre("Cadence", 30));
      const remanence = ctx.paramNombre("Rémanence", 24) / 100;
      const palette = invite ? paletteDepuisPrompt(invite, creerAleatoire(o.graine || 1)) : [];

      let dessiner: (cx: OffscreenCanvasRenderingContext2D, t: number) => void;
      let prefixe: string;
      if (fractal) {
        const options: OptionsFilmFractal = {
          dureeFigure: ctx.paramNombre("Durée par figure", 3),
          profondeur: Math.round(ctx.paramNombre("Profondeur", 4)),
          figureDebut: figureDepuisNom(ctx.paramTexte("Figure de départ", "Flocon de Koch")),
          graine: o.graine,
          palette,
        };
        dessiner = (cx, t) => dessinerFractal(cx, etatFractalALInstant(p, t, options), def.l, def.h, remanence, options.palette);
        prefixe = "fractales";
      } else {
        const film: OptionsFilm = {
          ...OPTIONS_FILM,
          dureeSec: o.dureeSec,
          particules: Math.round(ctx.paramNombre("Particules", 14)),
          vieAnneau: ctx.paramNombre("Vie d'un anneau", 1.6),
          figureA: FIGURES[ctx.paramTexte("Figure", "Cercle")] ?? FIGURES.Cercle,
          figureB: FIGURES[ctx.paramTexte("Figure d'arrivée", "Étoile")] ?? FIGURES.Étoile,
          morphing: ctx.paramNombre("Morphing", 100) / 100,
          style: ctx.paramTexte("Style", "Style 5"),
          palette,
        };
        dessiner = (cx, t) => dessinerImage(cx, etatALInstant(p, t, film), def.l, def.h, remanence, film.style, film.palette);
        prefixe = "cercle";
      }

      const images = nombreDImages(o.dureeSec, cadence);
      ctx.onProgress?.(en() ? `${images} frames to encode…` : `${images} images à encoder…`);
      const rendu = await encoderFilm({
        largeur: def.l, hauteur: def.h, cadence, dureeSec: o.dureeSec,
        debit: Math.round(ctx.paramNombre("Débit", 6)) * 1_000_000,
        souffle: new Respiration(),
        signal: ctx.signal,
        dessiner,
        avancement: (part) => ctx.onProgress?.(
          en() ? `encoding ${Math.round(part * 100)} %` : `encodage ${Math.round(part * 100)} %`),
      });

      // LE FILM SORT PAR DEUX CHEMINS, ET C'EST VOULU. Le port « Vidéo » le rend composable : il se
      // branche là où un film s'attend. Et le canal d'affichage le donne à sa vue, qui le joue et
      // l'enregistre, exactement comme le fait l'extraction vidéo.
      //
      // PAR LE CANAL, ET NON PAR LES DONNÉES DU NŒUD, point A6 de la revue du 2026-10-31. Dans le
      // canal, le film est un résultat : le moteur le révoque quand un run le remplace, la remise à
      // zéro l'efface, et l'annulation ne le photographie pas.
      const nomFilm = `${prefixe}-${o.graine}-${Math.round(o.dureeSec)}s.mp4`;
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

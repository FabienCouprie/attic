// plugins/rebond-sonore.ts — Un cercle qui rebondit sur les parois et déclenche une fréquence à chaque choc.
//
// Le calcul et le tracé vivent dans `audio/rebond-sonore.ts`, éprouvés sous vitest ; ce fichier n'est
// que la prise : réglages, graine du nœud, séquence et son d'écoute, animation par `affichage`.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { hasardDuNoeud } from "../core/hasard";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import type { AffichageAnimation } from "./formes-des-canaux";
import {
  DUREE_REBOND_DEFAUT, DUREE_REBOND_MAX, DUREE_REBOND_MIN,
  genererRebondSonore, normaliserDureeRebond, normaliserModeVitesseRebond, svgRebondSonore,
} from "../audio/rebond-sonore";
import { rendreSequence } from "../audio/midi-sequence";
import { renduCooperatif } from "./rendu-cooperatif";

const VOLUME_ECOUTE = 80;

export const fiches: FicheAudio[] = ([
  fiche({
    id: "rebond-sonore",
    nom: "Rebond sonore",
    nomEn: "Sound Bounce",
    univers: "Autres",
    famille: "Génération",
    resume: "Un cercle rouge rebondit sur les parois et déclenche une fréquence aléatoire à chaque impact.",
    resumeEn: "A red circle bounces off the walls and triggers a random frequency on every hit.",
    notice: `Rebond sonore lance un cercle rouge dans un carré et le fait rebondir sur ses parois. Chaque impact sur une paroi déclenche une note brève, à une fréquence tirée au sort entre 110 et 880 Hz. Le cercle ne fait sonner qu'une note à la fois : chaque note dure 120 ms, ou s'arrête plus tôt à l'impact suivant.

« Vitesse » choisit comment la vitesse évolue entre deux rebonds : « Aléatoire » tire une nouvelle vitesse à chaque rebond, « Décroissante » ralentit le cercle à chaque rebond sans l'arrêter, « Croissante » l'accélère à chaque rebond jusqu'à un plafond.

« Durée » fixe la durée de la séquence, de 10 à 60 secondes. « Graine » fixe tous les tirages, vitesses et fréquences comprises : 0 tire une graine au sort à chaque exécution et l'écrit dans le message ; toute autre valeur rejoue exactement la même séquence et le même tracé.

La sortie « Séquence » porte les notes datées et la durée demandée. La sortie « Audio » fait entendre cette séquence en synthèse locale et timbre sinus. Le tracé animé est affiché dans le composant et n'est pas disponible sur un port de sortie.`,
    noticeEn: `Sound Bounce launches a red circle in a square and makes it bounce off its walls. Every impact on a wall triggers a brief note at a frequency drawn at random between 110 and 880 Hz. The circle sounds one note at a time: each note lasts 120 ms, or stops earlier at the next impact.

« Speed » chooses how speed changes between two bounces: « Random » draws a new speed at every bounce, « Decreasing » slows the circle at every bounce without stopping it, « Increasing » speeds it up at every bounce up to a ceiling.

« Duration » sets the length of the sequence, from 10 to 60 seconds. « Seed » fixes all draws, speeds and frequencies included: 0 draws a seed at random on each run and writes it in the message; any other value replays exactly the same sequence and path.

The « Sequence » output carries the dated notes and the requested length. The « Audio » output plays that sequence in local synthesis with a sine timbre. The animated path is shown in the component and is not available on an output port.`,
    entrees: [],
    sorties: [
      { nom: "Séquence", nomEn: "Sequence", type: "sequence" },
      { nom: "Audio", nomEn: "Audio", type: "audio" },
    ],
    parametres: [
      {
        nom: "Vitesse", nomEn: "Speed", type: "choix",
        options: ["Aléatoire", "Décroissante", "Croissante"],
        optionsEn: ["Random", "Decreasing", "Increasing"],
        optionIds: ["aleatoire", "decroissante", "croissante"],
        defaut: "Aléatoire", defautEn: "Random",
        doc: "Comment la vitesse évolue entre deux rebonds. Aléatoire tire une nouvelle vitesse à chaque rebond. Décroissante ralentit le cercle sans l'arrêter. Croissante l'accélère jusqu'à un plafond.",
        docEn: "How speed changes between two bounces. Random draws a new speed at every bounce. Decreasing slows the circle without stopping it. Increasing speeds it up up to a ceiling.",
      },
      {
        nom: "Durée", nomEn: "Duration", type: "curseur",
        plage: [DUREE_REBOND_MIN, DUREE_REBOND_MAX], pas: 1, defaut: DUREE_REBOND_DEFAUT, unite: "s",
        doc: "Durée de la séquence et du tracé, de 10 à 60 secondes.",
        docEn: "Length of the sequence and of the path, from 10 to 60 seconds.",
      },
      {
        nom: "Graine", nomEn: "Seed", type: "curseur", graine: true,
        plage: [0, 999999], pas: 1, defaut: 0,
        doc: "Graine des vitesses et des fréquences. 0 tire une graine au sort à chaque exécution, écrite dans le message ; toute autre valeur rejoue la même séquence.",
        docEn: "Seed for speeds and frequencies. 0 draws a seed at random on each run, written in the message; any other value replays the same sequence.",
      },
    ],
    async executer(ctx) {
      const duree = normaliserDureeRebond(ctx.paramNombre("Durée", DUREE_REBOND_DEFAUT));
      const mode = normaliserModeVitesseRebond(ctx.paramTexte("Vitesse", "Aléatoire"));
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));
      const resultat = genererRebondSonore({ duree, mode, aleatoire });
      const audio = await rendreSequence(
        resultat.sequence.notes, "FM/Oscillateurs", VOLUME_ECOUTE, renduCooperatif(ctx), undefined, undefined, "pur", duree,
      );
      return {
        valeurs: [resultat.sequence, audio],
        affichage: { animationSvg: svgRebondSonore(resultat) } satisfies AffichageAnimation,
        message: traduire(
          "msg.rebond_sonore.resultat",
          String(resultat.rebonds.length), duree.toFixed(1), String(graine),
        ),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

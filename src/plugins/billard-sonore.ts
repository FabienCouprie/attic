// plugins/billard-sonore.ts — Plusieurs billes colorées qui rebondissent et s'entrechoquent.
//
// Le calcul et le tracé vivent dans `audio/billard-sonore.ts`, éprouvés sous vitest ; ce fichier n'est
// que la prise : réglages, graine du nœud, séquence et son d'écoute, animation par `affichage`.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { hasardDuNoeud } from "../core/hasard";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import type { AffichageAnimation } from "./formes-des-canaux";
import {
  BILLES_BILLARD_DEFAUT, BILLES_BILLARD_MAX, BILLES_BILLARD_MIN,
  DUREE_BILLARD_DEFAUT, DUREE_BILLARD_MAX, DUREE_BILLARD_MIN,
  genererBillardSonore, normaliserDureeBillard, normaliserModeVitesseBillard, svgBillardSonore,
} from "../audio/billard-sonore";
import { rendreSequence } from "../audio/midi-sequence";
import { renduCooperatif } from "./rendu-cooperatif";

const VOLUME_ECOUTE = 80;

export const fiches: FicheAudio[] = ([
  fiche({
    id: "billard-sonore",
    nom: "Billard sonore",
    nomEn: "Sound Billiards",
    univers: "Autres",
    famille: "Génération",
    resume: "Des billes colorées rebondissent sur les parois et s'entrechoquent en déclenchant leurs fréquences.",
    resumeEn: "Coloured balls bounce off the walls and collide, triggering their frequencies.",
    notice: `Billard sonore lance des billes de couleurs distinctes dans un carré et les fait rebondir sur ses parois et les unes contre les autres. Chaque bille reçoit une fréquence de départ tirée au sort entre 110 et 880 Hz.

« Billes » fixe le nombre de billes en jeu, de 2 à 10. Chaque bille a sa couleur propre.

Lorsqu'une bille frappe une paroi, un tirage aléatoire remplace sa fréquence et déclenche une note brève à cette nouvelle fréquence. Lorsque deux billes se percutent, leurs deux fréquences courantes sont jouées simultanément, chacune par sa bille, même quand elles tombent sur le même demi-ton. Une bille ne fait sonner qu'une note à la fois : chaque note dure 120 ms, ou s'arrête plus tôt au nouvel impact de la même bille.

« Vitesse » choisit comment la vitesse d'une bille évolue à chaque rebond sur une paroi : « Aléatoire » tire une nouvelle vitesse à chaque rebond, « Décroissante » ralentit la bille sans l'arrêter, « Croissante » l'accélère jusqu'à un plafond.

« Durée » fixe la durée de la séquence, de 10 à 60 secondes. « Graine » fixe tous les tirages, vitesses et fréquences comprises : 0 tire une graine au sort à chaque exécution et l'écrit dans le message ; toute autre valeur rejoue exactement la même séquence et le même tracé.

La sortie « Séquence » porte les notes datées et la durée demandée. Chaque bille y forme une voix, sur son propre canal MIDI, le dixième canal, celui de la batterie, étant sauté. La sortie « Audio » fait entendre cette séquence en synthèse locale et timbre sinus. Le tracé animé est affiché dans le composant et n'est pas disponible sur un port de sortie.`,
    noticeEn: `Sound Billiards launches balls of distinct colours in a square and makes them bounce off its walls and off one another. Each ball receives a starting frequency drawn at random between 110 and 880 Hz.

« Balls » sets the number of balls in play, from 2 to 10. Each ball has its own colour.

When a ball hits a wall, a random draw replaces its frequency and triggers a brief note at that new frequency. When two balls collide, their two current frequencies play simultaneously, each from its own ball, even when they fall on the same semitone. A ball sounds one note at a time: each note lasts 120 ms, or stops earlier at the next impact of the same ball.

« Speed » chooses how a ball's speed changes at each wall bounce: « Random » draws a new speed at every bounce, « Decreasing » slows the ball without stopping it, « Increasing » speeds it up up to a ceiling.

« Duration » sets the length of the sequence, from 10 to 60 seconds. « Seed » fixes all draws, speeds and frequencies included: 0 draws a seed at random on each run and writes it in the message; any other value replays exactly the same sequence and path.

The « Sequence » output carries the dated notes and the requested length. Each ball forms a voice in it, on its own MIDI channel, the tenth channel, the drum channel, being skipped. The « Audio » output plays that sequence in local synthesis with a sine timbre. The animated path is shown in the component and is not available on an output port.`,
    entrees: [],
    sorties: [
      { nom: "Séquence", nomEn: "Sequence", type: "sequence" },
      { nom: "Audio", nomEn: "Audio", type: "audio" },
    ],
    parametres: [
      {
        nom: "Billes", nomEn: "Balls", type: "curseur",
        plage: [BILLES_BILLARD_MIN, BILLES_BILLARD_MAX], pas: 1, defaut: BILLES_BILLARD_DEFAUT,
        doc: "Nombre de billes en jeu, de 2 à 10. Chaque bille a sa couleur et sa fréquence de départ.",
        docEn: "Number of balls in play, from 2 to 10. Each ball has its own colour and starting frequency.",
      },
      {
        nom: "Vitesse", nomEn: "Speed", type: "choix",
        options: ["Aléatoire", "Décroissante", "Croissante"],
        optionsEn: ["Random", "Decreasing", "Increasing"],
        optionIds: ["aleatoire", "decroissante", "croissante"],
        defaut: "Aléatoire", defautEn: "Random",
        doc: "Comment la vitesse d'une bille évolue à chaque rebond sur une paroi. Aléatoire tire une nouvelle vitesse à chaque rebond. Décroissante ralentit la bille sans l'arrêter. Croissante l'accélère jusqu'à un plafond.",
        docEn: "How a ball's speed changes at each wall bounce. Random draws a new speed at every bounce. Decreasing slows the ball without stopping it. Increasing speeds it up up to a ceiling.",
      },
      {
        nom: "Durée", nomEn: "Duration", type: "curseur",
        plage: [DUREE_BILLARD_MIN, DUREE_BILLARD_MAX], pas: 1, defaut: DUREE_BILLARD_DEFAUT, unite: "s",
        doc: "Durée de la séquence et du tracé, de 10 à 60 secondes.",
        docEn: "Length of the sequence and of the path, from 10 to 60 seconds.",
      },
      {
        nom: "Graine", nomEn: "Seed", type: "curseur", graine: true,
        plage: [0, 999999], pas: 1, defaut: 0,
        doc: "Graine des fréquences, des vitesses et des chocs. 0 tire une graine au sort à chaque exécution, écrite dans le message ; toute autre valeur rejoue la même séquence.",
        docEn: "Seed for frequencies, speeds and collisions. 0 draws a seed at random on each run, written in the message; any other value replays the same sequence.",
      },
    ],
    async executer(ctx) {
      const duree = normaliserDureeBillard(ctx.paramNombre("Durée", DUREE_BILLARD_DEFAUT));
      const mode = normaliserModeVitesseBillard(ctx.paramTexte("Vitesse", "Aléatoire"));
      const billes = ctx.paramNombre("Billes", BILLES_BILLARD_DEFAUT);
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));
      const resultat = genererBillardSonore({ duree, mode, billes, aleatoire });
      const audio = await rendreSequence(
        resultat.sequence.notes, "FM/Oscillateurs", VOLUME_ECOUTE, renduCooperatif(ctx), undefined, undefined, "pur", duree,
      );
      return {
        valeurs: [resultat.sequence, audio],
        affichage: { animationSvg: svgBillardSonore(resultat) } satisfies AffichageAnimation,
        message: traduire(
          "msg.billard_sonore.resultat",
          String(resultat.billes.length), String(resultat.impacts.length), duree.toFixed(1), String(graine),
        ),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

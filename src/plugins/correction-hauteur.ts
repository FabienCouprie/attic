// plugins/correction-hauteur.ts — Le nœud « Correction de hauteur ». La logique est dans
// `audio/correction-hauteur.ts`, testée ; ce fichier n'est que la prise.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import {
  corrigerHauteur, courbeDeCorrection, degresDe, demiPlusGrandIntervalle, GAMMES_CORRECTION, IDS_HERITES_CORRECTION,
  type OptionsCorrection, type ResultatCorrection,
} from "../audio/correction-hauteur";
import { parCanal } from "./hors-fil";
import { entreeAudio, sansEntree } from "./lire-entree";
import { PARAMETRE_CLE, demiTonDeCle } from "../audio/cles";


export const fiches: FicheAudio[] = ([
  fiche({
    id: "correction-hauteur", nom: "Correction de hauteur", nomEn: "Pitch Correction",
    univers: "Traitement", famille: "Effets",
    resume: "Ramène chaque note sur le degré le plus proche de la gamme choisie, sans déplacer les formants.",
    resumeEn: "Brings every note to the nearest degree of the chosen scale, without moving the formants.",
    notice: "Corrige la justesse d'un son en ramenant chaque note sur le degré le plus proche d'une gamme. Le composant rassemble un suiveur de hauteur pYIN, qui rend une fréquence par trame avec sa confiance, des gammes, des tempéraments, et de quoi transposer.\n\nDeux réglages font tout, et on les confond volontiers. La force dit quelle part de l'écart est corrigée : à 100 %, la note tombe pile sur le degré ; à 50 %, la moitié du vibrato et des attaques est conservée. La transition dit en combien de temps la correction s'installe : à zéro, la hauteur saute d'un degré à l'autre sans passer par les intermédiaires ; c'est l'effet rendu célèbre par un disque de 1998 ; à cinquante millisecondes, l'oreille n'entend plus qu'une justesse retrouvée.\n\nLa méthode est le recollement synchrone des périodes, et ce choix a une conséquence qui s'entend : les formants ne suivent pas la note. Le signal est découpé en grains de deux périodes qu'on recolle à un espacement différent ; le contenu de chaque grain ne bouge pas, si bien qu'une voix corrigée ne prend pas l'accent de l'écureuil, ce qu'un rééchantillonnage lui aurait fait.\n\nSa limite, puisqu'elle en a une : elle suppose un son périodique. Sur une voix ou un instrument tenu, c'est le cas ; sur un accord, un bruit ou une percussion, il n'y a pas de période à recoller, et le seuil de confiance est là pour que ces passages ne soient pas corrigés du tout. Le rapport est borné à quatre demi-tons : au-delà, deux copies d'un même grain s'annulent, à l'octave la raie dominante tombe à un centième du niveau d'entrée. Une transposition franche relève d'un autre traitement.\n\nL'écart maximal borne la correction : un suiveur de hauteur se trompe d'octave sur les sons riches, et corriger une erreur d'octave déplacerait la note d'une octave entière. Au-delà de la borne, aucune correction n'est appliquée.\n\nLa seconde sortie rend la correction appliquée sous forme de courbe : un demi vaut aucune correction, le haut tire vers l'aigu, le bas vers le grave. La courbe montre ce que le composant a corrigé, et où il a renoncé.",
    noticeEn: "Corrects the tuning of a sound by bringing each note onto the nearest degree of a scale. The node brings together a pYIN pitch follower, returning a frequency per frame with its confidence, scales, temperaments, and ways to transpose.\n\nTwo settings do everything, and they are readily confused. Strength says how much of the deviation is corrected: at 100 % the note lands exactly on the degree; at 50 % half the vibrato and the attacks are kept. Transition says how long the correction takes to settle: at zero the pitch jumps from one degree to the next without passing through, the effect made famous by a 1998 record; at fifty milliseconds the ear hears nothing but tuning restored.\n\nThe method is pitch-synchronous overlap-add, and that choice has an audible consequence: formants do not follow the note. The signal is cut into two-period grains that are glued back at a different spacing; each grain's content does not move, so a corrected voice does not take on a chipmunk accent, which resampling would have done to it.\n\nIts limit, since it has one: it assumes a periodic sound. On a voice or a sustained instrument that holds; on a chord, a noise or a drum there is no period to glue, and the confidence threshold is there so those passages are not corrected at all. The ratio is bounded to four semitones: beyond that, two copies of one grain cancel: at the octave the dominant line falls to a hundredth of the input level. Transposing in earnest is another kind of processing.\n\nThe maximum deviation bounds the correction: a pitch follower makes octave errors on rich sounds, and correcting an octave error would move the note by a whole octave. Beyond the bound nothing is corrected.\n\nThe second output returns the applied correction as a curve: a half means no correction, the top pulls towards the treble, the bottom towards the bass. The curve shows what the node corrected, and where it gave up.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "Correction", nomEn: "Correction", type: "courbe" },
    ],
    parametres: [
      { ...PARAMETRE_CLE, nom: "Tonique", nomEn: "Root",
        doc: "La tonique de la gamme. Sans effet quand « Gamme » vaut « Chromatique », qui contient toutes les notes.",
        docEn: "The scale's root. Has no effect when « Scale » is « Chromatic », which contains every note." },
      { nom: "Gamme", nomEn: "Scale", type: "choix",
        options: GAMMES_CORRECTION.map((g) => g.fr), optionsEn: GAMMES_CORRECTION.map((g) => g.en),
        optionIds: GAMMES_CORRECTION.map((g) => g.id), optionsHeritees: IDS_HERITES_CORRECTION, defaut: "Chromatique", defautEn: "Chromatic",
        doc: "Les degrés permis. Plus une gamme en a, moins la correction déplace les notes : la chromatique rend juste, la pentatonique impose une couleur et s'entend comme un effet.",
        docEn: "The allowed degrees. The more a scale has, the less the correction moves the notes: chromatic restores tuning, pentatonic imposes a colour and is heard as an effect." },
      { nom: "Force", nomEn: "Strength", type: "curseur", plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "Part de l'écart corrigée. À 100 %, la note tombe pile sur le degré ; à 50 %, la moitié du vibrato et des attaques survit, ce qui est presque toujours ce qu'on veut.",
        docEn: "Share of the deviation corrected. At 100 % the note lands exactly on the degree; at 50 % half the vibrato and the attacks survive, which is almost always what one wants." },
      { nom: "Transition", nomEn: "Transition", type: "curseur", plage: [0, 200], pas: 1, defaut: 0, unite: "ms",
        doc: "Temps d'installation de la correction. À zéro, la hauteur saute d'un degré à l'autre : c'est l'effet de 1998, et c'en est un. Vers cinquante millisecondes, on n'entend plus qu'une justesse retrouvée.",
        docEn: "How long the correction takes to settle. At zero the pitch jumps from one degree to the next: that is the 1998 effect, and it is one. Around fifty milliseconds, nothing is heard but tuning restored." },
      { nom: "Confiance", nomEn: "Confidence", type: "curseur", plage: [10, 90], pas: 5, defaut: 40, unite: "%",
        doc: "En deçà de cette confiance du suiveur, la trame n'est pas corrigée. C'est ce qui laisse les consonnes, les souffles et les percussions tranquilles : on ne recolle pas des périodes là où il n'y en a pas.",
        docEn: "Below this follower confidence, the frame is not corrected. That is what leaves consonants, breaths and drums alone: periods are not glued where there are none." },
      { nom: "Écart max", nomEn: "Max deviation", type: "curseur", plage: [0.2, 2], pas: 0.1, defaut: 1, unite: "demi-tons", uniteEn: "semitones",
        doc: "Au-delà de cet écart, la trame n'est pas corrigée : un suiveur se trompe d'octave sur les sons riches, et corriger une erreur d'octave déplacerait la note d'une octave entière. L'écart ne descend jamais sous la moitié du plus grand intervalle de la gamme, pour que toute note rejoigne son degré : un demi-ton et demi sur une pentatonique, deux sur la hirajōshi.",
        docEn: "Beyond this deviation the frame is not corrected: a follower makes octave errors on rich sounds, and correcting one would move the note by a whole octave. The deviation never falls below half the widest interval of the scale, so that every note reaches its degree: one and a half semitones on a pentatonic, two on the hirajoshi." },
    ],
    async executer(ctx) {
      const e = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(e)) return e;
      // `demiTonDeCle` ACCEPTE TOUTE ORTHOGRAPHE, dont les identifiants en minuscules au bémol
      // typographique que ce composant employait et que rien d'autre ne connaissait.
      const tonique = demiTonDeCle(ctx.paramTexte("Tonique", "C")) ?? 0;
      const degres = degresDe(ctx.paramTexte("Gamme", "chromatique"), tonique);
      // L'ÉCART NE DESCEND JAMAIS SOUS LA MOITIÉ DU PLUS GRAND INTERVALLE DE LA GAMME, pour que toute
      // note rejoigne son degré (`demiPlusGrandIntervalle`). La courbe de correction prend le même.
      const ecartMax = Math.max(ctx.paramNombre("Écart max", 1), demiPlusGrandIntervalle(degres));
      const o = {
        degres,
        force: ctx.paramNombre("Force", 100) / 100,
        transitionMs: ctx.paramNombre("Transition", 0),
        seuilConfiance: ctx.paramNombre("Confiance", 40) / 100,
        ecartMaxDemiTons: ecartMax,
        frequence: e.sampleRate,
      };
      const sortie = new AudioBuffer({ numberOfChannels: e.numberOfChannels, length: e.length, sampleRate: e.sampleRate });
      // La correction est calculée canal par canal. Sur une voix enregistrée en stéréo, les deux
      // suivis de hauteur concordent presque toujours ; là où ils divergeraient, l'image pourrait
      // flotter. Une correction commune — suivie une fois, appliquée à tous — demande de séparer le
      // suivi de la resynthèse dans `corrigerHauteur` : relevé à l'audit du 2026-09-22, non fait.
      const voies = Array.from({ length: e.numberOfChannels }, (_, c) => e.getChannelData(c));
      const parVoie = await parCanal<OptionsCorrection, ResultatCorrection>(voies, o, {
        signal: ctx.signal,
        creerWorker: () => new Worker(new URL("../workers/correction-hauteur-worker.ts", import.meta.url), { type: "module" }),
        calcul: corrigerHauteur,
        surProgres: (c, n) => ctx.onProgress?.(traduire("msg.correction.canal", String(c), String(n))),
      });
      const premier = parVoie[0];
      for (let c = 0; c < e.numberOfChannels; c++) sortie.getChannelData(c).set(parVoie[c].audio);
      return {
        valeurs: [sortie, courbeDeCorrection(premier, ecartMax)],
        message: traduire("msg.correction.resume",
          premier.centsMoyen.toFixed(0), Math.round(premier.partCorrigee * 100)),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

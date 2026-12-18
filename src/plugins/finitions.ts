// plugins/finitions.ts — Les quatre dernières pièces manquantes : deux réverbérations que le
// câblage ne sait pas faire, et deux gestes de montage que tout le monde fait tous les jours.
//
// La logique est dans `audio/reverbes-etendues.ts`, `audio/silences.ts` et `audio/effets-montage.ts`,
// testées ; ce fichier n'est que la prise.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import {
  reverberationHachee, shimmerVoie,
  type OptionsHachee, type OptionsVoieShimmer, type ResultatHachee, type ResultatShimmer,
} from "../audio/reverbes-etendues";
import { parCanal } from "./hors-fil";
import { garderDesPauses, planRognage, recollerEnFondu } from "../audio/silences";
import { fusionnerStereo } from "../audio/effets-montage";
import { MODULATION_MIX, bornesModulation, modulationNommee, reglageModule, portModulation } from "./effets-aides";
import { entreeAudio, sansEntree } from "./lire-entree";


export const fiches: FicheAudio[] = ([
  fiche({
    id: "reverbe-hachee", nom: "Réverbération hachée", nomEn: "Gated Reverb",
    univers: "Traitement", famille: "Effets",
    resume: "Une queue de réverbération coupée net par une porte commandée par le son sec.",
    resumeEn: "A reverb tail cut dead by a gate driven by the dry sound.",
    notice: "Réverbère un son percussif et coupe net sa queue, à la commande du son sec. C'est le son de batterie des années quatre-vingt, et il ne s'obtient pas en posant une porte derrière une réverbération : une porte ordinaire écoute ce qu'elle traite : placée après la queue, elle se ferme quand la queue passe sous son seuil, c'est-à-dire tard et progressivement. On entend une extinction, là où l'on voulait un couperet.\n\nIci la porte est commandée par le son sec. Elle s'ouvre à l'attaque, tient un temps fixe, puis coupe net, et c'est ce silence brutal qui fait l'effet. Tant que le sec repasse au-dessus du seuil, le compte à rebours repart : une roulade tient donc la porte ouverte, et le couperet tombe après la dernière frappe.\n\nUne courbe branchée sur l'entrée « Modulation » prend la place de « Mix » : « Modulation min » et « Modulation max » disent alors ce que valent le zéro et le un de cette courbe, et « Mix » cesse d'agir. La queue et la porte se calculent avant le mélange, de sorte que faire varier la part n'en change ni la densité ni l'instant de fermeture.\n\nLe composant annonce la traînée, ce que la réverbération ajoute après la fin du son sec, avant et après hachage : elle passe de plus d'une seconde à quatre dixièmes. La part d'énergie jetée, onze pour cent, ne dit pas la même chose : une queue s'entend longtemps après qu'elle ne pèse plus rien.\n\nLe composant demande une batterie, ou n'importe quoi de percussif : l'effet suppose des attaques nettes, puisque c'est sur elles que la porte se règle.\n\nLe seuil et la chute acceptent une courbe, par « Modulation seuil » et « Modulation chute », chacun avec ses deux bornes. La longueur ajoutée après le son se mesure alors sur la chute la plus forte que le rendu atteindra. Le maintien, lui, n'en accepte pas : il est lu au seul instant où le son sec franchit le seuil.",
    noticeEn: "Reverberates a percussive sound and cuts its tail dead, driven by the dry sound. It is the drum sound of the eighties, and it is not obtained by putting a gate after a reverb: an ordinary gate listens to what it processes: placed after the tail, it closes when the tail falls below its threshold, that is, late and gradually. One hears a decay where a cleaver was wanted.\n\nHere the gate is driven by the dry sound. It opens at the attack, holds for a fixed time, then cuts dead, and that brutal silence is the effect. As long as the dry signal comes back above the threshold the countdown restarts: a roll therefore holds the gate open, and the cleaver falls after the last hit.\n\nA curve connected to the « Modulation » input takes the place of « Mix »: « Modulation min » and « Modulation max » then say what the zero and the one of that curve are worth, and « Mix » stops acting. The tail and the gate are computed before the mix, so that varying the share changes neither their density nor the moment of closing.\n\nThe node reports the trail, what the reverb adds after the dry sound ends, before and after gating: it goes from more than a second to four tenths. The share of energy discarded, eleven per cent, does not say the same thing: a tail is heard long after it weighs nothing.\n\nThe node calls for drums, or anything percussive: the effect assumes clear attacks, since it is on them that the gate is set.\n\nThe threshold and the fall accept a curve, through « Modulation threshold » and « Modulation fall », each with its two bounds. The length added after the sound is then measured on the longest fall the render will reach. The hold does not: it is read at the single instant the dry sound crosses the threshold.",
    // LE PORT DU MÉLANGE GARDE SON NOM COURT, et ses bornes aussi : il est en production, et un
    // graphe enregistré désigne un réglage par son NOM. Les deux ports neufs nomment le leur.
    entrees: [
      { nom: "Audio", type: "audio" },
      portModulation("Mix"),
      portModulation("Seuil", "Threshold", { court: false }),
      portModulation("Chute", "Fall", { court: false }),
    ],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Décroissance", nomEn: "Decay", type: "curseur", plage: [0.2, 4], pas: 0.1, defaut: 1.5, unite: "s",
        doc: "Longueur de la queue avant hachage. Elle décide de la densité et de la couleur de ce qu'on entend pendant le maintien, non de la durée finale ; c'est le maintien qui la fixe.",
        docEn: "Length of the tail before gating. It decides the density and colour of what is heard during the hold, not the final length, the hold sets that." },
      { nom: "Maintien", nomEn: "Hold", type: "curseur", plage: [0.02, 1], pas: 0.01, defaut: 0.2, unite: "s",
        doc: "Temps pendant lequel la porte reste ouverte après la dernière attaque. C'est lui qui fixe la longueur de la queue entendue : deux dixièmes de seconde donnent la caisse claire de 1985.",
        docEn: "How long the gate stays open after the last attack. It sets the length of the tail heard: two tenths of a second give the 1985 snare." },
      { nom: "Chute", nomEn: "Release", type: "curseur", plage: [0.002, 0.3], pas: 0.002, defaut: 0.01, unite: "s",
        doc: "Temps de fermeture. Court, c'est le couperet ; au-delà d'une centaine de millisecondes, on entend un fondu et l'effet disparaît.",
        docEn: "Closing time. Short, it is the cleaver; beyond a hundred milliseconds or so one hears a fade and the effect vanishes." },
      { nom: "Seuil", nomEn: "Threshold", type: "curseur", plage: [-60, -10], pas: 1, defaut: -40, unite: "dB",
        doc: "Niveau du son sec à partir duquel la porte s'ouvre. Trop bas, elle reste ouverte sur le souffle ; trop haut, les frappes douces ne déclenchent plus rien.",
        docEn: "Dry level above which the gate opens. Too low and it stays open on hiss; too high and soft hits no longer trigger anything." },
      { nom: "Mix", nomEn: "Mix", type: "curseur", plage: [0, 100], pas: 1, defaut: 60, unite: "%",
        doc: "Équilibre entre le son sec et la réverbération hachée, à puissance constante : à 0 %, la sortie est l'entrée ; à 100 %, la réverbération seule.",
        docEn: "Balance between dry sound and gated reverb, at constant power: at 0 %, the output is the input; at 100 %, the reverb alone." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "curseur", plage: [0, 999999], pas: 1, defaut: 1,
        doc: "Graine de la réponse de la salle. Une même graine rejoue la même pièce.",
        docEn: "Seed of the room's response. The same seed replays the same room." },
      ...bornesModulation(MODULATION_MIX),
      // LES DEUX BORNES TIENNENT DÉSORMAIS DANS LA COURSE DE LEUR RÉGLAGE, et c'est le réglage qui
      // avait raison des deux côtés. Sa documentation dit du seuil que « trop bas, elle reste
      // ouverte sur le souffle ; trop haut, les frappes douces ne déclenchent plus rien », et de
      // la chute qu'« au-delà d'une centaine de millisecondes, on entend un fondu et l'effet
      // disparaît ». Les bornes allaient de −80 à 0 dB et jusqu'à deux secondes, bien au-delà.
      ...bornesModulation({ ...modulationNommee("Seuil", "Threshold", [-60, -10], "dB"), defauts: [-60, -20] }),
      // LE PAS EST CELUI DU RÉGLAGE BORNÉ, et il manquait : au pas de un, cette borne n'offrait
      // que DEUX positions atteignables, et le curseur était inutilisable.
      ...bornesModulation({ ...modulationNommee("Chute", "Fall", [0.002, 0.3], "s"), defauts: [0.01, 0.3], pas: 0.002 }),
    ],
    async executer(ctx) {
      const e = entreeAudio(ctx, 0);
      if (sansEntree(e)) return e;
      const o: OptionsHachee = {
        decroissanceSec: ctx.paramNombre("Décroissance", 1.5),
        maintienSec: ctx.paramNombre("Maintien", 0.2),
        // Le repli des bornes est donné : ce sont des secondes et des décibels, non des pour cent.
        chuteSec: reglageModule(ctx, e.length, 3, {
          reglage: "Chute", defaut: 0.01, rendu: "pourCent", noms: ["Chute min", "Chute max"],
          bornes: [0.01, 0.3] }),
        seuilDb: reglageModule(ctx, e.length, 2, {
          reglage: "Seuil", defaut: -40, rendu: "pourCent", noms: ["Seuil min", "Seuil max"],
          bornes: [-60, -20] }),
        melange: reglageModule(ctx, e.length, 1, { reglage: "Mix", defaut: 60 }),
        graine: Math.round(ctx.paramNombre("Graine", 1)),
        frequence: e.sampleRate,
      };
      const voies = Array.from({ length: e.numberOfChannels }, (_, c) => e.getChannelData(c));
      const rendus = await parCanal<OptionsHachee, ResultatHachee>(voies, o, {
        signal: ctx.signal,
        creerWorker: () => new Worker(new URL("../workers/hachee-worker.ts", import.meta.url), { type: "module" }),
        calcul: reverberationHachee,
      });
      // La sortie est plus longue que l'entrée : la porte se ferme après la dernière frappe.
      const out = new AudioBuffer({ numberOfChannels: e.numberOfChannels, length: rendus[0].audio.length, sampleRate: e.sampleRate });
      // `copyToChannel` et non `getChannelData().set` : un `Float32Array` revenu d'un ouvrier n'est
      // pas celui du tampon, et une plate-forme où `getChannelData` rend une copie perdrait l'écriture.
      rendus.forEach((r, c) => out.copyToChannel(new Float32Array(r.audio), c));
      const premier = rendus[0];
      return {
        valeurs: [out],
        message: traduire("msg.hachee.resume", premier!.traineeLibreSec.toFixed(2), premier!.traineeSec.toFixed(2)),
      };
    },
  }),
  fiche({
    id: "shimmer", nomDicte: "réverbération scintillante", nom: "Shimmer", nomEn: "Shimmer",
    univers: "Traitement", famille: "Effets",
    resume: "Une réverbération dont la queue monte d'une octave à chaque tour, et s'éloigne en montant.",
    resumeEn: "A reverb whose tail rises an octave at each pass, receding as it climbs.",
    notice: "Une réverbération dont la queue monte d'une octave à chaque tour, et qui s'éloigne en montant. L'effet est associé aux nappes de Brian Eno et Daniel Lanois, et son principe est une boucle : la queue est transposée puis réinjectée dans la réverbération, indéfiniment, chaque tour plus haut et plus faible.\n\nUn graphe acyclique ne peut pas l'exprimer ; c'est une rétroaction, pas une chaîne, et c'est pourquoi cela demande un composant plutôt qu'un câblage. La boucle est donc déroulée en générations : la première est la réverbération du son, la deuxième celle de la première transposée, et ainsi de suite. Quatre ou cinq suffisent ; au-delà, tout est sous le plancher d'audition, et le composant affiche le niveau de chacune pour qu'on le voie.\n\nLa première génération n'est pas transposée, et c'est ce qui rend l'effet reconnaissable : on entend d'abord la salle, puis l'octave qui monte dedans. Transposer dès le premier tour donnerait un son aigu immédiat.\n\nLa réponse de réverbération est normalisée en énergie. Sans cela, chaque convolution ajouterait de l'énergie : la quatrième génération sortirait soixante-quatorze décibels au-dessus de la première, et le réglage de rebouclage ne commanderait rien. Le rebouclage décide seul de l'extinction.\n\nLe mélange accepte une courbe, par l'entrée « Modulation », avec « Modulation min » et « Modulation max ». La décroissance, le rebouclage et la transposition n'en acceptent pas : la première bâtit la réponse que chaque tour convolue, les deux autres s'appliquent au passage d'un tour au suivant.",
    noticeEn: "A reverb whose tail rises an octave at each pass, receding as it climbs. The effect is associated with Brian Eno's and Daniel Lanois's pads, and its principle is a loop: the tail is transposed then fed back into the reverb, indefinitely, each pass higher and quieter.\n\nAn acyclic graph cannot express that, feedback not being a chain, which is why it takes a node rather than a patch. The loop is therefore unrolled into generations: the first is the reverb of the sound, the second the reverb of the first transposed, and so on. Four or five are enough; beyond that everything is below the hearing floor, and the node shows each one's level so it can be seen.\n\nThe first generation is not transposed, and that is what makes the effect recognisable: one hears the room first, then the octave rising inside it. Transposing from the first pass would give an immediate high sound.\n\nThe reverb response is normalised in energy. Without that, every convolution would add energy: the fourth generation would come out seventy-four decibels above the first, and the feedback setting would command nothing. Feedback alone decides the decay.\n\nThe mix accepts a curve, through the « Modulation » input, with « Modulation min » and « Modulation max ». Decay, feedback and transposition do not: the first builds the response each pass convolves, the other two apply when moving from one pass to the next.",
    entrees: [{ nom: "Audio", type: "audio" }, portModulation("Mix")],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Décroissance", nomEn: "Decay", type: "curseur", plage: [0.2, 4], pas: 0.1, defaut: 1.2, unite: "s",
        doc: "Longueur de la queue de chaque génération. Elle se cumule : quatre générations d'une seconde s'étendent bien au-delà d'une seconde.",
        docEn: "Tail length of each generation. It accumulates: four generations of one second extend well beyond one second." },
      { nom: "Rebouclage", nomEn: "Feedback", type: "curseur", plage: [0, 95], pas: 1, defaut: 60, unite: "%",
        doc: "Ce qui repart dans la boucle à chaque tour. C'est lui, et lui seul, qui décide de la vitesse d'extinction, depuis que la réponse est normalisée en énergie.",
        docEn: "What goes back into the loop at each pass. It alone decides the decay, since the response was normalised in energy." },
      { nom: "Transposition", nomEn: "Transposition", type: "curseur", plage: [-12, 24], pas: 1, defaut: 12, unite: "demi-tons", uniteEn: "semitones",
        doc: "Ce que la boucle transpose à chaque tour. Douze donne l'octave du shimmer classique ; sept donne une quinte qui empile des accords ; les valeurs négatives font descendre, ce qui épaissit au lieu d'éclairer.",
        docEn: "What the loop transposes at each pass. Twelve gives the classic shimmer octave; seven gives a fifth that stacks chords; negative values descend, which thickens instead of brightening." },
      { nom: "Générations", nomEn: "Generations", type: "curseur", plage: [1, 8], pas: 1, defaut: 4,
        doc: "Nombre de tours déroulés. Au-delà de quatre ou cinq, tout est sous le plancher d'audition et le calcul coûte pour rien ; le composant affiche le niveau de chaque génération pour qu'on le voie.",
        docEn: "Number of passes unrolled. Beyond four or five everything is below the hearing floor and the computation costs for nothing, the node shows each generation's level so it can be seen." },
      { nom: "Mix", nomEn: "Mix", type: "curseur", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
        doc: "Équilibre entre le son sec et la réverbération, à puissance constante : à 0 %, la sortie est l'entrée ; à 100 %, la réverbération seule.",
        docEn: "Balance between dry sound and reverb, at constant power: at 0 %, the output is the input; at 100 %, the reverb alone." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "curseur", plage: [0, 999999], pas: 1, defaut: 1,
        doc: "Graine de la réponse de la salle.", docEn: "Seed of the room's response." },
      ...bornesModulation(MODULATION_MIX),
    ],
    async executer(ctx) {
      const e = entreeAudio(ctx, 0);
      if (sansEntree(e)) return e;
      const o = {
        decroissanceSec: ctx.paramNombre("Décroissance", 1.2),
        rebouclage: ctx.paramNombre("Rebouclage", 60) / 100,
        demiTons: ctx.paramNombre("Transposition", 12),
        generations: Math.round(ctx.paramNombre("Générations", 4)),
        melange: reglageModule(ctx, e.length, 1, { reglage: "Mix", defaut: 50 }),
        graine: Math.round(ctx.paramNombre("Graine", 1)),
        frequence: e.sampleRate,
      };
      const out = new AudioBuffer({ numberOfChannels: e.numberOfChannels, length: e.length, sampleRate: e.sampleRate });
      // La transposition du catalogue, qui garde la durée, est choisie par `shimmerVoie` : une
      // fonction ne peut pas traverser un worker, elle est donc désignée du bon côté du fil.
      const voies = Array.from({ length: e.numberOfChannels }, (_, c) => e.getChannelData(c));
      const parVoie = await parCanal<OptionsVoieShimmer, ResultatShimmer>(voies, o, {
        signal: ctx.signal,
        creerWorker: () => new Worker(new URL("../workers/shimmer-worker.ts", import.meta.url), { type: "module" }),
        calcul: shimmerVoie,
      });
      const premier = parVoie[0];
      for (let c = 0; c < e.numberOfChannels; c++) out.getChannelData(c).set(parVoie[c].audio);
      return {
        valeurs: [out],
        message: traduire("msg.shimmer.resume",
          premier!.generationsDb.map((d) => d.toFixed(0)).join(" \u00b7 ")),
      };
    },
  }),
  fiche({
    id: "rogner-silences", nom: "Rogner les silences", nomEn: "Trim Silence",
    univers: "Traitement", famille: "Montage",
    resume: "Retire le silence au début et à la fin d'une prise, et au milieu si on le demande.",
    resumeEn: "Removes silence at the start and end of a take, and in the middle if asked.",
    notice: "Retire les silences d'un enregistrement, aux bords ou partout.\n\nLe seuil se compte en décibels. Un seuil linéaire à 0,01 paraît petit et vaut quarante décibels sous la pleine échelle, c'est-à-dire un niveau où une respiration, une queue de réverbération ou un souffle de préampli vivent encore. En décibels, on sait ce qu'on coupe.\n\nLa marge existe parce qu'un seuil seul coupe toujours trop. L'attaque d'un son monte depuis le silence : le premier échantillon au-dessus du seuil arrive déjà après le début de la montée, et rogner là donne un clic et une attaque tronquée. Quelques dizaines de millisecondes rendues de part et d'autre suffisent.\n\nCe qui est mesuré est l'enveloppe, pas l'échantillon. Une sinusoïde passe par zéro deux fois par période : au seul examen de l'échantillon, tout son contient des silences de quelques dixièmes de milliseconde, et le mode « Partout » découperait un la 440 en huit cent quatre-vingts morceaux par seconde.\n\nDeux portées. Aux bords, on ne touche pas à ce qui se passe au milieu : un silence entre deux phrases fait partie du jeu, et le retirer change la musique. Partout, on retire aussi les silences intérieurs plus longs que la durée minimale ; c'est un autre métier, celui du montage de parole. Les deux canaux sont toujours rognés aux mêmes endroits, faute de quoi l'image se décalerait.\n\nEn portée Partout, deux réglages règlent les coupes. Pause gardée ramène chaque silence retiré à une pause de cette durée, prise dans le silence lui-même, moitié de chaque côté : le débit garde ses respirations et la prise garde son fond sonore. À 0, le silence est supprimé. Fondu enchaîne chaque raccord par un fondu à puissance constante de cette durée, qui évite le clic et la coupure nette d'un souffle ; il ne dépasse jamais la moitié d'un des deux morceaux qu'il relie. À 0, les morceaux sont recollés bout à bout. Aux bords, il n'y a ni silence intérieur ni raccord, et ces deux réglages n'agissent pas.",
    noticeEn: "Trims the silences of a recording, at the edges or throughout.\n\nThe threshold is counted in decibels. A linear threshold of 0.01 looks small and is forty decibels below full scale, that is, a level where a breath, a reverb tail or a preamp hiss are still alive. In decibels, one knows what is being cut.\n\nThe margin exists because a threshold alone always cuts too much. A sound's attack rises out of silence: the first sample above the threshold already arrives after the rise began, and trimming there gives a click and a truncated attack. A few dozen milliseconds given back on either side are enough.\n\nWhat is measured is the envelope, not the sample. A sinusoid crosses zero twice per period: looking at samples alone, every sound contains silences of a few tenths of a millisecond, and the « Everywhere » mode would cut an A 440 into eight hundred and eighty pieces per second.\n\nTwo scopes. At the edges, what happens in the middle is untouched: a silence between two phrases is part of the playing, and removing it changes the music. Everywhere, inner silences longer than the minimum duration are removed too; that is another craft, speech editing. Both channels are always trimmed at the same places, failing which the image would shift.\n\nIn the Everywhere scope, two settings shape the cuts. Kept pause brings each removed silence down to a pause of this length, taken from the silence itself, half on each side: the delivery keeps its breaths and the take keeps its background sound. At 0, the silence is removed. Crossfade joins each cut with an equal-power crossfade of this length, which avoids the click and the abrupt cut of a hiss; it never exceeds half of either of the two pieces it joins. At 0, the pieces are butted together. At the edges there is neither inner silence nor join, and these two settings have no effect.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Seuil", nomEn: "Threshold", type: "curseur", plage: [-80, -20], pas: 1, defaut: -60, unite: "dB",
        doc: "En deçà de ce niveau, c'est du silence. −60 laisse passer presque tout ce qui s'entend ; −40 rogne franchement, au risque d'emporter une queue de réverbération.",
        docEn: "Below this level it is silence. -60 lets through almost everything audible; -40 trims firmly, at the risk of taking a reverb tail with it." },
      { nom: "Marge", nomEn: "Margin", type: "curseur", plage: [0, 500], pas: 5, defaut: 50, unite: "ms",
        doc: "Ce qui est rendu de part et d'autre. Sans marge, l'attaque est tronquée et l'on entend un clic : le premier échantillon au-dessus du seuil arrive déjà après le début de la montée.",
        docEn: "What is given back on either side. Without a margin the attack is truncated and a click is heard: the first sample above the threshold already arrives after the rise began." },
      { nom: "Portée", nomEn: "Scope", type: "choix",
        options: ["Bords", "Partout"], optionsEn: ["Edges", "Everywhere"],
        optionIds: ["bords", "partout"], defaut: "Bords", defautEn: "Edges",
        doc: "Aux bords, le milieu n'est pas touché : un silence entre deux phrases fait partie du jeu. Partout, les silences intérieurs assez longs sont retirés aussi ; c'est le montage de parole, et cela change la musique.",
        docEn: "At the edges, the middle is untouched: a silence between two phrases is part of the playing. Everywhere, long enough inner silences are removed too; that is speech editing, and it changes the music." },
      { nom: "Durée minimale", nomEn: "Minimum length", type: "curseur", plage: [0.1, 5], pas: 0.1, defaut: 0.5, unite: "s",
        doc: "En mode Partout : longueur à partir de laquelle un silence intérieur est retiré. En deçà, il est conservé. Sans effet quand « Portée » vaut « Bords ».",
        docEn: "In Everywhere mode: the length from which an inner silence is removed. Below it, it is kept. Has no effect when « Scope » is « Edges »." },
      { nom: "Pause gardée", nomEn: "Kept pause", type: "curseur", plage: [0, 2000], pas: 10, defaut: 0, unite: "ms",
        doc: "En mode Partout : chaque silence retiré est ramené à une pause de cette durée, prise dans le silence lui-même, moitié de chaque côté, ce qui garde le fond sonore de la prise. À 0, le silence est supprimé. Un silence plus court que cette pause est gardé entier. Aux bords, il n'y a pas de silence intérieur, et ce réglage n'agit pas. Sans effet quand « Portée » vaut « Bords ».",
        docEn: "In Everywhere mode: each removed silence is brought down to a pause of this length, taken from the silence itself, half on each side, which keeps the take's background sound. At 0, the silence is removed. A silence shorter than this pause is kept whole. At the edges there is no inner silence, and this setting has no effect. Has no effect when « Scope » is « Edges »." },
      { nom: "Fondu", nomEn: "Crossfade", type: "curseur", plage: [0, 50], pas: 1, defaut: 10, unite: "ms",
        doc: "En mode Partout : chaque raccord est un fondu enchaîné à puissance constante de cette durée, qui évite le clic et la coupure nette d'un souffle de fond. Le fondu ne dépasse jamais la moitié d'un des deux morceaux qu'il relie. À 0, les morceaux sont recollés bout à bout. Aux bords, il n'y a pas de raccord, et ce réglage n'agit pas. Sans effet quand « Portée » vaut « Bords ».",
        docEn: "In Everywhere mode: each join is an equal-power crossfade of this length, which avoids the click and the abrupt cut of a background hiss. The crossfade never exceeds half of either of the two pieces it joins. At 0, the pieces are butted together. At the edges there is no join, and this setting has no effect. Has no effect when « Scope » is « Edges »." },
    ],
    async executer(ctx) {
      const e = entreeAudio(ctx, 0);
      if (sansEntree(e)) return e;
      // LE PLAN EST CALCULÉ SUR LA SOMME DES CANAUX, et appliqué à tous : rogner chaque canal selon
      // son propre silence décalerait l'image dès qu'un côté commence avant l'autre.
      const n = e.length;
      const somme = new Float32Array(n);
      for (let c = 0; c < e.numberOfChannels; c++) {
        const d = e.getChannelData(c);
        for (let i = 0; i < n; i++) somme[i] += d[i] / e.numberOfChannels;
      }
      const plan = planRognage(somme, {
        seuilDb: ctx.paramNombre("Seuil", -60),
        margeMs: ctx.paramNombre("Marge", 50),
        frequence: e.sampleRate,
        partout: ctx.paramTexte("Portée", "bords") === "partout",
        dureeMinSec: ctx.paramNombre("Durée minimale", 0.5),
      });
      if (plan.gardes.length === 0) {
        return { valeurs: [null], message: traduire("msg.rognage.silencieux") };
      }
      // EN MODE PARTOUT, LES SILENCES SONT RAMENÉS À UNE PAUSE ET LES RACCORDS FONDUS. Aux bords il
      // n'y a qu'un morceau, donc ni silence intérieur ni raccord : les deux réglages y sont inertes,
      // ce que leur documentation dit. Voir `garderDesPauses` et `recollerEnFondu`.
      const sr = e.sampleRate;
      const gardes = garderDesPauses(plan.gardes, Math.round((ctx.paramNombre("Pause gardée", 0) / 1000) * sr));
      const canaux = recollerEnFondu(
        Array.from({ length: e.numberOfChannels }, (_, c) => e.getChannelData(c)), gardes,
        Math.round((ctx.paramNombre("Fondu", 10) / 1000) * sr));
      const out = new AudioBuffer({ numberOfChannels: e.numberOfChannels, length: canaux[0].length, sampleRate: e.sampleRate });
      canaux.forEach((x, c) => out.getChannelData(c).set(x));
      return {
        valeurs: [out],
        message: traduire("msg.rognage.resume",
          (e.duration).toFixed(2), (out.length / e.sampleRate).toFixed(2), String(plan.gardes.length)),
      };
    },
  }),
  fiche({
    id: "fusion-stereo", nom: "Fusionner en stéréo", nomEn: "Merge to Stereo",
    univers: "Traitement", famille: "Montage",
    resume: "Réunit deux prises mono en une stéréo : la première à gauche, la seconde à droite.",
    resumeEn: "Joins two mono takes into one stereo: the first on the left, the second on the right.",
    notice: "L'inverse du séparateur de canaux, qui existait seul : on pouvait défaire une stéréo sans pouvoir en refaire une. C'est le geste de toute prise à deux micros, deux fichiers mono, deux chaînes de traitement séparées, et une stéréo à la fin.\n\nLa durée est celle du plus long, et le plus court est complété par du silence plutôt que bouclé ou étiré : deux prises de longueurs différentes ne sont pas la même prise, et faire coïncider leurs fins inventerait un alignement que personne n'a demandé. Si vous voulez cet alignement, le composant « Aligneur de piste » le fait, et il le dit.",
    noticeEn: "The inverse of the channel splitter, which existed alone: one could take a stereo apart without being able to put one together. It is the gesture of every two-microphone take, two mono files, two separate processing chains, and a stereo at the end.\n\nThe length is that of the longer one, and the shorter is padded with silence rather than looped or stretched: two takes of different lengths are not the same take, and making their ends coincide would invent an alignment nobody asked for. If that alignment is wanted, the « Track Aligner » node does it, and says so.",
    entrees: [
      { nom: "Gauche", nomEn: "Left", type: "audio" },
      { nom: "Droite", nomEn: "Right", type: "audio" },
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [],
    async executer(ctx) {
      const g = entreeAudio(ctx, 0), d = entreeAudio(ctx, 1);
      if (sansEntree(g)) return g;
      if (sansEntree(d)) return d;
      const out = fusionnerStereo(g, d);
      return {
        valeurs: [out],
        message: traduire("msg.fusion.resume", g.duration.toFixed(2), d.duration.toFixed(2), out.duration.toFixed(2)),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

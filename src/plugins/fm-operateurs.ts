// plugins/fm-operateurs.ts — Un synthé FM à six opérateurs, et huit façons de les brancher.
//
// CE QU'IL AJOUTE AU CATALOGUE. Le dépôt n'avait que le cas à deux opérateurs, où il n'existe
// qu'un seul branchement possible : l'un module l'autre, et tout le timbre tient dans un
// rapport et un indice. Avec six, c'est le branchement qui fait le timbre, et c'est de là que
// viennent les cloches, les cuivres et les pianos électriques du procédé.
//
// VINGT-TROIS RÉGLAGES, ET C'EST LE NOMBRE JUSTE. Trois par opérateur, rapport, niveau et
// déclin, font dix-huit ; les cinq autres sont le branchement, la hauteur, la durée, la
// rétroaction et le volume. Les réduire reviendrait à rendre des opérateurs identiques entre
// eux, ce qui est précisément ce qu'un synthé à six opérateurs n'est pas. Six autres
// n'appartiennent qu'à l'entrée MIDI, et ne paraissent que lorsqu'elle est branchée : les trois
// des notes, et les trois de la salle (lot 2 du plan du mélangeur MIDI, 2026-12-03), déclarés par
// `reglages-de-la-salle.ts`.
//
// L'ENTRÉE MIDI, demandée par Fabien le 2026-12-03 et réglée par sept décisions (notes
// partagées, `fm-six-operateurs-midi-2026-12-03.md`). Branchée, chaque note est jouée seule
// puis posée à son instant, par `audio/fm-midi.ts`. SANS ELLE, LE SON EST CELUI D'AVANT AU BIT
// PRÈS : le chemin d'une note seule n'a pas changé d'une opération, et
// `plugins/fm-operateurs.test.ts` tient seize empreintes relevées sur le code d'avant.
//
// LE CALCUL EST DANS `audio/fm-operateurs.ts`, qui porte en tête la contrainte d'ordre des
// indices et la raison pour laquelle un niveau n'a pas le même sens des deux côtés.

import { fiche, reglagePartage } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { FREQUENCE_ECH, versBuffer } from "./instruments-communs";
import { ALGORITHMES, OPERATEURS, algorithmeDe, synthetiserFm } from "../audio/fm-operateurs";
import { notesJouees, rendreFmMidi } from "../audio/fm-midi";
import { type NoteMidi, lireMidi } from "../audio/midi";
import { avecLaSalle } from "../audio/reverbe-de-bus";
import { lireSalle, reglagesDeLaSalle } from "./reglages-de-la-salle";
import { plafonnerCrete } from "../audio/commun";

// LES DEUX PILES PARTENT ÉQUILIBRÉES, et un balayage de tous les réglages dans l'application
// l'a imposé. Avec une seconde porteuse à quinze pour cent, les opérateurs cinq et six et la
// rétroaction ne déplaçaient le résultat qu'au septième chiffre : ils agissaient, mais
// personne ne les aurait entendus en les réglant. Le branchement par défaut ayant deux piles,
// les deux doivent s'entendre.
const DEFAUTS_RAPPORT = [1, 2, 3, 1, 2, 3];
const DEFAUTS_NIVEAU = [100, 45, 30, 70, 40, 25];
const DEFAUTS_DECLIN = [1.5, 1, 0.7, 0.5, 0.4, 0.3];

/**
 * Les numéros des opérateurs, un littéral chacun : c'est ce qui fait vérifier les dix-huit noms
 * qu'on en tire, à la déclaration comme à la lecture. Calculé depuis le rang, `Rapport ${k + 1}`
 * valait `string`. `satisfies` tient leur nombre égal à celui du calcul.
 */
const NUMEROS = [1, 2, 3, 4, 5, 6] as const satisfies { length: typeof OPERATEURS };

/**
 * Les trois réglages d'un opérateur, engendrés plutôt que recopiés six fois.
 *
 * ILS SONT RANGÉS PAR OPÉRATEUR ET NON PAR NATURE, parce que l'inspecteur suit l'ordre de
 * déclaration : les trois réglages d'un même opérateur se lisent l'un sous l'autre, ce qui
 * est la façon dont on règle un opérateur, plutôt que six rapports suivis de six niveaux. La
 * fiche d'un paramètre n'ayant pas de champ de groupe, l'ordre est le seul rangement
 * disponible, et en déclarer un que personne ne lit n'aurait rien rangé.
 */
function reglagesDesOperateurs() {
  return NUMEROS.flatMap((n, k) => [
      reglagePartage({ nom: `Rapport ${n}`, nomEn: `Ratio ${n}`, type: "curseur", plage: [0.1, 16], pas: 0.1,
        defaut: DEFAUTS_RAPPORT[k],
        doc: `Rapport entre la fréquence de l'opérateur ${n} et celle de la note. Un rapport entier donne un spectre harmonique, un rapport non entier une cloche ou un métal.`,
        docEn: `Ratio between the frequency of operator ${n} and that of the note. A whole ratio gives a harmonic spectrum, a fractional one a bell or a metal.` }),
      reglagePartage({ nom: `Niveau ${n}`, nomEn: `Level ${n}`, type: "curseur", plage: [0, 100], pas: 1,
        defaut: DEFAUTS_NIVEAU[k], unite: "%",
        doc: `Niveau de l'opérateur ${n}. S'il est porteur dans le branchement choisi, c'est une amplitude ; s'il module, c'est un indice de modulation, et il enrichit alors celui qu'il module. À zéro il est muet, ce qui coupe aussi la pile au-dessus de lui : son rapport et son déclin restent alors sans effet.`,
        docEn: `Level of operator ${n}. If it is a carrier in the chosen routing, this is an amplitude; if it modulates, it is a modulation index, and it then enriches the one it modulates. At zero it is silent, which also cuts the stack above it: its ratio and its decay then have no effect.` }),
      reglagePartage({ nom: `Déclin ${n}`, nomEn: `Decay ${n}`, type: "curseur", plage: [0.05, 10], pas: 0.05,
        defaut: DEFAUTS_DECLIN[k], unite: "s",
        doc: `Temps de décroissance de l'opérateur ${n}. Donner aux modulateurs un déclin plus court qu'à la porteuse fait un son qui s'éclaircit en s'éteignant, ce qui est le comportement d'une corde frappée.`,
        docEn: `Decay time of operator ${n}. Giving the modulators a shorter decay than the carrier makes a sound that clears as it dies away, which is how a struck string behaves.` }),
  ]);
}

/**
 * Vrai quand le branchement d'un nœud est « Six porteuses », écrit par son identifiant ou par son libellé dans
 * l'une des deux langues, tel que l'inspecteur le lui passe : aucun opérateur n'y module.
 */
const sansModulateur = (d: Record<string, unknown>) => {
  const v = String(((d.parametres ?? {}) as Record<string, unknown>).Branchement ?? "");
  const additif = ALGORITHMES.find((a) => a.id === "additif");
  return v === additif?.id || v === additif?.fr || v === additif?.en;
};

export const fiches: FicheAudio[] = ([
  fiche({
    id: "fm-six-operateurs", nom: "FM à six opérateurs", nomEn: "Six-Operator FM",
    univers: "Entrées", famille: "Synthétiseurs",
    resume: "Six opérateurs et huit branchements : c'est le branchement qui fait le timbre.",
    resumeEn: "Six operators and eight routings: the routing is what makes the timbre.",
    etiquettes: ["fm", "operateurs", "operators", "dx7", "cloche", "piano", "modulation"],
    entrees: [{ nom: "MIDI", type: "midi", requis: false }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      {
        nom: "Branchement", nomEn: "Routing", type: "choix",
        options: ALGORITHMES.map((a) => a.fr), optionsEn: ALGORITHMES.map((a) => a.en),
        optionIds: ALGORITHMES.map((a) => a.id), defaut: "Deux piles de trois",
        defautEn: "Two stacks of three",
        doc: "Qui module qui, et qui s'entend. « Pile de six » donne le spectre le plus dense, un seul opérateur s'entendant et les cinq autres le déformant l'un après l'autre. « Six porteuses » ne module rien et revient à une somme de six sinus. Entre les deux, le nombre de porteuses et la profondeur des piles décident du caractère.",
        docEn: "Who modulates whom, and who is heard. « Stack of six » gives the densest spectrum, a single operator being heard and the other five bending it one after another. « Six carriers » modulates nothing and amounts to a sum of six sines. Between the two, the number of carriers and the depth of the stacks decide the character.",
      },
      { nom: "Fréquence", nomEn: "Frequency", type: "curseur", plage: [20, 4000], pas: 1, defaut: 220, unite: "Hz",
        doc: "Hauteur de la note. Les rapports des six opérateurs s'y appliquent. Sans effet quand un MIDI est branché : chacune de ses notes porte sa hauteur.",
        docEn: "Pitch of the note. The ratios of the six operators apply to it. No effect when a MIDI file is connected: each of its notes carries its own pitch." },
      { nom: "Durée", nomEn: "Duration", type: "curseur", plage: [0.2, 10], pas: 0.1, defaut: 2, unite: "s",
        doc: "Durée du son généré. Un déclin plus long qu'elle sera coupé net à la fin. Sans effet quand un MIDI est branché : chacune de ses notes dure ce que le MIDI lui donne.",
        docEn: "Duration of the generated tone. A decay longer than it will be cut short at the end. No effect when a MIDI file is connected: each of its notes lasts what the MIDI gives it." },
      { nom: "Rétroaction", nomEn: "Feedback", type: "curseur", plage: [0, 100], pas: 1, defaut: 0, unite: "%",
        doc: "Part de sa propre sortie que le sixième opérateur se renvoie. Elle enrichit son spectre jusqu'au bruit, et n'agit que si le sixième opérateur a un niveau.",
        docEn: "Share of its own output that the sixth operator sends back to itself. It enriches its spectrum as far as noise, and acts only if the sixth operator has a level." },
      { nom: "Volume", nomEn: "Volume", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Niveau de la sortie, après normalisation de la crête.",
        docEn: "Output level, after the peak has been normalised." },
      ...reglagesDesOperateurs(),
      // LES TROIS RÉGLAGES DE L'ENTRÉE MIDI ne paraissent que lorsqu'elle est branchée (`port`) : sans elle,
      // le nœud rend le son d'avant au bit près, et ils n'ont rien à commander.
      { nom: "Relâchement", nomEn: "Release", type: "curseur", plage: [0, 10], pas: 0.01, defaut: 0.3, unite: "s", port: 0,
        doc: "À la fin de chaque note reçue sur l'entrée « MIDI », chaque opérateur perd 60 dB en ce temps, en plus de son propre déclin. À 0, la note se tait à sa fin.",
        docEn: "At the end of each note received on the « MIDI » input, every operator loses 60 dB in this time, on top of its own decay. At 0, the note stops at its end." },
      { nom: "Vélocité vers le volume", nomEn: "Velocity to volume", type: "curseur", plage: [0, 100], pas: 1, defaut: 60, unite: "%", port: 0,
        doc: "La part du niveau de chaque note reçue sur l'entrée « MIDI » que sa vélocité commande : à 0 %, toutes les notes sortent au même niveau.",
        docEn: "The part of the level of each note received on the « MIDI » input that its velocity drives: at 0 %, every note comes out at the same level." },
      { nom: "Vélocité vers l'indice", nomEn: "Velocity to index", type: "curseur", plage: [0, 100], pas: 1, defaut: 50, unite: "%", port: 0,
        doc: "La part de l'indice des modulateurs que la vélocité de chaque note reçue sur l'entrée « MIDI » commande : une note jouée fort est plus brillante. Sans effet quand « Branchement » vaut « Six porteuses », qui n'a pas de modulateur.",
        docEn: "The part of the modulators' index that the velocity of each note received on the « MIDI » input drives: a note played hard is brighter. No effect when « Routing » is « Six carriers », which has no modulator.",
        inerte: sansModulateur,
        inerteRaison: "« Branchement » vaut « Six porteuses » : aucun opérateur ne module.",
        inerteRaisonEn: "« Routing » is « Six carriers »: no operator modulates." },
      ...reglagesDeLaSalle({
        doc: "L'envoi vers la salle de chaque canal du fichier reçu sur l'entrée « MIDI », au départ du fichier. Un contrôleur 91 du fichier le remplace sur son canal, à son instant. À 0 %, seuls les canaux qui reçoivent un contrôleur 91 sonnent dans la salle.",
        docEn: "The send to the room of each channel of the file received on the « MIDI » input, from the start of the file. A controller 91 in the file replaces it on its channel, from its instant. At 0 %, only channels that receive a controller 91 sound in the room.",
      }, { port: 0, nom: "MIDI", nomEn: "MIDI" }),
    ],
    async executer(ctx) {
      const algorithme = ctx.paramTexte("Branchement", "deux-piles");
      const frequence = ctx.paramNombre("Fréquence", 220);
      const operateurs = NUMEROS.map((n, k) => ({
        rapport: ctx.paramNombre(`Rapport ${n}`, DEFAUTS_RAPPORT[k]),
        niveau: ctx.paramNombre(`Niveau ${n}`, DEFAUTS_NIVEAU[k]) / 100,
        declin: ctx.paramNombre(`Déclin ${n}`, DEFAUTS_DECLIN[k]),
      }));
      const algo = algorithmeDe(algorithme);
      const nomDuBranchement = langueCourante() === "en" ? algo.en : algo.fr;

      // UN MIDI BRANCHÉ : chaque note jouée seule, posée à son instant, sous ses contrôleurs ; « Fréquence » et
      // « Durée » sont alors sans effet.
      const fichier = ctx.entree(0);
      if (fichier instanceof File) {
        const lu = await lireMidi(fichier);
        const jouees = notesJouees(lu.notes);
        if (jouees.length === 0) return { valeurs: [null], erreur: true, message: traduire("msg.fm.canal_10") };
        const sr = FREQUENCE_ECH();
        const reglagesDesNotes = {
          algorithme, operateurs, retroaction: ctx.paramNombre("Rétroaction", 0) / 100,
          relachement: ctx.paramNombre("Relâchement", 0.3),
          velociteVolume: ctx.paramNombre("Vélocité vers le volume", 60) / 100,
          velociteIndice: ctx.paramNombre("Vélocité vers l'indice", 50) / 100,
          volume: Math.max(0, Math.min(1, ctx.paramNombre("Volume", 80) / 100)),
        };
        const rendre = (n: readonly NoteMidi[]) => rendreFmMidi(n, lu.controleurs, reglagesDesNotes, sr);
        const { gauche, droite } = avecLaSalle(rendre(jouees), jouees.map((x) => x.canal), lireSalle(ctx), sr, lu.controleurs,
          (canal) => rendre(jouees.filter((x) => x.canal === canal)));
        const sortie = new AudioBuffer({ numberOfChannels: 2, length: gauche.length, sampleRate: sr });
        sortie.getChannelData(0).set(gauche);
        sortie.getChannelData(1).set(droite);
        plafonnerCrete(sortie);
        return { valeurs: [sortie], message: traduire("msg.fm.midi", nomDuBranchement, jouees.length, (sortie.length / sr).toFixed(1)) };
      }

      const signal = synthetiserFm({
        frequence,
        duree: ctx.paramNombre("Durée", 2),
        algorithme,
        operateurs,
        retroaction: ctx.paramNombre("Rétroaction", 0) / 100,
      }, FREQUENCE_ECH());

      return {
        // `versBuffer` ATTEND DES POUR CENT et divise lui-même : diviser ici aussi sortait cent
        // fois trop bas, soit quarante décibels.
        valeurs: [versBuffer(signal, ctx.paramNombre("Volume", 80))],
        message: traduire("msg.fm.resultat", nomDuBranchement, algo.porteuses.length, Math.round(frequence)),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

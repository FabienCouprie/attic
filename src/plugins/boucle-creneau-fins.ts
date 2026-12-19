// plugins/boucle-creneau-fins.ts — Refermer une boucle par créneau sur un fichier MIDI, ou sur un son.
//
// LE DÉBUT PAR CRÉNEAU SERT À TOUS LES TYPES : il ne dit qu'un instant et une durée. Seule une fin de
// séquence le refermait (`boucle-creneau.ts`). Lot 4 du plan « Les mêmes boucles pour l'audio, la séquence et
// le MIDI », validé par Fabien le 2026-12-19. Le calcul est dans `audio/boucle-midi-creneaux.ts` et
// `audio/boucle-audio-creneaux.ts`, et ce que les deux partagent dans `audio/creneaux.ts`.
//
// « PLIER » EST À « OUI » POUR LE MIDI ET À « NON » POUR LE SON. Plier un fichier MIDI déplace des notes, sans
// rien perdre. Étirer un son l'abîme un peu, et la résonance d'un synthé dépasse presque toujours son
// créneau : la plier resserrerait la musique pour faire de la place à la queue.

import { fiche, reglagePartage } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { reunirCreneauxAudio } from "../audio/boucle-audio-creneaux";
import { reunirCreneauxMidi } from "../audio/boucle-midi-creneaux";
import { etirerDuree } from "../audio/commun";
import type { DepartDuContenu } from "../audio/creneaux";
import type { Sequence } from "../audio/sequence";
import { choixOuiNon } from "../core/oui-non";
import { langueCourante } from "../i18n";
import { FICHE_CRENEAU_FIN_AUDIO, FICHE_CRENEAU_FIN_MIDI } from "./boucleSequencesGlobal";
import { finirLaPasse } from "./fin-de-passes";
import { appliquerSoundTouch } from "./soundtouch";

const en = () => langueCourante() === "en";

const PORT_MIDI = { nom: "MIDI", nomEn: "MIDI", type: "midi" } as const;
const PORT_AUDIO = { nom: "Audio", nomEn: "Audio", type: "audio" } as const;

export const COMPTE_DEPUIS = reglagePartage({
  nom: "Contenu compté depuis", nomEn: "Content counted from", type: "choix",
  options: ["Automatique", "Le début du créneau", "Le début de la pièce"],
  optionsEn: ["Automatic", "The start of the slot", "The start of the piece"],
  optionIds: ["automatique", "creneau", "piece"], defaut: "Automatique", defautEn: "Automatic",
  doc: "Ce que vaut l'instant zéro de ce que les passes rendent. « Le début du créneau » pour une chaîne qui commence à zéro, « Le début de la pièce » pour une chaîne qui joue la note du créneau à son instant. « Automatique » retient le second quand toutes les passes se taisent jusqu'au début de leur créneau, et le message le dit.",
  docEn: "What time zero means in what the passes return. « The start of the slot » for a chain that starts at zero, « The start of the piece » for a chain that plays the slot's note at its instant. « Automatic » takes the second when every pass is silent until the start of its slot, and the message says so.",
});

export const lireDepart = (valeur: string): DepartDuContenu => (valeur === "creneau" || valeur === "piece" ? valeur : "automatique");

/** Le début publie chaque créneau comme une séquence d'une note, qui le couvre. */
const placeDe = (creneau: Sequence) => ({ debut: creneau.notes[0].debut, largeur: creneau.notes[0].fin - creneau.notes[0].debut });
const CRENEAUX = () => ({
  mot: en() ? ["slot filled", "slots filled"] as const : ["créneau rempli", "créneaux remplis"] as const,
  nommer: (rang: number) => `${en() ? "slot" : "créneau"} ${rang + 1}`,
});
/** Ce que chaque fin dit du compte retenu, la fin de séquence comprise. */
export const direLeCompte = (depuisLaPiece: boolean) =>
  (depuisLaPiece ? (en() ? " · counted from the start of the piece" : " · comptés depuis le début de la pièce") : "");
/** Ce que les deux fins disent de la pose. */
const direLaPose = (r: { plies: number; depuisLaPiece: boolean }) =>
  (r.plies > 0 ? ` · ${r.plies} ${en() ? "folded" : r.plies > 1 ? "pliés" : "plié"}` : "") + direLeCompte(r.depuisLaPiece);

/**
 * Change la durée d'un son sans changer sa hauteur.
 *
 * DEUX ÉTIREURS, ET LA MESURE QUI LES DÉPARTAGE (2026-12-19, huit attaques en quatre secondes). En étirant,
 * SoundTouch répète les attaques : il en rend dix-huit à deux fois la durée, là où le vocodeur de phase en
 * rend huit. En resserrant, il les garde nettes et le vocodeur les fond. SoundTouch ne rend rien sous 8 192
 * échantillons : le vocodeur prend aussi ces sons-là.
 */
const etirer = (son: AudioBuffer, facteur: number): AudioBuffer =>
  (facteur < 1 && son.length >= 8192 ? appliquerSoundTouch(son, { tempo: 1 / facteur }) : etirerDuree(son, facteur));

export const fiches: FicheAudio[] = [
  fiche({
    id: FICHE_CRENEAU_FIN_MIDI, nom: "Fin de boucle par créneau MIDI", nomEn: "MIDI Slot Loop End",
    univers: "Traitement", famille: "Montage", boucleParPasses: true,
    resume: "Referme une boucle par créneau dont la chaîne rend du MIDI : chaque passe est posée à son créneau, et toutes sont réunies dans un fichier.",
    resumeEn: "Closes a slot loop whose chain returns MIDI: each pass is laid in its slot, and all are reunited in one file.",
    notice: "Referme une boucle par créneau et rend un fichier MIDI où ce que chaque passe a produit occupe son créneau. Le début est « Début de boucle par créneau », qui donne à la chaîne l'instant et la durée de chaque créneau.\n\n"
      + "« Plier » étire ou resserre ce que la passe rend pour qu'il occupe exactement la durée de son créneau. Tous les instants du fichier sont multipliés par un même facteur, silences et contrôleurs compris : les rapports du rythme sont gardés, et c'est la pulsation qui change. À « Non », chaque passe garde sa durée propre ; deux passes peuvent alors se recouvrir.\n\n"
      + "« Contenu compté depuis » dit ce que vaut l'instant zéro de ce que les passes rendent :\n"
      + "• « Le début du créneau » : la chaîne commence à zéro, et la passe est posée au début de son créneau.\n"
      + "• « Le début de la pièce » : la chaîne joue déjà à l'instant du créneau, comme celle qui met en MIDI la note que le début rend ; la passe est laissée à sa place.\n"
      + "• « Automatique » : le second, quand toutes les passes se taisent jusqu'au début de leur créneau, le premier sinon. Le message dit quand le second est retenu.\n\n"
      + "« Une piste par créneau » donne à chaque passe une piste à elle, nommée d'après son rang, et un canal à elle quand ses notes tiennent sur un seul : deux créneaux qui se recouvrent gardent ainsi chacun leur instrument. La batterie reste au canal 10, et quinze canaux sont disponibles ; au-delà, ils resservent. À « Non », les créneaux partagent leurs pistes et leurs canaux.\n\n"
      + "Le fichier a un seul tempo, celui de la première passe qui joue, et chaque note garde sa seconde. Les instruments, les volumes, le pitch bend et les autres contrôleurs réglés par une passe reviennent à leur valeur de départ avant la suivante, et une pédale tenue à la fin d'une passe y est relâchée. Deux créneaux qui se recouvrent sur un même canal partagent ces réglages, et le message le dit, hors du canal 10.\n\n"
      + "Une passe qui ne rend aucune note, ou qui échoue, laisse son créneau vide ; les autres sont réunies, et le message la nomme.\n\n"
      + "Les passes intermédiaires rendent ce qu'elles ont reçu, non la réunion : tant que la boucle tourne, la réunion n'existe pas encore. Sans début de boucle par créneau, le composant laisse passer ce qu'il reçoit.\n\n"
      + "La sortie « MIDI » porte la réunion. Le message donne le rang de la passe, et à la dernière le nombre de créneaux remplis, de notes et la durée.",
    noticeEn: "Closes a slot loop and returns a MIDI file in which what each pass produced occupies its slot. The start is « Slot Loop Start », which gives the chain the instant and the length of each slot.\n\n"
      + "« Fold » stretches or compresses what the pass returns so that it occupies exactly the length of its slot. All the instants of the file are multiplied by one same factor, silences and controllers included: the ratios of the rhythm are kept, and it is the pulse that changes. At « No », each pass keeps its own length; two passes may then overlap.\n\n"
      + "« Content counted from » says what time zero means in what the passes return:\n"
      + "• « The start of the slot »: the chain starts at zero, and the pass is laid at the start of its slot.\n"
      + "• « The start of the piece »: the chain already plays at the instant of the slot, like one that turns into MIDI the note the start returns; the pass is left in its place.\n"
      + "• « Automatic »: the second, when every pass is silent until the start of its slot, the first otherwise. The message says when the second is taken.\n\n"
      + "« One track per slot » gives each pass a track of its own, named after its rank, and a channel of its own when its notes fit on a single one: two overlapping slots thus each keep their instrument. Drums stay on channel 10, and fifteen channels are available; beyond that, they are used again. At « No », the slots share their tracks and their channels.\n\n"
      + "The file has a single tempo, that of the first pass that plays, and every note keeps its second. The instruments, volumes, pitch bend and other controllers set by a pass return to their starting value before the next one, and a pedal held at the end of a pass is released there. Two slots overlapping on the same channel share these settings, and the message says so, outside channel 10.\n\n"
      + "A pass that returns no note, or that fails, leaves its slot empty; the others are reunited, and the message names it.\n\n"
      + "The intermediate passes return what they received, not the reunion: as long as the loop runs, the reunion does not yet exist. With no slot loop start, the node passes through what it receives.\n\n"
      + "The « MIDI » output carries the reunion. The message gives the rank of the pass, and at the last one the number of slots filled, of notes and the length.",
    entrees: [PORT_MIDI], sorties: [PORT_MIDI],
    // Une passe en échec en amont arrive ici, et les autres se réunissent sans elle : voir `fin-de-passes.ts`.
    recoitLesEchecs: true,
    parametres: [
      { nom: "Plier", nomEn: "Fold", type: "choix", ...choixOuiNon(), defaut: "Oui", defautEn: "Yes",
        doc: "Étire ou resserre ce que la passe rend pour qu'il occupe exactement la durée de son créneau.",
        docEn: "Stretches or compresses what the pass returns so that it occupies exactly the length of its slot." },
      COMPTE_DEPUIS,
      { nom: "Une piste par créneau", nomEn: "One track per slot", type: "choix", ...choixOuiNon("non"), defaut: "Non", defautEn: "No",
        doc: "Donne à chaque passe sa piste, et son canal quand ses notes tiennent sur un seul. La batterie reste au canal 10.",
        docEn: "Gives each pass its own track, and its own channel when its notes fit on a single one. Drums stay on channel 10." },
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const plier = ctx.paramTexte("Plier", "oui") !== "non";
      const depart = lireDepart(ctx.paramTexte("Contenu compté depuis", "automatique"));
      const unePiste = ctx.paramTexte("Une piste par créneau", "non") === "oui";
      return finirLaPasse<Sequence, File>({
        noeudId: ctx.noeud.id, en: en(), rendu: entree instanceof File ? entree : null, ...CRENEAUX(),
        async reunir(passes) {
          const lues = await Promise.all(passes.map(async (p) => ({ ...placeDe(p.morceau), octets: new Uint8Array(await p.rendu.arrayBuffer()) })));
          const nomDePiste = unePiste ? (i: number) => `${en() ? "Slot" : "Créneau"} ${passes[i].rang + 1}` : null;
          const r = reunirCreneauxMidi(lues, { plier, depart, nomDePiste });
          return r && {
            valeur: new File([r.octets as BlobPart], "creneaux.mid", { type: "audio/midi" }),
            detail: `${r.notes} ${r.notes > 1 ? "notes" : "note"} · ${r.duree.toFixed(2)} s${direLaPose(r)}`
              + (r.partages ? (en() ? " · overlapping slots share a channel" : " · des créneaux qui se recouvrent partagent un canal") : ""),
            reunies: passes.length - r.vides.length, vides: r.vides,
          };
        },
      });
    },
  }),
  fiche({
    id: FICHE_CRENEAU_FIN_AUDIO, nom: "Fin de boucle par créneau audio", nomEn: "Audio Slot Loop End",
    univers: "Traitement", famille: "Montage", boucleParPasses: true,
    resume: "Referme une boucle par créneau dont la chaîne rend un son : chaque passe est posée à son créneau, et toutes sont additionnées.",
    resumeEn: "Closes a slot loop whose chain returns a sound: each pass is laid in its slot, and all are added up.",
    notice: "Referme une boucle par créneau et rend un son où ce que chaque passe a produit est posé à son créneau. Le début est « Début de boucle par créneau », qui donne à la chaîne l'instant et la durée de chaque créneau.\n\n"
      + "Les passes s'additionnent là où elles se recouvrent : la résonance d'un créneau passe sous le suivant. La somme n'est pas normalisée ; le message donne la crête, et au-delà de 1 le son sature à la lecture.\n\n"
      + "« Plier » étire ou resserre ce que la passe rend pour qu'il occupe exactement la durée de son créneau, sans changer sa hauteur. La durée du son reçu compte en entier, silence et résonance de fin compris. Plus l'étirement est grand, plus les attaques s'adoucissent. À « Non », chaque passe garde sa durée propre et n'est pas modifiée.\n\n"
      + "« Contenu compté depuis » dit ce que vaut l'instant zéro de ce que les passes rendent :\n"
      + "• « Le début du créneau » : la chaîne commence à zéro, et la passe est posée au début de son créneau.\n"
      + "• « Le début de la pièce » : la chaîne joue déjà à l'instant du créneau, comme un synthé qui joue la note que le début rend ; la passe est laissée à sa place.\n"
      + "• « Automatique » : le second, quand toutes les passes se taisent jusqu'au début de leur créneau, le premier sinon. Le message dit quand le second est retenu.\n\n"
      + "Le nombre de canaux est celui de la passe qui en a le plus. Une passe silencieuse de bout en bout, ou qui échoue, laisse son créneau vide ; les autres sont réunies, et le message la nomme.\n\n"
      + "Les passes intermédiaires rendent ce qu'elles ont reçu, non la réunion : tant que la boucle tourne, la réunion n'existe pas encore. Sans début de boucle par créneau, le composant laisse passer ce qu'il reçoit.\n\n"
      + "La sortie « Audio » porte la réunion. Le message donne le rang de la passe, et à la dernière le nombre de créneaux remplis, la durée et la crête.",
    noticeEn: "Closes a slot loop and returns a sound in which what each pass produced is laid in its slot. The start is « Slot Loop Start », which gives the chain the instant and the length of each slot.\n\n"
      + "The passes add up where they overlap: the resonance of a slot goes under the next one. The sum is not normalized; the message gives the peak, and beyond 1 the sound clips on playback.\n\n"
      + "« Fold » stretches or compresses what the pass returns so that it occupies exactly the length of its slot, without changing its pitch. The whole length of the received sound counts, closing silence and resonance included. The greater the stretch, the softer the attacks. At « No », each pass keeps its own length and is not modified.\n\n"
      + "« Content counted from » says what time zero means in what the passes return:\n"
      + "• « The start of the slot »: the chain starts at zero, and the pass is laid at the start of its slot.\n"
      + "• « The start of the piece »: the chain already plays at the instant of the slot, like a synth playing the note the start returns; the pass is left in its place.\n"
      + "• « Automatic »: the second, when every pass is silent until the start of its slot, the first otherwise. The message says when the second is taken.\n\n"
      + "The number of channels is that of the pass that has the most. A pass silent from end to end, or that fails, leaves its slot empty; the others are reunited, and the message names it.\n\n"
      + "The intermediate passes return what they received, not the reunion: as long as the loop runs, the reunion does not yet exist. With no slot loop start, the node passes through what it receives.\n\n"
      + "The « Audio » output carries the reunion. The message gives the rank of the pass, and at the last one the number of slots filled, the length and the peak.",
    entrees: [PORT_AUDIO], sorties: [PORT_AUDIO],
    recoitLesEchecs: true,
    parametres: [
      { nom: "Plier", nomEn: "Fold", type: "choix", ...choixOuiNon("non"), defaut: "Non", defautEn: "No",
        doc: "Étire ou resserre ce que la passe rend pour qu'il occupe exactement la durée de son créneau, à la même hauteur. À « Non », le son n'est pas modifié.",
        docEn: "Stretches or compresses what the pass returns so that it occupies exactly the length of its slot, at the same pitch. At « No », the sound is not modified." },
      COMPTE_DEPUIS,
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const plier = ctx.paramTexte("Plier", "non") === "oui";
      const depart = lireDepart(ctx.paramTexte("Contenu compté depuis", "automatique"));
      return finirLaPasse<Sequence, AudioBuffer>({
        noeudId: ctx.noeud.id, en: en(), rendu: entree instanceof AudioBuffer ? entree : null, ...CRENEAUX(),
        async reunir(passes) {
          const r = await reunirCreneauxAudio(passes.map((p) => ({ ...placeDe(p.morceau), son: p.rendu })), { plier, depart, etirer });
          return r && {
            valeur: r.son,
            detail: `${r.son.duration.toFixed(2)} s · ${en() ? "peak" : "crête"} ${r.crete.toFixed(2)}${direLaPose(r)}`,
            reunies: passes.length - r.vides.length, vides: r.vides,
          };
        },
      });
    },
  }),
];

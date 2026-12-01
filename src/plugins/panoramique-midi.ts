// plugins/panoramique-midi.ts — Nœud « Panoramique MIDI ».
//
// Une voix placée dans l'espace stéréo, sans la rendre : le fichier sort avec son contrôleur 10 écrit
// sur chacun de ses canaux, et c'est le rendu qui l'applique. Le calcul est dans
// `audio/panoramique-midi.ts`, qui dit où la position s'écrit et ce qui est retiré.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { placerMidi } from "../audio/panoramique-midi";

const en = () => langueCourante() === "en";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "panoramique-midi", nom: "Panoramique MIDI", nomEn: "MIDI Pan",
    univers: "Traitement", famille: "Montage",
    resume: "Place un fichier MIDI dans l'espace stéréo, de la gauche à la droite.",
    resumeEn: "Places a MIDI file in the stereo field, from left to right.",
    notice: "Place un fichier MIDI dans l'espace stéréo, en écrivant une même position sur chaque canal qui porte une note.\n\n"
      + "Le réglage « Position » va de −100, tout à gauche, à 100, tout à droite, et 0 est le centre. La position s'écrit en contrôleur 10, le panoramique du General MIDI, au début de chaque canal : −100 écrit 0, 0 écrit 64 et 100 écrit 127. Les panoramiques que le fichier contenait déjà sont remplacés ; les notes, les programmes, les autres contrôleurs et le tempo restent tels quels.\n\n"
      + "La sortie « MIDI » rend le fichier placé. Un fichier sans note passe tel quel, et le message le dit.",
    noticeEn: "Places a MIDI file in the stereo field, by writing the same position on every channel that carries a note.\n\n"
      + "The « Position » setting goes from −100, fully left, to 100, fully right, and 0 is the centre. The position is written as controller 10, the General MIDI pan, at the start of each channel: −100 writes 0, 0 writes 64 and 100 writes 127. The pans the file already held are replaced; the notes, the programs, the other controllers and the tempo stay as they are.\n\n"
      + "The « MIDI » output returns the placed file. A file with no note passes unchanged, and the message says so.",
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Position", nomEn: "Position", type: "curseur", plage: [-100, 100], pas: 1, defaut: 0,
        doc: "La place dans l'espace stéréo, de −100, tout à gauche, à 100, tout à droite. À 0, le centre, la place d'un canal qui n'a reçu aucun panoramique.",
        docEn: "The place in the stereo field, from −100, fully left, to 100, fully right. At 0, the centre, the place of a channel that has received no pan." },
    ],
    async executer(ctx) {
      const recu = ctx.entree(0);
      if (!(recu instanceof File)) {
        return { valeurs: [null], message: en() ? "Connect a MIDI file." : "Branchez un fichier MIDI." };
      }
      const position = Math.round(ctx.paramNombre("Position", 0));
      let place;
      try {
        place = placerMidi(new Uint8Array(await recu.arrayBuffer()), position);
      } catch {
        return { valeurs: [null], erreur: true, message: en() ? "The MIDI file cannot be read." : "Le fichier MIDI ne se lit pas." };
      }
      // UN FICHIER SANS NOTE PASSE TEL QUEL (2026-12-01). Il tombait en erreur : une voix que la matrice
      // d'activité tait jusqu'au bout arrive sans note, et le graphe du compositeur s'arrêtait sur sa place.
      if (place.canaux.length === 0) {
        return { valeurs: [recu], message: en() ? "No note: the file passes unchanged." : "Aucune note : le fichier passe tel quel." };
      }
      const nom = recu.name.replace(/\.mid(i)?$/i, "");
      const fichier = new File([place.octets as BlobPart], `${nom}_pan${position}.mid`, { type: "audio/midi" });
      const canaux = `c${place.canaux.map((c) => c + 1).join("+")}`;
      const remplaces = place.retires === 0 ? ""
        : en() ? ` · ${place.retires} ${place.retires > 1 ? "pans" : "pan"} replaced`
          : ` · ${place.retires} ${place.retires > 1 ? "panoramiques remplacés" : "panoramique remplacé"}`;
      return {
        valeurs: [fichier],
        message: `${canaux} · position ${position} · ${en() ? "controller" : "contrôleur"} 10 = ${place.valeur}${remplaces}`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

// plugins/fusion-soundfont.ts — Deux câbles « SoundFont » en un seul.
//
// LA DEMANDE DE FABIEN, 2026-12-04 : « 2 soundfont en entrée, une seule en sortie combinant les
// deux ». Ses trois décisions du même jour : les fichiers `.sf2` entrent aussi (lot 2) ; un réglage
// tranche un doublon de banque et de programme ; le SoundFont chargé reste hors du résultat, le point
// d'écoute MIDI l'ajoutant au rendu comme avant. La règle est dans `audio/sf2-fusion-valeurs.ts` :
// deux listes de presets se réunissent sans rien écrire, et dès qu'un fichier entre, la fusion se fait
// sur les octets.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { estSoundFontAttic, nomDeRang, rangsDe } from "../audio/soundfont-attic";
import type { RegleDoublon } from "../audio/sf2-fusion-presets";
import { fusionnerValeurs } from "../audio/sf2-fusion-valeurs";
import { NOTICE_FUSION_SF2, NOTICE_FUSION_SF2_EN } from "./fusion-soundfont-notice";

const en = () => langueCourante() === "en";
const entree = (k: 1 | 2) => `« SoundFont ${k} »`;

export const fiches: FicheAudio[] = ([
  fiche({
    id: "fusion-soundfont", nomDicte: "fusion de fontes sonores", nomDicteEn: "sound font merge", nom: "Fusion de SoundFont", nomEn: "SoundFont Merge",
    univers: "Traitement", famille: "Effets",
    resume: "Réunit deux SoundFont en un seul ; un réglage tranche entre deux presets de même banque et de même programme.",
    resumeEn: "Joins two SoundFonts into one; a setting decides between two presets with the same bank and program.",
    notice: NOTICE_FUSION_SF2,
    noticeEn: NOTICE_FUSION_SF2_EN,
    etiquettes: ["sf2", "soundfont", "fusionner", "réunir", "combiner"],
    entrees: [
      { nom: "SoundFont 1", nomEn: "SoundFont 1", type: "soundfont" },
      { nom: "SoundFont 2", nomEn: "SoundFont 2", type: "soundfont" },
    ],
    sorties: [{ nom: "SoundFont", nomEn: "SoundFont", type: "soundfont" }],
    parametres: [
      { nom: "En cas de doublon", nomEn: "On duplicate", type: "choix",
        options: ["SoundFont 1 l'emporte", "SoundFont 2 l'emporte", "Refuser"], optionsEn: ["SoundFont 1 wins", "SoundFont 2 wins", "Refuse"],
        optionIds: ["un", "deux", "refuser"], defaut: "SoundFont 1 l'emporte", defautEn: "SoundFont 1 wins",
        doc: "Ce que devient un preset que les deux entrées portent à la même banque et au même programme. « SoundFont 1 l'emporte » garde celui de « SoundFont 1 », « SoundFont 2 l'emporte » celui de « SoundFont 2 » ; le message nomme le preset écarté. « Refuser » ne rend rien, et le message nomme la banque et le programme en double.",
        docEn: "What becomes of a preset both inputs carry at the same bank and program. « SoundFont 1 wins » keeps the one from « SoundFont 1 », « SoundFont 2 wins » the one from « SoundFont 2 »; the message names the discarded preset. « Refuse » returns nothing, and the message names the duplicated bank and program." },
    ],
    async executer(ctx) {
      const a = ctx.entree(0), b = ctx.entree(1);
      if (!estSoundFontAttic(a) || !estSoundFontAttic(b)) {
        return { valeurs: [null], erreur: true, message: en() ? "Two SoundFonts are needed, one on each input." : "Il faut deux SoundFont, un sur chaque entrée." };
      }
      const regle = ctx.paramTexte("En cas de doublon", "un") as RegleDoublon;
      let fusion;
      try {
        fusion = fusionnerValeurs(a, b, regle);
      } catch (e) {
        const raison = (e as Error).message;
        return { valeurs: [null], erreur: true, message: en() ? `Merge impossible: ${raison}.` : `Fusion impossible : ${raison}.` };
      }
      const { valeur, ecartes, doublons, sm24Laisse } = fusion;
      if (!valeur) {
        const liste = doublons.join(", ");
        return { valeurs: [null], erreur: true, message: en() ? `Refused: both inputs carry ${liste}.` : `Refusé : les deux entrées portent ${liste}.` };
      }
      const n = rangsDe(valeur).length, s = n > 1 ? "s" : "";
      const de2 = rangsDe(b).length - ecartes.filter((e) => e.de === 2).length;
      const morceaux = [en()
        ? `${n} preset${s}: ${n - de2} from ${entree(1)}, ${de2} from ${entree(2)}`
        : `${n} preset${s} : ${n - de2} de ${entree(1)}, ${de2} de ${entree(2)}`];
      for (const e of ecartes) {
        morceaux.push(en()
          ? `${nomDeRang(e)} « ${e.nom} » from ${entree(e.de)} discarded`
          : `${nomDeRang(e)} « ${e.nom} » de ${entree(e.de)} écarté`);
      }
      if (valeur.fichier) morceaux.push(en() ? "one .sf2 file" : "un fichier .sf2");
      if (sm24Laisse) morceaux.push(en() ? "24-bit samples brought to 16 bits" : "échantillons de 24 bits ramenés à 16");
      return { valeurs: [valeur], message: morceaux.join(" · ") };
    },
  }),
] as FicheAudio[]).map(avecDoc);

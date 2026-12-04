// plugins/fusion-soundfont.ts — Deux câbles « SoundFont » en un seul.
//
// LA DEMANDE DE FABIEN, 2026-12-04 : « 2 soundfont en entrée, une seule en sortie combinant les
// deux ». Ses trois décisions du même jour : les fichiers `.sf2` entrent aussi (lot 2) ; un réglage
// tranche un doublon de banque et de programme ; le SoundFont chargé reste hors du résultat, le point
// d'écoute MIDI l'ajoutant au rendu comme avant. La règle est dans `audio/sf2-fusion-presets.ts`.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { estSoundFontAttic, nomDeRang } from "../audio/soundfont-attic";
import { fusionnerPresetsAttic, type RegleDoublon } from "../audio/sf2-fusion-presets";
import { NOTICE_FUSION_SF2, NOTICE_FUSION_SF2_EN } from "./fusion-soundfont-notice";

const en = () => langueCourante() === "en";
const entree = (k: 1 | 2) => `« SoundFont ${k} »`;

export const fiches: FicheAudio[] = ([
  fiche({
    id: "fusion-soundfont", nom: "Fusion de SoundFont", nomEn: "SoundFont Merge",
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
      const { valeur, ecartes, doublons } = fusionnerPresetsAttic(a, b, regle);
      if (!valeur) {
        const liste = doublons.join(", ");
        return { valeurs: [null], erreur: true, message: en() ? `Refused: both inputs carry ${liste}.` : `Refusé : les deux entrées portent ${liste}.` };
      }
      const n = valeur.presets.length, s = n > 1 ? "s" : "";
      const de1 = valeur.presets.filter((p) => a.presets.includes(p)).length;
      const morceaux = [en()
        ? `${n} preset${s}: ${de1} from ${entree(1)}, ${n - de1} from ${entree(2)}`
        : `${n} preset${s} : ${de1} de ${entree(1)}, ${n - de1} de ${entree(2)}`];
      for (const e of ecartes) {
        morceaux.push(en()
          ? `${nomDeRang(e.preset)} « ${e.preset.nom} » from ${entree(e.de)} discarded`
          : `${nomDeRang(e.preset)} « ${e.preset.nom} » de ${entree(e.de)} écarté`);
      }
      return { valeurs: [valeur], message: morceaux.join(" · ") };
    },
  }),
] as FicheAudio[]).map(avecDoc);

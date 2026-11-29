// plugins/categories/generateurs.ts — Les générateurs.
//
// Mélodies, accords, glissandos, pulsations, fractales, rythmes, sources et réservoirs.
//
// UNE TRANCHE DE L'ORDRE DU CATALOGUE, ET NON UN THÈME PUR : voir `plugins/index.ts`.
import type { FicheAudio } from "../../audio/types-domaine";

import { fiches as f_generateurs } from "../generateurs";
import { fiches as f_gamme_jouee } from "../gamme-jouee";
import { fiches as f_accords_joues } from "../accords-joues";
import { fiches as f_harmonie_motifs } from "../harmonie-motifs";
import { fiches as f_voix_sur_accord } from "../voix-sur-accord";
import { fiches as f_masque_activite } from "../masque-activite";
import { fiches as f_arpege_nappe } from "../arpege-nappe";
import { fiches as f_matrice_activite } from "../matrice-activite";
import { fiches as f_motifs_generes } from "../motifs-generes";
import { fiches as f_melodie_harmonie } from "../melodie-harmonie";
import { fiches as f_batterie_soundhelix } from "../batterie-soundhelix";
import { fiches as f_compositeur_soundhelix } from "../compositeur-soundhelix";
import { fiches as f_glissando_harmonique } from "../glissando-harmonique";
import { fiches as f_glissando_de_gamme } from "../glissando-de-gamme";
import { fiches as f_pulsation } from "../pulsation";
import { fiches as f_cercle_gamme } from "../cercle-gamme";
import { fiches as f_cercle_retouche } from "../cercle-retouche";
import { fiches as f_cantor_deplacement } from "../cantor-deplacement";
import { fiches as f_melodie_sur_accords } from "../melodie-sur-accords";
import { fiches as f_generateurs_fractals } from "../generateurs-fractals";
import { fiches as f_generateurs_rythme } from "../generateurs-rythme";
import { fiches as f_generateurs_sources } from "../generateurs-sources";
import { fiches as f_generateurs_reservoirs } from "../generateurs-reservoirs";
import { fiches as f_generateurs_echantillons } from "../generateurs-echantillons";

export const fiches = [
  // Les six fichiers de générateurs se suivent dans l'ordre où leurs fiches se suivaient quand ils
  // n'en faisaient qu'un : c'est cet ordre que le catalogue engendré reflète.
  ...f_generateurs,
  ...f_gamme_jouee,
  ...f_accords_joues,
  ...f_harmonie_motifs,
  ...f_voix_sur_accord,
  ...f_masque_activite,
  ...f_arpege_nappe,
  ...f_matrice_activite,
  ...f_motifs_generes,
  ...f_melodie_harmonie,
  ...f_batterie_soundhelix,
  ...f_compositeur_soundhelix,
  ...f_glissando_harmonique,
  ...f_glissando_de_gamme,
  ...f_pulsation,
  ...f_cercle_gamme,
  ...f_cercle_retouche,
  ...f_cantor_deplacement,
  ...f_melodie_sur_accords,
  ...f_generateurs_fractals,
  ...f_generateurs_rythme,
  ...f_generateurs_sources,
  ...f_generateurs_reservoirs,
  ...f_generateurs_echantillons,
] as FicheAudio[];

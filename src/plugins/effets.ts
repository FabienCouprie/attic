// plugins/effets.ts — Effets de dynamique, de distorsion et de reverberation.
//
// Les fiches sont rangees par nature du traitement, et non par famille : les quarante-trois
// effets declarent la meme, « Effets », ce qui ne decoupe rien. Les fabriques partagees vivent
// dans `effets-aides.ts`.


import { fiche } from "./fiche";
import { normaliserSonie } from "../audio/normalisation-sonie";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc, avecNomDicte } from "./notices";
import { creerAleatoire } from "../core";
import { appliquerDelay, appliquerReverberation, appliquerDistorsion, appliquerFlanger, appliquerChorus, compresser, normaliser, supprimerClics, supprimerClicsVoie, dererverberer, changerTempo, changerTonalite, changerTonaliteVoie, glissandoTonalite, glissandoTonaliteVoie, bitcrusher, gateExpandeur, deEsser, ringModulator, reverberationFractale, limiter, transientShaper, compresserMultiBande, exciter, harmoniser, harmoniserVoie, type OptionsHarmoniser, type OptionsGlissando, vocoder } from "../audio";
import { quadrafuzz } from "../audio/quadrafuzz";
import { TEMPS_REVERB_MAX } from "../audio/effets-reverbe";
import { fiches as limiteurCreteVraie } from "./limiteur-crete-vraie";

import { valeurA } from "../audio/courbe";
import { MODULATION_MIX, bornesModulation, effet, modulationNommee, reglageModule, param, portModulation } from "./effets-aides";
import { entreeAudio, sansEntree } from "./lire-entree";

/**
 * Les noms sous lesquels ces effets se DISENT, pour ceux dont le nom ne se prononce pas.
 *
 * Douze d'entre eux portent un mot que le lexique du moteur vocal n'a pas — « flanger »,
 * « vocoder », « expandeur », « multibande » — et étaient donc hors de portée de la dictée. Ils
 * sont rassemblés ici plutôt que dispersés dans les appels, dont la signature est positionnelle.
 * Voir `core/types.ts`, qui porte la règle, et `plugins/lexique-vosk.ts`, la liste des manquants.
 */
const NOMS_PARLES: Readonly<Record<string, string>> = {
  "bitcrusher": "réducteur de bits",
  "quadrafuzz": "saturation par bandes",
  "exciter": "brillance",
  "flanger": "effet de balayage",
  "compresseur-multibande": "compresseur par bandes",
  "gate-expandeur": "porte de bruit",
  "transient-shaper": "forme de l'attaque",
  "de-esser": "réducteur de sifflement",
  "ring-modulator": "modulation en anneau",
  "vocoder": "voix synthétique",
  "dereverberation": "retirer la réverbération",
  "glissando-tonalite": "glissement de tonalité",
  "harmonizer": "doubleur d'octave",
};

/**
 * Et leurs noms parlés ANGLAIS, pour ceux dont le nom anglais ne se prononce pas.
 *
 * Le modèle anglais n'a pas les mêmes manques que le français : il jette « bitcrusher »,
 * « flanger », « multiband » et « glissando », mais il a « de-esser » et « ring modulator ». Relevé
 * le 2026-11-28 par `tests-e2e/lexique-dictee.spec.ts`, noms choisis par Fabien.
 */
const NOMS_PARLES_EN: Readonly<Record<string, string>> = {
  "bitcrusher": "bit reducer",
  "quadrafuzz": "four band fuzz",
  "exciter": "aural enhancer",
  "flanger": "flange effect",
  "compresseur-multibande": "multi band compressor",
  "dereverberation": "remove reverb",
  "glissando-tonalite": "pitch glide",
  "harmonizer": "octave doubling",
};

export const fiches: FicheAudio[] = ([
  effet("delay-stereo", "Delay stéréo", "Stereo Delay", "Delay indépendant gauche/droite.", "Independent left/right delay.",
    // LES TROIS COURSES SONT DÉCLARÉES, et elles ne l'étaient pas. Un réglage sans `plage` est
    // montré de zéro à cent par l'inspecteur : les deux temps s'affichaient donc sur une course de
    // cent millisecondes alors qu'ils valent deux cent cinquante et trois cent soixante-quinze par
    // défaut. Les nommer était de toute façon nécessaire ici, puisqu'une borne de modulation doit
    // dire ce que vaut le zéro de la courbe DANS la course du réglage.
    [param("Temps G", 250, "Time L", "ms", "Délai canal gauche.", "Left channel delay.", [10, 2000]),
     param("Temps D", 375, "Time R", "ms", "Délai canal droit.", "Right channel delay.", [10, 2000]),
     param("Feedback", 40, "Feedback", "%", "Quantité de signal réinjecté.", "Amount of signal fed back.", [0, 95]),
     param("Mix", 35, "Mix", "%", "Équilibre signal original / delay.", "Dry/wet balance.")],
    (a,tg,td,fb,mix) => appliquerDelay(a, tg, td, fb, mix),
    undefined,
    // LE MÉLANGE RESTE EN PREMIER, et garde donc son port et ses bornes courts : il est en
    // production, et un graphe enregistré désigne un réglage par son nom.
    [{ parametre: "Mix", bornes: [0, 100], unite: "%" },
     { ...modulationNommee("Temps G", "Time L", [10, 2000], "ms"), defauts: [100, 800] },
     { ...modulationNommee("Temps D", "Time R", [10, 2000], "ms"), defauts: [100, 800] },
     { ...modulationNommee("Feedback", "Feedback", [0, 95], "%"), defauts: [0, 80] }]),
  effet("reverberation", "Réverbération", "Reverb", "Réverbération à convolution.", "Convolution reverb.",
    // « DECAY » EST UN EXPOSANT, ET NON UN TEMPS : sa documentation disait « Temps de déclin », en
    // secondes, jusqu'au 2026-11-30. Son nom est gardé, un graphe enregistré désignant un réglage
    // par son nom, et son calcul aussi, au bit près. Le vrai temps est le réglage ajouté à côté,
    // dont le zéro rend l'ancien son ; au-dessus de zéro, « Taille » et « Decay » sont inertes, et
    // leur documentation le dit. Voir `audio/effets-reverbe.ts`.
    [param("Taille", 50, "Size", "%", "Durée de la réponse impulsionnelle : 0,2 s à 0 %, 6,2 s à 100 %. La queue s'arrête à cette durée. Sans effet quand « Temps de réverbération » est au-dessus de zéro.", "Length of the impulse response: 0.2 s at 0 %, 6.2 s at 100 %. The tail stops at that length. No effect when « Reverb time » is above zero."), param("Decay", 2, "Decay", undefined, "Courbure de la chute, sans unité : exposant de l'enveloppe de la réponse, de 0,5 à 8. Plus il est grand, plus la queue tombe tôt et paraît brève. Sans effet quand « Temps de réverbération » est au-dessus de zéro.", "Curvature of the decay, without unit: exponent of the response envelope, from 0.5 to 8. The larger it is, the earlier the tail falls and the shorter it sounds. No effect when « Reverb time » is above zero.", [0.5, 8], 0.1), param("Temps de réverbération", 0, "Reverb time", "s", "Temps en lequel la queue perd 60 dB, sur une chute exponentielle : le RT60 de la norme ISO 3382-1. À zéro, la queue suit « Taille » et « Decay ».", "Time in which the tail loses 60 dB, on an exponential decay: the RT60 of the ISO 3382-1 standard. At zero, the tail follows « Size » and « Decay ».", [0, TEMPS_REVERB_MAX], 0.1), param("Mix", 50, "Mix", "%", "Équilibre son direct / réverbération.", "Dry/wet balance."), { ...param("Graine", 42, "Seed", "", "Graine du bruit de la réponse impulsionnelle. Valeur par défaut fixe : une réverbération qui change de pièce à chaque exécution serait un défaut. La changer donne une autre pièce, de mêmes dimensions.", "Seed for the impulse-response noise. The default is fixed: a reverb that moves to a different room on every run would be a defect. Changing it gives another room of the same dimensions.", [0, 999999], 1), graine: true }],
    (a, taille, decay, temps, mix, graine) => appliquerReverberation(a, taille, decay, mix, creerAleatoire(graine), temps),
    undefined,
    { parametre: "Mix", bornes: [0, 100], unite: "%" }),
  effet("reverb-fractale", "Réverbération fractale", "Fractal Reverb", "Réverbération à convolution dont la réponse impulsionnelle est générée par un motif fractal.", "Convolution reverb whose impulse response is generated by a fractal pattern.",
    [param("Decay", 3, "Decay", "s", "Durée totale de la réponse impulsionnelle.", "Total duration of the impulse response."), param("Pré-delay", 20, "Pre-delay", "ms", "Délai avant l'arrivée des premières réflexions.", "Delay before the first reflections arrive."), param("Densité", 5, "Density", "", "Profondeur de récursion fractale (1-8). Plus élevé = plus de réflexions.", "Fractal recursion depth (1-8). Higher = more reflections.", [1, 8], 1), param("Atténuation", 70, "Decay gain", "%", "Atténuation de l'amplitude à chaque niveau de récursion.", "Amplitude attenuation at each recursion level.", [10, 95], 5), param("Diffusion", 60, "Diffusion", "%", "Étalement stéréo des réflexions.", "Stereo spread of reflections."), param("Damping", 30, "Damping", "%", "Absorption des hautes fréquences.", "High-frequency absorption."), param("Mix", 40, "Mix", "%", "Équilibre son direct / réverbération.", "Dry/wet balance.")],
    (a, decay, preDelay, densite, attenuation, diffusion, damping, mix) => reverberationFractale(a, { decay, preDelay, densite, gainDecay: attenuation / 100, diffusion, damping, graine: 42 }, mix)),
  effet("distorsion", "Distorsion", "Distortion", "Saturation / overdrive.", "Saturation / overdrive.",
    [param("Gain", 50, "Gain", "%", "Quantité de saturation.", "Amount of saturation drive.")],
    (a,gain) => appliquerDistorsion(a, gain)),
  effet("bitcrusher", "Bitcrusher", "Bitcrusher", "Quantification + sous-échantillonnage (lo-fi).", "Bit quantization + downsampling (lo-fi).",
    [param("Bits", 8, "Bits", "", "Résolution en bits (1-16). 8 = son 8-bit rétro ; 4 = très crunch.", "Bit resolution (1-16). 8 = retro 8-bit sound; 4 = very crunchy.", [1, 16], 1),
     param("Fréquence", 22050, "Rate", "Hz", "Fréquence d'échantillonnage simulée. Plus basse = son plus cassé/aliased.", "Simulated sample rate. Lower = more broken/aliased sound.", [1000, 44100], 100),
     param("Mix", 100, "Mix", "%", "Équilibre signal original / effet. 100% = effet seul.", "Dry/wet balance. 100% = effect only.")],
    (a, bits, freq, mix) => bitcrusher(a, bits, freq, mix),
    undefined,
    [{ parametre: "Mix", bornes: [0, 100], unite: "%" },
     { ...modulationNommee("Fréquence", "Rate", [1000, 44100], "Hz"), defauts: [2000, 22050],
       pas: 100, echelle: "logarithmique" }]),
  effet("quadrafuzz", "Quadrafuzz", "Quadrafuzz",
    "Distorsion à quatre bandes : chaque registre sature séparément.",
    "Four-band distortion: each register saturates independently.",
    [param("Graves", 60, "Low", "%", "Saturation de la bande grave, sous la première coupure.", "Saturation of the low band, below the first crossover.", [0, 100], 1),
     param("Bas médiums", 40, "Low mids", "%", "Saturation entre la première et la deuxième coupure.", "Saturation between the first and second crossovers.", [0, 100], 1),
     param("Hauts médiums", 40, "High mids", "%", "Saturation entre la deuxième et la troisième coupure.", "Saturation between the second and third crossovers.", [0, 100], 1),
     param("Aigus", 20, "High", "%", "Saturation de la bande aiguë, au-dessus de la troisième coupure. À garder basse : c'est elle qui rend un fuzz strident.", "Saturation of the high band, above the third crossover. Keep it low: this is what makes a fuzz shrill.", [0, 100], 1),
     param("Coupure 1", 160, "Crossover 1", "Hz", "Limite entre graves et bas médiums.", "Boundary between low and low mids.", [40, 800], 10),
     param("Coupure 2", 1000, "Crossover 2", "Hz", "Limite entre bas et hauts médiums.", "Boundary between low mids and high mids.", [200, 4000], 50),
     param("Coupure 3", 4000, "Crossover 3", "Hz", "Limite entre hauts médiums et aigus.", "Boundary between high mids and high.", [1000, 12000], 100),
     param("Mix", 100, "Mix", "%", "Équilibre signal original / effet. 0 % rend le signal d'origine tel quel.", "Dry/wet balance. 0% returns the original signal untouched.", [0, 100], 1),
     param("Sortie", -6, "Output", "dB", "Gain de sortie. Une saturation fait monter le niveau : ce réglage le rattrape.", "Output gain. Saturation raises the level: this brings it back.", [-24, 12], 0.5)],
    (a, graves, basMediums, hautsMediums, aigus, f1, f2, f3, mix, sortie) =>
      quadrafuzz(a, { graves, basMediums, hautsMediums, aigus, f1, f2, f3, mix, sortie }),
    undefined,
    // LES TROIS COUPURES SONT TRIÉES PUIS COMBINÉES DEUX À DEUX, et c'est ce qui les avait mises
    // de côté. La combinaison se fait sur les tableaux, point par point, avant d'être remise aux
    // paramètres audio des quatre filtres : une courbe peut donc croiser les coupures sans que
    // l'ordre des bandes s'inverse, le tri se refaisant à chaque point.
    [{ parametre: "Mix", bornes: [0, 100], unite: "%" },
     { ...modulationNommee("Coupure 1", "Crossover 1", [40, 800], "Hz"), defauts: [80, 500],
       pas: 10, echelle: "logarithmique" },
     { ...modulationNommee("Coupure 2", "Crossover 2", [200, 4000], "Hz"), defauts: [400, 2500],
       pas: 50, echelle: "logarithmique" },
     { ...modulationNommee("Coupure 3", "Crossover 3", [1000, 12000], "Hz"), defauts: [2000, 9000],
       pas: 100, echelle: "logarithmique" }]),
  effet("exciter", "Exciter / Aural enhancer", "Exciter / Aural Enhancer", "Ajoute de la présence par distorsion harmonique dans les hauts médiums.", "Adds presence via harmonic distortion in the high mids.",
    [param("Amount", 50, "Amount", "%", "Intensité de la distorsion asymétrique.", "Intensity of the asymmetrical distortion.", [0, 100], 1), param("Fréquence", 3000, "Frequency", "Hz", "Fréquence de coupure du passe-haut après distorsion.", "High-pass cutoff after distortion.", [500, 10000], 100), param("Mix", 30, "Mix", "%", "Équilibre signal original / effet.", "Dry/wet balance.", [0, 100], 1)],
    (a, amount, freq, mix) => exciter(a, amount, freq, mix),
    undefined,
    [{ parametre: "Mix", bornes: [0, 100], unite: "%" },
     // LA BORNE NE DÉPASSE PAS LA COURSE DU RÉGLAGE, qui s'arrête à dix mille hertz. Plus ÉTROITE
     // est légitime, et c'est même voulu ici au grave : une borne dit ce qu'une courbe parcourt,
     // non toute l'étendue où l'on peut poser le réglage. Plus LARGE est une contradiction, la
     // courbe demandant alors une valeur que le réglage ne peut pas prendre.
     { parametre: "Fréquence", bornes: [1000, 10000], defauts: [2000, 9000], unite: "Hz" }]),
  effet("flanger", "Flanger", "Flanger", "Modulation par délai variable.", "Variable delay modulation.",
    [param("Mix", 50, "Mix", "%", "Équilibre signal original / effet.", "Dry/wet balance."), param("Vitesse", 0.5, "Speed", "Hz", "Vitesse de modulation LFO.", "LFO modulation speed."), param("Profondeur", 3, "Depth", "ms", "Amplitude du balayage.", "Modulation depth in ms.")],
    (a,mix,v,p) => appliquerFlanger(a, v, p, mix),
    undefined,
    [{ parametre: "Mix", bornes: [0, 100], unite: "%" },
     // LA PROFONDEUR EST EN MILLISECONDES, et sa course ne va pas jusqu'au bout de la ligne à
     // retard : celle-ci tient 20 ms et le retard de base en occupe 2. Dix suffisent largement au
     // balayage caractéristique, et laissent la marge qui évite de buter en fond de ligne.
     { parametre: "Profondeur", bornes: [0, 10], unite: "ms" }]),
  effet("chorus", "Chorus", "Chorus", "Doublement stéréo modulé.", "Modulated stereo doubling.",
    [param("Mix", 40, "Mix", "%", "Équilibre signal original / effet.", "Dry/wet balance."), param("Vitesse", 0.8, "Speed", "Hz", "Vitesse de modulation LFO.", "LFO modulation speed."), param("Profondeur", 5, "Depth", "ms", "Amplitude du détimbrage.", "Detuning depth in ms.")],
    (a,mix,v,p) => appliquerChorus(a, v, p, mix),
    undefined,
    [{ parametre: "Mix", bornes: [0, 100], unite: "%" },
     // La ligne à retard tient 50 ms et le retard de base en occupe 25 : vingt restent au
     // détimbrage sans buter en fond de ligne.
     { parametre: "Profondeur", bornes: [0, 20], unite: "ms" }]),
  effet("compresseur", "Compresseur", "Compressor", "Compresseur feed-forward.", "Feed-forward compressor.",
    [param("Seuil", -20, "Threshold", "dB", "Niveau au-dessus duquel la compression s'active.", "Level above which compression engages.", [-60, 0], 1), param("Ratio", 4, "Ratio", "∶1", "Taux de compression.", "Compression ratio.", [1, 20], 0.5), param("Attaque", 5, "Attack", "ms", "Temps de réaction du compresseur.", "Compressor attack time.", [0, 200], 1), param("Relâchement", 100, "Release", "ms", "Temps de retour au gain normal.", "Compressor release time.", [5, 1000], 5), param("Gain", 0, "Gain", "dB", "Gain de sortie (make-up gain).", "Output makeup gain.", [-12, 24], 1)],
    (a,seuil,ratio,att,rel,gain) => compresser(a, seuil, ratio, att, rel, gain),
    undefined,
    // LES DEUX ARRIVENT ENSEMBLE, donc aucune ne garde « Modulation » : c'est le précédent du
    // gate, où nommer l'une et pas l'autre n'aurait rien voulu dire. Leurs `noms` donnés valent
    // décision de les nommer toutes deux, port compris.
    //
    // LA COURSE PAR DÉFAUT N'EST PAS LA PLAGE ENTIÈRE : une plage de trois décades est là pour
    // que chacun trouve son réglage, non pour qu'une courbe la parcoure d'un bout à l'autre.
    [{ parametre: "Attaque", bornes: [0.1, 50], defauts: [0.5, 20], unite: "ms",
       noms: ["Attaque min", "Attaque max"], nomsEn: ["Attack min", "Attack max"] },
     { parametre: "Relâchement", bornes: [5, 500], defauts: [20, 300], unite: "ms",
       noms: ["Relâchement min", "Relâchement max"], nomsEn: ["Release min", "Release max"] },
     // LES TROIS AUTRES VIENNENT APRÈS, donc à des rangs plus hauts : les deux premiers ports sont
     // en production depuis le lot des constantes de temps, et leurs rangs ne bougent pas.
     { parametre: "Seuil", bornes: [-60, 0], defauts: [-40, -10], unite: "dB" },
     { parametre: "Ratio", bornes: [1, 20], defauts: [1, 10], unite: "∶1" },
     { parametre: "Gain", bornes: [0, 24], defauts: [0, 12], unite: "dB" }]),
  effet("limiteur", "Limiteur", "Limiter", "Limiteur de crête pour le mastering.", "Peak limiter for mastering.",
    [param("Seuil", -3, "Threshold", "dB", "Niveau au-dessus duquel la limitation s'active.", "Level above which limiting engages.", [-40, 0], 1), param("Relâchement", 50, "Release", "ms", "Temps de retour au gain normal après un pic.", "Time to return to normal gain after a peak.", [1, 1000], 1), param("Plafond", -1, "Ceiling", "dB", "Niveau maximal de sortie.", "Maximum output level.", [-40, 0], 0.5)],
    (a, seuil, relachement, plafond) => limiter(a, seuil, relachement, plafond), undefined,
    // LA COURSE PAR DÉFAUT N'EST PAS LA PLAGE ENTIÈRE, et l'écho l'avait déjà décidé pour son
    // « Temps » : une plage de trois décades est là pour que chacun trouve son réglage, non pour
    // qu'une courbe la parcoure d'un bout à l'autre. De 10 à 200 ms, la course va du relâchement
    // qui suit la forme d'onde à celui qui tient entre deux frappes.
    //
    // ET L'ÉCHELLE RESTE LINÉAIRE. Le dépôt ne passe en logarithmique que pour un RAPPORT, un
    // facteur d'étirement ou une fréquence ; les bornes de temps de l'écho sont linéaires.
    [{ parametre: "Relâchement", parametreEn: "Release", bornes: [1, 1000], defauts: [10, 200], unite: "ms" },
     { parametre: "Seuil", bornes: [-40, 0], defauts: [-20, -1], unite: "dB" },
     { parametre: "Plafond", bornes: [-20, 0], defauts: [-6, -0.3], unite: "dB" }]),
  effet("compresseur-multibande", "Compresseur multibande", "Multiband Compressor", "Compresseur 3 bandes indépendantes (low/mid/high).", "3-band compressor with independent thresholds/ratios.",
    [
      param("Seuil Low", -20, "Low threshold", "dB", "Seuil du compresseur sur la bande grave.", "Compressor threshold for the low band.", [-60, 0], 1),
      param("Ratio Low", 4, "Low ratio", "∶1", "Ratio du compresseur sur la bande grave.", "Compressor ratio for the low band.", [1, 20], 0.5),
      param("Seuil Mid", -20, "Mid threshold", "dB", "Seuil du compresseur sur la bande médium.", "Compressor threshold for the mid band.", [-60, 0], 1),
      param("Ratio Mid", 4, "Mid ratio", "∶1", "Ratio du compresseur sur la bande médium.", "Compressor ratio for the mid band.", [1, 20], 0.5),
      param("Seuil High", -20, "High threshold", "dB", "Seuil du compresseur sur la bande aiguë.", "Compressor threshold for the high band.", [-60, 0], 1),
      param("Ratio High", 4, "High ratio", "∶1", "Ratio du compresseur sur la bande aiguë.", "Compressor ratio for the high band.", [1, 20], 0.5),
      param("Attaque", 5, "Attack", "ms", "Temps de réaction commun aux trois bandes.", "Common attack time for all bands.", [0, 200], 1),
      param("Relâchement", 100, "Release", "ms", "Temps de retour commun aux trois bandes.", "Common release time for all bands.", [5, 1000], 5),
      param("Fréq Low", 250, "Low freq", "Hz", "Fréquence de coupure entre les bandes low et mid.", "Crossover between low and mid bands.", [40, 1000], 10),
      param("Fréq High", 4000, "High freq", "Hz", "Fréquence de coupure entre les bandes mid et high.", "Crossover between mid and high bands.", [1000, 12000], 100),
    ],
    (a, seuilLow, ratioLow, seuilMid, ratioMid, seuilHigh, ratioHigh, attaque, relachement, freqLow, freqHigh) => compresserMultiBande(a, seuilLow, ratioLow, seuilMid, ratioMid, seuilHigh, ratioHigh, attaque, relachement, freqLow, freqHigh),
    undefined,
    // HUIT PORTS SUR UNE SEULE FICHE, décision de Fabien. Les trois bandes se règlent chacune, et
    // la paire attaque / relâchement leur est commune : ce sont huit gestes distincts, et les
    // rassembler sous un seul port reviendrait à choisir à la place de celui qui s'en sert.
    // LA PREMIÈRE PORTE SES NOMS COMME LES SEPT AUTRES : elles arrivent ensemble, et laisser
    // « Modulation min » à la bande grave seule n'aurait aucun sens à côté de « Ratio Low min ».
    [{ parametre: "Seuil Low", bornes: [-60, 0], defauts: [-40, -10], unite: "dB",
       noms: ["Seuil Low min", "Seuil Low max"], nomsEn: ["Low threshold min", "Low threshold max"] },
     { parametre: "Ratio Low", bornes: [1, 20], defauts: [1, 10], unite: "∶1" },
     { parametre: "Seuil Mid", bornes: [-60, 0], defauts: [-40, -10], unite: "dB" },
     { parametre: "Ratio Mid", bornes: [1, 20], defauts: [1, 10], unite: "∶1" },
     { parametre: "Seuil High", bornes: [-60, 0], defauts: [-40, -10], unite: "dB" },
     { parametre: "Ratio High", bornes: [1, 20], defauts: [1, 10], unite: "∶1" },
     { parametre: "Attaque", bornes: [0, 200], defauts: [1, 50], unite: "ms" },
     { parametre: "Relâchement", bornes: [5, 1000], defauts: [20, 400], unite: "ms" },
     { parametre: "Fréq Low", bornes: [40, 1000], defauts: [80, 600], unite: "Hz" },
     { parametre: "Fréq High", bornes: [1000, 12000], defauts: [2000, 8000], unite: "Hz" }]),
  fiche({
    id: "gate-expandeur", nomDicte: "porte de bruit", nomDicteEn: "noise gate", nom: "Gate/Expandeur", nomEn: "Gate/Expander",
    memoire: "flux", // enveloppe recursive, un seul scalaire
    univers: "Traitement", famille: "Effets",
    resume: "Gate ou expandeur dynamique (coupe ou atténue le signal sous un seuil).",
    resumeEn: "Dynamic gate or expander (cuts or attenuates signal below a threshold).",
    entrees: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      portModulation("Attaque", "Attack"),
      portModulation("Relâchement", "Release"),
      portModulation("Seuil", "Threshold"),
      portModulation("Ratio", "Ratio"),
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Mode", nomEn: "Mode", type: "choix", options: ["Gate", "Expandeur"], optionsEn: ["Gate", "Expander"], optionIds: ["gate", "expander"], defaut: "Gate",
        doc: "Gate = coupe le signal sous le seuil (atténuation fixe vers le plancher). Expandeur = atténue progressivement le signal sous le seuil selon le ratio (compresseur inversé).",
        docEn: "Gate = cuts signal below threshold (fixed attenuation to floor). Expander = gradually attenuates signal below threshold by ratio (reverse compressor).", defautEn: "Gate" },
      { nom: "Seuil", nomEn: "Threshold", plage: [-80, 0], pas: 1, defaut: -40, unite: "dB",
        doc: "Niveau en dessous duquel le gate/expandeur s'active.", docEn: "Level below which the gate/expander engages." },
      { nom: "Ratio", nomEn: "Ratio", plage: [1, 20], pas: 0.5, defaut: 4, unite: "∶1",
        doc: "Expandeur uniquement : taux d'expansion sous le seuil. Ignoré en mode Gate. Seul « Mode » à « Expandeur » le lit.", docEn: "Expander only: expansion ratio below threshold. Ignored in Gate mode. Only « Mode » set to « Expander » reads it." },
      { nom: "Attaque", nomEn: "Attack", plage: [0.1, 100], pas: 0.1, defaut: 1, unite: "ms",
        doc: "Temps de réaction quand le signal passe sous le seuil.", docEn: "Reaction time when signal drops below threshold." },
      { nom: "Relâchement", nomEn: "Release", plage: [1, 1000], pas: 1, defaut: 100, unite: "ms",
        doc: "Temps de retour quand le signal repasse au-dessus du seuil.", docEn: "Recovery time when signal rises above threshold." },
      { nom: "Atténuation", nomEn: "Attenuation", plage: [0, 80], pas: 1, defaut: 40, unite: "dB",
        doc: "Atténuation maximale du plancher. Gate = niveau de coupure ; Expandeur = limite d'atténuation.", docEn: "Maximum floor attenuation. Gate = cut level; Expander = attenuation limit." },
      // DEUX RÉGLAGES MODULÉS, DONC DEUX PAIRES DE BORNES, et aucune ne garde « Modulation min ».
      // La convention réserve ce nom au PREMIER réglage modulé d'une fiche ; ici ils arrivent
      // ensemble, et deux paires nommées d'après leur réglage se lisent mieux qu'une anonyme et
      // une nommée. Aucun graphe n'en porte encore, donc rien n'est à préserver.
      ...bornesModulation({
        parametre: "Attaque", parametreEn: "Attack", bornes: [0.1, 100], defauts: [0.5, 20], unite: "ms",
        noms: ["Attaque min", "Attaque max"], nomsEn: ["Attack min", "Attack max"],
      }),
      ...bornesModulation({
        parametre: "Relâchement", parametreEn: "Release", bornes: [1, 1000], defauts: [20, 300], unite: "ms",
        noms: ["Relâchement min", "Relâchement max"], nomsEn: ["Release min", "Release max"],
      }),
      ...bornesModulation({ ...modulationNommee("Seuil", "Threshold", [-80, 0], "dB"), defauts: [-60, -20] }),
      ...bornesModulation({ ...modulationNommee("Ratio", "Ratio", [1, 20], "∶1"), defauts: [1, 10] }),
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0);
      if (sansEntree(audio)) return audio;
      // L'identifiant canonique du choix est « expander » ; la primitive, elle, parle français.
      const mode = ctx.paramTexte("Mode", "gate") as "gate" | "expander";
      // LE REPLI DES BORNES EST DONNÉ, et il manquait sur les quatre. Aucune n'est en pour cent :
      // sans lui, un graphe enregistré avant que ces bornes existent les lirait de zéro à cent,
      // soit des décibels et des millisecondes pris pour des pour cent.
      const seuil = reglageModule(ctx, audio.length, 3, {
        reglage: "Seuil", defaut: -40, rendu: "pourCent", noms: ["Seuil min", "Seuil max"],
        bornes: [-60, -20] });
      const ratio = reglageModule(ctx, audio.length, 4, {
        reglage: "Ratio", defaut: 4, rendu: "pourCent", noms: ["Ratio min", "Ratio max"],
        bornes: [1, 10] });
      // LE RENDU EST `pourCent` PARCE QUE CE SONT DES MILLISECONDES, et non une proportion : le nom
      // de l'option dit « ne divise pas », ce que `gateExpandeur` attend.
      const attaque = reglageModule(ctx, audio.length, 1, {
        reglage: "Attaque", defaut: 1, rendu: "pourCent", noms: ["Attaque min", "Attaque max"],
        bornes: [0.5, 20],
      });
      const relachement = reglageModule(ctx, audio.length, 2, {
        reglage: "Relâchement", defaut: 100, rendu: "pourCent", noms: ["Relâchement min", "Relâchement max"],
        bornes: [20, 300],
      });
      const attenuation = ctx.paramNombre("Atténuation", 40);
      const r = gateExpandeur(audio, mode === "gate" ? "gate" : "expandeur", seuil, ratio, attaque, relachement, attenuation);
      // LE MESSAGE ANNONCE LES VALEURS DU DÉBUT DU SON quand une courbe commande : il rend un
      // chiffre, et une valeur qui se déplace en vaudrait autant qu'il y a d'instants.
      return { valeurs: [r], message: traduire("msg.var_0_seuil_var_1_db_var_2", mode === "gate" ? "Gate" : "Expandeur", valeurA(seuil, 0), mode === "expander" ? ` · ratio ${valeurA(ratio, 0)}:1` : "") };
   },
  }),
  effet("transient-shaper", "Transient Shaper", "Transient Shaper", "Contrôle indépendant de l'attaque et du sustain.", "Independent attack and sustain control.",
    [param("Attaque", 0, "Attack", "dB", "Gain appliqué à l'attaque des transitoires. Positif = plus de punch ; négatif = moins agressif.", "Gain applied to transient attacks. Positive = more punch; negative = less aggressive.", [-12, 12], 0.5), param("Sustain", 0, "Sustain", "dB", "Gain appliqué au corps/sustain. Positif = plus de tenue ; négatif = plus court.", "Gain applied to the sustain body. Positive = more sustain; negative = shorter.", [-12, 12], 0.5), param("Temps attaque", 1, "Attack time", "ms", "Temps de réaction du détecteur de transitoires. Sans effet tant qu'Attaque et Sustain sont tous deux à 0 dB : le nœud laisse alors passer le son tel quel.", "Transient detector reaction time. No effect while Attack and Sustain are both at 0 dB: the node then passes the sound through unchanged.", [0.1, 50], 0.1), param("Temps sustain", 100, "Sustain time", "ms", "Temps de réaction du détecteur de sustain. Sans effet tant qu'Attaque et Sustain sont tous deux à 0 dB.", "Sustain detector reaction time. No effect while Attack and Sustain are both at 0 dB.", [10, 500], 1)],
    (a, attaque, sustain, tAttaque, tSustain) => transientShaper(a, attaque, sustain, tAttaque, tSustain),
    undefined,
    [{ parametre: "Attaque", bornes: [-12, 12], unite: "dB" },
     { parametre: "Temps attaque", bornes: [0.1, 50], defauts: [1, 20], unite: "ms" },
     { parametre: "Temps sustain", bornes: [10, 500], defauts: [50, 300], unite: "ms" }]),
  effet("de-esser", "De-esser", "De-esser", "Compression dynamique des sibilances.", "Dynamic sibilance compression.",
    [param("Fréquence", 7000, "Frequency", "Hz", "Fréquence centrale de la bande cible (sibilances : 5-9 kHz).", "Center frequency of the target band (sibilances: 5-9 kHz).", [2000, 12000], 100),
     param("Largeur", 2000, "Width", "Hz", "Largeur de la bande cible (Q = fréquence/largeur).", "Width of the target band (Q = frequency/width).", [200, 6000], 100),
     param("Seuil", -20, "Threshold", "dB", "Niveau de la bande au-dessus duquel l'atténuation s'active.", "Band level above which attenuation engages.", [-60, 0], 1),
     param("Ratio", 3, "Ratio", "∶1", "Taux de réduction des sibilances.", "Sibilance reduction ratio.", [1, 10], 0.5),
     param("Attaque", 1, "Attack", "ms", "Temps de réaction (court = précis, long = doux).", "Reaction time (short = precise, long = smooth).", [0.1, 50], 0.1),
     param("Relâchement", 50, "Release", "ms", "Temps de retour au gain normal.", "Recovery time to normal gain.", [5, 500], 1)],
    (a,freq,largeur,seuil,ratio,att,rel) => deEsser(a, freq, largeur, seuil, ratio, att, rel),
    undefined,
    [{ parametre: "Seuil", bornes: [-60, 0], unite: "dB" },
     { parametre: "Largeur", bornes: [200, 6000], unite: "Hz" },
     { parametre: "Attaque", bornes: [0.1, 50], defauts: [0.5, 20], unite: "ms" },
     { parametre: "Relâchement", bornes: [5, 500], defauts: [20, 300], unite: "ms" },
     { parametre: "Fréquence", bornes: [2000, 12000], defauts: [4000, 10000], unite: "Hz" },
     { parametre: "Ratio", bornes: [1, 10], defauts: [1, 8], unite: "∶1" }]),
  effet("ring-modulator", "Ring modulator", "Ring Modulator", "Modulation en anneau (multiplication par porteuse).", "Ring modulation (carrier multiplication).",
    [param("Fréquence", 200, "Frequency", "Hz", "Fréquence de la porteuse. Produit des sommes et différences de fréquences (sidebands).", "Carrier frequency. Produces sum and difference frequencies (sidebands).", [1, 8000], 1),
     param("Mix", 100, "Mix", "%", "Équilibre signal original / effet.", "Dry/wet balance.")],
    (a,freq,mix) => ringModulator(a, freq, mix), undefined,
    [{ parametre: "Mix", bornes: [0, 100], unite: "%" },
     { ...modulationNommee("Fréquence", "Frequency", [1, 8000], "Hz"), defauts: [50, 2000],
       echelle: "logarithmique" }]),
  fiche({
    id: "vocoder", nomDicte: "voix synthétique", nomDicteEn: "voice coder", nom: "Vocoder", nomEn: "Vocoder",
    univers: "Traitement", famille: "Effets",
    resume: "Vocoder filterbank : modulateur + porteuse → effet robot.",
    resumeEn: "Filterbank vocoder: modulator + carrier → robot voice effect.",
    entrees: [{ nom: "Modulateur", nomEn: "Modulator", type: "audio" }, { nom: "Porteuse", nomEn: "Carrier", type: "audio" },
      portModulation("Mix"),
      portModulation("Fréq min", "Min freq", { court: false }),
      portModulation("Fréq max", "Max freq", { court: false }),
      portModulation("Q", "Q", { court: false })],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Bandes", nomEn: "Bands", type: "nombre", plage: [4, 16], pas: 1, defaut: 8, unite: "",
        doc: "Nombre de bandes passe-bande du vocoder. Plus de bandes = plus de précision spectrale.", docEn: "Number of vocoder filter bands. More bands = more spectral precision." },
      { nom: "Fréq min", nomEn: "Min freq", type: "nombre", plage: [80, 1000], pas: 10, defaut: 100, unite: "Hz",
        doc: "Fréquence la plus basse des bandes.", docEn: "Lowest band frequency." },
      { nom: "Fréq max", nomEn: "Max freq", type: "nombre", plage: [2000, 16000], pas: 100, defaut: 8000, unite: "Hz",
        doc: "Fréquence la plus haute des bandes.", docEn: "Highest band frequency." },
      { nom: "Q", nomEn: "Q", type: "nombre", plage: [0.5, 12], pas: 0.1, defaut: 2, unite: "",
        doc: "Facteur de qualité des filtres passe-bande. Plus élevé = bandes plus étroites.", docEn: "Bandpass filter quality factor. Higher = narrower bands." },
      { nom: "Mix", nomEn: "Mix", type: "nombre", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
        doc: "Équilibre modulateur original / vocoder.",
        docEn: "Dry/wet balance." },
      ...bornesModulation(MODULATION_MIX),
      ...bornesModulation({
        ...modulationNommee("Fréq min", "Min freq", [80, 1000], "Hz"), defauts: [100, 600],
        pas: 10, echelle: "logarithmique",
      }),
      ...bornesModulation({
        ...modulationNommee("Fréq max", "Max freq", [2000, 16000], "Hz"), defauts: [3000, 12000],
        pas: 100, echelle: "logarithmique",
      }),
      ...bornesModulation({
        ...modulationNommee("Q", "Q", [0.5, 12], ""), defauts: [1, 8], pas: 0.1,
      }),
    ],
    async executer(ctx) {
      const modulateur = entreeAudio(ctx, 0), porteuse = entreeAudio(ctx, 1);
      if (sansEntree(modulateur)) return modulateur;
      if (sansEntree(porteuse)) return porteuse;
      const bands = ctx.paramNombre("Bandes", 8);
      const n = Math.min(modulateur.length, porteuse.length);
      // LES DEUX BORNES ET LE Q ACCEPTENT UNE COURBE. Les deux bornes ne servent pas directement :
      // la fréquence de chaque bande est leur moyenne géométrique pondérée, et c'est le cœur qui
      // refait ce produit point par point avant de le remettre au filtre.
      const fMin = reglageModule(ctx, n, 3, {
        reglage: "Fréq min", defaut: 100, rendu: "pourCent",
        noms: ["Fréq min min", "Fréq min max"], bornes: [100, 600], echelle: "logarithmique",
      });
      const fMax = reglageModule(ctx, n, 4, {
        reglage: "Fréq max", defaut: 8000, rendu: "pourCent",
        noms: ["Fréq max min", "Fréq max max"], bornes: [3000, 12000], echelle: "logarithmique",
      });
      const Q = reglageModule(ctx, n, 5, {
        reglage: "Q", defaut: 2, rendu: "pourCent",
        noms: ["Q min", "Q max"], bornes: [1, 8],
      });
      // LA SORTIE S'ARRÊTE AU PLUS COURT DES DEUX SONS, et la courbe se lit sur cette longueur :
      // l'étirer sur le modulateur seul la décalerait dès que la porteuse est plus brève.
      const mix = reglageModule(ctx, Math.min(modulateur.length, porteuse.length), 2,
        { reglage: "Mix", defaut: 50, rendu: "pourCent" });
      const out = await vocoder(modulateur, porteuse, bands, fMin, fMax, Q, mix);
      return { valeurs: [out] };
    },
  }),
  // DEUX MODES, ET LE SECOND MANQUAIT DEPUIS LE DÉBUT. Attic MESURAIT la sonie — le VU-mètre rend
  // des LUFS — sans savoir y amener un son : normaliser à la crête est la réponse d'avant 2015.
  fiche({
    id: "normaliseur", nomDicte: "mise à niveau", nomDicteEn: "normalize", nom: "Normaliseur", nomEn: "Normalizer",
    univers: "Traitement", famille: "Effets",
    resume: "Amène le son à un niveau cible, en crête ou en sonie (LUFS).",
    resumeEn: "Brings the sound to a target level, by peak or by loudness (LUFS).",
    entrees: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Mode", nomEn: "Mode", type: "choix",
        options: ["Crête", "Sonie (LUFS)"], optionsEn: ["Peak", "Loudness (LUFS)"],
        optionIds: ["crete", "sonie"], defaut: "Crête", defautEn: "Peak",
        doc: "Crête aligne le plus grand échantillon ; sonie aligne ce qui s'entend. Deux morceaux normalisés à la même crête peuvent différer de quinze décibels à l'oreille, une batterie sèche et une nappe compressée culminant toutes deux à 0 dBFS.",
        docEn: "Peak aligns the largest sample; loudness aligns what is heard. Two pieces normalised to the same peak can differ by fifteen decibels to the ear, a dry drum kit and a compressed pad both topping out at 0 dBFS." },
      { nom: "Niveau", nomEn: "Level", type: "curseur", plage: [-40, 0], pas: 0.5, defaut: -3, unite: "dB",
        doc: "Crête cible, en mode Crête. Ce réglage ne sert pas en mode Sonie. Sans effet quand « Mode » vaut « Sonie (LUFS) ».",
        docEn: "Target peak, in Peak mode. This setting does nothing in Loudness mode. No effect when « Mode » is « Loudness (LUFS) »." },
      { nom: "Sonie cible", nomEn: "Target loudness", type: "curseur", plage: [-36, -6], pas: 0.5, defaut: -14, unite: "LUFS",
        doc: "Sonie visée, en mode Sonie. −14 est la cible des plateformes de diffusion, −23 celle de la norme EBU R 128 pour la télévision, −16 un usage courant en balado. Sans effet quand « Mode » vaut « Crête ».",
        docEn: "Target loudness, in Loudness mode. -14 is the streaming platforms' target, -23 the EBU R 128 broadcast standard, -16 a common podcast value. No effect when « Mode » is « Peak »." },
      { nom: "Plafond", nomEn: "Ceiling", type: "curseur", plage: [-6, 0], pas: 0.1, defaut: -1, unite: "dBTP",
        doc: "Vrai pic à ne pas dépasser, en mode Sonie. Si la cible demandait de le franchir, le plafond gagne et le composant annonce que la cible n'est pas atteinte : il préfère le dire plutôt qu'écrêter en silence ou glisser un limiteur derrière un bouton qui promet seulement de normaliser. Mettez un limiteur en amont si vous voulez les deux. Sans effet quand « Mode » vaut « Crête ».",
        docEn: "True peak not to be exceeded, in Loudness mode. If the target required crossing it, the ceiling wins and the node announces that the target was not reached: it prefers saying so to clipping silently or slipping a limiter behind a button that only promises to normalise. Put a limiter upstream if you want both. No effect when « Mode » is « Peak »." },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0);
      if (sansEntree(audio)) return audio;
      if (ctx.paramTexte("Mode", "crete") === "crete") {
        const niveau = ctx.paramNombre("Niveau", -3);
        return { valeurs: [normaliser(audio, niveau)], message: traduire("msg.normaliseur.crete", niveau.toFixed(1)) };
      }
      const r = normaliserSonie(audio, ctx.paramNombre("Sonie cible", -14), { plafondDb: ctx.paramNombre("Plafond", -1) });
      const resume = traduire("msg.normaliseur.sonie",
        r.lufsAvant.toFixed(1), r.lufsApres.toFixed(1), (r.gainDb >= 0 ? "+" : "") + r.gainDb.toFixed(1), r.vraiPicDb.toFixed(1));
      return {
        valeurs: [r.audio],
        message: r.plafonne ? `${resume} — ${traduire("msg.normaliseur.plafonne")}` : resume,
      };
    },
  }),
  effet("suppression-clics", "Suppression de clics", "Click Removal", "Détection et suppression de clics.", "Click detection and removal.",
    [param("Seuil", 5, "Threshold", "×", "Sensibilité de la détection, en multiples du niveau que l'écart de prédiction atteint d'ordinaire autour de chaque instant : la médiane des maxima voisins, prise du côté le plus fort. Plus bas, des clics plus faibles sont trouvés ; plus haut, seuls les plus forts. Une courbe branchée sur l'entrée Modulation fait varier la sensibilité au fil du son.", "Detection sensitivity, in multiples of the level the prediction error usually reaches around each instant: the median of neighbouring maxima, taken on the louder side. Lower finds fainter clicks; higher finds only the strongest. A curve connected to the Modulation input varies the sensitivity along the sound.", [1, 50], 1),
     param("Fenêtre", 5, "Window", "ms", "Durée la plus longue d'un clic. Un événement plus long est laissé tel quel.", "Longest duration of a click. A longer event is left as it is.")],
    (a,s,f) => supprimerClics(a, s, f),
    {
      creerWorker: () => new Worker(new URL("../workers/suppression-clics-worker.ts", import.meta.url), { type: "module" }),
      voix: (x, o) => supprimerClicsVoie(x, { seuil: o.seuil, fenetreMs: Number(o.fenetre), sr: Number(o.sr) }).signal,
      cles: ["seuil", "fenetre"],
    },
    { parametre: "Seuil", bornes: [1, 50], unite: "×" }),
  effet("dereverberation", "Déréverbération", "Dereverb", "Atténuation de la réverbération.", "Reverb attenuation.",
    [param("Réduction", 60, "Reduction", "%", "Force de l'atténuation de la réverb.", "Reverb reduction strength."),
     // LA MÉMOIRE DÉCIDE DE TOUT, ET ELLE ÉTAIT CODÉE EN DUR. Mesuré par tranches sur la
     // réverbération du dépôt, dans la région qui s'entend : à cinq secondes la queue ne tombe que
     // de 3 à 6 dB, à vingt secondes de 19 à 24 dB, et le son direct ne bouge que de deux dixièmes.
     // Mais une mémoire longue efface aussi un passage faible VOULU qui suit un passage fort —
     // 40 dB à vingt secondes sur un signal sec. Force et innocuité sont le même bouton : il
     // revient donc à qui connaît la matière. Le défaut reste cinq secondes, de sorte qu'aucun
     // graphe déjà enregistré ne change de son — vérifié, l'empreinte de ce composant est inchangée.
     param("Mémoire", 5, "Memory", "s",
       "Durée sur laquelle le niveau de référence est gardé en mémoire. Courte (2 à 5 s), la réverbération n'est presque pas retirée mais rien d'autre n'est touché. Longue (15 à 30 s), la queue tombe de plusieurs dizaines de décibels — au prix d'un passage faible qui suit un passage fort, que le traitement prend alors pour une queue et efface.",
       "Duration over which the reference level is remembered. Short (2 to 5 s), reverberation is barely removed but nothing else is touched. Long (15 to 30 s), the tail drops by tens of decibels — at the cost of a quiet passage following a loud one, which the processing then takes for a tail and erases.",
       [1, 60], 0.5)],
    (a,r,m) => dererverberer(a, r, 50, m)),
  effet("changement-tempo", "Changement de tempo", "Tempo Change", "Time-stretch via vocodeur de phase.", "Time-stretch via phase vocoder.",
    [param("Tempo (%)", 100, "Tempo (%)", "%", "Tempo cible. 100=normal, 50=moitié, 200=double. Une courbe branchée sur l'entrée Modulation fait varier le tempo au fil du son ; la courbe suit la source et la durée de sortie en découle. La course entre le zéro et le un se parcourt en multipliant : entre 50 et 200, le milieu vaut 100.", "Target tempo. 100=normal, 50=half, 200=double. A curve connected to the Modulation input varies the tempo along the sound; the curve follows the source and the output duration follows from it. The travel between zero and one is multiplicative: between 50 and 200, the middle is 100.", [25, 400], 5), param("Fenêtre", 50, "Window", "ms", "Taille de la fenêtre d'analyse, ramenée à la puissance de deux d'échantillons la plus proche. Courte (10 à 30 ms), les attaques restent nettes mais les sons graves se brouillent ; longue (80 à 200 ms), les sons tenus restent lisses mais les attaques s'étalent.", "Analysis window size, rounded to the nearest power of two in samples. Short (10 to 30 ms), attacks stay sharp but low sounds blur; long (80 to 200 ms), held sounds stay smooth but attacks smear.", [5, 400], 5)],
    (a,t,f) => changerTempo(a, t, f),
    undefined,
    { parametre: "Tempo (%)", bornes: [25, 400], defauts: [50, 200], unite: "%", echelle: "logarithmique" }),
  effet("changement-tonalite", "Changement de tonalité", "Pitch Shift", "Pitch-shift.", "Pitch shift.",
    [param("Demi-tons", 2, "Semitones", "", "Transposition en demi-tons. Une courbe branchée sur l'entrée Modulation fait varier la transposition au fil du son ; la courbe suit la source et la durée ne change pas.", "Transposition in semitones. A curve connected to the Modulation input varies the transposition along the sound; the curve follows the source and the duration does not change.", [-24, 24], 1)],
    (a,d) => changerTonalite(a, d),
    {
      creerWorker: () => new Worker(new URL("../workers/tonalite-worker.ts", import.meta.url), { type: "module" }),
      voix: (x, o) => changerTonaliteVoie(x, o.demiTons, Number(o.sr)),
      cles: ["demiTons"],
    },
    { parametre: "Demi-tons", bornes: [-24, 24], defauts: [-12, 12], unite: "st" }),
  effet("glissando-tonalite", "Glissando de tonalité", "Pitch Glissando", "Pitch-shift glissant d'une tonalité à une autre.", "Pitch glissando from one pitch to another.",
    [param("Début", 0, "Start", "st", "Hauteur de départ en demi-tons. Une courbe branchée sur l'entrée Modulation début fait varier cette borne au fil du son.", "Start pitch in semitones. A curve connected to the Modulation start input varies this bound along the sound.", [-24, 24], 0.01),
     param("Fin", 12, "End", "st", "Hauteur d'arrivée en demi-tons. Une courbe branchée sur l'entrée Modulation fin fait varier cette borne au fil du son.", "End pitch in semitones. A curve connected to the Modulation end input varies this bound along the sound.", [-24, 24], 0.01)],
    (a,debut,fin) => glissandoTonalite(a, debut, fin),
    {
      creerWorker: () => new Worker(new URL("../workers/glissando-worker.ts", import.meta.url), { type: "module" }),
      voix: (x, o) => glissandoTonaliteVoie(x, o as unknown as OptionsGlissando),
      cles: ["debut", "fin"],
    },
    [{ ...modulationNommee("Début", "Start", [-24, 24], "st"), defauts: [-12, 12], pas: 0.01 },
     { ...modulationNommee("Fin", "End", [-24, 24], "st"), defauts: [-12, 12], pas: 0.01 }]),
  effet("harmonizer", "Harmonizer / Octaver", "Harmonizer / Octaver", "Ajoute des voix pitch-shiftées (octave, quinte…) sous l'original.", "Adds pitch-shifted voices (octave, fifth…) under the original.",
    [param("Voix 1", 12, "Voice 1", "st", "Intervalle de la première voix en demi-tons. 12 = octave supérieure, -12 = octave inférieure, 7 = quinte.", "Interval of first voice in semitones. 12 = octave up, -12 = octave down, 7 = fifth.", [-24, 24], 0.01), param("Mix 1", 30, "Mix 1", "%", "Niveau de la première voix.", "Level of first voice.", [0, 100], 1), param("Voix 2", -12, "Voice 2", "st", "Intervalle de la deuxième voix en demi-tons.", "Interval of second voice in semitones.", [-24, 24], 0.01), param("Mix 2", 30, "Mix 2", "%", "Niveau de la deuxième voix.", "Level of second voice.", [0, 100], 1)],
    (a, v1, m1, v2, m2) => harmoniser(a, v1, m1, v2, m2),
    {
      creerWorker: () => new Worker(new URL("../workers/harmoniser-worker.ts", import.meta.url), { type: "module" }),
      voix: (x, o) => harmoniserVoie(x, o as unknown as OptionsHarmoniser),
      cles: ["interval1", "mix1", "interval2", "mix2"],
    },
    // LA MARQUE « TRAMES » DE CE COMPOSANT NE PORTE PAS SUR SES DEUX MÉLANGES, et le relevé l'a
    // démenti. Le décalage de hauteur travaille par blocs, ce qui est la raison de la marque ; mais
    // chaque mélange est un GAIN appliqué après, échantillon par échantillon. Une courbe y est donc
    // lue sans perdre de résolution, et son maximum décide seul de calculer la voix ou non.
    // LES DEUX SE NOMMENT, parce qu'ils naissent le même jour : c'est le précédent du gate. Voir
    // des bornes « Modulation min » à côté de « Mix 2 min » ne dirait pas laquelle borne quoi.
    [modulationNommee("Mix 1", "Mix 1", [0, 100], "%"),
     modulationNommee("Mix 2", "Mix 2", [0, 100], "%")]),
] as FicheAudio[]).map(avecDoc).map(avecNomDicte(NOMS_PARLES, NOMS_PARLES_EN)).concat(limiteurCreteVraie);

// plugins/optionIds-retrocompat.test.ts
// Verrouille la résolution des anciennes valeurs (FR/EN, pré-optionIds)
// vers les ids canoniques des paramètres "choix" ajoutés/étendus pendant
// la session Griffin-Lim/accords/gammes. Sans ce test, un futur renommage
// d'option casserait silencieusement d'anciens projets sauvegardés : la
// valeur resterait telle quelle (repli non canonisé de valeurCanoniqueChoix)
// et retomberait sur un défaut au lieu de l'option réellement voulue.
import { describe, it, expect } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { valeurCanoniqueChoix } from "../i18n";
import { normaliserModeSynthèse } from "./soundfontGlobal";
import { normaliserTimbre } from "../audio/automate-cellulaire-reglages";
import { formeOndeDepuisTimbre, caractereTimbre } from "../audio/timbres";
import { cleCouleur } from "../audio/couleurs";
import { DEMI_TONS_CLE } from "../audio/commun";
import { normaliserCle } from "../audio/automate-cellulaire-reglages";
import type { ParametreDef } from "../core/types";

function paramDe(nodeId: string, nomParam: string): ParametreDef {
  const fiche = registre.trouverDef(nodeId);
  if (!fiche) throw new Error(`Nœud introuvable dans le registre : ${nodeId}`);
  const p = fiche.parametres?.find((p) => p.nom === nomParam);
  if (!p) throw new Error(`Paramètre introuvable : ${nodeId}.${nomParam}`);
  return p;
}

interface Cas {
  node: string;
  param: string;
  ancienneValeur: string;
  idAttendu: string;
}

// Chaque cas correspond à une valeur qui existait AVANT l'ajout des
// optionIds (chaîne FR ou EN affichée à l'époque, potentiellement encore
// stockée dans un vieux projet .attic) et à l'id canonique vers lequel elle
// doit désormais résoudre.
const CAS: Cas[] = [
  // Oscillateur — Forme
  { node: "oscillateur", param: "Forme", ancienneValeur: "Sinus", idAttendu: "sine" },
  { node: "oscillateur", param: "Forme", ancienneValeur: "Carré", idAttendu: "square" },
  { node: "oscillateur", param: "Forme", ancienneValeur: "Dent de scie", idAttendu: "sawtooth" },
  { node: "oscillateur", param: "Forme", ancienneValeur: "Triangle", idAttendu: "triangle" },
  { node: "oscillateur", param: "Forme", ancienneValeur: "Sine", idAttendu: "sine" },
  { node: "oscillateur", param: "Forme", ancienneValeur: "Square", idAttendu: "square" },
  { node: "oscillateur", param: "Forme", ancienneValeur: "Sawtooth", idAttendu: "sawtooth" },

  // Générateur d'accords — Genre (le cas "hip-hop" avec tiret est celui qui
  // retombait silencieusement sur la progression "pop" avant le fix, et le
  // cas "Custom" est celui qui ne déclenchait jamais la progression
  // personnalisée en anglais).
  { node: "generateur-accords", param: "Genre", ancienneValeur: "hip-hop", idAttendu: "hiphop" },
  { node: "generateur-accords", param: "Genre", ancienneValeur: "Hip-hop", idAttendu: "hiphop" },
  { node: "generateur-accords", param: "Genre", ancienneValeur: "personnalisé", idAttendu: "custom" },
  { node: "generateur-accords", param: "Genre", ancienneValeur: "Custom", idAttendu: "custom" },
  { node: "generateur-accords", param: "Genre", ancienneValeur: "classique", idAttendu: "classique" },

  // Générateur d'accords — Gamme (seules majeur/mineur existaient avant)
  { node: "generateur-accords", param: "Gamme", ancienneValeur: "majeur", idAttendu: "majeur" },
  { node: "generateur-accords", param: "Gamme", ancienneValeur: "mineur", idAttendu: "mineur" },
  { node: "generateur-accords", param: "Gamme", ancienneValeur: "Major", idAttendu: "majeur" },
  { node: "generateur-accords", param: "Gamme", ancienneValeur: "minor", idAttendu: "mineur" },

  // Groove Box — Genre (déjà "hiphop" sans tiret avant le fix, mais
  // "personnalisé"/"Custom" avaient le même bug de comparaison figée en FR)
  { node: "boite-groove", param: "Genre", ancienneValeur: "hiphop", idAttendu: "hiphop" },
  { node: "boite-groove", param: "Genre", ancienneValeur: "personnalisé", idAttendu: "custom" },
  { node: "boite-groove", param: "Genre", ancienneValeur: "Custom", idAttendu: "custom" },

  // Groove Box — Gamme
  { node: "boite-groove", param: "Gamme", ancienneValeur: "majeur", idAttendu: "majeur" },
  { node: "boite-groove", param: "Gamme", ancienneValeur: "mineur", idAttendu: "mineur" },
  { node: "boite-groove", param: "Gamme", ancienneValeur: "major", idAttendu: "majeur" },
  { node: "boite-groove", param: "Gamme", ancienneValeur: "minor", idAttendu: "mineur" },

  // Mélodie aléatoire / Musique fractale / Sampler personnalisé — Gamme (5
  // anciennes options communes aux trois nœuds, dont Mineur harmonique qui
  // n'existe pas ailleurs dans l'app)
  ...(["melodie-aleatoire", "generateur-fractal", "sampler-personnalise"] as const).flatMap((node) => [
    { node, param: "Gamme", ancienneValeur: "Majeur", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "Mineur naturel", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "Mineur harmonique", idAttendu: "mineur-harmonique" },
    { node, param: "Gamme", ancienneValeur: "Pentatonique majeure", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "Pentatonique mineure", idAttendu: "pentatonique-mineure" },
    { node, param: "Gamme", ancienneValeur: "Major", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "Natural minor", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "Harmonic minor", idAttendu: "mineur-harmonique" },
    { node, param: "Gamme", ancienneValeur: "Major pentatonic", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "Minor pentatonic", idAttendu: "pentatonique-mineure" },
  ]),

  // Mappeur Mandelbrot / Arpège de Koch — Gamme (mêmes 6 anciennes options,
  // dont Chromatique déjà présente sur ces deux nœuds avant le fix).
  ...(["mappeur-mandelbrot", "arpege-koch"] as const).flatMap((node) => [
    { node, param: "Gamme", ancienneValeur: "Majeur", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "Mineur naturel", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "Mineur harmonique", idAttendu: "mineur-harmonique" },
    { node, param: "Gamme", ancienneValeur: "Pentatonique majeure", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "Pentatonique mineure", idAttendu: "pentatonique-mineure" },
    { node, param: "Gamme", ancienneValeur: "Chromatique", idAttendu: "chromatique" },
    { node, param: "Gamme", ancienneValeur: "Major", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "Harmonic minor", idAttendu: "mineur-harmonique" },
    { node, param: "Gamme", ancienneValeur: "Chromatic", idAttendu: "chromatique" },
  ]),

  // Automate cellulaire — Gamme : seulement 5 anciennes options (pas de
  // Mineur harmonique avant le fix).
  { node: "automate-cellulaire", param: "Gamme", ancienneValeur: "Majeur", idAttendu: "majeur" },
  { node: "automate-cellulaire", param: "Gamme", ancienneValeur: "Mineur naturel", idAttendu: "mineur" },
  { node: "automate-cellulaire", param: "Gamme", ancienneValeur: "Pentatonique majeure", idAttendu: "pentatonique-majeure" },
  { node: "automate-cellulaire", param: "Gamme", ancienneValeur: "Pentatonique mineure", idAttendu: "pentatonique-mineure" },
  { node: "automate-cellulaire", param: "Gamme", ancienneValeur: "Chromatique", idAttendu: "chromatique" },
  { node: "automate-cellulaire", param: "Gamme", ancienneValeur: "Major", idAttendu: "majeur" },
  { node: "automate-cellulaire", param: "Gamme", ancienneValeur: "Major pentatonic", idAttendu: "pentatonique-majeure" },

  // Dessin sonore / Palette harmonique / Color Looper — Gamme : les 3 nœuds
  // partageaient exactement les mêmes anciennes options (y compris la
  // coquille "chromatonic" côté anglais, volontairement préservée).
  ...(["dessin-sonore", "palette-harmonique", "color-looper"] as const).flatMap((node) => [
    { node, param: "Gamme", ancienneValeur: "majeur", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "mineur", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "pentatonique majeur", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "pentatonique mineur", idAttendu: "pentatonique-mineure" },
    { node, param: "Gamme", ancienneValeur: "blues", idAttendu: "blues" },
    { node, param: "Gamme", ancienneValeur: "chromatique", idAttendu: "chromatique" },
    { node, param: "Gamme", ancienneValeur: "major", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "minor", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "major pentatonic", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "minor pentatonic", idAttendu: "pentatonique-mineure" },
    { node, param: "Gamme", ancienneValeur: "chromatonic", idAttendu: "chromatique" },
  ]),

  // Séquenceur mélodique / Multi-réservoirs — Gamme : 5 anciennes options
  // (pas de chromatique).
  // LES DEUX PENTATONIQUES ÉTAIENT LEURS IDENTIFIANTS, et elles ne le sont plus : « pentatonique
  // majeur », sans accord et avec une espace, était un ALIAS de la table, donc les degrés étaient
  // justes et seul l'identifiant enregistré divergeait du reste du parc. Ces quatre cas sont ceux
  // qui tiennent la porte ouverte pour un projet d'alors.
  ...(["sequenceur-melodique", "multi-reservoirs"] as const).flatMap((node) => [
    { node, param: "Gamme", ancienneValeur: "majeur", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "mineur", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "pentatonique majeur", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "pentatonique mineur", idAttendu: "pentatonique-mineure" },
    { node, param: "Gamme", ancienneValeur: "blues", idAttendu: "blues" },
    { node, param: "Gamme", ancienneValeur: "major", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "minor", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "major pentatonic", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "minor pentatonic", idAttendu: "pentatonique-mineure" },
  ]),

  // Réservoir neuronal — Gamme : 6 anciennes options (avec chromatique).
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "majeur", idAttendu: "majeur" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "mineur", idAttendu: "mineur" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "pentatonique majeur", idAttendu: "pentatonique-majeure" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "pentatonique mineur", idAttendu: "pentatonique-mineure" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "blues", idAttendu: "blues" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "chromatique", idAttendu: "chromatique" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "major", idAttendu: "majeur" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "minor", idAttendu: "mineur" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "major pentatonic", idAttendu: "pentatonique-majeure" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "minor pentatonic", idAttendu: "pentatonique-mineure" },
  { node: "reservoir-musical", param: "Gamme", ancienneValeur: "chromatic", idAttendu: "chromatique" },

  // L'arpège de Koch — Accord : ses cinq identifiants étaient ses libellés français, quand le
  // reste du parc désigne une qualité par `maj`, `m`, `dim`. Ce sont des alias de la table, donc
  // les intervalles étaient justes ; c'est l'identifiant posé dans le projet qui divergeait.
  { node: "arpege-koch", param: "Accord", ancienneValeur: "Majeur", idAttendu: "maj" },
  { node: "arpege-koch", param: "Accord", ancienneValeur: "Mineur", idAttendu: "m" },
  { node: "arpege-koch", param: "Accord", ancienneValeur: "Augmenté", idAttendu: "aug" },
  { node: "arpege-koch", param: "Accord", ancienneValeur: "Diminué", idAttendu: "dim" },
  { node: "arpege-koch", param: "Accord", ancienneValeur: "Sus4", idAttendu: "sus4" },
  { node: "arpege-koch", param: "Accord", ancienneValeur: "Major", idAttendu: "maj" },
  { node: "arpege-koch", param: "Accord", ancienneValeur: "Diminished", idAttendu: "dim" },

  // Les cinq réglages qui posaient `yes` et `no` dans les projets, quand trente et un posaient
  // `oui` et `non`. Deux d'entre eux affichaient « oui » et « non » en minuscules, et un
  // troisième n'avait pas de liste anglaise du tout.
  { node: "transposeur-quantiseur-midi", param: "Quantifier fins", ancienneValeur: "yes", idAttendu: "oui" },
  { node: "transposeur-quantiseur-midi", param: "Quantifier fins", ancienneValeur: "no", idAttendu: "non" },
  { node: "transcription-midi", param: "Quantifier les fins", ancienneValeur: "yes", idAttendu: "oui" },
  { node: "transcription-midi", param: "Quantifier les fins", ancienneValeur: "no", idAttendu: "non" },
  { node: "pure-data", param: "Bang démarrage", ancienneValeur: "yes", idAttendu: "oui" },
  { node: "pure-data", param: "Bang démarrage", ancienneValeur: "oui", idAttendu: "oui" },
  { node: "pure-data", param: "Ignorer objets GUI", ancienneValeur: "no", idAttendu: "non" },
  { node: "pure-data", param: "Ignorer objets GUI", ancienneValeur: "non", idAttendu: "non" },
  { node: "comparateur-ab", param: "Aligner les niveaux", ancienneValeur: "yes", idAttendu: "oui" },
  { node: "comparateur-ab", param: "Aligner les niveaux", ancienneValeur: "no", idAttendu: "non" },
  // ET L'INTERRUPTEUR, dont les libellés anglais sont « Off » et « On » : un projet enregistré
  // sous cette forme doit se relire comme les autres.
  { node: "collection-lecteur-musique", param: "Lecture aléatoire", ancienneValeur: "Off", idAttendu: "non" },
  { node: "collection-lecteur-musique", param: "Lecture en boucle", ancienneValeur: "On", idAttendu: "oui" },

  // Les deux grilles de valeurs de note — le triolet s'écrivait en toutes lettres, comme
  // IDENTIFIANT chez l'arpégiateur et comme LIBELLÉ FRANÇAIS chez le transposeur. « triplet » est
  // le mot anglais ; les listes françaises disent « de triolet » désormais.
  { node: "arpegiateur-midi", param: "Vitesse", ancienneValeur: "1/8 triplet", idAttendu: "1/8t" },
  { node: "arpegiateur-midi", param: "Vitesse", ancienneValeur: "1/16 triplet", idAttendu: "1/16t" },
  { node: "arpegiateur-midi", param: "Vitesse", ancienneValeur: "1/16", idAttendu: "1/16" },
  { node: "transposeur-quantiseur-midi", param: "Quantisation", ancienneValeur: "1/8 triplet", idAttendu: "1/8t" },
  { node: "transposeur-quantiseur-midi", param: "Quantisation", ancienneValeur: "1/16 triplet", idAttendu: "1/16t" },
  { node: "transposeur-quantiseur-midi", param: "Quantisation", ancienneValeur: "Aucune", idAttendu: "none" },

  // Les quatre composants de la famille du contrepoint — Gamme : leurs identifiants étaient
  // `majeure`, `mineure`, `mineure-harmonique`, `penta-majeure` et `penta-mineure`, des ALIAS de la
  // table. Ils sont désormais déclarés dans `IDS_HERITES_CORRECTION`, et c'est ce qui permet de leur
  // donner les identifiants du dépôt sans qu'un projet d'alors change de gamme.
  ...(["arbre-rythmique", "evolution-melodie", "solveur-contraintes", "correction-hauteur"] as const).flatMap((node) => [
    { node, param: "Gamme", ancienneValeur: "majeure", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "mineure", idAttendu: "mineur" },
    { node, param: "Gamme", ancienneValeur: "mineure-harmonique", idAttendu: "mineur-harmonique" },
    { node, param: "Gamme", ancienneValeur: "penta-majeure", idAttendu: "pentatonique-majeure" },
    { node, param: "Gamme", ancienneValeur: "penta-mineure", idAttendu: "pentatonique-mineure" },
    { node, param: "Gamme", ancienneValeur: "chromatique", idAttendu: "chromatique" },
    { node, param: "Gamme", ancienneValeur: "blues", idAttendu: "blues" },
    { node, param: "Gamme", ancienneValeur: "Majeure", idAttendu: "majeur" },
    { node, param: "Gamme", ancienneValeur: "Major", idAttendu: "majeur" },
  ]),

  // « Synthèse » — paramètre partagé (PARAMETRE_SYNTHESE, soundfontGlobal.ts),
  // déclaré à l'identique sur une vingtaine de nœuds. Les projets enregistrés
  // avant l'ajout des optionIds stockent les libellés FR ou EN.
  { node: "sortie-midi", param: "Synthèse", ancienneValeur: "Automatique", idAttendu: "auto" },
  { node: "sortie-midi", param: "Synthèse", ancienneValeur: "Auto", idAttendu: "auto" },
  { node: "sortie-midi", param: "Synthèse", ancienneValeur: "FM/Oscillateurs", idAttendu: "fm" },
  { node: "sortie-midi", param: "Synthèse", ancienneValeur: "FM/Oscillators", idAttendu: "fm" },
  { node: "sortie-midi", param: "Synthèse", ancienneValeur: "SoundFont", idAttendu: "soundfont" },
  // L'automate cellulaire offrait le moteur sans « Automatique » jusqu'au 2026-11-14 : ses valeurs
  // d'alors se relisent, et la nouvelle aussi.
  { node: "automate-cellulaire", param: "Synthèse", ancienneValeur: "Automatique", idAttendu: "auto" },
  { node: "automate-cellulaire", param: "Synthèse", ancienneValeur: "FM/Oscillateurs", idAttendu: "fm" },
  { node: "automate-cellulaire", param: "Synthèse", ancienneValeur: "FM/Oscillators", idAttendu: "fm" },
  { node: "automate-cellulaire", param: "Synthèse", ancienneValeur: "SoundFont", idAttendu: "soundfont" },
  // Nœuds au format de déclaration différent, migrés dans le même lot.
  { node: "melodie-aleatoire", param: "Synthèse", ancienneValeur: "Auto", idAttendu: "auto" },
  { node: "generateur-fractal", param: "Synthèse", ancienneValeur: "FM/Oscillators", idAttendu: "fm" },
  { node: "clavier-melodie", param: "Synthèse", ancienneValeur: "SoundFont", idAttendu: "soundfont" },

  // ── Lot 3 ──
  // « Timbre » caractère (Douce/Brillante/Percutante).
  ...(["generateur-fractal", "mappeur-mandelbrot", "arpege-koch"] as const).flatMap((node) => [
    { node, param: "Timbre", ancienneValeur: "Douce", idAttendu: "douce" },
    { node, param: "Timbre", ancienneValeur: "Soft", idAttendu: "douce" },
    { node, param: "Timbre", ancienneValeur: "Brillante", idAttendu: "brillante" },
    { node, param: "Timbre", ancienneValeur: "Bright", idAttendu: "brillante" },
    { node, param: "Timbre", ancienneValeur: "Percutante", idAttendu: "percutante" },
    { node, param: "Timbre", ancienneValeur: "Percussive", idAttendu: "percutante" },
  ]),
  // « Timbre » forme d'onde — mêmes ids que le paramètre « Forme » de
  // l'Oscillateur, migré précédemment (cohérence de tout le parc).
  ...(["reservoir-musical", "multi-reservoirs", "sequenceur-melodique"] as const).flatMap((node) => [
    { node, param: "Timbre", ancienneValeur: "Sinus", idAttendu: "sine" },
    { node, param: "Timbre", ancienneValeur: "Sine", idAttendu: "sine" },
    { node, param: "Timbre", ancienneValeur: "Carré", idAttendu: "square" },
    { node, param: "Timbre", ancienneValeur: "Square", idAttendu: "square" },
    { node, param: "Timbre", ancienneValeur: "Scie", idAttendu: "sawtooth" },
    { node, param: "Timbre", ancienneValeur: "Saw", idAttendu: "sawtooth" },
    { node, param: "Timbre", ancienneValeur: "Triangle", idAttendu: "triangle" },
  ]),
  // « Agrégation » — « Médiane » calculait en réalité une moyenne avant ce lot.
  ...(["centroide-spectral", "rms-meyda", "zcr-meyda", "rolloff-spectral-meyda"] as const).flatMap((node) => [
    { node, param: "Agrégation", ancienneValeur: "Moyenne", idAttendu: "moyenne" },
    { node, param: "Agrégation", ancienneValeur: "Average", idAttendu: "moyenne" },
    { node, param: "Agrégation", ancienneValeur: "Médiane", idAttendu: "mediane" },
    { node, param: "Agrégation", ancienneValeur: "Median", idAttendu: "mediane" },
    { node, param: "Agrégation", ancienneValeur: "Maximum", idAttendu: "maximum" },
  ]),
  // « Format » des quatre nœuds de listes textuelles.
  ...(["noms-instruments", "styles-musicaux", "emotions", "tessitures-voix"] as const).flatMap((node) => [
    { node, param: "Format", ancienneValeur: "Virgule", idAttendu: "virgule" },
    { node, param: "Format", ancienneValeur: "Comma", idAttendu: "virgule" },
    { node, param: "Format", ancienneValeur: "Retour ligne", idAttendu: "retour-ligne" },
    { node, param: "Format", ancienneValeur: "Newline", idAttendu: "retour-ligne" },
    { node, param: "Format", ancienneValeur: "Puces", idAttendu: "puces" },
    { node, param: "Format", ancienneValeur: "Bullets", idAttendu: "puces" },
  ]),

  // ── Lot 4 ──
  // « Mode » — les ids sont ceux de la façon de jouer un accord depuis le lot 3c de la passe de
  // complétude (2026-11-14) : l'harmonie est `plaque`, et l'arpège pluriel de Color Looper `arpege`.
  // Les consommateurs lisent par `faconDe` et non plus par sous-chaîne.
  ...(["palette-harmonique", "dessin-sonore"] as const).flatMap((node) => [
    { node, param: "Mode", ancienneValeur: "Mélodie", idAttendu: "melodie" },
    { node, param: "Mode", ancienneValeur: "Melody", idAttendu: "melodie" },
    { node, param: "Mode", ancienneValeur: "Harmonie", idAttendu: "plaque" },
    { node, param: "Mode", ancienneValeur: "Harmony", idAttendu: "plaque" },
    { node, param: "Mode", ancienneValeur: "Arpège", idAttendu: "arpege" },
    { node, param: "Mode", ancienneValeur: "Arpeggio", idAttendu: "arpege" },
  ]),
  { node: "color-looper", param: "Mode", ancienneValeur: "Arpèges", idAttendu: "arpege" },
  { node: "color-looper", param: "Mode", ancienneValeur: "Arpeggios", idAttendu: "arpege" },

  // « Couleur » — c'est ce paramètre qui échouait sur « Couleur 1 inconnue : Blue ».
  { node: "couleur-suno-ia", param: "Couleur 1", ancienneValeur: "Bleu", idAttendu: "bleu" },
  { node: "couleur-suno-ia", param: "Couleur 1", ancienneValeur: "Blue", idAttendu: "bleu" },
  { node: "couleur-suno-ia", param: "Couleur 1", ancienneValeur: "Rouge", idAttendu: "rouge" },
  { node: "couleur-suno-ia", param: "Couleur 1", ancienneValeur: "Red", idAttendu: "rouge" },
  { node: "couleur-suno-ia", param: "Couleur 2", ancienneValeur: "(aucune)", idAttendu: "aucune" },
  { node: "couleur-suno-ia", param: "Couleur 2", ancienneValeur: "(none)", idAttendu: "aucune" },
  { node: "couleur-suno-ia", param: "Couleur 2", ancienneValeur: "Vert", idAttendu: "vert" },
  { node: "couleur-suno-ia", param: "Couleur 2", ancienneValeur: "Green", idAttendu: "vert" },

  // Bascules binaires du lecteur de collection (lues hors paramTexte, cf. vues.tsx).
  ...(["Lecture aléatoire", "Lecture en boucle"] as const).flatMap((param) => [
    { node: "collection-lecteur-musique", param, ancienneValeur: "Oui", idAttendu: "oui" },
    { node: "collection-lecteur-musique", param, ancienneValeur: "On", idAttendu: "oui" },
    { node: "collection-lecteur-musique", param, ancienneValeur: "Non", idAttendu: "non" },
    { node: "collection-lecteur-musique", param, ancienneValeur: "Off", idAttendu: "non" },
  ]),

  // Échelle des visualisations (également lue hors paramTexte).
  ...(["analyseur-spectre", "spectrogramme"] as const).flatMap((node) => [
    { node, param: "Échelle", ancienneValeur: "Logarithmique", idAttendu: "log" },
    { node, param: "Échelle", ancienneValeur: "Logarithmic", idAttendu: "log" },
    { node, param: "Échelle", ancienneValeur: "Linéaire", idAttendu: "lineaire" },
    { node, param: "Échelle", ancienneValeur: "Linear", idAttendu: "lineaire" },
  ]),

  // ── Lot 4b : langues ──
  // Ids canoniques = codes ISO 639-1. Chacun des 4 nœuds s'appuyait sur une
  // table de correspondance distincte, indexée par le libellé français.
  { node: "tts-mms", param: "Langue", ancienneValeur: "Anglais", idAttendu: "en" },
  { node: "tts-mms", param: "Langue", ancienneValeur: "English", idAttendu: "en" },
  // LE NÉERLANDAIS ÉTAIT ÉPROUVÉ ICI, ET IL EST PARTI AVEC L'ITALIEN ET LE POLONAIS : leurs
  // dépôts amont rendent 401 depuis le 2026-10-20, et les offrir menait à un échec. Une option
  // RETIRÉE n'est pas une option RENOMMÉE : ce garde existe pour qu'un libellé qui change de nom
  // garde son identité, pas pour faire survivre un choix qui n'a plus de modèle derrière lui. Un
  // projet enregistré sur l'une des trois le dit désormais dans son message, au lieu de parler
  // anglais en silence.
  // L'IDENTIFIANT DE L'AUTOMATIQUE ÉTAIT « auto » ICI ET LA CHAÎNE VIDE PARTOUT AILLEURS ; c'est la
  // chaîne vide qui est la convention du dépôt, et les deux anciens libellés doivent se relire.
  { node: "sherpa-asr", param: "Langue", ancienneValeur: "Auto", idAttendu: "" },
  { node: "sherpa-asr", param: "Langue", ancienneValeur: "auto", idAttendu: "" },
  { node: "sherpa-asr", param: "Langue", ancienneValeur: "Français", idAttendu: "fr" },
  { node: "sherpa-asr", param: "Langue", ancienneValeur: "Japanese", idAttendu: "ja" },
  { node: "sherpa-asr", param: "Langue", ancienneValeur: "Coréen", idAttendu: "ko" },
  { node: "nllb-paroles", param: "Langue cible", ancienneValeur: "Français", idAttendu: "fr" },
  { node: "nllb-paroles", param: "Langue cible", ancienneValeur: "Chinese", idAttendu: "zh" },
  { node: "generateur-paroles", param: "Langue", ancienneValeur: "Français", idAttendu: "fr" },
  { node: "generateur-paroles", param: "Langue", ancienneValeur: "English", idAttendu: "en" },

  // ── Lot 2 : « Clé » en solfège français ──
  // Ids = notation internationale, déjà utilisée telle quelle par les 10 autres
  // nœuds à paramètre « Clé » : la migration unifie le vocabulaire de tout le parc.
  ...(["melodie-aleatoire", "generateur-fractal", "mappeur-mandelbrot", "arpege-koch",
       "sampler-personnalise", "automate-cellulaire"] as const).flatMap((node) => [
    { node, param: "Clé", ancienneValeur: "Do", idAttendu: "C" },
    { node, param: "Clé", ancienneValeur: "C", idAttendu: "C" },
    { node, param: "Clé", ancienneValeur: "Ré", idAttendu: "D" },
    { node, param: "Clé", ancienneValeur: "D", idAttendu: "D" },
    // Bémols : le libellé français utilise le vrai signe ♭ (U+266D).
    { node, param: "Clé", ancienneValeur: "Mi♭", idAttendu: "Eb" },
    { node, param: "Clé", ancienneValeur: "Eb", idAttendu: "Eb" },
    { node, param: "Clé", ancienneValeur: "Si♭", idAttendu: "Bb" },
    { node, param: "Clé", ancienneValeur: "Sol#", idAttendu: "G#" },
    { node, param: "Clé", ancienneValeur: "Si", idAttendu: "B" },
  ]),

  // ── Lot 5 : paramètres isolés ──
  // Ici l'id retenu EST l'option française : ces paramètres n'appartiennent à
  // aucun vocabulaire partagé, et leurs consommateurs comparent chacun des
  // chaînes françaises avec un style différent (===, .includes, indexation de
  // table). Ce choix corrige le vrai défaut — une valeur anglaise ne peut plus
  // être stockée — sans réécrire une vingtaine de consommateurs. Même
  // convention que « Catégorie »/« Famille », déjà en place avant cette session.
  { node: "reponse-filtre", param: "Type", ancienneValeur: "Lowpass", idAttendu: "Passe-bas" },
  { node: "reponse-filtre", param: "Type", ancienneValeur: "Passe-bas", idAttendu: "Passe-bas" },
  { node: "reverbe-convolution", param: "Type", ancienneValeur: "Cathedral", idAttendu: "Cathédrale" },
  { node: "chopper", param: "Type", ancienneValeur: "Soft", idAttendu: "Fondu" },
  { node: "generateur-bruit", param: "Type", ancienneValeur: "Brownian", idAttendu: "Brownien" },
  // LES DIRECTIONS DE L'ARPÉGIATEUR ONT PRIS LE VOCABULAIRE DU DÉPÔT le 2026-11-14 : leurs
  // identifiants étaient leurs libellés français, dont deux mots anglais. Les huit écritures d'alors.
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "Random", idAttendu: "aleatoire" },
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "Aléatoire", idAttendu: "aleatoire" },
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "Montant", idAttendu: "montant" },
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "Up", idAttendu: "montant" },
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "Descendant", idAttendu: "descendant" },
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "Down", idAttendu: "descendant" },
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "UpDown", idAttendu: "aller-retour" },
  { node: "arpegiateur-midi", param: "Direction", ancienneValeur: "DownUp", idAttendu: "retour-aller" },
  { node: "arpegiateur-midi", param: "Motif", ancienneValeur: "Straight", idAttendu: "Droit" },
  // LES IDENTIFIANTS DU TRÉMOLO ÉTAIENT SES LIBELLÉS FRANÇAIS CAPITALISÉS, « Sinus » et « Carré ».
  // Ils sont canoniques désormais, et les quatre anciens doivent se relire.
  { node: "tremolo", param: "Forme", ancienneValeur: "Sine", idAttendu: "sine" },
  { node: "tremolo", param: "Forme", ancienneValeur: "Sinus", idAttendu: "sine" },
  { node: "tremolo", param: "Forme", ancienneValeur: "Carré", idAttendu: "square" },
  { node: "tremolo", param: "Forme", ancienneValeur: "Sawtooth", idAttendu: "sawtooth" },
  { node: "generateur-frequence", param: "Forme", ancienneValeur: "saw", idAttendu: "sawtooth" },
  { node: "generateur-frequence", param: "Forme", ancienneValeur: "Scie", idAttendu: "sawtooth" },
  { node: "reservoir-musical", param: "Timbre", ancienneValeur: "Scie", idAttendu: "sawtooth" },
  // L'IDENTIFIANT DE CE RÉGLAGE EST PASSÉ AU VOCABULAIRE DU DÉPÔT : son bloc est plus haut, avec
  // les cinq anciennes écritures françaises et les deux anglaises.
  { node: "arpege-koch", param: "Direction", ancienneValeur: "outward", idAttendu: "extérieure" },
  { node: "attracteur-ifs", param: "Attracteur", ancienneValeur: "Rossler", idAttendu: "Rössler" },
  { node: "attracteur-ifs", param: "Attracteur", ancienneValeur: "Sierpinski", idAttendu: "Sierpiński" },
  { node: "boite-rythmes", param: "Patron", ancienneValeur: "Military march", idAttendu: "Marche militaire" },
  { node: "boite-rythmes", param: "Patron", ancienneValeur: "Waltz", idAttendu: "Valse" },
  { node: "generateur-fractal", param: "Motif", ancienneValeur: "Custom", idAttendu: "Personnalisé" },
  { node: "generateur-musical", param: "Genre", ancienneValeur: "classic", idAttendu: "classique" },
  // CES DEUX-LÀ RÉPARENT UN DÉFAUT, et non seulement un renommage : « hip-hop » était l'identifiant
  // ENREGISTRÉ par ce composant, et il ne nommait aucune progression, de sorte que ce genre rendait
  // celle de pop. Un projet qui le porte doit désormais retrouver « hiphop ».
  { node: "generateur-musical", param: "Genre", ancienneValeur: "hip-hop", idAttendu: "hiphop" },
  { node: "generateur-musical", param: "Genre", ancienneValeur: "hip hop", idAttendu: "hiphop" },
  { node: "generateur-musical", param: "Instrument 2", ancienneValeur: "Fretless bass", idAttendu: "Basse fretless" },
  { node: "gestion-nodes", param: "Action", ancienneValeur: "Export", idAttendu: "Exporter" },
  { node: "vexflow-tab", param: "Accordage", ancienneValeur: "Ukulele", idAttendu: "Ukulélé" },
  { node: "ddsp-tone-transfer", param: "Instrument", ancienneValeur: "Tenor saxophone", idAttendu: "Saxophone ténor" },
  { node: "palette-harmonique", param: "Ordre", ancienneValeur: "Brightness", idAttendu: "Luminosité" },
  // LES IDENTIFIANTS DU PANORAMIQUE ÉTAIENT SES LIBELLÉS FRANÇAIS CAPITALISÉS ; ils sont en
  // minuscules désormais, comme partout ailleurs, et les trois anciens doivent se relire.
  { node: "hard-panner", param: "Position", ancienneValeur: "Left", idAttendu: "gauche" },
  { node: "hard-panner", param: "Position", ancienneValeur: "Center", idAttendu: "centre" },
  { node: "hard-panner", param: "Position", ancienneValeur: "Gauche", idAttendu: "gauche" },
  { node: "hard-panner", param: "Position", ancienneValeur: "Droite", idAttendu: "droite" },
  { node: "automate-cellulaire", param: "Règle", ancienneValeur: "Custom", idAttendu: "Personnalisée" },
  { node: "automate-cellulaire", param: "Mode voix", ancienneValeur: "Polyphony", idAttendu: "plaque" },
  { node: "automate-cellulaire", param: "Mapping", ancienneValeur: "Pitch + velocity", idAttendu: "Hauteur + vélocité" },
  { node: "sherpa-asr", param: "Qualité resampling", ancienneValeur: "Standard (linear)", idAttendu: "Standard (linéaire)" },
  { node: "visualisation-songsee", param: "Visualisation", ancienneValeur: "All", idAttendu: "Toutes" },
  // Exception : les voix SpeechT5 reçoivent de vrais ids sémantiques, parce que
  // leur consommateur acceptait DÉJÀ `v.id` en plus des libellés FR/EN.
  { node: "tts-speecht5", param: "Voix", ancienneValeur: "Homme américain (BDL)", idAttendu: "bdl" },
  { node: "tts-speecht5", param: "Voix", ancienneValeur: "US female (SLT)", idAttendu: "slt" },
];

describe("rétrocompatibilité des optionIds (anciens projets .attic)", () => {
  for (const { node, param, ancienneValeur, idAttendu } of CAS) {
    it(`${node}.${param} : "${ancienneValeur}" → "${idAttendu}"`, () => {
      const def = paramDe(node, param);
      expect(valeurCanoniqueChoix(def, ancienneValeur)).toBe(idAttendu);
    });
  }

  it("une valeur déjà canonique reste inchangée (idempotence)", () => {
    const def = paramDe("generateur-accords", "Genre");
    expect(valeurCanoniqueChoix(def, "custom")).toBe("custom");
    expect(valeurCanoniqueChoix(def, "hiphop")).toBe("hiphop");
  });
});

// Ajouter des optionIds ne suffit pas : le code qui CONSOMME le paramètre doit
// accepter l'id canonique, sinon `paramTexte` renvoie "fm" à un comparateur qui
// n'attend que "FM/Oscillateurs" et le nœud bascule silencieusement de moteur.
describe("les normaliseurs acceptent l'id canonique ET les anciens libellés", () => {
  it("normaliserModeSynthèse", () => {
    for (const v of ["auto", "Automatique", "Auto"]) {
      expect(normaliserModeSynthèse(v)).toBe("Automatique");
    }
    for (const v of ["fm", "FM/Oscillateurs", "FM/Oscillators"]) {
      expect(normaliserModeSynthèse(v)).toBe("FM/Oscillateurs");
    }
    for (const v of ["soundfont", "SoundFont"]) {
      expect(normaliserModeSynthèse(v)).toBe("SoundFont");
    }
  });

  it("normaliserTimbre (automate cellulaire)", () => {
    for (const v of ["fm", "FM/Oscillateurs", "FM/Oscillators"]) {
      expect(normaliserTimbre(v)).toBe("FM/Oscillateurs");
    }
    for (const v of ["soundfont", "SoundFont"]) {
      expect(normaliserTimbre(v)).toBe("SoundFont");
    }
  });

  it("formeOndeDepuisTimbre", () => {
    expect(["sine", "Sinus", "Sine"].map(formeOndeDepuisTimbre)).toEqual(["sine", "sine", "sine"]);
    expect(["square", "Carré", "Square"].map(formeOndeDepuisTimbre)).toEqual(["square", "square", "square"]);
    expect(["sawtooth", "Scie", "Saw"].map(formeOndeDepuisTimbre)).toEqual(["sawtooth", "sawtooth", "sawtooth"]);
    expect(["triangle", "Triangle"].map(formeOndeDepuisTimbre)).toEqual(["triangle", "triangle"]);
    // Valeur inconnue → undefined, pour que chaque nœud applique SON repli
    // (« triangle » sur le séquenceur, « sine » sur le réservoir).
    expect(formeOndeDepuisTimbre("n'importe quoi")).toBeUndefined();
  });

  // `cleCouleur` est le point de passage obligé des DEUX consommateurs du
  // paramètre Couleur : le plugin (profilCouleur) et la vue du nœud (pastilles
  // de couleur, qui indexe COULEURS). La vue lit `parametres` directement, sans
  // canonisation — après la migration elle recevait l'id « vert » et retombait
  // sur la couleur grise par défaut.
  // Le risque propre au lot 2 n'est pas visuel mais musical : si un id ne
  // résolvait pas vers le même demi-ton que l'ancien libellé, tout le morceau
  // serait transposé sans le moindre message d'erreur. On vérifie donc les 12
  // tonalités une à une, et pas seulement la canonisation des chaînes.
  it("aucune transposition : solfège français et notation internationale donnent le même demi-ton", () => {
    const paires: [string, string][] = [
      ["Do", "C"], ["Do#", "C#"], ["Ré", "D"], ["Mi♭", "Eb"], ["Mi", "E"], ["Fa", "F"],
      ["Fa#", "F#"], ["Sol", "G"], ["Sol#", "G#"], ["La", "A"], ["Si♭", "Bb"], ["Si", "B"],
    ];
    for (const [fr, intl] of paires) {
      expect(DEMI_TONS_CLE[fr]).toBeTypeOf("number");
      expect(DEMI_TONS_CLE[intl]).toBe(DEMI_TONS_CLE[fr]);
      // `normaliserCle` (automate cellulaire) passe par le solfège français.
      expect(DEMI_TONS_CLE[normaliserCle(intl)]).toBe(DEMI_TONS_CLE[fr]);
    }
    // Les 12 tonalités sont bien distinctes (aucune collision de mapping).
    expect(new Set(paires.map(([, i]) => DEMI_TONS_CLE[i])).size).toBe(12);
  });

  it("cleCouleur (id, nom français, nom anglais)", () => {
    expect(["vert", "Vert", "green", "Green"].map(cleCouleur)).toEqual(["Vert", "Vert", "Vert", "Vert"]);
    expect(["bleu", "Bleu", "Blue"].map(cleCouleur)).toEqual(["Bleu", "Bleu", "Bleu"]);
    // « aucune » / « (aucune) » / « (none) » ne désignent aucune couleur.
    for (const v of ["aucune", "(aucune)", "(none)", "n'importe quoi"]) {
      expect(cleCouleur(v)).toBeNull();
    }
  });

  it("caractereTimbre", () => {
    expect(["douce", "Douce", "Soft"].map(caractereTimbre)).toEqual(["douce", "douce", "douce"]);
    expect(["brillante", "Brillante", "Bright"].map(caractereTimbre)).toEqual(["brillante", "brillante", "brillante"]);
    expect(["percutante", "Percutante", "Percussive"].map(caractereTimbre)).toEqual(["percutante", "percutante", "percutante"]);
    expect(caractereTimbre("inconnu")).toBe("douce");
  });
});

// plugins/lot-reglages.ts — Les réglages que les boucles collection des trois types partagent.
//
// UN MÊME RÉGLAGE A LE MÊME NOM ET LES MÊMES MOTS SUR LES TROIS TYPES : passer d'un dossier de sons à un
// dossier de MIDI ne demande de rien réapprendre. Ceux dont les mots parlent d'un type (le format, ce
// que contient le dossier lu) restent sur leur fiche.

import { reglagePartage } from "./fiche";
import { REGLAGE_ORDRE } from "./lotGlobal";

/** L'ordre des passes. LU PAR LE PLAN DU LOT (`planifierLot`), et non par l'exécuteur : il est fixé avant la première. */
export const REGLAGE_ORDRE_DES_PASSES = reglagePartage({
  // Le défaut est l'ordre des lots d'avant ce réglage.
  nom: REGLAGE_ORDRE, nomEn: "Order", type: "choix",
  options: ["Alphabétique", "Numérique"], optionsEn: ["Alphabetical", "Numeric"],
  optionIds: ["alphabetique", "numerique"], defaut: "Alphabétique", defautEn: "Alphabetical",
  doc: "L'ordre des passes. « Alphabétique » compare les noms caractère par caractère, et « Piste 10 » passe avant « Piste 2 ». « Numérique » lit les chiffres comme des nombres, et « Piste 2 » passe avant « Piste 10 ».",
  docEn: "The order of the passes. « Alphabetical » compares names character by character, and « Track 10 » comes before « Track 2 ». « Numeric » reads digits as numbers, and « Track 2 » comes before « Track 10 ».",
});

/** Le dossier d'une fin qui écrit un fichier par passe. */
export const REGLAGE_DOSSIER_SORTIE = reglagePartage({
  nom: "Dossier sortie", nomEn: "Output folder", type: "dossier", defaut: "", defautEn: "",
  doc: "Le dossier où chaque résultat est écrit. Il doit différer du dossier d'entrée : à extension identique, chaque fichier écraserait sa propre source, et le lot détruirait ce qu'il traite.",
  docEn: "The folder where each result is written. It must differ from the input folder: at identical extension every file would overwrite its own source, and the batch would destroy what it processes.",
});

export const REGLAGE_SI_EXISTE = reglagePartage({
  nom: "Si le fichier existe", nomEn: "If the file exists", type: "choix",
  options: ["Signaler une erreur", "Écraser"], optionsEn: ["Report an error", "Overwrite"],
  optionIds: ["erreur", "ecraser"], defaut: "Signaler une erreur", defautEn: "Report an error",
  doc: "Ce que fait la passe quand le dossier de sortie contient déjà un fichier de ce nom. « Signaler une erreur » la refuse et passe à la suivante, le fichier existant intact ; « Écraser » le remplace. Un lot relancé sans changer de suffixe réécrit sur ses propres résultats : c'est le cas que ce réglage rend explicite.",
  docEn: "What a pass does when the output folder already contains a file of that name. « Report an error » refuses the pass and moves on, leaving the existing file intact; « Overwrite » replaces it. A batch run again without changing the suffix writes over its own results: that is the case this setting makes explicit.",
});

export const REGLAGE_SUFFIXE = reglagePartage({
  nom: "Suffixe", nomEn: "Suffix", type: "texte", defaut: "", defautEn: "",
  placeholder: "-traite", placeholderEn: "-processed",
  doc: "Ajouté au nom avant l'extension. Sert à distinguer deux passages successifs du même lot dans un même dossier, ou simplement à marquer ce qui a été traité.",
  docEn: "Added to the name before the extension. Useful to tell two successive runs of the same batch apart in one folder, or simply to mark what has been processed.",
});

/** Le dossier d'une fin qui rassemble le lot en un fichier. */
export const REGLAGE_DOSSIER_DU_FICHIER = reglagePartage({
  nom: "Dossier sortie", nomEn: "Output folder", type: "dossier", defaut: "", defautEn: "",
  doc: "Le dossier où le fichier est écrit. Il doit différer du dossier d'entrée, où un lot suivant prendrait le fichier pour une source.",
  docEn: "The folder where the file is written. It must differ from the input folder, where a later batch would take the file for a source.",
});

export const REGLAGE_SI_LE_FICHIER_EXISTE = reglagePartage({
  nom: "Si le fichier existe", nomEn: "If the file exists", type: "choix",
  options: ["Signaler une erreur", "Écraser"], optionsEn: ["Report an error", "Overwrite"],
  optionIds: ["erreur", "ecraser"], defaut: "Signaler une erreur", defautEn: "Report an error",
  doc: "Ce que fait le lot quand le dossier de sortie contient déjà un fichier de ce nom. « Signaler une erreur » le laisse intact et ne joint rien ; « Écraser » le remplace à la fin du lot, et le garde intact jusque-là.",
  docEn: "What the batch does when the output folder already contains a file of that name. « Report an error » leaves it intact and joins nothing; « Overwrite » replaces it at the end of the batch, and keeps it intact until then.",
});

/** Le format où une fin de séquences écrit. */
export const REGLAGE_FORMAT_SEQUENCE = reglagePartage({
  nom: "Format", nomEn: "Format", type: "choix",
  options: ["MIDI", "MusicXML"], optionsEn: ["MIDI", "MusicXML"], optionIds: ["midi", "musicxml"],
  defaut: "MIDI", defautEn: "MIDI",
  doc: "Le format écrit. « MIDI » écrit une piste par voix, chacune sur son canal, sous l'extension .mid ; « MusicXML » écrit une partition, une partie par voix, sous l'extension .musicxml.",
  docEn: "The format written. « MIDI » writes one track per voice, each on its channel, with the .mid extension; « MusicXML » writes a score, one part per voice, with the .musicxml extension.",
});

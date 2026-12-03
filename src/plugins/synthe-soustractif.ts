// plugins/synthe-soustractif.ts — Le nœud « Synthé soustractif » : un fichier MIDI joué par deux
// oscillateurs, un filtre en échelle et leurs enveloppes.
//
// LE PLAN DU SYNTHÉ, décidé par Fabien le 2026-12-02 (notes partagées, `synthe-soustractif-2026-12-02.md`),
// lot 1 : le nœud seul, avec ses gardes. Le rendu est dans `audio/synthe-soustractif.ts`. Les préréglages
// (lot 2) vivront dans le compositeur, et non ici : le nœud garde des réglages libres, chacun agissant.
//
// LES RÉGLAGES QUI CESSENT D'AGIR le disent dans l'inspecteur : ceux du second oscillateur quand le
// mélange ne lui donne rien, l'onde du premier quand il lui donne tout, la largeur d'impulsion sans
// carré, la table et sa position sans table d'onde, l'écart et la largeur de l'unisson à une seule
// voix, l'onde et la vitesse du LFO quand il ne module rien.
//
// LA SALLE (lot 2 du plan du mélangeur MIDI, 2026-12-03) : « Réverbe », « Taille de la salle » et « Durée
// de la réverbe », déclarés par `reglages-de-la-salle.ts`. Sans envoi, le son est celui d'avant au bit près.

import { type NomDeReglage, fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { creerAleatoire } from "../core/hasard";
import { plafonnerCrete } from "../audio/commun";
import { frequenceDeTravail } from "../audio/frequence-de-travail";
import { type ChangementControleur, type NoteMidi, lireMidi } from "../audio/midi";
import { type ReglagesSynthe, rendreSynthe } from "../audio/synthe-soustractif";
import { avecLaSalle } from "../audio/reverbe-de-bus";
import { lireSalle, reglagesDeLaSalle } from "./reglages-de-la-salle";
import type { Onde } from "../audio/synthe-ondes";
import type { OndeLfo } from "../audio/synthe-enveloppes";
import { FAMILLES, type FamilleId } from "../audio/table-onde";
import { FORMES_ONDE_CHOIX, LIBELLES_HERITES_FORMES } from "../audio/timbres";
import { NOTICE_SYNTHE, NOTICE_SYNTHE_EN } from "./synthe-soustractif-notice";

/** Les quatre ondes de la table commune, et la table d'onde, que seuls les oscillateurs offrent. */
const ONDES = {
  options: [...FORMES_ONDE_CHOIX.fr, "Table d'onde"], optionsEn: [...FORMES_ONDE_CHOIX.en, "Wavetable"],
  optionIds: [...FORMES_ONDE_CHOIX.ids, "table"] as string[], optionsHeritees: LIBELLES_HERITES_FORMES,
};
const ONDES_LFO = { options: FORMES_ONDE_CHOIX.fr, optionsEn: FORMES_ONDE_CHOIX.en, optionIds: FORMES_ONDE_CHOIX.ids, optionsHeritees: LIBELLES_HERITES_FORMES };

/** Sans MIDI branché, le synthé joue cette note : un do 3, une seconde et demie, à la vélocité 100. */
const NOTE_SEULE: NoteMidi = { note: 48, velocite: 100, debut: 0, fin: 1.5, canal: 0 };
/** La graine du souffle : un même morceau rend toujours le même bruit, sans réglage de graine. */
const GRAINE_DU_SOUFFLE = 20261202;

/** Les réglages d'un nœud, lus dans ses données comme l'inspecteur les lui passe. */
const reglages = (d: Record<string, unknown>) => (d.parametres ?? {}) as Record<string, unknown>;
const n = (d: Record<string, unknown>, nom: string, defaut: number) => { const v = Number(reglages(d)[nom] ?? defaut); return Number.isFinite(v) ? v : defaut; };
/** L'onde d'un oscillateur, son identifiant, qu'elle soit écrite par lui ou par un libellé dans l'une des deux langues. */
const onde = (d: Record<string, unknown>, nom: "Onde 1" | "Onde 2", defaut: string) => {
  const v = String(reglages(d)[nom] ?? defaut);
  const i = [ONDES.optionIds, ONDES.options, ONDES.optionsEn].map((l) => l.indexOf(v)).find((k) => k >= 0);
  return i === undefined ? v : ONDES.optionIds[i];
};
const avecCarre = (d: Record<string, unknown>) => onde(d, "Onde 1", "sawtooth") === "square" || onde(d, "Onde 2", "square") === "square";
const avecTable = (d: Record<string, unknown>) => onde(d, "Onde 1", "sawtooth") === "table" || onde(d, "Onde 2", "square") === "table";
const sansSecond = (d: Record<string, unknown>) => n(d, "Mélange", 30) <= 0;
const sansPremier = (d: Record<string, unknown>) => n(d, "Mélange", 30) >= 100;
const uneVoix = (d: Record<string, unknown>) => n(d, "Unisson", 1) <= 1;
const lfoMuet = (d: Record<string, unknown>) => n(d, "LFO vers la hauteur", 0) <= 0 && n(d, "LFO vers la coupure", 0) <= 0;

const RAISONS = {
  second: ["« Mélange » vaut 0 % : le second oscillateur ne s'entend pas.", "« Mix » is 0 %: the second oscillator is not heard."],
  premier: ["« Mélange » vaut 100 % : le premier oscillateur ne s'entend pas.", "« Mix » is 100 %: the first oscillator is not heard."],
  carre: ["Aucune des deux ondes n'est « Carré ».", "Neither wave is « Square »."],
  table: ["Aucune des deux ondes n'est « Table d'onde ».", "Neither wave is « Wavetable »."],
  unisson: ["« Unisson » vaut 1 : une seule voix par note.", "« Unison » is 1: a single voice per note."],
  lfo: ["« LFO vers la hauteur » et « LFO vers la coupure » valent 0 : le LFO ne module rien.", "« LFO to pitch » and « LFO to cutoff » are 0: the LFO modulates nothing."],
} as const;
const inerte = (quand: (d: Record<string, unknown>) => boolean, raison: keyof typeof RAISONS) =>
  ({ inerte: quand, inerteRaison: RAISONS[raison][0], inerteRaisonEn: RAISONS[raison][1] });

export const fiches = ([
  fiche({
    id: "synthe-soustractif", nomDicte: "synthétiseur à filtre", nom: "Synthé soustractif", nomEn: "Subtractive Synth",
    univers: "Entrées", famille: "Génération",
    resume: "Joue un fichier MIDI par deux oscillateurs, un filtre en échelle et leurs enveloppes.",
    resumeEn: "Plays a MIDI file through two oscillators, a ladder filter and their envelopes.",
    notice: NOTICE_SYNTHE, noticeEn: NOTICE_SYNTHE_EN,
    entrees: [{ nom: "MIDI", type: "midi", requis: false }],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Onde 1", nomEn: "Wave 1", type: "choix", ...ONDES, defaut: "Dent de scie", defautEn: "Sawtooth",
        doc: "L'onde du premier oscillateur.", docEn: "The wave of the first oscillator.", ...inerte(sansPremier, "premier") },
      { nom: "Onde 2", nomEn: "Wave 2", type: "choix", ...ONDES, defaut: "Carré", defautEn: "Square",
        doc: "L'onde du second oscillateur.", docEn: "The wave of the second oscillator.", ...inerte(sansSecond, "second") },
      { nom: "Largeur d'impulsion", nomEn: "Pulse width", plage: [5, 95], pas: 1, defaut: 30, unite: "%",
        doc: "La part de la période où le carré est haut, lue quand « Onde 1 » ou « Onde 2 » est « Carré ».", docEn: "The part of the period the square is high, read when « Wave 1 » or « Wave 2 » is « Square ».", ...inerte((d) => !avecCarre(d), "carre") },
      { nom: "Table", nomEn: "Table", type: "choix", options: FAMILLES.map((f) => f.fr), optionsEn: FAMILLES.map((f) => f.en),
        optionIds: FAMILLES.map((f) => f.id), defaut: FAMILLES[0].fr, defautEn: FAMILLES[0].en,
        doc: "La famille de cycles lue quand « Onde 1 » ou « Onde 2 » est « Table d'onde ».", docEn: "The family of cycles read when « Wave 1 » or « Wave 2 » is « Wavetable ».", ...inerte((d) => !avecTable(d), "table") },
      { nom: "Position dans la table", nomEn: "Table position", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
        doc: "Le cycle lu dans la famille, du premier au dernier, quand « Onde 1 » ou « Onde 2 » est « Table d'onde ».", docEn: "The cycle read in the family, from first to last, when « Wave 1 » or « Wave 2 » is « Wavetable ».", ...inerte((d) => !avecTable(d), "table") },
      { nom: "Octave 2", nomEn: "Octave 2", plage: [-2, 2], pas: 1, defaut: 0, unite: " oct",
        doc: "L'octave du second oscillateur.", docEn: "The octave of the second oscillator.", ...inerte(sansSecond, "second") },
      { nom: "Désaccord 2", nomEn: "Detune 2", plage: [-100, 100], pas: 1, defaut: 7, unite: " cents",
        doc: "Le désaccord du second oscillateur.", docEn: "The detune of the second oscillator.", ...inerte(sansSecond, "second") },
      { nom: "Mélange", nomEn: "Mix", plage: [0, 100], pas: 1, defaut: 30, unite: "%",
        doc: "La part du second oscillateur : à 0 %, le premier seul ; à 100 %, le second seul.", docEn: "The share of the second oscillator: at 0 %, the first alone; at 100 %, the second alone." },
      { nom: "Bruit", nomEn: "Noise", plage: [0, 100], pas: 1, defaut: 0, unite: "%",
        doc: "Le bruit blanc ajouté aux oscillateurs.", docEn: "The white noise added to the oscillators." },
      { nom: "Unisson", nomEn: "Unison", plage: [1, 7], pas: 1, defaut: 1,
        doc: "Le nombre de voix désaccordées par note.", docEn: "The number of detuned voices per note." },
      { nom: "Désaccord de l'unisson", nomEn: "Unison detune", plage: [0, 100], pas: 1, defaut: 20, unite: " cents",
        doc: "L'écart entre la voix d'unisson la plus grave et la plus aiguë ; sans effet quand « Unisson » vaut 1.", docEn: "The gap between the lowest and the highest unison voice; no effect when « Unison » is 1.", ...inerte(uneVoix, "unisson") },
      { nom: "Largeur", nomEn: "Width", plage: [0, 100], pas: 1, defaut: 60, unite: "%",
        doc: "L'étalement des voix d'unisson de la gauche à la droite ; sans effet quand « Unisson » vaut 1.", docEn: "The spread of the unison voices from left to right; no effect when « Unison » is 1.", ...inerte(uneVoix, "unisson") },
      { nom: "Coupure", nomEn: "Cutoff", plage: [20, 20000], pas: 1, defaut: 2000, unite: " Hz",
        doc: "La fréquence propre de chaque étage du filtre.", docEn: "The natural frequency of each stage of the filter." },
      { nom: "Résonance", nomEn: "Resonance", plage: [0, 100], pas: 1, defaut: 20, unite: "%",
        doc: "Le retour de la sortie sur l'entrée du filtre : à 100 %, il siffle de lui-même à la coupure.", docEn: "The feedback of the filter's output to its input: at 100 %, it whistles by itself at the cutoff." },
      { nom: "Pente", nomEn: "Slope", type: "choix", options: ["24 dB par octave", "12 dB par octave"], optionsEn: ["24 dB per octave", "12 dB per octave"],
        optionIds: ["24", "12"], defaut: "24 dB par octave", defautEn: "24 dB per octave",
        doc: "La sortie du filtre : après ses quatre étages, ou après les deux premiers.", docEn: "The filter's output: after its four stages, or after the first two." },
      { nom: "Suivi du clavier", nomEn: "Key tracking", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
        doc: "À 100 %, la coupure monte d'une octave par octave au-dessus du do central.", docEn: "At 100 %, the cutoff rises one octave per octave above middle C." },
      { nom: "Enveloppe du filtre", nomEn: "Filter envelope", plage: [-8, 8], pas: 0.1, defaut: 2, unite: " oct",
        doc: "Ce que l'enveloppe du filtre ajoute à la coupure à son sommet.", docEn: "What the filter envelope adds to the cutoff at its peak." },
      { nom: "Attaque du filtre", nomEn: "Filter attack", plage: [0, 10], pas: 0.001, defaut: 0.01, unite: " s",
        doc: "La montée de l'enveloppe du filtre.", docEn: "The rise of the filter envelope." },
      { nom: "Déclin du filtre", nomEn: "Filter decay", plage: [0, 10], pas: 0.001, defaut: 0.6, unite: " s",
        doc: "La descente vers le maintien, jusqu'à 60 dB de lui.", docEn: "The fall to the sustain, down to 60 dB from it." },
      { nom: "Maintien du filtre", nomEn: "Filter sustain", plage: [0, 100], pas: 1, defaut: 30, unite: "%",
        doc: "Le niveau tenu tant que la note dure.", docEn: "The level held while the note lasts." },
      { nom: "Relâchement du filtre", nomEn: "Filter release", plage: [0, 10], pas: 0.001, defaut: 0.4, unite: " s",
        doc: "La descente après la fin de la note, jusqu'à 60 dB.", docEn: "The fall after the end of the note, down to 60 dB." },
      { nom: "Attaque", nomEn: "Attack", plage: [0, 10], pas: 0.001, defaut: 0.005, unite: " s",
        doc: "La montée du volume au début de la note.", docEn: "The rise of the volume at the start of the note." },
      { nom: "Déclin", nomEn: "Decay", plage: [0, 10], pas: 0.001, defaut: 0.4, unite: " s",
        doc: "La descente vers le maintien, jusqu'à 60 dB de lui.", docEn: "The fall to the sustain, down to 60 dB from it." },
      { nom: "Maintien", nomEn: "Sustain", plage: [0, 100], pas: 1, defaut: 70, unite: "%",
        doc: "Le volume tenu tant que la note dure.", docEn: "The volume held while the note lasts." },
      { nom: "Relâchement", nomEn: "Release", plage: [0, 10], pas: 0.001, defaut: 0.4, unite: " s",
        doc: "La descente après la fin de la note, jusqu'à 60 dB.", docEn: "The fall after the end of the note, down to 60 dB." },
      { nom: "Vélocité vers le volume", nomEn: "Velocity to volume", plage: [0, 100], pas: 1, defaut: 60, unite: "%",
        doc: "La part du volume que la vélocité commande.", docEn: "The part of the volume the velocity drives." },
      { nom: "Vélocité vers le filtre", nomEn: "Velocity to filter", plage: [0, 100], pas: 1, defaut: 40, unite: "%",
        doc: "La part de l'enveloppe du filtre que la vélocité commande.", docEn: "The part of the filter envelope the velocity drives." },
      { nom: "Onde du LFO", nomEn: "LFO wave", type: "choix", ...ONDES_LFO, defaut: "Sinus", defautEn: "Sine",
        doc: "L'onde de l'oscillateur lent ; sans effet quand « LFO vers la hauteur » et « LFO vers la coupure » valent 0.", docEn: "The wave of the slow oscillator; no effect when « LFO to pitch » and « LFO to cutoff » are 0.", ...inerte(lfoMuet, "lfo") },
      { nom: "Vitesse du LFO", nomEn: "LFO rate", plage: [0.05, 20], pas: 0.01, defaut: 5, unite: " Hz",
        doc: "La fréquence de l'oscillateur lent ; sans effet quand « LFO vers la hauteur » et « LFO vers la coupure » valent 0.", docEn: "The frequency of the slow oscillator; no effect when « LFO to pitch » and « LFO to cutoff » are 0.", ...inerte(lfoMuet, "lfo") },
      { nom: "LFO vers la hauteur", nomEn: "LFO to pitch", plage: [0, 1200], pas: 1, defaut: 0, unite: " cents",
        doc: "L'écart de hauteur que le LFO donne, de part et d'autre de la note.", docEn: "The pitch deviation the LFO gives, on either side of the note." },
      { nom: "LFO vers la coupure", nomEn: "LFO to cutoff", plage: [0, 4], pas: 0.01, defaut: 0, unite: " oct",
        doc: "L'écart de coupure que le LFO donne, de part et d'autre.", docEn: "The cutoff deviation the LFO gives, on either side." },
      { nom: "Volume", nomEn: "Volume", plage: [0, 100], pas: 1, defaut: 70, unite: "%",
        doc: "Le niveau de sortie.", docEn: "The output level." },
      ...reglagesDeLaSalle({
        doc: "L'envoi de chaque canal vers la salle, au départ du fichier. Un contrôleur 91 du fichier le remplace sur son canal, à son instant. À 0 %, seuls les canaux qui reçoivent un contrôleur 91 sonnent dans la salle.",
        docEn: "The send of each channel to the room, from the start of the file. A controller 91 in the file replaces it on its channel, from its instant. At 0 %, only channels that receive a controller 91 sound in the room.",
      }),
    ],
    async executer(ctx) {
      const en = langueCourante() === "en";
      const fichier = ctx.entree(0);
      let notes: NoteMidi[] = [NOTE_SEULE];
      let controleurs = new Map<number, ChangementControleur[]>();
      if (fichier instanceof File) {
        const lu = await lireMidi(fichier);
        notes = lu.notes;
        controleurs = lu.controleurs;
      }
      const jouees = notes.filter((x) => x.canal !== 9);
      if (jouees.length === 0) {
        return { valeurs: [null], erreur: true, message: en ? "the MIDI file has no note outside channel 10" : "le fichier MIDI n'a aucune note hors du canal 10" };
      }
      const texte = (nom: NomDeReglage<typeof ctx>, defaut: string) => ctx.paramTexte(nom, defaut);
      const p = (nom: NomDeReglage<typeof ctx>, defaut: number) => ctx.paramNombre(nom, defaut);
      const sr = frequenceDeTravail();
      const reglagesDuSon: ReglagesSynthe = {
        onde1: texte("Onde 1", "sawtooth") as Onde, onde2: texte("Onde 2", "square") as Onde,
        largeurImpulsion: p("Largeur d'impulsion", 30) / 100, famille: texte("Table", FAMILLES[0].id) as FamilleId,
        position: p("Position dans la table", 50) / 100, octave2: Math.round(p("Octave 2", 0)), desaccord2: p("Désaccord 2", 7),
        melange: p("Mélange", 30) / 100, bruit: p("Bruit", 0) / 100,
        unisson: Math.round(p("Unisson", 1)), desaccordUnisson: p("Désaccord de l'unisson", 20), largeur: p("Largeur", 60) / 100,
        coupure: p("Coupure", 2000), resonance: p("Résonance", 20) / 100, pente: texte("Pente", "24") === "12" ? 12 : 24,
        suivi: p("Suivi du clavier", 50) / 100, quantite: p("Enveloppe du filtre", 2),
        enveloppeFiltre: { attaque: p("Attaque du filtre", 0.01), declin: p("Déclin du filtre", 0.6), maintien: p("Maintien du filtre", 30) / 100, relachement: p("Relâchement du filtre", 0.4) },
        enveloppeVolume: { attaque: p("Attaque", 0.005), declin: p("Déclin", 0.4), maintien: p("Maintien", 70) / 100, relachement: p("Relâchement", 0.4) },
        velociteVolume: p("Vélocité vers le volume", 60) / 100, velociteFiltre: p("Vélocité vers le filtre", 40) / 100,
        lfoOnde: texte("Onde du LFO", "sine") as OndeLfo, lfoVitesse: p("Vitesse du LFO", 5),
        lfoHauteur: p("LFO vers la hauteur", 0), lfoCoupure: p("LFO vers la coupure", 0), volume: p("Volume", 70) / 100,
      };
      const rendre = (n: readonly NoteMidi[]) => rendreSynthe(n, controleurs, reglagesDuSon, sr, creerAleatoire(GRAINE_DU_SOUFFLE));
      const { gauche, droite } = avecLaSalle(rendre(jouees), jouees.map((x) => x.canal), lireSalle(ctx), sr, controleurs,
        (canal) => rendre(jouees.filter((x) => x.canal === canal)));
      const sortie = new AudioBuffer({ numberOfChannels: 2, length: gauche.length, sampleRate: sr });
      sortie.getChannelData(0).set(gauche);
      sortie.getChannelData(1).set(droite);
      plafonnerCrete(sortie);
      const secondes = (sortie.length / sr).toFixed(1);
      return { valeurs: [sortie], message: `${jouees.length} notes · ${secondes} s` };
    },
  }),
] as FicheAudio[]).map(avecDoc);

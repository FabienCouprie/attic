// plugins/batterie-synthetisee.ts — Le nœud « Batterie synthétisée » : le canal 10 d'un fichier MIDI joué
// par des frappes calculées, à la façon des boîtes à rythmes analogiques.
//
// LE PLAN DE LA BATTERIE SYNTHÉTISÉE, décidé par Fabien le 2026-12-03 en huit points (notes partagées,
// `batterie-synthetisee-2026-12-03.md`), lot 1 : le nœud seul, avec ses gardes. Les frappes sont dans
// `audio/batterie-frappes.ts`, le rendu du morceau dans `audio/batterie-synthetisee.ts`. Les préréglages
// « 808 » et « 909 » (lot 2) vivront dans le compositeur, et non ici : le nœud garde des réglages libres.
//
// VINGT-SEPT RÉGLAGES (décisions 3 et 5) : sept groupes à niveau, accord et déclin ; le glissement et le
// clic de la grosse caisse, le timbre de la caisse claire ; la largeur du kit, la vélocité, le volume.
//
// LA SALLE (lot 2 du plan du mélangeur MIDI, 2026-12-03) ajoute trois réglages, « Réverbe », « Taille de
// la salle » et « Durée de la réverbe », déclarés par `reglages-de-la-salle.ts`. Ils ne sont pas du kit :
// les préréglages « 808 » et « 909 » ne les écrivent pas. Sans envoi, le son est celui d'avant au bit près.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import type { ParametreDef } from "../core/types";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { creerAleatoire } from "../core/hasard";
import { frequenceDeTravail } from "../audio/frequence-de-travail";
import { type ChangementControleur, type NoteMidi, lireMidi } from "../audio/midi";
import { DECLINS, GROUPES, type Groupe } from "../audio/batterie-frappes";
import { CANAL_BATTERIE, rendreBatterie } from "../audio/batterie-synthetisee";
import { avecLaSalle } from "../audio/reverbe-de-bus";
import { SouffleDeRendu } from "../audio/souffle-de-rendu";
import { enTamponPlafonne } from "./instruments-communs";
import { lireSalle, reglagesDeLaSalle } from "./reglages-de-la-salle";
import { renduCooperatif } from "./rendu-cooperatif";
import { NOTICE_BATTERIE, NOTICE_BATTERIE_EN } from "./batterie-synthetisee-notice";

/** Les groupes, comme les noms des réglages les disent. LITTÉRAUX : `fiche()` déduit les noms de réglage d'eux. */
const DE = {
  grosseCaisse: "de la grosse caisse", caisseClaire: "de la caisse claire", clap: "du clap", toms: "des toms",
  charleys: "des charleys", cymbales: "des cymbales", percussions: "des percussions",
} as const satisfies Record<Groupe, string>;
const EN: Readonly<Record<Groupe, string>> = {
  grosseCaisse: "Kick", caisseClaire: "Snare", clap: "Clap", toms: "Tom", charleys: "Hi-hat", cymbales: "Cymbal", percussions: "Percussion",
};
/** La frappe principale de chaque groupe, celle dont « Déclin » donne le temps. */
const PRINCIPALE: Readonly<Record<Groupe, readonly [string, string]>> = {
  grosseCaisse: ["la grosse caisse 36", "kick 36"], caisseClaire: ["la caisse claire 38", "snare 38"], clap: ["le clap 39", "clap 39"],
  toms: ["le tom bas 45", "low tom 45"], charleys: ["le charley fermé 42", "closed hi-hat 42"], cymbales: ["le crash 49", "crash 49"],
  percussions: ["le tambourin 54", "tambourine 54"],
};
/** Les bornes du déclin de chaque groupe, en secondes. */
const BORNES: Readonly<Record<Groupe, readonly [number, number]>> = {
  grosseCaisse: [0.05, 3], caisseClaire: [0.03, 2], clap: [0.03, 2], toms: [0.05, 3], charleys: [0.01, 1], cymbales: [0.2, 8], percussions: [0.03, 2],
};

type De = (typeof DE)[Groupe];
/** Les noms des vingt-sept réglages, littéraux. */
export type NomReglage = `${"Niveau" | "Accord" | "Déclin"} ${De}` | "Glissement de la grosse caisse" | "Clic de la grosse caisse"
  | "Timbre de la caisse claire" | "Largeur du kit" | "Vélocité vers le volume" | "Volume";

/** Les trois réglages d'un groupe, puis ceux qui lui sont propres. */
function reglagesDuGroupe(g: Groupe): (ParametreDef & { nom: NomReglage })[] {
  const de = DE[g], en = EN[g], [principale, principaleEn] = PRINCIPALE[g];
  const propres: (ParametreDef & { nom: NomReglage })[] = g === "grosseCaisse" ? [
    { nom: "Glissement de la grosse caisse", nomEn: "Kick sweep", plage: [0, 4], pas: 0.1, defaut: 1.5, unite: " oct",
      doc: "De combien la hauteur de la grosse caisse part au-dessus de sa hauteur finale, en octaves ; elle la rejoint en quelques centièmes de seconde.",
      docEn: "How far the kick's pitch starts above its final pitch, in octaves; it reaches it within a few hundredths of a second." },
    { nom: "Clic de la grosse caisse", nomEn: "Kick click", plage: [0, 100], pas: 1, defaut: 40, unite: "%",
      doc: "La force du bruit bref de l'attaque de la grosse caisse.", docEn: "The strength of the short noise of the kick's attack." },
  ] : g === "caisseClaire" ? [
    { nom: "Timbre de la caisse claire", nomEn: "Snare tone", plage: [0, 100], pas: 1, defaut: 55, unite: "%",
      doc: "La part du bruit dans la caisse claire, contre celle de ses deux sinus : à 0 %, les sinus seuls ; à 100 %, le bruit seul.",
      docEn: "The share of noise in the snare, against that of its two sines: at 0 %, the sines alone; at 100 %, the noise alone." },
  ] : [];
  return [
    { nom: `Niveau ${de}`, nomEn: `${en} level`, plage: [0, 100], pas: 1, defaut: 80, unite: "%",
      doc: `La force des frappes ${de}.`, docEn: `The strength of the ${en.toLowerCase()} hits.` },
    { nom: `Accord ${de}`, nomEn: `${en} tune`, plage: [-12, 12], pas: 1, defaut: 0, unite: " ½-ton", uniteEn: " st",
      doc: `Décale les frappes ${de} en demi-tons : la hauteur de leurs sinus et de leurs carrés, la couleur de leurs bruits.`,
      docEn: `Shifts the ${en.toLowerCase()} hits in semitones: the pitch of their sines and squares, the colour of their noises.` },
    { nom: `Déclin ${de}`, nomEn: `${en} decay`, plage: [...BORNES[g]], pas: 0.01, defaut: DECLINS[g], unite: " s",
      doc: `Le temps où ${principale} perd 60 dB, en secondes ; les autres frappes du groupe en gardent la proportion.`,
      docEn: `The time ${principaleEn} takes to lose 60 dB, in seconds; the other hits of the group keep its proportion.` },
    ...propres,
  ];
}

/** Sans MIDI branché : deux mesures à 120 battements par minute, où chaque groupe frappe au moins une fois. */
const coup = (note: number, debut: number, velocite: number): NoteMidi => ({ note, velocite, debut, fin: debut + 0.1, canal: CANAL_BATTERIE });
const DEUX_MESURES: NoteMidi[] = [
  coup(36, 0, 127), coup(36, 1, 100), coup(38, 0.5, 100), coup(38, 1.5, 100), coup(39, 1.5, 90),
  ...[0, 0.25, 0.5, 0.75, 1, 1.25, 1.5].map((t) => coup(42, t, 90)), coup(46, 1.75, 90),
  coup(49, 2, 110), coup(36, 2, 127), coup(42, 2.25, 90), coup(38, 2.5, 100), coup(56, 2.5, 90), coup(42, 2.75, 90),
  coup(50, 3, 100), coup(47, 3.25, 100), coup(43, 3.5, 100), coup(41, 3.75, 110),
];
/** La graine du bruit : un même morceau rend toujours le même son, sans réglage de graine. */
const GRAINE_DU_BRUIT = 20261203;

export const fiches = ([
  fiche({
    id: "batterie-synthetisee", nom: "Batterie synthétisée", nomEn: "Synthesized Drums",
    univers: "Entrées", famille: "Génération",
    resume: "Joue le canal 10 d'un fichier MIDI par des frappes calculées, à la façon des boîtes à rythmes analogiques.",
    resumeEn: "Plays channel 10 of a MIDI file with computed hits, in the manner of analogue drum machines.",
    notice: NOTICE_BATTERIE, noticeEn: NOTICE_BATTERIE_EN,
    entrees: [{ nom: "MIDI", type: "midi", requis: false }],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      ...GROUPES.flatMap(reglagesDuGroupe),
      { nom: "Largeur du kit" as const, nomEn: "Kit width", plage: [0, 100], pas: 1, defaut: 60, unite: "%",
        doc: "L'écart des frappes autour du centre, dans un kit vu du public : à 0 %, tout le kit est au centre.",
        docEn: "The spread of the hits around the centre, in a kit seen from the audience: at 0 %, the whole kit is in the centre." },
      { nom: "Vélocité vers le volume" as const, nomEn: "Velocity to volume", plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "La part de la loi de vélocité du SoundFont qui s'applique : à 100 %, les mêmes décibels qu'au SoundFont ; à 0 %, la vélocité n'y change rien.",
        docEn: "The share of the SoundFont's velocity law that applies: at 100 %, the same decibels as in the SoundFont; at 0 %, the velocity changes nothing." },
      { nom: "Volume" as const, nomEn: "Volume", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Le niveau de sortie.", docEn: "The output level." },
      ...reglagesDeLaSalle({
        doc: "L'envoi du canal 10 vers la salle, au départ du fichier. Un contrôleur 91 du canal 10 le remplace, à son instant. À 0 %, le kit ne sonne dans la salle que s'il reçoit un contrôleur 91.",
        docEn: "The send of channel 10 to the room, from the start of the file. A controller 91 on channel 10 replaces it, from its instant. At 0 %, the kit sounds in the room only if it receives a controller 91.",
      }),
    ],
    async executer(ctx) {
      const en = langueCourante() === "en";
      const fichier = ctx.entree(0);
      let notes: NoteMidi[] = DEUX_MESURES;
      let controleurs = new Map<number, ChangementControleur[]>();
      if (fichier instanceof File) {
        const lu = await lireMidi(fichier);
        notes = lu.notes;
        controleurs = lu.controleurs;
      }
      if (!notes.some((n) => n.canal === CANAL_BATTERIE)) {
        return { valeurs: [null], erreur: true, message: en ? "the MIDI file has no note on channel 10" : "le fichier MIDI n'a aucune note sur le canal 10" };
      }
      const p = (nom: NomReglage, defaut: number) => ctx.paramNombre(nom, defaut);
      const groupes = Object.fromEntries(GROUPES.map((g) => [g, {
        niveau: p(`Niveau ${DE[g]}`, 80) / 100, accord: p(`Accord ${DE[g]}`, 0), declin: p(`Déclin ${DE[g]}`, DECLINS[g]),
      }])) as Record<Groupe, { niveau: number; accord: number; declin: number }>;
      const sr = frequenceDeTravail();
      const cooperatif = renduCooperatif(ctx), souffle = new SouffleDeRendu(cooperatif);
      const rendu = await rendreBatterie(notes, controleurs, {
        groupes, glissement: p("Glissement de la grosse caisse", 1.5), clic: p("Clic de la grosse caisse", 40) / 100,
        timbre: p("Timbre de la caisse claire", 55) / 100, largeur: p("Largeur du kit", 60) / 100,
        velocite: p("Vélocité vers le volume", 100) / 100, volume: p("Volume", 80) / 100,
      }, sr, creerAleatoire(GRAINE_DU_BRUIT), souffle, cooperatif.progres);
      if (rendu.jouees === 0) {
        return { valeurs: [null], erreur: true, message: en ? "no channel 10 note is a hit from 35 to 81" : "aucune note du canal 10 n'est une frappe de 35 à 81" };
      }
      // LE SEUL CANAL JOUÉ EST LE 10 : son rendu entre tel quel dans la salle.
      const dansLaSalle = await avecLaSalle(rendu, [CANAL_BATTERIE], lireSalle(ctx), sr, controleurs, async () => rendu, souffle);
      const sortie = await enTamponPlafonne(dansLaSalle, sr, souffle);
      const secondes = (sortie.length / sr).toFixed(1);
      const hors = rendu.horsDuKit;
      const message = en ? `${rendu.jouees} hits · ${secondes} s${hors ? ` · ${hors} notes outside 35 to 81` : ""}`
        : `${rendu.jouees} coups · ${secondes} s${hors ? ` · ${hors} notes hors de 35 à 81` : ""}`;
      return { valeurs: [sortie], message };
    },
  }),
] as FicheAudio[]).map(avecDoc);

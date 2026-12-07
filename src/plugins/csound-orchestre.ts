// plugins/csound-orchestre.ts — Cocher des instruments, obtenir un orchestre.
//
// La composition est dans `audio/csound-orchestre.ts`, testée : numérotation, tables partagées par
// `ftgen`, et un seul nombre de canaux pour tout le monde. Ce fichier n'est que la prise, et la vue du
// nœud offre la liste à cocher — l'inspecteur n'ayant pas de type « choix multiple », le réglage est
// un texte, ce qui le laisse lisible, sérialisable et modifiable à la main.

import { fiche } from "./fiche";
import { canauxDe, choixMonoStereo } from "../audio/mono-stereo";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire, langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import {
  INSTRUMENTS_ORCHESTRE, analyserListeInstruments, construireOrchestre, rapportOrchestreLisible,
} from "../audio/csound-orchestre";

/** Les deux premiers de la liste : un orchestre qui sonne dès qu'on pose le nœud. */
const DEFAUT = "wgbow,foscil";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "orchestre-csound", nomDicte: "orchestre programmé", nomDicteEn: "c sound orchestra", nom: "Orchestre Csound", nomEn: "Csound Orchestra",
    univers: "Autres", famille: "Csound wrapper",
    resume: "Compose un orchestre Csound en cochant plusieurs instruments, et rend une partition d'essai jouable qui les fait sonner chacun à son tour.",
    resumeEn: "Composes a Csound orchestra by ticking several instruments, and outputs a playable test score that sounds each one in turn.",
    entrees: [],
    sorties: [
      { nom: "Orchestre", nomEn: "Orchestra", type: "texte" },
      // Ce port EST une partition : branché sur l'entrée Partition du nœud Csound, il fait sonner
      // les instruments cochés l'un après l'autre. Il portait le nom de « Rapport » et ne faisait
      // que répéter, en plus long, ce que le message du nœud dit déjà.
      { nom: "Partition d'essai", nomEn: "Test score", type: "texte" },
    ],
    parametres: [
      { nom: "Instruments", nomEn: "Instruments", type: "texte", defaut: DEFAUT, defautEn: DEFAUT,
        doc: "Les instruments retenus, par leurs identifiants séparés par des virgules. La liste à cocher du composant écrit ce champ, et l'ordre y décide des numéros : le premier coché devient `instr 1`, le second `instr 2`. Un identifiant inconnu fait refuser l'orchestre, et le message le nomme avec la liste des identifiants. Un doublon est ignoré, et le message le dit : deux fois le même instrument donnerait deux numéros au même son.",
        docEn: "The chosen instruments, by their identifiers separated by commas. The node's tick list writes this field, and the order there decides the numbers: the first ticked becomes `instr 1`, the second `instr 2`. An unknown identifier makes the orchestra refused, and the message names it along with the list of identifiers. A duplicate is ignored, and the message says so: the same instrument twice would give two numbers to one sound." },
      { nom: "Canaux", nomEn: "Channels", type: "choix",
        ...choixMonoStereo(),
        defaut: "Mono", defautEn: "Mono",
        doc: "Comment tous les instruments écrivent leur sortie, `out` en mono, `outs` en stéréo. Ce réglage doit être le même que celui du composant Csound : un orchestre stéréo rendu par un composant réglé en mono perd un canal sur deux, et l'inverse rend un silence. Le message du composant rappelle lequel poser.",
        docEn: "How every instrument writes its output, `out` in mono, `outs` in stereo. This must match the Csound node's setting: a stereo orchestra rendered by a node set to mono loses every other channel, and the reverse renders silence. The node's message states which one to set." },
      { nom: "Premier instrument", nomEn: "First instrument", type: "nombre", plage: [1, 90], pas: 1, defaut: 1,
        doc: "Numéro du premier `instr`. À laisser à 1 sauf si l'orchestre est assemblé avec un autre : « Partition Csound » numérote aussi à partir de 1, et les deux doivent coïncider.",
        docEn: "Number of the first `instr`. Leave it at 1 unless the orchestra is assembled with another: « Csound Score » also numbers from 1, and the two must agree." },
      { nom: "Niveau", nomEn: "Level", type: "curseur", plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "Niveau appliqué à tous les instruments, en plus du gain propre à chacun. Ces gains viennent de la mesure : les opcodes de Csound ne partagent aucune convention d'amplitude, pour une amplitude demandée de 0,6, les crêtes mesurées allaient de 0,10 pour la résonance modale à 0,95 pour la corde frottée, qui touchait le limiteur.",
        docEn: "Level applied to every instrument, on top of each one's own gain. Those gains come from measurement: Csound's opcodes share no amplitude convention, for a requested amplitude of 0.6, measured peaks ranged from 0.10 for the modal resonance to 0.95 for the bowed string, which hit the limiter." },
    ],
    async executer(ctx) {
      const en = langueCourante() === "en";
      // UN IDENTIFIANT INCONNU FAIT REFUSER L'ORCHESTRE, et le message le nomme avec ceux qui existent ;
      // une liste vide est refusée en erreur. Revue des notations en texte, 2026-11-22.
      const lu = analyserListeInstruments(ctx.paramTexte("Instruments", DEFAUT));
      if ("inconnu" in lu) {
        return {
          valeurs: [null, null], erreur: true,
          message: traduire("msg.csound.orchestreInconnu_var_0_var_1", lu.inconnu, INSTRUMENTS_ORCHESTRE.map((i) => i.id).join(", ")),
        };
      }
      if (lu.ids.length === 0) {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.csound.orchestreVide") };
      }
      const canaux = canauxDe(ctx.paramTexte("Canaux", "mono"));
      const { texte, rapport } = construireOrchestre(lu.ids, {
        canaux,
        base: Math.round(ctx.paramNombre("Premier instrument", 1)),
        niveau: ctx.paramNombre("Niveau", 100) / 100,
        en,
      });
      return {
        valeurs: [texte, rapportOrchestreLisible(rapport, en)],
        message: traduire("msg.csound.orchestreFait",
          String(rapport.instruments.length),
          canaux === 2 ? (en ? "stereo" : "stéréo") : "mono",
          rapport.instruments.map((i) => `i${i.numero} ${i.id}`).join(", "))
          + (lu.doublons.length > 0 ? ` · ${traduire("msg.csound.orchestreDoublons_var_0", lu.doublons.join(", "))}` : ""),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

export { INSTRUMENTS_ORCHESTRE };

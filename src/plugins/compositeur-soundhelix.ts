// plugins/compositeur-soundhelix.ts — La fiche de « Composer à la SoundHelix » : un style et des
// réglages voix par voix, et le graphe SoundHelix qu'ils décrivent, posé sur le canevas.
//
// LOT L2 DU PLAN DU 2026-11-29 (« Composer par styles »). Décisions de Fabien du même jour : le nœud à
// phrase sort, et celui-ci le remplace sous le même identifiant et le même nom (1) ; huit voix à rôle
// fixe, chacune pouvant être absente (2), quatre réglages par voix (3), onze réglages globaux (4, 5),
// huit modes (6), une graine de défaut 0 (7). Au rang 0, une entrée « Style » en texte remplace
// « Prompt », pour que « Son 1 » à « Son 3 » gardent leurs rangs et leurs câbles.
//
// LE CALCUL EST AILLEURS, et pur : `audio/compositeur-dimensions.ts` traduit les réglages, le style lu
// dans `audio/styles-soundhelix/` ; `compositeur-graphe.ts` bâtit le graphe, `compositeur-ecriture.ts`
// en fait la demande au moteur, `compositeur-compte-rendu.ts` la Lecture et le message. Les réglages
// et leurs listes sont dans `compositeur-reglages.ts`.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { avecDoc } from "./notices";
import { hasardDuNoeud } from "../core";
import { langueCourante, valeurCanoniqueChoix } from "../i18n";
import { composer } from "../audio/compositeur-dimensions";
import { batirGraphe } from "../audio/compositeur-graphe";
import { versDemande } from "../audio/compositeur-ecriture";
import { ecrireLecture, messageDeLecture } from "../audio/compositeur-compte-rendu";
import { STYLES } from "../audio/compositeur-styles";
import { lireReglages, parametresDuCompositeur, styleNomme } from "./compositeur-reglages";

// Import DYNAMIQUE du registre, comme `prompt-graphe.ts` : `audio/adaptateur` importe `plugins/index`,
// qui importe ce fichier ; un import statique fermerait un cycle.
async function obtenirRegistre() {
  const { registre } = await import("../audio/adaptateur");
  return registre;
}

const NOTICE = "Pose sur le canevas le graphe SoundHelix d'un morceau dans un style : l'harmonie, la matrice d'activité, une voix par rôle, le mélangeur, le groove et le point d'écoute, et le synthé de chaque voix qui en joue un, câblés et réglés. Le graphe posé se retouche ensuite à la main ; le nœud peut être supprimé sans qu'il cesse de jouer.\n\n« Style » choisit le style. Chaque style écrit sa mesure, sa plage de tempo, son groove, son mode, ses banques d'accords par mode et par niveau d'harmonie, et pour chaque voix sa présence, son instrument, son octave et ses motifs à quatre niveaux de rythme. L'entrée « Style », branchée sur un texte qui nomme un style, remplace le réglage ; un texte qui n'en nomme aucun est refusé, et le message dit les styles connus. Chaque réglage dont la valeur est « Du style » prend celle que le style écrit.\n\n« Mesure » refuse une mesure pour laquelle le style n'écrit pas de motifs, et le message le dit. « Tempo » se prend dans la plage du style, de Lent à Rapide. « Tonalité » transpose le morceau depuis le centre du mode. « Mode » choisit la gamme des notes blanches centrée sur do pour le majeur, la pour le mineur, ré pour le dorien, sol pour le mixolydien, mi pour le phrygien, fa pour le lydien et si pour le locrien ; le mineur harmonique donne la dominante majeure aux accords, et la mélodie y reste en mineur naturel hors des notes de l'accord. Un mode que le style n'écrit pas prend une banque commune. « Gamme de la mélodie » donne la gamme où la mélodie avance d'un degré au suivant, posée sur le centre du mode et inscrite dans « Gamme » et « Tonique » du nœud de la mélodie ; « Tonalité » la transpose avec le reste. En mixolydien, sous « Tonalité » à « Du style », Blues fait avancer la mélodie sur sol, si bémol, do, ré bémol, ré et fa. « Du mode » garde la gamme du mode, le mineur naturel pour le mineur harmonique, et n'inscrit rien. Les pas sur les notes de l'accord et la première note de chaque mélodie restent des notes de l'accord. « Harmonie » choisit la banque du style à ce niveau : Simple, Riche ou Tendue ; un niveau absent prend le plus proche. « Couleur » abaisse le registre des accords et adoucit les vélocités à Sombre, l'élève et les renforce à Claire, sans changer les accords. « Groove » donne la durée relative des tics : Droit, Swing léger, Swing ou Shuffle. « Variations » règle le nombre de mélodies par section, les plans des motifs tirés et les changements de voix d'une section à l'autre ; Faible ne garde que le premier motif d'accords. « Longueur » donne 64, 128 ou 192 mesures. « Graine » fixe le morceau, et la graine de chaque nœud se tire d'elle, du style et du nœud : changer l'instrument, l'octave, le tempo ou la couleur ne change aucune note. 0 tire une graine à chaque exécution, et le message la donne.\n\nChaque voix a quatre réglages. Sa présence : Absente, la voix n'est pas posée ; Discrète, elle joue de 10 à 30 % des sections, plus doucement ; Présente, la part que le style écrit ; Partout, de 80 à 100 %. Son instrument : un programme General MIDI ; Synthé : lead, basse, nappe, arpège ou supersaw, un « Synthé soustractif » réglé par ce préréglage ; ou Son 1 à Son 3, le son branché sur l'entrée du même nom, que la voix joue par une banque faite de lui ; pour la batterie, un kit de la banque 128 du SoundFont, ou Synthétisée : 808 ou 909, une « Batterie synthétisée » réglée par ce préréglage, que les percussions suivent ; pour les percussions, la hauteur de la frappe. Son rythme : Sobre, Régulier, Syncopé ou Dense, le motif que le style écrit pour elle à ce niveau ; un niveau absent prend le plus proche. À « Du style », la mélodie tire son rythme mesure par mesure parmi les mesures que le style écrit à Régulier, Syncopé et Dense, et l'arpège surtout parmi celles de Dense, qu'il reprend à chaque accord ; l'arpège ne tire que dans la mesure du style. Sous « Variations » à Faible, l'une et l'autre jouent leur motif Régulier. Son octave, de -2 à +2 ; celle de la batterie et des percussions est sans effet. Les réglages d'une voix absente se grisent. Quand des voix manquent, les comptes et les parts de la matrice se bornent à ce que les voix présentes peuvent tenir.\n\nLes entrées « Son 1 » à « Son 3 » reçoivent des sons. Le graphe posé reprend leur câble vers la banque de la voix. Une voix qui demande un son non branché garde l'instrument de son style, et le message le dit. Un son ne joue qu'une voix. La tonalité et le groove s'appliquent à toutes les voix avant leur répartition.\n\nUne voix au synthé va de sa place à son propre groove, réglé comme celui du morceau, puis à son « Synthé soustractif », dont l'audio rejoint le mélangeur audio ; elle ne passe ni par le mélangeur MIDI ni par le point d'écoute, et la tonalité s'ajoute à la « Transposition » de sa voix. Tous les réglages du préréglage se posent sur le synthé, son « Volume » ajusté au rôle de la voix, puis les corrections que le style écrit pour elle. À « Du style », l'électro-pop, la house, la trance, l'ambient et la techno jouent leur mélodie, leur basse, leur nappe et leur arpège au synthé, la mélodie de la trance au supersaw. La batterie et les percussions au synthé vont de même de leur place à leur groove, puis à leur « Batterie synthétisée », sans tonalité : à « Du style », la techno, la house et la trance les jouent au 909, l'électro-pop au 808. Quand toutes les voix jouent au synthé, ni le mélangeur MIDI, ni le groove du morceau, ni le point d'écoute ne sont posés. Le point d'écoute et chaque synthé reçoivent la même salle, « Taille de la salle » et « Durée de la réverbe », celle que le style écrit. Aucun envoi n'est posé, ni la « Réverbe » de ces nœuds ni celles du mélangeur MIDI : la salle ne tourne que lorsqu'on en règle un à la main.\n\nLe graphe se pose à droite du nœud, plus bas s'il chevaucherait des nœuds déjà là. Un second lancer qui rend le même graphe n'ajoute rien ; un graphe nouveau se pose à côté des précédents. Ctrl+Z retire une pose entière.\n\nLa sortie « Lecture » écrit le style et la graine, chaque réglage posé sur les nœuds, les réglages déduits, les écarts entre ce qui est demandé et ce que le style permet, et le tableau des voix.\n\nLe message donne le style, la graine, le nombre de voix, les écarts, la mesure refusée, les sons non branchés, et le nombre de nœuds et de câbles demandés.";

const NOTICE_EN = "Places on the canvas the SoundHelix graph of a piece in a style: the harmony, the activity matrix, one voice per role, the mixer, the groove and the listening point, and the synth of each voice that plays one, wired and set. The placed graph can then be edited by hand; the node can be deleted without the graph ceasing to play.\n\n« Style » chooses the style. Each style writes its metre, its tempo range, its groove, its mode, its chord banks per mode and per harmony level, and for each voice its presence, its instrument, its octave and its patterns at four rhythm levels. The « Style » input, connected to a text that names a style, replaces the setting; a text that names none is refused, and the message lists the known styles. Each setting whose value is « Style's » takes the one the style writes.\n\n« Metre » refuses a metre the style writes no patterns for, and the message says so. « Tempo » is taken within the style's range, from Slow to Fast. « Key » transposes the piece from the centre of the mode. « Mode » chooses the white-key scale centred on C for major, A for minor, D for Dorian, G for Mixolydian, E for Phrygian, F for Lydian and B for Locrian; harmonic minor gives the chords the major dominant, and the melody stays in natural minor outside the chord notes. A mode the style does not write takes a common bank. « Melody scale » gives the scale the melody moves on from one degree to the next, set on the centre of the mode and written into « Scale » and « Tonic » of the melody node; « Key » transposes it with the rest. In Mixolydian, with « Key » at « Style's », Blues moves the melody on G, B flat, C, D flat, D and F. « Mode's » keeps the scale of the mode, natural minor for harmonic minor, and writes nothing. The steps on the notes of the chord and the first note of each melody remain notes of the chord. « Harmony » chooses the style's bank at this level: Simple, Rich or Tense; a missing level takes the closest one. « Colour » lowers the register of the chords and softens the velocities at Dark, raises it and strengthens them at Bright, without changing the chords. « Groove » gives the relative length of the ticks: Straight, Light swing, Swing or Shuffle. « Variations » sets the number of melodies per section, the plans of the drawn patterns and the voice changes from one section to the next; Low keeps only the first chord pattern. « Length » gives 64, 128 or 192 bars. « Seed » fixes the piece, and each node's seed is drawn from it, from the style and from the node: changing the instrument, the octave, the tempo or the colour changes no note. 0 draws a seed at every run, and the message gives it.\n\nEach voice has four settings. Its presence: Absent, the voice is not placed; Discreet, it plays 10 to 30 % of the sections, softer; Present, the share the style writes; Everywhere, 80 to 100 %. Its instrument: a General MIDI program; Synth: lead, bass, pad, arpeggio or supersaw, a « Subtractive Synth » set by that preset; or Sound 1 to Sound 3, the sound connected to the input of the same name, which the voice plays through a bank made from it; for the drums, a SoundFont bank 128 kit, or Synthesized: 808 or 909, a « Synthesized Drums » set by that preset, which the percussion follows; for the percussion, the pitch of the hit. Its rhythm: Sparse, Steady, Syncopated or Dense, the pattern the style writes for it at this level; a missing level takes the closest one. At « Style's », the melody draws its rhythm bar by bar among the bars the style writes at Steady, Syncopated and Dense, and the arpeggio mostly among those of Dense, which it starts again at each chord; the arpeggio only draws in the style's time signature. Under « Variations » at Low, both play their Steady pattern. Its octave, from -2 to +2; that of the drums and the percussion has no effect. The settings of an absent voice are greyed out. When voices are missing, the counts and shares of the matrix are bounded to what the present voices can hold.\n\nThe « Sound 1 » to « Sound 3 » inputs receive sounds. The placed graph copies their cable to the voice's bank. A voice that asks for an unconnected sound keeps its style's instrument, and the message says so. A sound plays only one voice. The key and the groove apply to all voices before they are split.\n\nA voice on the synth goes from its place to its own groove, set like the piece's, then to its « Subtractive Synth », whose audio joins the audio mixer; it goes through neither the MIDI mixer nor the listening point, and the key is added to its voice's « Transpose ». All the preset's settings are set on the synth, its « Volume » adjusted to the voice's role, then the corrections the style writes for it. At « Style's », electro-pop, house, trance, ambient and techno play their melody, bass, pad and arpeggio on the synth, the trance melody on the supersaw. The drums and the percussion on the synth likewise go from their place to their groove, then to their « Synthesized Drums », with no key: at « Style's », techno, house and trance play them on the 909, electro-pop on the 808. When every voice plays on the synth, neither the MIDI mixer, nor the piece's groove, nor the listening point is placed. The listening point and every synth receive the same room, « Room size » and « Reverb time », the one the style writes. No send is set, neither these nodes' « Reverb » nor those of the MIDI mixer: the room only runs once one is set by hand.\n\nThe graph is placed to the right of the node, lower down if it would overlap nodes already there. A second run that gives the same graph adds nothing; a new graph is placed beside the previous ones. Ctrl+Z removes a whole placement.\n\nThe « Reading » output writes the style and the seed, each setting set on the nodes, the derived settings, the deviations between what is asked and what the style allows, and the table of voices.\n\nThe message gives the style, the seed, the number of voices, the deviations, the refused metre, the unconnected sounds, and the number of nodes and cables requested.";

export const fiches: FicheAudio[] = ([
  fiche({
    // UN NOM PARLÉ, parce que le moteur vocal jette « soundhelix » : relevé par
    // `tests-e2e/lexique-dictee.spec.ts`, le mot est dans `lexique-vosk.ts`.
    id: "composer-soundhelix", nomDicte: "composer un morceau", nomDicteEn: "compose a piece",
    nom: "Composer à la SoundHelix", nomEn: "Compose in the SoundHelix Way",
    univers: "Entrées", famille: "Génération",
    resume: "Pose le graphe SoundHelix d'un morceau dans un style, réglé voix par voix.",
    resumeEn: "Places the SoundHelix graph of a piece in a style, set voice by voice.",
    notice: NOTICE, noticeEn: NOTICE_EN,
    entrees: [
      // LE RANG 0 RESTE UNE ENTRÉE TEXTE (décision du 2026-11-29) : « Son 1 » à 3 gardent les rangs 1 à
      // 3, et le câble d'un graphe enregistré arrive au même rang.
      { nom: "Style", nomEn: "Style", type: "texte", requis: false },
      { nom: "Son 1", nomEn: "Sound 1", type: "audio", requis: false },
      { nom: "Son 2", nomEn: "Sound 2", type: "audio", requis: false },
      { nom: "Son 3", nomEn: "Sound 3", type: "audio", requis: false },
    ],
    sorties: [{ nom: "Lecture", nomEn: "Reading", type: "texte" }],
    parametres: parametresDuCompositeur(),
    async executer(ctx) {
      const langue = langueCourante() === "en" ? "en" : "fr";
      const texte = ctx.entree(0);
      const dit = typeof texte === "string" && texte.trim() !== "";
      const nomme = dit ? styleNomme(texte) : undefined;
      // UN TEXTE QUI NE NOMME AUCUN STYLE EST REFUSÉ, en nommant ceux qui existent (`plugins/texte-etranger.test.ts`) :
      // composer le style du réglage aurait annoncé une réussite sur une phrase que le nœud ne lit plus.
      if (dit && !nomme) {
        const noms = STYLES.map((s) => (langue === "en" ? s.nomEn : s.nom)).join(", ");
        return { valeurs: [null], erreur: true, message: langue === "en"
          ? `« Style » expects the name of a style: ${noms}` : `« Style » attend le nom d'un style : ${noms}` };
      }
      const style = nomme ?? ctx.paramTexte("Style", STYLES[0].id);
      const { graine } = hasardDuNoeud(ctx.paramNombre("Graine", 0));
      const c = composer(lireReglages((nom, d) => ctx.paramTexte(nom, d), style, graine));
      const registre = await obtenirRegistre();
      // UN SON EST BRANCHÉ QUAND SON ENTRÉE PORTE UNE VALEUR : le son ne sert qu'au graphe posé, où la
      // reprise recopie son câble vers la banque.
      const branches = [1, 2, 3].filter((k) => ctx.entree(k) != null);
      const g = batirGraphe(c.lecture, {
        parametres: (id) => registre.trouverDef(id)?.parametres,
        canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
      }, c.titre[langue], branches, { graineDe: c.graineDe });
      return {
        valeurs: [ecrireLecture(c, g, langue)],
        moteur: { grapheACreer: versDemande(g) },
        message: messageDeLecture(c, g, langue),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

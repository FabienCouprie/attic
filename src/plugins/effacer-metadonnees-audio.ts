// plugins/effacer-metadonnees-audio.ts — Retirer d'un WAV ou d'un MP3 tout ce qui n'est pas son son.
//
// Demandé par Fabien le 2026-12-22 (« un node qui efface totalement les métadatas d'un fichier »), qui a
// tranché le même jour : le WAV et le MP3 ; dans un WAV, seuls `fmt `, `data`, `fact` et `ds64` restent,
// les repères et les boucles au choix du réglage ; dans un MP3, la trame Xing/Info reste, vidée de ce
// qui désigne l'encodeur ; une sortie « Audio », une sortie texte « Retiré », et le fichier nettoyé par
// le bouton de la vue. Le découpage est dans `audio/effacer-metadonnees*.ts`.
//
// SOUS LINUX, RIEN NE CHANGE : le composant ne lance aucun programme et n'emploie aucun chemin. Il
// relit et réécrit des octets dans la page, et l'enregistrement passe par le même `sauvegarderBinaire`
// que tout bouton d'enregistrement. Non éprouvé sous Linux.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { decoderBlob } from "../audio";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { fichierManquant } from "./fichier-attendu";
import { ErreurMetadonnees } from "../audio/metadonnees-fichier";
import { effacerMetadonneesAudio, type ResultatEffacement, type Retrait } from "../audio/effacer-metadonnees";
import { CLES_ERREUR_METADONNEES } from "./metadonnees-audio";
import type { AffichageFichier } from "./formes-des-canaux";

/** Le texte de la sortie « Retiré » : une ligne par élément retiré ou vidé, son nom et sa taille. */
export function formaterRetraits(retraits: readonly Retrait[]): string {
  if (retraits.length === 0) return traduire("metadonnees.retrait.rien");
  return retraits.map((r) => {
    const nom = r.bloc === "#tete" ? traduire("metadonnees.retrait.tete")
      : r.bloc === "#fin" ? traduire("metadonnees.retrait.fin")
        : r.bloc;
    return traduire(r.partiel ? "metadonnees.retrait.vide" : "metadonnees.retrait.retire", nom, String(r.octets));
  }).join("\n");
}

/** Le fichier chargé est-il un MP3 ? Le réglage des repères n'agit que sur un WAV. */
function mp3Charge(data: Record<string, unknown>): boolean {
  const f = data.audioFichier;
  const nom = f instanceof File ? f.name : typeof data.audioNom === "string" ? data.audioNom : "";
  return (f instanceof File && f.type === "audio/mpeg") || nom.toLowerCase().endsWith(".mp3");
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "effacer-metadonnees-audio",
    nom: "Effacer les métadonnées", nomEn: "Erase Metadata",
    univers: "Visualisation", famille: "Descripteurs",
    resume: "Retire d'un fichier WAV ou MP3 chargé toutes ses métadonnées, son inchangé.",
    resumeEn: "Removes all metadata from a loaded WAV or MP3 file, its sound unchanged.",
    notice: "Le composant « Effacer les métadonnées » retire d'un fichier WAV ou MP3 chargé sur son nœud tout ce qui décrit le fichier sans être du son : étiquettes, textes, pochette, données propres à un logiciel. Les octets du son ne sont pas modifiés.\n\n"
      + "Sur un WAV, seuls restent les blocs nécessaires à la lecture :\n• « fmt », le format ;\n• « data », le son ;\n• « fact », le nombre d'échantillons d'un format autre que PCM ;\n• « ds64 », les tailles d'un fichier RF64.\n"
      + "Tous les autres blocs sont retirés, connus ou non : informations textuelles, noms des repères, « bext », « iXML », « axml », « cart », métadonnées XMP, étiquette « id3 » avec sa pochette, bourrage, ainsi que les octets qui suivent le dernier bloc. La taille du conteneur est réécrite.\n\n"
      + "Sur un MP3, sont retirées les étiquettes ID3v2 en tête et en fin de fichier, l'étiquette ID3v1 et son extension, les étiquettes APEv1 et APEv2, les paroles Lyrics3, et les octets qui précèdent la première trame ou suivent la dernière. La trame d'en-tête Xing, Info ou VBRI reste : elle donne la durée exacte, la table de recherche, et le délai et le bourrage de l'encodeur, qui font commencer et finir le son au bon échantillon. Son en-tête LAME ne garde que ces valeurs et les quatre lettres de la famille de l'encodeur, « LAME », « Lavf » ou « Lavc » ; la version, les réglages, le pic et les gains de relecture sont mis à zéro, et sa somme de contrôle est recalculée. La qualité d'une trame VBRI est mise à zéro. Les bits « copyright », « original » et « privé » de l'en-tête de chaque trame font partie du son et restent tels quels.\n\n"
      + "Le réglage « Repères et boucles » agit sur un WAV. « Retirer » retire aussi les blocs « cue », « smpl », « inst », « acid » et « plst » ; « Garder » les conserve, sans le fabricant et le produit du bloc « smpl » ni les données propres au fabricant qui suivent ses boucles. Ces blocs portent les repères, les boucles, la note racine, la plage de touches et le tempo d'une boucle. Le réglage est sans effet sur un MP3.\n\n"
      + "La sortie « Audio » rend le son du fichier nettoyé. La sortie « Retiré » rend une ligne par élément retiré ou vidé, avec son nom et sa taille en octets, sans son contenu. Le bouton de la vue enregistre le fichier nettoyé sur le disque, sous le nom du fichier chargé ; tant qu'il n'est pas enregistré, le fichier n'existe qu'en mémoire. Le message donne le nombre d'éléments retirés ou vidés et le nombre d'octets en moins. Un fichier d'un autre format est refusé avec un message.\n\n"
      + "Les dates, le propriétaire et les attributs que le système de fichiers associe à un fichier ne font pas partie de son contenu et ne sont pas traités.",
    noticeEn: "The « Erase Metadata » component removes from a WAV or MP3 file loaded on its node everything that describes the file without being sound: tags, texts, cover art, data specific to a piece of software. The bytes of the sound are not changed.\n\n"
      + "For a WAV, only the chunks needed for playback remain:\n• « fmt », the format;\n• « data », the sound;\n• « fact », the sample count of a format other than PCM;\n• « ds64 », the sizes of an RF64 file.\n"
      + "All other chunks are removed, known or not: textual information, cue point names, « bext », « iXML », « axml », « cart », XMP metadata, the « id3 » tag with its cover art, padding, as well as the bytes that follow the last chunk. The container size is rewritten.\n\n"
      + "For an MP3, the ID3v2 tags at the start and at the end of the file, the ID3v1 tag and its extension, the APEv1 and APEv2 tags, Lyrics3 lyrics, and the bytes that precede the first frame or follow the last one are removed. The Xing, Info or VBRI header frame remains: it gives the exact duration, the seek table, and the encoder delay and padding, which make the sound start and end on the right sample. Its LAME header keeps only these values and the four letters of the encoder family, « LAME », « Lavf » or « Lavc »; the version, settings, peak and replay gains are set to zero, and its checksum is recomputed. The quality of a VBRI frame is set to zero. The « copyright », « original » and « private » bits of each frame header are part of the sound and stay as they are.\n\n"
      + "The « Cues and loops » setting acts on a WAV. « Remove » also removes the « cue », « smpl », « inst », « acid » and « plst » chunks; « Keep » keeps them, without the manufacturer and product of the « smpl » chunk or the manufacturer-specific data that follows its loops. These chunks carry cue points, loops, root note, key range and loop tempo. The setting has no effect on an MP3.\n\n"
      + "The « Audio » output returns the sound of the cleaned file. The « Removed » output returns one line per item removed or emptied, with its name and size in bytes, without its content. The view's button saves the cleaned file to disk, under the name of the loaded file; until it is saved, the file exists only in memory. The message gives the number of items removed or emptied and the number of bytes fewer. A file of another format is refused with a message.\n\n"
      + "The dates, owner and attributes that the file system associates with a file are not part of its content and are not handled.",
    entrees: [],
    sorties: [
      { nom: "Audio", nomEn: "Audio", type: "audio" },
      { nom: "Retiré", nomEn: "Removed", type: "texte" },
    ],
    // Le résultat dépend des octets du fichier chargé, que l'empreinte du nœud ne voit que par son nom.
    jamaisCache: true,
    parametres: [
      { nom: "Chemin", nomEn: "Path", type: "texte", defaut: "", defautEn: "", hidden: true,
        doc: "Chemin du fichier audio chargé depuis l'inspecteur.",
        docEn: "Path of the audio file loaded from the inspector." },
      { nom: "Repères et boucles", nomEn: "Cues and loops", type: "choix",
        options: ["Retirer", "Garder"], optionsEn: ["Remove", "Keep"], optionIds: ["retirer", "garder"],
        defaut: "Retirer", defautEn: "Remove",
        doc: "Sur un WAV : « Retirer » retire les blocs « cue », « smpl », « inst », « acid » et « plst » ; « Garder » les conserve, sans le fabricant et le produit du bloc « smpl » ni ses données propres au fabricant.",
        docEn: "For a WAV: « Remove » removes the « cue », « smpl », « inst », « acid » and « plst » chunks; « Keep » keeps them, without the manufacturer and product of the « smpl » chunk or its manufacturer-specific data.",
        inerte: mp3Charge,
        inerteRaison: "Un MP3 ne porte pas ces blocs : le réglage n'agit que sur un WAV.",
        inerteRaisonEn: "An MP3 does not carry these chunks: the setting only acts on a WAV." },
    ],
    async executer(ctx) {
      const fichier = ctx.noeud.data.audioFichier as File | undefined;
      if (!fichier) {
        return fichierManquant(ctx, "audio", { cheminRegle: ctx.paramTexte("Chemin", ""), sorties: 2 })
          ?? { valeurs: [null, null], erreur: true, message: traduire("msg.aucun_fichier_charg") };
      }
      const garderReperes = ctx.paramTexte("Repères et boucles", "retirer") === "garder";
      let r: ResultatEffacement;
      try {
        r = await effacerMetadonneesAudio(fichier, { garderReperes });
      } catch (erreur) {
        const cle = erreur instanceof ErreurMetadonnees
          ? CLES_ERREUR_METADONNEES[erreur.code]
          : "msg.metadonnees.illisible";
        return { valeurs: [null, null], erreur: true, message: traduire(cle) };
      }
      const type = r.format === "WAV" ? "audio/wav" : "audio/mpeg";
      const sortie = new File([r.octets.slice().buffer as ArrayBuffer], fichier.name, { type });
      let audio: AudioBuffer;
      try {
        audio = await decoderBlob(new Blob([r.octets.slice().buffer as ArrayBuffer], { type }), ctx.runtime);
      } catch {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.metadonnees.audio_illisible") };
      }
      const affichage: AffichageFichier = { url: URL.createObjectURL(sortie), nom: fichier.name, octets: sortie.size };
      const message = r.retraits.length === 0
        ? traduire("msg.metadonnees.rien_a_effacer")
        : traduire("msg.metadonnees.effacees", String(r.retraits.length), r.format, String(fichier.size - r.octets.length));
      return { valeurs: [audio, formaterRetraits(r.retraits)], affichage, message };
    },
  }),
] as FicheAudio[]).map(avecDoc);

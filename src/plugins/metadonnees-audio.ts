// plugins/metadonnees-audio.ts — Lire les tags d'un fichier son et les rendre en texte.
//
// Le fragment est compagnon d'`audio/metadonnees-fichier.ts` : celui-ci lit les octets, celui-là
// pose les libellés dans la langue de l'interface et publie le composant. Un seul port de sortie,
// texte, pour qu'un « Sortie texte » ou un modèle le consomme sans le découper sur un canevas.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire, langueCourante, type Langue } from "../i18n";
import { avecDoc } from "./notices";
import { fichierManquant } from "./fichier-attendu";
import {
  ErreurMetadonnees, lireMetadonneesAudio, type MetadonneesAudio,
} from "../audio/metadonnees-fichier";
import { LIBELLES_METADONNEES } from "../audio/metadonnees-champs";

function libelle(cle: string, langue: Langue): string {
  const l = LIBELLES_METADONNEES[cle];
  if (l) return langue === "en" ? l[1] : l[0];
  if (cle.startsWith("txxx:")) return cle.slice(5);
  if (cle.startsWith("info.")) return cle.slice(5);
  return cle;
}

/** Le texte rendu sur la sortie « Métadonnées », une ligne par renseignement présent. */
export function formaterMetadonnees(m: MetadonneesAudio, langue: Langue = langueCourante()): string {
  const lignes: string[] = [];
  for (const r of m.technique) lignes.push(`${libelle(r.cle, langue)} : ${r.valeur}`);
  if (m.etiquettes.length && lignes.length) lignes.push("");
  for (const r of m.etiquettes) lignes.push(`${libelle(r.cle, langue)} : ${r.valeur}`);
  return lignes.join("\n");
}

export const CLES_ERREUR_METADONNEES: Record<ErreurMetadonnees["code"], string> = {
  format: "msg.metadonnees.format_non_supporte",
  tronque: "msg.metadonnees.tronque",
  wav: "msg.metadonnees.wav_invalide",
  mp3: "msg.metadonnees.mp3_invalide",
};

const CLES_ERREUR = CLES_ERREUR_METADONNEES;

export const fiches: FicheAudio[] = ([
  fiche({
    id: "metadonnees-audio",
    nom: "Métadonnées audio", nomEn: "Audio Metadata",
    univers: "Visualisation", famille: "Descripteurs",
    resume: "Lit les métadonnées d'un fichier WAV ou MP3 et les rend en texte.",
    resumeEn: "Reads the metadata of a WAV or MP3 file and returns it as text.",
    notice: "Le composant « Métadonnées audio » lit les métadonnées d'un fichier son au format WAV ou MP3 chargé sur son nœud et les rend sur sa sortie « Métadonnées ».\n\n"
      + "Sur un WAV, il lit les blocs d'information du conteneur (titre, artiste, album, date, genre, commentaire, logiciel), le bloc BWF « bext » (description, origine, référence, date, heure, historique de codage), le document « iXML » et l'étiquette ID3v2 éventuellement portée par le fichier, ainsi que les caractéristiques du flux audio : encodage, fréquence d'échantillonnage, nombre de canaux, profondeur, durée et débit.\n\n"
      + "Sur un MP3, il lit les étiquettes ID3v2.2, 2.3 et 2.4 et ID3v1 (titre, artiste, album, année, genre, piste, commentaire, compositeur, logiciel et champs personnalisés), la présence d'une pochette et les caractéristiques de la première trame audio : version, couche, fréquence, canaux, débit et durée.\n\n"
      + "La sortie « Métadonnées » rend une ligne par renseignement, sous la forme « libellé : valeur » ; les champs absents du fichier ne figurent pas dans le texte. Un fichier d'un autre format est refusé avec un message.",
    noticeEn: "The « Audio Metadata » component reads the metadata of a WAV or MP3 sound file loaded on its node and returns it on its « Metadata » output.\n\n"
      + "For a WAV, it reads the container's information chunks (title, artist, album, date, genre, comment, software), the BWF « bext » chunk (description, originator, reference, date, time, coding history), the « iXML » document and any ID3v2 tag carried by the file, as well as the audio stream's characteristics: encoding, sample rate, channel count, bit depth, duration and bitrate.\n\n"
      + "For an MP3, it reads ID3v2.2, 2.3 and 2.4 and ID3v1 tags (title, artist, album, year, genre, track, comment, composer, software and custom fields), the presence of cover art and the first audio frame's characteristics: version, layer, sample rate, channels, bitrate and duration.\n\n"
      + "The « Metadata » output returns one line per item, in the form « label : value »; fields absent from the file do not appear in the text. A file of another format is refused with a message.",
    entrees: [],
    sorties: [{ nom: "Métadonnées", nomEn: "Metadata", type: "texte" }],
    parametres: [
      { nom: "Chemin", nomEn: "Path", type: "texte", defaut: "", defautEn: "", hidden: true,
        doc: "Chemin du fichier audio chargé depuis l'inspecteur.",
        docEn: "Path of the audio file loaded from the inspector." },
    ],
    async executer(ctx) {
      const fichier = ctx.noeud.data.audioFichier as File | undefined;
      if (!fichier) {
        return fichierManquant(ctx, "audio", { cheminRegle: ctx.paramTexte("Chemin", "") })
          ?? { valeurs: [null], erreur: true, message: traduire("msg.aucun_fichier_charg") };
      }
      let m: MetadonneesAudio;
      try {
        m = await lireMetadonneesAudio(fichier);
      } catch (erreur) {
        const cle = erreur instanceof ErreurMetadonnees
          ? CLES_ERREUR[erreur.code]
          : "msg.metadonnees.illisible";
        return { valeurs: [null], erreur: true, message: traduire(cle) };
      }
      const nb = m.technique.length + m.etiquettes.length;
      return {
        valeurs: [formaterMetadonnees(m, langueCourante())],
        message: traduire("msg.metadonnees.lues", m.format, String(nb)),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

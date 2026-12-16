// plugins/ecrire-metadonnees-audio.ts — Écrire dans un WAV ou un MP3 les métadonnées textuelles reçues.
//
// Le fichier se charge sur le nœud comme pour « Métadonnées audio » ; le texte vient d'une sortie
// texte, typiquement corrigée par « Modifier le texte ». Le fichier produit garde son audio octet
// pour octet : seuls les blocs de métadonnées sont réécrits (voir `audio/ecrire-metadonnees*.ts`).
// Les champs absents du texte ne sont pas touchés, la pochette et les blocs inconnus sont conservés.
// La sortie « Audio » transmet le son du fichier réécrit aux composants en aval ; son enregistrement
// sur disque passe par le bouton de la vue.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { decoderBlob } from "../audio";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { fichierManquant } from "./fichier-attendu";
import { ErreurMetadonnees } from "../audio/metadonnees-fichier";
import { ecrireMetadonneesAudio } from "../audio/ecrire-metadonnees";
import { CLES_ERREUR_METADONNEES } from "./metadonnees-audio";
import type { AffichageFichier } from "./formes-des-canaux";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "ecrire-metadonnees-audio",
    nom: "Écrire les métadonnées", nomEn: "Write Metadata",
    univers: "Visualisation", famille: "Descripteurs",
    resume: "Écrit des métadonnées textuelles dans un fichier WAV ou MP3 chargé et transmet son audio.",
    resumeEn: "Writes textual metadata into a loaded WAV or MP3 file and passes its audio along.",
    notice: "Le composant « Écrire les métadonnées » écrit les métadonnées textuelles d'un fichier WAV ou MP3 chargé sur son nœud. L'audio, les blocs inconnus et la pochette du fichier ne sont pas modifiés : seuls les renseignements textuels présents dans le texte reçu sont remplacés ou ajoutés.\n\n"
      + "Le texte s'écrit une ligne par renseignement, sous la forme « Libellé : valeur ». Les libellés sont les noms affichés des renseignements, en français ou en anglais : Titre, Artiste, Album, Année, Genre, Piste, Disque, Compositeur, Commentaire, Logiciel, Copyright, Éditeur, BPM, Langue, Sous-titre, Groupe, Chef d'orchestre, Remixeur, Artiste original, Encodeur, Parolier, ISRC, Album de sortie, Titre de sortie, Humeur, Sujet, Mots-clés, Ingénieur, ainsi que Description, Origine, Référence d'origine, Date d'origine, Heure d'origine et Historique de codage pour un WAV BWF.\n\n"
      + "Un champ absent du texte reste tel qu'il était dans le fichier ; une ligne vide, un libellé technique ou inconnu et une valeur vide sont ignorés. Sur un WAV, les champs sont écrits dans le bloc d'information, dans le bloc « bext » et dans le bloc « id3 » (qui porte aussi la pochette) ; sur un MP3, dans l'étiquette ID3v2.4, dont les trames non modifiées, la pochette comprise, sont recopiées telles quelles.\n\n"
      + "Le bouton de la vue enregistre le fichier produit sur le disque. Tant qu'il n'est pas enregistré, le fichier n'existe qu'en mémoire. La sortie « Audio » rend le son du fichier, inchangé, pour les composants en aval. Le message annonce le nombre de champs écrits et le format.",
    noticeEn: "The « Write Metadata » component writes the textual metadata of a WAV or MP3 file loaded on its node. The audio, unknown chunks and cover art of the file are not changed: only the textual items present in the received text are replaced or added.\n\n"
      + "The text is written one item per line, in the form « Label : value ». The labels are the displayed names of the items, in French or English: Title, Artist, Album, Year, Genre, Track, Disc, Composer, Comment, Software, Copyright, Publisher, BPM, Language, Subtitle, Group, Conductor, Remixer, Original artist, Encoder, Lyricist, ISRC, Release album, Release title, Mood, Subject, Keywords, Engineer, as well as Description, Originator, Originator reference, Origination date, Origination time and Coding history for a BWF WAV.\n\n"
      + "An item absent from the text stays as it was in the file; an empty line, a technical or unknown label, and an empty value are ignored. On a WAV, items are written to the information chunk, the « bext » chunk and the « id3 » chunk (which also carries the cover art); on an MP3, to the ID3v2.4 tag, whose unmodified frames, cover art included, are copied as they are.\n\n"
      + "The view's button saves the produced file to disk. Until it is saved, the file exists only in memory. The « Audio » output returns the file's unchanged sound for downstream components. The message gives the number of items written and the format.",
    entrees: [{ nom: "Métadonnées", nomEn: "Metadata", type: "texte" }],
    sorties: [{ nom: "Audio", nomEn: "Audio", type: "audio" }],
    // Le résultat dépend des octets du fichier chargé, que l'empreinte du nœud ne voit que par son nom.
    jamaisCache: true,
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
      const texte = ctx.entree(0);
      if (typeof texte !== "string" || !texte.trim()) {
        return { valeurs: [null], erreur: true, message: traduire("msg.metadonnees.texte_absent") };
      }
      let resultat;
      try {
        resultat = await ecrireMetadonneesAudio(fichier, texte);
      } catch (erreur) {
        const cle = erreur instanceof ErreurMetadonnees
          ? CLES_ERREUR_METADONNEES[erreur.code]
          : "msg.metadonnees.illisible";
        return { valeurs: [null], erreur: true, message: traduire(cle) };
      }
      const type = resultat.format === "WAV" ? "audio/wav" : "audio/mpeg";
      const sortie = new File([resultat.octets.slice().buffer as ArrayBuffer], fichier.name, { type });
      let audio: AudioBuffer;
      try {
        audio = await decoderBlob(new Blob([resultat.octets.slice().buffer as ArrayBuffer], { type }), ctx.runtime);
      } catch {
        return { valeurs: [null], erreur: true, message: traduire("msg.metadonnees.audio_illisible") };
      }
      const affichage: AffichageFichier = {
        url: URL.createObjectURL(sortie), nom: fichier.name, octets: sortie.size,
      };
      if (resultat.champs.length === 0) {
        return { valeurs: [audio], affichage, message: traduire("msg.metadonnees.aucun_champ") };
      }
      return {
        valeurs: [audio], affichage,
        message: traduire("msg.metadonnees.ecrites", String(resultat.champs.length), resultat.format),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

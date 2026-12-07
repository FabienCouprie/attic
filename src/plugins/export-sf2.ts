// plugins/export-sf2.ts — Écrire des presets faits de sons d'Attic en fichier SoundFont 2.
//
// LOT 5 DU CHANTIER « LES SONS D'ATTIC DANS LE SOUNDFONT », décision 4 de Fabien du 2026-11-29 :
// l'export dans ce chantier. Le fichier est écrit par `ecrirePresetsAttic` (`audio/sf2-presets.ts`),
// l'écrivain du lot 1, celui-là même dont le point d'écoute MIDI relit la structure qu'il joue : le
// fichier posé sur le disque est donc ce qu'on a entendu dans l'application, liste `INFO` comprise,
// que la norme SoundFont 2.01 déclare obligatoire.
//
// LE FICHIER SE RELIT AVANT DE S'ÉCRIRE. `analyserSF2` le relit, et un preset reçu qui n'y serait pas
// fait refuser l'écriture : un fichier qui ne porte pas ce qu'on a demandé ne doit pas finir sur le
// disque en se disant « écrit ».
//
// LE NOM DE LA BANQUE EST CELUI DU FICHIER, sans son extension : c'est le nom qu'un lecteur montre
// pour la banque entière (`INAM`).
//
// UN FICHIER REÇU (lot 2 de la fusion de SoundFont) n'est pas réécrit : seule sa liste `INFO` est
// refaite au nom du fichier, par `renommerOctetsSF2`, et tout le reste est recopié tel quel.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { cheminDansTravail } from "./pont-electron";
import { enMo } from "../core/octets";
import { ecrirePresetsAttic } from "../audio/sf2-presets";
import { renommerOctetsSF2 } from "../audio/sf2-fusion-octets";
import { analyserSF2 } from "../audio/soundfont";
import { estSoundFontAttic, estVide, nomDeRang, rangsDe } from "../audio/soundfont-attic";
import { listeCoupee } from "./presets-recus";
import { NOTICE_EXPORT_SF2, NOTICE_EXPORT_SF2_EN } from "./export-sf2-notice";

const en = () => langueCourante() === "en";
const sansExtension = (nom: string): string => nom.replace(/\.[^./\\]*$/, "");

export const fiches: FicheAudio[] = ([
  fiche({
    id: "export-sf2", nomDicte: "écrire la fonte sonore", nomDicteEn: "sound font export", nom: "Export SF2", nomEn: "SF2 Export",
    univers: "Sorties", famille: "Export",
    resume: "Écrit les presets reçus en un fichier SoundFont 2, lisible par un lecteur SoundFont.",
    resumeEn: "Writes the received presets as a SoundFont 2 file, readable by a SoundFont player.",
    notice: NOTICE_EXPORT_SF2,
    noticeEn: NOTICE_EXPORT_SF2_EN,
    etiquettes: ["sf2", "soundfont", "preset", "exporter"],
    entrees: [{ nom: "SoundFont", nomEn: "SoundFont", type: "soundfont" }],
    sorties: [{ nom: "Chemin", nomEn: "Path", type: "texte" }],
    parametres: [
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "presets.sf2",
        doc: "Nom du fichier, écrit dans le répertoire de travail ; « .sf2 » est ajouté s'il manque. Sans son extension, c'est aussi le nom de la banque, celui qu'un lecteur SoundFont montre.",
        docEn: "Name of the file, written in the working directory; « .sf2 » is added if missing. Without its extension, it is also the bank's name, the one a SoundFont player shows." },
    ],
    async executer(ctx) {
      const api = (globalThis as { window?: { api?: { ecrireFichier?: (c: string, o: Uint8Array) => Promise<unknown> } } }).window?.api;
      if (!api?.ecrireFichier) return { valeurs: [null], message: traduire("msg.n_cessite_electron") };
      const recus = ctx.entree(0);
      if (!estSoundFontAttic(recus) || estVide(recus)) {
        return { valeurs: [null], erreur: true, message: en() ? "No preset received." : "Aucun preset reçu." };
      }
      const brut = ctx.paramTexte("Nom", "presets.sf2").trim() || "presets.sf2";
      const nom = /\.sf2$/i.test(brut) ? brut : `${brut}.sf2`;
      const cible = cheminDansTravail(ctx.repertoireTravail, nom);
      if (!cible.ok) return { valeurs: [null], message: cible.message };

      let octets: ArrayBuffer;
      try {
        octets = recus.fichier ? renommerOctetsSF2(recus.fichier.octets, sansExtension(nom)) : ecrirePresetsAttic(recus.presets, sansExtension(nom)).octets;
      } catch (e) {
        const raison = (e as Error).message;
        return { valeurs: [null], erreur: true, message: en() ? `Not written: ${raison}.` : `Non écrit : ${raison}.` };
      }
      const relu = analyserSF2(octets);
      const manquants = rangsDe(recus).filter((p) => !relu.presets.some((q) => q.banque === p.banque && q.programme === p.programme));
      if (manquants.length > 0) {
        const liste = manquants.map(nomDeRang).join(", ");
        return { valeurs: [null], erreur: true, message: en() ? `Not written: the file reads back without ${liste}.` : `Non écrit : le fichier se relit sans ${liste}.` };
      }
      const ok = await api.ecrireFichier(cible.chemin, new Uint8Array(octets));
      if (!ok) return { valeurs: [null], message: traduire("msg.sfz.echec", nom) };

      const n = relu.presets.length, s = n > 1 ? "s" : "";
      const rangs = listeCoupee(relu.presets.map(nomDeRang));
      const mo = enMo(octets.byteLength).toFixed(2);
      const echantillons = relu.echantillons.length;
      return {
        valeurs: [cible.chemin],
        message: en()
          ? `${nom} written · ${n} preset${s} (${rangs}) · ${echantillons} samples · ${mo} MB`
          : `${nom} écrit · ${n} preset${s} (${rangs}) · ${echantillons} échantillons · ${mo.replace(".", ",")} Mo`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

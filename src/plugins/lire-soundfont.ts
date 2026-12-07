// plugins/lire-soundfont.ts — Un fichier SoundFont 2 posé sur le câble « SoundFont », tel qu'il est.
//
// LOT 2 DE LA FUSION DE SOUNDFONT, décisions 1 et 3 de Fabien du 2026-12-04 : les fichiers `.sf2`
// entrent dans la fusion, et le SoundFont chargé reste hors du résultat, sauf à le poser ici. Le
// fichier n'est ni relu en presets ni réécrit : ses octets voyagent tels quels, avec ses rangs lus
// dans ses en-têtes de preset (`audio/soundfont-attic-ecrit.ts`).
//
// LE SOUNDFONT CHARGÉ N'EST PAS RECOPIÉ : la valeur désigne ses octets d'origine, que le chargement
// garde (`bufferOriginal`), et que rien ne modifie.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { enMo } from "../core/octets";
import { valeurDeFichier } from "../audio/soundfont-attic-ecrit";
import { sf2Chargee, sf2Nom } from "./soundfontGlobal";
import { NOTICE_LIRE_SF2, NOTICE_LIRE_SF2_EN } from "./lire-soundfont-notice";

const en = () => langueCourante() === "en";
const echec = (fr: string, anglais: string) => ({ valeurs: [null], erreur: true, message: en() ? anglais : fr });
type Lecteur = (chemin: string) => Promise<{ donnees?: Uint8Array; nom?: string } | null>;

const sourceDans = (data: Record<string, unknown>) =>
  String(((data.parametres ?? {}) as Record<string, unknown>)["Source"] ?? "fichier").toLowerCase();

export const fiches: FicheAudio[] = ([
  fiche({
    id: "lire-soundfont", nomDicte: "lire une fonte sonore", nomDicteEn: "read sound font", nom: "Lire un SoundFont", nomEn: "Read SoundFont",
    univers: "Entrées", famille: "Audio",
    resume: "Pose un fichier SoundFont 2, ou le SoundFont chargé, sur un câble « SoundFont », tel qu'il est.",
    resumeEn: "Puts a SoundFont 2 file, or the loaded SoundFont, on a « SoundFont » cable, as it is.",
    notice: NOTICE_LIRE_SF2,
    noticeEn: NOTICE_LIRE_SF2_EN,
    etiquettes: ["sf2", "soundfont", "charger", "fichier"],
    entrees: [],
    sorties: [{ nom: "SoundFont", nomEn: "SoundFont", type: "soundfont" }],
    parametres: [
      { nom: "Source", nomEn: "Source", type: "choix", options: ["Fichier .sf2", "SoundFont chargé"], optionsEn: ["SF2 file", "Loaded SoundFont"],
        optionIds: ["fichier", "charge"], defaut: "Fichier .sf2", defautEn: "SF2 file",
        doc: "« Fichier .sf2 » lit le fichier que désigne « Fichier ». « SoundFont chargé » pose le SoundFont chargé par la barre d'outils.",
        docEn: "« SF2 file » reads the file « File » designates. « Loaded SoundFont » puts the SoundFont loaded from the toolbar." },
      { nom: "Fichier", nomEn: "File", type: "fichier", extensions: ["sf2"], defaut: "",
        inerte: (data: Record<string, unknown>) => ["charge", "soundfont chargé", "loaded soundfont"].includes(sourceDans(data)),
        inerteRaison: "« Source » vaut « SoundFont chargé » : c'est le SoundFont de la barre d'outils qui est posé.",
        inerteRaisonEn: "« Source » is « Loaded SoundFont »: the toolbar's SoundFont is put.",
        doc: "Le fichier SoundFont 2 à lire, quand « Source » vaut « Fichier .sf2 ».",
        docEn: "The SoundFont 2 file to read, when « Source » is « SF2 file »." },
    ],
    async executer(ctx) {
      let nom: string, octets: ArrayBuffer;
      if (ctx.paramTexte("Source", "fichier") === "charge") {
        const charge = sf2Chargee();
        if (!charge) return echec("Aucun SoundFont chargé.", "No SoundFont loaded.");
        nom = sf2Nom() || "SoundFont";
        octets = charge.bufferOriginal;
      } else {
        const chemin = ctx.paramTexte("Fichier", "").trim();
        if (!chemin) return echec("Aucun fichier désigné.", "No file designated.");
        const lire = (globalThis as { window?: { api?: { lireBinaire?: Lecteur } } }).window?.api?.lireBinaire;
        if (!lire) return { valeurs: [null], message: traduire("msg.n_cessite_electron") };
        const lu = await lire(chemin);
        if (!lu?.donnees) return echec(`Lecture impossible : ${chemin}`, `Cannot read: ${chemin}`);
        nom = lu.nom || chemin.split(/[\\/]/).pop() || chemin;
        octets = lu.donnees.buffer.slice(lu.donnees.byteOffset, lu.donnees.byteOffset + lu.donnees.byteLength) as ArrayBuffer;
      }
      let valeur;
      try {
        valeur = valeurDeFichier(nom, octets);
      } catch (e) {
        return echec(`${nom} n'est pas un fichier SoundFont 2 lisible : ${(e as Error).message}`, `${nom} is not a readable SoundFont 2 file: ${(e as Error).message}`);
      }
      const n = valeur.fichier!.rangs.length, s = n > 1 ? "s" : "";
      const mo = enMo(octets.byteLength).toFixed(1);
      return { valeurs: [valeur], message: en() ? `${nom} · ${n} preset${s} · ${mo} MB` : `${nom} · ${n} preset${s} · ${mo.replace(".", ",")} Mo` };
    },
  }),
] as FicheAudio[]).map(avecDoc);

// plugins/fusion-dossier-soundfont.ts — Les SoundFont d'un dossier et de ses sous-dossiers, réunies en une seule.
//
// LA DEMANDE DE FABIEN, 2026-12-08 : « une entrée qui est un répertoire contenant plusieurs SoundFont ;
// le nœud parcourt tous ses sous-répertoires ; un répertoire de sortie ; un nom pour la nouvelle
// SoundFont ». Ses quatre décisions du même jour : un réglage tranche un rang déjà pris, « Changer de
// banque » par défaut (`audio/sf2-fusion-dossier.ts`) ; un fichier identique à un autre n'entre
// qu'une fois, et un fichier illisible est écarté, tous deux nommés
// (`fusion-dossier-soundfont-lecture.ts`) ; un fichier de sortie déjà présent est remplacé.
//
// LA FUSION EST CELLE DE DEUX FICHIERS, À N FICHIERS (`fusionnerPlusieursOctetsSF2`) : chaque
// enregistrement recopié tel quel, seuls les renvois décalés, et le rang d'un preset déplacé écrit
// dans son en-tête.
//
// LE FICHIER SE RELIT AVANT DE S'ÉCRIRE : chaque preset retenu doit s'y retrouver, à son rang final et
// sous son nom, et aucun autre ; sinon rien n'est écrit. Le journal dit, preset par preset, où chacun
// est allé, ou pourquoi il n'y est pas.
//
// LE DOSSIER DE SORTIE NE PEUT PAS ÊTRE DANS LE DOSSIER D'ENTRÉE : la SoundFont écrite y serait relue
// à la fusion suivante, et réunie à elle-même.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { enMo } from "../core/octets";
import { fusionnerPlusieursOctetsSF2, rangsDuFichier, type RangSF2 } from "../audio/sf2-fusion-octets";
import { planifierRangs, rangsAttendus, type PlanDuDossier, type RegleDuDossier } from "../audio/sf2-fusion-dossier";
import { valeurDeFichier } from "../audio/soundfont-attic-ecrit";
import { nomDeRang } from "../audio/soundfont-attic";
import { ecrireOuLever } from "./pont-electron";
import { listeCoupee } from "./presets-recus";
import { lireDossierSF2, type FichierLu, type FichierRetenu, type PontDuDossier } from "./fusion-dossier-soundfont-lecture";
import { NOTICE_FUSION_DOSSIER_SF2, NOTICE_FUSION_DOSSIER_SF2_EN } from "./fusion-dossier-soundfont-notice";

const en = () => langueCourante() === "en";
const SORTIES = 3;
const echec = (fr: string, anglais: string) => ({ valeurs: Array(SORTIES).fill(null), erreur: true, message: en() ? anglais : fr });
const sansExtension = (nom: string): string => nom.replace(/\.[^./\\]*$/, "");
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Un dossier sous un autre, ou le même : la casse, le sens des séparateurs et le séparateur final ne comptent pas. */
export function dansLeDossier(dossier: string, parent: string): boolean {
  const norme = (x: string) => x.trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const d = norme(dossier), p = norme(parent);
  return d === p || d.startsWith(`${p}/`);
}

/** Le journal : une ligne par fichier écarté, et une par preset de chaque fichier gardé. */
function journalDe(lus: readonly FichierLu[], retenus: readonly FichierRetenu[], plan: PlanDuDossier): string {
  const lignes: string[] = [];
  const rang = (r: RangSF2) => nomDeRang(r);
  for (const lu of lus) {
    if ("identiqueA" in lu) lignes.push(en() ? `${lu.relatif} · identical to ${lu.identiqueA}, left out` : `${lu.relatif} · identique à ${lu.identiqueA}, ignoré`);
    else if ("illisible" in lu) lignes.push(en() ? `${lu.relatif} · unreadable: ${lu.illisible}` : `${lu.relatif} · illisible : ${lu.illisible}`);
    else {
      const k = retenus.indexOf(lu.retenu);
      lu.retenu.presets.forEach((p, i) => {
        const tete = `${lu.relatif} · ${rang(p)} « ${p.nom} »`;
        const ecarte = plan.ecartes.find((e) => e.fichier === k && e.index === i);
        const vers = plan.parts[k].deplaces.get(i);
        if (ecarte) {
          const par = ecarte.par === null ? null : retenus[ecarte.par].relatif;
          lignes.push(par === null
            ? (en() ? `${tete} discarded, no free rank` : `${tete} écarté, aucun rang libre`)
            : (en() ? `${tete} discarded, rank held by ${par}` : `${tete} écarté, rang tenu par ${par}`));
        } else lignes.push(vers ? `${tete} → ${rang(vers)}` : tete);
      });
    }
  }
  return lignes.join("\n");
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "fusion-dossier-soundfont", nomDicte: "fusion d'un dossier de fontes sonores", nomDicteEn: "sound font folder merge",
    nom: "Fusion d'un dossier de SoundFont", nomEn: "SoundFont Folder Merge",
    univers: "Traitement", famille: "Effets",
    resume: "Réunit en un seul fichier les SoundFont d'un dossier et de tous ses sous-dossiers, et l'écrit dans le dossier de sortie.",
    resumeEn: "Joins into a single file the SoundFonts of a folder and of all its subfolders, and writes it to the output folder.",
    notice: NOTICE_FUSION_DOSSIER_SF2,
    noticeEn: NOTICE_FUSION_DOSSIER_SF2_EN,
    etiquettes: ["sf2", "soundfont", "fusionner", "réunir", "dossier", "banque"],
    entrees: [],
    sorties: [
      { nom: "SoundFont", nomEn: "SoundFont", type: "soundfont" },
      { nom: "Chemin", nomEn: "Path", type: "texte" },
      { nom: "Journal", nomEn: "Log", type: "texte" },
    ],
    // Le résultat dépend du contenu d'un dossier du disque, que les empreintes du cache ne regardent pas.
    jamaisCache: true,
    parametres: [
      { nom: "Dossier d'entrée", nomEn: "Input folder", type: "dossier", defaut: "", defautEn: "",
        doc: "Le dossier dont les fichiers .sf2 sont réunis, ceux de tous ses sous-dossiers compris, dans l'ordre alphabétique de leurs chemins.",
        docEn: "The folder whose .sf2 files are joined, those of all its subfolders included, in the alphabetical order of their paths." },
      { nom: "Dossier de sortie", nomEn: "Output folder", type: "dossier", defaut: "", defautEn: "",
        doc: "Le dossier où le fichier réuni est écrit ; un fichier de ce nom qui s'y trouve déjà est remplacé. Il ne peut être ni le dossier d'entrée ni l'un de ses sous-dossiers.",
        docEn: "The folder where the joined file is written; a file of that name already there is replaced. It can be neither the input folder nor one of its subfolders." },
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "fusion.sf2",
        doc: "Le nom du fichier écrit ; « .sf2 » est ajouté s'il manque. Sans son extension, c'est aussi le nom de la banque, celui qu'un lecteur SoundFont montre.",
        docEn: "The name of the written file; « .sf2 » is added if missing. Without its extension, it is also the bank's name, the one a SoundFont player shows." },
      { nom: "En cas de doublon", nomEn: "On duplicate", type: "choix",
        options: ["Changer de banque", "Déplacer le preset", "Le premier l'emporte", "Refuser"],
        optionsEn: ["Change bank", "Move the preset", "First one wins", "Refuse"],
        optionIds: ["banque", "preset", "premier", "refuser"], defaut: "Changer de banque", defautEn: "Change bank",
        doc: "Ce que devient un preset dont la banque et le programme sont déjà pris par un fichier précédent. « Changer de banque » fait passer tout son fichier dans la première banque où chacun de ses programmes est libre. « Déplacer le preset » ne déplace que lui, au premier rang libre. « Le premier l'emporte » l'écarte. « Refuser » ne rend rien, et le message nomme les rangs pris. Un kit de percussions garde sa banque, et prend le premier programme libre.",
        docEn: "What becomes of a preset whose bank and program are already taken by an earlier file. « Change bank » moves its whole file into the first bank where each of its programs is free. « Move the preset » moves only that preset, to the first free rank. « First one wins » discards it. « Refuse » returns nothing, and the message names the taken ranks. A percussion kit keeps its bank, and takes the first free program." },
    ],
    async executer(ctx) {
      const api = (globalThis as { window?: { api?: Partial<PontDuDossier> } }).window?.api;
      if (!api?.lireDossier || !api.lireBinaire || !api.ecrireFichier) {
        return { valeurs: Array(SORTIES).fill(null), erreur: true, message: traduire("msg.n_cessite_electron") };
      }
      const pont = api as PontDuDossier;
      const entree = ctx.paramTexte("Dossier d'entrée", "").trim();
      const sortie = ctx.paramTexte("Dossier de sortie", "").trim();
      if (!entree) return echec("Aucun dossier d'entrée choisi.", "No input folder chosen.");
      if (!sortie) return echec("Aucun dossier de sortie choisi.", "No output folder chosen.");
      if (dansLeDossier(sortie, entree)) {
        return echec("Le dossier de sortie est dans le dossier d'entrée : le fichier écrit y serait relu à la fusion suivante.",
          "The output folder is inside the input folder: the written file would be read again at the next merge.");
      }
      const brut = ctx.paramTexte("Nom", "fusion.sf2").trim() || "fusion.sf2";
      const nom = /\.sf2$/i.test(brut) ? brut : `${brut}.sf2`;
      const regle = ctx.paramTexte("En cas de doublon", "banque") as RegleDuDossier;

      const lus = await lireDossierSF2(pont, entree, (texte) => ctx.onProgress?.(texte));
      if (!lus) return echec(`Dossier illisible : ${entree}`, `Folder unreadable: ${entree}`);
      const retenus = lus.flatMap((l) => ("retenu" in l ? [l.retenu] : []));
      const identiques = lus.filter((l) => "identiqueA" in l).map((l) => l.relatif);
      const illisibles = lus.flatMap((l) => ("illisible" in l ? [`${l.relatif} (${l.illisible})`] : []));
      if (retenus.length === 0) {
        const suite = illisibles.length ? ` ${en() ? "Unreadable" : "Illisibles"} : ${listeCoupee(illisibles)}.` : "";
        return echec(`Aucun fichier .sf2 lisible dans ce dossier ni dans ses sous-dossiers.${suite}`, `No readable .sf2 file in this folder or its subfolders.${suite}`);
      }

      const presets = retenus.map((r) => r.presets);
      const plan = planifierRangs(presets, regle);
      if (plan.doublons.length > 0) {
        const liste = listeCoupee(plan.doublons);
        return echec(`Refusé : ${pluriel(plan.doublons.length, "rang")} déjà pris, ${liste}.`,
          `Refused: ${plan.doublons.length} rank${plan.doublons.length > 1 ? "s" : ""} already taken, ${liste}.`);
      }
      let fusion;
      try {
        fusion = fusionnerPlusieursOctetsSF2(retenus.map((r, k) => ({ octets: r.octets, ...plan.parts[k] })), sansExtension(nom));
      } catch (e) {
        const raison = (e as Error).message;
        return echec(`Fusion impossible : ${raison}.`, `Merge impossible: ${raison}.`);
      }
      const { octets, sm24Laisse } = fusion;
      // Relu avant d'écrire, comme un ensemble : un preset perdu est seul nommé, pas tous ceux qui le suivent.
      const attendus = rangsAttendus(presets, plan);
      const cle = (p: { banque: number; programme: number; nom: string }) => `${nomDeRang(p)} « ${p.nom} »`;
      const enTrop = rangsDuFichier(octets).map(cle);
      const manquants = attendus.map(cle).filter((c) => { const i = enTrop.indexOf(c); if (i >= 0) enTrop.splice(i, 1); return i < 0; });
      if (manquants.length > 0 || enTrop.length > 0) {
        const sans = manquants.length ? listeCoupee(manquants) : "", plus = enTrop.length ? listeCoupee(enTrop) : "";
        return echec(`Non écrit : le fichier se relit${sans && ` sans ${sans}`}${sans && plus && ","}${plus && ` avec en trop ${plus}`}.`,
          `Not written: the file reads back${sans && ` without ${sans}`}${sans && plus && ","}${plus && ` with ${plus} in excess`}.`);
      }
      const chemin = `${sortie.replace(/[\\/]+$/, "")}/${nom}`;
      try {
        await ecrireOuLever(pont, chemin, new Uint8Array(octets));
      } catch (e) {
        return { valeurs: Array(SORTIES).fill(null), erreur: true, message: (e as Error).message };
      }

      const n = attendus.length, d = plan.deplaces.length;
      const ecartes = plan.ecartes.map((e) => `${retenus[e.fichier].relatif} « ${e.nom} »`);
      const morceaux = [
        en() ? `${nom} written` : `${nom} écrit`,
        en() ? `${n} preset${n > 1 ? "s" : ""} from ${retenus.length} file${retenus.length > 1 ? "s" : ""}` : `${pluriel(n, "preset")} de ${pluriel(retenus.length, "fichier")}`,
      ];
      if (d > 0) morceaux.push(en() ? `${d} moved` : `${d} ${d > 1 ? "déplacés" : "déplacé"}`);
      if (ecartes.length > 0) morceaux.push(en() ? `${ecartes.length} discarded: ${listeCoupee(ecartes)}` : `${ecartes.length} ${ecartes.length > 1 ? "écartés" : "écarté"} : ${listeCoupee(ecartes)}`);
      if (identiques.length > 0) {
        const s = identiques.length > 1 ? "s" : "";
        morceaux.push(en() ? `${identiques.length} identical file${s} left out: ${listeCoupee(identiques)}` : `${identiques.length} fichier${s} identique${s} ignoré${s} : ${listeCoupee(identiques)}`);
      }
      if (illisibles.length > 0) morceaux.push(en() ? `${illisibles.length} unreadable: ${listeCoupee(illisibles)}` : `${illisibles.length} ${illisibles.length > 1 ? "illisibles" : "illisible"} : ${listeCoupee(illisibles)}`);
      if (sm24Laisse) morceaux.push(en() ? "24-bit samples brought to 16 bits" : "échantillons de 24 bits ramenés à 16");
      const mo = enMo(octets.byteLength).toFixed(1);
      morceaux.push(en() ? `${mo} MB` : `${mo.replace(".", ",")} Mo`);
      return {
        valeurs: [valeurDeFichier(nom, octets), chemin, journalDe(lus, retenus, plan)],
        message: morceaux.join(" · "),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

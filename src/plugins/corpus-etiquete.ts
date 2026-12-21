// plugins/corpus-etiquete.ts — Trois nœuds pour avoir un corpus à étiquettes : le fabriquer, le lire,
// l'écrire. La suite, réunir, décrire, partager, est dans `corpus-apprentissage.ts`.
//
// DÉCISIONS E3 ET E5 DE FABIEN DU 2026-12-21 : un corpus est un dossier, avec une table qu'un tableur
// ouvre ; et le premier corpus est fabriqué ici, pour que chacun puisse apprendre sans rien chercher.
//
// CE N'EST PAS « LIRE UN CORPUS », qui lit des pièces à voix pour l'harmonie, une voix par piste, et écarte
// celles qui n'ont pas le bon nombre de voix : ici, l'instrument de chaque note et la batterie comptent.

import { ErreurAnnulation } from "../core/annulation";
import { resoudreGraine } from "../core/hasard";
import { choixLangues } from "../core/langues";
import { corpusDExercice } from "../audio/apprentissage/corpus-exercice";
import { TableIllisible } from "../audio/apprentissage/table-corpus";
import type { FicheAudio } from "../audio/types-domaine";
import { compte, corpusRecu, dire, en, pieces, premiers } from "./corpus-recu";
import {
  NOTICE_CORPUS_EXERCICE, NOTICE_CORPUS_EXERCICE_EN, NOTICE_ECRIRE, NOTICE_ECRIRE_EN, NOTICE_LIRE, NOTICE_LIRE_EN,
} from "./corpus-etiquete-notices";
import { ecrireLeCorpus, etatDuDossier, lireLeCorpus, TABLE } from "./corpus-sur-disque";
import { fiche } from "./fiche";
import { assainirNomFichier } from "./lotGlobal";
import { avecDoc } from "./notices";
import { cheminDansTravail } from "./pont-electron";

export const FAMILLE_MODELE = "Générateur de modèle";
/** Le dossier des corpus écrits sans dossier désigné, sous le répertoire de travail. */
const DOSSIER_DES_CORPUS = "corpus-midi";

const apiDeBureau = () => (typeof window !== "undefined" ? window.api : undefined);

export const fiches: FicheAudio[] = ([
  fiche({
    id: "corpus-exercice", nom: "Corpus d'exercice", nomEn: "Practice Corpus",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Fabrique un corpus de courtes pièces étiquetées par leur genre, pour entraîner un premier modèle.",
    resumeEn: "Makes a corpus of short pieces labelled by genre, to train a first model.",
    notice: NOTICE_CORPUS_EXERCICE, noticeEn: NOTICE_CORPUS_EXERCICE_EN,
    entrees: [],
    sorties: [{ nom: "Corpus", nomEn: "Corpus", type: "corpus" }],
    parametres: [
      { nom: "Pièces", nomEn: "Pieces", type: "nombre", plage: [10, 20000], pas: 10, defaut: 1500,
        doc: "Le nombre de pièces fabriquées. Sous un millier, un modèle a peu d'exemples de chaque genre.",
        docEn: "The number of pieces made. Under a thousand, a model has few examples of each genre." },
      { nom: "Langue des phrases", nomEn: "Language of the phrases", type: "choix",
        ...choixLangues(["fr", "en"]), defaut: "Français", defautEn: "French",
        doc: "La langue du genre et des phrases de chaque pièce, donc celle des demandes que le modèle comprendra.",
        docEn: "The language of the genre and of the phrases of every piece, hence that of the requests the model will understand." },
      { nom: "Jeu", nomEn: "Playing", type: "choix",
        options: ["Sur la grille", "À la main"], optionsEn: ["On the grid", "By hand"], optionIds: ["grille", "main"],
        defaut: "Sur la grille", defautEn: "On the grid",
        doc: "« Sur la grille » pose chaque note à sa place exacte. « À la main » y ajoute des accents, une avance ou un retard, tirés de lois normales : c'est ce qu'un transformeur probabiliste apprend.",
        docEn: "« On the grid » puts every note at its exact place. « By hand » adds accents, and being early or late, drawn from normal laws: that is what a probabilistic transformer learns." },
      { nom: "Graine", nomEn: "Seed", type: "nombre", graine: true, plage: [0, 999999], pas: 1, defaut: 1,
        doc: "La même graine refait le même corpus. À zéro, une graine est tirée à chaque exécution.",
        docEn: "The same seed makes the same corpus again. At zero, a seed is drawn at each run." },
    ],
    async executer(ctx) {
      const n = Math.max(1, Math.round(ctx.paramNombre("Pièces", 1500))), graine = resoudreGraine(ctx.paramNombre("Graine", 1));
      const corpus = corpusDExercice(n, graine, ctx.paramTexte("Langue des phrases", "fr") === "en" ? "en" : "fr", ctx.paramTexte("Jeu", "grille") === "main");
      return { valeurs: [corpus], message: `${pieces(n)} · ${dire("graine", "seed")} ${graine}` };
    },
  }),

  fiche({
    id: "lire-corpus-etiquete", nom: "Lire un corpus étiqueté", nomEn: "Read a Labelled Corpus",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Lit un dossier de fichiers MIDI et sa table d'étiquettes, et les rend en corpus.",
    resumeEn: "Reads a folder of MIDI files and its table of labels, and returns them as a corpus.",
    notice: NOTICE_LIRE, noticeEn: NOTICE_LIRE_EN,
    // Le dossier et sa table changent sur le disque sans qu'aucun réglage ne change : une étiquette
    // corrigée dans un tableur doit se lire au run suivant.
    jamaisCache: true,
    entrees: [],
    sorties: [
      { nom: "Corpus", nomEn: "Corpus", type: "corpus" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
    ],
    parametres: [
      { nom: "Dossier", nomEn: "Folder", type: "dossier", defaut: "", defautEn: "",
        doc: "Le dossier du corpus, celui qui porte « pieces.tsv ». Le bouton « … » ouvre le sélecteur du système.",
        docEn: "The folder of the corpus, the one that holds « pieces.tsv ». The « … » button opens the system picker." },
      { nom: "Limite", nomEn: "Limit", type: "nombre", plage: [0, 100000], pas: 1, defaut: 0,
        doc: "Le nombre de pièces lues, les premières de la table. À zéro, toutes le sont.",
        docEn: "The number of pieces read, the first ones of the table. At zero, all are read." },
    ],
    async executer(ctx) {
      const refus = (message: string) => ({ valeurs: [null, null], erreur: true, message });
      const dossier = ctx.paramTexte("Dossier", "").trim(), api = apiDeBureau();
      if (!dossier) return refus(dire("Aucun dossier choisi.", "No folder chosen."));
      if (!api?.lireDossier || !api?.lireBinaire) return refus(dire("Lire un dossier demande l'application de bureau.", "Reading a folder requires the desktop application."));
      let lu;
      try {
        lu = await lireLeCorpus(api, dossier, Math.max(0, Math.round(ctx.paramNombre("Limite", 0))), en() ? "en" : "fr",
          (faits, total) => ctx.onProgress?.(dire(`Lecture : ${compte(faits)} sur ${compte(total)}`, `Reading: ${compte(faits)} of ${compte(total)}`)));
      } catch (e) {
        if (!(e instanceof TableIllisible)) throw e;
        return refus(e.raison === "vide"
          ? dire(`La table « ${TABLE} » est vide.`, `The table « ${TABLE} » is empty.`)
          : dire(`La table « ${TABLE} » n'a pas de colonne « fichier ».`, `The table « ${TABLE} » has no « file » column.`));
      }
      if (ctx.signal?.aborted) throw new ErreurAnnulation();
      if (!lu) return refus(dire(`Dossier illisible : ${dossier}`, `Unreadable folder: ${dossier}`));
      const { corpus, refuses, introuvables } = lu, n = corpus.pieces.length;
      const rapport = [
        `${corpus.nom} · ${pieces(n)} · ${lu.table ? dire("étiquetées par la table", "labelled by the table") : dire("sans table : aucune étiquette", "no table: no label")}`,
        ...(lu.horsTable > 0 ? [dire(`${compte(lu.horsTable)} fichiers MIDI que la table ne nomme pas`, `${compte(lu.horsTable)} MIDI files the table does not name`)] : []),
        ...(lu.estimees ? [dire(`${compte(lu.estimees)} tonalités estimées sur les notes`, `${compte(lu.estimees)} keys estimated on the notes`)] : []),
        ...(lu.mesuresMultiples ? [dire(`${pieces(lu.mesuresMultiples)} changent de mesure en route : la plus longue est gardée`, `${pieces(lu.mesuresMultiples)} change time signature on the way: the longest is kept`)] : []),
        ...(lu.tonalitesPerdues.length ? [`${dire("tonalités non reconnues", "keys not recognised")} : ${premiers([...new Set(lu.tonalitesPerdues)], 20)}`] : []),
        ...(introuvables.length ? [`${dire("nommés par la table et absents du dossier", "named by the table and missing from the folder")} (${compte(introuvables.length)}) : ${premiers(introuvables, 20)}`] : []),
        ...(refuses.length ? [`${dire("illisibles ou sans note", "unreadable or without a note")} (${compte(refuses.length)}) : ${premiers(refuses, 20)}`] : []),
      ].join("\n");
      if (n === 0) return { valeurs: [null, rapport], erreur: true, message: dire("Aucune pièce lue.", "No piece read.") };
      const manques = refuses.length + introuvables.length;
      return { valeurs: [corpus, rapport], message: `${pieces(n)}${manques ? ` · ${compte(manques)} ${dire("non lues", "not read")}` : ""}` };
    },
  }),

  fiche({
    id: "ecrire-corpus-etiquete", nom: "Écrire un corpus étiqueté", nomEn: "Write a Labelled Corpus",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Écrit un corpus dans un dossier : un fichier MIDI par pièce, et une table d'étiquettes à ouvrir dans un tableur.",
    resumeEn: "Writes a corpus into a folder: one MIDI file per piece, and a table of labels to open in a spreadsheet.",
    notice: NOTICE_ECRIRE, noticeEn: NOTICE_ECRIRE_EN,
    // Le dossier peut avoir été effacé ou rempli depuis : son état ne se lit que sur le disque, et un
    // corpus déjà écrit n'est pas réécrit.
    jamaisCache: true,
    entrees: [{ nom: "Corpus", nomEn: "Corpus", type: "corpus", requis: true }],
    sorties: [{ nom: "Rapport", nomEn: "Report", type: "texte" }],
    parametres: [
      { nom: "Dossier", nomEn: "Folder", type: "dossier", defaut: "", defautEn: "",
        doc: "Le dossier que le corpus remplit. Vide, un dossier du nom du corpus sous « corpus-midi », dans le répertoire de travail.",
        docEn: "The folder the corpus fills. Empty, a folder named after the corpus under « corpus-midi », in the working directory." },
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "", defautEn: "",
        doc: "Le nom du corpus, gardé dans « corpus.json ». Vide, celui que le corpus porte déjà.",
        docEn: "The name of the corpus, kept in « corpus.json ». Empty, the one the corpus already has." },
      { nom: "Si un corpus s'y trouve", nomEn: "If a corpus is there", type: "choix",
        options: ["Erreur", "Écraser"], optionsEn: ["Error", "Overwrite"], optionIds: ["erreur", "ecraser"], defaut: "Erreur", defautEn: "Error",
        doc: "« Erreur » laisse en place un autre corpus ; « Écraser » remplace sa table et les fichiers de même nom.",
        docEn: "« Error » leaves another corpus in place; « Overwrite » replaces its table and the files of the same name." },
    ],
    async executer(ctx) {
      const refus = (message: string) => ({ valeurs: [null], erreur: true, message });
      const recu = corpusRecu(ctx.entree(0), "Corpus");
      if (!recu.corpus) return { valeurs: [null], ...recu.suite };
      const { corpus } = recu, api = apiDeBureau();
      if (!api?.ecrireFichier || !api?.lireBinaire) return refus(dire("Écrire un corpus demande l'application de bureau.", "Writing a corpus requires the desktop application."));
      const nom = ctx.paramTexte("Nom", "").trim() || corpus.nom || "corpus";
      let dossier = ctx.paramTexte("Dossier", "").trim();
      if (!dossier) {
        const cible = cheminDansTravail(ctx.repertoireTravail, `${DOSSIER_DES_CORPUS}/${assainirNomFichier(nom) || "corpus"}`);
        if (!cible.ok) return refus(cible.message);
        dossier = cible.chemin;
      }
      const etat = await etatDuDossier(api, dossier, corpus);
      if (etat === "identique") {
        return { valeurs: [`${dossier}\n${dire("ce corpus y était déjà ; rien n'a été réécrit", "this corpus was already there; nothing was written again")}`], message: dire("déjà écrit", "already written") };
      }
      if (etat === "autre" && ctx.paramTexte("Si un corpus s'y trouve", "erreur") !== "ecraser") {
        return refus(dire(`Un autre corpus est déjà dans ce dossier : ${dossier}`, `Another corpus is already in this folder: ${dossier}`));
      }
      const { ecrites, vides, arrondies } = await ecrireLeCorpus(api, dossier, corpus, nom,
        (faits, total) => ctx.onProgress?.(dire(`Écriture : ${compte(faits)} sur ${compte(total)}`, `Writing: ${compte(faits)} of ${compte(total)}`)));
      const rapport = [
        dossier, `${nom} · ${pieces(ecrites)}`,
        ...(vides ? [dire(`${pieces(vides)} sans note, non écrites`, `${pieces(vides)} without a note, not written`)] : []),
        ...(arrondies ? [dire(`${compte(arrondies)} notes arrondies au demi-ton`, `${compte(arrondies)} notes rounded to the semitone`)] : []),
      ].join("\n");
      return { valeurs: [rapport], message: `${pieces(ecrites)} · ${dossier}` };
    },
  }),
] as FicheAudio[]).map(avecDoc);

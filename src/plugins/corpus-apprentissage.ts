// plugins/corpus-apprentissage.ts — Trois nœuds entre un corpus et un apprentissage : réunir, décrire,
// partager.
//
// LE PARTAGE EST UN NŒUD, ET NON UN RÉGLAGE de l'apprentissage, demande de Fabien du 2026-12-21 : « Le
// train test doit être apparent ». Les trois parts sont trois câbles, qu'on branche où l'on veut, et
// l'on voit ce que chacune contient.

import { resoudreGraine } from "../core/hasard";
import { choixLangues, LANGUE_AUTO } from "../core/langues";
import { decrire, compterLesEtiquettes, PIECES_PAR_VALEUR, PIECES_POUR_APPRENDRE, reunir } from "../audio/apprentissage/description";
import { nomDeCle } from "../audio/apprentissage/etiquettes";
import { partager, type Part } from "../audio/apprentissage/partage";
import { PARTS } from "../audio/apprentissage/parts";
import type { Corpus } from "../audio/corpus";
import type { FicheAudio } from "../audio/types-domaine";
import { compte, corpusRecu, dire, enMesures, ligneDEtiquette, pieces, pourCent, premiers } from "./corpus-recu";
import { FAMILLE_MODELE } from "./corpus-etiquete";
import {
  NOTICE_DECRIRE, NOTICE_DECRIRE_EN, NOTICE_PARTAGER, NOTICE_PARTAGER_EN, NOTICE_REUNIR, NOTICE_REUNIR_EN,
} from "./corpus-etiquete-notices";
import { fiche } from "./fiche";
import type { AffichageDuCorpus, AffichageDuPartage } from "./formes-des-canaux";
import { avecDoc } from "./notices";

const NUMEROS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

const nomDePart = (p: Part) => ({
  apprentissage: dire("apprentissage", "training"), validation: "validation", test: "test",
})[p];

export const fiches: FicheAudio[] = ([
  fiche({
    id: "reunir-corpus", nom: "Réunir des corpus", nomEn: "Join Corpora",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Réunit plusieurs corpus en un seul, chaque pièce gardant ses étiquettes et le nom de son corpus d'origine.",
    resumeEn: "Joins several corpora into one, every piece keeping its labels and the name of its corpus of origin.",
    notice: NOTICE_REUNIR, noticeEn: NOTICE_REUNIR_EN,
    entrees: NUMEROS.map((n) => ({ nom: `Corpus ${n}`, nomEn: `Corpus ${n}`, type: "corpus", requis: false })),
    entreesExtensibles: { min: 2, defaut: 2 },
    sorties: [
      { nom: "Corpus", nomEn: "Corpus", type: "corpus" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
    ],
    parametres: [],
    async executer(ctx) {
      const recus: { n: number; corpus: Corpus }[] = [];
      for (const n of NUMEROS) {
        const v = ctx.entree(n - 1);
        if (v === null || v === undefined) continue;
        const recu = corpusRecu(v, `Corpus ${n}`);
        if (!recu.corpus) return { valeurs: [null, null], ...recu.suite };
        recus.push({ n, corpus: recu.corpus });
      }
      if (recus.length === 0) return { valeurs: [null, null], erreur: true, message: dire("Aucun corpus en entrée.", "No corpus on the inputs.") };
      const nomDe = (i: number) => `Corpus ${recus[i].n}`, reuni = reunir(recus.map((r) => r.corpus), nomDe);
      const langue = recus[0].corpus.langue ?? "fr";
      const rapport = [
        `${pieces(reuni.pieces.length)} · ${compte(recus.length)} corpus`,
        ...recus.map((r, i) => `${r.corpus.nom || nomDe(i)} : ${pieces(r.corpus.pieces.length)}`
          + ((r.corpus.langue ?? "fr") !== langue ? ` · ${dire("étiquettes dans une autre langue que le premier", "labels in another language than the first")}` : "")),
      ].join("\n");
      return { valeurs: [reuni, rapport], message: `${pieces(reuni.pieces.length)} · ${compte(recus.length)} corpus` };
    },
  }),

  fiche({
    id: "decrire-corpus", nom: "Décrire un corpus", nomEn: "Describe a Corpus",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Lit dans les notes de chaque pièce son tempo, sa mesure, son mode, son instrument et sa batterie, et montre ce que le corpus contient.",
    resumeEn: "Reads in the notes of every piece its tempo, time signature, mode, instrument and drums, and shows what the corpus contains.",
    notice: NOTICE_DECRIRE, noticeEn: NOTICE_DECRIRE_EN,
    entrees: [{ nom: "Corpus", nomEn: "Corpus", type: "corpus", requis: true }],
    sorties: [
      { nom: "Corpus", nomEn: "Corpus", type: "corpus" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
    ],
    parametres: [
      { nom: "Langue des étiquettes", nomEn: "Language of the labels", type: "choix",
        ...choixLangues([LANGUE_AUTO, "fr", "en"]), defaut: "Automatique", defautEn: "Automatic",
        doc: "La langue des étiquettes lues dans les notes : « lent » ou « slow », « avec batterie » ou « with drums ». Automatique : celle des phrases du corpus.",
        docEn: "The language of the labels read in the notes. In English: « slow », « with drums ». In French: their translation. Automatic: that of the phrases of the corpus." },
    ],
    async executer(ctx) {
      const recu = corpusRecu(ctx.entree(0), "Corpus");
      if (!recu.corpus) return { valeurs: [null, null], ...recu.suite };
      const choix = ctx.paramTexte("Langue des étiquettes", LANGUE_AUTO), l = choix === "fr" || choix === "en" ? choix : recu.corpus.langue ?? "fr";
      const { corpus, description: d } = decrire(recu.corpus, l);
      const petit = d.pieces < PIECES_POUR_APPRENDRE;
      const rapport = [
        `${pieces(d.pieces)} · ${compte(d.notes)} notes · ${enMesures(d.mesures)} · ${compte(Math.round(d.secondes / 60))} min`,
        "", ...d.etiquettes.map((e) => ligneDEtiquette(e, l)), "",
        `${compte(d.phrases)} phrases · ${compte(d.mots)} ${dire("mots différents", "different words")}`,
        ...(d.sansPhrase ? [dire(`${pieces(d.sansPhrase)} sans phrase`, `${pieces(d.sansPhrase)} without a phrase`)] : []),
        ...(d.motsUniques.length ? [`${dire("mots dits par une seule pièce", "words said by a single piece")} (${compte(d.motsUniques.length)}) : ${premiers(d.motsUniques, 20)}`] : []),
        ...(d.doublons ? [dire(`${pieces(d.doublons)} aux mêmes notes qu'une autre, au ton près`, `${pieces(d.doublons)} with the same notes as another, in any key`)] : []),
        ...(d.rares.length ? [`${dire(`valeurs sous ${PIECES_PAR_VALEUR} pièces, mal apprises`, `values under ${PIECES_PAR_VALEUR} pieces, badly learned`)} (${compte(d.rares.length)}) : ${premiers(d.rares.map((r) => `${nomDeCle(r.cle, l)} ${r.valeur} ${r.n}`), 20)}`] : []),
        ...(petit ? [dire(`petit corpus : sous ${compte(PIECES_POUR_APPRENDRE)} pièces, un modèle risque de le retenir par cœur`, `small corpus: under ${compte(PIECES_POUR_APPRENDRE)} pieces, a model may learn it by heart`)] : []),
      ].join("\n");
      const affichage: AffichageDuCorpus = { etiquettes: d.etiquettes.map((e) => ({ ...e, cle: nomDeCle(e.cle, l) })), pieces: d.pieces, rare: PIECES_PAR_VALEUR };
      return {
        valeurs: [corpus, rapport], affichage: { ...affichage },
        message: `${pieces(d.pieces)} · ${compte(d.etiquettes.length)} ${dire("étiquettes", "labels")}`
          + (d.rares.length ? ` · ${compte(d.rares.length)} ${dire("valeurs rares", "rare values")}` : "") + (petit ? ` · ${dire("petit corpus", "small corpus")}` : ""),
      };
    },
  }),

  fiche({
    id: "partager-corpus", nom: "Partager un corpus", nomEn: "Split a Corpus",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Partage un corpus en trois parts, apprentissage, validation et test, et montre ce que chacune contient.",
    resumeEn: "Splits a corpus into three parts, training, validation and test, and shows what each contains.",
    notice: NOTICE_PARTAGER, noticeEn: NOTICE_PARTAGER_EN,
    entrees: [{ nom: "Corpus", nomEn: "Corpus", type: "corpus", requis: true }],
    sorties: [
      { nom: "Apprentissage", nomEn: "Training", type: "corpus" },
      { nom: "Validation", nomEn: "Validation", type: "corpus" },
      { nom: "Test", nomEn: "Test", type: "corpus" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
    ],
    parametres: [
      { nom: "Validation", nomEn: "Validation", type: "curseur", plage: [1, 40], pas: 1, defaut: 10, unite: "%",
        doc: "La part des pièces qui surveille l'apprentissage, sans être apprise.",
        docEn: "The share of the pieces that watches the training, without being learned." },
      { nom: "Test", nomEn: "Test", type: "curseur", plage: [1, 40], pas: 1, defaut: 10, unite: "%",
        doc: "La part des pièces gardée pour éprouver le modèle une fois appris.",
        docEn: "The share of the pieces kept to try the model once trained." },
      { nom: "Façon", nomEn: "Method", type: "choix",
        options: ["Au hasard", "Alliances jamais vues"], optionsEn: ["At random", "Combinations never seen"], optionIds: ["hasard", "alliances"],
        defaut: "Au hasard", defautEn: "At random",
        doc: "« Au hasard » tire les pièces du test ; « Alliances jamais vues » y met des réunions entières d'étiquettes, que l'apprentissage ne rencontre pas.",
        docEn: "« At random » draws the pieces of the test; « Combinations never seen » puts whole combinations of labels there, which the training does not meet." },
      { nom: "Graine", nomEn: "Seed", type: "nombre", graine: true, plage: [0, 999999], pas: 1, defaut: 1,
        doc: "La même graine sur le même corpus rend les mêmes parts. À zéro, une graine est tirée à chaque exécution.",
        docEn: "The same seed on the same corpus returns the same parts. At zero, a seed is drawn at each run." },
    ],
    async executer(ctx) {
      const refus = (message: string) => ({ valeurs: [null, null, null, null], erreur: true, message });
      const recu = corpusRecu(ctx.entree(0), "Corpus");
      if (!recu.corpus) return { valeurs: [null, null, null, null], ...recu.suite };
      const { corpus } = recu, l = corpus.langue ?? "fr", graine = resoudreGraine(ctx.paramNombre("Graine", 1));
      const facon = ctx.paramTexte("Façon", "hasard") === "alliances" ? "alliances" : "hasard";
      const p = partager(corpus, { validation: ctx.paramNombre("Validation", 10) / 100, test: ctx.paramNombre("Test", 10) / 100, facon, graine });
      if (facon === "alliances" && p.alliances.length === 0) {
        return refus(p.cles.length === 0
          ? dire("Aucune étiquette ne varie d'une pièce à l'autre : « Décrire un corpus » les lit dans les notes.", "No label varies from one piece to the next: « Describe a Corpus » reads them in the notes.")
          : dire("Le corpus est trop petit pour mettre des alliances à part.", "The corpus is too small to set combinations aside."));
      }
      const nombres = PARTS.map((x) => p.parts[x].length), vide = PARTS.find((x) => p.parts[x].length === 0);
      if (vide) return refus(dire(`Trop peu de pièces à séparer : la part « ${nomDePart(vide)} » serait vide.`, `Too few pieces to separate: the « ${nomDePart(vide)} » part would be empty.`));
      const comptes = PARTS.map((x) => compterLesEtiquettes(p.parts[x]));
      const etiquettes = compterLesEtiquettes(corpus.pieces).map((e) => ({
        cle: nomDeCle(e.cle, l),
        valeurs: e.valeurs.map(({ valeur }) => ({
          valeur, n: comptes.map((c) => c.find((x) => x.cle === e.cle)?.valeurs.find((v) => v.valeur === valeur)?.n ?? 0),
        })),
      }));
      const inconnues = etiquettes.flatMap((e) => e.valeurs.filter((v) => v.n[0] === 0).map((v) => `${e.cle} ${v.valeur}`));
      const total = corpus.pieces.length;
      const rapport = [
        ...PARTS.map((x, i) => `${nomDePart(x)} : ${pieces(nombres[i])} · ${pourCent(nombres[i] / total)}`),
        ...(p.lies ? [dire(`${compte(p.lies)} groupes de pièces inséparables`, `${compte(p.lies)} groups of pieces kept together`)] : []),
        ...(p.alliances.length ? ["", `${dire("alliances du test", "combinations of the test")} (${compte(p.alliances.length)}), ${p.cles.map((k) => nomDeCle(k, l)).join(" · ")} :`, ...p.alliances.slice(0, 60)] : []),
        ...(inconnues.length ? ["", `${dire("valeurs absentes de l'apprentissage, que le modèle ne saura pas", "values missing from the training, which the model will not know")} : ${premiers(inconnues, 20)}`] : []),
      ].join("\n");
      const affichage: AffichageDuPartage = { nombres, etiquettes, alliances: p.alliances };
      return {
        valeurs: [...PARTS.map((x) => ({ pieces: p.parts[x], nom: corpus.nom, langue: l, part: x })), rapport],
        affichage: { ...affichage },
        message: `${nombres.map(compte).join(" + ")} · ${dire("graine", "seed")} ${graine}`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

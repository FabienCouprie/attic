// plugins/modele-usage.ts — Se servir d'un modèle appris : le reprendre du disque, l'éprouver sur des
// demandes qu'il n'a jamais vues, composer avec lui.
//
// LE CALCUL SE FAIT SUR LE PROCESSEUR, dans des ouvriers (`workers/composer-modele-worker.ts`) : composer ne
// demande pas de carte graphique, et l'épreuve répartit ses demandes entre eux.
//
// RIEN N'EST DIT TENU QUI NE SOIT RELU DANS LES NOTES. Une demande passe par trois lectures : ce que ses mots
// disent, la fiche que le modèle a écrite, et ce que les notes jouent. Le nœud nomme les écarts.

import type { AffichageDuBilan } from "./formes-des-canaux";
import { lireEtiquettes, nomDeCle, nomDInstrument, type Langue } from "../audio/apprentissage/etiquettes";
import { grilleVersSequence, versDo } from "../audio/apprentissage/grille";
import { FORCE_DE_L_IDEE } from "../audio/apprentissage/idee";
import { ceQueDit } from "../audio/apprentissage/lexique";
import { sequenceVersMidiDInstruments } from "../audio/apprentissage/midi-corpus";
import { estModeleMidi, saitQuelqueChose, type ModeleQuiSait } from "../audio/apprentissage/modele";
import { executerTache, nombreDeTaches, perteMoyenne, tachesDEpreuve, type FruitDeTache, type TachesDuModele } from "../audio/apprentissage/taches";
import { demandesDEpreuve, dresserLeBilan, preparerModele, type BilanDEpreuve, type ModelePret, type PieceComposee } from "../audio/apprentissage/usage";
import { Codeur } from "../audio/apprentissage/vocabulaire";
import { PARAMETRE_TONIQUE } from "../audio/cles";
import type { FicheAudio } from "../audio/types-domaine";
import { resoudreGraine } from "../core/hasard";
import { compte, corpusRecu, dire, enMesures, nombre, pieces, pourCent, premiers } from "./corpus-recu";
import { FAMILLE_MODELE } from "./corpus-etiquete";
import { fiche } from "./fiche";
import { parLot } from "./hors-lot";
import { assainirNomFichier } from "./lotGlobal";
import { courbesDuModele, presenterModele } from "./modele-apprentissage";
import { ideeDemandee } from "./modele-idee";
import { direLeJeu, montrerLeJeu } from "./modele-jeu";
import {
  NOTICE_COMPOSER, NOTICE_COMPOSER_EN, NOTICE_EPROUVER, NOTICE_EPROUVER_EN, NOTICE_MODELE_APPRIS, NOTICE_MODELE_APPRIS_EN,
} from "./modele-notices";
import { depotDeModeles, ModeleIllisible, PREFIXE_MODELE } from "./modeles-sur-disque";
import { avecDoc } from "./notices";

const travailler = (o: TachesDuModele, signal: AbortSignal | undefined, surProgres?: (faits: number, total: number) => void) =>
  parLot<TachesDuModele, ModelePret, FruitDeTache>(nombreDeTaches(o), o, {
    creerWorker: () => new Worker(new URL("../workers/composer-modele-worker.ts", import.meta.url), { type: "module" }),
    preparer: (x) => preparerModele(x.modele), calcul: executerTache, surProgres, signal,
  });

/** Le modèle appris d'une entrée, ou ce qu'il faut dire à sa place. */
function modeleRecu(v: unknown): ModeleQuiSait | string {
  if (!estModeleMidi(v)) return dire("Aucun modèle sur l'entrée « Modèle ».", "No model on the « Model » input.");
  if (!saitQuelqueChose(v)) return dire("Ce modèle est à blanc et ne sait rien : il doit passer par « Apprentissage ».", "This model is blank and knows nothing: it has to go through « Training ».");
  return v;
}

/**
 * La fiche imposée, vérifiée contre ce que le modèle connaît : une étiquette ou une valeur qu'il n'a jamais
 * lue ne peut pas s'imposer, et la passer sous silence laisserait croire qu'elle l'a été.
 */
function ficheImposee(texte: string, m: ModeleQuiSait, co: Codeur): { fiche: Record<string, string> } | { refus: string } {
  const l = m.appris.langue, fiche: Record<string, string> = {};
  for (const [cle, voulue] of Object.entries(lireEtiquettes(texte))) {
    const connues = cle === "mesure" ? co.signes.filter((s) => s.famille === "MESURE").map((s) => s.valeur) : co.valeursDe(cle);
    const valeur = connues.find((v) => v.toLowerCase() === voulue.toLowerCase());
    if (valeur !== undefined) { fiche[cle] = valeur; continue; }
    return { refus: connues.length
      ? dire(`Le modèle ne connaît pas « ${nomDeCle(cle, l)} : ${voulue} ». Il connaît : ${premiers(connues, 30)}.`, `The model does not know « ${nomDeCle(cle, l)} : ${voulue} ». It knows: ${premiers(connues, 30)}.`)
      : dire(`Le modèle n'a pas d'étiquette « ${nomDeCle(cle, l)} ». Il a : ${[...m.appris.vocabulaire.cles, "mesure"].map((k) => nomDeCle(k, l)).join(", ")}.`, `The model has no « ${nomDeCle(cle, l)} » label. It has: ${[...m.appris.vocabulaire.cles, "mesure"].map((k) => nomDeCle(k, l)).join(", ")}.`) };
  }
  return { fiche };
}

/** Une étiquette par ligne : ce qui était voulu, ce que le modèle a écrit, ce que les notes jouent. */
function lignesDeLaFiche(voulues: Record<string, string>, p: PieceComposee, l: Langue): { lignes: string[]; manquees: string[] } {
  const manquees: string[] = [];
  const lignes = [...new Set([...Object.keys(p.fiche), ...Object.keys(p.jouees)])].map((cle) => {
    const voulue = voulues[cle], ecrite = p.fiche[cle], jouee = p.jouees[cle], nom = nomDeCle(cle, l);
    if (voulue !== undefined && jouee !== undefined && jouee !== voulue) manquees.push(`${nom} : ${voulue}`);
    return `${nom} : ${[
      ...(voulue !== undefined ? [`${dire("demandé", "asked")} ${voulue}`] : []),
      ...(ecrite !== undefined ? [`${dire("compris", "understood")} ${ecrite}`] : []),
      ...(jouee !== undefined ? [`${dire("joué", "played")} ${jouee}`] : []),
    ].join(" · ")}`;
  });
  return { lignes, manquees };
}

function rapportDuBilan(b: BilanDEpreuve, m: ModeleQuiSait): string {
  const l = m.appris.langue;
  return [
    `${m.nom} · ${compte(b.demandes)} ${dire("demandes", "requests")} · ${compte(b.entieres)} ${dire("tenues en entier", "fully held")} (${pourCent(b.entieres / b.demandes)})`, "",
    ...b.lignes.map((x) => `${nomDeCle(x.cle, l)} : ${dire("compris", "understood")} ${x.comprises}/${x.dites} · ${dire("joué", "played")} ${x.jouees}/${x.dites} · ${dire("hasard", "chance")} ${pourCent(x.hasard)}`
      + (x.relecture === null ? "" : ` · ${dire("relecture juste à", "reading back right at")} ${pourCent(x.relecture)}`)), "",
    `${dire("perte sur le test", "loss on the test")} : ${nombre(b.perte, 3)} · ${dire("sur la validation", "on the validation")} : ${nombre(b.perteDeValidation, 3)}`,
    ...(b.fuites ? [dire(`${pieces(b.fuites)} du test déjà lues en apprenant : ce bilan ne dit pas ce que le modèle vaut sur des pièces neuves`, `${pieces(b.fuites)} of the test already read while learning: this report does not tell what the model is worth on new pieces`)] : []),
    ...(b.inconnus.length ? [`${dire("mots des demandes que le modèle ne connaît pas", "words of the requests the model does not know")} : ${premiers(b.inconnus, 20)}`] : []),
  ].join("\n");
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "eprouver-modele", nom: "Éprouver un modèle", nomEn: "Test a Model",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Fait composer un modèle sur les demandes de la part « Test », relit ses notes, et dit étiquette par étiquette ce qui est tenu.",
    resumeEn: "Has a model compose on the requests of the « Test » part, reads its notes back, and tells label by label what is held.",
    notice: NOTICE_EPROUVER, noticeEn: NOTICE_EPROUVER_EN,
    entrees: [
      { nom: "Modèle", nomEn: "Model", type: "modele-midi", requis: true },
      { nom: "Test", nomEn: "Test", type: "corpus", requis: true },
    ],
    sorties: [{ nom: "Bilan", nomEn: "Report", type: "texte" }],
    parametres: [
      { nom: "Demandes", nomEn: "Requests", type: "nombre", plage: [1, 500], pas: 1, defaut: 60,
        doc: "Combien de demandes du test sont composées, au plus une par pièce, étalées sur toute la part.",
        docEn: "How many requests of the test are composed, at most one per piece, spread over the whole part." },
      { nom: "Fantaisie", nomEn: "Fancy", type: "curseur", plage: [0.1, 2], pas: 0.05, defaut: 0.9,
        doc: "À quel point le tirage s'écarte du signe le plus probable.", docEn: "How far the draw strays from the most likely sign." },
      { nom: "Graine", nomEn: "Seed", type: "nombre", graine: true, plage: [0, 999999], pas: 1, defaut: 1,
        doc: "Tire les compositions de l'épreuve.", docEn: "Draws the compositions of the test." },
    ],
    async executer(ctx) {
      const m = modeleRecu(ctx.entree(0));
      if (typeof m === "string") return { valeurs: [null], erreur: true, message: m };
      const recu = corpusRecu(ctx.entree(1), "Test");
      if (!recu.corpus) return { valeurs: [null], ...recu.suite };
      const test = recu.corpus.pieces, graine = resoudreGraine(ctx.paramNombre("Graine", 1));
      const demandes = demandesDEpreuve(m, test, Math.max(1, Math.round(ctx.paramNombre("Demandes", 60))));
      if (demandes.every((d) => Object.keys(d.dites).length === 0)) {
        return { valeurs: [null], erreur: true, message: dire("Aucune demande du test ne dit une étiquette que le modèle connaît : le test vient-il du même corpus ?", "No request of the test tells a label the model knows: does the test come from the same corpus?") };
      }
      const taches = tachesDEpreuve(m, demandes.map((d) => d.phrase), test, { fantaisie: ctx.paramNombre("Fantaisie", 0.9), graine });
      const fruits = await travailler(taches, ctx.signal, (faits, total) => ctx.onProgress(`${dire("compose et relit", "composing and reading back")} ${faits}/${total}`));
      const composees = fruits.flatMap((f) => ("composee" in f ? [f.composee] : []));
      const b = dresserLeBilan(m, test, demandes, composees, perteMoyenne(fruits)), l = m.appris.langue;
      const affichage: AffichageDuBilan = {
        demandes: b.demandes, entieres: b.entieres, perte: b.perte, perteDeValidation: b.perteDeValidation, fuites: b.fuites,
        lignes: b.lignes.map((x) => ({ ...x, cle: nomDeCle(x.cle, l) })),
      };
      return {
        valeurs: [rapportDuBilan(b, m)], affichage: { ...affichage },
        message: `${b.entieres}/${b.demandes} ${dire("demandes tenues en entier", "requests fully held")} · ${dire("graine", "seed")} ${graine}`
          + (b.fuites ? ` · ⚠ ${compte(b.fuites)} ${dire("pièces déjà lues", "pieces already read")}` : ""),
      };
    },
  }),

  fiche({
    id: "composer-modele", nom: "Composer avec un modèle", nomEn: "Compose with a Model",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Compose une pièce MIDI à plusieurs instruments d'après une demande en mots, avec un modèle appris.",
    resumeEn: "Composes a MIDI piece for several instruments from a request in words, with a trained model.",
    notice: NOTICE_COMPOSER, noticeEn: NOTICE_COMPOSER_EN,
    entrees: [
      { nom: "Modèle", nomEn: "Model", type: "modele-midi", requis: true },
      { nom: "Demande", nomEn: "Request", type: "texte", requis: false },
      { nom: "Pièce A", nomEn: "Piece A", type: "midi", requis: false },
      { nom: "Pièce B", nomEn: "Piece B", type: "midi", requis: false },
    ],
    sorties: [
      { nom: "MIDI", nomEn: "MIDI", type: "midi" },
      { nom: "Fiche", nomEn: "Card", type: "texte" },
    ],
    parametres: [
      { nom: "Demande", nomEn: "Request", type: "texte", defaut: "une valse lente", defautEn: "a slow waltz",
        doc: "Ce que la pièce doit être, en mots ordinaires. Un câble sur l'entrée « Demande » passe avant.",
        docEn: "What the piece should be, in ordinary words. A cable on the « Request » input comes first." },
      { nom: "Étiquettes imposées", nomEn: "Imposed labels", type: "texte", defaut: "", defautEn: "",
        placeholder: "genre : valse ; mode : mineur", placeholderEn: "genre: waltz ; mode: minor",
        doc: "Des étiquettes que le modèle écrit d'office dans sa fiche, séparées par des points-virgules. Vide, il les écrit toutes lui-même.",
        docEn: "Labels the model writes in its card whatever it thinks, separated by semicolons. Empty, it writes them all itself." },
      { ...PARAMETRE_TONIQUE,
        doc: "La tonique de la pièce. Le modèle compose en do, et la pièce est transposée au plus près.",
        docEn: "The tonic of the piece. The model composes in C, and the piece is transposed to the nearest." },
      { nom: "Mesures", nomEn: "Bars", type: "nombre", plage: [0, 256], pas: 1, defaut: 0,
        doc: "La longueur de la pièce. À zéro, le modèle finit quand il veut.",
        docEn: "The length of the piece. At zero, the model ends when it wants." },
      { nom: "Fantaisie", nomEn: "Fancy", type: "curseur", plage: [0.1, 2], pas: 0.05, defaut: 0.9,
        doc: "À quel point le tirage s'écarte du signe le plus probable. Bas, la pièce se répète ; haut, elle s'égare. Avec un transformeur probabiliste, elle élargit d'autant le jeu de chaque note.",
        docEn: "How far the draw strays from the most likely sign. Low, the piece repeats itself; high, it wanders. With a probabilistic transformer, it widens the playing of every note as much." },
      { nom: "Graine", nomEn: "Seed", type: "nombre", graine: true, plage: [0, 999999], pas: 1, defaut: 0,
        doc: "La même graine rend la même pièce. À zéro, une graine est tirée à chaque exécution, et le message la donne.",
        docEn: "The same seed returns the same piece. At zero, a seed is drawn at each run, and the message gives it." },
      { nom: "Graine de l'idée", nomEn: "Idea Seed", type: "nombre", graine: true, plage: [0, 999999], pas: 1, defaut: 0,
        doc: "Pour un transformeur variationnel : le numéro de l'idée tirée. Le garder et changer « Graine » donne une autre pièce du même caractère. À zéro, une idée neuve à chaque exécution, et le message donne son numéro.",
        docEn: "For a variational transformer: the number of the idea drawn. Keeping it and changing « Seed » gives another piece of the same character. At zero, a new idea at each run, and the message gives its number." },
      { nom: "Force de l'idée", nomEn: "Idea Strength", type: "curseur", plage: [0, 6], pas: 0.5, defaut: FORCE_DE_L_IDEE,
        doc: "Pour un transformeur variationnel : à quel point l'idée penche chaque choix du modèle. À 0, elle ne compte pas. À 1, elle pèse comme pendant l'apprentissage, et ne s'entend pas. Plus haut, deux idées donnent des pièces plus différentes.",
        docEn: "For a variational transformer: how much the idea leans each choice of the model. At 0, it does not count. At 1, it weighs as during training, and is not heard. Higher, two ideas give pieces that differ more." },
      { nom: "De A à B", nomEn: "From A to B", type: "curseur", plage: [0, 100], pas: 5, defaut: 0, unite: "%",
        doc: "Pour un transformeur variationnel, avec une pièce sur « Pièce A » : à 0, l'idée de cette pièce ; à 100, celle de « Pièce B », ou l'idée tirée si « Pièce B » est vide.",
        docEn: "For a variational transformer, with a piece on « Piece A »: at 0, the idea of that piece; at 100, that of « Piece B », or the idea drawn if « Piece B » is empty." },
    ],
    async executer(ctx) {
      const refus = (message: string) => ({ valeurs: [null, null], erreur: true, message });
      const m = modeleRecu(ctx.entree(0));
      if (typeof m === "string") return refus(m);
      const cable = ctx.entree(1), phrase = (typeof cable === "string" && cable.trim() ? cable : ctx.paramTexte("Demande", "")).trim();
      const co = new Codeur(m.appris.vocabulaire), l = m.appris.langue, imposee = ficheImposee(ctx.paramTexte("Étiquettes imposées", ""), m, co);
      if ("refus" in imposee) return refus(imposee.refus);
      if (!phrase && Object.keys(imposee.fiche).length === 0) return refus(dire("La demande est vide.", "The request is empty."));

      const graine = resoudreGraine(ctx.paramNombre("Graine", 0)), tonique = Number(ctx.paramTexte("Tonique", "0")) || 0;
      const idee = await ideeDemandee(ctx, m, [ctx.entree(2), ctx.entree(3)]);
      if ("refus" in idee) return refus(idee.refus);
      ctx.onProgress(dire("Compose…", "Composing…"));
      const [fruit] = await travailler({
        modele: m, aMesurer: [],
        aComposer: [{ phrase, fiche: imposee.fiche, mesures: Math.max(0, Math.round(ctx.paramNombre("Mesures", 0))), fantaisie: ctx.paramNombre("Fantaisie", 0.9), graine, ...(idee.choix ? { idee: idee.choix } : {}) }],
      }, ctx.signal);
      const p = (fruit as Extract<FruitDeTache, { composee: unknown }>).composee, dites = ceQueDit(m.appris.lexique, phrase);
      const sequence = grilleVersSequence(p.grille, -versDo(tonique), (i) => nomDInstrument(i, l), phrase || undefined);
      if (sequence.notes.length === 0) return refus(dire(`Le modèle n'a écrit aucune note (graine ${graine}).`, `The model wrote no note (seed ${graine}).`));
      const mode = p.jouees.mode === "mineur" || p.jouees.mode === "minor" ? "mineur" : "majeur";
      const { lignes, manquees } = lignesDeLaFiche({ ...dites, ...imposee.fiche }, p, l), inconnus = co.inconnus(phrase), mesures = enMesures(p.grille.barres.length);
      return {
        valeurs: [
          new File([sequenceVersMidiDInstruments(sequence, p.grille.mesure, { tonique, mode, origine: "armure" }) as Uint8Array<ArrayBuffer>], `${assainirNomFichier(phrase || m.nom)}.mid`, { type: "audio/midi" }),
          [
            ...(phrase ? [`${dire("demande", "request")} : ${phrase}`] : []), ...lignes,
            `${mesures} · ${compte(p.grille.tempo)} ${dire("noires par minute", "quarter notes per minute")} · ${compte(sequence.notes.length)} notes`,
            ...(m.forme.jeu ? [direLeJeu(p.grille)] : []),
            ...(idee.dite ? [`${dire("idée", "idea")} : ${idee.dite}`] : []),
            ...(inconnus.length ? [`${dire("mots que le modèle ne connaît pas", "words the model does not know")} : ${inconnus.join(", ")}`] : []),
          ].join("\n"),
        ],
        affichage: { ...montrerLeJeu(p.grille, l), ...(p.idee ? { idee: p.idee } : {}) },
        message: `${mesures} · ${dire("graine", "seed")} ${graine}`
          + (idee.dite ? ` · ${dire("idée", "idea")} ${idee.dite}` : "")
          + (idee.vaine ? ` · ⚠ ${dire("ce modèle n'a pas d'idée : les pièces reçues ne servent pas", "this model has no idea: the pieces received are not used")}` : "")
          + (manquees.length ? ` · ⚠ ${dire("non tenu", "not held")} : ${manquees.join(", ")}` : "")
          + (inconnus.length ? ` · ⚠ ${dire("mots inconnus", "unknown words")} : ${inconnus.join(", ")}` : ""),
      };
    },
  }),

  fiche({
    id: "modele-appris", nom: "Modèle appris", nomEn: "Trained Model",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Rend un modèle déjà appris, choisi dans la liste de ceux du répertoire de travail.",
    resumeEn: "Returns a model already trained, chosen in the list of those of the working directory.",
    notice: NOTICE_MODELE_APPRIS, noticeEn: NOTICE_MODELE_APPRIS_EN,
    // Le dossier des modèles change sur le disque sans qu'aucun réglage ne change : un modèle réentraîné
    // sous le même nom doit se relire au run suivant.
    jamaisCache: true,
    entrees: [],
    sorties: [
      { nom: "Modèle", nomEn: "Model", type: "modele-midi" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
    ],
    parametres: [
      { nom: "Modèle", nomEn: "Model", type: "choix",
        options: ["Le dernier appris"], optionsEn: ["The last trained"], optionIds: ["dernier"], prefixeMachine: PREFIXE_MODELE,
        defaut: "Le dernier appris", defautEn: "The last trained",
        doc: "Le modèle à rendre. La liste montre ceux du dossier « modeles-midi » du répertoire de travail.",
        docEn: "The model to return. The list shows those of the « modeles-midi » folder of the working directory." },
    ],
    async executer(ctx) {
      const refus = (message: string) => ({ valeurs: [null, null], erreur: true, message });
      const depot = depotDeModeles(ctx);
      if ("refus" in depot) return refus(depot.refus);
      const choix = ctx.paramTexte("Modèle", "dernier"), nom = choix.startsWith(PREFIXE_MODELE) ? choix.slice(PREFIXE_MODELE.length) : await depot.dernier();
      if (!nom) return refus(dire("Aucun modèle appris dans le répertoire de travail : « Apprentissage » en fait un.", "No trained model in the working directory: « Training » makes one."));
      try {
        const m = await depot.lire(nom);
        if (!m) return refus(dire(`Le modèle « ${nom} » n'est pas dans le répertoire de travail.`, `The model « ${nom} » is not in the working directory.`));
        return {
          valeurs: [m, presenterModele(m)], affichage: { ...courbesDuModele(m) },
          message: `${nom} · ${m.appris.carte.corpus || dire("corpus sans nom", "unnamed corpus")} · validation ${nombre(m.appris.meilleur.validation, 3)}`,
        };
      } catch (e) {
        if (e instanceof ModeleIllisible) return refus(dire(`Modèle illisible : ${e.message}`, `Unreadable model: ${e.message}`));
        throw e;
      }
    },
  }),
] as FicheAudio[]).map(avecDoc);

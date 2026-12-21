// plugins/modele-apprentissage.ts — « Modèle à blanc » et « Apprentissage » : d'un modèle qui ne sait rien à
// un modèle qui a lu un corpus.
//
// LE MODÈLE REÇU N'EST JAMAIS TOUCHÉ, demande de Fabien du 2026-12-21 : « nous aurons toujours un modèle à
// blanc », et autant de copies que voulu. « Apprentissage » en prend une copie, l'entraîne, et l'enregistre
// sous le nom donné ; deux noms font deux modèles.
//
// UN NOM NE CHANGE PAS DE CORPUS. Relancer sous le même nom avec le même corpus reprend là où le modèle en
// était ; avec un autre corpus, le nœud refuse et demande un autre nom. Un apprentissage prend des minutes :
// le couvrir par un autre sans le dire le perdrait.
//
// LA PART « TEST » EST REFUSÉE à l'entrée : un modèle qui l'a lue ne peut plus être éprouvé sur elle.

import { ErreurAnnulation } from "../core/annulation";
import type { AffichageDeLApprentissage } from "./formes-des-canaux";
import { CONTEXTES, ecrireNombre, nombreDePoids, TAILLES } from "../audio/apprentissage/configuration";
import { nomDeCle, type Langue } from "../audio/apprentissage/etiquettes";
import { compteDesPoids, empreinteDeGrille, estModeleMidi, type ApprentissageEnCours, type ModeleMidi, type ModeleQuiSait } from "../audio/apprentissage/modele";
import type { FormeModele, TailleModele } from "../audio/apprentissage/modele-valeur";
import { poserSurGrille } from "../audio/apprentissage/grille";
import { NOMBRES_DE_L_IDEE } from "../audio/apprentissage/idee";
import type { Corpus } from "../audio/corpus";
import type { FicheAudio } from "../audio/types-domaine";
import { resoudreGraine } from "../core/hasard";
import { compte, corpusRecu, dire, duree, en, nombre, pieces, pourCent } from "./corpus-recu";
import { FAMILLE_MODELE } from "./corpus-etiquete";
import { fiche } from "./fiche";
import { ApprentissageEchoue, chacunSonTour, menerApprentissage } from "./mener-apprentissage";
import { direLIdee } from "./modele-idee";
import { precisionDuJeu, surLaGrille } from "./modele-jeu";
import { NOTICE_A_BLANC, NOTICE_A_BLANC_EN, NOTICE_APPRENTISSAGE, NOTICE_APPRENTISSAGE_EN } from "./modele-notices";
import { depotDeModeles, ModeleIllisible, nomDeModele } from "./modeles-sur-disque";
import { avecDoc } from "./notices";

const nomDeTaille = (t: TailleModele): string => ({ petite: dire("petite", "small"), moyenne: dire("moyenne", "medium"), grande: dire("grande", "large") })[t];
const nomDuTransformeur = (m: Pick<ModeleMidi, "forme">): string => (m.forme.idee ? dire("transformeur variationnel", "variational transformer")
  : m.forme.jeu ? dire("transformeur probabiliste", "probabilistic transformer") : dire("transformeur simple", "simple transformer"));
const poids = (n: number): string => `${ecrireNombre(n, en())} ${dire("poids", "weights")}`;

/** Les points d'une courbe, réduits à ce que la vue dessine. */
type PointMontre = AffichageDeLApprentissage["courbe"][number];
export const pointsMontres = (l: readonly PointMontre[]): PointMontre[] => l.map(({ passe, apprentissage, validation, jeu, idee }) => ({ passe, apprentissage, validation, ...(jeu ? { jeu } : {}), ...(idee === undefined ? {} : { idee }) }));

/** Les courbes d'un modèle appris, telles que la vue les attend. */
export const courbesDuModele = (m: ModeleQuiSait): AffichageDeLApprentissage => ({
  etat: m.appris.carte.fin, courbe: pointsMontres(m.appris.courbe),
  meilleur: m.appris.courbe.findIndex((p) => p.pas === m.appris.meilleur.pas), passes: m.appris.carte.passes,
});

/** Ce qu'un modèle appris est, en quelques lignes : sa forme, ce qu'il a lu, où il s'est arrêté. */
export function presenterModele(m: ModeleQuiSait): string {
  const { carte, vocabulaire, juges, courbe, meilleur, langue } = m.appris, garde = courbe.find((p) => p.pas === meilleur.pas), fini = courbe.at(-1);
  const fin = {
    passes: dire("les passes demandées sont faites", "the epochs asked for are done"),
    remonte: dire("la validation remontait", "the validation loss was rising"),
    arret: dire("arrêté en route, à reprendre sous le même nom", "stopped on the way, to be resumed under the same name"),
  }[carte.fin];
  const libres = juges.map((j) => `${nomDeCle(j.cle, langue)}${j.justesse === null ? "" : ` ${pourCent(j.justesse)}`}`);
  return [
    `${m.nom} · ${nomDuTransformeur(m)} · ${dire("taille", "size")} ${nomDeTaille(m.taille)} · ${poids(compteDesPoids(m))}`,
    `${dire("corpus", "corpus")} : ${carte.corpus || dire("sans nom", "unnamed")} · ${pieces(carte.pieces)} ${dire("apprises", "learned")}, ${compte(carte.validation)} ${dire("de validation", "for validation")}`,
    `${compte(vocabulaire.signes.length)} ${dire("signes", "signs")} · ${dire("étiquettes", "labels")} : ${vocabulaire.cles.map((k) => nomDeCle(k, langue)).join(", ")}`,
    ...(carte.depart ? [`${dire("parti d'une copie de", "started from a copy of")} ${carte.depart}`] : []),
    "",
    ...(fini ? [`${dire("passe", "epoch")} ${nombre(fini.passe, 1)} · ${duree(carte.secondes)} · ${fin}`] : []),
    ...(garde ? [`${dire("modèle gardé : celui de la passe", "model kept: the one of epoch")} ${nombre(garde.passe, 1)} · ${dire("perte", "loss")} ${nombre(garde.apprentissage, 3)} ${dire("à l'apprentissage", "on training")}, ${nombre(garde.validation, 3)} ${dire("à la validation", "on validation")}`] : []),
    ...(garde?.jeu && carte.variation ? [precisionDuJeu(garde.jeu, carte.variation)] : []),
    ...(garde?.idee === undefined ? [] : [direLIdee(garde.idee)]),
    ...(libres.length ? [`${dire("étiquettes relues dans les notes, justes à la validation", "labels read back in the notes, right on validation")} : ${libres.join(", ")}`] : []),
    ...(carte.carteGraphique ? [`${dire("carte graphique", "graphics card")} : ${carte.carteGraphique}`] : []),
  ].join("\n");
}

/** Combien de pièces de validation l'apprentissage contient aussi, aux mêmes notes. */
function pieceEnDouble(a: Corpus, v: Corpus): number {
  const lues = new Set(a.pieces.map((p) => empreinteDeGrille(poserSurGrille(p))));
  return v.pieces.filter((p) => lues.has(empreinteDeGrille(poserSurGrille(p)))).length;
}

const ETAPES = {
  corpus: () => dire("Écriture des pièces en signes…", "Writing the pieces as signs…"),
  juges: () => dire("Relecture des étiquettes…", "Reading the labels back…"),
  carte: () => dire("Préparation de la carte graphique…", "Preparing the graphics card…"),
};

const autreNom = (nom: string) => dire(
  `« ${nom} » a appris un autre corpus, une autre part ou un autre modèle. Donnez un autre nom pour en faire un nouveau.`,
  `« ${nom} » learned another corpus, another part or another model. Give another name to make a new one.`);

/** Pourquoi un apprentissage n'a pas abouti, dans la langue de l'interface. */
function pourquoi(e: ApprentissageEchoue, nom: string): string {
  if (e.raison === "carte") {
    return dire("Aucune carte graphique utilisable ici : l'apprentissage se calcule sur elle, par WebGPU.", "No usable graphics card here: the training is computed on it, through WebGPU.") + (e.message ? ` (${e.message})` : "");
  }
  if (e.raison === "diverge") return dire("L'apprentissage a divergé : le taux d'apprentissage est trop grand.", "The training diverged: the learning rate is too large.");
  if (e.raison === "corpus-muet") return dire("Aucune note dans la part d'apprentissage.", "No note in the training part.");
  return e.raison === "autre-corpus" ? autreNom(nom) : e.message;
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "modele-a-blanc", nom: "Modèle à blanc", nomEn: "Blank Model",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Rend un modèle qui n'a rien appris, de la taille choisie, prêt à lire un corpus.",
    resumeEn: "Returns a model that has learned nothing, of the chosen size, ready to read a corpus.",
    notice: NOTICE_A_BLANC, noticeEn: NOTICE_A_BLANC_EN,
    entrees: [],
    sorties: [{ nom: "Modèle", nomEn: "Model", type: "modele-midi" }],
    parametres: [
      { nom: "Transformeur", nomEn: "Transformer", type: "choix",
        options: ["Simple", "Probabiliste", "Variationnel"], optionsEn: ["Simple", "Probabilistic", "Variational"], optionIds: ["simple", "probabiliste", "variationnel"],
        defaut: "Simple", defautEn: "Simple",
        doc: "« Simple » joue chaque note sur la grille, à l'une de huit forces. « Probabiliste » rend pour chaque note une loi normale de sa force et une de son avance ou de son retard, et tire dedans. « Variationnel » joue comme « Simple », et tire avant la première note une idée de toute la pièce.",
        docEn: "« Simple » plays every note on the grid, at one of eight velocities. « Probabilistic » returns for every note a normal law of its velocity and one of how early or late it is, and draws from them. « Variational » plays like « Simple », and draws an idea of the whole piece before the first note." },
      { nom: "Taille", nomEn: "Size", type: "choix",
        options: ["Petite", "Moyenne", "Grande"], optionsEn: ["Small", "Medium", "Large"], optionIds: ["petite", "moyenne", "grande"],
        defaut: "Moyenne", defautEn: "Medium",
        doc: "Combien de poids le modèle a pour apprendre : environ 0,8, 1,9 ou 4,9 millions. Plus il en a, plus il lui faut de pièces et de temps.",
        docEn: "How many weights the model has to learn with: about 0.8, 1.9 or 4.9 million. The more it has, the more pieces and time it needs." },
      { nom: "Contexte", nomEn: "Context", type: "choix",
        options: CONTEXTES, optionsEn: CONTEXTES, optionIds: CONTEXTES,
        defaut: "512", defautEn: "512",
        doc: "Combien de signes le modèle voit à la fois, la demande comprise. Une note en prend trois à cinq.",
        docEn: "How many signs the model sees at once, the request included. A note takes three to five." },
      { nom: "Graine", nomEn: "Seed", type: "nombre", graine: true, plage: [0, 999999], pas: 1, defaut: 1,
        doc: "Tire les poids de départ. La même graine rend le même modèle à blanc.",
        docEn: "Draws the starting weights. The same seed returns the same blank model." },
    ],
    async executer(ctx) {
      const choisie = ctx.paramTexte("Taille", "moyenne"), taille: TailleModele = choisie === "petite" || choisie === "grande" ? choisie : "moyenne";
      const sorte = ctx.paramTexte("Transformeur", "simple");
      const forme: FormeModele = {
        ...TAILLES[taille], contexte: Number(ctx.paramTexte("Contexte", "512")) || 512,
        ...(sorte === "probabiliste" ? { jeu: true } : sorte === "variationnel" ? { idee: NOMBRES_DE_L_IDEE } : {}),
      };
      const graine = resoudreGraine(ctx.paramNombre("Graine", 1));
      const modele: ModeleMidi = { nom: "", taille, forme, graine, appris: null };
      return {
        valeurs: [modele],
        message: dire(
          `à blanc · ${nomDuTransformeur(modele)} · ${poids(nombreDePoids(forme, 0))} sans ses mots · ${forme.couches} couches de ${forme.largeur} · ${forme.tetes} têtes · graine ${graine}`,
          `blank · ${nomDuTransformeur(modele)} · ${poids(nombreDePoids(forme, 0))} without its words · ${forme.couches} layers of ${forme.largeur} · ${forme.tetes} heads · seed ${graine}`),
      };
    },
  }),

  fiche({
    id: "apprentissage", nom: "Apprentissage", nomEn: "Training",
    univers: "Autres", famille: FAMILLE_MODELE,
    resume: "Entraîne une copie d'un modèle sur un corpus, montre ses deux courbes pendant qu'il apprend, et l'enregistre sous son nom.",
    resumeEn: "Trains a copy of a model on a corpus, shows its two curves while it learns, and saves it under its name.",
    notice: NOTICE_APPRENTISSAGE, noticeEn: NOTICE_APPRENTISSAGE_EN,
    entrees: [
      { nom: "Modèle", nomEn: "Model", type: "modele-midi", requis: true },
      { nom: "Apprentissage", nomEn: "Training", type: "corpus", requis: true },
      { nom: "Validation", nomEn: "Validation", type: "corpus", requis: true },
    ],
    sorties: [
      { nom: "Modèle", nomEn: "Model", type: "modele-midi" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
    ],
    parametres: [
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "mon-modele", defautEn: "my-model",
        doc: "Le nom du modèle appris, et de son dossier. Un autre nom fait un autre modèle.",
        docEn: "The name of the trained model, and of its folder. Another name makes another model." },
      { nom: "Passes", nomEn: "Epochs", type: "nombre", plage: [1, 500], pas: 1, defaut: 6,
        doc: "Combien de fois le corpus est lu en tout, passes déjà faites sous ce nom comprises.",
        docEn: "How many times the corpus is read in all, epochs already done under this name included." },
      { nom: "Taux d'apprentissage", nomEn: "Learning rate", type: "nombre", plage: [0.1, 10], pas: 0.1, defaut: 1.5, unite: "‰",
        doc: "La taille des corrections faites à chaque pas, en millièmes. Trop grand, l'apprentissage diverge ; trop petit, il traîne.",
        docEn: "The size of the corrections made at each step, in thousandths. Too large, the training diverges; too small, it drags." },
      { nom: "Poids de la fiche", nomEn: "Weight of the card", type: "nombre", plage: [1, 100], pas: 1, defaut: 30,
        doc: "Combien une étiquette compte de plus qu'une note dans ce que le modèle corrige. À 1, il apprend les notes et néglige la demande.",
        docEn: "How much more a label counts than a note in what the model corrects. At 1, it learns the notes and neglects the request." },
      { nom: "Arrêter si la validation remonte", nomEn: "Stop if validation rises", type: "case", plage: [0, 1], pas: 1, defaut: 1,
        doc: "Arrête avant la fin des passes quand la courbe de validation a quitté son plus bas pour de bon.",
        docEn: "Stops before the end of the epochs when the validation curve has left its lowest point for good." },
      { nom: "Graine", nomEn: "Seed", type: "nombre", graine: true, plage: [0, 999999], pas: 1, defaut: 1,
        doc: "Tire l'ordre des pièces à chaque passe, et la demande montrée avec chacune.",
        docEn: "Draws the order of the pieces at each epoch, and the request shown with each." },
    ],
    async executer(ctx) {
      const refus = (message: string) => ({ valeurs: [null, null], erreur: true, message });
      const modele = ctx.entree(0);
      if (!estModeleMidi(modele)) return refus(dire("Aucun modèle sur l'entrée « Modèle ».", "No model on the « Model » input."));
      const a = corpusRecu(ctx.entree(1), dire("Apprentissage", "Training"));
      if (!a.corpus) return { valeurs: [null, null], ...a.suite };
      const v = corpusRecu(ctx.entree(2), "Validation");
      if (!v.corpus) return { valeurs: [null, null], ...v.suite };
      if (a.corpus.part === "test" || v.corpus.part === "test") {
        return refus(dire("La part « Test » ne s'apprend pas et ne surveille rien : elle est gardée pour « Éprouver un modèle ».", "The « Test » part is neither learned nor used to watch: it is kept for « Test a Model »."));
      }
      if (a.corpus.part === "validation" || v.corpus.part === "apprentissage") {
        return refus(dire("Les câbles « Apprentissage » et « Validation » sont croisés.", "The « Training » and « Validation » cables are crossed."));
      }
      if (!a.corpus.pieces.some((p) => p.phrases?.length || Object.keys(p.etiquettes ?? {}).length)) {
        return refus(dire("Aucune pièce n'a d'étiquette ni de phrase, le modèle n'aurait aucun mot à apprendre : « Décrire un corpus » lit des étiquettes dans les notes.", "No piece has a label or a phrase, the model would have no word to learn: « Describe a Corpus » reads labels in the notes."));
      }
      const nom = nomDeModele(ctx.paramTexte("Nom", "mon-modele"));
      if (!nom) return refus(dire("Le modèle n'a pas de nom.", "The model has no name."));
      const depot = depotDeModeles(ctx);
      if ("refus" in depot) return refus(depot.refus);

      const { corpus } = a, passes = Math.max(1, Math.round(ctx.paramNombre("Passes", 6)));
      const reglages = {
        passes, taux: ctx.paramNombre("Taux d'apprentissage", 1.5) / 1000, poidsDeLaFiche: ctx.paramNombre("Poids de la fiche", 30),
        arreterSiRemonte: ctx.paramNombre("Arrêter si la validation remonte", 1) !== 0, graine: resoudreGraine(ctx.paramNombre("Graine", 1)),
      };
      const montrer = (d: AffichageDeLApprentissage) => ctx.montrer?.({ ...d });

      return chacunSonTour(nom, async () => {
        ctx.onProgress(ETAPES.corpus());
        let enCours: ApprentissageEnCours | null;
        try { enCours = await depot.reprendre(nom); } catch (e) {
          if (e instanceof ModeleIllisible) return refus(dire(`Modèle illisible : ${e.message}. Donnez un autre nom.`, `Unreadable model: ${e.message}. Give another name.`));
          throw e;
        }
        if (!enCours && await depot.lire(nom)) return refus(dire(`« ${nom} » ne peut plus être repris. Donnez un autre nom.`, `« ${nom} » can no longer be resumed. Give another name.`));
        const deja = enCours ? pointsMontres(enCours.capture.courbe) : [];
        // LES SAUVEGARDES SE SUIVENT, et la dernière attend les autres : deux écritures à la fois du même
        // fichier le laisseraient fait de deux moitiés. Une sauvegarde manquée ne coupe pas le calcul :
        // celle de la fin lève la sienne.
        let ecritures: Promise<unknown> = Promise.resolve();
        const garder = (x: ApprentissageEnCours) => { ecritures = ecritures.then(() => depot.enregistrer(x)).catch(() => {}); };
        let fait;
        try {
          fait = await menerApprentissage({
            nom, modele, apprentissage: corpus.pieces, validation: v.corpus.pieces, corpus: corpus.nom ?? "", langue: (corpus.langue ?? "fr") as Langue, reglages, enCours,
          }, {
            signal: ctx.signal,
            enRoute: (m) => {
              if (m.quoi === "sauvegarde") return garder(m.enCours);
              // APRÈS « ARRÊTER », L'OUVRIER FINIT SON PAS : ce qu'il dit encore ne se montre plus, et
              // `onProgress` lèverait avant qu'il ait rendu ce qu'il a appris.
              if (ctx.signal?.aborted) return;
              if (m.quoi === "etape") {
                ctx.onProgress(ETAPES[m.etape]());
                return montrer({ etat: m.etape, courbe: deja, meilleur: -1, passes });
              }
              const courbe = pointsMontres(m.courbe), reste = m.restantes > 0 ? ` · ${dire("reste", "left")} ${duree(m.restantes)}` : "";
              ctx.onProgress(`${dire("passe", "epoch")} ${nombre(m.point.passe, 1)}/${passes} · validation ${nombre(m.point.validation, 3)}${reste}`);
              montrer({ etat: "boucle", courbe, meilleur: m.courbe.findIndex((p) => p.pas === m.meilleur), passes, restantes: m.restantes });
            },
          });
        } catch (e) {
          if (e instanceof ApprentissageEchoue) return refus(pourquoi(e, nom));
          throw e;
        } finally {
          await ecritures;
        }
        if (!fait.dejaFait) await depot.enregistrer(fait);
        if (ctx.signal?.aborted) throw new ErreurAnnulation();

        const m = fait.modele, garde = m.appris.courbe.find((p) => p.pas === m.appris.meilleur.pas), doubles = pieceEnDouble(corpus, v.corpus), ou = depot.chemin(nom);
        return {
          valeurs: [m, [
            presenterModele(m), "",
            ou ? `${dire("enregistré dans", "saved in")} ${ou}` : dire("gardé en mémoire jusqu'à la fermeture de la page", "kept in memory until the page is closed"),
            ...(doubles ? [dire(`${pieces(doubles)} de validation sont aussi dans l'apprentissage : la courbe de validation ne dit plus si le modèle comprend`, `${pieces(doubles)} of the validation are in the training too: the validation curve no longer tells whether the model understands`)] : []),
          ].join("\n")],
          affichage: { ...courbesDuModele(m) },
          message: `${nom} · ${fait.dejaFait ? dire("déjà appris", "already trained") : duree(m.appris.carte.secondes)}`
            + (garde ? ` · validation ${nombre(garde.validation, 3)} ${dire("à la passe", "at epoch")} ${nombre(garde.passe, 1)}` : "")
            + (doubles ? ` · ⚠ ${compte(doubles)} ${dire("pièces en double", "duplicate pieces")}` : "")
            + (m.appris.carte.variation && surLaGrille(m.appris.carte.variation) ? ` · ⚠ ${dire("corpus joué sur la grille", "corpus played on the grid")}` : ""),
        };
      });
    },
  }),
] as FicheAudio[]).map(avecDoc);

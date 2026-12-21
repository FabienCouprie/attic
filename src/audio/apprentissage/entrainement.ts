// audio/apprentissage/entrainement.ts — D'un corpus partagé et d'un modèle à un modèle appris.
//
// TOUT CE QUI PRÉCÈDE ET SUIT LA BOUCLE EST ICI : écrire les pièces en signes, tirer le vocabulaire du
// corpus, copier le modèle reçu, former les juges, puis rassembler ce que la boucle rend. L'ouvrier
// (`workers/apprentissage-worker.ts`) n'y ajoute que la carte graphique et le dialogue avec la page.

import type { PieceDuCorpus } from "../corpus";
import { apprendre, planifier, type EtatDApprentissage, type MoteurApprenant, type ReglagesDApprentissage, type Suivi } from "./boucle";
import { etendreLesPoids, poidsDeDepart } from "./configuration";
import type { Langue } from "./etiquettes";
import { clesJugeables, formerUnJuge } from "./juge";
import { variationDuJeu } from "./jeu";
import { lexiqueDuCorpus } from "./lexique";
import { empreinteDeGrille, identiteDe, type ApprentissageEnCours, type ModeleMidi } from "./modele";
import type { OptionsDuMoteur } from "./moteur-carte";
import { aEcrire, enSignes } from "./suites";
import { Codeur, vocabulaireDuCorpus } from "./vocabulaire";

export interface DemandeDEntrainement {
  nom: string;
  modele: ModeleMidi;
  apprentissage: PieceDuCorpus[];
  validation: PieceDuCorpus[];
  corpus: string;
  langue: Langue;
  reglages: ReglagesDApprentissage;
  /** L'apprentissage déjà commencé sous ce nom, s'il y en a un. */
  enCours: ApprentissageEnCours | null;
}

export type RefusDEntrainement = "autre-corpus" | "corpus-muet";
export class EntrainementRefuse extends Error {
  readonly raison: RefusDEntrainement;
  constructor(raison: RefusDEntrainement) { super(raison); this.raison = raison; }
}

export interface ResultatDEntrainement extends ApprentissageEnCours {
  /** Rien n'a été recalculé : le modèle avait déjà fait les passes demandées. */
  dejaFait: boolean;
}

export type Etape = "corpus" | "carte" | "juges";

/** Ce que la page reçoit d'une sauvegarde ou d'un résultat, à partir de la capture de la boucle. */
export async function entrainer(
  d: DemandeDEntrainement, creerMoteur: (o: OptionsDuMoteur) => Promise<MoteurApprenant>,
  suivi: Omit<Suivi, "sauvegarde"> & { etape?: (e: Etape) => void; sauvegarde?: (e: ApprentissageEnCours) => void } = {},
): Promise<ResultatDEntrainement> {
  suivi.etape?.("corpus");
  const ecrites = d.apprentissage.map(aEcrire), surveillees = d.validation.map(aEcrire);
  if (ecrites.every((p) => p.grille.barres.length === 0)) throw new EntrainementRefuse("corpus-muet");
  const empreintes = [...ecrites, ...surveillees].map((p) => empreinteDeGrille(p.grille));
  const identite = identiteDe(d.apprentissage, d.validation, d.modele);
  if (d.enCours && d.enCours.modele.appris.carte.identite !== identite) throw new EntrainementRefuse("autre-corpus");

  const depart = d.modele.appris;
  const phrases = d.apprentissage.flatMap((p) => p.phrases ?? []);
  const vocabulaire = d.enCours?.modele.appris.vocabulaire ?? vocabulaireDuCorpus(ecrites, phrases, depart?.vocabulaire, d.modele.forme.jeu);
  const co = new Codeur(vocabulaire);
  const signes = d.apprentissage.map((p, i) => enSignes(co, p, ecrites[i]));
  const deValidation = d.validation.map((p, i) => enSignes(co, p, surveillees[i]));
  const plan = planifier(co, signes, deValidation, d.modele.forme.contexte);

  const avant: EtatDApprentissage | null = d.enCours?.capture ?? null;
  const dejaFait = avant !== null && (avant.pas >= d.reglages.passes * plan.pasParPasse
    || (d.enCours!.modele.appris.carte.fin === "remonte" && d.reglages.arreterSiRemonte && d.reglages.passes <= d.enCours!.modele.appris.carte.passes));
  if (dejaFait) return { ...d.enCours!, dejaFait: true };

  suivi.etape?.("juges");
  const juges = d.enCours?.modele.appris.juges ?? clesJugeables(ecrites).map((k) => formerUnJuge(k, ecrites, surveillees));
  const lexique = d.enCours?.modele.appris.lexique
    ?? { ...depart?.lexique, ...lexiqueDuCorpus(d.apprentissage.map((p) => ({ etiquettes: p.etiquettes ?? {}, phrases: p.phrases }))) };

  // LA COPIE : les poids reçus ne servent qu'à remplir la carte, et ne sont jamais récrits.
  const poids = d.enCours?.capture.derniers
    ?? (depart ? etendreLesPoids(d.modele.forme, depart.vocabulaire.signes.length, co.taille, depart.poids, d.modele.graine)
      : poidsDeDepart(d.modele.forme, co.taille, d.modele.graine));
  const variation = d.modele.forme.jeu ? variationDuJeu(surveillees.flatMap((p) => p.grille.barres.flat())) : undefined;
  suivi.etape?.("carte");
  const moteur = await creerMoteur({ forme: d.modele.forme, mots: co.taille, rangee: plan.rangee, lot: plan.lot, poids, reprise: d.enCours?.capture.reprise });
  const rassembler = (c: Awaited<ReturnType<typeof apprendre>>): ApprentissageEnCours => {
    const { meilleur } = c;
    return {
      capture: c,
      modele: {
        nom: d.nom, taille: d.modele.taille, forme: d.modele.forme, graine: d.modele.graine,
        appris: {
          vocabulaire, poids: meilleur!.poids, langue: d.langue, lexique, juges, courbe: c.courbe,
          vus: Math.max(plan.rangee, depart?.vus ?? 0),
          meilleur: { pas: meilleur!.pas, validation: meilleur!.validation },
          carte: {
            corpus: d.corpus, pieces: d.apprentissage.length, validation: d.validation.length,
            empreintes: [...(depart?.carte.empreintes ?? []), ...empreintes], identite,
            passes: d.reglages.passes, secondes: c.secondes, fin: c.fin, depart: d.modele.nom, carteGraphique: moteur.carte,
            ...(variation ? { variation } : {}),
          },
        },
      },
    };
  };
  try {
    const { etape: _etape, sauvegarde, ...reste } = suivi;
    const fait = await apprendre(moteur, co, signes, deValidation, plan, d.reglages, avant, {
      ...reste, ...(sauvegarde ? { sauvegarde: (c) => sauvegarde(rassembler({ ...c, fin: "arret" })) } : {}),
    });
    return { ...rassembler(fait), dejaFait: false };
  } finally {
    moteur.fermer();
  }
}

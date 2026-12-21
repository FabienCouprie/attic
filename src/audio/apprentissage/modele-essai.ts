// audio/apprentissage/modele-essai.ts — Un modèle MIDI d'essai, pour nourrir un composant au banc.
//
// SES POIDS SONT CEUX DU DÉPART : il n'a rien lu, et un vrai apprentissage demanderait une carte graphique.
// Tout le reste est vrai : ses signes, le sens de ses mots et ses juges viennent d'un petit corpus
// d'exercice, et la grammaire rend ses pièces jouables. Composer avec lui et l'éprouver se calculent donc.

import { poidsDeDepart, TAILLES } from "./configuration";
import { corpusDExercice } from "./corpus-exercice";
import { etiqueter } from "./etiquettes";
import { clesJugeables, formerUnJuge } from "./juge";
import { lexiqueDuCorpus } from "./lexique";
import { empreinteDeGrille, type ModeleQuiSait } from "./modele";
import { aEcrire } from "./suites";
import { vocabulaireDuCorpus } from "./vocabulaire";

export function modeleMidiDEssai(): ModeleQuiSait {
  const pieces = corpusDExercice(24, 1, "fr").pieces.map((p) => etiqueter(p, "fr")), ecrites = pieces.map(aEcrire);
  const vocabulaire = vocabulaireDuCorpus(ecrites, pieces.flatMap((p) => p.phrases ?? []));
  const forme = { ...TAILLES.petite, contexte: 256 }, graine = 1, passe = 1;
  return {
    nom: "modèle d'essai", taille: "petite", forme, graine,
    appris: {
      vocabulaire, poids: poidsDeDepart(forme, vocabulaire.signes.length, graine), langue: "fr", vus: forme.contexte,
      lexique: lexiqueDuCorpus(pieces.map((p) => ({ etiquettes: p.etiquettes ?? {}, phrases: p.phrases }))),
      juges: clesJugeables(ecrites).map((k) => formerUnJuge(k, ecrites, [])),
      courbe: [{ pas: 0, passe: 0, secondes: 0, apprentissage: 6, validation: 6 }, { pas: 10, passe, secondes: 1, apprentissage: 5, validation: 5.1 }],
      meilleur: { pas: 10, validation: 5.1 },
      carte: {
        corpus: "exercice", pieces: pieces.length, validation: 0, empreintes: ecrites.map((e) => empreinteDeGrille(e.grille)),
        identite: "essai", passes: passe, secondes: 1, fin: "passes", depart: "", carteGraphique: "",
      },
    },
  };
}

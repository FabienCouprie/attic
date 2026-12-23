// vues-domaine/vues.tsx — CE QUE LE DOMAINE AUDIO DÉCLARE AU REGISTRE DES VUES.
//
// CE FICHIER N'EST PLUS UN MODULE QUE LE SHELL IMPORTE, et c'est le renversement qui nomme la
// frontière. Il mêlait deux choses : la mécanique d'un registre de vues — ce qu'est une vue, ce que
// « avant » et « après » veulent dire, comment on en trouve une — et la liste ci-dessous, qui nomme
// des identifiants de composants AUDIO, avec les modules de vues qui vont avec.
//
// LE COMPTE SE LIT SUR LE FICHIER, et nulle part ailleurs : **102 entrées**, nommant 109 identifiants
// de composants par `parId` — un composant peut porter plusieurs identifiants, par alias —, et
// **29 modules de vues** importés ci-dessous. Ces chiffres sont ceux de ce fichier-ci : ils ne sont
// pas recopiés dans une seconde liste, parce qu'une liste recopiée vieillit.
//
// ET CELUI-CI AVAIT VIEILLI QUAND MÊME : il annonçait 81 entrées et 85 identifiants là où le fichier
// en portait 83 et 86. Un compte écrit en prose n'est pas tenu par le fichier dont il parle, et rien
// ici ne le relit. C'est relevé, non réparé : le garde qui le tiendrait reste à écrire.
//
// Le shell importait ce fichier pour sa mécanique et recevait le domaine avec : `AtelierNode`
// chargeait les vingt-et-un modules, et un domaine d'images aurait hérité d'un registre parlant de
// clavier SFZ.
//
// La mécanique vit désormais dans `ui/registre-vues.ts`, vide par défaut. Ce fichier-ci ne fait plus
// qu'une chose : APPELER `declarerVues` avec ce que l'audio a à montrer. Son import a donc un effet
// de bord, et c'est la racine de composition (`src/composition.ts`) qui le déclenche.
//
// Point d'extension multi-domaines (cf. PORTING-A-DOMAIN.md §6) : un autre domaine écrit son propre
// fichier de déclaration et le fait importer par sa racine de composition. Ni `registre-vues.ts` ni
// `AtelierNode.tsx` ne bougent.

import { Quiz } from "./Quiz";
import { Parcours } from "./Parcours";
import { EditeurFormule } from "./EditeurFormule";

import { ApercuDeSortie } from "./ApercuDeSortie";
import { ArbreRythmiqueVue } from "./ArbreRythmiqueVue";
import { RouleauSequence } from "./RouleauSequence";
import { SelecteurZonesMidi } from "./SelecteurZonesMidi";
import { CercleRetoucheVue } from "./CercleRetoucheVue";
import { CercleGammeVue } from "./CercleGammeVue";
import { CercleMelodiqueVue, CercleRythmiqueVue } from "./CercleVue";
import { VueExtraitVideo, VueFilmCercle, VueFilmProduit, VueMontageVideo, VuePistesMultiples, VueVideoMuette } from "./vues-video";
import { VueMontage } from "./vues-montage";
import { VueDepotAudio, VueFormeOnde, VueSelecteurMultiZones, VueUploadAudio, VueUploadImage, VueUploadPdf, VueUploadSvg } from "./vues-fichiers";
import { VueExplorateur } from "./vues-explorateur";
import { VueLecteurMusique } from "./vues-lecteur";
import { VueUploadIR, VueUploadMidi, VueUploadOnnx, VueUploadPd } from "./vues-midi";
import { VueCollections, VueExport } from "./vues-collections";
import { ClavierMelodie, ClavierSfz, VueApprentissage, VueBanqueSfz, VueOrchestreCsound } from "./vues-claviers";
import { ClavierIsomorphe } from "./ClavierIsomorphe";
import { VueADSR, VueComparateurAB, VueDetecteurAccords, VueEmotions, VueGenerateurScriptIA, VueNomsInstruments, VueOscillo, VueReponseFiltre, VueSequenceurAccords, VueSequenceurBatterieAvance, VueSequenceurMelodique, VueSpectre, VueSpectrogramme, VueStylesMusicaux, VueTessituresVoix } from "./vues-analyse";
import { VueGestionNodes, VueJuliaProcessor, VuePythonProcessor } from "./vues-code";
import { VueAnimationSvg, VueAttracteurIFS, VueColorSynth, VueComparaisonEsth, VueCouleurSunoIA, VueEsthetique, VueAccordMets, VueGalerieExposition, VueGout, VueGravure, VueImageDepuisAudio, VuePochette, VueRenduImage, VueTraceCourbe, VueVexFlow, VueVuMetre } from "./vues-images";
import { VueDemonstration, VueFilmApplication, VueModifierTexte, VueSortieTexte, VueSourceTexte } from "./vues-texte";
import { VueCarteSonore, VueCoordonneesSurCarte, VueCourbe, VueFichierEnregistrable } from "./vues-cartes";
import { CourbeLibreVue } from "./CourbeLibreVue";
import { MelangeSoundFontVue } from "./MelangeSoundFontVue";
import { VueDescriptionCorpus, VuePartageCorpus } from "./VueCorpus";
import { VueJeuCompose } from "./VueJeu";
import { VueBilanDuModele, VueCourbesDuModele } from "./VueModele";
import { declarerVues, parId } from "../ui/registre-vues";

// ── Plusieurs pistes sur un axe commun ──
// Le nœud pose leurs enveloppes sur lui-même à l'exécution : la vue ne recalcule rien et ne retient
// aucun son. Voir `plugins/visualiseur-multipiste.ts` et `audio/pistes-visu.ts`.

declarerVues([
  // Enregistreur et entrée micro : la logique d'enregistrement est dans l'inspecteur,
  // pas dans une vue avant (évite le décalage du handle de sortie).
  { correspond: parId("generateur-courbe", "suiveur-caracteristique"), vue: VueCourbe, position: "avant" },
  // La courbe libre est SON PROPRE ÉDITEUR : sa vue est le tracé, pas un aperçu d'un résultat.
  { correspond: parId("courbe-libre"), vue: CourbeLibreVue, position: "avant" },
  // Le mélange porte son propre lecteur vivant à trois gains : le lecteur générique ferait doublon.
  { correspond: parId("melange-soundfont"), vue: MelangeSoundFontVue, position: "avant", porteLecteur: true },
  // L'arbre rythmique se dessine : la notation en listes reste la source de verite, la vue l'ecrit.
  { correspond: parId("arbre-rythmique"), vue: ArbreRythmiqueVue, position: "avant" },
  { correspond: parId("visualiseur-forme-onde"), vue: VueFormeOnde, position: "avant" },
  // Aucun lecteur à déclarer : ce nœud ne rend pas de son, et n'en propose donc pas l'écoute.
  { correspond: parId("visualiseur-multipiste"), vue: VuePistesMultiples, position: "avant" },
  { correspond: parId("rouleau-sequence"), vue: RouleauSequence, position: "avant" },
  // Les cercles se cliquent : la vue est l'editeur, et le motif qu'elle ecrit vit dans un reglage.
  { correspond: parId("cercle-rythmique"), vue: CercleRythmiqueVue, position: "avant" },
  { correspond: parId("cercle-melodique"), vue: CercleMelodiqueVue, position: "avant" },
  // Celui-ci montre le cercle qu'il a RECU, et non un cercle deduit de ses reglages : il le tient
  // du canal `designe`, dont un changement de reglage ne perime pas le contenu. Sans cela, le clic
  // qui allume une place effacerait le dessin qu'on est en train de cliquer.
  { correspond: parId("cercle-retouche"), vue: CercleRetoucheVue, position: "avant" },
  // Et celui-ci montre le cercle qu'il a PRODUIT de ses réglages : il ne se clique donc pas, une
  // retouche écrirait par-dessus ce que la gamme nommée dit.
  { correspond: parId("cercle-gamme"), vue: CercleGammeVue, position: "avant" },
  // Le film se regarde ici ; le MP4 produit s'enregistre par le bouton de la vue elle-même.
  { correspond: parId("montage-video"), vue: VueMontageVideo, position: "avant" },
  { correspond: parId("extrait-video"), vue: VueExtraitVideo, position: "avant" },
  // Le film gravé se regarde sur place : c'est la seule façon de voir où le texte est tombé.
  { correspond: parId("sous-titres-incrustes"), vue: VueFilmProduit, position: "avant" },
  // Après le lecteur : le son rendu garde le lecteur commun, la vidéo muette s'enregistre en dessous.
  { correspond: parId("separer-image-son"), vue: VueVideoMuette, position: "apres" },
  // L'ONDE PORTE LE LECTEUR, donc le nœud n'en pose pas un second — relevé par Fabien : « le
  // sélecteur multizone a un deuxième lecteur, le sien, et un lecteur classique supplémentaire ».
  // Le sien est le bon : son bouton, son compteur et sa tête de lecture vivent sur l'onde, où se
  // tracent les zones, et l'on y cherche un instant en cliquant le dessin plutôt qu'une réglette.
  { correspond: parId("selecteur-multi-zones"), vue: VueSelecteurMultiZones, position: "avant", porteLecteur: true },
  // Le rouleau MIDI joue le son que le nœud rend, avec sa tête de lecture (D11 B, lot 4) : le lecteur
  // générique ferait double emploi.
  { correspond: parId("selecteur-multi-zones-midi"), vue: SelecteurZonesMidi, position: "avant", porteLecteur: true },
  // LA LIGNE DE TEMPS PORTE LE LECTEUR, donc le nœud n'en pose pas un second : la tête de lecture ne
  // saurait pas lequel suivre, et deux jeux de commandes pour un même son se contrediraient.
  { correspond: parId("montage", "maquette"), vue: VueMontage, position: "avant", porteLecteur: true },
  { correspond: parId("analyseur-spectre"), vue: VueSpectre, position: "avant" },
  { correspond: parId("spectrogramme"), vue: VueSpectrogramme, position: "avant" },
  { correspond: parId("oscillateur"), vue: VueOscillo, position: "avant" },
  { correspond: parId("reponse-filtre"), vue: VueReponseFiltre, position: "avant" },
  { correspond: parId("comparateur-ab"), vue: VueComparateurAB, position: "avant" },
  { correspond: parId("sequenceur-batterie-avance"), vue: VueSequenceurBatterieAvance, position: "avant" },
  { correspond: parId("sequenceur-melodique"), vue: VueSequenceurMelodique, position: "avant" },
  { correspond: parId("sequenceur-accords"), vue: VueSequenceurAccords, position: "avant" },
  { correspond: parId("generateur-audio-mathematique", "formule-echantillons", "formule-spectrale"), vue: EditeurFormule, position: "avant" },
  { correspond: parId("enveloppe-adsr"), vue: VueADSR, position: "avant" },
  { correspond: parId("noms-instruments"), vue: VueNomsInstruments, position: "avant" },
  { correspond: parId("styles-musicaux"), vue: VueStylesMusicaux, position: "avant" },
  { correspond: parId("emotions"), vue: VueEmotions, position: "avant" },
  { correspond: parId("tessitures-voix"), vue: VueTessituresVoix, position: "avant" },
  { correspond: parId("generateur-script-ia"), vue: VueGenerateurScriptIA, position: "avant" },
  { correspond: parId("couleur-suno-ia"), vue: VueCouleurSunoIA, position: "avant" },
  { correspond: parId("detecteur-accords"), vue: VueDetecteurAccords, position: "avant", masqueMessage: true },
  { correspond: parId("vu-metre"), vue: VueVuMetre, position: "avant" },
  { correspond: parId("score-esthetique"), vue: VueEsthetique, position: "avant" },
  { correspond: parId("comparaison-esthetique"), vue: VueComparaisonEsth, position: "avant" },
  { correspond: parId("decrire-corpus"), vue: VueDescriptionCorpus, position: "avant" },
  { correspond: parId("partager-corpus"), vue: VuePartageCorpus, position: "avant" },
  { correspond: parId("apprentissage", "modele-appris"), vue: VueCourbesDuModele, position: "avant" },
  { correspond: parId("eprouver-modele"), vue: VueBilanDuModele, position: "avant" },
  { correspond: parId("composer-modele"), vue: VueJeuCompose, position: "avant" },
  { correspond: parId("colorsynth"), vue: VueColorSynth, position: "avant" },
  { correspond: parId("generateur-pochette"), vue: VuePochette, position: "avant" },
  { correspond: parId("visualisation-songsee"), vue: VueImageDepuisAudio, position: "avant" },
  { correspond: parId("goniometre"), vue: VueImageDepuisAudio, position: "avant" },
  { correspond: parId("visualiseur-courbe"), vue: VueTraceCourbe, position: "avant" },
  { correspond: parId("attracteur-ifs"), vue: VueAttracteurIFS, position: "avant" },
  { correspond: parId("cercle-pulsant"), vue: VueAnimationSvg, position: "avant", porteLecteur: true },
  { correspond: parId("rebond-sonore"), vue: VueAnimationSvg, position: "avant", porteLecteur: true },
  { correspond: parId("billard-sonore"), vue: VueAnimationSvg, position: "avant", porteLecteur: true },
  // Le film n'a aucun port : cette vue est le seul endroit où on le voit et d'où on l'écrit.
  { correspond: parId("cercle-film"), vue: VueFilmCercle, position: "avant" },
  // L'ACCORD METS-MUSIQUE A SA VUE À LUI, et les deux autres gardent la leur : il est le seul des
  // trois à porter une dégustation RÉGLÉE, donc le seul qui ait deux profils à montrer. « Goût du
  // son » et « Parfum » mesurent ce qu'on leur donne, et n'ont rien qui suive un curseur.
  { correspond: (f) => f === "accord-mets-musique", vue: VueAccordMets, position: "avant" },
  { correspond: (f) => f === "gout-du-son" || f === "parfum-motif", vue: VueGout, position: "avant" },
  { correspond: parId("rendu-image"), vue: VueRenduImage, position: "avant" },
  { correspond: parId("camelot"), vue: VueRenduImage, position: "avant" },
  { correspond: parId("texte-image"), vue: VueRenduImage, position: "avant" },
  // UNE SORTIE IMAGE NE SE MONTRE PAS D'ELLE-MÊME, et ces trois composants n'avaient pas de vue :
  // relevé le 2026-10-29, MOSS passait à « Done » après 165 s de calcul sans rien montrer, l'image ne
  // se voyant qu'à travers un « Rendu d'image » branché derrière. Le relevé du registre a trouvé les
  // deux autres. `contrat-vues-image.test.ts` le tient, et dit pourquoi la classification de pistes
  // reste sans graphique sur son nœud.
  { correspond: parId("texte-image-moss"), vue: VueRenduImage, position: "avant" },
  { correspond: parId("texte-image-klein"), vue: VueRenduImage, position: "avant" },
  { correspond: parId("spectrogramme-fractal"), vue: VueRenduImage, position: "avant" },
  { correspond: parId("spectrogramme-image"), vue: VueRenduImage, position: "avant" },
  { correspond: (f) => f.startsWith("vexflow-"), vue: VueVexFlow, position: "avant", masqueMessage: true },
  { correspond: parId("partition-verovio"), vue: VueGravure, position: "avant" },
  { correspond: parId("partition-guitare"), vue: VueGravure, position: "avant" },
  { correspond: parId("partition-piano"), vue: VueGravure, position: "avant" },
  { correspond: parId("galerie-exposition"), vue: VueGalerieExposition, position: "avant" },
  { correspond: parId("carte-sonore"), vue: VueCarteSonore, position: "avant" },
  { correspond: parId("coordonnees-sur-carte"), vue: VueCoordonneesSurCarte, position: "avant" },
  { correspond: parId("gestion-nodes"), vue: VueGestionNodes, position: "avant" },
  { correspond: parId("python-processor"), vue: VuePythonProcessor, position: "avant" },
  { correspond: parId("julia-processor"), vue: VueJuliaProcessor, position: "avant" },
  { correspond: parId("source-texte"), vue: VueSourceTexte, position: "avant" },
  { correspond: parId("sortie-texte"), vue: VueSortieTexte, position: "avant", masqueMessage: true },
  { correspond: parId("modifier-texte"), vue: VueModifierTexte, position: "avant" },
  { correspond: parId("demonstration"), vue: VueDemonstration, position: "apres" },
  { correspond: parId("film-application"), vue: VueFilmApplication, position: "apres" },
  { correspond: parId("entree-audio", "sampler-personnalise", "metadonnees-audio"), vue: VueUploadAudio, position: "avant", porteLecteur: true },
  { correspond: parId("ecrire-metadonnees-audio", "effacer-metadonnees-audio"), vue: VueDepotAudio, position: "avant" },
  { correspond: parId("ecrire-metadonnees-audio", "effacer-metadonnees-audio"), vue: VueFichierEnregistrable, position: "avant" },
  { correspond: parId("entree-image"), vue: VueUploadImage, position: "avant" },
  { correspond: parId("entree-image"), vue: VueRenduImage, position: "avant" },
  { correspond: parId("lecteur-svg"), vue: VueUploadSvg, position: "avant" },
  { correspond: parId("lecteur-svg"), vue: VueRenduImage, position: "avant" },
  { correspond: parId("entree-pdf"), vue: VueUploadPdf, position: "avant" },
  { correspond: parId("explorateur-musique"), vue: VueExplorateur, position: "avant", porteLecteur: true },
  { correspond: parId("lecteur-midi"), vue: VueUploadMidi, position: "avant" },
  { correspond: parId("classificateur-genre", "separateur-ia"), vue: VueUploadOnnx, position: "avant" },
  // Une petite onde en face de chaque sortie, pour savoir laquelle porte quelque chose avant de la brancher.
  { correspond: parId("separateur-ia"), vue: ApercuDeSortie, position: "sortie" },
  { correspond: parId("reverbe-convolution"), vue: VueUploadIR, position: "apres" },
  { correspond: parId("pure-data"), vue: VueUploadPd, position: "avant" },
  { correspond: (f) => f.startsWith("collection-") && f !== "collection-lecteur-musique", vue: VueCollections, position: "apres" },
  { correspond: parId("collection-lecteur-musique"), vue: VueLecteurMusique, position: "apres" },
  { correspond: parId("sortie-audio", "sortie-midi", "convertisseur-audio", "convertisseur-mp3-wav"), vue: VueExport, position: "apres" },
  { correspond: parId("clavier-melodie"), vue: ClavierMelodie, position: "apres" },
  { correspond: parId("clavier-isomorphe"), vue: ClavierIsomorphe, position: "apres" },
  { correspond: parId("clavier-sfz"), vue: ClavierSfz, position: "apres" },
  { correspond: parId("banque-sfz"), vue: VueBanqueSfz, position: "apres" },
  { correspond: parId("orchestre-csound"), vue: VueOrchestreCsound, position: "apres" },
  { correspond: parId("clavier-apprentissage"), vue: VueApprentissage, position: "apres" },
  { correspond: parId("quiz"), vue: Quiz, position: "avant" },
  { correspond: parId("parcours"), vue: Parcours, position: "avant" },
]);


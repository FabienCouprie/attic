// tests-e2e/empreintes.spec.ts — Le son d'un composant ne change pas sans qu'on l'ait voulu.
//
// POURQUOI CE FICHIER EXISTE, et c'est la pièce qui manquait le plus.
//
// Douze composants ont été déplacés hors du fil de l'interface, et j'ai vérifié à chaque fois que
// leur son restait identique en comparant une empreinte avant et après. Ces douze vérifications
// reposaient sur ma discipline : elles n'étaient consignées nulle part, et rien ne les rejouait.
// Or c'est exactement la classe de faute qui s'est produite — une migration à moitié faite, dont les
// tests passaient parce qu'ils regardaient la forme du code et non son effet.
//
// CE QUE CE FICHIER CHANGE. L'empreinte de chaque composant surveillé est ENREGISTRÉE dans
// `empreintes.json`, versionné. Toute modification qui altère une sortie fait échouer ce test, sans
// que j'aie à y penser ni à l'affirmer. Ce n'est plus moi qui certifie l'identité du son : c'est le
// dépôt.
//
// CE QUE L'EMPREINTE EST, ET CE QU'ELLE N'EST PAS. Deux nombres par sortie audio, valeur efficace et
// crête, à neuf décimales. Elle attrape tout changement de niveau, de longueur ou de contenu global ;
// elle n'attraperait pas deux échantillons échangés à énergie égale. C'est un filet, non une preuve
// d'égalité bit à bit, et c'est ce filet-là qui a suffi à prendre chacune de mes erreurs.
//
// POUR L'ÉTABLIR OU L'ÉTENDRE : `ECRIRE_EMPREINTES=1 npx playwright test tests-e2e/empreintes.spec.ts`
// Relire le diff AVANT de le committer : une empreinte qui change est soit un progrès voulu, soit
// exactement le défaut que ce fichier existe pour attraper.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

import { DUREE_SEC, FREQUENCE, mesurerComposant } from "./banc-mesure";
import { couperLeSoundFont } from "./couper-le-soundfont";
import { serveurDeVerification } from "./serveur-de-developpement";
import { ecartDeSommes, SOMME_TROP_LARGE, TEMOIN_ATTENDU, temoinDuReleve } from "./sommes-hors-ligne";

// CE FICHIER N'AMORÇAIT PAS SON SERVEUR : il attendait qu'un serveur tourne déjà sur 5175, celui de
// Fabien. C'est pour cela qu'il ne pouvait pas entrer en intégration continue, et pour cela que sa
// base d'empreintes a pu DÉRIVER TROIS SEMAINES sans que rien ne le dise.
const devUrl = serveurDeVerification(5211);
// Ce fichier est chargé comme module ES : __dirname n'y existe pas.
const ICI = dirname(fileURLToPath(import.meta.url));
const CHEMIN = resolve(ICI, "empreintes.json");
const ecrire = process.env.ECRIRE_EMPREINTES === "1";

/**
 * Les composants surveillés, et le worker que chacun couvre.
 *
 * LA RÈGLE D'APPARTENANCE : tout composant dont le calcul a été déplacé hors du fil, ou dont un
 * module partagé a été retouché, entre ici. `couverture-empreintes.test.ts` refuse qu'un worker de
 * calcul existe sans qu'un composant d'ici le réclame : c'est ce qui empêche la liste de vieillir.
 */
const SURVEILLES: {
  id: string;
  worker?: string;
  parametres?: Record<string, string | number>;
  /** Les rangs d'entrée qui reçoivent le son d'essai, quand une seule ne suffit pas. */
  entreesAudio?: number[];
}[] = [
  // Déplacés dans un worker.
  { id: "phase-pghi", worker: "pghi-worker.ts" },
  { id: "stn-sinus-transitoires-bruit", worker: "stn-worker.ts" },
  { id: "sms-sinusoides-bruit", worker: "sms-worker.ts" },
  { id: "decomposition-atomique", worker: "atomes-worker.ts" },
  // LA GRAINE EST ÉPINGLÉE ICI, ET NON LAISSÉE AU DÉFAUT DE LA FICHE. Ces composants tirent au
  // hasard, et leur défaut de graine se trouve non nul, donc leur rendu est reproductible ; mais
  // ce défaut appartient à la fiche, et le changer déplacerait leur empreinte sans que personne
  // ne l'ait voulu. Épinglée au banc, la valeur dit ce qu'on mesure.
  { id: "texture-statistique", worker: "texture-worker.ts", parametres: { "Graine": 1 } },
  { id: "correction-hauteur", worker: "correction-hauteur-worker.ts" },
  { id: "shimmer", worker: "shimmer-worker.ts", parametres: { "Graine": 1 } },
  { id: "suiveur-hauteur", worker: "hauteur-worker.ts" },
  // POUSSÉ DE 12 DB, pour que l'empreinte tienne une limitation réelle : aux réglages d'ouverture,
  // le son d'essai reste sous le plafond et le composant ne ferait que le rendre.
  { id: "limiteur-crete-vraie", worker: "limiteur-crete-vraie-worker.ts", parametres: { "Gain": 12 } },
  // LA RÉFÉRENCE EST LE 660 HZ DU SON D'ESSAI, le même sur les deux canaux : au réglage d'ouverture,
  // 50 Hz, le son d'essai n'en porte aucune, et le composant le rendrait tel quel.
  { id: "correction-pleurage", worker: "correction-pleurage-worker.ts", parametres: { "Référence": 660 } },
  // L'INFÉRENCE ONNX, hors du fil depuis le 2026-11-06. Son empreinte a été enregistrée sur le calcul
  // d'avant, dans la page, puis retrouvée à l'identique par le worker. Le séparateur MDX-Net passe
  // par le même ouvrier ; il n'est pas ici, son fournisseur « Auto » prenant WebGPU là où il existe.
  { id: "debruitage-ia", worker: "inference-onnx-worker.ts" },
  // LES CRITÈRES DE SCHAEFFER, hors du fil depuis le 2026-11-06 : 379 ms de gel total sur le son
  // d'essai avant. Leur sortie audio est l'entrée rendue telle quelle ; c'est leur MESSAGE, qui
  // nomme la masse, la forme et l'allure, que la base tient au caractère près. Empreinte écrite
  // sur le calcul d'avant, dans la page, puis retrouvée par le worker.
  { id: "criteres-schaefferiens", worker: "criteres-schaefferiens-worker.ts" },
  // LA RESTAURATION D'ÉCRÊTAGE, hors du fil depuis le 2026-11-06. Le son d'essai n'est pas écrêté :
  // le seuil manuel de 0,5, sous sa crête de 0,528, lui donne 0,5 % d'échantillons à réparer, ce qui
  // gelait la page 2 875 ms avant. Empreinte écrite sur le calcul d'avant, puis retrouvée par le worker.
  { id: "restauration-ecretage", worker: "declipper-worker.ts", parametres: { "Seuil": "Manuel", "Seuil manuel": 0.5 } },
  // LE REMPLISSAGE DE TROU, hors du fil depuis le 2026-11-06. Le son d'essai n'a pas de silence : à
  // −20 dB, la détection y trouve 72 creux à boucher, 73 ms en tout, ce qui gelait la page 749 ms
  // avant. Empreinte écrite sur le calcul d'avant, puis retrouvée par le worker.
  { id: "remplissage-trou", worker: "inpainting-worker.ts", parametres: { "Trous": "Silences détectés", "Seuil de silence": -20 } },
  // LA RÉVERBÉRATION À RÉSEAU DE RETARDS, hors du fil depuis le 2026-11-07 : 105 ms de gel total sur
  // le son d'essai avant, un calcul qui croît avec la durée du son. Ses deux sorties, le son et la
  // réponse impulsionnelle, et son message, qui chiffre les deux RT60 mesurés, sont tenus. Empreinte
  // écrite sur le calcul d'avant, puis retrouvée par le worker.
  { id: "reverbe-reseau", worker: "fdn-worker.ts" },
  // LE DÉTECTEUR DE TEMPO, hors du fil depuis le 2026-11-07 : 112 ms de gel total sur le son d'essai
  // avant. Sa mesure est celle de l'« Analyse audio », qui partage son ouvrier ; c'est son MESSAGE
  // qui porte le tempo et sa fiabilité. Empreinte écrite sur le calcul d'avant, puis retrouvée par
  // le worker.
  { id: "detecteur-tempo", worker: "analyse-worker.ts" },
  // L'ANALYSE ÉMOTIONNELLE, hors du fil depuis le 2026-11-07 : 211 ms de gel total sur le son d'essai
  // avant. Elle ajoute à l'analyse d'ensemble la sonie et la brillance de Meyda ; son MESSAGE porte
  // l'émotion et sa confiance, qui dépendent des quatre. Empreinte écrite sur le calcul d'avant,
  // puis retrouvée par le worker.
  { id: "analyse-emotionnelle", worker: "emotion-worker.ts" },
  // LA MATRICE D'AUTO-SIMILARITÉ, hors du fil depuis le 2026-11-07 : 1 128 ms de gel total sur deux
  // minutes de son avant, par son chromagramme trame par trame. À la trame de 0,1 s, le son d'essai
  // lui donne trente et une trames ; son MESSAGE porte le nombre de sections et de trames, sa
  // matrice et sa structure étant de l'image et du texte. Empreinte écrite sur le calcul d'avant,
  // puis retrouvée par le worker.
  { id: "auto-similarite", worker: "auto-similarite-worker.ts", parametres: { "Trame": 0.1 } },
  // LA FAMILLE MULTICANAL, hors du fil depuis le 2026-11-07 : sur deux minutes de son, le
  // « Spatialiseur » gelait 663 ms d'un bloc et le « Rendu d'objets » 872 ms. Les deux partagent
  // leur ouvrier ; l'un place une source, l'autre rend l'objet d'essai, tous deux en 7.1.4, douze
  // canaux. Empreintes écrites sur le calcul d'avant, puis retrouvées par le worker.
  { id: "spatialiseur", worker: "multicanal-worker.ts" },
  { id: "rendu-objets", worker: "multicanal-worker.ts" },
  // LA FICHE TECHNIQUE PARTAGE L'OUVRIER DU SUIVEUR, et c'est voulu : sa notice promet qu'elle ne
  // peut pas contredire le suiveur de hauteur. Son empreinte audio est celle de l'entrée, qu'elle
  // laisse passer ; c'est son MESSAGE qui porte les chiffres mesurés, hauteur comprise.
  { id: "fiche-technique", worker: "hauteur-worker.ts" },
  { id: "harmonizer", worker: "harmoniser-worker.ts" },
  { id: "voice-changer", worker: "formants-worker.ts" },
  // LA FAMILLE DES MELS. L'analyse et la synthèse sont sorties du fil le même jour : avant, huit
  // tours de Griffin-Lim sur cinq secondes de son laissaient la sonde sans un battement pendant
  // 14 049 millisecondes. « Spectrogramme → son » prend peu de tours ici pour que le banc tienne
  // dans son temps ; c'est l'identité du son qui est surveillée, pas sa durée de calcul.
  // LA PASSE SUR LES PLUS LENTS, premier lot. Le relevé des composants audio vers audio donne leur
  // temps et leur gel sur trois secondes de son ; ces deux-là figeaient TOTALEMENT, 615 et 245
  // millisecondes sans qu'un seul message passe.
  { id: "glissando-tonalite", worker: "glissando-worker.ts" },
  { id: "changement-tonalite", worker: "tonalite-worker.ts" },
  // LES QUATRE MISES EN FORME DE WISHART PARTAGENT UN WORKER, le mode voyageant avec les réglages.
  // Toutes les quatre figeaient totalement : 329, 260, 238 ms et le gel sans un seul message.
  // `glissando-interieur` était déjà surveillé plus bas pour sa modulation ; il est monté ici le
  // jour où il a reçu son worker, deux entrées pour un même composant s'écrasant dans la base.
  // Deux calculs déjà purs et déjà par voie : il ne leur manquait qu'une signature à un seul objet
  // de réglages, le dialogue des workers n'en passant pas cinq. 585 et 429 ms de gel total.
  // LE PREMIER COMPOSANT RÉPARTI SUR PLUSIEURS OUVRIERS. Il ne découpe pas son travail par canal
  // mais par racine : dix-neuf transpositions indépendantes, qui tournent de front. 14 390 ms de
  // gel total avant, et c'était le plus long du catalogue. Sa première sortie est une banque, que
  // le banc ne sait pas empreindre ; la seconde est l'aperçu audio, et c'est elle qui est surveillée.
  { id: "banque-clavier", worker: "banque-worker.ts" },
  { id: "separation-harmonique-percussive", worker: "hpss-worker.ts" },
  // Neuf sorties, une empreinte chacune. Seule la méthode par défaut, Linkwitz-Riley 8, est
  // surveillée ici : deux entrées pour un même composant s'écraseraient dans la base, et la FFT à
  // phase nulle est tenue au calcul par `audio/repartiteur-bandes.test.ts`, qui exige le même module.
  { id: "repartiteur-bandes", worker: "repartiteur-bandes-worker.ts" },
  // L'échelle à diodes, résolue à chaque échantillon à deux fois la cadence : sortie du fil dès sa
  // naissance, et surveillée à ses réglages par défaut.
  { id: "filtre-tb303", worker: "filtre-tb303-worker.ts" },
  // Sa sortie n'a pas la longueur de son entrée : le socle rend la voie telle quelle, et c'est le
  // composant qui fabrique son tampon.
  { id: "vitesse-variable", worker: "vitesse-worker.ts" },
  { id: "ondelettes", worker: "ondelettes-worker.ts" },
  // LA DURÉE EST RAMENÉE À UNE SECONDE, et c'est la seule chose qu'on règle ici : la
  // reconstruction de phase parcourt tout le spectrogramme, et quatre secondes au réglage par
  // défaut feraient de ce composant le plus lent du banc sans rien prouver de plus.
  { id: "granulation-spectrale", worker: "granulation-spectrale-worker.ts", parametres: { "Durée": 1, "Graine": 1 } },
  // Quatre des cinq mises en forme du Composers' Desktop Project, qui partagent un worker comme
  // celles de Wishart. « Peignes accordés » ne passe pas par ce passage-là.
  { id: "formule-spectrale", worker: "formule-spectrale-worker.ts" },
  { id: "peignes-accordes", worker: "peigne-worker.ts" },
  { id: "etirement-spectre", worker: "cdp-worker.ts" },
  { id: "arpege-spectral", worker: "cdp-worker.ts" },
  { id: "crible-harmonique", worker: "cdp-worker.ts" },
  { id: "melange-fenetres", worker: "cdp-worker.ts" },
  { id: "tracage-spectral", worker: "wishart-worker.ts" },
  { id: "flou-spectral", worker: "wishart-worker.ts" },
  { id: "gel-spectral", worker: "wishart-worker.ts" },
  { id: "glissando-interieur", worker: "wishart-worker.ts" },
  // SECOND LOT DE LA PASSE SUR LES PLUS LENTS, trouvé en élargissant le relevé. Le premier ne
  // portait que sur les composants audio VERS audio ; ces quatre-là rendent du texte, une courbe ou
  // un journal en plus de leur son, et ils figeaient tout autant — 248, 228, 203 et 154
  // millisecondes sans qu'un seul message passe.
  { id: "gout-du-son", worker: "gout-worker.ts" },
  // La même mesure, que ces deux-là faisaient en plus SUR LE FIL pour corriger le registre de leur
  // motif : 2 785 et 816 ms de gel au banc avant. Empreintes écrites sur le calcul d'avant, puis
  // retrouvées par le worker.
  { id: "accord-mets-musique", worker: "gout-worker.ts" },
  { id: "parfum-motif", worker: "gout-worker.ts" },
  { id: "ecosysteme", worker: "ecosysteme-worker.ts", parametres: { "Graine": 7 } },
  { id: "reverberation-velours", worker: "velours-worker.ts", parametres: { "Graine": 1 } },
  { id: "reverbe-hachee", worker: "hachee-worker.ts" },
  // TROISIÈME LOT : LES GÉNÉRATEURS. Ceux-là n'ont aucune entrée audio, donc aucun canal à
  // découper, et leur calcul ne se coupe pas en tâches indépendantes — une phase s'accumule d'un
  // échantillon au suivant. Ils passent par `parUneFois`, qui est `parLot` avec un lot de un.
  // Relevé avant, sans qu'un seul message passe : 492, 475, 342 et 176 millisecondes.
  { id: "glissando-de-gamme", worker: "glissando-agregats-worker.ts" },
  { id: "glissando-harmonique", worker: "glissando-agregats-worker.ts" },
  { id: "battements-binauraux", worker: "binaural-worker.ts" },
  { id: "spirale-logarithmique", worker: "spirale-worker.ts" },
  { id: "son-spectrogramme", worker: "spectrogramme-analyse-worker.ts" },
  { id: "spectrogramme-son", worker: "spectrogramme-synthese-worker.ts", parametres: { Tours: 2, Graine: 7 } },
  // Rendus vivants par la respiration.
  { id: "griffin-lim" },
  { id: "assaisonnement-sonore" },
  // Non déplacés, mais ils partagent les cœurs extraits de `commun.ts` : ce sont eux qui prouvent
  // qu'une extraction dans un fichier central n'a rien changé au son de ceux qui en dépendent.
  // `changement-tonalite` était ici pour cette raison ; il est monté plus haut le jour où il a reçu
  // son worker, et deux entrées pour un même composant se seraient écrasées dans la base.
  { id: "octaver" },
  { id: "paulstretch" },
  // LES QUATORZE EFFETS RENDUS PAR LE WEB AUDIO. Leur empreinte est enregistree AVANT qu'ils
  // recoivent une entree Modulation : sans branchement, elle ne doit pas bouger d'un chiffre.
  { id: "de-esser" },
  { id: "particules" },
  // resonance-audio est ecarte de la base : il rend un son DIFFERENT a chaque execution, mesure sur
  // trois passages, 0,126 puis 0,194 puis 0,171 de valeur efficace. Une empreinte ne peut pas le
  // surveiller, et un test capricieux finit desactive. Sa modulation sera verifiee autrement.
  { id: "exciter" },
  { id: "quadrafuzz" },
  { id: "reverb-fractale" },
  { id: "reverbe-convolution" },
  { id: "distorsion" },
  { id: "piece-lucier" },
  { id: "compresseur-multibande" },
  // PREMIER LOT DE LA CAMPAGNE DE MODULATION. Leur empreinte est enregistree AVANT qu'ils
  // recoivent une entree Modulation : sans branchement, elle ne doit pas bouger d'un chiffre.
  { id: "reverberation" },
  { id: "delay-stereo" },
  { id: "chorus" },
  { id: "flanger" },
  { id: "ring-modulator" },
  { id: "bitcrusher" },
  // SECOND LOT DE LA CAMPAGNE DE MODULATION : les dix-sept a cible unique. Leur empreinte est
  // enregistree AVANT qu'ils recoivent une entree Modulation. `octaver` et
  // `stn-sinus-transitoires-bruit` sont deja surveilles plus haut et ne sont pas repetes ici.
  // Il lui faut deux sons : sans le second il ne rend rien, et son empreinte serait vide.
  { id: "convolution-deux-sons", entreesAudio: [0, 1] },
  { id: "decaleur-frequence" },
  // Cible et modele : deux entrees, comme la convolution.
  { id: "transfert-enveloppe", entreesAudio: [0, 1] },
  { id: "transient-shaper" },
  { id: "montage-grains" },
  { id: "suppression-clics", worker: "suppression-clics-worker.ts" },
  { id: "doppler" },
  // Son et filtre : deux entrees.
  { id: "filtrage-spectre", entreesAudio: [0, 1] },
  { id: "largeur-stereo" },
  { id: "mono-grave" },
  { id: "shift-formants" },
  { id: "dereverberation" },
  { id: "formule-echantillons" },
  // Cible et corpus : deux entrees. Le corpus est ici le son d'essai lui-meme, ce qui suffit a
  // mesurer une identite ; ce n'est pas un usage musical du composant.
  { id: "mosaiquage", entreesAudio: [0, 1] },
  // Le generateur de courbe : une sortie de type courbe, et non audio. Il entre ici sur la forme
  // Logistique, dont l etiquette annoncait une courbe en S et rendait une suite chaotique. Son
  // empreinte porte le nombre de paliers, qui distingue une courbe lisse d un escalier.
  { id: "generateur-courbe", parametres: { Forme: "Logistique" } },
  // La courbe libre : une sortie de type courbe, dessinée à la main. Son empreinte porte un jeu de
  // points déplacés, pour distinguer une interpolation juste d'une ligne plate.
  { id: "courbe-libre", parametres: { Points: "0:0.2;0.25:0.8;0.5:0.1;0.75:0.9;1:0.4" } },
  // LE BRUIT ROSE ET LE PASSE-TOUT D'ACCORD, ÉCRITS UNE SEULE FOIS le 2026-11-27 : quatre copies du
  // filtre de Kellet et deux du passe-tout sont devenues `core/bruit-rose.ts` et
  // `audio/passe-tout.ts`. « Peignes accordés » est surveillé plus haut ; ces deux générateurs
  // prennent les deux modules, et leur empreinte a été écrite sur les copies d'avant. Graine épinglée :
  // leur défaut, zéro, tire au sort à chaque exécution.
  { id: "pluck-synth", parametres: { Graine: 7 } },
  { id: "generateur-bruit", parametres: { Type: "Rose", Graine: 7 } },
  // « INSTRUMENTS CSOUND » SUR `wgpluck2` REVIENT DANS LA BASE le 2026-12-08, comparé au chiffre près,
  // décision de Fabien du même jour. Il en était sorti le 2026-11-28 : 0,273423763 de valeur efficace
  // ici, 0,268730044 sur l'intégration continue. L'écart ne venait pas du processeur mais de la
  // fréquence de la carte son, à laquelle Csound calculait (48 kHz ici, 44,1 sur le coureur) : depuis
  // qu'il calcule à celle du projet, le code de master rend ici 0,268730044, au chiffre de la CI. Sa
  // ligne a été écrite sur le rendu complet (voir la note de `TOLERANCES`). Son réglage « Réflexion »
  // est tenu par `src/plugins/csound.test.ts`.
  { id: "csound-instruments-physiques", parametres: { Instrument: "wgpluck2" } },
  // LA CORDE DE KARPLUS-STRONG, née le 2026-11-27 sur le même `audio/corde-pincee.ts`, graine épinglée.
  // Elle reçoit le MIDI d'essai, que le banc donne à son entrée MIDI ; « Pluck Synth » aussi, depuis
  // qu'il a la sienne (2026-11-28), et son empreinte a été réécrite ce jour-là.
  { id: "karplus-strong", parametres: { "Graine": 1 } },
  // « FM À SIX OPÉRATEURS », SANS SON MIDI. Il a reçu une entrée MIDI le 2026-12-03, sous la contrainte
  // que sans elle il rende le son d'avant ; son empreinte a été écrite ce jour-là sur le code d'avant.
  // Aucun rang n'est nourri : le banc donnerait sinon le MIDI d'essai à l'entrée 0, et mesurerait l'autre
  // chemin. Le chemin MIDI est tenu par `src/audio/fm-midi.test.ts`.
  { id: "fm-six-operateurs", entreesAudio: [] },
  // « PRESET SOUNDFONT », inscrit le 2026-12-04. Son aperçu est joué par le rendu SoundFont sur le
  // preset qu'il écrit puis relit : il traverse l'écrivain SF2, l'analyseur et la recherche des zones,
  // sans SoundFont chargé, ce que le banc permet. Le son d'essai entre à « Son 1 », le rang 2.
  { id: "preset-soundfont", entreesAudio: [2] },
];

interface Ligne {
  empreintes: (string | null)[];
  message: string | null;
}

/**
 * Les composants dont le rendu n'est pas reproductible au bit près d'une machine à l'autre, et la
 * tolérance RELATIVE déclarée pour chacun.
 *
 * ELLE EST VIDE DEPUIS LE 2026-12-08, décision de Fabien du même jour, et ce qui suit dit pourquoi elle
 * a existé. LA DÉRIVE NE VENAIT PAS DU PROCESSEUR. Csound calculait à la fréquence de la carte son :
 * 48 kHz sur la machine qui a écrit la base, 44,1 kHz sur le coureur de l'intégration continue. Depuis
 * le 2026-12-06, il calcule à celle du projet, et la machine qui avait écrit 0,148725542 rend au
 * chiffre près ce que le coureur rendait, 0,148697419 (« Instruments Csound » sur `wgpluck2` de même,
 * voir sa ligne plus haut). ET LA TOLÉRANCE CACHAIT UN VRAI CHANGEMENT : le rendu de Csound perdait sa
 * fin, jusqu'à 46 ms, et le réparer a fait passer « Particules » à 0,148575995, 8,2 × 10⁻⁴ en relatif,
 * sous le millième. Seul son message changeait, de 3,99 à 4,00 s, et `messageTolerant` le masquait.
 * Comparé au chiffre, un tel changement se voit. Le mécanisme reste, pour un composant dont le rendu
 * ne se reproduirait vraiment pas.
 *
 * POURQUOI CETTE LISTE A EXISTÉ, AVEC UNE ENTRÉE. Mise en intégration continue, cette base a
 * tenu pour soixante et onze composants sur soixante-douze. Le soixante-douzième a dérivé :
 *
 *   particules : ["0.148725542/0.299995363"] → ["0.148697419/0.299998105"]
 *
 * Soit 1,9 × 10⁻⁴ en relatif sur la valeur efficace et 9 × 10⁻⁶ sur la crête. « Particules » est LE
 * SEUL des soixante-douze à rendre son son par CSOUND, en WebAssembly, et ce rendu n'est pas
 * identique au bit près d'un processeur à l'autre — c'est ce que je croyais, et c'était faux : voir
 * plus haut. La base, elle, a été enregistrée sur une seule machine.
 *
 * POURQUOI UNE TOLÉRANCE PLUTÔT QU'UN RETRAIT. Retirer « Particules » de la surveillance rendrait la
 * base verte en cessant de regarder un composant, ce qui est le contraire de ce qu'on veut. La
 * tolérance garde la surveillance et nomme ce qu'elle laisse passer.
 *
 * POURQUOI UN MILLIÈME, ET CE QU'IL ATTRAPE ENCORE. Cinq fois la dérive mesurée, ce qui laisse de la
 * marge sans rien céder d'utile : un changement de niveau d'un DIXIÈME DE DÉCIBEL vaut déjà 1,2 %,
 * soit douze fois cette tolérance. Un changement de longueur, de contenu ou de niveau reste donc
 * attrapé ; seul l'arrondi d'un processeur passe.
 *
 * ET SON MESSAGE PERD LA LONGUEUR QU'IL ANNONCE, ce qui corrige ce que cette note affirmait d'abord.
 * J'avais écrit que « Grains · 60 grains/s · 3.97 s » venait de la partition et non de l'arithmétique
 * du rendu : le coureur a répondu 3,99 s au passage suivant. Cette durée est `r.audio.duration`, la
 * longueur réelle du tampon rendu. Voir `messageTolerant` : l'espèce et la cadence restent comparées,
 * la longueur non, et pour les composants déclarés ici seulement.
 */
const TOLERANCES: Record<string, number> = {};

/**
 * Deux empreintes disent-elles la même chose, à la tolérance déclarée pour ce composant près ?
 *
 * Sans tolérance déclarée, la comparaison reste CARACTÈRE POUR CARACTÈRE : c'est le cas des
 * soixante et onze autres, et il ne faut pas que cette porte s'ouvre pour eux.
 */
function memeEmpreinte(id: string, attendues: (string | null)[], obtenues: (string | null)[]): boolean {
  const tol = TOLERANCES[id];
  if (tol === undefined) return JSON.stringify(attendues) === JSON.stringify(obtenues);
  if (attendues.length !== obtenues.length) return false;
  return attendues.every((a, i) => {
    const b = obtenues[i];
    if (a === b) return true;
    if (typeof a !== "string" || typeof b !== "string") return false;
    const na = a.split("/").map(Number);
    const nb = b.split("/").map(Number);
    // Une empreinte qui n'est pas une paire de nombres — une courbe, un spectrogramme — se compare
    // telle quelle : la tolérance ne s'applique qu'à ce qu'elle sait lire.
    if (na.length !== nb.length || [...na, ...nb].some(Number.isNaN)) return false;
    return na.every((v, k) => Math.abs(v - nb[k]) <= tol * Math.max(Math.abs(v), 1e-9));
  });
}

/**
 * Le message, débarrassé de ce qui ne peut pas être comparé.
 *
 * UN TEMPS DE CALCUL NE SE COMPARE PAS. La décomposition atomique annonce sa durée dans son message,
 * « 200 atomes · 98.9 % expliqués · 19.6 dB / 2212 ms », et ce nombre change à chaque exécution.
 * L'enregistrer tel quel rendrait ce test capricieux, et un test capricieux finit désactivé, ce qui
 * est la pire des issues pour un garde-fou.
 */
function messageComparable(message: string | null): string | null {
  return message === null ? null : message.replace(/\d+(?:[.,]\d+)?\s*ms\b/g, "« durée »");
}

/**
 * Le message d'un composant au rendu non reproductible, débarrassé de la LONGUEUR qu'il annonce.
 *
 * ET C'EST UNE CORRECTION DE CE QUE J'AVAIS ÉCRIT JUSTE AU-DESSUS. En déclarant la tolérance de
 * « Particules », j'ai affirmé que son message « Grains · 60 grains/s · 3.97 s » venait de la
 * partition et non de l'arithmétique du rendu. C'ÉTAIT FAUX, et le coureur l'a dit au passage
 * suivant : il annonce 3,99 s. Cette durée est `r.audio.duration`, la longueur RÉELLE du tampon que
 * Csound a produit — machine-dépendante au même titre que les échantillons qu'il contient.
 *
 * CE QUI RESTE COMPARÉ, ET C'EST L'ESSENTIEL : « Grains » et « 60 grains/s », c'est-à-dire l'espèce
 * choisie et la cadence demandée. Seule la longueur rendue est masquée, et seulement pour les
 * composants dont la tolérance est déclarée. Les autres gardent leur message au caractère près, y
 * compris les durées qu'ils annoncent, puisque chez eux une longueur qui change est un changement.
 */
function messageTolerant(message: string | null): string | null {
  return message === null ? null : message.replace(/\d+(?:[.,]\d+)?\s*s\b/g, "« longueur »");
}

test("les empreintes des composants surveillés n'ont pas changé", async ({ page }) => {
  test.setTimeout(600_000);

  // LA BANQUE SOUNDFONT EST COUPÉE, POSÉE OU NON. La base a été écrite sans `public/sf2/`, comme la
  // CI des PR la rejoue, et un générateur en synthèse « Automatique » prend la banque quand elle est
  // chargée (`plugins/soundfontGlobal.ts`). Et il la prend SI ELLE EST DÉJÀ LÀ : `accord-mets.ts` lit
  // `sf2Chargee()` à l'exécution, sans attendre le chargement que le démarrage de la page a lancé.
  // Mesuré le 2026-12-14, `public/sf2/FluidR3_GM.sf2` posé : sur cette machine, sans cette coupure,
  // « Accord mets-musique » s'écarte de la base, sa crête passant de 0.235495374 à 0.474666268 ; sur
  // la CI, la passe de nuit éprouvée (run 49365826186) a passé ce spec, la banque posée elle aussi.
  // La passe de nuit pose la banque pour les specs qui sèment un graphe. Coupée ici, la requête
  // échoue comme un fichier absent, et la base mesure la même chose partout, à toute vitesse.
  //
  // Par le protocole de Chromium, et non par `page.route` : voir `couper-le-soundfont.ts`, la même
  // coupure que `graines-tenues.spec.ts` (décision N7-A).
  await couperLeSoundFont(page);
  expect(await temoinDuReleve(page, devUrl), "le relevé des sommes ne compte plus juste").toEqual(TEMOIN_ATTENDU);

  const attendues: Record<string, Ligne> = existsSync(CHEMIN)
    ? JSON.parse(readFileSync(CHEMIN, "utf8")).composants
    : {};
  if (!ecrire) {
    expect(existsSync(CHEMIN),
      "empreintes.json est absent : établissez-le avec ECRIRE_EMPREINTES=1").toBe(true);
  }

  const obtenues: Record<string, Ligne> = {};
  const ecarts: string[] = [];
  const sommes: string[] = [];

  for (const s of SURVEILLES) {
    const m = await mesurerComposant(page, devUrl, s.id,
      { parametres: s.parametres, entreesAudio: s.entreesAudio });
    expect(m.erreur, `${s.id} a échoué : ${m.erreur}`).toBeNull();
    // Une sortie audio est exigée : un composant qui n'en rend plus est un changement en soi, et
    // sans cette garde il passerait pour « conforme » avec une liste d'empreintes vide.
    //
    // ET L'ÉCHEC PORTE LE MESSAGE DU COMPOSANT. `m.erreur` ci-dessus ne dit que ce qui a été LEVÉ :
    // un composant qui se déclare en erreur par son champ `erreur` passe au travers, et ce cas
    // annonçait alors « ne rend aucune sortie » pour un refus qui, lui, savait pourquoi. Mesuré sur
    // `particules`, qui rend par Csound : l'échec ne nommait pas Csound.
    expect(m.empreintes.some((e) => e !== null),
      `${s.id} ne rend aucune sortie dont on sache prendre l'empreinte — il dit : « ${m.message} »`).toBe(true);

    const somme = ecartDeSommes(s.id, m.sommes);
    if (somme) sommes.push(somme);

    const ligne: Ligne = { empreintes: m.empreintes, message: messageComparable(m.message) };
    obtenues[s.id] = ligne;
    if (ecrire) continue;

    const attendue = attendues[s.id];
    if (!attendue) { ecarts.push(`${s.id} : absent de la base`); continue; }
    if (!memeEmpreinte(s.id, attendue.empreintes, ligne.empreintes)) {
      const tol = TOLERANCES[s.id] === undefined ? "" : ` (tolérance ${TOLERANCES[s.id]})`;
      ecarts.push(`${s.id}${tol} : ${JSON.stringify(attendue.empreintes)} → ${JSON.stringify(ligne.empreintes)}`);
    } else if (TOLERANCES[s.id] === undefined
      ? attendue.message !== ligne.message
      : messageTolerant(attendue.message) !== messageTolerant(ligne.message)) {
      ecarts.push(`${s.id} : message « ${attendue.message} » → « ${ligne.message} »`);
    }
  }

  // `soft`, et avant l'écriture : une base réétablie ne doit pas taire un rendu non reproductible.
  expect.soft(sommes, SOMME_TROP_LARGE).toEqual([]);

  if (ecrire) {
    writeFileSync(CHEMIN, `${JSON.stringify({
      frequence: FREQUENCE, dureeSec: DUREE_SEC, composants: obtenues,
    }, null, 2)}\n`, "utf8");
    return;
  }

  expect(ecarts, [
    "Le son d'un composant surveillé a changé.",
    "Si ce n'était pas voulu, c'est le défaut que ce test existe pour attraper.",
    "Si c'était voulu, relisez le diff puis lancez ECRIRE_EMPREINTES=1.",
  ].join("\n")).toEqual([]);
});

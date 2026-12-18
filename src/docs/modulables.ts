// src/docs/modulables.ts — Ce qui reste à rendre modulable par une courbe.
//
// POURQUOI CE FICHIER EXISTE. Le recensement a été fait une fois à la main, et j'ai cité son total
// de mémoire alors qu'il avait déjà changé : les exclusions convenues n'en étaient pas retirées. Un
// nombre qu'on répète sans le recalculer est un nombre faux dès la première avancée. Il est donc
// engendré, versionné, et il DÉCROÎT TOUT SEUL à mesure que les composants reçoivent leur entrée.
//
// LE CRITÈRE N'EST PAS INVENTÉ, il est relevé sur les composants déjà modulables : ils pilotent tous
// une grandeur continue et audible, un mélange, un niveau, une fréquence, une hauteur, un temps, une
// position, un seuil, une rétroaction. Jamais une taille de fenêtre, un nombre d'itérations ni une
// graine, qui décident de la façon de calculer et non de ce qu'on entend.
//
// LES EXCLUSIONS SONT NOMMÉES ET MOTIVÉES, une par une, plutôt que devinées par un motif. Un réglage
// qui décide d'une opération portant sur le fichier entier, une normalisation, un rognage, le seuil
// d'une analyse, ne se module pas : le faire varier dans le temps ne veut rien dire.

import type { FicheAudio } from "../audio/types-domaine";
import { FAMILLES_EFFETS } from "../plugins/familles-palette";

/**
 * Les huit familles de grandeurs continues, telles que les composants déjà modulables les pilotent.
 *
 * UN NOM SE LIT MOT À MOT, et c'est ce qui a changé. Les familles étaient des motifs ANCRÉS :
 * `/^(seuil|ratio|…)$/` reconnaissait « Seuil » et pas « Seuil Low ». Tout réglage dont le nom
 * porte un qualificatif échappait donc au recensement, en silence et sans qu'aucun compte le dise.
 * Le compresseur multibande l'a montré le jour de sa réouverture : il entrait dans la liste avec
 * « Attaque » et « Relâchement » seulement, alors qu'il porte six seuils et ratios et deux
 * fréquences de coupure. Les seize gains du montage, les deux temps du delay stéréo, les trois
 * coupures du quadrafuzz et les deux retards de la réverbération à réseau étaient dans le même cas.
 *
 * CHERCHER LE MOT, ET NON LA SOUS-CHAÎNE. Une recherche par sous-chaîne rendrait « Qualité » pour
 * `q` et « Saturation » pour `ratio` : le nom est donc découpé en mots, accents retirés, et chaque
 * mot est comparé en entier. C'est la forme qui sépare « Seuil Low » de « Saturation ».
 */
export const FAMILLES: Record<string, readonly string[]> = {
  melange: ["mix", "melange", "wet", "dry", "proportion"],
  niveau: ["gain", "volume", "niveau", "reduction", "amplitude", "intensite"],
  frequence: ["frequence", "freq", "coupure", "fondamentale", "q", "resonance", "brillance"],
  hauteur: ["transposition", "desaccord", "detune", "hauteur", "pitch"],
  temps: ["temps", "retard", "delai", "decay", "decroissance", "attaque", "relachement",
    "maintien", "queue", "chute"],
  espace: ["profondeur", "largeur", "position", "azimut", "distance", "rotation", "etirement",
    "dispersion", "panoramique", "ouverture"],
  dynamique: ["seuil", "ratio", "plafond", "compression"],
  retroaction: ["feedback", "rebouclage", "reinjection", "damping"],
};

/** Les mots d'un nom de réglage, accents retirés : « Pré-délai » rend `["pre", "delai"]`. */
export const motsDuNom = (nom: string): string[] =>
  nom.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** La famille d'un réglage, d'après les mots de son nom, ou `undefined` s'il n'en porte aucune. */
export function familleDe(nom: string): string | undefined {
  const mots = new Set(motsDuNom(nom));
  for (const [famille, cles] of Object.entries(FAMILLES)) {
    if (cles.some((c) => mots.has(c))) return famille;
  }
  return undefined;
}

/**
 * Les composants écartés, et pourquoi.
 *
 * Chacun porte un réglage d'une des huit familles, mais ce réglage décide d'une opération globale ou
 * structurelle : le faire varier au fil du son n'a pas de sens.
 */
export const ECARTES: Record<string, string> = {
  "normaliseur": "le niveau et le plafond visent le fichier entier ; les faire varier détruirait la normalisation",
  "recaler-niveau": "le plafond vise le recalage entier, qui est une mesure globale",
  "rogner-silences": "le seuil décide d'une découpe, pas d'un traitement au fil du son",
  "montage-grains": "le seuil décide où les grains sont coupés, donc d'une découpe et non d'un traitement au fil du son",
  "auto-similarite": "le seuil règle l'affichage d'une analyse, non un traitement",
  "boucle-graphe-fin-c": "le niveau appartient à la mécanique de boucle du graphe",
  "fiche-technique": "les seuils règlent un rapport de mesure",
  "csound": "le volume est passé à un interpréteur externe, qui ne lit pas une valeur par échantillon",
  "csound-effet": "idem, interpréteur externe",
  "csound-spectral": "idem, interpréteur externe",
  "particules": "les réglages partent dans une partition Csound, qui ne lit pas une valeur par échantillon",

  // TRAITEMENT PAR TRAMES. Ces composants analysent et resynthétisent par blocs : une courbe n'y
  // serait lue qu'une fois par trame, non par échantillon, et la modulation n'aurait pas la
  // résolution qu'elle promet. Écartés sur décision de Fabien.
  "griffin-lim": "traitement par trames : une valeur par bloc, non par échantillon",
  "phase-pghi": "traitement par trames : une valeur par bloc, non par échantillon",
  "gel-spectral": "traitement par trames : une valeur par bloc, non par échantillon",
  "flou-spectral": "traitement par trames : une valeur par bloc, non par échantillon",
  "tracage-spectral": "traitement par trames : une valeur par bloc, non par échantillon",
  "arpege-spectral": "traitement par trames : une valeur par bloc, non par échantillon",
  "formule-spectrale": "traitement par trames : une valeur par bloc, non par échantillon",
  // LA TRAME EST MESURÉE ICI, parce que c'est elle qui a emporté la décision. `reduireBruit`
  // travaille sur 8192 échantillons par sauts de 4096 : à 44,1 kHz, une fenêtre de 185,8 ms qui
  // avance toutes les 92,9 ms, soit une lecture onze fois par seconde. Ses deux réglages de
  // famille modulable, « Réduction » et « Q », passent par la même boucle. Écarté sur décision de
  // Fabien, au relevé de la famille « niveau ».
  "reduction-bruit": "traitement par trames de 8192 échantillons par sauts de 4096 : une courbe n'y serait lue que onze fois par seconde, soit par paliers de 93 ms",
  // DES RÉGLAGES STRUCTURELS, ET NON DES VALEURS QUI COURENT. Les trois qui suivent ont été relevés
  // au moment de prendre la famille « temps », et écartés sur décision de Fabien. Leur point commun
  // est que le réglage est lu AVANT qu'un seul échantillon soit écrit, et qu'il décide de la forme
  // de ce qui va être calculé : une courbe n'y a pas de place où se glisser.
  "echo-inverse": "le cœur somme des copies décalées du son entier, et « Temps » comme « Feedback » fixent les décalages et la longueur de sortie avant qu'un échantillon soit écrit",
  "enveloppe-adsr": "ses durées sont les cinq points d'ancrage d'une enveloppe en un coup, calculés avant qu'elle soit tracée ; et son « Maintien » est un niveau, non une durée",
  "haas": "déplacer la position de lecture transposerait le canal retardé, alors que l'effet tient à ce que l'oreille fusionne un décalage FIXE",
  // UNE VALEUR PAR SEGMENT, NON PAR ÉCHANTILLON. « Dispersion » et « Transposition » sont lues dans
  // la même boucle, une fois au démarrage de chaque grain, à la cadence que fixe « Densité » : de 1
  // à 400 par seconde, 40 par défaut, soit des paliers de 25 ms. Écarté sur décision de Fabien, au
  // relevé de la famille « espace ».
  "brassage": "ses deux réglages sont lus une fois par segment, à la cadence de « Densité » : 40 par seconde au défaut, soit par paliers de 25 ms",
  // LES DEUX DERNIERS, écartés sur décision de Fabien au relevé de la famille « hauteur », et pour
  // deux raisons qui n'ont rien à voir l'une avec l'autre.
  //
  // LA PAROLE REND DES NOTES, et sa transposition s'applique une fois par MOT, sur un numéro de
  // note MIDI arrondi à l'entier. Quelques valeurs par seconde, et la grandeur n'a de sens qu'au
  // moment où une note se pose.
  //
  // LE SMS CHANGE DE SYNTHÈSE EN ZÉRO, ce qui est le fait décisif et il est mesuré. À transposition
  // nulle, les partiels sont DÉCOUPÉS dans le son d'origine, exacts, phase comprise ; dès qu'elle
  // n'est pas nulle, ils sont REFABRIQUÉS par addition d'oscillateurs puis recalés en énergie.
  // Relevé sur un son harmonique d'une seconde : à 0,001 demi-ton, soit un facteur de 1,00006
  // parfaitement inaudible, le déterministe garde la même valeur efficace, 0,4030, et s'écarte de
  // celui à zéro de 0,4559 — cent treize pour cent de cette efficace. Même énergie, phase
  // entièrement perdue. Une courbe qui franchirait zéro ne ferait pas varier une transposition,
  // elle basculerait entre deux rendus sans rapport. Son « Seuil » est par ailleurs le seuil
  // d'ANALYSE : il décide quels partiels sont suivis, par trames.
  // UNE COURBE COMME MATIÈRE, NON COMME MODULATION. Ces six-là portent une entrée de courbe qui
  // est leur SUJET : ils la dessinent, la mesurent, la suivent ou l'écrivent en partition. Le
  // recensement les comptait comme modulables parce qu'ils acceptent une courbe, ce qui gonflait
  // cette colonne de composants qui ne modulent rien. Écartés nommément sur décision de Fabien.
  // LES TROIS RAISONS DES PARTITIONS DISENT CE QUE LA COURBE Y FAIT, depuis le 2026-11-27 : celle de
  // la partition aléatoire affirmait qu'elle ne pilote rien, alors qu'elle module la densité.
  "visualiseur-courbe": "il DESSINE une courbe au lieu d'en être piloté ; « Largeur » et « Hauteur » sont les dimensions de son image, non des grandeurs du son",
  "profil-melodique": "la courbe est sa matière : il en tire un profil de hauteurs, il n'en est pas piloté",
  "evolution-melodie": "la courbe est sa matière : elle décrit l'évolution demandée, elle ne pilote aucun réglage",
  "matrice-parametres": "la courbe est sa matière : elle remplace le champ que désigne « Champ piloté », une valeur par événement, et ne pilote aucun réglage",
  "partition-csound": "la courbe est sa matière : elle s'écrit, à l'attaque de chaque note, dans les p-fields réglés sur « Courbe », et ne pilote aucun réglage",
  "partition-aleatoire-csound": "la courbe module la densité des attaques par amincissement, une décision par attaque tirée : elle écrit une partition et non un son, qu'aucune valeur par échantillon n'aurait à suivre",
  "parole-vers-sequence": "sa transposition s'applique une fois par MOT, sur un numéro de note MIDI arrondi : quelques valeurs par seconde, et elle n'a de sens qu'au moment où une note se pose",
  "pitch-progressif": "« Progression » est le pas ajouté à chaque reprise, un palier par passage, et le plan du montage, pauses comprises, se calcule avant le rendu ; une courbe n'y décide d'aucun instant du son",
  "sms-sinusoides-bruit": "une transposition nulle DÉCOUPE les partiels dans le son, une transposition non nulle les REFABRIQUE par addition : à 0,001 demi-ton, le rendu s'écarte déjà de celui à zéro de 113 % de sa valeur efficace, et son « Seuil » décide quels partiels sont suivis, par trames",
  // Le recensement lit les noms des réglages, non les cœurs : ces quatre-là portaient un réglage
  // d'une famille modulable, et leur cœur travaille par trames comme les sept ci-dessus.
  "stn-sinus-transitoires-bruit": "traitement par trames : une valeur par bloc, non par échantillon",
  "dereverberation": "traitement par trames : la réduction est lue une fois par bloc de FFT, non par échantillon",
  "shift-formants": "traitement par trames : l'enveloppe est estimée par bloc, non par échantillon",
  "filtrage-spectre": "traitement par trames : la profondeur est appliquée par trame d'analyse, non par échantillon",

  // LES COMPOSANTS LOGISTIQUES RESTENT TELS QU'ILS SONT. Ils portent des réglages d'ajustement qui
  // leur sont propres, que la modulation par courbe ne reproduit pas. Ils ne sont ni retirés du
  // catalogue ni modifiés. Décision de Fabien, définitive.
  "melangeur-logistique": "composant logistique : reste tel qu'il est, il ne bouge pas",

  // LE RÉGLAGE N'EST PAS UN `AudioParam`. Le faire varier demanderait de reconstruire le graphe à
  // chaque valeur, ce qui n'est pas une automation : la table d'un distordeur, la longueur d'une
  // réponse impulsionnelle. Ces composants ne sont pas modifiés. Décision de Fabien, définitive.
  "distorsion": "le gain de saturation est la table d'un distordeur, non un réglage automatisable",
  "reverb-fractale": "le decay décide de la longueur d'une réponse impulsionnelle, reconstruite à chaque valeur",
  "reverbe-convolution": "le decay décide de la longueur d'une réponse impulsionnelle, reconstruite à chaque valeur",
  "piece-lucier": "le decay et le damping fabriquent la réponse impulsionnelle, une fois, avant les passages",
  "resonance-audio": "la largeur, la hauteur et la profondeur sont les dimensions de la pièce ; la position de la source passe par une méthode du SDK, non par un AudioParam",
  "doppler": "la distance est la géométrie du passage, dont toute la trajectoire se déduit, et non une valeur lue à chaque instant",
  "mono-grave": "la coupure fixe les coefficients de quatre biquads et sert aussi à la mesure que le nœud rapporte",

  // QUATRE COMPOSANTS ONT ÉTÉ RETIRÉS D'ICI, et la raison vaut d'être écrite plutôt que effacée.
  // Le shimmer, le compresseur, le ducking et le compresseur multibande y figuraient sous le motif
  // « plusieurs cibles à la fois : une seule entrée Modulation ne peut en piloter qu'une, et
  // choisir laquelle serait décider à la place de celui qui s'en sert ». La prémisse est tombée :
  // une fiche porte aujourd'hui PLUSIEURS ports de modulation, le gate en a deux depuis la famille
  // « temps » et le wah-wah trois. Les quatre sont donc rouverts, sur décision de Fabien ; ce qui
  // les écartera, s'il y a lieu, sera une raison qui tient réglage par réglage.
};

/**
 * Les familles de la palette écartées en bloc, et pourquoi.
 *
 * UNE DÉCISION D'ENSEMBLE SE LIT OÙ ELLE EST DÉCLARÉE. Écarter une famille en recopiant ici les
 * identifiants de ses membres laisserait entrer le prochain nœud qu'on y range, et le recensement
 * dirait alors qu'il reste à faire une décision déjà prise. La famille est donc lue dans
 * `familles-palette.ts`, qui est l'endroit où le rangement de la palette est décidé.
 */
export const CATEGORIES_ECARTEES: Record<string, string> = {
  "Topologie": "la famille entière est écartée : le son y est promené sur une surface refermée sur elle-même, dont la géométrie est le sujet du nœud et non un réglage à faire varier",
};

/**
 * Les RÉGLAGES écartés un par un, sous la clé « identifiant/Réglage ».
 *
 * POURQUOI UNE SECONDE LISTE. `ECARTES` écarte un composant ENTIER, ce qui convient quand la
 * raison porte sur le composant : un interpréteur externe, un cœur qui travaille par trames. Mais
 * depuis que le recensement se fait par réglage, une raison porte souvent sur UN SEUL d'entre eux,
 * et écarter le composant emporterait les autres sans qu'ils aient été jugés. Trois des quatre
 * entrées ci-dessous sont dans ce cas : l'écho flottant garde sa décroissance, le haut-parleur
 * rotatif sa coupure, le micromontage son niveau.
 *
 * Chaque entrée porte sa raison, et la liste ne s'allonge que sur décision.
 */
export const ECARTES_REGLAGE: Record<string, string> = {
  // LA VALEUR DÉCIDE DE LA LONGUEUR DU RENDU, calculée avant qu'un échantillon soit écrit. C'est la
  // raison qui avait déjà écarté l'écho inversé.
  "arc-en-ciel-acoustique/Dispersion":
    "elle fixe le retard de chaque bande ET la longueur du rendu, que `dureeArcEnCiel` calcule avant qu'un échantillon soit écrit",
  "echo-flottant/Distance":
    "elle fixe la période entre les deux murs, donc tous les retards et la fréquence du peigne que le nœud annonce ; une distance qui se déplace est un effet Doppler, non un écho plus loin",

  // LA VALEUR N'EST PAS UN GAIN MAIS UNE PHASE, et la faire varier change une fréquence.
  "haut-parleur-rotatif/Largeur":
    "c'est le déphasage entre les deux rotors : le faire varier change la vitesse instantanée du rotor droit, la dérivée de la phase s'ajoutant à sa pulsation, et désaccorderait la rotation au lieu d'élargir l'image",

  // LE COMPOSANT PORTE DÉJÀ SA PROPRE VARIATION, et elle est son sujet.
  "micromontage/Panoramique":
    "le composant porte déjà « Panoramique, fin » et « Panoramique, loi », soit une valeur par fragment ; une courbe y serait lue par fragment, non par échantillon",

  // CE QUI SUIT PORTE UN MOT DE FAMILLE SANS ÊTRE UNE GRANDEUR DU SON. L'élargissement du relevé,
  // qui lit désormais les noms mot à mot, les a fait entrer tous les douze d'un coup ; chacun a été
  // relu sur sa propre documentation avant d'être écarté, et ils sont de cinq natures.

  // UNE BORNE N'EST PAS UNE GRANDEUR : elle dit ce que vaut le bout d'une course, et moduler un
  // bout de course n'a pas de sens.
  "suiveur-hauteur/Hauteur min":
    "c'est une borne de la courbe que ce nœud ÉMET, sa documentation disant « ce que le zéro de la courbe veut dire » ; elle décide de l'échelle de sa sortie, non d'une grandeur qui court dans un son",
  "suiveur-hauteur/Hauteur max":
    "idem, pour le un de la courbe émise",
  "micromontage/Panoramique, fin":
    "c'est « la seconde borne, pour une rampe ou un tirage », celle de la loi que le composant applique lui-même à chaque fragment",
  "micromontage/Transposition, fin":
    "idem, seconde borne de la loi par fragment",

  // UN CRITÈRE DE DÉTECTION OU DE DÉCOUPE DÉCIDE D'UN PARTAGE, non d'un traitement au fil du son.
  // C'est la raison qui écarte déjà le rognage de silences et le montage de grains.
  "decoupage-objets/Seuil de silence":
    "il sert au critère des silences : ce qui passe dessous EST un silence, ce qui est une découpe et non un traitement",
  "remplissage-trou/Seuil de silence":
    "il décide quel échantillon est tenu pour manquant, en détection automatique : un critère, non une grandeur rendue",
  "restauration-ecretage/Seuil manuel":
    "il décide quel échantillon est tenu pour écrêté, et ne sert qu'en mode manuel : un critère de détection, dans un seul mode",

  // CE QUI DÉCIDE DE LA STRUCTURE RENDUE, avant qu'un seul échantillon existe.
  "banque-clavier/Largeur de zone":
    "elle dit sur combien de demi-tons une zone est rééchantillonnée : c'est la construction de la banque, faite avant le rendu, et elle se compte en demi-tons et non en largeur d'image",
  "instrument-fin/Largeur de zone":
    "elle dit l'écart entre deux notes rendues, donc COMBIEN de notes le composant rejoue : la structure de ce qu'il produit, décidée avant le rendu",
  "retard-granulaire/Queue max":
    "elle borne la LONGUEUR de ce qui est rendu, fixée avant le premier échantillon : une courbe devrait la connaître pour être construite, ce qui est circulaire",

  // UN POIDS DANS UNE RECHERCHE N'EST PAS UNE GRANDEUR DU SON.
  "mosaiquage/Poids du niveau":
    "c'est l'importance donnée au niveau dans la RECHERCHE du grain le plus proche, lue une fois par grain et non par échantillon",
  "mosaiquage/Poids de la brillance":
    "idem, l'importance donnée au centre de gravité du spectre dans la même recherche",

  // UNE RÉPONSE IMPULSIONNELLE EST REFAITE À CHAQUE VALEUR, et c'est la raison qui écarte déjà
  // `reverb-fractale`, `reverbe-convolution` et `piece-lucier` en entier. Ces cinq réglages-ci
  // décident de la durée du noyau que leur composant convolue : une courbe demanderait un noyau
  // par échantillon, c'est-à-dire une réverbération refaite quarante-quatre mille fois par seconde.
  "reverbe-hachee/Décroissance":
    "elle est la durée de la réponse impulsionnelle que le composant convolue, bâtie une fois avant le rendu",
  "shimmer/Décroissance":
    "idem, la durée de la réponse que chaque génération convolue",
  "reverberation/Decay":
    "idem, le facteur de décroissance de la réponse impulsionnelle bâtie avant le rendu",
  "reverberation/Temps de réverbération":
    "idem, le temps de réverbération qui fixe la durée et la chute de la même réponse",
  "reverberation-velours/Chute":
    "idem, le temps de chute de la réponse de velours, bâtie avant le rendu",
  "ampleur/Pré-délai":
    "idem, il décale la suite de réflexions de velours, dont les positions sont tirées une fois avant le rendu : la faire bouger au fil du son demanderait de retirer la suite entière à chaque échantillon",

  // LES LIGNES À RETARD SONT ALLOUÉES AVANT LA BOUCLE, `retards.map((m) => new Float64Array(m))` :
  // leur longueur est une structure de mémoire, non une valeur qui se lit.
  "reverbe-reseau/Retard court":
    "elle fixe la plus courte des huit lignes à retard, allouées avant la boucle ; la faire varier demanderait de réallouer le réseau à chaque échantillon",
  "reverbe-reseau/Retard long":
    "idem, la plus longue des huit lignes",

  // LUES UNE FOIS PAR GÉNÉRATION, non par échantillon. Le shimmer empile quelques tours de
  // réverbération transposée : ces deux réglages s'appliquent au passage d'un tour au suivant.
  "shimmer/Rebouclage":
    "il multiplie le gain d'un tour au suivant, `gain *= rebouclage`, soit une poignée de lectures pour tout un morceau",
  "shimmer/Transposition":
    "elle transpose la queue d'un tour au suivant : une valeur par génération, non par échantillon",

  // UNE VALEUR LUE À UN ÉVÉNEMENT, NON À CHAQUE ÉCHANTILLON. Même réserve que le Brassage, dont
  // les réglages sont lus au démarrage de chaque segment, et que « parole vers séquence », dont la
  // transposition s'applique une fois par mot.
  "ducking/Maintien":
    "il est lu au seul instant où le déclencheur franchit le seuil, `reste = maintien` : une courbe y serait échantillonnée à la cadence des franchissements, non à celle du son",
  // LA MÊME FORME, DANS UN AUTRE COMPOSANT. Mon relevé l'avait rangé parmi les longueurs de sortie,
  // ce qu'il est aussi ; mais la ligne qui compte est `reste = maintien`, écrite dans la même
  // branche que celle du ducking. La décision prise pour l'un vaut donc pour l'autre.
  "reverbe-hachee/Maintien":
    "il est lu au seul instant où le son sec franchit le seuil, `reste = maintien`, exactement comme celui du ducking : une courbe y serait lue à la cadence des franchissements",

  // UN SEUIL QUI VAUT POUR UNE DÉCOMPOSITION ENTIÈRE.
  "ondelettes/Force du seuil":
    "elle multiplie le seuil universel de Donoho, appliqué à la décomposition entière : une décision globale sur le son, non une valeur qui le parcourt",

  // LES SEIZE NIVEAUX DU MONTAGE, écartés en bloc et pour trois raisons qui tiennent ensemble.
  // Décision de Fabien, au vu du relevé.
  //
  // CE SONT DE VRAIS NIVEAUX, et c'est pourquoi ils entrent légitimement dans le relevé : le
  // critère ne se trompe pas en les voyant. Ce qui les écarte n'est pas leur nature mais la forme
  // du composant qui les porte.
  //
  // 1. UN NIVEAU PAR PISTE, ET LE NOMBRE DE PISTES N'EST PAS FIXE. Le montage porte une entrée
  //    audio par piste et s'allonge d'une piste à la demande : ouvrir « Gain k » demanderait un
  //    port de courbe par piste, donc un nombre de ports qui bouge avec le composant.
  // 2. IL PORTE DÉJÀ DE QUOI FAIRE BOUGER LE NIVEAU D'UNE PISTE : « Fondu entrée » et « Fondu
  //    sortie » le façonnent dans le temps, le gain étant ce qu'ils font monter et descendre.
  // 3. ET CE QU'UNE COURBE FERAIT ICI SE FAIT EN AMONT, sur le son avant qu'il entre dans le
  //    montage, qui assemble des sons plutôt qu'il ne les traite.
  //
  // Les seize clés sont écrites d'un coup plutôt qu'à la main : la raison est la même pour toutes,
  // et le cas des exemptions orphelines attrape le jour où le compte de pistes changerait.
  ...Object.fromEntries(Array.from({ length: 16 }, (_, k) => [
    `montage/Gain ${k + 1}`,
    "c'est le niveau d'UNE piste parmi seize, et le montage s'allonge d'une piste à la demande : il faudrait un port de courbe par piste, en nombre variable ; il porte en outre « Fondu entrée » et « Fondu sortie », qui sont sa façon de faire bouger ce niveau dans le temps",
  ])),

  // LES CINQ FRONTIÈRES DU GRAIN DE SCHAEFFER, et la raison est une seule, de forme.
  //
  // CE COMPOSANT NE TRAITE PAS UN SON, IL LE RANGE. Il reçoit un son entier et rend UN verdict sur
  // lui : une espèce, un débit, une profondeur. Il n'y a donc rien qu'une courbe puisse commander,
  // puisqu'une courbe porte une valeur par échantillon et que la sortie n'en a qu'une en tout. Un
  // seuil qui se déplacerait pendant le relevé ne déplacerait pas un son, il rendrait le verdict
  // indécidable : on ne saurait plus par rapport à quoi le son a été rangé.
  //
  // ET CE N'EST PAS LA RAISON « PAR TRAMES » ORDINAIRE, qui vaut d'un cœur qui lit son réglage une
  // fois par fenêtre et pourrait le relire. Ici le réglage n'est pas lu trop rarement : il est lu
  // une fois parce qu'il n'y a qu'une décision. Le relevé en nomme deux d'entre eux ; les cinq sont
  // écrits, parce qu'ils sont de même nature et que le cas des exemptions orphelines veille sur
  // ceux que le recensement ne voit pas encore.
  "grain-schaefferien/Seuil de profondeur":
    "c'est la frontière entre l'entretien par percussions répétées et les deux entretiens continus, et ce composant rend UN verdict sur le son entier : une courbe n'aurait rien à y commander, et un seuil mobile rendrait le classement indécidable",
  "grain-schaefferien/Seuil d'harmonicité":
    "c'est la frontière entre la résonance et le frottement, et ce composant rend UN verdict sur le son entier : une courbe n'aurait rien à y commander, et un seuil mobile rendrait le classement indécidable",
  "grain-schaefferien/Seuil de relief":
    "c'est la frontière à partir de laquelle un débit est annoncé plutôt que tenu pour absent, et ce composant rend UN verdict sur le son entier : une courbe n'aurait rien à y commander",
  "grain-schaefferien/Seuil de tenue":
    "c'est la frontière sous laquelle un entretien harmonique est une tenue lisse, donc sans grain, et ce composant rend UN verdict sur le son entier : une courbe n'aurait rien à y commander",
  "grain-schaefferien/Seuil de l'allure":
    "c'est la frontière entre le grain, critère de matière, et l'allure, critère de forme, et ce composant rend UN verdict sur le son entier : une courbe n'aurait rien à y commander",
};

/** Les identifiants écartés, nommément ou par leur famille de palette. */
export function idsEcartes(): Map<string, string> {
  const out = new Map(Object.entries(ECARTES));
  for (const [famille, raison] of Object.entries(CATEGORIES_ECARTEES)) {
    for (const id of FAMILLES_EFFETS[famille] ?? []) if (!out.has(id)) out.set(id, raison);
  }
  return out;
}

export interface CibleModulable {
  id: string;
  nom: string;
  famille: string;
  /** Les réglages de cette famille, tels qu'ils apparaissent à l'écran. */
  reglages: string[];
}

const estAudio = (f: FicheAudio, cote: "entrees" | "sorties") =>
  ((f as any)[cote] ?? []).some((p: any) => p.type === "audio");

/**
 * Les réglages qu'une fiche déclare PILOTER par une courbe, par le champ `module` de ses ports.
 *
 * UN PORT DE COURBE N'EST PAS TOUJOURS UN PORT DE MODULATION, et c'est la distinction que ce
 * recensement ne faisait pas. Huit composants portent une entrée de type « courbe » sans déclarer
 * quel réglage elle pilote, et ils sont de deux espèces. Le wah-wah et le vibrato balaient entre
 * deux réglages qui valent aussi sans courbe. Les six autres — le visualiseur de courbe, le profil
 * mélodique, l'évolution de mélodie, la matrice de paramètres et les deux partitions Csound —
 * CONSOMMENT une courbe comme matière : c'est leur sujet, non un pilotage.
 *
 * Les compter comme « modulables » gonflait cette colonne de composants qui ne modulent rien, et
 * faisait disparaître leurs réglages de la liste à faire. Le champ `module` est la forme qui les
 * sépare, et c'est lui qu'on lit.
 */
const reglagesPilotes = (f: FicheAudio): Set<string> => new Set(
  ((f as any).entrees ?? [])
    .filter((p: any) => p.type === "courbe" && p.module)
    .map((p: any) => p.module as string),
);

const estContinu = (p: any) =>
  p.type !== "choix" && p.type !== "texte" && p.type !== "dossier" && p.type !== "fichier"
  && p.type !== "couleurs" && p.type !== "sf2instrument";

/**
 * Ce qui reste à faire : un RÉGLAGE d'un effet audio vers audio, non piloté, sur une fiche non
 * écartée.
 *
 * LE RECENSEMENT SE FAIT PAR RÉGLAGE ET NON PAR COMPOSANT, et c'est ce qui a changé. Il écartait un
 * composant dès qu'il portait UN SEUL port de courbe : ses autres réglages quittaient alors la
 * liste sans avoir été ouverts, et l'écart grandissait à chaque lot du chantier. Relevé au moment
 * où la liste s'est vidée par composant : trente composants gardaient cinquante-trois réglages de
 * famille modulable qui n'étaient pas ouverts, la famille « mélange » en comptant cinq à elle
 * seule alors qu'elle avait été déclarée finie.
 *
 * Un réglage sort donc de la liste quand il est PILOTÉ, et non quand son voisin l'est.
 */
export function cibles(fiches: readonly FicheAudio[]): CibleModulable[] {
  const out: CibleModulable[] = [];
  const ecartes = idsEcartes();
  for (const f of fiches) {
    if (!estAudio(f, "entrees") || !estAudio(f, "sorties")) continue;
    if (ecartes.has(f.id)) continue;
    const pilotes = reglagesPilotes(f);
    const parFamille = new Map<string, string[]>();
    for (const p of ((f as any).parametres ?? [])) {
      if (!estContinu(p)) continue;
      // Une BORNE de modulation n'est pas un réglage à moduler : elle sert la courbe d'un autre.
      if ((p as any).modulationDe) continue;
      if (pilotes.has(p.nom)) continue;
      // Un réglage écarté nommément sort de la liste sans emporter ses voisins.
      if (ECARTES_REGLAGE[`${f.id}/${p.nom}`]) continue;
      const fam = familleDe(p.nom);
      if (fam) (parFamille.get(fam) ?? parFamille.set(fam, []).get(fam)!).push(p.nom);
    }
    for (const [famille, reglages] of parFamille) {
      out.push({ id: f.id, nom: f.nom, famille, reglages: [...new Set(reglages)] });
    }
  }
  return out.sort((a, b) => a.famille.localeCompare(b.famille) || a.id.localeCompare(b.id));
}

/**
 * Les réglages qu'une courbe pilote déjà, un par port déclaré.
 *
 * IL N'EN RENDAIT QU'UN PAR FICHE, par un `find` sur le premier port : un composant à deux ports
 * n'en déclarait donc qu'un, et le compte s'en trouvait court de sept. Il les rend tous.
 */
export function dejaModulables(fiches: readonly FicheAudio[]): { id: string; cible: string }[] {
  return fiches
    .flatMap((f) => [...reglagesPilotes(f)].map((cible) => ({ id: f.id, cible })))
    .sort((a, b) => a.id.localeCompare(b.id) || a.cible.localeCompare(b.cible));
}

/**
 * Pour un composant, les cœurs par trames qu'il emploie : le nom, et ce qui l'a décidé.
 *
 * LE RECENSEMENT LIT LES NOMS DES RÉGLAGES, NON LES CŒURS, et il a proposé pour cette raison quatre
 * composants qu'une règle déjà posée écartait. Cette information vient de `coeurs-par-trames.ts`, qui
 * lit la source ; elle est passée en argument plutôt que calculée ici, pour que ce fichier reste
 * lisible depuis n'importe où et n'ait pas besoin du système de fichiers.
 */
export type CoeursParTrames = ReadonlyMap<string, readonly { nom: string; marqueur: string }[]>;

export function recensementEnTexte(
  fiches: readonly FicheAudio[], parTrames: CoeursParTrames = new Map(),
): string {
  const restants = cibles(fiches);
  const deja = dejaModulables(fiches);
  const composants = new Set(restants.map((c) => c.id));
  const parFamille = new Map<string, CibleModulable[]>();
  for (const c of restants) (parFamille.get(c.famille) ?? parFamille.set(c.famille, []).get(c.famille)!).push(c);
  const familles = [...parFamille.entries()].sort((a, b) => b[1].length - a[1].length);
  const nFamilles = Object.keys(CATEGORIES_ECARTEES).length;

  const lignes = [
    "# Effets à rendre modulables",
    "",
    "Généré par `npm run docs:modulables`. Ne pas modifier à la main.",
    "",
    "Le critère est relevé sur les réglages qui pilotent une grandeur continue et audible. Un réglage",
    "qui décide de la façon de calculer, taille de fenêtre, nombre d'itérations, graine, n'entre pas",
    "ici. Les composants écartés le sont nommément, avec leur raison.",
    "",
    "**CE RECENSEMENT SE FAIT PAR RÉGLAGE, ET NON PAR COMPOSANT.** Il écartait un composant dès qu'il",
    "portait UN SEUL port de courbe : ses autres réglages quittaient la liste sans avoir été ouverts,",
    "et l'écart grandissait à chaque lot. Au moment du changement, la liste par composant était vide",
    "et trente composants gardaient pourtant cinquante-trois réglages non ouverts, dont cinq dans une",
    "famille déclarée finie. Un réglage sort donc de la liste quand il est PILOTÉ, non quand son",
    "voisin l'est.",
    "",
    "ET UN PORT DE COURBE N'EST PAS TOUJOURS UN PORT DE MODULATION. Ce qui le dit est le champ",
    "`module`, qui nomme le réglage piloté : un port qui n'en déclare aucun reçoit une courbe comme",
    "MATIÈRE, non comme pilotage, et ne compte donc pas ici.",
    "",
    "Un composant marqué **⟨trames⟩** a un cœur qui travaille par blocs : une courbe n'y serait lue",
    "qu'une fois par trame, non par échantillon. La marque est relevée sur la source par",
    "`coeurs-par-trames.ts` ; elle n'écarte rien d'elle-même, elle dit de regarder avant de proposer.",
    "",
    // LES COMPTES NE SE LISENT PAS DANS LA MÊME UNITÉ, et chacun le dit. Les deux premiers comptent
    // des RÉGLAGES. Le troisième compte des COMPOSANTS, une raison pouvant porter sur un composant
    // entier ; le dernier compte des RÉGLAGES écartés un par un, quand la raison ne porte que sur
    // l'un d'eux et que le composant garde les siens. Additionner les deux derniers n'aurait aucun
    // sens : ils ne comptent pas la même chose.
    `- **réglages déjà pilotés par une courbe** : ${deja.length}, sur ${new Set(deja.map((d) => d.id)).size} composants`,
    `- **réglages restant à faire** : ${restants.reduce((n, c) => n + c.reglages.length, 0)}, sur ${composants.size} composants et ${restants.length} couples composant / famille`,
    `- **dont le cœur travaille par trames** : ${[...composants].filter((id) => parTrames.has(id)).length}`,
    `- **réglages écartés un par un** : ${Object.keys(ECARTES_REGLAGE).length}, sur ${new Set(Object.keys(ECARTES_REGLAGE).map((c) => c.split("/")[0])).size} composants qui gardent les leurs`,
    `- **composants écartés** : ${idsEcartes().size}, dont ${nFamilles} ${nFamilles > 1 ? "familles" : "famille"} de la palette ${nFamilles > 1 ? "écartées" : "écartée"} en bloc`,
    "",
    ...(composants.size === 0
      ? ["## Ce qui reste, par famille", "", "Rien.", ""]
      : ["## Ce qui reste, par famille", ""]),
  ];
  const marque = (id: string): string => {
    const v = parTrames.get(id);
    return v ? ` · **⟨trames⟩** ${v.map((x) => `${x.nom} (${x.marqueur})`).join(", ")}` : "";
  };
  for (const [famille, liste] of familles) {
    lignes.push(`### ${famille} · ${liste.length}`, "");
    for (const c of liste) lignes.push(`- ${c.nom} \`${c.id}\` : ${c.reglages.join(", ")}${marque(c.id)}`);
    lignes.push("");
  }
  lignes.push("## Familles écartées en bloc", "");
  for (const [famille, raison] of Object.entries(CATEGORIES_ECARTEES)) {
    lignes.push(`- **${famille}** : ${raison}`);
    lignes.push(`  - ${(FAMILLES_EFFETS[famille] ?? []).map((id) => `\`${id}\``).join(", ")}`);
  }
  lignes.push("", "## Écartés nommément, et pourquoi", "");
  lignes.push("Ces composants sont écartés **en entier** : la raison porte sur le composant.", "");
  for (const [id, raison] of Object.entries(ECARTES)) lignes.push(`- \`${id}\` : ${raison}`);
  lignes.push("", "## Réglages écartés un par un, et pourquoi", "");
  lignes.push(
    "Ici la raison ne porte que sur **un réglage** : le composant garde les siens, et ils restent",
    "à faire tant qu'ils ne sont ni pilotés ni écartés à leur tour.",
    "",
  );
  for (const [cle, raison] of Object.entries(ECARTES_REGLAGE)) lignes.push(`- \`${cle}\` : ${raison}`);
  lignes.push("", "## Acceptent déjà une courbe", "");
  for (const d of deja) lignes.push(`- \`${d.id}\` : ${d.cible}`);
  lignes.push("");
  return lignes.join("\n");
}

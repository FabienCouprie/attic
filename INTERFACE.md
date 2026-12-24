# INTERFACE.md — l'habillage des composants

> Fichier **généré**. Ne pas éditer à la main : `npm run docs:interface`.

Ce que chaque composant fait est dans [COMPONENTS.md](COMPONENTS.md). Ce fichier-ci dit comment
il est **montré**, ce qui se décide dans des tables partagées et non dans son propre fichier :
`vues-domaine/vues.tsx`, `ui/tailles-noeuds.ts`, `ui/AtelierNode.tsx`.

Il est versionné pour une seule raison : **rendre visible dans un diff** le composant qu'une
modification touche sans qu'on l'ait voulu. Une ligne qui change ici est un composant à rouvrir.

## Comment lire une ligne

- **Vue avant / après** — le composant React qui habille le nœud, avant ou après le lecteur audio.
- **Taille** — ce que le nœud mesure à sa création. Une vue dont la hauteur se déduit d'un ancêtre
  n'affiche rien si cette hauteur ne laisse pas de place : c'est la panne du cercle pulsant.
- **Redimensionnable** — un `NodeResizer` pose une hauteur explicite en pixels sur le nœud.
- **Lecteur générique** : `non` veut dire qu'une vue de ce composant déclare porter elle-même un
  moyen d'écouter, et que le nœud retire donc le sien.

**602 composants**, dont **115** avec une vue propre et **12** sans lecteur générique.

## Les composants habillés d'une vue

| Composant | id | Vue avant | Vue après | Taille | Redim. | Lecteur | Msg masqué |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Accord mets-musique | `accord-mets-musique` | VueAccordMets | — | 240 × 162 | non | oui | non |
| Analyseur de spectre | `analyseur-spectre` | VueSpectre | — | 420 × 300 | non | oui | non |
| Apprentissage | `apprentissage` | VueCourbesDuModele | — | 380 × 400 | non | oui | non |
| Arbre rythmique | `arbre-rythmique` | ArbreRythmiqueVue | — | 620 × 280 | non | oui | non |
| Attracteur / IFS | `attracteur-ifs` | VueAttracteurIFS | — | 320 × 480 | oui | oui | non |
| Banque SFZ | `banque-sfz` | — | VueBanqueSfz | 240 × 140 | non | oui | non |
| Billard sonore | `billard-sonore` | VueAnimationSvg | — | 300 × 470 | non | non | non |
| Roue de Camelot | `camelot` | VueRenduImage | — | 320 × 480 | oui | oui | non |
| Carte sonore | `carte-sonore` | VueCarteSonore | — | 240 × 118 | non | oui | non |
| Générateur vidéo | `cercle-film` | VueFilmCercle | — | 240 × 118 | non | oui | non |
| Cercle de gamme | `cercle-gamme` | CercleGammeVue | — | 240 × 118 | non | oui | non |
| Cercle mélodique | `cercle-melodique` | CercleMelodiqueVue | — | 320 × 400 | non | oui | non |
| Cercle pulsant | `cercle-pulsant` | VueAnimationSvg | — | 300 × 500 | non | non | non |
| Cercle à retoucher | `cercle-retouche` | CercleRetoucheVue | — | 240 × 118 | non | oui | non |
| Cercle rythmique | `cercle-rythmique` | CercleRythmiqueVue | — | 320 × 400 | non | oui | non |
| Classificateur de genre | `classificateur-genre` | VueUploadOnnx | — | 380 × 300 | non | oui | non |
| Clavier d'apprentissage | `clavier-apprentissage` | — | VueApprentissage | 660 × 380 | non | oui | non |
| Clavier isomorphe | `clavier-isomorphe` | — | ClavierIsomorphe | 640 × 300 | non | oui | non |
| Clavier mélodie | `clavier-melodie` | — | ClavierMelodie | 660 × 260 | non | oui | non |
| Clavier SFZ | `clavier-sfz` | — | ClavierSfz | 660 × 300 | non | oui | non |
| Lecteur musique | `collection-lecteur-musique` | — | VueLecteurMusique | 380 × 320 | non | oui | non |
| Conversion MIDI→MP3 | `collection-midi-vers-mp3` | — | VueCollections | 380 × 280 | non | oui | non |
| Conversion MP3→WAV | `collection-mp3-vers-wav` | — | VueCollections | 380 × 280 | non | oui | non |
| Conversion WAV→MP3 | `collection-vers-mp3` | — | VueCollections | 380 × 280 | non | oui | non |
| ColorSynth | `colorsynth` | VueColorSynth | — | 280 × 220 | non | oui | non |
| Comparaison esthétique | `comparaison-esthetique` | VueComparaisonEsth | — | 380 × 300 | non | oui | non |
| Comparateur A/B | `comparateur-ab` | VueComparateurAB | — | 240 × 140 | non | oui | non |
| Composer avec un modèle | `composer-modele` | VueJeuCompose | — | 380 × 470 | non | oui | non |
| WAV → MP3 | `convertisseur-audio` | — | VueExport | 240 × 140 | non | oui | non |
| MP3 → WAV | `convertisseur-mp3-wav` | — | VueExport | 240 × 140 | non | oui | non |
| Coordonnées sur carte | `coordonnees-sur-carte` | VueCoordonneesSurCarte | — | 240 × 140 | non | oui | non |
| Couleur → Son IA | `couleur-suno-ia` | VueCouleurSunoIA | — | 300 × 260 | non | oui | non |
| Courbe libre | `courbe-libre` | CourbeLibreVue | — | 300 × 240 | non | oui | non |
| Décrire un corpus | `decrire-corpus` | VueDescriptionCorpus | — | 340 × 420 | non | oui | non |
| Démonstration | `demonstration` | — | VueDemonstration | 240 × 118 | non | oui | non |
| Détecteur d'accords | `detecteur-accords` | VueDetecteurAccords | — | 320 × 340 | non | oui | oui |
| Écrire les métadonnées | `ecrire-metadonnees-audio` | VueDepotAudio + VueFichierEnregistrable | — | 240 × 118 | non | oui | non |
| Effacer les métadonnées | `effacer-metadonnees-audio` | VueDepotAudio + VueFichierEnregistrable | — | 240 × 140 | non | oui | non |
| Émotions | `emotions` | VueEmotions | — | 300 × 320 | non | oui | non |
| Entrée audio | `entree-audio` | VueUploadAudio | — | 240 × 118 | non | non | non |
| Entrée image | `entree-image` | VueUploadImage + VueRenduImage | — | 320 × 320 | oui | oui | non |
| Entrée PDF | `entree-pdf` | VueUploadPdf | — | 240 × 118 | non | oui | non |
| Enveloppe ADSR | `enveloppe-adsr` | VueADSR | — | 420 × 300 | non | oui | non |
| Éprouver un modèle | `eprouver-modele` | VueBilanDuModele | — | 360 × 400 | non | oui | non |
| Explorateur musique | `explorateur-musique` | VueExplorateur | — | 240 × 118 | non | non | non |
| Extrait vidéo | `extrait-video` | VueExtraitVideo | — | 480 × 420 | non | oui | non |
| Film de l'application | `film-application` | — | VueFilmApplication | 240 × 118 | non | oui | non |
| Formule sur échantillons | `formule-echantillons` | EditeurFormule | — | 240 × 140 | non | oui | non |
| Formule spectrale | `formule-spectrale` | EditeurFormule | — | 240 × 118 | non | oui | non |
| Galerie d'exposition | `galerie-exposition` | VueGalerieExposition | — | 280 × 280 | non | oui | non |
| Générateur audio mathématique | `generateur-audio-mathematique` | EditeurFormule | — | 240 × 118 | non | oui | non |
| Courbe | `generateur-courbe` | VueCourbe | — | 240 × 118 | non | oui | non |
| Générateur de pochette | `generateur-pochette` | VuePochette | — | 300 × 420 | non | oui | non |
| Générateur de script IA | `generateur-script-ia` | VueGenerateurScriptIA | — | 380 × 400 | non | oui | non |
| Gestionnaire de nodes | `gestion-nodes` | VueGestionNodes | — | 280 × 220 | non | oui | non |
| Goniomètre | `goniometre` | VueImageDepuisAudio | — | 330 × 470 | non | oui | non |
| Le goût d'un son | `gout-du-son` | VueGout | — | 240 × 140 | non | oui | non |
| Julia Processor | `julia-processor` | VueJuliaProcessor | — | 240 × 162 | non | oui | non |
| Lecteur MIDI | `lecteur-midi` | VueUploadMidi | — | 240 × 140 | non | oui | non |
| Lecteur SVG | `lecteur-svg` | VueUploadSvg + VueRenduImage | — | 320 × 320 | oui | oui | non |
| Maquette | `maquette` | VueMontage | — | 560 × 380 | non | non | non |
| Mélange SoundFont | `melange-soundfont` | MelangeSoundFontVue | — | 300 × 430 | non | non | non |
| Métadonnées audio | `metadonnees-audio` | VueUploadAudio | — | 240 × 118 | non | non | non |
| Modèle appris | `modele-appris` | VueCourbesDuModele | — | 380 × 400 | non | oui | non |
| Modifier le texte | `modifier-texte` | VueModifierTexte | — | 300 × 280 | non | oui | non |
| Montage | `montage` | VueMontage | — | 560 × 420 | non | non | non |
| Montage vidéo | `montage-video` | VueMontageVideo | — | 520 × 560 | non | oui | non |
| Noms d'instruments | `noms-instruments` | VueNomsInstruments | — | 300 × 320 | non | oui | non |
| Orchestre Csound | `orchestre-csound` | — | VueOrchestreCsound | 340 × 420 | non | oui | non |
| Oscillateur | `oscillateur` | VueOscillo | — | 420 × 340 | non | oui | non |
| Parcours | `parcours` | Parcours | — | 400 × 430 | non | oui | non |
| Parfum → motif | `parfum-motif` | VueGout | — | 240 × 162 | non | oui | non |
| Partager un corpus | `partager-corpus` | VuePartageCorpus | — | 340 × 460 | non | oui | non |
| Partition guitare | `partition-guitare` | VueGravure | — | 420 × 320 | non | oui | non |
| Partition piano | `partition-piano` | VueGravure | — | 420 × 320 | non | oui | non |
| Partition gravée | `partition-verovio` | VueGravure | — | 420 × 320 | non | oui | non |
| Pure Data | `pure-data` | VueUploadPd | — | 240 × 118 | non | oui | non |
| Python Processor | `python-processor` | VuePythonProcessor | — | 380 × 300 | non | oui | non |
| Quiz | `quiz` | Quiz | — | 400 × 500 | non | oui | non |
| Rebond sonore | `rebond-sonore` | VueAnimationSvg | — | 300 × 470 | non | non | non |
| Rendu image | `rendu-image` | VueRenduImage | — | 320 × 320 | oui | oui | non |
| Filtre + réponse | `reponse-filtre` | VueReponseFiltre | — | 420 × 300 | non | oui | non |
| Réverbération à convolution (IR) | `reverbe-convolution` | — | VueUploadIR | 240 × 118 | non | oui | non |
| Rouleau de séquence | `rouleau-sequence` | RouleauSequence | — | 520 × 340 | non | oui | non |
| Sampler personnalisé | `sampler-personnalise` | VueUploadAudio | — | 240 × 118 | non | non | non |
| Score esthétique | `score-esthetique` | VueEsthetique | — | 420 × 380 | non | oui | non |
| Sélecteur multi-zones | `selecteur-multi-zones` | VueSelecteurMultiZones | — | 460 × 340 | non | non | non |
| Sélecteur multi-zones MIDI | `selecteur-multi-zones-midi` | SelecteurZonesMidi | — | 480 × 420 | non | non | non |
| Séparateur IA | `separateur-ia` | VueUploadOnnx | — | 240 × 228 | non | oui | non |
| Séparer image et son | `separer-image-son` | — | VueVideoMuette | 240 × 140 | non | oui | non |
| Séquenceur d'accords | `sequenceur-accords` | VueSequenceurAccords | — | 480 × 380 | non | oui | non |
| Séquenceur de batterie avancé | `sequenceur-batterie-avance` | VueSequenceurBatterieAvance | — | 480 × 360 | non | oui | non |
| Séquenceur mélodique | `sequenceur-melodique` | VueSequenceurMelodique | — | 460 × 400 | non | oui | non |
| Sortie audio | `sortie-audio` | — | VueExport | 240 × 140 | non | oui | non |
| Sortie MIDI | `sortie-midi` | — | VueExport | 240 × 162 | non | oui | non |
| Sortie texte | `sortie-texte` | VueSortieTexte | — | 280 × 250 | non | oui | oui |
| Entrée texte | `source-texte` | VueSourceTexte | — | 280 × 200 | non | oui | non |
| Incruster les sous-titres | `sous-titres-incrustes` | VueFilmProduit | — | 240 × 140 | non | oui | non |
| Spectrogramme | `spectrogramme` | VueSpectrogramme | — | 420 × 300 | non | oui | non |
| Spectrogramme fractal | `spectrogramme-fractal` | VueRenduImage | — | 320 × 480 | oui | oui | non |
| Spectrogramme → image | `spectrogramme-image` | VueRenduImage | — | 320 × 320 | oui | oui | non |
| Styles musicaux | `styles-musicaux` | VueStylesMusicaux | — | 300 × 320 | non | oui | non |
| Suiveur de caractéristique | `suiveur-caracteristique` | VueCourbe | — | 240 × 140 | non | oui | non |
| Tessitures de voix | `tessitures-voix` | VueTessituresVoix | — | 300 × 320 | non | oui | non |
| Texte → image | `texte-image` | VueRenduImage | — | 320 × 320 | oui | oui | non |
| Texte → image (Klein) | `texte-image-klein` | VueRenduImage | — | 320 × 320 | oui | oui | non |
| Texte → image (MOSS) | `texte-image-moss` | VueRenduImage | — | 320 × 320 | oui | oui | non |
| Grille d'accords VexFlow | `vexflow-grille` | VueVexFlow | — | 500 × 200 | oui | oui | oui |
| Portée VexFlow | `vexflow-portee` | VueVexFlow | — | 500 × 160 | oui | oui | oui |
| Tablature VexFlow | `vexflow-tab` | VueVexFlow | — | 500 × 160 | oui | oui | oui |
| Visualisation Songsee | `visualisation-songsee` | VueImageDepuisAudio | — | 320 × 320 | non | oui | non |
| Visualiseur de courbe | `visualiseur-courbe` | VueTraceCourbe | — | 320 × 320 | non | oui | non |
| Visualiseur | `visualiseur-forme-onde` | VueFormeOnde | — | 420 × 240 | non | oui | non |
| Visualiseur multipiste | `visualiseur-multipiste` | VuePistesMultiples | — | 420 × 340 | non | oui | non |
| VU-mètre / LUFS | `vu-metre` | VueVuMetre | — | 300 × 260 | non | oui | non |

## Les vues posées en face des ports de sortie

Une par port, dans la ligne du port, sans rien ajouter à la taille du nœud.

| Composant | id | Vue de chaque sortie |
| --- | --- | --- |
| Séparateur IA | `separateur-ia` | ApercuDeSortie |

## Les composants sans vue propre

Ils reçoivent l'habillage ordinaire : le lecteur audio générique, le message, les ports.

| Composant | id | Taille |
| --- | --- | --- |
| ▸ Entrée exposée | `__entree-frontiere` | 240 × 118 |
| Sortie exposée ◂ | `__sortie-frontiere` | 240 × 118 |
| ABC → MIDI | `abc-vers-midi` | 240 × 162 |
| Accompagner un MIDI (midigenai) | `accompagner-midi-midigenai` | 240 × 118 |
| Accompagner une voix | `accompagner-voix` | 240 × 162 |
| Accordage → notes | `accordage-notes` | 240 × 162 |
| Accords joués | `accords-joues` | 240 × 162 |
| Accords → Notation MIDI | `accords-vers-notation` | 240 × 162 |
| Ajouter silence | `ajouter-silence` | 240 × 118 |
| Similarité audio | `alignement-dtw` | 240 × 140 |
| Aligner un texte sur la parole | `aligner-texte` | 240 × 162 |
| Aligneur de piste | `aligneur-piste` | 240 × 140 |
| Rotation ambisonique | `ambisonique` | 240 × 162 |
| Ampleur | `ampleur` | 240 × 140 |
| Amplificateur | `amplificateur` | 240 × 140 |
| Analyse audio | `analyse-audio` | 240 × 140 |
| Analyse émotionnelle | `analyse-emotionnelle` | 240 × 140 |
| Analyse rythmique | `analyse-rythme` | 240 × 118 |
| Anneau de Möbius | `anneau-moebius` | 240 × 118 |
| Apparier sur une référence | `apparier-reference` | 240 × 140 |
| Apprendre sur un corpus | `apprendre-corpus` | 240 × 140 |
| Apprendre un style | `apprendre-style` | 240 × 140 |
| Arc-en-ciel acoustique | `arc-en-ciel-acoustique` | 240 × 162 |
| Arpège par durée d'accord | `arpege-duree-accord` | 240 × 162 |
| Arpège flocon de Koch | `arpege-koch` | 240 × 140 |
| Arpège spectral | `arpege-spectral` | 240 × 118 |
| Arpégiateur MIDI | `arpegiateur-midi` | 240 × 118 |
| Assaisonnement sonore | `assaisonnement-sonore` | 240 × 140 |
| Auto-pan | `auto-pan` | 240 × 162 |
| Matrice d'auto-similarité | `auto-similarite` | 240 × 162 |
| Automate cellulaire | `automate-cellulaire` | 240 × 140 |
| Étaler sur le clavier | `banque-clavier` | 240 × 140 |
| Barre modale | `barre-modale` | 240 × 118 |
| Battements binauraux | `battements-binauraux` | 240 × 140 |
| Batterie à motifs | `batterie-motifs` | 240 × 228 |
| Batterie synthétisée | `batterie-synthetisee` | 240 × 118 |
| Beat Repeat / Stutter | `beat-repeat` | 240 × 162 |
| Bitcrusher | `bitcrusher` | 240 × 162 |
| Groove Box | `boite-groove` | 240 × 206 |
| Boîte à rythmes | `boite-rythmes` | 240 × 140 |
| Début de boucle par canal MIDI | `boucle-canal-midi-debut` | 240 × 118 |
| Fin de boucle par canal MIDI | `boucle-canal-midi-fin` | 240 × 118 |
| Début de boucle collection | `boucle-collection-debut` | 240 × 118 |
| Fin de boucle collection | `boucle-collection-fin` | 240 × 118 |
| Fin de boucle collection, un seul fichier | `boucle-collection-fin-un-fichier` | 240 × 118 |
| Début de boucle collection MIDI | `boucle-collection-midi-debut` | 240 × 118 |
| Fin de boucle collection MIDI | `boucle-collection-midi-fin` | 240 × 118 |
| Fin de boucle collection MIDI, un seul fichier | `boucle-collection-midi-fin-un-fichier` | 240 × 118 |
| Début de boucle collection par nombre | `boucle-collection-nombre-debut` | 240 × 118 |
| Début de boucle collection de séquences | `boucle-collection-sequence-debut` | 240 × 140 |
| Fin de boucle collection de séquences | `boucle-collection-sequence-fin` | 240 × 118 |
| Fin de boucle collection de séquences, un seul fichier | `boucle-collection-sequence-fin-un-fichier` | 240 × 118 |
| Fin de boucle par créneau audio | `boucle-creneau-audio-fin` | 240 × 118 |
| Début de boucle par créneau | `boucle-creneau-debut` | 240 × 118 |
| Fin de boucle par créneau | `boucle-creneau-fin` | 240 × 140 |
| Fin de boucle par créneau MIDI | `boucle-creneau-midi-fin` | 240 × 118 |
| Début de boucle | `boucle-graphe-debut` | 240 × 118 |
| Fin de boucle A | `boucle-graphe-fin` | 240 × 118 |
| Fin de boucle B | `boucle-graphe-fin-b` | 240 × 118 |
| Fin de boucle C | `boucle-graphe-fin-c` | 240 × 118 |
| Début de boucle MIDI | `boucle-graphe-midi-debut` | 240 × 118 |
| Fin de boucle MIDI A | `boucle-graphe-midi-fin-a` | 240 × 118 |
| Fin de boucle MIDI B | `boucle-graphe-midi-fin-b` | 240 × 118 |
| Fin de boucle MIDI C | `boucle-graphe-midi-fin-c` | 240 × 118 |
| Début de boucle de séquences | `boucle-graphe-sequence-debut` | 240 × 118 |
| Fin de boucle de séquences A | `boucle-graphe-sequence-fin-a` | 240 × 140 |
| Fin de boucle de séquences B | `boucle-graphe-sequence-fin-b` | 240 × 140 |
| Fin de boucle de séquences C | `boucle-graphe-sequence-fin-c` | 240 × 140 |
| Boucle MIDI | `boucle-midi` | 240 × 118 |
| Début de boucle sur un plan | `boucle-plan-debut` | 240 × 118 |
| Boucle de séquence | `boucle-sequence` | 240 × 140 |
| Début de boucle par voix | `boucle-voix-debut` | 240 × 140 |
| Fin de boucle par voix | `boucle-voix-fin` | 240 × 140 |
| Bouteille de Klein | `bouteille-klein` | 240 × 118 |
| Brassage | `brassage` | 240 × 118 |
| Bruitage IA | `bruitage-ia` | 240 × 118 |
| Bytebeat | `bytebeat` | 240 × 140 |
| Caler les coupes | `caler-coupes` | 240 × 140 |
| Canon de tempo (Nancarrow) | `canon-nancarrow` | 240 × 118 |
| Canon par pavage | `canon-pavage` | 240 × 162 |
| Déplacement de Cantor | `cantor-deplacement` | 240 × 162 |
| Capture MIDI | `capture-midi` | 240 × 140 |
| Capture système audio | `capture-systeme-audio` | 240 × 118 |
| Caractéristiques de piste | `caracteristiques-piste` | 240 × 140 |
| Ceinture de Dirac | `ceinture-dirac` | 240 × 118 |
| Centroïde spectral (Meyda) | `centroide-spectral` | 240 × 140 |
| Début de boucle par cercle | `cercle-boucle-debut` | 240 × 118 |
| Fin de boucle par cercle | `cercle-boucle-fin` | 240 × 118 |
| Complémentaire d'un cercle | `cercle-complementaire` | 240 × 118 |
| Inverser une mélodie | `cercle-inverser` | 240 × 118 |
| Jointure de cercles | `cercle-jointure` | 240 × 140 |
| Mélangeur de cercles | `cercle-melangeur` | 240 × 118 |
| Miroir d'un cercle | `cercle-miroir` | 240 × 118 |
| Permuter les notes | `cercle-permuter` | 240 × 118 |
| Tourner un cercle | `cercle-tourner` | 240 × 118 |
| Changement de tempo | `changement-tempo` | 240 × 140 |
| Changement de tonalité | `changement-tonalite` | 240 × 140 |
| Chanter une mélodie | `chanter-melodie` | 240 × 140 |
| Chopper | `chopper` | 240 × 162 |
| Chorus | `chorus` | 240 × 162 |
| Classes de hauteurs | `classes-hauteurs` | 240 × 140 |
| Classification de pistes | `classification-pistes` | 240 × 206 |
| Cloche de Risset | `cloche-risset` | 240 × 118 |
| Cloner une voix | `cloner-voix` | 240 × 140 |
| Color Looper | `color-looper` | 240 × 140 |
| Composer un MIDI | `composer-midi` | 240 × 140 |
| Composer un MIDI (SkyTNT) | `composer-midi-skytnt` | 240 × 118 |
| Composer un plan | `composer-plan` | 240 × 184 |
| Composer à la SoundHelix | `composer-soundhelix` | 240 × 184 |
| Compresseur | `compresseur` | 240 × 228 |
| Compresseur multibande | `compresseur-multibande` | 240 × 338 |
| Continuation AR | `continuation-spectrale-ar` | 240 × 118 |
| Continuation LSTM | `continuation-spectrale-lstm` | 240 × 118 |
| Continuer un MIDI (midigenai) | `continuer-midi-midigenai` | 240 × 118 |
| Continuer un MIDI (SkyTNT) | `continuer-midi-skytnt` | 240 × 118 |
| Continuum hauteur ↔ rythme | `continuum-stockhausen` | 240 × 118 |
| Contraintes ABC | `contraintes-abc` | 240 × 140 |
| Contrepoint d'espèces | `contrepoint-especes` | 240 × 118 |
| Écrire un contrepoint | `contrepoint-solveur` | 240 × 162 |
| Convertir une voix | `convertir-voix` | 240 × 140 |
| Convolution de deux sons | `convolution-deux-sons` | 240 × 162 |
| Corpus d'exercice | `corpus-exercice` | 240 × 118 |
| Fabriquer un corpus (début) | `corpus-fabriquer-debut` | 240 × 184 |
| Fabriquer un corpus (fin) | `corpus-fabriquer-fin` | 240 × 184 |
| Correction de hauteur | `correction-hauteur` | 240 × 140 |
| Correction du pleurage | `correction-pleurage` | 240 × 140 |
| Couleur RGB | `couleur-rgb` | 240 × 118 |
| Couper aux mots | `couper-aux-mots` | 240 × 162 |
| Courbe de dissonance | `courbe-dissonance` | 240 × 162 |
| Créneau | `creneau` | 240 × 162 |
| Crible harmonique | `crible-harmonique` | 240 × 140 |
| Crible (Xenakis) | `crible-xenakis` | 240 × 118 |
| Critères schaefferiens | `criteres-schaefferiens` | 240 × 140 |
| Csound | `csound` | 240 × 184 |
| Effet Csound | `csound-effet` | 240 × 162 |
| Instrument Csound | `csound-instrument` | 240 × 140 |
| Instruments Csound | `csound-instruments-physiques` | 240 × 140 |
| Spectral Csound | `csound-spectral` | 240 × 140 |
| Dater les mots | `dater-les-mots` | 240 × 162 |
| DDSP Tone Transfer | `ddsp-tone-transfer` | 240 × 118 |
| De-esser | `de-esser` | 240 × 250 |
| Débruitage IA | `debruitage-ia` | 240 × 118 |
| Décalage des bandes | `decalage-bandes` | 240 × 118 |
| Décaleur de fréquence | `decaleur-frequence` | 240 × 140 |
| Déclarer la disposition | `declarer-disposition` | 240 × 118 |
| Décodeur ambisonique | `decodeur-ambisonique` | 240 × 118 |
| Décomposition atomique | `decomposition-atomique` | 240 × 184 |
| Découpage en objets | `decoupage-objets` | 240 × 162 |
| Découpe aléatoire | `decoupe-aleatoire` | 240 × 118 |
| Décrire un audio | `decrire-audio` | 240 × 162 |
| Delay stéréo | `delay-stereo` | 240 × 206 |
| Déphasage de Reich | `dephasage-reich` | 240 × 118 |
| Déréverbération | `dereverberation` | 240 × 118 |
| Dessin sonore | `dessin-sonore` | 240 × 140 |
| Détecteur de tempo | `detecteur-tempo` | 240 × 206 |
| Dire une mélodie | `dire-melodie` | 240 × 140 |
| Distance de conduite de voix | `distance-conduite-voix` | 240 × 140 |
| Distorsion | `distorsion` | 240 × 118 |
| Dither | `dither` | 240 × 118 |
| Documentation du graphe | `documentation-graphe` | 240 × 140 |
| Doppler | `doppler` | 240 × 118 |
| Doser un effet | `doser-effet` | 240 × 184 |
| Batterie synthétique | `drum-synth` | 240 × 140 |
| Ducking | `ducking` | 240 × 228 |
| Écart à une référence | `ecart-reference` | 240 × 140 |
| Échange canaux | `echange-canaux` | 240 × 118 |
| Echo | `echo` | 240 × 162 |
| Écho flottant | `echo-flottant` | 240 × 162 |
| Echo inversé | `echo-inverse` | 240 × 118 |
| Echo Ping-Pong | `echo-ping-pong` | 240 × 162 |
| Écosystème (Di Scipio) | `ecosysteme` | 240 × 140 |
| Écoute binaurale | `ecoute-binaurale` | 240 × 118 |
| Écrans (Xenakis) | `ecrans-xenakis` | 240 × 140 |
| Écrire une chanson | `ecrire-chanson` | 240 × 140 |
| Écrire un corpus étiqueté | `ecrire-corpus-etiquete` | 240 × 118 |
| Édition ABC par LLM | `edition-abc-llm` | 240 × 140 |
| Égaliseur paramétrique | `egaliseur-parametrique` | 240 × 118 |
| Enregistreur | `enregistreur-audio` | 240 × 118 |
| Égaliseur | `equaliseur` | 240 × 118 |
| Étirement temporel (DTW) | `etirement-dtw` | 240 × 140 |
| Étirement glissant | `etirement-glissant` | 240 × 162 |
| Étirement du spectre | `etirement-spectre` | 240 × 140 |
| Faire évoluer une mélodie | `evolution-melodie` | 240 × 162 |
| Exciter / Aural enhancer | `exciter` | 240 × 162 |
| Export image | `export-image` | 240 × 118 |
| Export SF2 | `export-sf2` | 240 × 118 |
| Export SFZ | `export-sfz` | 240 × 118 |
| Export SVG | `export-svg` | 240 × 118 |
| Export vidéo | `export-video` | 240 × 118 |
| Extraction centre/côté | `extraction-centre-cote` | 240 × 118 |
| Extraction PDF | `extraction-pdf` | 240 × 118 |
| Extraire durée | `extraire-duree` | 240 × 140 |
| Extraire une voix | `extraire-voix` | 240 × 162 |
| Extraire une zone | `extraire-zone` | 240 × 140 |
| Extraire zones MIDI (sélecteur) | `extraire-zones-midi` | 240 × 184 |
| Extraire zones (sélecteur) | `extraire-zones-selecteur` | 240 × 140 |
| Fiche technique | `fiche-technique` | 240 × 140 |
| Filtrage par un spectre | `filtrage-spectre` | 240 × 140 |
| Filtre de séquence | `filtre-sequence` | 240 × 162 |
| Filtre TB-303 | `filtre-tb303` | 240 × 184 |
| Flanger | `flanger` | 240 × 162 |
| Flou spectral | `flou-spectral` | 240 × 118 |
| Flou du spectrogramme | `flou-spectrogramme` | 240 × 118 |
| FM à six opérateurs | `fm-six-operateurs` | 240 × 118 |
| FM / AM Synth | `fm-synth` | 240 × 118 |
| Fondamentale manquante | `fondamentale-manquante` | 240 × 140 |
| Fondu | `fondu` | 240 × 118 |
| Formule sur séquence | `formule-sequence` | 240 × 162 |
| Formules Csound | `formules-csound` | 240 × 140 |
| Note d'instrument | `frontiere-note` | 240 × 162 |
| Fusion d'un dossier de SoundFont | `fusion-dossier-soundfont` | 240 × 162 |
| Fusion de SoundFont | `fusion-soundfont` | 240 × 140 |
| Fusionner en stéréo | `fusion-stereo` | 240 × 140 |
| Gamme jouée | `gamme-jouee` | 240 × 162 |
| Gammes du monde | `gammes-monde` | 240 × 118 |
| Gate/Expandeur | `gate-expandeur` | 240 × 206 |
| Gel spectral | `gel-spectral` | 240 × 118 |
| GENDYN (Xenakis) | `gendyn-xenakis` | 240 × 118 |
| Générateur d'accords | `generateur-accords` | 240 × 118 |
| Générateur de bruit | `generateur-bruit` | 240 × 118 |
| Musique fractale | `generateur-fractal` | 240 × 140 |
| Générateur de fréquence | `generateur-frequence` | 240 × 118 |
| Générateur musical | `generateur-musical` | 240 × 184 |
| Générateur de paroles | `generateur-paroles` | 240 × 118 |
| Glissando de gamme | `glissando-de-gamme` | 240 × 140 |
| Glissando harmonique | `glissando-harmonique` | 240 × 140 |
| Glissando intérieur | `glissando-interieur` | 240 × 140 |
| Glissando de Risset | `glissando-risset` | 240 × 118 |
| Glissando de tonalité | `glissando-tonalite` | 240 × 162 |
| DistilGPT-2 | `gpt2-paroles` | 240 × 118 |
| Grain (Schaeffer) | `grain-schaefferien` | 240 × 140 |
| Granular freeze | `granular-freeze` | 240 × 184 |
| Granulation écologique | `granulation-ecologique` | 240 × 228 |
| Granulation spectrale | `granulation-spectrale` | 240 × 118 |
| Griffin-Lim | `griffin-lim` | 240 × 118 |
| Groove | `groove-midi` | 240 × 118 |
| Effet Haas | `haas` | 240 × 118 |
| Hard panner | `hard-panner` | 240 × 118 |
| Harmonie par motifs | `harmonie-motifs` | 240 × 140 |
| Harmonie négative | `harmonie-negative` | 240 × 162 |
| Harmonie spectrale | `harmonie-spectrale` | 240 × 162 |
| Harmoniser à quatre voix | `harmoniser-choral` | 240 × 162 |
| Harmoniser (Coconet) | `harmoniser-coconet` | 240 × 162 |
| Harmonizer / Octaver | `harmonizer` | 240 × 162 |
| Haut-parleur rotatif | `haut-parleur-rotatif` | 240 × 206 |
| Illusion d'octave | `illusion-octave` | 240 × 140 |
| Image → spectrogramme | `image-spectrogramme` | 240 × 118 |
| Insérer dans un MIDI (midigenai) | `inserer-midi-midigenai` | 240 × 118 |
| Fin d'instrument | `instrument-fin` | 240 × 140 |
| Lecture inversée | `inverseur-audio` | 240 × 118 |
| Inversion de polarité | `inversion-polarite` | 240 × 118 |
| Isoler la voix | `isoler-voix` | 240 × 140 |
| Jointure audio | `jointure-audio` | 240 × 140 |
| Jointure MIDI | `jointure-midi` | 240 × 140 |
| Corde de Karplus-Strong | `karplus-strong` | 240 × 140 |
| L-système | `l-systeme` | 240 × 162 |
| Largeur stéréo / MS | `largeur-stereo` | 240 × 140 |
| Lecteur d'analyse | `lecteur-analyse` | 380 × 300 |
| Légende d'image | `legende-image` | 240 × 118 |
| Limiteur | `limiteur` | 240 × 184 |
| Limiteur à crête vraie | `limiteur-crete-vraie` | 240 × 118 |
| Lire un corpus | `lire-corpus` | 240 × 140 |
| Lire un corpus étiqueté | `lire-corpus-etiquete` | 240 × 140 |
| Lire une partition | `lire-partition` | 240 × 162 |
| Lire un SoundFont | `lire-soundfont` | 240 × 118 |
| Magenta Continuation | `magenta-continuation` | 240 × 118 |
| Magenta Drums | `magenta-drums` | 240 × 118 |
| Magenta Générer batterie | `magenta-generer-batterie` | 240 × 118 |
| Magenta Générer mélodie | `magenta-generer-melodie` | 240 × 118 |
| Magenta Humaniser groove | `magenta-humaniser-groove` | 240 × 118 |
| Magenta Improvisation | `magenta-improvisation` | 240 × 118 |
| Magenta Interpoler MIDI | `magenta-interpoler-midi` | 240 × 140 |
| Magnétophone | `magnetophone` | 240 × 118 |
| Mappeur Mandelbrot | `mappeur-mandelbrot` | 240 × 140 |
| Chaîne de Markov | `markov-midi` | 240 × 162 |
| Masquage | `masquage` | 240 × 140 |
| Masque d'activité | `masque-activite` | 240 × 162 |
| Masque de zones | `masque-zones` | 240 × 140 |
| Matrice d'activité | `matrice-activite` | 240 × 118 |
| Matrice de paramètres | `matrice-parametres` | 240 × 140 |
| Mélange des fenêtres | `melange-fenetres` | 240 × 118 |
| Mélangeur | `melangeur` | 240 × 118 |
| Mélangeur logistique | `melangeur-logistique` | 240 × 140 |
| Mélangeur MIDI | `melangeur-midi` | 240 × 140 |
| Mélodie aléatoire | `melodie-aleatoire` | 240 × 140 |
| Mélodie sur l'harmonie | `melodie-harmonie` | 240 × 162 |
| Mélodie sur accords | `melodie-sur-accords` | 240 × 162 |
| Membrane Synth | `membrane-synth` | 240 × 118 |
| Metal Synth | `metal-synth` | 240 × 118 |
| Métronome | `metronome` | 240 × 118 |
| Micromontage | `micromontage` | 240 × 228 |
| MIDI à l'envers | `midi-envers` | 240 × 140 |
| MIDI → ABC | `midi-vers-abc` | 240 × 140 |
| MIDI → séquence | `midi-vers-sequence` | 240 × 162 |
| Miroir d'inversion | `miroir-inversion` | 240 × 118 |
| Modèle à blanc | `modele-a-blanc` | 240 × 118 |
| Grave en mono | `mono-grave` | 240 × 118 |
| Montage par grains | `montage-grains` | 240 × 140 |
| Morphing spectral | `morphing-spectral` | 240 × 162 |
| Morphologie | `morphologie` | 240 × 140 |
| Mosaïquage par corpus | `mosaiquage` | 240 × 162 |
| Motif au hasard | `motif-au-hasard` | 240 × 118 |
| Motif conditionnel | `motif-conditionnel` | 240 × 184 |
| Motif en crescendo | `motif-crescendo` | 240 × 118 |
| Écho de notes | `motif-echo-notes` | 240 × 140 |
| Éclaircir | `motif-eclaircir` | 240 × 140 |
| Imposer un rythme | `motif-imposer-rythme` | 240 × 140 |
| Motif par fragments | `motif-par-fragments` | 240 × 118 |
| Répéter et tourner | `motif-repeter-tourner` | 240 × 140 |
| Rétrograde et palindrome | `motif-retrograde` | 240 × 140 |
| Multi-réservoirs | `multi-reservoirs` | 280 × 540 |
| MusicXML | `musicxml` | 240 × 162 |
| Nappe d'accords | `nappe-accords` | 240 × 140 |
| Paroles multilingues (IA) | `nllb-paroles` | 240 × 118 |
| Normaliseur | `normaliseur` | 240 × 118 |
| Objet sonore | `objet-sonore` | 240 × 184 |
| OCR | `ocr` | 240 × 118 |
| Octaver | `octaver` | 240 × 140 |
| LLM Ollama | `ollama-llm` | 240 × 118 |
| Ondelettes | `ondelettes` | 240 × 162 |
| Oscillateur analogique | `oscillateur-analogique` | 240 × 118 |
| Oscillateur à table d'onde | `oscillateur-table-onde` | 240 × 184 |
| Palette harmonique | `palette-harmonique` | 240 × 140 |
| Panoramique MIDI | `panoramique-midi` | 240 × 118 |
| Paradoxe du triton | `paradoxe-triton` | 240 × 140 |
| Parole vers MIDI | `parole-vers-sequence` | 240 × 184 |
| Particules | `particules` | 240 × 140 |
| Partition aléatoire Csound | `partition-aleatoire-csound` | 240 × 140 |
| Partition Csound | `partition-csound` | 240 × 140 |
| Paulstretch | `paulstretch` | 240 × 140 |
| PCA neuronale | `pca-neuronale` | 240 × 118 |
| Peignes accordés | `peignes-accordes` | 240 × 184 |
| Reconstruction de phase (PGHI) | `phase-pghi` | 240 × 118 |
| Phase Vocoder Tempo | `phase-vocoder-tempo` | 240 × 140 |
| Phase Vocoder Tonalité | `phase-vocoder-tonalite` | 240 × 140 |
| Phaser | `phaser` | 240 × 184 |
| Pièce de Lucier | `piece-lucier` | 240 × 118 |
| Tonalité progressive | `pitch-progressif` | 240 × 118 |
| Pixeltone | `pixeltone` | 240 × 118 |
| Placer un son sur zones | `placer-sons-zones` | 240 × 184 |
| Planifier une chanson | `planifier-chanson` | 240 × 140 |
| Platine | `platine` | 240 × 118 |
| Pluck Synth | `pluck-synth` | 240 × 118 |
| Point d'écoute | `point-ecoute` | 240 × 118 |
| Point d'écoute MIDI | `point-ecoute-midi` | 240 × 140 |
| Poly Synth | `poly-synth` | 240 × 118 |
| Poussière de Cantor | `poussiere-cantor` | 240 × 118 |
| Preset SoundFont | `preset-soundfont` | 240 × 316 |
| Profil de bruit | `profil-bruit` | 240 × 118 |
| Profil mélodique | `profil-melodique` | 240 × 162 |
| Prolonger une chanson | `prolonger-chanson` | 240 × 162 |
| Prompt → graphe | `prompt-vers-graphe` | 240 × 118 |
| Synthèse par pulsars | `pulsars-roads` | 240 × 118 |
| Pulsation | `pulsation` | 240 × 162 |
| Quadrafuzz | `quadrafuzz` | 240 × 206 |
| Quantifier | `quantifier-rythme` | 240 × 184 |
| Qui parle quand | `qui-parle-quand` | 240 × 184 |
| Qwen2.5-0.5B | `qwen2.5-lyrics` | 240 × 118 |
| Qwen3-ASR | `qwen3-asr` | 240 × 118 |
| Recaler le niveau | `recaler-niveau` | 240 × 140 |
| Réduction de bruit | `reduction-bruit` | 240 × 140 |
| Simplifier un arbre | `reecrire-arbre` | 240 × 140 |
| Réinsérer une zone | `reinserer-zone` | 240 × 162 |
| Remplissage de trou | `remplissage-trou` | 240 × 140 |
| Rendre une chanson | `rendre-chanson` | 240 × 162 |
| Rendu de cercles | `rendu-cercles` | 240 × 140 |
| Rendu d'objets | `rendu-objets` | 240 × 118 |
| Point d'écoute séquence | `rendu-sequence` | 240 × 140 |
| Réordonner les objets | `reordonner-objets` | 240 × 140 |
| Répartiteur de bandes | `repartiteur-bandes` | 240 × 294 |
| Répartiteur MIDI | `repartiteur-midi` | 240 × 206 |
| Reprendre une chanson | `reprendre-chanson` | 240 × 162 |
| Reprise ABC | `reprise-abc` | 240 × 184 |
| Réservoir neuronal | `reservoir-musical` | 240 × 140 |
| Réservoir textuel | `reservoir-textuel` | 240 × 118 |
| Resonance Audio | `resonance-audio` | 240 × 118 |
| Résonateurs | `resonateurs` | 240 × 206 |
| Restauration d'écrêtage | `restauration-ecretage` | 240 × 118 |
| Restaurer un son compressé | `restaurer-compresse` | 240 × 140 |
| Résultante (Schillinger) | `resultante-schillinger` | 240 × 162 |
| Retard granulaire | `retard-granulaire` | 240 × 228 |
| Retard spectral | `retard-spectral` | 240 × 162 |
| Retoucher une chanson | `retoucher-chanson` | 240 × 162 |
| Réunir des corpus | `reunir-corpus` | 240 × 140 |
| Réunir des voix | `reunir-voix` | 240 × 162 |
| Réverbération fractale | `reverb-fractale` | 240 × 118 |
| Reverb Progressive | `reverb-progressive` | 240 × 118 |
| Réverbération hachée | `reverbe-hachee` | 240 × 184 |
| Réverbération à réseau (FDN) | `reverbe-reseau` | 240 × 206 |
| Réverbération | `reverberation` | 240 × 140 |
| Réverbération velours | `reverberation-velours` | 240 × 140 |
| Ring modulator | `ring-modulator` | 240 × 162 |
| RMS (Meyda) | `rms-meyda` | 240 × 140 |
| Rogner les silences | `rogner-silences` | 240 × 118 |
| Rolloff spectral (Meyda) | `rolloff-spectral-meyda` | 240 × 140 |
| Rugosité | `rugosite` | 240 × 140 |
| Rythme de Cantor | `rythme-cantor` | 240 × 140 |
| Rythme euclidien | `rythme-euclidien` | 240 × 140 |
| Rythme de Risset | `rythme-risset` | 240 × 118 |
| Rythme sur hauteurs | `rythme-sur-hauteurs` | 240 × 162 |
| Sampler MIDI | `sampler-midi` | 240 × 140 |
| Sampler multi-zones | `sampler-multizones` | 240 × 140 |
| Secoueurs | `secoueurs` | 240 × 118 |
| Séparateur canaux | `separateur-canaux` | 240 × 140 |
| Séparateur MIDI par canal | `separateur-midi-canaux` | 240 × 140 |
| Séparation harmonique / percussive | `separation-harmonique-percussive` | 240 × 140 |
| Séparer les voix | `separer-voix` | 240 × 162 |
| Jointure de séquences | `sequence-jointure` | 240 × 140 |
| Mélangeur de séquences | `sequence-melangeur` | 240 × 140 |
| Jouer une séquence sur une banque | `sequence-sur-banque` | 240 × 162 |
| Opérations sérielles | `serie-dodecaphonique` | 240 × 162 |
| Série de l'infini (Nørgård) | `serie-infinie` | 240 × 162 |
| Série à tous les intervalles | `serie-tous-intervalles` | 240 × 162 |
| Sherpa ASR | `sherpa-asr` | 240 × 118 |
| Shift formants | `shift-formants` | 240 × 118 |
| Shimmer | `shimmer` | 240 × 140 |
| Boucle | `simple-boucle` | 240 × 118 |
| Sinusoïdes + bruit (SMS) | `sms-sinusoides-bruit` | 240 × 162 |
| Chercher sous contraintes | `solveur-contraintes` | 240 × 162 |
| Son → spectrogramme | `son-spectrogramme` | 240 × 118 |
| SoundTouch Vitesse | `soundtouch-rate` | 240 × 140 |
| SoundTouch Tempo | `soundtouch-tempo` | 240 × 140 |
| SoundTouch Tonalité | `soundtouch-tonalite` | 240 × 140 |
| Sous-titres (SRT) | `sous-titres-srt` | 240 × 140 |
| Spatialisation stéréo | `spatialisation-stereo` | 240 × 162 |
| Spatialiseur | `spatialiseur` | 240 × 184 |
| Spectre visible | `spectre-visible` | 240 × 140 |
| Spectrogramme → son | `spectrogramme-son` | 240 × 118 |
| Spirale logarithmique | `spirale-logarithmique` | 240 × 140 |
| Spirale des quintes | `spirale-quintes` | 240 × 140 |
| Spirale spatiale | `spirale-spatiale` | 240 × 118 |
| SSP (Koenig) | `ssp-koenig` | 240 × 140 |
| Sinus + transitoires + bruit (STN) | `stn-sinus-transitoires-bruit` | 240 × 162 |
| Suites d'entiers | `suites-entieres` | 240 × 162 |
| Suiveur de hauteur | `suiveur-hauteur` | 240 × 162 |
| Suppression de clics | `suppression-clics` | 240 × 140 |
| SVG vers PDF | `svg-vers-pdf` | 240 × 140 |
| Synthé soustractif | `synthe-soustractif` | 240 × 118 |
| Synthèse par caractéristiques | `synthese-features` | 240 × 140 |
| Synthèse par scanning | `synthese-scanning` | 240 × 118 |
| Tempérament | `temperament` | 240 × 162 |
| Terrain d'onde | `terrain-onde` | 240 × 118 |
| Texte → MIDI | `texte-vers-midi` | 240 × 140 |
| Texture par statistiques | `texture-statistique` | 240 × 118 |
| Accord | `tonal-accord` | 240 × 118 |
| Analyse harmonique | `tonal-analyse` | 240 × 162 |
| Gamme | `tonal-gamme` | 240 × 118 |
| Grille d'accords | `tonal-grille` | 240 × 140 |
| Progression | `tonal-progression` | 240 × 118 |
| Transposer | `tonal-transposer` | 240 × 118 |
| Tonnetz | `tonnetz` | 240 × 162 |
| Tore | `tore` | 240 × 118 |
| Traçage spectral | `tracage-spectral` | 240 × 118 |
| Traduction OPUS-MT | `traduction-opus` | 240 × 118 |
| Transcription MIDI | `transcription-midi` | 240 × 162 |
| Transcrire | `transcrire` | 240 × 140 |
| Transfert d'enveloppe | `transfert-enveloppe` | 240 × 162 |
| Transient Shaper | `transient-shaper` | 240 × 184 |
| Transposeur/Quantiseur MIDI | `transposeur-quantiseur-midi` | 240 × 118 |
| Transposition de séquence | `transposition-sequence` | 240 × 140 |
| Tremolo | `tremolo` | 240 × 162 |
| Trémolo harmonique | `tremolo-harmonique` | 240 × 184 |
| Tresse | `tresse` | 240 × 118 |
| TTS Français | `tts-francais` | 240 × 118 |
| Kokoro TTS | `tts-kokoro` | 240 × 118 |
| MMS-TTS Multilingue | `tts-mms` | 240 × 118 |
| Piper TTS | `tts-piper` | 240 × 118 |
| SpeechT5 TTS | `tts-speecht5` | 240 × 118 |
| Ubiquité | `ubiquite` | 240 × 140 |
| Vague | `vague` | 240 × 162 |
| Instrument à vent | `vent-guide-onde` | 240 × 118 |
| Vérifier un choral | `verifier-choral` | 240 × 140 |
| Vibrato | `vibrato` | 240 × 184 |
| Vitesse MIDI | `vitesse-midi` | 240 × 140 |
| Vitesse variable | `vitesse-variable` | 240 × 140 |
| Vocoder | `vocoder` | 240 × 228 |
| Voice Changer | `voice-changer` | 240 × 118 |
| Renversements et voicings | `voicings-accords` | 240 × 162 |
| Voix sur l'accord | `voix-sur-accord` | 240 × 162 |
| VOSIM | `vosim` | 240 × 184 |
| Vosk (reconnaissance vocale) | `vosk-asr` | 240 × 140 |
| Voyelle chantée (FOF) | `voyelle-fof` | 240 × 118 |
| Wah-wah | `wahwah` | 240 × 228 |
| Wavesets (Wishart) | `wavesets-wishart` | 240 × 118 |
| Whisper (Anglais) | `whisper-en` | 240 × 118 |
| ZCR (Meyda) | `zcr-meyda` | 240 × 140 |
| Zones → MIDI | `zones-vers-midi` | 240 × 140 |

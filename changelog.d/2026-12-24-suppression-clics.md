### Fixed

- **LA SUPPRESSION DE CLICS NE RÉÉCRIT PLUS UNE MUSIQUE SANS CLIC.** Demande de Fabien du
  2026-12-24 (« corrige les défauts de la suppression de clics »). Le composant comparait l'écart
  entre deux échantillons voisins à sa moyenne sur tout le fichier, que la documentation du réglage
  appelait « médiane », puis effaçait cinq millisecondes de chaque côté du dépassement par une
  rampe : aux réglages par défaut, sur six sons sans clic de 20 s, il réécrivait de 14 à 28 % des
  échantillons, et 87 % d'un enregistrement de trompette ; le rapport signal sur bruit de la sortie
  tombait entre −2,2 et 3,5 dB.
  - **Ce qui change.** La détection lit l'erreur de prédiction d'un modèle autorégressif d'ordre
    32, contre une échelle locale prise des deux côtés de chaque instant (la médiane des maxima
    voisins) ; une attaque de note est laissée ; l'étendue de chaque clic se choisit par un critère
    pénalisé ; le passage est remplacé par une interpolation autorégressive d'ordre 128 (LSAR,
    Godsill et Rayner), seulement si le clic dépasse deux fois l'erreur attendue de
    l'interpolation, et jamais au-delà de deux fois le niveau voisin. « Fenêtre » devient la durée
    la plus longue d'un clic. Le calcul passe dans un worker, voie par voie
    (`src/workers/suppression-clics-worker.ts`). Les défauts (5 et 5 ms) et les bornes ne changent
    pas : aucune rupture au registre, et un graphe enregistré reçoit le calcul corrigé avec ses
    valeurs.
  - **Mesuré aux défauts**, sur six musiques de 20 s à 44,1 kHz : sans clic, 0,00 % des
    échantillons touchés (0,04 % sur une boucle de batterie) ; avec des impulsions plantées, un
    rapport signal sur bruit de 20,3 à 30,7 dB en entrée et de 25,3 à 38,8 dB en sortie ; avec de
    gros clics de 40 à 150 échantillons, de 18,5 à 31,0 dB en entrée et de 21,3 à 37,7 dB en sortie.
  - **Limite connue** : un crépitement dense et faible (60 clics par seconde, amplitude de 0,01 à
    0,08) sur une musique forte et tonale fait baisser le rapport signal sur bruit brut de 3 à
    10 dB sur trois musiques sur six (trompette : de 37,2 à 27,3 dB), quand le rapport blanchi, qui
    pèse l'aigu des clics, monte un peu. Non écouté.
  - **Tests** : `src/audio/suppression-clics.test.ts`, trois cas prouvés rouges contre l'ancien
    calcul (47 % d'une musique sans clic réécrite, −26 dB sur des clics plantés). L'ancrage de la
    fiche dans `effets.test.ts` se fait sur un son à clics : sur du bruit, il passait avec
    « Seuil » et « Fenêtre » intervertis. L'empreinte du composant ne change pas : le son d'essai n'a
    pas de clic, et la page servie par l'arbre le rend intact, calcul fait dans le worker.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; `vitest run` depuis un arbre de
    session sans `node_modules`, en 17 min 25 s : 1 325 fichiers et 18 237 cas, 18 157 passés,
    55 ignorés et 25 échoués dans 32 fichiers. 24 de ces fichiers passent relancés par `--root`
    depuis le dépôt principal (438 cas) : 19 étaient tombés faute de `node_modules` dans l'arbre,
    cinq par délai ou borne de temps sous la charge de la passe (`gammes-tenues-tous`, `statuts`,
    `metronome`, `rendu-cooperatif-synthes`, `algebre`). Les 8 autres (`arbre-des-dependances`,
    `makensis-sans-cmd`, `modules-du-paquet`, `paquets-ecartes`, `contrat-serveur-de-specs`,
    `chemin-de-modele`, `kokoro-local`, `moteur-onnx-transformers`) lisent un `node_modules` ou un
    fichier ignoré par git, et ne sont pas éprouvés ici. Tables régénérées (`COMPONENTS.md`,
    `DEPENDANCES-AUDIO.md`) ; `COMPATIBILITE.json` et `MODULABLES.md` inchangés.

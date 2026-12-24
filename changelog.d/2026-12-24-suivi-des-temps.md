### Added

- **LE DÉTECTEUR DE TEMPO SUIT LES TEMPS UN À UN : SORTIES « TEMPS » ET « COURBE DE TEMPO ».** Piste « Suivi des
  temps » choisie par Fabien le 2026-12-24, premier lot. « Tempo » rend un seul nombre pour tout le son, et une grille
  posée sur ce nombre dérive dès que le jeu ralentit ou presse. Le composant suit désormais chaque temps, hors ligne,
  et rend leurs instants et la courbe de tempo qu'ils dessinent.
  - **Le modèle** est l'espace d'états de Krebs, Böck et Widmer (ISMIR 2015) : une période comptée en trames et une
    position dans la période ; la période ne change qu'au passage du temps, avec une probabilité en
    exp(−λ |P'/P − 1|). L'observation est le flux spectral du logarithme du module, à cent trames par seconde ; le
    décodage est celui de Viterbi, sur tout le son (`src/audio/suivi-temps.ts`). Le calcul se fait dans le worker
    d'analyse déjà là, à la demande du seul détecteur : aucun worker neuf.
  - **Deux sorties, ajoutées en fin de liste.** « Temps » est une séquence : une note au do central par temps, tenue
    jusqu'au suivant, et pour tempo de la séquence le tempo médian des temps. « Courbe de tempo » est une courbe à
    200 valeurs par seconde, où zéro vaut « Plage basse » et un « Plage haute ». Les deux plages bornent le suivi,
    que « Correction d'octave » soit active ou non : leurs deux inerties déclarées sous « Aucune » sont retirées
    de `croisement-choix.ts`. « Tempo », « Rapport », le message et leurs empreintes ne changent pas ; faire rendre à
    « Tempo » la médiane des temps suivis reste à décider.
  - **Réglé sur une moitié du corpus ASAP, jugé sur l'autre.** 235 pièces de piano annotées (Foscarin et al., 2020,
    CC BY-NC-SA 4.0, hors du dépôt), une interprétation par pièce, ses 60 premières secondes rendues avec FluidR3,
    pédale comprise ; réglage sur les 117 pièces de rang pair, jugement sur les 118 de rang impair. La mesure est la
    F-mesure à ±70 ms ; « niveaux admis » prend la meilleure sur le temps annoté, son double, ses deux moitiés et le
    contretemps.
    - **Ce qui a été réglé.** λ vaut 20 et non 100, la valeur de l'article : à 100, le tempo résiste trop au rubato
      d'un pianiste ; le plateau va de 15 à 30. La zone du temps reste d'un seizième de période. Une loi a priori
      log-normale sur la période, centrée sur 70 BPM et large de 0,35, pèse à chaque temps avec un poids de 0,3 :
      posée sur le seul premier état, elle ne changeait rien, à deux dixièmes de point près sous vingt-quatre
      centres et largeurs. Le plancher des vraisemblances, 0,03, n'a pas été réglé.
    - **Jugement, rang impair, plage 80-160 du réglage par défaut** : F-mesure de 45,6 % avant réglage à 51,2 %
      après ; niveaux admis de 54,5 % à 59,9 % ; pièces à 80 % ou plus en niveaux admis, de 16 à 22. Le réglage fait
      mieux sur 87 pièces et moins bien sur 28. Sous 55-180, 54,1 % et 62,5 % ; sous 40-240, 55,7 % et 63,7 %.
    - **Réglage, rang pair, 80-160** : F-mesure de 48,0 % à 53,5 % ; niveaux admis de 57,2 % à 62,3 %. Sous 40-240,
      57,6 % et 66,8 %.
    - **Pour situer, sur le rang impair.** Une grille constante au tempo que rend « Tempo », sa meilleure phase
      offerte, fait 33,3 % de F-mesure et 38,8 % en niveaux admis ; le suivi fait mieux qu'elle sur 107 pièces sur
      118. La meilleure grille constante tirée des temps annotés, période et phase comprises, fait 54,6 %. Le rubato
      pèse : en niveaux admis, 69,0 % sur le tiers des pièces au jeu le plus régulier, 52,6 % sur le tiers au jeu le
      plus libre.
  - **Le coût**, sur 60 s à 44,1 kHz, dans un seul processus : 1,4 s pour le flux spectral, 0,13 à 0,26 s pour le
    décodage sous 80-160, de 1,0 à 1,2 s sous 40-240. Il s'ajoute à l'analyse du tempo, dans le même worker.
  - **Rien ne dépend du système** : du TypeScript seul, le même calcul sous Windows et sous Linux.
  - **Gardes** : `src/audio/suivi-temps.test.ts`, 12 cas, et 5 cas de plus dans `src/plugins/analyse.test.ts`. Sur
    une pulsation de 40 s dont le tempo suit 100 + 30 sin(2πt/40) BPM, les temps rendus tombent à moins de 15 ms en
    moyenne et de 35 ms au plus des temps imposés, à 44 100 et à 22 050 Hz, et la courbe de tempo suit la courbe
    imposée ; les plages bornent le suivi ; un silence ne rend ni temps ni courbe. Un cas tient aussi que les plages
    ne touchent pas « Tempo » sous « Aucune », ce que disaient les deux inerties retirées. Huit fautes plantées une à
    une le font rougir : cadence comptée à cent trames par seconde, décalage du centre de fenêtre oublié, tempo
    figé, courbe renversée, plages ignorées par le suivi, échec à trois valeurs, plages agissant sur « Tempo » sous
    « Aucune », « Tempo » tiré des temps suivis. `CROISEMENT_FICHES=detecteur-tempo npm run croisement` : 33 cas
    verts, les deux plages agissantes sous les deux corrections.
  - **Base des empreintes** : deux entrées ajoutées au détecteur dans `tests-e2e/empreintes.json`, `null` pour
    « Temps » et l'empreinte de la courbe, mesurées deux fois dans la page ; le son, « Tempo », « Rapport » et le
    message sont identiques à la base, comme les témoins « Analyse émotionnelle » et « Auto-similarité ».
  - **Le détecteur de français tolère « Böck »** (`src/docs/detecteur-francais.ts`), le nom que Sebastian Böck
    signe en anglais, cité par la notice anglaise.
  - **Vérifié** : `tsc -b` vert ; `oxlint` sans erreur, 31 avertissements anciens, aucun sur les fichiers touchés ;
    passe complète dans un arbre de session sans `node_modules`, en 587 s : 1 328 fichiers et 18 345 cas. Deux
    gardes y tombaient sur ce travail et sont corrigés : le module écrivait 44 100 pour fixer sa fenêtre, qui se
    fixe désormais par sa durée de 46 ms, à la même taille aux fréquences d'usage ; le « ö » de Böck. Des 27 autres
    fichiers tombés, 19 tiennent à l'alias de `@csound/browser` ou à un paquet lu sous la racine de l'arbre, et
    passent par `--root` depuis le dépôt principal, 281 cas ; les 8 derniers lisent l'arbre installé
    (`node_modules/.package-lock.json`, le lanceur d'Electron, les paquets de modèles) et ne peuvent pas tourner
    dans cet arbre.

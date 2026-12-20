### Fixed

- **LE MÊME GRAPHE REND DEUX FOIS LE MÊME SON, AU BIT PRÈS, DANS DIX AUTRES RENDUS.** Décisions O1-A à O5-A
  de Fabien, sauf O4-B (2026-12-20, « tes recommendations sont acceptées »). Chromium additionne les
  sorties reliées à une même entrée dans un ordre qui change d'un rendu à l'autre, et au-delà de deux
  termes le dernier bit change avec lui. Le rythme de Cantor avait été réparé le 2026-12-14 (N9-A) ; les
  autres rendus gardaient le défaut sous le neuvième chiffre de leur empreinte.
  - **Ce qui passe par l'arbre de sommes** (`src/audio/somme-en-arbre.ts`) : « Séquenceur de batterie
    avancé », « Boîte à rythmes », « Séquenceur mélodique », « Mélodie aléatoire » et « Musique
    fractale » (O1) ; « Mélangeur », « Écoute binaurale » et « Chorus » (O2) ; les six oscillateurs du
    `MetalSynth` de Tone, dans « Metal Synth » et dans les charleys et cymbales de toute batterie de
    synthèse (O3).
  - **Mesuré** sur dix-sept cas, cinq rendus dans une même page puis cinq en pages neuves. Avant, à trois
    pistes, « Mélangeur » donnait deux empreintes, et « Metal Synth » jusqu'à quatre, 115 000 à 135 000 de
    ses 454 230 échantillons différant. Après, aucun échantillon ne diffère d'une page neuve à l'autre,
    sauf pour l'accord ci-dessous. Aucune empreinte déjà enregistrée ne change.
  - **Un 5.1 mélangé à une piste mono et à une stéréo garde la mono au centre.** Deux pistes sommées
    ensemble prennent d'ordinaire le plus grand de leurs deux nombres de canaux : la mono serait sortie
    stéréo, puis entrée par la gauche et la droite, écart 0,15 mesuré dans Chromium. Chaque somme du
    mélangeur est donc fixée au nombre de canaux de la sortie.
  - **Laissé tel quel, et écrit dans le code** (O4-B) : un accord de trois notes ou plus de « Poly Synth ».
    Ses voix naissent dans une méthode privée de Tone ; 41 630 échantillons sur 136 710 y diffèrent encore,
    jusqu'à 1,2e-7.
  - **`relierMetalEnArbre` lit deux champs privés de Tone 14.9.17 et lève une erreur s'ils disparaissent**,
    pour qu'une mise à jour casse bruyamment.

### Added

- **LES BASES D'EMPREINTES REFUSENT UN RENDU QUI SOMME PLUS DE DEUX SORTIES À UNE MÊME ENTRÉE.** Décision
  O5-A de Fabien (2026-12-20). `tests-e2e/sommes-hors-ligne.ts`, posé par le banc, compte les liens de
  chaque entrée au départ de chaque rendu hors ligne ; les deux bases échouent en nommant le composant et le
  fichier. Le défaut se voit ainsi à la forme du graphe, sans attendre qu'une crête bouge.
  - La liste des exceptions, `SOMMES_DECLAREES`, est vide.
  - Chaque base éprouve d'abord le relevé sur un graphe à réponse connue, pour qu'un instrument muet ne passe
    pas pour un catalogue sans défaut.
  - **« Metal Synth » entre dans la base complète** : sa déclaration « non reproductible » n'a plus lieu d'être.
  - **Vu rouge** : toutes les voix reliées droit à la destination, sept composants nommés ; le compteur
    désarmé, le graphe d'essai échoue.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète en 523 s, 1 254 fichiers et
    17 610 cas. Au banc : base rapide, base complète et `graines-tenues` entières, et quatre exemples livrés
    touchés, son et journal de passe. Rien n'a été écouté : aucun écart ne dépasse le dernier bit.

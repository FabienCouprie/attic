### Fixed

- **« REBOND SONORE » : LE CERCLE NE FAIT PLUS SONNER QU'UNE NOTE À LA FOIS.** Relevé du 2026-12-20.
  Chaque note durait 120 ms, et quand le cercle frappait la paroi suivante avant la fin, l'ancienne
  fréquence sonnait encore sous la nouvelle.
  - **La note s'arrête à l'impact suivant**, et l'enveloppe commune (`audio/enveloppe-de-note.ts`)
    l'éteint sans saut. Une note de durée nulle, deux impacts confondus en flottants, serait retirée ;
    aucune ne l'a été sur le relevé. La notice le dit dans les deux langues : chaque note dure 120 ms,
    ou s'arrête plus tôt à l'impact suivant.
  - **Relevé sur trois cents graines à trente secondes**, après la résolution des hauteurs que le
    rendu applique (`sansRecouvrementDeHauteur`). Avant : 167 notes sur 4 868 en « Aléatoire », 730
    sur 10 486 en « Croissante » et 54 sur 2 571 en « Décroissante » commençaient sous la précédente
    encore sonore. Après : zéro dans les trois modes. La correction arrête 171, 755 et 55 notes avant
    leurs 120 ms ; 4, 25 et 1 l'étaient déjà au rendu, la note suivante tombant sur le même demi-ton,
    et 167, 730 et 54 changent à l'oreille.
  - **À l'oreille**, graine 11, « Croissante », 10 s, rendue par Chromium au banc d'écoute : dans les
    25 ms qui suivent l'impact, l'ancienne fréquence ne vaut plus que 0,0060 d'amplitude (765,1 Hz
    sous 524,3 Hz à 1,785 s) et 0,0068 (171,6 Hz sous 518,5 Hz à 4,628 s), la nouvelle note étant à
    0,167. Sans la correction, au rendu de la fiche sous Node, qui donne les mêmes 0,0060 et 0,0068
    une fois corrigé : 0,1689 et 0,0356. Le plus grand pas d'un échantillon au suivant, 0,0271, est
    celui de la sinusoïde de 765 Hz ; sous Node, sur les graines 1 à 5, 7, 11, 13, 17, 19 et 23, aucun
    pas ne dépasse la moitié de ce que permettent les notes qui sonnent.
  - **Empreinte** de la base complète, « Aléatoire », 10 s, graine 1 : `0.028904129/0.251730084`,
    inchangée, relevée dans l'application servie par Vite. Ses sept impacts sont espacés d'au moins
    0,56 s, si bien qu'aucune note n'y est arrêtée. La base rapide ne porte pas ce composant, et aucun
    exemple livré ne l'emploie.
  - **Garde** : `src/audio/rebond-sonore.test.ts` refait le relevé dans les trois modes. Vu rouge sous
    la faute plantée, le module d'avant servi par un greffon `load` de Vitest hors de l'arbre, avec les
    chiffres du relevé : 167, 730 et 54 notes sous la précédente, 4, 25 et 1 raccourcies au rendu.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, aucun avertissement dans les fichiers
    touchés ; passe complète de Vitest, 1 265 fichiers et 17 765 cas verts, 49 sautés, en 598 s,
    `electron/chemin-de-modele.test.ts` et `scripts/arbre-des-dependances.test.ts` rouges faute des
    fichiers ignorés par git qu'ils lisent, absents de l'arbre de session, et verts une fois ceux-ci
    posés. Dans l'application servie par Vite, sous Chromium : `rebond-sonore-dans-application.spec.ts`
    vert, et la base complète des empreintes, bornée au composant, verte.

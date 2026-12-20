### Fixed

- **LA BASE DU SON DES EXEMPLES SUIT LE RETRAIT DES SILENCES FINAUX.** Demande de Fabien du 2026-12-20 (« oui
  relève les empreinte des 4 exemples »). Sur master, `npm run test:empreintes-exemples` tombait sur quinze
  aperçus de quatre exemples : le commit `613cbe17` du 2026-12-16 avait raccourci leur rendu sans relever la base,
  qui ne tourne que dans la passe de bout en bout hebdomadaire.
  - **Ce qui a changé dans ces exemples** : seulement le silence de la fin. `deux-sons-deux-roles`,
    `une-partition-pour-deux-timbres` et `un-son-projete-en-microtonal` perdent 0,1 s sur quatorze aperçus, ceux
    d'une banque qui joue (`rendreNotes`) et ce qui vient après elle ; `une-valse-a-la-soundhelix` perd 0,569 s sur
    `euclide`, que la batterie synthétisée arrête à sa dernière trace de son (`rendreBatterieMidi`).
  - **Mesuré échantillon par échantillon**, sur les trois états du code. Le parent de `613cbe17` rend la base : mêmes
    trames, même valeur efficace, même crête. `613cbe17` ne retire que des zéros exacts. De `613cbe17` à
    aujourd'hui, rien n'a bougé. Les trames gardées sont identiques au bit près dans les deux premiers exemples ;
    dans les deux autres, elles diffèrent de moins de 2e-6, autant qu'entre deux rendus du même code.
  - **Ce qui change dans la base** : la durée, la valeur efficace et le centroïde de ces quinze aperçus, deux
    moyennes où le silence comptait. La crête, l'énergie totale et tous les autres aperçus sont inchangés.
  - **Vérifié** : chaque exemple établi sur trois passes, stable ; puis la spec entière sans écrire, les 29 exemples
    surveillés identiques, en 11,3 min, la PR 798 posée sur master, qui relève pour sa part
    `un-echo-en-boucle-et-un-instrument`. Six exemples restent hors de la surveillance : cinq attendent un fichier,
    un a un son variable. `npx tsc -b` vert ; `npx oxlint` sans erreur.

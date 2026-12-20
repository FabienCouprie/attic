### Fixed

- **UNE NOTE BRÈVE NE CLAQUE PLUS.** Dans « Billard sonore », un bruit parasite s'ajoutait aux deux
  fréquences quand deux billes se touchaient. Une note plus courte que son attaque, sa chute et son
  extinction réunies gardait son plein niveau jusqu'à la fin de la chute, puis tombait d'un coup là où
  l'extinction, déjà commencée, aurait dû en être : un saut dans le son, donc un clic.
  - **La note s'éteint désormais depuis le niveau où elle est**, sans saut. Une note plus longue que son
    enveloppe sonne exactement comme avant, à l'échantillon près.
  - **Le défaut venait de la synthèse locale**, pas du billard : il touchait toute note de moins de
    220 ms au timbre « Sinus », 270 ms à « Douce », 125 ms à « Brillante » et 91 ms à « Percutante », et
    de moins de 105 ms dans les réservoirs. Les quatre copies de la formule n'en font plus qu'une.
  - **Mesuré sur un choc** : une note de 120 ms tombait de 0,252 à 0,082 d'un coup. L'énergie hors des
    fréquences voulues passe de −20 dB à −43 dB.
  - **Quatre composants de la base des empreintes changent de son**, parce qu'ils jouent des notes
    brèves : « Arpège flocon de Koch », « Billard sonore », « Rebond sonore » et « Séquenceur d'accords ».
  - **Deux exemples livrés changent** de la même façon, un peu moins brillants : « cercle-des-gammes » et
    « patch-openmusic ». Leurs empreintes sont mises à jour, celles des autres exemples n'ont pas bougé
    de ce fait.
  - **Garde** : `src/audio/enveloppe-de-note.test.ts`.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète de vitest, 1 235 fichiers et
    17 350 cas verts. Un seul fichier rouge, `electron/chemin-de-modele.test.ts`, faute d'un modèle absent de
    l'arbre de travail : vert, 17 cas sur 17, une fois le modèle présent. Reporté ensuite sur `master`,
    364 fichiers liés à la correction, 6 425 cas verts.

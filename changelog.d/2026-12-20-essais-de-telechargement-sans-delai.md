### Fixed

- **LES ESSAIS DE TÉLÉCHARGEMENT NE ROUGISSENT PLUS SUR UNE MACHINE CHARGÉE.** Relevé par Fabien le 2026-12-20
  (« pr 801 EN ERREUR ») : la PR #801, qui ne touche que la base du son des exemples, tombait sur
  `electron/telechargement-repris.test.ts`.
  - **Le téléchargement n'était pas en faute.** L'essai coupait la connexion vingt millisecondes après l'envoi,
    en supposant que tout était déjà sur le disque. Quand l'ouverture du fichier prend plus longtemps, rien n'est
    écrit à la coupure : la reprise repart de zéro, à raison, et le fichier rendu est juste.
  - **L'essai coupe désormais une fois les octets sur le disque**, quel que soit le temps qu'il y met.
  - **Trois cas de silence sont desserrés** dans `telechargement-repris.test.ts` et
    `telechargement-rend-la-main.test.ts`, dont celui qui avait fait tomber une passe de la PR #798 : la borne y
    était à 200 ou 300 ms de ce qu'ils mesurent.
  - **Prouvé avec un disque ralenti** : pour 60 ms de plus à l'ouverture, six cas rougissaient avant, aucun
    maintenant ; aucun non plus pour 700 ms.
  - **Vérifié** : `npx tsc -b` vert, `npx oxlint` sans erreur ; passe vitest complète, 1 244 fichiers et
    17 496 cas verts, 10 fichiers et 49 cas sautés. Rien à voir dans l'application : seuls des essais changent.

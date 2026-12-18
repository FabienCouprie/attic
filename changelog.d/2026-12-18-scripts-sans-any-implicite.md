### Added

- **LE GARDE DE L'`any` IMPLICITE TIENT AUSSI `scripts/`.** Dernière étape du remède contre « tsc -b ne
  couvre que src/ » pour les outils : depuis le lot 4, `tsc -b` les vérifie, mais sans `noImplicitAny`.
  Sous cette option, 30 de leurs 31 fichiers portaient 444 erreurs.
  - **Les mêmes règles que pour `electron/`** : un fichier hors de la dette, et donc tout script neuf,
    doit être à zéro ; un fichier en dette a son plafond d'erreurs, qui ne fait que baisser. Le garde
    s'appelle désormais `src/docs/javascript-sans-any-implicite.test.ts`, et ses six refus sont prouvés
    rouges dans chacun des deux dossiers.
  - **Les 11 fichiers qui portaient au plus six erreurs sont typés** : 38 erreurs réparées par JSDoc,
    sans aucune ligne exécutée changée. Il en reste 20 en dette, et 406 erreurs.
  - **Chaque dossier est tenu par son projet** : les scripts chargent deux fichiers d'`electron/`, dont
    les 38 erreurs sont déjà comptées par le projet d'`electron/`, et ne le sont pas deux fois.

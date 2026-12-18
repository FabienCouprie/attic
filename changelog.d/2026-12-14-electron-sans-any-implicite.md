### Added

- **UN GARDE TIENT LE PROCESSUS PRINCIPAL SANS `any` IMPLICITE, HORS D'UNE DETTE QUI NE PEUT QUE
  DÉCROÎTRE.** Lot 3 du remède contre « tsc -b ne couvre que src/ ». Les lots 2a à 2c font vérifier
  les 71 fichiers `electron/*.cjs` par `tsc -b`, mais sans `noImplicitAny` : un paramètre sans type
  y reste un `any`. Sous cette option, ils portaient 1 299 erreurs, et aucun n'en était exempt.
  - **Le garde, `src/docs/electron-sans-any-implicite.test.ts`**, compile `electron/` comme
    `tsconfig.electron.json`, avec `noImplicitAny`. Un fichier hors de sa dette, et donc tout `.cjs`
    neuf, doit être à zéro ; un fichier de la dette doit exister et porter encore une erreur, sans
    quoi il doit en sortir. 2,7 s par passe.
  - **Pourquoi un garde, et non un second projet de `tsc -b`** (décision T5-B) : TypeScript ne règle
    pas `noImplicitAny` fichier par fichier, et il rapporte les erreurs de tout fichier qu'un
    programme charge. Un projet strict qui exclurait les fichiers à faire les lirait encore à travers
    leurs `require` : l'ordre de sortie serait imposé par le graphe, `main.cjs` en dernier derrière
    1 156 erreurs, et un `.cjs` neuf qui requiert un fichier à faire ne pourrait s'écrire. Une erreur
    d'`any` implicite se rapporte au fichier qui déclare le paramètre : avec le garde, l'ordre est libre.
  - **Prouvé rouge sur ses quatre refus** : un `.cjs` neuf à un paramètre sans type, un fichier fautif
    retiré de la dette, un nom de la dette qui n'existe pas, un fichier nettoyé resté en dette.
  - **Les 23 fichiers qui portaient au plus six erreurs sortent de la dette** : 99 erreurs réparées
    par JSDoc, sans aucune ligne exécutée changée. Il en reste 48, et 1 196 erreurs. Ces types plus
    précis ont fait paraître six erreurs dans le projet relâché, toutes de typage : trois dans les
    fichiers typés, trois chez `main.cjs`, que `creerFenetre` et deux fonctions de `fenetres.cjs`,
    typées à leur tour, ont levées.
  - **Les sept `.cjs` que master a ajoutés pendant ce lot entrent typés** : `liens-externes.cjs`,
    `sorties-de-la-page.cjs` et `veilleur-principal.cjs`, 49 erreurs, puis `ecritures-interrompues.cjs`,
    `lots-en-cours.cjs`, `openutau.cjs` et `skytnt.cjs`, 144 erreurs ; et les lignes neuves de
    `ecriture-sure.cjs`, de `hotes-telechargement.cjs` et de `requetes-de-la-session.cjs`. Le garde
    les refuse tant qu'ils ne sont pas typés : c'est ce qu'il doit faire d'un fichier neuf.
  - **Ce que le garde ne tient pas** : la dette compte des fichiers, pas des erreurs. Du 14 au
    18 décembre, `ipc-moteurs.cjs`, `muscriptor.cjs`, `preload.cjs` et `sdcpp.cjs`, déjà en dette,
    en ont pris 65 de plus ; la dette porte donc 1 261 erreurs, et non plus 1 196.
  - `AGENTS.md` passe à quarante-huit gardes et nomme celui-ci.

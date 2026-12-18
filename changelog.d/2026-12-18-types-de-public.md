### Added

- **`tsc -b` VÉRIFIE AUSSI `public/*.js`, LES DERNIERS SCRIPTS QUI LUI ÉCHAPPAIENT.** La fenêtre du
  journal, la boîte du processus principal, l'objet `global` du navigateur et le worker de Sherpa ASR :
  quatre fichiers, 387 lignes, 89 erreurs sous les règles strictes. Ils sont typés par JSDoc, et sans
  dette : un script neuf de `public/` doit l'être aussi.
  - **Les deux pages et le principal lisent la même déclaration**, `types/ponts-des-pages.ts`. L'IPC ne
    porte aucun type : un champ renommé d'un seul côté n'était vu par rien. Il fait maintenant tomber
    `tsc -b`, côté principal, côté préchargement et côté page.
  - **Deux projets**, `tsconfig.public.json` pour les pages et `tsconfig.public-worker.json` pour le
    worker, dont la portée globale n'est pas celle d'une page.
  - **La dette d'`electron/` baisse au passage** : 1 242 erreurs dans 47 fichiers, contre 1 261 dans 48.
  - **Aucun code exécuté n'a changé** : les neuf fichiers JavaScript touchés ont le même arbre
    syntaxique qu'avant, commentaires et parenthèses mis à part.
  - **Prouvé rouge** : dix divergences faites d'un seul côté, et un script neuf à un paramètre sans type.

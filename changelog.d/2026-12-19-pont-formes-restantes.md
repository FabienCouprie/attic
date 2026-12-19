### Added

- **TOUT LE PONT DE L'APPLICATION A UNE FORME DÉCLARÉE.** Quarante-neuf fonctions de `window.api` n'avaient
  encore que leur nom : les modèles, les nœuds installés, les scripts Python et Julia, les fenêtres et leur
  fermeture, la configuration, le journal, les mises à jour, le lot en un fichier et le PDF. Leurs 39 canaux,
  quatre messages, cinq annonces et une demande synchrone disent maintenant ce qu'ils prennent et ce qu'ils
  rendent, dans `types/canaux-des-modeles.ts`, `types/canaux-des-scripts.ts` et
  `types/canaux-de-l-application.ts`. `tsc -b` les vérifie dans le processus principal, dans le préchargement et
  dans l'interface.
  - **Un canal non déclaré ne compile plus**, qu'il réponde, qu'il envoie ou qu'il écoute : un nom mal écrit se
    voit avant l'exécution. Sur 28 fautes plantées une à une, `tsc` en voyait 3 ; il les voit toutes.
  - **La dette d'`electron/` baisse** : 417 erreurs dans 20 fichiers, contre 627 dans 29. Le préchargement et
    huit autres modules en sortent.
  - **Aucun code exécuté n'a changé** : les 19 fichiers d'`electron/` touchés ont le même arbre syntaxique
    qu'avant, et ceux de `src/` donnent le même JavaScript.

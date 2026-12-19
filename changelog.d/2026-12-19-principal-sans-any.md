### Changed

- **QUATORZE MODULES DU PROCESSUS PRINCIPAL SONT TYPÉS EN ENTIER.** Le journal et les dialogues de plantage, la
  boîte d'Attic, la configuration, la garde du pont et de la navigation, les permissions, le mode hors ligne,
  les scripts autorisés, les fenêtres, les fichiers de l'application, le relevé des chemins, l'extraction des
  archives et le téléchargement des modèles ne laissent plus aucun paramètre sans type.
  - **Sur vingt fautes plantées une à une**, un champ mal nommé ou un argument pour un autre, `tsc` en voyait
    deux ; il les voit toutes.
  - **La dette d'`electron/` baisse** : 115 erreurs dans 6 fichiers, contre 417 dans 20. Restent les quatre
    modules des moteurs ONNX, `capacites-chemins.cjs`, et deux lignes de `main.cjs`.
  - **Aucun code exécuté n'a changé** : les 16 fichiers d'`electron/` touchés ont le même arbre syntaxique
    qu'avant.

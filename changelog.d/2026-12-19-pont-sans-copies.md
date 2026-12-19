### Changed

- **L'INTERFACE N'A PLUS AUCUNE COPIE À LA MAIN DU PONT.** Les quinze copies que le garde du type du pont
  tolérait encore, dans quatorze fichiers, lisent maintenant `window.api` sous sa déclaration, et les dix
  fonctions qui recevaient le pont par un paramètre `api: any` nomment ce qu'elles lui demandent. Rien ne change
  à l'exécution.
  - **Le pont ne passe plus dans aucun `any`** : le vérificateur de TypeScript en trouvait dix endroits dans
    `src/`, il n'en trouve plus.
  - **Le garde n'a plus d'exception** : `src/docs/contrat-pont-type.test.ts` refuse la première copie, où qu'elle
    soit.
  - Sept des fonctions lues n'ont pas encore de forme déclarée : l'inventaire des modèles, le pouls, la
    configuration, les fenêtres, la fermeture et les scripts. Leur nom est tenu, leurs arguments ne le sont pas.

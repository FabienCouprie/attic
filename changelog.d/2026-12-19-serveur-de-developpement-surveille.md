### Fixed

- **EN DÉVELOPPEMENT, LES ARBRES DES SESSIONS NE RECHARGENT PLUS L'ATELIER OUVERT.** Le serveur de
  `npm run dev:electron` surveillait tout `E:\attic`, donc aussi `.claude/worktrees` : 97 547 de ses
  102 000 fichiers.
  - **Créer ou effacer l'arbre d'une session rechargeait la page**, et un dossier d'épreuve effacé puis
    refait y occupait le serveur à plus d'un cœur, sans fin. `vite.config.ts` écarte désormais `.claude`
    et `work`, par des motifs ancrés sur la racine : une session qui lance son serveur depuis son arbre
    voit toujours ses propres sources.
  - **Une mise à jour du dépôt pendant que l'atelier est ouvert ne le fait plus tomber.** Entre le
    remplacement d'`App.tsx` et le rechargement de la page, il montrait « L'atelier est peint avant son
    démarrage », onze fois au journal de Fabien du 13 au 16 décembre. La page se recharge toujours.
  - **Vérifié** dans Electron en développement, deux mises à jour réelles rejouées : cinq essais sur six
    tombaient, aucun des six depuis.
  - **Rien ne change dans l'application construite.**
  - **Garde** : `scripts/serveur-de-developpement-surveille.test.ts`, qui lance un vrai serveur Vite.

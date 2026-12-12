### Fixed

- **CTRL+Z PENDANT UN RUN NE REMET À ZÉRO QUE CE QU'IL CHANGE, ET NE PERD PLUS LE RUN.** Demande de Fabien du 2026-12-12 (« corrige controle Z pendant un run »). Il a choisi que Ctrl+Z vaille le geste qu'il défait, plutôt qu'arrêter le run ou être refusé pendant un run.
  - **Ce qui se passait.** Ctrl+Z et Ctrl+Y déclaraient le graphe entier abandonné (D2, décidé en P6), quoi qu'ils défassent. La passe en cours allait jusqu'au bout, le bouton restait sur « Arrêter », puis tout ce qu'elle rendait était écarté, en silence, et le cache était vidé en entier.
    - Mesuré dans Electron, sur un Oscillateur de 20 s qui alimente PGHI (affinage 60). Pendant le calcul, on supprime un commentaire, puis Ctrl+Z le rend. PGHI calcule encore 34,9 s, puis revient « En attente », sans résultat ni message.
    - Même graphe suivi d'une Ampleur dont la densité avait été changée après l'instantané : Ctrl+Z rend l'ancienne densité. Le calcul continue 88,7 s, puis tout revient « En attente ».
  - **La correction.** Ctrl+Z compare le graphe à l'écran avec celui qu'il rend (`ceQueChangeLaPose`, dans `ui/historique.ts`). Il remet à zéro les nœuds qui changent, et leur aval dans l'un et l'autre graphe, par la même porte qu'un ↺ (`hooks/useRemiseAZero.ts`).
    - Un nœud change s'il apparaît ou disparaît, si l'une de ses saisies diffère, ou s'il est la cible d'un câble posé ou retiré.
    - La place d'un nœud, sa bulle, ses ports montrés et les arêtes de substitution d'une bulle fermée ne comptent pas. La source d'un câble changé non plus : sa clé de cache retient son aval quand elle le consulte.
    - Le moteur coupe la passe seulement si elle exécute l'un de ces nœuds, comme pour un réglage depuis la PR #614. Le nœud qu'elle calculait dit alors « Arrêté avant la fin ». Sinon elle continue, et ce qu'elle rend s'affiche et reste au cache.
    - Une entrée qui change de niveau de méta, celle du canevas vidé depuis l'intérieur d'un méta, abandonne encore le graphe entier : le canevas qu'elle remplace montrait un autre graphe.
  - **Tenu par** cinq cas de `ui/historique.test.ts` sur ce qui change, et par `ui/hooks/useHistorique-pendant-un-run.test.ts`. Ce second fichier rend le crochet et regarde ce que Ctrl+Z demande ; trois de ses quatre cas sont rouges sur le crochet d'avant, qui abandonnait tout.
  - **Vérifié dans l'application**, Electron sur le `dist/` construit depuis l'arbre, profil jetable, avec les deux scénarios ci-dessus.
    - Commentaire rendu : PGHI va au bout et dit « Terminé », avec son lecteur de 20 s et sa convergence de −25,0 dB.
    - Densité rendue : moins de 0,3 s après Ctrl+Z, PGHI dit « Arrêté avant la fin » et le bouton revient à « Lancer ».
  - `npx tsc -b` est vert et `npx oxlint` sans erreur. L'historique, le cycle de vie des nœuds, l'oubli des nœuds, le récepteur, le moteur, les URL de médias, les saisies et les gardes de la documentation : 22 fichiers, 241 cas verts. Les quatre specs de bout en bout qui jouent Ctrl+Z (rétablissement, URL de médias, fichier détaché, dégroupage d'un méta) : 21 cas verts en 1,8 min.
  - **Pas changé.** Fermer l'onglet et importer un projet abandonnent encore le graphe pendant un run (D2).

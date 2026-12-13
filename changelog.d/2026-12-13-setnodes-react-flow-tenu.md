### Fixed

- **UNE MISE À JOUR PASSÉE AU `setNodes` DE REACT FLOW, QUI LÈVE, SE DIT DANS SON NŒUD OU SA VUE, ET NE FAIT PLUS TOMBER L'ÉCRAN ENTIER.** Décision D24-A de Fabien du 2026-12-13, le reste nommé par D5-B (PR #660).
  - **Ce qui se passait, mesuré dans l'application** le 2026-12-13, sur la branche de D5-B (page Vite de l'arbre, exemple « gammes au clavier », faute plantée dans la mise à jour du repli − d'un nœud, puis retirée). La frontière globale a remplacé l'écran entier, avec « Réessayer » seul. Après « Réessayer », le même geste a fait retomber l'application en offrant « Ouvrir sans le graphe en cours », dont le texte accusait le graphe. L'en-cours restait intact.
  - **La cause, lue dans `@xyflow/react`.** `useReactFlow().setNodes` n'exécute pas la mise à jour sur place : il la range dans une file, vidée dans un effet de mise en page de son `BatchProvider`. Ce dernier est posé par le `ReactFlowProvider` d'`App.tsx`, au-dessus d'`Atelier` et de toute frontière locale. Seize écritures passaient par là : sept dans `AtelierNode` (le nombre de ports visibles, la taille mesurée et la taille tirée à la poignée, le texte d'une note, le texte et la couleur d'un cadre, le repli), neuf dans six fichiers de `src/vues-domaine` (arbre rythmique, cercles, claviers, explorateur).
  - **La correction.**
    - `ui/gestes-noeud.ts` : `useSetNodesTenu` rend le `setNodes` de React Flow passé par `tenirMiseAJour`, avec la relance du composant qui le lit. Une mise à jour qui lève laisse le graphe tel qu'avant elle, et se dit sous la frontière du nœud ou de la vue qui l'a demandée. Le crochet garde son identité d'un rendu à l'autre.
    - `AtelierNode` et les six fichiers de vues le prennent au lieu de `useReactFlow().setNodes`, une ligne chacun.
  - **La garde.** `ui/setnodes-react-flow-tenu.test.ts` lit tout `src/` et refuse qu'un composant prenne nu de `useReactFlow()` un écrivain du graphe (`setNodes`, `setEdges`, `updateNode`, `updateNodeData`, `updateEdge`, `updateEdgeData`), déstructuré ou lu sur son résultat. `ui/gestes-noeud.ts` seul le prend, pour le tenir.
  - **Vu rouge.** Deux fautes plantées puis retirées font tomber 4 des 5 cas du même fichier, qui monte le vrai nœud sous le vrai `ReactFlowProvider` :
    - le crochet rendant le `setNodes` nu : le repli dont la mise à jour lève fait tomber la frontière globale, comme dans l'application ;
    - une vue remise sur `useReactFlow().setNodes` : la garde la nomme.
  - **Vérifié dans l'application**, même page, même faute plantée puis retirée.
    - Le − dont la mise à jour lève : seul le nœud dit « Ce nœud ne peut pas s'afficher. » et le message de la faute. Rien ne va à la fenêtre, les 6 autres nœuds restent, la marque de D3-C n'est pas posée, et l'en-cours garde ses 7 nœuds.
    - Après « Réessayer », le nœud revient déplié ; un − sain le replie. Un texte tapé dans la note arrive dans la page et dans l'en-cours.
    - La console porte une ligne marquée par chute, et la pile y passe par la mise à jour tenue, dans l'effet de React Flow.
  - **Vérifié dans l'ordre.** `npx tsc -b` passe. `npx oxlint` ne relève rien dans les fichiers touchés. vitest sur `src/ui`, `src/vues-domaine` et `src/docs` : 194 fichiers, dont 193 verts et 1 sauté, et 2 443 cas, dont 2 436 verts et 7 sautés, en 99 s. `npm run changelog:essai` lit ce fragment.
  - **Ce qui reste.** `deleteElements`, que `AtelierNode` appelle pour retirer les câbles d'un port masqué, ne prend pas de mise à jour à exécuter et n'est pas tenu.

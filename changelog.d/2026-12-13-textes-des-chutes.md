### Fixed

- **UNE FRONTIÈRE TOMBÉE SUR UN GESTE DIT LE GESTE, ET NON UN AFFICHAGE QUI AURAIT LEVÉ.** Décision D25-A de Fabien du 2026-12-13.
  - **Ce qui se passait.** Les décisions D1-A et D2-A, puis D5-B et D24-A, font dire dans la frontière du composant qui l'a demandé ce qu'un geste fait lever : un réglage de l'inspecteur, ↺, −, ×, l'écriture d'une vue. Cette frontière avait été écrite pour un affichage qui lève.
    - Le titre disait « Ce nœud ne peut pas s'afficher. » d'un nœud qui s'affichait très bien, ou « L'affichage de ce nœud a levé une erreur. » d'une vue. Vu dans la page le 2026-12-13, sur un repli qui levait.
    - La ligne de la console, que le journal d'Attic relève, portait le même titre.
    - « Réessayer » ne refaisait pas le geste : il remontrait le morceau tel qu'il était.
  - **La correction.**
    - `ui/gestes-tenus.ts` : ce que `tenirGeste` et `tenirMiseAJour` relancent est enveloppé dans une `ChuteDeGeste`, qui garde le message, la pile et l'erreur levée en `cause`. Elle dit si c'est une mise à jour qui a levé : celle-là n'a pas été appliquée.
    - `ui/FrontiereLocale.tsx` : devant une `ChuteDeGeste`, le titre devient « Ce geste n'a pas pu se faire. », et le bouton « Revenir ». Pour une mise à jour s'ajoute « Le changement qui a échoué n'a pas été appliqué. ». La console porte le même titre. Un affichage qui lève garde ses textes et « Réessayer ».
    - Pour un gestionnaire, rien n'est promis : il a pu agir avant de lever. Et un geste fait parfois plusieurs changements : × remet le nœud à zéro, le retire, puis retire ses câbles. Si le retrait du nœud lève seul, les câbles partent quand même. La ligne ne parle donc que du changement qui a échoué.
    - Les textes sont dans `i18n.tsx`, en français et en anglais (« This action could not be completed. », « The change that failed was not applied. », « Go back »).
    - L'en-tête de `FrontiereLocale.tsx` disait encore qu'une erreur de gestionnaire ne passait pas par elle : il dit désormais ce qui y passe.
  - **Les cas.** `ui/textes-des-chutes.test.ts` (5 cas) monte la frontière sous la vraie `ErreurBoundary` :
    - un affichage qui lève garde ses textes ;
    - un gestionnaire qui lève se dit comme un geste, sans la ligne du changement ;
    - « Revenir » rend le morceau ;
    - une mise à jour qui lève ajoute la ligne, et le compte reste celui d'avant ;
    - les textes anglais.

    `ui/gestes-tenus.test.ts` éprouve la marque. Les cas de l'inspecteur, des nœuds et de `setNodes` attendent désormais ces textes.
  - **Vu rouge.** Trois fautes plantées puis retirées, sur les cinq fichiers de cas :
    - deux ensemble, une frontière qui ignore la marque pour le bouton et la ligne, et une mise à jour marquée comme un gestionnaire : 13 cas sur 31 tombent ;
    - la troisième seule, un titre qui ignore la marque : 13 cas sur 31 tombent.
  - **Vérifié dans l'application** (page Vite de l'arbre, exemple « gammes au clavier », trois fautes plantées puis retirées) :
    - le − d'un nœud dont la mise à jour lève : « Ce geste n'a pas pu se faire. », le message, « Le changement qui a échoué n'a pas été appliqué. », « Le reste de l'application reste utilisable. » et « Revenir » ;
    - le ↺ d'un autre nœud dont le gestionnaire lève : les mêmes textes, sans la ligne du changement ;
    - un troisième nœud dont l'affichage lève : « Ce nœud ne peut pas s'afficher. » et « Réessayer » ;
    - « Revenir » et « Réessayer » relèvent chacun leur nœud, et un repli sans faute s'applique ensuite ;
    - rien ne va à la fenêtre, la frontière globale ne tombe pas, aucune marque de D3-C n'est posée, et l'en-cours garde ses 7 nœuds ;
    - la console porte quatre lignes marquées : trois « Ce geste n'a pas pu se faire. », une « Ce nœud ne peut pas s'afficher. ».
  - **Vérifié dans l'ordre.** `npx tsc -b` passe. `npx oxlint` ne relève rien dans les fichiers touchés. vitest sur `src/ui`, `src/vues-domaine`, `src/docs` et les deux tests d'`i18n` : 199 fichiers, dont 198 verts et 1 sauté, et 2 482 cas, dont 2 475 verts et 7 sautés, en 102 s. `npm run changelog:essai` lit ce fragment.
  - **Ce qui reste.** « Revenir » remonte le morceau tombé : ce qu'il tenait dans son propre état repart de zéro. Le graphe et la sélection, tenus au-dessus, ne bougent pas.

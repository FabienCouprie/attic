### Fixed

- **QUITTER ATTIC ET LE DÉLAI D'UN SCRIPT EMPORTENT LES PROGRAMMES QU'IL A LANCÉS.** Décision D19-A de Fabien, le 2026-12-13.
  - **Ce qui se passait.** Un script Python ou Julia qui lance un sous-processus laissait ce sous-processus vivant, orphelin, dans trois cas : à la fermeture d'Attic, à sa mort brutale, et quand le délai du script était dépassé. Seul « Arrêter » emportait tout l'arbre, par `taskkill /T`.
    - Mesuré dans Electron, avec un script de 180 s qui lance un second Python. Dans les trois cas, le Python lancé par Attic meurt, et le second survit.
    - Au délai dépassé, le nœud ne disait que « Command failed: …python.exe …py », sans nommer le délai.
  - **La correction.**
    - À la fermeture, Attic retient sa sortie le temps de tuer l'arbre de chaque travail en cours, toutes fenêtres comprises, au plus 3 s (`arreterALaSortie`, dans `electron/travaux.cjs`). Sans travail en cours, rien ne change.
    - Le délai d'un script est tenu par Attic et non plus par `execFile` : à l'expiration, tout l'arbre tombe (`borneParDelai`). Le nœud dit « Le script Python a dépassé son délai de 5 s : il a été arrêté, avec les programmes qu'il avait lancés. »
  - **Tenu par** six cas de `electron/travaux.test.ts` et quatre de `electron/scripts-delai.test.ts`. Ce second fichier passe par les vrais gestionnaires `python:executer` et `julia:executer`, avec Node pour interprète. Un cas de `electron/travaux-inscrits.test.ts` tient le branchement dans `main.cjs`.
    - Les témoins sont des sous-processus détachés, comme celui d'un script Python. Un sous-processus Node ordinaire meurt avec son parent quoi qu'on fasse.
    - Défauts plantés, chacun rouge sur son cas : une sortie qui n'attend pas `taskkill` ; une sortie qui ne se retient pas ; un délai qui ne tue que l'enfant direct ; le `timeout` d'`execFile` remis à côté de la borne ; une borne retirée de Julia ; le branchement retiré de `main.cjs`.
  - **Vérifié dans l'application**, Electron sur un profil jetable, avec le script de 180 s.
    - Quitter pendant le script : les deux Python meurent, et Electron part en 1,1 s, contre 0,7 s sans travail en cours. Le journal écrit « Attic se ferme » une seule fois.
    - Délai de 5 s : les deux meurent, et le nœud nomme le délai.
    - « Arrêter » : les deux meurent, comme avant.
    - Défaut planté, une sortie qui lance `taskkill` sans l'attendre : le second Python survit. Le premier meurt avec Attic, et `taskkill` ne trouve plus d'arbre à parcourir (lu, non mesuré).
  - `npx tsc -b` est vert et `npx oxlint` sans erreur. Les cas d'`electron` et de `src/docs` : 98 fichiers, 1 590 cas verts.
  - **Pas changé.** Une mort brutale d'Attic laisse toujours vivre le sous-processus d'un script (D19-B, non retenue).

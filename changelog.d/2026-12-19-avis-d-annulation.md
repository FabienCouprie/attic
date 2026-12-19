### Fixed

- **L'AVIS « UNE ACTION N'A PAS ABOUTI » NE PARAÎT PLUS POUR CE QU'ON A SOI-MÊME ARRÊTÉ, ET S'EFFACE APRÈS CINQ
  SECONDES.** Demande de Fabien du 2026-12-19, sur un avis « Une action n'a pas abouti. ×46 — exécution annulée »
  qui ne s'en allait plus.
  - **D'où venait le « ×46 »** : après « Arrêter », le modèle d'un nœud de texte, de voix ou de traduction
    continue de calculer à part, et chaque ligne d'avancement levait une annulation que rien n'attendait.
    Reproduit dans l'application sur « DistilGPT-2 », son modèle remplacé par un faux qui avance dix fois par
    seconde : « ×85 » en huit secondes, et autant d'erreurs rouges au journal.
  - **Une annulation voulue ne se dit plus** : ni avis, ni erreur au journal, ni pastille. Le nœud dit toujours
    « Arrêté avant la fin ».
  - **Une vraie faute paraît cinq secondes**, puis s'efface ; sa croix la ferme avant. Le même message qui
    revient entre-temps se compte sans prolonger l'avis. Le journal garde l'erreur.
  - **Ce qui ne change pas** : le modèle arrêté calcule encore jusqu'à sa fin, comme avant, sans se faire voir.
- **UNE SEULE BOÎTE DIT AU LANCEMENT CE QUE LA SÉANCE PRÉCÉDENTE A LAISSÉ.** Demande de Fabien du 2026-12-19.
  Attic tuée pendant qu'elle était figée et qu'elle écrivait un fichier ouvrait à la relance deux boîtes l'une
  par-dessus l'autre, celle du blocage et celle de l'écriture coupée. Une seule les dit maintenant, la cause
  d'abord (`electron/boite-du-lancement.cjs`). Le journal garde ses deux lignes.
  - **Éprouvé dans l'application** sur les mêmes traces, une écriture de 600 Mo coupée par la mort : deux boîtes
    avec l'ancien code, une avec le nouveau.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; dix-neuf défauts plantés un à un, tous vus
    rouges.

### Fixed

- **CTRL+Z DÉFAIT UNE ACTION LÀ OÙ ELLE A ÉTÉ FAITE, DANS L'ATELIER OU DANS UN OUTIL.** Relevé par la revue du
  2026-12-24, dont Fabien a demandé la correction (« Corriger les 12 constats »). Poser un nœud dans l'atelier, ouvrir un
  outil par double-clic, puis Ctrl+Z posait le graphe de l'atelier à l'intérieur de l'outil. La sauvegarde suivante, ou le
  retour à l'atelier, l'écrivait comme définition de l'outil : son contenu était perdu, au catalogue compris. En sens
  inverse, Ctrl+Z après la sortie d'un outil posait son intérieur à la place de l'atelier.
  - **Ce qui change.** Chaque instantané dit de quel niveau il vient (`src/ui/historique.ts`). Ctrl+Z et Ctrl+Y vont
    d'abord à ce niveau, comme le ferait le fil d'Ariane, puis défont ou refont l'action. Une action dont l'outil a quitté
    le catalogue se passe, et la précédente répond à sa place.
  - **Les résultats de l'atelier restent.** Un Ctrl+Z fait dans un outil effaçait ceux de l'atelier mis de côté.
  - **Pendant un film de l'application, Ctrl+Z ne fait rien** : le canevas est alors le décor du film, qui rend à sa fin
    le graphe de son départ. Le pas y était perdu.
  - **Où le graphe d'un niveau se range et se relit** est sorti de `useMetaComposants.ts` vers
    `src/ui/niveaux-de-meta.ts`, que la navigation et l'historique partagent.

- **UNE NOTE, UN CADRE, UN CÂBLE SUPPRIMÉ SEUL ET UN DÉGROUPAGE S'ANNULENT.** Même revue. Ces quatre gestes ne prenaient
  pas d'instantané : Ctrl+Z défaisait l'action d'avant et les emportait avec elle. Poser un nœud, supprimer un ancien câble
  par erreur, puis Ctrl+Z rendait le câble et retirait le nœud.
  - **Ce qui change.** Chacun a son pas. Une touche Suppr n'en prend qu'un, qu'elle retire un nœud, des câbles ou les deux,
    et n'en prend aucun quand rien ne part (`avantDeSupprimer`, `src/ui/hooks/useConnexions.ts`).

- **UN OUTIL EMPLOYÉ LÀ OÙ ON NE LE VOIT PAS NE SE SUPPRIME PLUS DE LA PALETTE.** Même revue. Supprimer un outil ne retirait
  que ses nœuds du canevas affiché. Ceux de l'atelier, quand on était dans un autre outil, et ceux placés dans d'autres
  outils restaient sans définition, câblés et inexécutables, sans que rien ne l'annonce.
  - **Ce qui change.** La suppression est refusée, et le message dit où l'outil sert : dans l'atelier, dans un autre outil,
    ou parce qu'il est ouvert. C'est la règle déjà tenue pour un outil employé dans une autre fenêtre. Un outil qui ne sert
    que sous les yeux se supprime avec ses nœuds, comme avant, et Ctrl+Z le remet au catalogue avec eux.
  - **Rien ne dépend du système** pour ces trois corrections : le code est le même sous Windows et sous Linux.
  - **Gardes** : `annuler-entre-les-niveaux.test.ts`, 13 cas dont 11 rouges sur le code d'avant, et
    `supprimer-un-outil.test.ts`, 6 cas dont 4 rouges, dans `src/ui/hooks/` ; `tests-e2e/annuler-a-chaque-niveau.spec.ts`,
    6 cas dans l'application, tous rouges sur le code d'avant.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux, 1 333 fichiers, 18 673 cas passés
    et 76 sautés ; quinze cas tombent, et tombent aussi sur `master` dans le même conteneur. Dans l'application, sous
    Chromium : la spec neuve, `retablir`, `detacher-fichier`, `meta-ungroup`, `palette-sans-glisser`, `urls-medias` et
    `films-des-noeuds`, puis `demonstration` sous un écran virtuel. Dans Electron, sur `dist/` : `deux-fenetres` et
    `gestes-pendant-un-run`. La spec du compositeur, qui passe aussi par Ctrl+Z, demande FluidR3 et n'a pas été menée.

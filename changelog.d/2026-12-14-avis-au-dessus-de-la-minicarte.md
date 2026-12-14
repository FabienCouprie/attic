### Fixed

- **L'AVIS D'UNE ACTION QUI N'A PAS ABOUTI NE CACHE PLUS LA MINICARTE NI LES BOUTONS DU ZOOM.**
  Décision D61-A de Fabien du 2026-12-14.
  - **Avant, mesuré dans Electron** sur l'application construite, profil jetable, à huit tailles de
    fenêtre, avec un avis puis trois, levés par des promesses rejetées dans la page. L'avis, centré
    sur la fenêtre à 16 px du bas, couvrait la minicarte sous 1 540 px de fenêtre : à 1 400 × 900,
    la taille par défaut, 72 px de ses 202, soit 13 % de sa surface avec un avis et 34 % avec trois ;
    à 1 024 × 768, toute sa largeur. Sous 1 160 px, il couvrait aussi les boutons du zoom. Le clic y
    allait à l'avis, et un avis reste jusqu'à sa croix.
  - **Le correctif.** `src/ui/avis-rejets.css` pose les avis à 178 px du bas : la minicarte monte à
    162 px (150 px de React Flow, sa bordure, sa marge de 10 px), et l'avis se pose 16 px plus haut, à
    toutes les largeurs. Les boutons du zoom, plus bas que la minicarte, sont libres du même coup.
  - **Après, mesuré par la même sonde** sur l'application construite avec le correctif : aux huit
    tailles, avec un avis comme avec trois, la minicarte et les boutons du zoom sont libres ; à
    1 400 × 900, 16 px séparent le bas de l'avis du haut de la minicarte.
  - **Tenu par** `src/ui/avis-sur-la-minicarte.test.ts` (2 cas), qui lit les deux feuilles par
    l'analyseur de jsdom : le bas de l'avis est au moins 16 px au-dessus du haut de la minicarte, et
    l'avis reste fixe et centré.
  - **Preuve rouge.** L'avis remis à 16 px du bas fait tomber le cas ; la marge de la minicarte portée
    à 40 px aussi. Fautes retirées, vérifié.

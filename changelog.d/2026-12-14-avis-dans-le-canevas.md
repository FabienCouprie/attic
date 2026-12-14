### Fixed

- **SUR UNE FENÊTRE ÉTROITE, L'AVIS D'UNE ACTION QUI N'A PAS ABOUTI NE DÉBORDE PLUS SUR LA PALETTE
  NI SUR L'INSPECTEUR.** Décision D62-A de Fabien du 2026-12-14.
  - **Avant, mesuré dans Electron** sur l'application construite, profil jetable, à quatre largeurs,
    le compositeur SoundHelix de l'exemple sélectionné, palette ouverte puis repliée, avec un avis
    puis trois. L'avis de 560 px, centré sur la fenêtre, débordait du canevas sous 1 100 px de
    fenêtre, et le clic y allait à l'avis. À 900 × 600, un avis cachait « Tempo », son « ? » et
    « Tonalité » dans l'inspecteur, et quatre catégories de la palette ; trois en cachaient huit et
    sept. À 1 024 × 768, trois réglages de l'inspecteur. À 1 100 × 700, encore la poignée qui étend
    l'inspecteur ; à 1 280 × 800, plus rien. Replier la palette la libérait, l'inspecteur restait
    couvert. Le débordement
    existait aussi à 16 px du bas, avant D61-A, qui l'avait porté plus haut.
  - **Le correctif.** `src/ui/avis-rejets.css` garde l'avis à 560 px, plafonné à la largeur de la
    fenêtre moins 572 px : la palette ouverte (260), l'inspecteur (280) et 16 px de chaque côté.
    Centré sur la fenêtre, il reste ainsi dans le canevas, palette ouverte ou repliée ; il ne
    raccourcit que sous 1 132 px de fenêtre.
  - **Après, mesuré par les mêmes sondes** sur l'application construite avec le correctif : aux
    quatre largeurs, palette ouverte ou repliée, avec un avis comme avec trois, ni la palette ni
    l'inspecteur ne sont couverts ; à 900 × 600, l'avis tient entre x 286 et 614 dans un canevas qui
    va de 260 à 620, et trois avis restent sous le haut du canevas. La minicarte et les boutons du
    zoom restent libres aux huit tailles de la mesure de D61-A.
  - **Tenu par** `src/ui/avis-sur-la-minicarte.test.ts` (1 cas de plus) : la largeur que l'avis ôte à
    la fenêtre couvre les colonnes les plus larges qu'`App.tsx` pose et 16 px de chaque côté. La
    règle s'écrit `width` et `max-width` plutôt que `min()`, que l'analyseur de jsdom efface.
  - **Preuve rouge.** Le plafond remis à 32 px fait tomber le cas ; la palette d'`App.tsx` portée à
    300 px aussi. Fautes retirées, vérifié.

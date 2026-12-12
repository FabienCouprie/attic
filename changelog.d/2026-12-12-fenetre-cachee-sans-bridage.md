### Fixed

- **UN CALCUL NE RALENTIT PLUS QUAND LA FENÊTRE D'ATTIC EST CACHÉE PAR UNE AUTRE.** Décision D17-A de Fabien du 2026-12-12, prise sur la mesure du même jour. On lançait un long run et on passait à une autre fenêtre : Chromium bridait la page cachée, et le calcul prenait jusqu'à vingt fois plus de temps.
  - **Ce qui se passait, mesuré dans l'application** (Electron, profil jetable).
    - Il suffisait que la fenêtre soit recouverte par une autre, sans être réduite, pour que la page passe cachée : vu une fois.
    - Le moteur rend la main par `setTimeout(0)` (`core/respirer.ts`) : avant chaque nœud, et toutes les 50 ms dans les nœuds qui calculent en JavaScript. Dans une page cachée, Chromium limite ces minuteurs enchaînés à environ un par seconde : 20 pauses prenaient 13 380 ms au lieu de 70 ms.
    - Fenêtre réduite, un glissando de Risset de 60 s calculait en 88,06 s au lieu de 4,32 s, et le run entier durait 149 s au lieu de 6,6 s. Les effets rendus par le moteur audio souffraient moins : 30 phasers en chaîne, 5,79 s au lieu de 3,3 s.
  - **Ce qui change.** La fenêtre principale est créée avec `backgroundThrottling: false` (`electron/main.cjs`). La page se dit alors visible même réduite ; aucun module ne lit la visibilité de la page. Le mode développement dans un navigateur garde le bridage de son onglet.
  - **Éprouvé dans l'application**, Electron sur le `dist/` de la branche, avec un profil jetable, fenêtre réduite.
    - La fenêtre porte la préférence (`getBackgroundThrottling()` rend `false`).
    - 20 pauses enchaînées prennent 71 ms.
    - Le glissando de Risset de 60 s calcule en 2,33 s puis 2,11 s, pour un run de 3,68 s puis 3,29 s.
    - Au repos, sur 30 s, la page prend 1,1 à 1,3 % d'un cœur (1,8 % juste après un run), et le processus graphique 0,2 à 0,5 %. Avec le bridage, la veille : 1,1 % et 0,3 %.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` propre sur les deux fichiers touchés. Vitest sur `electron/` et `src/docs` : 97 fichiers et 1 580 cas verts.
  - **Tenu par** un cas neuf de `electron/fenetres.test.ts`, qui lit les préférences de la fenêtre principale. Il tombe sans la ligne, et avec `backgroundThrottling: true`.

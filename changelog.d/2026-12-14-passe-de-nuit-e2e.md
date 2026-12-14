### Added

- **LA PASSE DE BOUT EN BOUT COMPLÈTE TOURNE UNE NUIT PAR SEMAINE.** Remède à la critique « 2 des 114 specs
  Playwright tournent en CI, sans passe planifiée pour les autres », accepté par Fabien le
  2026-12-14 (« Oui, les trois »). Relevé ce jour-là sur `master` : `tests-e2e/` compte 126 specs et
  344 cas, et `ci.yml` n'en lance que neuf. Aucun workflow n'était planifié. La passe complète n'est
  pas mise dans la CI requise, qui doit rester rapide.
  - **`.github/workflows/e2e-nuit.yml`** tourne le lundi à 01:17 UTC, la nuit du dimanche au lundi
    (décision N3-B), et sur demande. `gh workflow disable e2e-nuit.yml` l'arrête sans commit, et
    son en-tête dit comment le rétablir. Il prépare
    le runner Windows comme `ci.yml` : `npm ci`, le build, le binaire d'Electron, Chromium installé
    et vérifié. Il pose en plus le SoundFont FluidR3 tiré d'`assets.zip` et vérifié à l'octet
    (décision N2-A) : sans lui, les 32 specs qui pilotent un graphe attendraient deux minutes, puis
    tomberaient. Il lance ensuite `npx playwright test` en entier.
  - **Ce n'est pas un contrôle requis** : seul « Lint, build and test » l'est. Il tourne aussi sur
    une pull request qui touche ce workflow ou son bilan, et sur celles-là seulement (décision N1-A).
    C'est la voie pour mesurer une modification du workflow avant sa fusion.
  - **La durée est bornée** : Playwright s'arrête de lui-même à 190 min en écrivant ses rapports,
    l'étape à 200, le job à 240.
  - **Le rapport HTML et le rapport JSON partent en artefact, même après un rouge ou un arrêt à la
    borne.** Une passe longue se branche en étape à part, sur le modèle écrit dans le workflow, et
    l'artefact comme le bilan la prennent d'eux-mêmes.
  - **`scripts/bilan-passe-e2e.mjs` écrit le bilan dans le résumé du run** : la durée ; les verts,
    rouges, instables et sautés, par cas et par spec ; chaque rouge avec sa première ligne
    d'erreur ; les sauts regroupés par raison ; les specs les plus longues.
  - **Le bilan distingue trois cas que Playwright range tous sous `skipped`** : le cas qui s'est
    sauté lui-même, celui que la borne a interrompu, et celui qu'elle a empêché de partir. Il
    confronte aussi ses comptes à ceux de Playwright, et dit l'écart s'il y en a un.
  - **Le bilan est calibré sur un vrai rapport JSON de Playwright 1.62**, produit par des specs
    témoins : il y a retrouvé les comptes que Playwright imprime, 1 vert, 1 rouge, 1 instable,
    5 sautés et 4 cas qui n'ont pas tourné. `scripts/bilan-passe-e2e.test.ts` (13 cas) tient ce
    calibrage. Cinq fautes y ont été plantées :
    - l'interruption confondue avec un saut ;
    - la raison lue sur le cas seul ;
    - la confrontation aux comptes de Playwright retirée ;
    - un rapport absent rendu en zéro ;
    - la barre oblique inverse laissée sans échappement, que CodeQL avait relevée sur la PR.

    Chacune fait tomber son cas.
  - **`IMPACT.md` et le commentaire des empreintes de `ci.yml`** disent désormais que les autres
    épreuves tournent une nuit par semaine, sur `master`, après la fusion.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur sur les fichiers neufs ; passe
    vitest complète en 584 s, 1139 fichiers passés et 10 sautés, 16 228 cas passés et 49 sautés.

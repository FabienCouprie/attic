### Changed

- **LES ÉPREUVES DE SÉCURITÉ DE L'APPLICATION CONSTRUITE TOURNENT EN CI.** Décision D7-A de Fabien du
  2026-12-13 (« Oui, A »). `npm run test:electron`, que l'étape « Electron end-to-end » de
  `.github/workflows/ci.yml` lance, ne lançait que `pont-electron-vivant` et
  `gestes-pendant-un-run-dans-electron`. Une régression de sécurité ne se voyait donc qu'en lançant
  les autres épreuves à la main. Elle lance désormais aussi :
  - `navigation-et-pont-dans-application` ;
  - `csp-dans-application` ;
  - `permissions-dans-application` ;
  - `cadre-sans-fichiers-locaux-dans-application` ;
  - `moteurs-du-paquet-dans-application`.

  `IMPACT.md` le dit.

### Fixed

- **`tests-e2e/csp-dans-application.spec.ts` efface ses profils.** Chacun de ses trois lancements
  laissait dans le dossier temporaire un profil `attic-csp-*`, de 2 à 4 Mo ; 47 s'y étaient
  accumulés sur le poste de développement.

### Security

- **SOUS WINDOWS, UN PROGRAMME NOMMÉ SEUL NE SE PREND PLUS DANS LE DOSSIER COURANT.** Décision D17-A de
  Fabien du 2026-12-19. Attic lance quelques programmes par leur seul nom, et Windows les cherchait
  d'abord dans le dossier d'où l'application avait été lancée. Désormais :
  - **la recherche s'en tient au `PATH` et aux dossiers de Windows** (`electron/dossier-courant.cjs`).
    La règle est posée avant tout autre module du processus principal, et couvre aussi les lancements
    ajoutés plus tard ;
  - **les scripts Python et Julia en héritent.** Un script qui lance par son seul nom un programme de
    son propre dossier ne le trouve plus ; par `.\nom.exe` ou par son chemin, si.
  - **Gardes** :
    - `electron/dossier-courant.test.ts` : la règle, sa place en tête de `main.cjs`, et ce que Windows
      en fait, témoin compris ;
    - `tests-e2e/programmes-du-dossier-courant.spec.ts`, dans l'application construite et dans
      `npm run test:electron`.

### Security

- **LE DOCUMENT N'ADMET PLUS DE FICHIER PRIS HORS DE L'APPLICATION.** Décision D9-A de Fabien du
  2026-12-13 (« Oui, A »). Pour une page `file:`, la source `'self'` admet tout fichier du disque :
  des balises injectées dans le document, sans aucun script, y faisaient entrer des fichiers pris
  hors de l'application. Trois couches :
  - **Le processus principal refuse toute requête `file:` hors du dossier de l'application**
    (`electron/fichiers-de-l-application.cjs`), quel qu'en soit le type, et la nomme dans le journal.
    Le chemin est résolu avant d'être comparé. Le filtre vit dans l'unique `onBeforeRequest` de la
    session (`electron/requetes-de-la-session.cjs`), avec la coupure du mode hors ligne strict, que
    `electron/hors-ligne.cjs` décide toujours.
  - **La politique du document ferme `base-uri`, `object-src` et `form-action`**
    (`electron/politique-securite.cjs`). L'application n'emploie ni `<base>`, ni objet, ni formulaire.
  - **La politique du cadre des nœuds installés ne va plus qu'à sa page, à son adresse exacte**, et
    porte `sandbox allow-scripts` : chargée sans l'attribut, la page reste isolée. De même, la
    politique de l'ouvrier de Vosk ne va plus qu'à son fichier.
  - **Gardes** :
    - `electron/fichiers-de-l-application.test.ts` : le dossier de l'application passe ; tout autre
      fichier est refusé, y compris par un chemin échappé qui remonterait ;
    - `electron/requetes-de-la-session.test.ts` : le filtre toujours armé, le mode hors ligne en
      plus, et un seul `onBeforeRequest` sur la session de l'application ;
    - `electron/politique-securite.test.ts` : les trois directives, et la politique du cadre à son
      adresse exacte seulement ;
    - `tests-e2e/fichiers-hors-application-dans-application.spec.ts`, dans l'application construite
      et dans `npm run test:electron` : aucun fichier étranger n'entre par des balises, la page du
      cadre chargée sans attribut reste isolée, et une page de l'application se charge en témoin.
  - `tests-e2e/cadre-sans-fichiers-locaux-dans-application.spec.ts` prend pour témoin un fichier de
    l'application : le document ne lit plus, lui non plus, un fichier hors de l'application.

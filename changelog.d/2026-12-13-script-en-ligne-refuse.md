### Security

- **LA POLITIQUE DE SÉCURITÉ DU DOCUMENT N'ADMET PLUS DE SCRIPT EN LIGNE.** Décision D8-A de Fabien
  du 2026-12-13 (« Oui, A »). `'unsafe-inline'` quitte le `script-src` du document
  (`electron/politique-securite.cjs`) : ni balise `<script>` sans fichier, ni gestionnaire `on…` en
  attribut, ni adresse `javascript:`. Il reste au style.
  - **Le polyfill `global`** de Magenta était le seul script en ligne de la page. Il est servi par
    son fichier, `public/global-navigateur.js`, chargé avant le module de l'application.
  - **En développement seulement**, le document du serveur de Vite garde le script en ligne, pour le
    préambule de React que Vite y pose : `politiquePour` ne le lui accorde que si le processus
    principal tourne en développement et que l'adresse est celle du serveur.
  - **Gardes** :
    - `electron/politique-securite.test.ts`, 5 cas neufs : le `script-src` du document, la politique
      de développement réservée à son origine, aucune page livrée avec un script en ligne, le
      polyfill servi par son fichier. Les pages y sont lues par un analyseur HTML (jsdom), comme le
      navigateur les lit : un commentaire abrégé ou une adresse écrite en entités ne trompent pas
      la garde ;
    - un cas de `tests-e2e/csp-dans-application.spec.ts`, dans l'application construite : le
      polyfill a tourné, un gestionnaire en attribut et un script créé par le DOM sont refusés, et
      un gestionnaire posé par propriété, témoin, se déclenche ;
    - `tests-e2e/csp-stricte-catalogue.spec.ts` relève aussi le script en ligne. Sur le serveur de
      développement, il admet les seuls scripts en ligne de la page servie, par leur empreinte.
  - **Vu rouge** : quatre défauts plantés puis retirés font tomber au moins une garde :
    - `'unsafe-inline'` remis ;
    - le polyfill remis en ligne ;
    - l'adresse du serveur donnée hors du développement ;
    - la politique de développement accordée sans regarder l'origine.
  - **Éprouvé** dans l'application construite, sur les 35 exemples livrés ouverts puis lancés, et en
    développement par un relais local. Sans la politique de développement, la page de Vite ne se
    monte pas.
  - `tests-e2e/navigation-et-pont-dans-application.spec.ts` sert le script de sa page étrangère par
    un fichier. En ligne, il ne tournerait plus.
